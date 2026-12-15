import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// The proxy forwards /api/... to the Express backend, so the React app can call
// '/api/...' with no CORS problems. Backend must be running on port 5000.
// basicSsl() serves HTTPS on localhost and LAN (host: true) so phone cameras work.
export default defineConfig({
  plugins: [react(), basicSsl()],
  server: { host: true, port: 5173, proxy: { '/api': 'http://localhost:5000' } },
  preview: { host: true, port: 4173, proxy: { '/api': 'http://localhost:5000' } },
});
