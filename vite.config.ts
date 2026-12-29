import { defineConfig } from 'vite';

// MapLibre finds its worker file relative to itself, so it must not be pre-bundled.
export default defineConfig({ optimizeDeps: { exclude: ['maplibre-gl'] } });
