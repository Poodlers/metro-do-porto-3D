import { defineConfig } from 'vite';

export default defineConfig(({ isSsrBuild }) => ({
  // MapLibre must not be pre-bundled, or it loses track of its worker file.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  worker: { format: 'es' },
  // `--ssr` compiles the server: running the TypeScript as it is takes 40 MB more in each process.
  build: isSsrBuild
    ? { outDir: 'dist/server', copyPublicDir: false, target: 'node22', rollupOptions: { input: ['src/server/index.ts', 'src/server/job.ts'] } }
    : { outDir: 'dist/site', chunkSizeWarningLimit: 2000 },
}));
