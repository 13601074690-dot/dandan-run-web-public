import { defineConfig } from 'vite';
import { jifengReviewExport } from './tools/jifeng-review-export';

export default defineConfig({
  base: './',
  plugins: [jifengReviewExport()],
  server: { host: '127.0.0.1', port: 5176, strictPort: true },
  build: {
    target: 'es2022',
    // Maps are still written for local debugging, but the shipped JS no longer
    // points at them; don't upload dist/**/*.map to a public host.
    sourcemap: 'hidden',
    rollupOptions: {
      input: {
        main: './index.html',
        ui: './ui.html',
        jifeng: './jifeng.html',
      },
      output: {
        // Three.js and the vendored VRM runtime change far less often than the
        // game code; a separate chunk keeps them cached across releases.
        manualChunks(id) {
          const path = id.replace(/\\/g, '/');
          if (path.includes('/node_modules/three/') || path.includes('/src/vendor/')) return 'vendor-three';
          return undefined;
        },
      },
    },
  },
});
