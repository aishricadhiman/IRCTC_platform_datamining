// Must be the first import of server.js.
process.env.SERVICE_NAME = 'gateway';
process.env.SYNC_DRIVER ||= 'redis';
