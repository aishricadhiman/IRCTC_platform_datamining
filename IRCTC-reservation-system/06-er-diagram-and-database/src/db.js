import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../backend/src/config.js';

// A tiny JSON-file database. Good enough for a demo and easy to inspect;
// the relational design it maps to is in ../schema/postgres-schema.sql.
//
// In the monolith one file holds every collection. In the microservices each
// service keeps its own file with only the collections it owns (DB_PERSIST);
// copies of other services' collections arrive through Redis
// (05-redis-and-service-sync/src/replication.js) and are never written here.

const emptyData = () => ({
  users: [],
  masterPassengers: [],
  bookings: [],
  payments: [],
  inventory: {},
  inventoryOverrides: {},
  trainOverrides: {},
  charts: {},
  announcements: [],
  auditLog: [],
  generatedTrains: [],
  generatedPairs: [],
  forecastObservations: [],
  meta: { createdAt: new Date().toISOString(), schemaVersion: 2 },
});

function load(file) {
  if (!fs.existsSync(file)) return { data: emptyData(), fresh: true };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { data: { ...emptyData(), ...parsed }, fresh: false };
  } catch (err) {
    const backup = `${file}.corrupt-${Date.now()}`;
    fs.renameSync(file, backup);
    console.warn(`[db] Could not parse ${file} (${err.message}). Moved it to ${backup} and started fresh.`);
    return { data: emptyData(), fresh: true };
  }
}

const loaded = load(config.dbFile);
let saveTimer = null;
const persisted = process.env.DB_PERSIST ? new Set(['meta', ...process.env.DB_PERSIST.split(',').map((c) => c.trim())]) : null;
const savedListeners = [];

function snapshot() {
  if (!persisted) return db.data;
  return Object.fromEntries(Object.entries(db.data).filter(([key]) => persisted.has(key)));
}

export const db = {
  data: loaded.data,
  isFresh: loaded.fresh,

  save() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      db.saveNow();
    }, 50);
  },

  saveNow() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
    const tmp = `${config.dbFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snapshot(), null, 2));
    fs.renameSync(tmp, config.dbFile);
    for (const listener of savedListeners) listener();
  },

  // Called after every write; replication uses it to publish what changed.
  onSaved(listener) {
    savedListeners.push(listener);
  },

  reset() {
    db.data = emptyData();
    db.saveNow();
  },
};
