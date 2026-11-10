import { app } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/**
 * "Apri con → Quaderno" sui PDF in Esplora risorse.
 *
 * L'installatore scrive nel registro il percorso dell'app una volta sola. Se
 * poi la cartella si sposta (o si usa la versione portatile) Windows continua
 * a cercarla nel posto vecchio: "Apri con" non fa nulla e i PDF restano senza
 * icona. Per questo l'app, quando si accorge di essere in un posto diverso da
 * quello registrato, rimette a posto le voci. Sono voci dell'utente
 * (HKCU\Software\Classes): non servono permessi di amministratore.
 */

const PROG_ID = 'Quaderno.PDF'
/** Nome usato dall'installatore fino alla versione 0.3.0. */
const OLD_PROG_ID = 'Documento PDF'
/** Cambia quando cambia ciò che si registra: forza una nuova registrazione. */
const SCHEMA = 2

function reg(args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('reg.exe', args, { windowsHide: true }, (err, stdout) => resolve(err ? null : stdout))
  })
}

/** Valore di una voce del registro (null se non c'è). `name` null = valore predefinito. */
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

/** Avvisa Esplora risorse che le associazioni sono cambiate (icone e menu "Apri con"). */
function notifyShell(): void {
  const script =
    "Add-Type -Namespace Quaderno -Name Shell -MemberDefinition '[DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int e, int f, System.IntPtr a, System.IntPtr b);';" +
    '[Quaderno.Shell]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)'
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true }, () => undefined)
}

export async function registerPdfAssociation(): Promise<void> {
  if (process.platform !== 'win32') return
  // Per le prove si può scrivere altrove nel registro (e solo allora anche fuori dall'app installata).
  const testRoot = process.env.QUADERNO_ASSOC_ROOT
  if (!testRoot && (!app.isPackaged || process.env.QUADERNO_USER_DATA || process.env.QUADERNO_VAULT)) return
  const root = testRoot ?? 'HKCU\\Software\\Classes'
  // Dove Esplora risorse ricorda le app scelte per i PDF.
  const fileExts = testRoot
    ? `${testRoot}\\FileExts\\.pdf`
    : 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf'

  // La versione portatile si estrae ogni volta in una cartella temporanea: conta il suo .exe.
  const portable = process.env.PORTABLE_EXECUTABLE_FILE
  const exe = portable || process.execPath
  const stampFile = path.join(app.getPath('userData'), 'file-association.json')
  if (!testRoot) {
    try {
      const stamp = JSON.parse(fs.readFileSync(stampFile, 'utf8')) as { exe?: string; schema?: number }
      if (stamp.exe === exe && stamp.schema === SCHEMA) return
    } catch {
      // Prima volta (o file illeggibile): si registra.
    }
  }

  const docIcon = path.join(process.resourcesPath, 'pdf.ico')
  const appIcon = `"${exe}",0`
  const icon = !portable && fs.existsSync(docIcon) ? docIcon : appIcon
  const command = `"${exe}" "%1"`

  const cls = `${root}\\${PROG_ID}`
  await write(cls, null, 'Documento PDF')
  await write(`${cls}\\DefaultIcon`, null, icon)
  await write(`${cls}\\shell`, null, 'open')
  await write(`${cls}\\shell\\open`, null, 'Apri con Quaderno')
  await write(`${cls}\\shell\\open\\command`, null, command)
  // Nome e icona con cui l'app compare nell'elenco "Apri con".
  await write(`${cls}\\Application`, 'ApplicationName', 'Quaderno')
  await write(`${cls}\\Application`, 'ApplicationIcon', appIcon)
  const appKey = `${root}\\Applications\\${path.basename(exe)}`
  await write(appKey, 'FriendlyAppName', 'Quaderno')
  await write(`${appKey}\\DefaultIcon`, null, appIcon)
  await write(`${appKey}\\SupportedTypes`, '.pdf', '')
  await write(`${appKey}\\shell\\open\\command`, null, command)
  await write(`${root}\\.pdf\\OpenWithProgids`, PROG_ID, '')

  // La voce delle versioni precedenti puntava al percorso d'installazione di allora.
  const oldCls = `${root}\\${OLD_PROG_ID}`
  const oldCommand = await read(`${oldCls}\\shell\\open\\command`, null)
  if (oldCommand && /quaderno/i.test(oldCommand)) {
    // Nell'elenco "Apri con" basta la voce nuova.
    await remove(`${root}\\.pdf\\OpenWithProgids`, OLD_PROG_ID)
    await remove(`${fileExts}\\OpenWithProgids`, OLD_PROG_ID)
    const chosen = [
      await read(`${fileExts}\\UserChoice`, 'ProgId'),
      await read(`${fileExts}\\UserChoiceLatest\\ProgId`, 'ProgId')
    ]
    if (chosen.includes(OLD_PROG_ID)) {
      // È il lettore scelto con "Usa sempre". Windows protegge quella scelta e un'app non
      // può cambiarla: si fa invece puntare la voce vecchia all'app di adesso.
      await write(`${oldCls}\\DefaultIcon`, null, icon)
      await write(`${oldCls}\\shell\\open`, null, 'Apri con Quaderno')
      await write(`${oldCls}\\shell\\open\\command`, null, command)
    } else {
      await remove(oldCls)
    }
    const pdf = `${root}\\.pdf`
    if ((await read(pdf, null)) === OLD_PROG_ID) await write(pdf, null, PROG_ID)
    const backup = await read(pdf, `${OLD_PROG_ID}_backup`)
    if (backup !== null) {
      // Così disinstallando si torna al lettore di prima, non alla voce vecchia.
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
      // Si riproverà al prossimo avvio.
    }
  }
}
