/**
 * Generates build/icon.ico (and build/icon.png for previewing) without
 * dependencies, plus build/pdf.ico: the icon of PDFs opened with Quaderno in File Explorer.
 *
 * An .ico is an index followed by PNG images, and a PNG takes a few lines to
 * write with zlib: no graphics library is needed for a single static file.
 *
 * Design: rounded square with a blue → purple gradient and a white open
 * notebook, with a few lines of text on the pages. Each pixel is a 4×4
 * sampling of the shape, so the edges stay smooth at every size.
 */

import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = resolve(HERE, '..', 'build')
const SIZES = [16, 24, 32, 48, 64, 128, 256]

// --- PNG -------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), data])), 8 + data.length)
  return out
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

// --- Drawing (coordinates on a 256 × 256 canvas) --------------------------------

function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x, x1 - r))
  const cy = Math.max(y0 + r, Math.min(y, y1 - r))
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= x0 && x <= x1 && y >= y0 && y <= y1
}

/** Convex polygon (vertices clockwise). */
function inPolygon(x, y, pts) {
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]
    const [bx, by] = pts[(i + 1) % pts.length]
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0) return false
  }
  return true
}

const LEFT_PAGE = [
  [44, 78],
  [123, 94],
  [123, 196],
  [44, 180]
]
const RIGHT_PAGE = [
  [133, 94],
  [212, 78],
  [212, 180],
  [133, 196]
]

/** Line of text on the left page (follows the slant of the page). */
function leftLine(x, y, k, len) {
  const x0 = 58
  const x1 = x0 + len
  if (x < x0 || x > x1) return false
  const base = 104 + k * 18 + ((x - 44) / 79) * 16
  return y >= base && y <= base + 5
}

function rightLine(x, y, k, len) {
  const x1 = 198
  const x0 = x1 - len
  if (x < x0 || x > x1) return false
  const base = 104 + k * 18 + ((212 - x) / 79) * 16
  return y >= base && y <= base + 5
}

const LINES_L = [52, 44, 52, 30]
const LINES_R = [52, 40, 52, 46]

/** Color (RGBA 0..1) of point (x, y) of the 256 × 256 canvas. */
function sample(x, y) {
  if (!inRoundedRect(x, y, 8, 8, 248, 248, 56)) return [0, 0, 0, 0]
  // Background: diagonal blue → purple gradient.
  const t = Math.min(1, Math.max(0, (x + y - 16) / 464))
  let r = 0x3b + (0x7c - 0x3b) * t
  let g = 0x8e + (0x5c - 0x8e) * t
  let b = 0xe6 + (0xe0 - 0xe6) * t
  // Soft shadow under the notebook.
  if (inPolygon(x, y - 8, LEFT_PAGE) || inPolygon(x, y - 8, RIGHT_PAGE)) {
    r *= 0.82
    g *= 0.82
    b *= 0.86
  }
  const onLeft = inPolygon(x, y, LEFT_PAGE)
  const onRight = inPolygon(x, y, RIGHT_PAGE)
  if (onLeft || onRight) {
    r = 255
    g = 255
    b = 255
    const line = onLeft
      ? LINES_L.some((len, k) => leftLine(x, y, k, len))
      : LINES_R.some((len, k) => rightLine(x, y, k, len))
    if (line) {
      r = 0x9f
      g = 0xb8
      b = 0xf0
    }
  }
  return [r / 255, g / 255, b / 255, 1]
}

/**
 * `scale` < 1 shrinks the drawing to the center of the canvas: Mac icons
 * leave a transparent margin around the rounded square.
 */
function render(size, scale = 1, sampler = sample) {
  const px = Buffer.alloc(size * size * 4)
  const ss = 4
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (((x + (sx + 0.5) / ss) / size) * 256 - 128) / scale + 128
          const v = (((y + (sy + 0.5) / ss) / size) * 256 - 128) / scale + 128
          const [cr, cg, cb, ca] = sampler(u, v)
          r += cr * ca
          g += cg * ca
          b += cb * ca
          a += ca
        }
      }
      const i = (y * size + x) * 4
      const n = ss * ss
      px[i] = a ? Math.round((r / a) * 255) : 0
      px[i + 1] = a ? Math.round((g / a) * 255) : 0
      px[i + 2] = a ? Math.round((b / a) * 255) : 0
      px[i + 3] = Math.round((a / n) * 255)
    }
  }
  return encodePng(size, px)
}

// --- PDF icon: a sheet with a folded corner and Quaderno's badge ----------------

const PAGE = { x0: 40, y0: 12, x1: 208, y1: 244, r: 14, fold: 52, edge: 6 }
const BADGE = { x: 108, y: 116, size: 136 }

/** Point under the diagonal of the folded corner (inside the sheet). */
function belowFold(x, y, inset = 0) {
  return x - (PAGE.x1 - PAGE.fold) - (y - PAGE.y0) <= -inset * Math.SQRT2
}

function sampleDoc(x, y) {
  // Badge at the bottom right, separated from the sheet by a thin white border.
  const u = ((x - BADGE.x) / BADGE.size) * 256
  const v = ((y - BADGE.y) / BADGE.size) * 256
  if (inRoundedRect(u, v, -6, -6, 262, 262, 70)) {
    const s = sample(u, v)
    return s[3] ? s : [1, 1, 1, 1]
  }
  const inCorner = x > PAGE.x1 - PAGE.fold && y < PAGE.y0 + PAGE.fold
  if (!inRoundedRect(x, y, PAGE.x0, PAGE.y0, PAGE.x1, PAGE.y1, PAGE.r)) {
    // The rounded rectangle cuts the corner, but the fold must be drawn anyway.
    if (!(inCorner && x <= PAGE.x1 && y >= PAGE.y0)) return [0, 0, 0, 0]
  }
  if (inCorner && !belowFold(x, y)) return [0, 0, 0, 0]
  // The triangle of the fold.
  const foldTri = x >= PAGE.x1 - PAGE.fold && y <= PAGE.y0 + PAGE.fold && y - PAGE.y0 >= x - (PAGE.x1 - PAGE.fold)
  const e = PAGE.edge
  const border =
    !inRoundedRect(x, y, PAGE.x0 + e, PAGE.y0 + e, PAGE.x1 - e, PAGE.y1 - e, PAGE.r - e) ||
    (inCorner && !belowFold(x, y, e))
  if (border) return [0x9a / 255, 0xa3 / 255, 0xb5 / 255, 1]
  if (foldTri) {
    const edgeOfFold = x - (PAGE.x1 - PAGE.fold) < e || y > PAGE.y0 + PAGE.fold - e
    return edgeOfFold ? [0x9a / 255, 0xa3 / 255, 0xb5 / 255, 1] : [0xdd / 255, 0xe2 / 255, 0xec / 255, 1]
  }
  // Lines of text in the upper part of the sheet.
  const lines = [
    [44, 128],
    [72, 150],
    [100, 136],
    [128, 104]
  ]
  for (const [ly, len] of lines) {
    if (y >= ly && y <= ly + 10 && x >= 62 && x <= 62 + len) return [0xc3 / 255, 0xcb / 255, 0xdb / 255, 1]
  }
  return [1, 1, 1, 1]
}

// --- ICO ---------------------------------------------------------------------------

function writeIco(file, pngs) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(SIZES.length, 4)
  const dir = Buffer.alloc(16 * SIZES.length)
  let offset = 6 + dir.length
  SIZES.forEach((s, i) => {
    const e = i * 16
    dir[e] = s >= 256 ? 0 : s
    dir[e + 1] = s >= 256 ? 0 : s
    dir.writeUInt16LE(1, e + 4)
    dir.writeUInt16LE(32, e + 6)
    dir.writeUInt32LE(pngs[i].length, e + 8)
    dir.writeUInt32LE(offset, e + 12)
    offset += pngs[i].length
  })
  writeFileSync(resolve(OUT_DIR, file), Buffer.concat([header, dir, ...pngs]))
}

mkdirSync(OUT_DIR, { recursive: true })
const pngs = SIZES.map((s) => render(s))
writeIco('icon.ico', pngs)
writeFileSync(resolve(OUT_DIR, 'icon.png'), pngs[pngs.length - 1])
const docPngs = SIZES.map((s) => render(s, 1, sampleDoc))
writeIco('pdf.ico', docPngs)
writeFileSync(resolve(OUT_DIR, 'pdf.png'), docPngs[docPngs.length - 1])

// --- ICNS (Mac) ----------------------------------------------------------------------
//
// An .icns is "icns" + total length, then one entry per size: four-letter
// code, entry length and a PNG. The square takes 86% of the canvas, like the
// macOS system icons.

const MAC_SCALE = 206 / 240
const ICNS_TYPES = [
  ['icp4', 16],
  ['icp5', 32],
  ['icp6', 64],
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
  ['ic10', 1024],
  ['ic11', 32],
  ['ic12', 64],
  ['ic13', 256],
  ['ic14', 512]
]
const macPngs = new Map()
const icnsEntries = ICNS_TYPES.map(([type, size]) => {
  if (!macPngs.has(size)) macPngs.set(size, render(size, MAC_SCALE))
  const png = macPngs.get(size)
  const head = Buffer.alloc(8)
  head.write(type, 0, 'latin1')
  head.writeUInt32BE(png.length + 8, 4)
  return Buffer.concat([head, png])
})
const icnsBody = Buffer.concat(icnsEntries)
const icnsHead = Buffer.alloc(8)
icnsHead.write('icns', 0, 'latin1')
icnsHead.writeUInt32BE(icnsBody.length + 8, 4)
writeFileSync(resolve(OUT_DIR, 'icon.icns'), Buffer.concat([icnsHead, icnsBody]))
writeFileSync(resolve(OUT_DIR, 'icon-mac.png'), macPngs.get(512))
console.log('Icons written to', OUT_DIR, '(icon.ico, pdf.ico, icon.icns)')
