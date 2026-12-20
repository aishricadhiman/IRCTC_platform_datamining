import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// In development every request to /api is proxied to the backend, so the
// browser never deals with CORS. Point VITE_PROXY_TARGET at the backend team's
// server to integrate with it instead of the reference backend.
//
// The dev server listens on 127.0.0.1 so both http://localhost:5173 and
// http://127.0.0.1:5173 open the site (Vite's default binds only IPv6 ::1 on macOS).
// Set VITE_DEV_HOST=0.0.0.0 to open it from a phone on the same Wi-Fi.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const host = env.VITE_DEV_HOST || '127.0.0.1';
  return {
    plugins: [react()],
    server: {
      host,
      port: Number(env.VITE_DEV_PORT) || 5173,
      proxy: {
        '/api': {
          target: env.VITE_PROXY_TARGET || 'http://localhost:5050',
          changeOrigin: true,
        },
      },
    },
    preview: {
      host,
      port: 4173,
      proxy: {
        '/api': { target: env.VITE_PROXY_TARGET || 'http://localhost:5050', changeOrigin: true },
      },
    },
  };
});
