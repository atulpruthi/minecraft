import { defineConfig, loadEnv } from 'vite'

// Proxy API calls to the local save server.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const port = Number(env.PORT ?? 8787)

  return {
    server: {
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${port}`,
          changeOrigin: true,
          ws: true,
        },
      },
    },
  }
})
