import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      port: 5180,
      strictPort: true, // never end up next to, or mistaken for, another project's server
      // Same origin in development, so the backend needs no CORS exception.
      proxy: { '/api': { target: env.BACKEND_URL || 'http://localhost:8080', changeOrigin: true } },
    },
    test: { environment: 'node' },
  }
})
