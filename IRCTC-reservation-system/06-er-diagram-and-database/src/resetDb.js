import fs from 'node:fs';
import { config } from '../../backend/src/config.js';

// Deletes the JSON data file. The next server start recreates it with fresh demo data.
if (fs.existsSync(config.dbFile)) {
  fs.rmSync(config.dbFile);
  console.log(`Removed ${config.dbFile}. Restart the server to reseed demo data.`);
} else {
  console.log('No data file found, nothing to reset.');
}
