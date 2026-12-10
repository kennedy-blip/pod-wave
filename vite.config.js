import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// POD-WAVE — Champion Stack A, Zero-TypeScript Edition.
// Pure ES2024 JavaScript + Svelte 5 (JS-only <script>). No TypeScript anywhere.
export default defineConfig({
  plugins: [svelte()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      // Local dev only: forward /api/* to the Python parity/proxy harness
      // (scripts/dev-server.py) so the labelled CORS proxy works in preview.
      // On Vercel, /api/* is served by api/podwave.py directly.
      '/api': 'http://127.0.0.1:8787'
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 5173
  },
  build: {
    target: 'es2022',
    outDir: 'dist'
  }
});
