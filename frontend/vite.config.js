import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const previewHost = process.env.CODEX_PREVIEW_HOST;

export default defineConfig({
  plugins: [react()],
  preview: { allowedHosts: previewHost ? [previewHost] : [] },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
});
