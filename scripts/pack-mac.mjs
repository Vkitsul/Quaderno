/**
 * Builds Quaderno for Macs with Apple silicon (M1, M2, M3…) without needing a Mac.
 *
 * electron-builder packages macOS apps only on a Mac. Here what it does is done
 * by hand: take the official Electron for macOS arm64 (downloaded and verified
 * with the published checksums), put the app in Resources/app.asar, replace
 * icon and Info.plist and rewrite the .zip keeping the permissions and the
 * symbolic links of the frameworks, without which the Mac would refuse to
 * start the app.
 *
 * Result: dist/Quaderno-<version>-mac-arm64.zip. The app is not signed with an
 * Apple certificate: it must be allowed at the first start (see "How to install.txt").
 *
 * Usage: npm run pack:mac  (builds the interface and then runs this script)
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

// --- 1. Electron for macOS ------------------------------------------------------------

console.log(`Electron ${electronVersion} for macOS arm64…`)
const electronZip = await downloadArtifact({
  version: electronVersion,
  artifactName: 'electron',
  platform: 'darwin',
  arch: 'arm64'
})

// --- 2. The app in an asar archive -------------------------------------------------------

if (!existsSync(join(ROOT, 'out', 'main', 'index.js'))) {
  throw new Error('Build missing: run "npm run build" first.')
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
// Electron can verify the archive with the hash of its header.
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
  // Replaces the value (even a nested <dict> or <array>) or adds the key.
  const start = xml.indexOf(`<key>${key}</key>`)
  if (start >= 0) {
    const after = start + `<key>${key}</key>`.length
    const open = xml.slice(after).match(/^\s*<(dict|array|string|true|false)\b/)
    if (!open) throw new Error(`Unexpected value for ${key}`)
    const tag = open[1]
    let end
    if (tag === 'true' || tag === 'false') {
      end = xml.indexOf('/>', after) + 2
    } else {
      // The first closing tag at the same level.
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
  // "Open With → Quaderno" for PDFs in Finder.
  out = setRaw(
    out,
    'CFBundleDocumentTypes',
    `<array>
		<dict>
			<key>CFBundleTypeName</key>
			<string>PDF Document</string>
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

// --- 4. New .zip: renamed Electron + app + icon ---------------------------------------------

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

const GUIDE = `Quaderno ${pkg.version} for Mac with Apple silicon (M1, M2, M3, M4)
==================================================================

1. Drag Quaderno.app into the Applications folder.

2. The app is not signed with a paid Apple certificate, so the first time
   macOS blocks it. Open Terminal (Applications → Utilities → Terminal),
   paste these two commands and press Return after each one:

     xattr -cr /Applications/Quaderno.app
     codesign --force --deep --sign - /Applications/Quaderno.app

   The first removes the "downloaded from the Internet" block, the second
   signs the app on your Mac. Do it once (and again only after installing a new version).

3. Open Quaderno from Applications or Launchpad.

Your notes
----------
On Mac the notebook is in Documents/Quaderno (at the first start macOS asks
for permission to use the Documents folder: answer OK).

To have the same notes as on the Windows PC:
- copy the "Quaderno" folder from the PC's Documents to the Mac's Documents
  (with a USB stick or a cloud service);
- or keep the folder in Google Drive (or OneDrive, iCloud Drive) and choose it
  on both computers from Settings → Data → Change…: Quaderno stays in sync by
  itself, changes arrive within a few seconds.
`

console.log('Assembling Quaderno.app…')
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
        // Electron's sample app is not needed: app.asar takes its place.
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
        // Symbolic links are entries whose content is the target path.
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
outZip.addBuffer(Buffer.from(GUIDE, 'utf8'), 'How to install.txt', { mode: 0o100644 })
outZip.end()
await done

console.log(`Done: ${OUT}`)
console.log(`  ${files + 1} files, ${links} symbolic links kept, app.asar ${(asarData.length / 1e6).toFixed(1)} MB`)
