// Starts the Vite dev server through its JavaScript API instead of the `vite` CLI.
//
// Other projects on this machine stop their own dev servers with `pkill -f vite`,
// which kills every process whose command line contains "vite" — including this
// one. Running as `node scripts/dev-server.mjs` keeps the IRCTC site out of those
// broad kills. `npm run dev:vite` still starts the plain CLI if you prefer it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const server = await createServer({ root, configFile: path.join(root, 'vite.config.js') });
await server.listen();
server.printUrls();
server.bindCLIShortcuts({ print: true });
