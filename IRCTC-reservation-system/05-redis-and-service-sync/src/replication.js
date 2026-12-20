import { db } from '../../06-er-diagram-and-database/src/db.js';
import { dedicatedConnection, redis, rkey } from './redis.js';

// Database-per-service with read replicas kept in step through Redis.
//
// Each collection has exactly one owner service, the only one that writes it.
// Services that need to *read* another service's data (the console's reports
// read everyone's; every service reads users to check tokens) hold a replica.
//
//   owner, after every save:  diff each owned collection against what it last
//                             published → HSET/HDEL irctc:data:<collection>
//                             → PUBLISH irctc:data-changed { upserts, deletes }
//   owner, on start:          publish the whole collection (reset) and mark it ready
//   replica, on start:        SUBSCRIBE first, then HGETALL each replicated collection
//   replica, on message:      apply the changed documents in place
//
// The hash is the durable copy (a replica that restarts reloads it); the
// channel is only the "something changed" signal, so a missed message costs
// freshness until the next change, never correctness of the snapshot.

const CHANNEL = () => rkey('data-changed');
const hashKey = (collection) => rkey('data', collection);
const readyKey = (collection) => rkey('data-ready', collection);

// How to address one document inside each collection.
const ARRAY_ID = {
  users: 'id',
  masterPassengers: 'id',
  bookings: 'id',
  payments: 'id',
  announcements: 'id',
  auditLog: 'id',
  forecastObservations: 'id',
  generatedTrains: 'number',
};
const STRING_SETS = new Set(['generatedPairs']);
// Everything else (inventory, inventoryOverrides, trainOverrides, charts) is an object keyed by id.

function entriesOf(collection) {
  const value = db.data[collection];
  if (STRING_SETS.has(collection)) return value.map((v) => [v, v]);
  if (ARRAY_ID[collection]) return value.map((doc) => [String(doc[ARRAY_ID[collection]]), doc]);
  return Object.entries(value);
}

function replaceCollection(collection, docs) {
  if (STRING_SETS.has(collection) || ARRAY_ID[collection]) {
    // Mutate in place: other modules may hold a reference to the array.
    const array = db.data[collection];
    array.length = 0;
    array.push(...docs.values());
  } else {
    const object = db.data[collection];
    for (const key of Object.keys(object)) delete object[key];
    Object.assign(object, Object.fromEntries(docs));
  }
}

function applyChange(collection, upserts, deletes) {
  const gone = new Set(deletes);
  if (STRING_SETS.has(collection)) {
    const array = db.data[collection];
    for (const [key] of upserts) if (!array.includes(key)) array.push(key);
    if (gone.size) replaceCollection(collection, new Map(array.filter((v) => !gone.has(v)).map((v) => [v, v])));
    return;
  }
  if (ARRAY_ID[collection]) {
    const idField = ARRAY_ID[collection];
    const array = db.data[collection];
    const index = new Map(array.map((doc, i) => [String(doc[idField]), i]));
    for (const [key, json] of upserts) {
      const doc = JSON.parse(json);
      if (index.has(key)) array[index.get(key)] = doc;
      else {
        index.set(key, array.length);
        array.push(doc);
      }
    }
    if (gone.size) {
      const kept = array.filter((doc) => !gone.has(String(doc[idField])));
      array.length = 0;
      array.push(...kept);
    }
    return;
  }
  const object = db.data[collection];
  for (const [key, json] of upserts) object[key] = JSON.parse(json);
  for (const key of gone) delete object[key];
}

const parseDocs = (collection, hash) =>
  new Map(Object.entries(hash).map(([key, json]) => [key, STRING_SETS.has(collection) ? key : JSON.parse(json)]));

export async function startReplication({ owns = [], replicates = [], onReplicaChange = () => {} }) {
  const client = await redis();
  const source = process.env.SERVICE_NAME || 'monolith';
  const published = new Map();
  const ready = new Set();

  // ---- owner side ----------------------------------------------------------
  let queue = Promise.resolve();
  const publishOwned = (full) => {
    queue = queue
      .then(async () => {
        for (const collection of owns) {
          const current = new Map(entriesOf(collection).map(([key, doc]) => [key, STRING_SETS.has(collection) ? key : JSON.stringify(doc)]));
          const before = full ? new Map() : published.get(collection) ?? new Map();
          const upserts = [];
          for (const [key, json] of current) if (before.get(key) !== json) upserts.push([key, json]);
          const deletes = [...before.keys()].filter((key) => !current.has(key));
          published.set(collection, current);
          if (!full && upserts.length === 0 && deletes.length === 0) continue;

          const tx = client.multi();
          if (full) tx.del(hashKey(collection));
          for (let i = 0; i < upserts.length; i += 500) tx.hSet(hashKey(collection), Object.fromEntries(upserts.slice(i, i + 500)));
          if (deletes.length) tx.hDel(hashKey(collection), deletes);
          if (full) tx.set(readyKey(collection), new Date().toISOString());
          await tx.exec();
          await client.publish(CHANNEL(), JSON.stringify(full ? { source, collection, reset: true } : { source, collection, upserts, deletes }));
        }
      })
      .catch((err) => console.error(`[replication] publish failed: ${err.message}`));
    return queue;
  };

  if (owns.length) {
    db.onSaved(() => publishOwned(false));
    await publishOwned(true);
  }

  // ---- replica side --------------------------------------------------------
  if (replicates.length) {
    const buffered = new Map(); // collection -> messages received while its snapshot loads
    const inflight = new Map(); // collection -> the load in progress
    const again = new Set(); // collections reset again while loading

    const loadSnapshot = (collection) => {
      if (inflight.has(collection)) {
        again.add(collection);
        return inflight.get(collection);
      }
      const load = (async () => {
        buffered.set(collection, []);
        const [hash, isReady] = await Promise.all([client.hGetAll(hashKey(collection)), client.exists(readyKey(collection))]);
        replaceCollection(collection, parseDocs(collection, hash));
        // Re-apply anything that arrived during the load; documents are whole, so this is idempotent.
        for (const message of buffered.get(collection)) applyChange(collection, message.upserts ?? [], message.deletes ?? []);
        buffered.delete(collection);
        if (isReady) ready.add(collection);
        onReplicaChange(collection);
      })()
        .catch((err) => console.error(`[replication] loading ${collection} failed: ${err.message}`))
        .finally(() => {
          inflight.delete(collection);
          if (again.delete(collection)) loadSnapshot(collection);
        });
      inflight.set(collection, load);
      return load;
    };

    const subscriber = await dedicatedConnection(`replica:${source}`);
    await subscriber.subscribe(CHANNEL(), (raw) => {
      const message = JSON.parse(raw);
      if (!replicates.includes(message.collection)) return;
      if (message.reset) {
        loadSnapshot(message.collection).then(() => ready.add(message.collection));
        return;
      }
      if (buffered.has(message.collection)) {
        buffered.get(message.collection).push(message);
        return;
      }
      applyChange(message.collection, message.upserts, message.deletes);
      onReplicaChange(message.collection);
    });
    await Promise.all(replicates.map(loadSnapshot));
  }

  return {
    // A replica is ready once every collection it copies has been published by its owner.
    isReady: () => replicates.every((collection) => ready.has(collection)),
    missing: () => replicates.filter((collection) => !ready.has(collection)),
    flush: () => queue,
  };
}
