import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Versione web dell'interfaccia (`npm run preview:ui`).
 *
 * È lo stesso renderer dell'app desktop: quando manca il ponte Electron
 * (`window.quaderno`) i dati finiscono in IndexedDB invece che nella cartella
 * su disco, quindi l'app funziona anche in un normale browser.
 */
export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@': resolve(__dirname, 'src/renderer/src')
    }
  },
  plugins: [react()],
  build: { target: 'chrome140', outDir: resolve(__dirname, 'out/web') },
  worker: { format: 'es' },
  server: { port: 5299, strictPort: true }
})
