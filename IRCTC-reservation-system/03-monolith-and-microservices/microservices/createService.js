import { config } from '../../backend/src/config.js';
import { createBaseApp, finishApp, mountRoutes } from '../../backend/src/shared/http/baseApp.js';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { startEventConsumer, stopEventConsumer } from '../../05-redis-and-service-sync/src/bus.js';
import { closeRedis } from '../../05-redis-and-service-sync/src/redis.js';
import { startReplication } from '../../05-redis-and-service-sync/src/replication.js';
import { syncTrainRegistry } from '../../04-reservation-quota-seat-allotment/src/trainService.js';
import { SERVICES } from './services.js';

// What every microservice does on start:
//   1. build its Express app with only its own routes (+ /health)
//   2. register its event handlers
//   3. start replication: publish owned collections, load replicas from Redis
//   4. start reading the event stream
//   5. listen

export async function startService(name, { routes, subscriptions = [], internalRoutes = [], onStart } = {}) {
  const spec = SERVICES[name];
  const app = createBaseApp();
  let replication = null;

  // Ready once every replicated collection has arrived from its owner.
  app.get('/health', (_req, res) => {
    const ready = replication?.isReady() ?? false;
    res.status(ready ? 200 : 503).json({ service: name, status: ready ? 'ok' : 'starting', owns: spec.owns, waitingFor: replication?.missing() ?? spec.replicates });
  });
  mountRoutes(app, [...internalRoutes, ...routes]);
  finishApp(app);

  for (const register of subscriptions) register();

  replication = await startReplication({
    owns: spec.owns,
    replicates: spec.replicates,
    // The train registry is built from generatedTrains/trainOverrides; rebuild it when their copies change.
    onReplicaChange: (collection) => {
      if (collection === 'generatedTrains' || collection === 'trainOverrides') syncTrainRegistry();
    },
  });
  await startEventConsumer();
  await onStart?.();

  const server = app.listen(config.port, () => {
    console.log(`[${name}] listening on :${config.port} — owns ${spec.owns.join(', ') || 'nothing'}; data ${config.dbFile}`);
  });

  const shutdown = async () => {
    stopEventConsumer();
    db.saveNow();
    await replication.flush();
    server.close();
    await closeRedis();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return server;
}
