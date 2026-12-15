import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom')) {
              return 'vendor_react';
            }
            if (id.includes('firebase')) {
              return 'vendor_firebase';
            }
            if (id.includes('leaflet') || id.includes('react-leaflet')) {
              return 'vendor_map';
            }
            if (id.includes('pdfjs-dist') || id.includes('pdf-lib') || id.includes('/pako/')) {
              return 'vendor_pdf';
            }
            return 'vendor';
          }
        }
      }
    }
  }
})
