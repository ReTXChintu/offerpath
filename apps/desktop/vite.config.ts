/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  // Learn's code runners (QuickJS, PGlite, TypeScript) load on demand, which needs modules.
  worker: { format: 'es' },
  clearScreen: false,
  resolve: {
    // One copy of each, shared with @offerpath/ui and @offerpath/hunt: the
    // query cache and React contexts must be the same instances.
    dedupe: ['react', 'react-dom', '@tanstack/react-query', '@monaco-editor/react'],
  },
  server: {
    port: 1430,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1431 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  // onnxruntime-web (live practice's voice check, loaded on demand) finds its
  // .wasm next to its own module; pre-bundling would move the module away
  // from it, so development serves it as it is.
  // PGlite (Learn's SQL runner) also finds its .wasm and data files next to itself.
  optimizeDeps: { exclude: ['onnxruntime-web', '@electric-sql/pglite'] },
  // Learn's Tailwind compiler (its own worker, loaded on demand) uses BigInt, which
  // the safari13 target below would refuse to build. Every webview since Safari 14 has it.
  esbuild: { supported: { bigint: true } },
  build: {
    // Live practice's AudioWorklet stays a file served from this origin: a
    // data: URL module would break the CSP's script-src 'self'.
    assetsInlineLimit: (file: string) => (file.endsWith('.worklet.js') ? false : undefined),
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    // One bundle read from local disk by the webview, not over a network;
    // Monaco (bundled, see src/monaco.ts) makes it about 4 MB.
    chunkSizeWarningLimit: 5000,
  },
  test: {
    environment: 'jsdom',
    // Shared CI runners are slow; a rendering test can take a few seconds there.
    testTimeout: 20_000,
    setupFiles: ['./src/test-setup.ts'],
  },
});
