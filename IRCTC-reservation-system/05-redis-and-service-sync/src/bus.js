import crypto from 'node:crypto';
import { dedicatedConnection, redis, rkey, useRedis } from './redis.js';

// Domain events between services. One API, two transports.
//
//   memory — handlers run synchronously inside publish(). The monolith therefore
//            behaves exactly as if the modules called each other directly.
//   redis  — events are appended to a Redis Stream (irctc:events). Every service
//            reads the stream through its own consumer group, so:
//              * each service sees every event, once per group;
//              * an event published while a service is down waits for it;
//              * an event is acknowledged only after its handler succeeded,
//                otherwise it stays pending and is retried on restart;
//              * a per-group "processed" key makes redelivery harmless.

const handlers = new Map();
const serviceName = () => process.env.SERVICE_NAME || 'monolith';
const STREAM = () => rkey('events');
const MAX_STREAM_LENGTH = 20000;

export function subscribe(type, handler) {
  handlers.set(type, [...(handlers.get(type) ?? []), handler]);
}

export function subscribedTypes() {
  return [...handlers.keys()];
}

function dispatchSync(event) {
  for (const handler of handlers.get(event.type) ?? []) {
    try {
      handler(event.payload, event);
    } catch (err) {
      console.error(`[bus] ${event.type} handler failed: ${err.message}`);
    }
  }
}

async function dispatchAsync(event) {
  for (const handler of handlers.get(event.type) ?? []) await handler(event.payload, event);
}

// Fire-and-forget from synchronous code is fine: the promise never rejects.
export function publish(type, payload) {
  const event = { id: crypto.randomUUID(), type, payload, source: serviceName(), at: new Date().toISOString() };
  if (!useRedis()) {
    dispatchSync(event);
    return Promise.resolve(event);
  }
  return redis()
    .then((client) =>
      client.xAdd(STREAM(), '*', { type, event: JSON.stringify(event) }, {
        TRIM: { strategy: 'MAXLEN', strategyModifier: '~', threshold: MAX_STREAM_LENGTH },
      }),
    )
    .then(() => event)
    .catch((err) => {
      console.error(`[bus] could not publish ${type}: ${err.message}`);
      return event;
    });
}

// Consumer groups are created ahead of time by the launcher (see
// 03-monolith-and-microservices/microservices/seed.js) so no event is missed
// while services start. Creating it here too keeps a lone service working.
export async function ensureGroup(client, group) {
  try {
    await client.xGroupCreate(STREAM(), group, '$', { MKSTREAM: true });
  } catch (err) {
    if (!String(err.message).includes('BUSYGROUP')) throw err;
  }
}

let running = false;

export async function startEventConsumer() {
  if (!useRedis() || running) return;
  running = true;
  const group = serviceName();
  const consumer = process.env.CONSUMER_NAME || `${group}-1`;
  const reader = await dedicatedConnection(`events:${group}`);
  const main = await redis();
  await ensureGroup(main, group);

  const handle = async (message) => {
    const event = JSON.parse(message.message.event);
    if (handlers.has(event.type)) {
      const doneKey = rkey('processed', group, event.id);
      const fresh = await main.set(doneKey, '1', { condition: 'NX', expiration: { type: 'EX', value: 86400 } });
      if (fresh !== null) {
        try {
          await dispatchAsync(event);
        } catch (err) {
          // Leave it pending: it is redelivered when the service restarts.
          await main.del(doneKey);
          console.error(`[bus] ${event.type} failed in ${group}, will retry: ${err.message}`);
          return;
        }
      }
    }
    await main.xAck(STREAM(), group, message.id);
  };

  (async () => {
    // First drain anything this consumer read but never acknowledged, then follow new events.
    let backlog = true;
    while (running) {
      try {
        const reply = await reader.xReadGroup(group, consumer, { key: STREAM(), id: backlog ? '0' : '>' }, backlog ? { COUNT: 100 } : { COUNT: 100, BLOCK: 5000 });
        const messages = reply?.[0]?.messages ?? [];
        if (backlog && messages.length === 0) {
          backlog = false;
          continue;
        }
        for (const message of messages) await handle(message);
      } catch (err) {
        if (!running) break;
        // Redis came back without our group (e.g. restarted without persistence): recreate it.
        if (String(err.message).includes('NOGROUP')) await ensureGroup(main, group).catch(() => {});
        else console.error(`[bus] consumer error in ${group}: ${err.message || err.name}`);
        backlog = true; // after a reconnect, first re-read anything left unacknowledged
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  })();
}

export function stopEventConsumer() {
  running = false;
}
