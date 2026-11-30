import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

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
    // Forward API calls to Laravel so the browser talks to one origin.
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
