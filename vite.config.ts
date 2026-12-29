import { defineConfig } from 'vite';

export default defineConfig({
  // MapLibre must not be pre-bundled, or it loses track of its worker file.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2000 },
});
