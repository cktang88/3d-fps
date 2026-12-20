import { defineConfig } from 'vite';

// Perf (docs/PERF.md): vendor code is split into separately cacheable chunks that download in parallel
// (three / post FX / physics+nav); game code stays small so most edits only invalidate one chunk.
const VENDOR = [
  // The optional physics warm-up is also an entry point for the same cached module.
  ['rapier', /@dimforge|\/src\/core\/PhysicsWarmup\.js$/],
  ['three', /node_modules\/three\//],
  ['postfx', /node_modules\/(postprocessing|n8ao)\//],
  ['nav', /@recast-navigation/],
  ['vendor', /node_modules\//],
];

export default defineConfig({
  base: './',
  // Names this build in persistent caches that must not outlive it (render/BakeCache.js, render/ProbeCache.js).
  define: { __BUILD_STAMP__: JSON.stringify(process.env.BUILD_STAMP || String(Date.now())) },
  server: { port: 5173, hmr: process.env.NO_HMR ? false : true, watch: process.env.NO_HMR ? { ignored: ['**/*'] } : undefined },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        codeSplitting: { groups: VENDOR.map(([name, test], i) => ({ name, test, priority: VENDOR.length - i })) },
      },
    },
  },
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat', '@recast-navigation/core', '@recast-navigation/wasm'] },
});
