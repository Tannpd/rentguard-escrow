import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-v8-[hash].js',
        chunkFileNames: 'assets/[name]-v8-[hash].js',
        assetFileNames: 'assets/[name]-v8-[hash].[ext]'
      }
    }
  }
})
