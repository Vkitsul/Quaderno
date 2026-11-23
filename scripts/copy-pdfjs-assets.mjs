/**
 * Copies pdf.js support files into `src/renderer/public/pdfjs/`:
 *
 *   cmaps/           character tables for PDFs with Asian fonts
 *   standard_fonts/  the 14 standard fonts, used when the PDF does not embed them
 *   wasm/            JBIG2 and JPEG 2000 decoders (scans) and color profiles
 *   iccs/            CMYK color profile
 *
 * Without them many scanned PDFs would show blank pages. Vite serves the
 * `public` folder as it is, both in development and in the final package.
 * It runs by itself after `npm install`.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = resolve(ROOT, 'node_modules', 'pdfjs-dist')
const OUT = resolve(ROOT, 'src', 'renderer', 'public', 'pdfjs')

if (!existsSync(SRC)) {
  console.warn('pdfjs-dist not installed: skipping the copy of the support files.')
  process.exit(0)
}

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(resolve(SRC, dir), resolve(OUT, dir), { recursive: true })
}
console.log('pdf.js support files copied to', OUT)
