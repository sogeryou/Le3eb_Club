import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

const repoRoot = __dirname;

export default defineConfig({
  root: path.join(repoRoot, 'client'),
  // Disposable test servers share node_modules through a symlink. Each sets its
  // own cache so parallel servers do not rebuild one shared dependency cache
  // under each other (with HMR off, the page then never finishes loading).
  cacheDir: process.env.VITE_CACHE_DIR || undefined,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.join(repoRoot, 'client'),
      '@shared': path.join(repoRoot, 'shared'),
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true },
    },
  },
});
