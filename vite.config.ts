import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['three']
  },
  server: {
    proxy: {
      // Proxy LightX API requests to bypass CORS
      '/api/lightx': {
        target: 'https://api.lightxeditor.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/lightx/, ''),
        secure: true,
      }
    }
  }
})
