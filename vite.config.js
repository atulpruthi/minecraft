import { defineConfig } from 'vite'

// Proxy API calls to the local save server.
export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
