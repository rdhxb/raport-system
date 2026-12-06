import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      // przeglądarka woła /raports/... na porcie Vite, Vite przekazuje do Springa
      // → ten sam origin, CORS niepotrzebny
      '/raports': {
        target: process.env.API_URL ?? 'http://localhost:8082',
        changeOrigin: true,
      },
      // upload of financial statements goes straight to finance-service
      '/finance': {
        target: process.env.FINANCE_API_URL ?? 'http://localhost:8089',
        changeOrigin: true,
      },
    },
  },
})
