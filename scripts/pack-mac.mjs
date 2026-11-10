/**
 * Crea Quaderno per Mac con processore Apple (M1, M2, M3…) senza bisogno di un Mac.
 *
 * electron-builder prepara le app per macOS solo su un Mac. Qui si fa a mano
 * ciò che fa lui: si prende l'Electron ufficiale per macOS arm64 (scaricato e
 * verificato con i checksum pubblicati), si mette l'app in Resources/app.asar,
 * si sostituiscono icona e Info.plist e si riscrive lo .zip conservando i
 * permessi e i collegamenti simbolici dei framework, senza i quali il Mac
 * rifiuterebbe di avviare l'app.
 *
 * Risultato: dist/Quaderno-<versione>-mac-arm64.zip. L'app non è firmata con un
 * certificato Apple: al primo avvio va autorizzata (vedi "Come installare.txt").
 *
 * Uso: npm run pack:mac  (compila l'interfaccia e poi esegue questo script)
 */

import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { downloadArtifact } = await import('@electron/get')
const asar = require('@electron/asar')
const yauzl = require('yauzl')
const yazl = require('yazl')

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const electronVersion = JSON.parse(readFileSync(join(ROOT, 'node_modules', 'electron', 'package.json'), 'utf8')).version
const APP = 'Quaderno'
const BUNDLE_ID = 'it.quaderno.app'
const OUT = join(ROOT, 'dist', `${APP}-${pkg.version}-mac-arm64.zip`)

// --- 1. Electron per macOS ----------------------------------------------------------

console.log(`Electron ${electronVersion} per macOS arm64…`)
const electronZip = await downloadArtifact({
  version: electronVersion,
  artifactName: 'electron',
  platform: 'darwin',
  arch: 'arm64'
})

// --- 2. L'app in un archivio asar ---------------------------------------------------------

if (!existsSync(join(ROOT, 'out', 'main', 'index.js'))) {
  throw new Error('Manca la compilazione: esegui prima "npm run build".')
}
const stage = join(tmpdir(), `quaderno-mac-${process.pid}`)
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
for (const dir of ['main', 'preload', 'renderer']) {
  cpSync(join(ROOT, 'out', dir), join(stage, 'out', dir), {
    recursive: true,
    filter: (src) => !src.includes('__test')
  })
}
writeFileSync(
  join(stage, 'package.json'),
  JSON.stringify(
    {
      name: pkg.name,
      productName: APP,
      version: pkg.version,
      description: pkg.description,
      author: pkg.author,
      license: pkg.license,
      main: pkg.main
    },
    null,
    2
  )
)
const asarPath = join(tmpdir(), `quaderno-app-${process.pid}.asar`)
await asar.createPackage(stage, asarPath)
const asarData = readFileSync(asarPath)
// Electron può verificare l'archivio con l'impronta della sua intestazione.
const { headerString } = asar.getRawHeader(asarPath)
const asarHash = createHash('sha256').update(headerString).digest('hex')
rmSync(stage, { recursive: true, force: true })
rmSync(asarPath, { force: true })

// --- 3. Info.plist --------------------------------------------------------------------------

function setString(xml, key, value) {
  const re = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`)
  if (re.test(xml)) return xml.replace(re, `$1${value}$2`)
  return xml.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${key}</key>\n\t<string>${value}</string>\n</dict>\n</plist>\n`)
}

function setRaw(xml, key, rawValue) {
  // Sostituisce il valore (anche un <dict> o <array> annidato) oppure aggiunge la chiave.
  const start = xml.indexOf(`<key>${key}</key>`)
  if (start >= 0) {
    const after = start + `<key>${key}</key>`.length
    const open = xml.slice(after).match(/^\s*<(dict|array|string|true|false)\b/)
    if (!open) throw new Error(`Valore inatteso per ${key}`)
    const tag = open[1]
    let end
    if (tag === 'true' || tag === 'false') {
      end = xml.indexOf('/>', after) + 2
    } else {
      // Il primo tag di chiusura allo stesso livello.
      let depth = 0
      const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g')
      re.lastIndex = after
      let m
      while ((m = re.exec(xml))) {
        depth += m[1] ? -1 : 1
        if (depth === 0) {
          end = m.index + m[0].length
          break
        }
      }
    }
    return xml.slice(0, start) + `<key>${key}</key>\n\t${rawValue}` + xml.slice(end)
  }
  return xml.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${key}</key>\n\t${rawValue}\n</dict>\n</plist>\n`)
}

function patchPlist(xml) {
  let out = xml
  out = setString(out, 'CFBundleDisplayName', APP)
  out = setString(out, 'CFBundleName', APP)
  out = setString(out, 'CFBundleIdentifier', BUNDLE_ID)
  out = setString(out, 'CFBundleShortVersionString', pkg.version)
  out = setString(out, 'CFBundleVersion', pkg.version)
  out = setString(out, 'LSApplicationCategoryType', 'public.app-category.education')
  out = setString(out, 'NSHumanReadableCopyright', `© ${new Date().getFullYear()} ${pkg.author}`)
  out = setRaw(
    out,
    'ElectronAsarIntegrity',
    `<dict>
		<key>Resources/app.asar</key>
		<dict>
			<key>algorithm</key>
			<string>SHA256</string>
			<key>hash</key>
			<string>${asarHash}</string>
		</dict>
	</dict>`
  )
  // "Apri con → Quaderno" sui PDF nel Finder.
  out = setRaw(
    out,
    'CFBundleDocumentTypes',
    `<array>
		<dict>
			<key>CFBundleTypeName</key>
			<string>Documento PDF</string>
			<key>CFBundleTypeRole</key>
			<string>Viewer</string>
			<key>LSHandlerRank</key>
			<string>Alternate</string>
			<key>LSItemContentTypes</key>
			<array>
				<string>com.adobe.pdf</string>
			</array>
		</dict>
	</array>`
  )
  return out
}

// --- 4. Nuovo .zip: Electron rinominato + app + icona ----------------------------------------

function readEntry(zip, entry) {
  return new Promise((res, rej) => {
    zip.openReadStream(entry, (err, stream) => {
      if (err) return rej(err)
      const chunks = []
      stream.on('data', (c) => chunks.push(c))
      stream.on('end', () => res(Buffer.concat(chunks)))
      stream.on('error', rej)
    })
  })
}

const GUIDE = `Quaderno ${pkg.version} per Mac con processore Apple (M1, M2, M3, M4)
==================================================================

1. Trascina Quaderno.app nella cartella Applicazioni.

2. L'app non è firmata con un certificato Apple a pagamento, quindi la prima
   volta macOS la blocca. Apri il Terminale (Applicazioni → Utility →
   Terminale), incolla questi due comandi e premi Invio dopo ciascuno:

     xattr -cr /Applications/Quaderno.app
     codesign --force --deep --sign - /Applications/Quaderno.app

   Il primo toglie il "blocco da Internet", il secondo firma l'app sul tuo Mac.
   Va fatto una volta sola (e di nuovo solo se installi una versione nuova).

3. Apri Quaderno da Applicazioni o da Launchpad.

I tuoi appunti
--------------
Su Mac il quaderno si trova in Documenti/Quaderno (al primo avvio macOS chiede
il permesso di usare la cartella Documenti: rispondi OK).

Per avere gli stessi appunti del PC Windows:
- copia la cartella "Quaderno" dai Documenti del PC ai Documenti del Mac
  (con una chiavetta, AirDrop da un altro Mac, o un servizio cloud);
- oppure metti la cartella in Google Drive (o OneDrive, iCloud Drive) e su
  entrambi i computer scegli quella cartella da Impostazioni → Dati → Cambia…:
  Quaderno resta sincronizzato da solo, le modifiche arrivano in pochi secondi.
`

console.log('Composizione di Quaderno.app…')
mkdirSync(dirname(OUT), { recursive: true })
const icns = readFileSync(join(ROOT, 'build', 'icon.icns'))
const outZip = new yazl.ZipFile()
const done = new Promise((res, rej) => {
  const ws = createWriteStream(OUT)
  ws.on('close', res)
  ws.on('error', rej)
  outZip.outputStream.pipe(ws)
})

const src = await new Promise((res, rej) =>
  yauzl.open(electronZip, { lazyEntries: true, autoClose: true }, (err, z) => (err ? rej(err) : res(z)))
)

let files = 0
let links = 0
await new Promise((res, rej) => {
  src.on('error', rej)
  src.on('end', res)
  src.on('entry', async (entry) => {
    try {
      const name = entry.fileName
      if (!name.startsWith('Electron.app/')) return src.readEntry()
      const target = `${APP}.app/${name.slice('Electron.app/'.length)}`
      const mode = (entry.externalFileAttributes >>> 16) & 0xffff
      const mtime = entry.getLastModDate()
      if (name.endsWith('/')) {
        outZip.addEmptyDirectory(target, { mode: mode || 0o40755, mtime })
      } else if (name === 'Electron.app/Contents/Resources/default_app.asar') {
        // L'app d'esempio di Electron non serve: al suo posto c'è app.asar.
      } else if (name === 'Electron.app/Contents/Resources/electron.icns') {
        outZip.addBuffer(icns, target, { mode: 0o100644, mtime })
        files++
      } else if (name === 'Electron.app/Contents/Info.plist') {
        const xml = (await readEntry(src, entry)).toString('utf8')
        outZip.addBuffer(Buffer.from(patchPlist(xml), 'utf8'), target, { mode: 0o100644, mtime })
        files++
      } else {
        const data = await readEntry(src, entry)
        const isLink = (mode & 0o170000) === 0o120000
        // I collegamenti simbolici sono voci il cui contenuto è il percorso di destinazione.
        outZip.addBuffer(data, target, { mode, mtime, compress: !isLink })
        if (isLink) links++
        else files++
      }
      src.readEntry()
    } catch (err) {
      rej(err)
    }
  })
  src.readEntry()
})

outZip.addBuffer(asarData, `${APP}.app/Contents/Resources/app.asar`, { mode: 0o100644 })
outZip.addBuffer(Buffer.from(GUIDE, 'utf8'), 'Come installare.txt', { mode: 0o100644 })
outZip.end()
await done

console.log(`Fatto: ${OUT}`)
console.log(`  ${files + 1} file, ${links} collegamenti simbolici conservati, app.asar ${(asarData.length / 1e6).toFixed(1)} MB`)
