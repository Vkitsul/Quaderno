import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Web version of the interface (`npm run preview:ui`).
 *
 * It is the same renderer as the desktop app: when the Electron bridge
 * (`window.quaderno`) is missing, the data goes to IndexedDB instead of the
 * folder on disk, so the app also works in a normal browser.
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
