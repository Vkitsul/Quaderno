/**
 * Copia in `src/renderer/public/pdfjs/` i file di supporto di pdf.js:
 *
 *   cmaps/           tabelle dei caratteri per PDF con font asiatici
 *   standard_fonts/  i 14 font standard, usati quando il PDF non li incorpora
 *   wasm/            decodificatori JBIG2 e JPEG 2000 (scansioni) e profili colore
 *   iccs/            profilo colore CMYK
 *
 * Senza, molti PDF scansionati mostrerebbero pagine vuote. Vite serve la
 * cartella `public` così com'è, sia in sviluppo sia nel pacchetto finale.
 * Gira da solo dopo `npm install`.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = resolve(ROOT, 'node_modules', 'pdfjs-dist')
const OUT = resolve(ROOT, 'src', 'renderer', 'public', 'pdfjs')

if (!existsSync(SRC)) {
  console.warn('pdfjs-dist non installato: salto la copia dei file di supporto.')
  process.exit(0)
}

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(resolve(SRC, dir), resolve(OUT, dir), { recursive: true })
}
console.log('File di supporto di pdf.js copiati in', OUT)
