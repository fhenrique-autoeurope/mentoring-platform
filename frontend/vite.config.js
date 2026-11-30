import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const apiTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // File events from bind mounts can be unreliable in Docker; poll when asked.
    watch: {
      usePolling: process.env.VITE_USE_POLLING === 'true',
    },
    // Forward backend calls to Laravel so the browser talks to one origin
    // (no CORS, and Sanctum session cookies work for the SPA).
    // `xfwd` adds X-Forwarded-Host/Proto/For, so Laravel can build links (e.g.
    // pagination links.next) with the browser's host, not the internal target.
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true, xfwd: true },
      '/sanctum': { target: apiTarget, changeOrigin: true, xfwd: true },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.js'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/**/*.spec.js', 'src/main.js'],
      reporter: ['text-summary', 'lcov', 'cobertura'],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
})
