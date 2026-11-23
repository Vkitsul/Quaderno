import { app } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/**
 * "Open with → Quaderno" for PDFs in File Explorer.
 *
 * The installer writes the app's path to the registry only once. If the
 * folder then moves (or the portable version is used) Windows keeps looking
 * for it in the old place: "Open with" does nothing and PDFs have no icon.
 * So when the app notices it is somewhere other than the registered place,
 * it fixes the entries. They are per-user entries
 * (HKCU\Software\Classes): no administrator rights needed.
 */

const PROG_ID = 'Quaderno.PDF'
/** Name used by the installer up to version 0.3.0 (a registry key, so it stays as it was). */
const OLD_PROG_ID = 'Documento PDF'
/** Changes when what gets registered changes: forces a new registration. */
const SCHEMA = 3

function reg(args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('reg.exe', args, { windowsHide: true }, (err, stdout) => resolve(err ? null : stdout))
  })
}

/** Value of a registry entry (null if missing). `name` null = default value. */
async function read(key: string, name: string | null): Promise<string | null> {
  const out = await reg(['query', key, ...(name === null ? ['/ve'] : ['/v', name])])
  if (out === null) return null
  const m = /REG_[A-Z_]+ {2,}(.*)$/m.exec(out)
  return m ? m[1].trim() : ''
}

function write(key: string, name: string | null, data: string): Promise<string | null> {
  return reg(['add', key, ...(name === null ? ['/ve'] : ['/v', name]), '/t', 'REG_SZ', '/d', data, '/f'])
}

function remove(key: string, name?: string): Promise<string | null> {
  return reg(['delete', key, ...(name === undefined ? [] : ['/v', name]), '/f'])
}

/** Tells File Explorer that the associations changed (icons and "Open with" menu). */
function notifyShell(): void {
  const script =
    "Add-Type -Namespace Quaderno -Name Shell -MemberDefinition '[DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int e, int f, System.IntPtr a, System.IntPtr b);';" +
    '[Quaderno.Shell]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)'
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true }, () => undefined)
}

export async function registerPdfAssociation(): Promise<void> {
  if (process.platform !== 'win32') return
  // Tests may write elsewhere in the registry (and only then also outside the installed app).
  const testRoot = process.env.QUADERNO_ASSOC_ROOT
  if (!testRoot && (!app.isPackaged || process.env.QUADERNO_USER_DATA || process.env.QUADERNO_VAULT)) return
  const root = testRoot ?? 'HKCU\\Software\\Classes'
  // Where File Explorer remembers the apps chosen for PDFs.
  const fileExts = testRoot
    ? `${testRoot}\\FileExts\\.pdf`
    : 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf'

  // The portable version extracts itself to a temporary folder every time: its .exe is what counts.
  const portable = process.env.PORTABLE_EXECUTABLE_FILE
  const exe = portable || process.execPath
  const stampFile = path.join(app.getPath('userData'), 'file-association.json')
  if (!testRoot) {
    try {
      const stamp = JSON.parse(fs.readFileSync(stampFile, 'utf8')) as { exe?: string; schema?: number }
      if (stamp.exe === exe && stamp.schema === SCHEMA) return
    } catch {
      // First time (or unreadable file): register.
    }
  }

  const docIcon = path.join(process.resourcesPath, 'pdf.ico')
  const appIcon = `"${exe}",0`
  const icon = !portable && fs.existsSync(docIcon) ? docIcon : appIcon
  const command = `"${exe}" "%1"`

  const cls = `${root}\\${PROG_ID}`
  await write(cls, null, 'PDF Document')
  await write(`${cls}\\DefaultIcon`, null, icon)
  await write(`${cls}\\shell`, null, 'open')
  await write(`${cls}\\shell\\open`, null, 'Open with Quaderno')
  await write(`${cls}\\shell\\open\\command`, null, command)
  // Name and icon the app shows in the "Open with" list.
  await write(`${cls}\\Application`, 'ApplicationName', 'Quaderno')
  await write(`${cls}\\Application`, 'ApplicationIcon', appIcon)
  const appKey = `${root}\\Applications\\${path.basename(exe)}`
  await write(appKey, 'FriendlyAppName', 'Quaderno')
  await write(`${appKey}\\DefaultIcon`, null, appIcon)
  await write(`${appKey}\\SupportedTypes`, '.pdf', '')
  await write(`${appKey}\\shell\\open\\command`, null, command)
  await write(`${root}\\.pdf\\OpenWithProgids`, PROG_ID, '')

  // The entry of previous versions pointed to the install path of the time.
  const oldCls = `${root}\\${OLD_PROG_ID}`
  const oldCommand = await read(`${oldCls}\\shell\\open\\command`, null)
  if (oldCommand && /quaderno/i.test(oldCommand)) {
    // In the "Open with" list the new entry is enough.
    await remove(`${root}\\.pdf\\OpenWithProgids`, OLD_PROG_ID)
    await remove(`${fileExts}\\OpenWithProgids`, OLD_PROG_ID)
    const chosen = [
      await read(`${fileExts}\\UserChoice`, 'ProgId'),
      await read(`${fileExts}\\UserChoiceLatest\\ProgId`, 'ProgId')
    ]
    if (chosen.includes(OLD_PROG_ID)) {
      // It is the reader chosen with "Always use". Windows protects that choice and an app
      // cannot change it: so the old entry is pointed to the current app instead.
      await write(`${oldCls}\\DefaultIcon`, null, icon)
      await write(`${oldCls}\\shell\\open`, null, 'Open with Quaderno')
      await write(`${oldCls}\\shell\\open\\command`, null, command)
    } else {
      await remove(oldCls)
    }
    const pdf = `${root}\\.pdf`
    if ((await read(pdf, null)) === OLD_PROG_ID) await write(pdf, null, PROG_ID)
    const backup = await read(pdf, `${OLD_PROG_ID}_backup`)
    if (backup !== null) {
      // So uninstalling goes back to the previous reader, not to the old entry.
      const current = await read(pdf, `${PROG_ID}_backup`)
      if (current === null || current === OLD_PROG_ID) await write(pdf, `${PROG_ID}_backup`, backup)
      await remove(pdf, `${OLD_PROG_ID}_backup`)
    }
  }

  notifyShell()
  if (!testRoot) {
    try {
      fs.writeFileSync(stampFile, JSON.stringify({ exe, schema: SCHEMA }))
    } catch {
      // Will retry at the next start.
    }
  }
}
