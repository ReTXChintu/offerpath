/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The missions' code runner loads its engine on demand, which needs modules.
  worker: { format: 'es' },
  // The repo keeps one .env at the root (VITE_OFFERPATH_API_URL, if set).
  envDir: '../..',
  resolve: {
    // One copy of each, shared with @offerpath/ui, hunt and learn: the query
    // cache, React contexts and Monaco's loader must be the same instances.
    dedupe: ['react', 'react-dom', '@tanstack/react-query', '@monaco-editor/react'],
  },
  server: {
    port: 50004,
    strictPort: true,
    // In development the API runs separately on 50005; the client calls /api/v1.
    proxy: { '/api': 'http://localhost:50005' },
  },
  preview: { port: 50004 },
  // onnxruntime-web (live practice's voice check, loaded on demand) finds its
  // .wasm next to its own module; pre-bundling would move the module away
  // from it, so development serves it as it is.
  // PGlite (Learn's SQL runner) also finds its .wasm and data files next to itself.
  optimizeDeps: { exclude: ['onnxruntime-web', '@electric-sql/pglite'] },
  build: {
    // Live practice's AudioWorklet stays a file served from this origin: a
    // data: URL module would need the CSP to allow data: scripts.
    assetsInlineLimit: (file: string) => (file.endsWith('.worklet.js') ? false : undefined),
    // Monaco (bundled, see src/monaco.ts) is most of the size.
    chunkSizeWarningLimit: 5000,
  },
  test: {
    environment: 'jsdom',
    // Shared CI runners are slow; a rendering test can take a few seconds there.
    testTimeout: 20_000,
    setupFiles: ['./src/test-setup.ts'],
    // e2e/ is Playwright's (pnpm --filter @offerpath/web e2e).
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
  },
});
