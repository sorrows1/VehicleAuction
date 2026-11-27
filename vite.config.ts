import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const api = `http://127.0.0.1:${env.PORT || 3001}`;
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: { manualChunks: { react: ['react', 'react-dom/client', 'react-router-dom'] } },
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': api,
        '/socket.io': { target: api, ws: true },
      },
    },
  };
});
