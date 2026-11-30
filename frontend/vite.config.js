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
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/sanctum': { target: apiTarget, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.js'],
  },
})
