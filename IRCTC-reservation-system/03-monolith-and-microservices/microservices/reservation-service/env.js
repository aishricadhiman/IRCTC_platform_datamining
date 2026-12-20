// Must be the first import of server.js: sets SERVICE_NAME, PORT, DB_FILE, ...
// before config.js and the data layer read them.
import { applyServiceEnv } from '../services.js';

applyServiceEnv('reservation-service');
