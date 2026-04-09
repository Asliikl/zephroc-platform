import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/appstore': {
        target: 'https://api.appstoreconnect.apple.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/appstore/, ''),
        secure: true,
      },
    },
  },
})
