import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { apiOrigin } from './src/utils/apiOrigin.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  // Stop the build here: a wrong address would otherwise only show up as failing requests on the live site.
  if (!apiOrigin(env.VITE_API_BASE_URL) && env.VERCEL) throw new Error('Set VITE_API_BASE_URL: on Vercel the backend has its own address')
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
