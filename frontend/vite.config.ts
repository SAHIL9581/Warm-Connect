import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // main chunk is React + Leaflet for the landing map (~160 kB gzip); charts are split per page
  build: { chunkSizeWarningLimit: 700 },
})
