import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy /api to the Express server so the browser never deals with CORS in development.
export default defineConfig(() => {
  const apiTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:5000';
  return {
    plugins: [react()],
    server: { port: 5173, proxy: { '/api': apiTarget } },
  };
});
