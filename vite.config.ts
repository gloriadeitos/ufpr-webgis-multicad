import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE ?? '/ufpr-webgis-multicad/',
  plugins: [
    react(),
    tailwindcss(),
  ],
  build: {
    cssMinify: false,
  },
})
