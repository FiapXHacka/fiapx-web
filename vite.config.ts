import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser only talks to this origin; /auth and /videos go to the platform's gateway, so no CORS is needed.
const gateway = process.env.FIAPX_GATEWAY ?? 'http://localhost:8080';
const proxy = { '/auth': gateway, '/videos': gateway };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 4173, strictPort: true, proxy },
});
