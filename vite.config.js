import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 850, target: 'es2022' },
})
