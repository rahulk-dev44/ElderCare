import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The proxy forwards /api/... to the Express backend, so the React app can call
// '/api/...' with no CORS problems. Backend must be running on port 5000.
export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 5173, proxy: { '/api': 'http://localhost:5000' } },
  preview: { host: true, port: 4173, proxy: { '/api': 'http://localhost:5000' } },
});
