import '@/lib/pdfjs'
import { useEffect, useRef } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import {
  EventBus,
  LinkTarget,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
  SpreadMode
} from 'pdfjs-dist/web/pdf_viewer.mjs'
import 'pdfjs-dist/web/pdf_viewer.css'
import type { Highlight, NormRect } from '@shared/types'

/**
 * Visualizzatore PDF: pagine in colonna, rese solo quando servono, con testo
 * selezionabile, link interni e ricerca. È il componente `PDFViewer` di pdf.js
 * con intorno le aggiunte di Quaderno: filtri notte/luminosità, evidenziazioni
 * salvate a parte e ritaglio di un'area come immagine.
 */

export interface FindOptions {
  again?: boolean
  previous?: boolean
  caseSensitive?: boolean
  entireWord?: boolean
}

export interface FindResult {
  current: number
  total: number
  state: 'found' | 'notFound' | 'wrapped' | 'pending'
}

export interface PdfViewApi {
  readonly viewer: PDFViewer
  goToPage(page: number): void
  next(): void
  prev(): void
  zoomIn(): void
  zoomOut(): void
  setScale(value: string): void
  rotate(delta: number): void
  setSpread(on: boolean): void
  find(query: string, opts?: FindOptions): void
  closeFind(): void
  goToDest(dest: unknown): void
  /** Pagina e coordinate (frazioni della pagina) del centro della vista. */
  scrollToRect(page: number, rect: NormRect): void
}

export interface TextSelectionInfo {
  text: string
  byPage: Map<number, NormRect[]>
  /** Ultimo rettangolo della selezione, in coordinate dello schermo. */
  anchor: DOMRect
}

interface Props {
  doc: PDFDocumentProxy
  initialPage?: number
  initialScale?: string
  filter: string
  dark: boolean
  highlights?: Highlight[]
  cropMode?: boolean
  className?: string
  onReady?(api: PdfViewApi): void
  onPageChange?(page: number, total: number): void
  onScaleChange?(scale: number, presetValue: string | undefined): void
  onTextSelect?(info: TextSelectionInfo | null): void
  onHighlightClick?(h: Highlight, anchor: DOMRect): void
  onCrop?(page: number, rect: NormRect): void
  onFindResult?(r: FindResult): void
}

const FIND_STATES: FindResult['state'][] = ['found', 'notFound', 'wrapped', 'pending']
const PRESETS = new Set(['auto', 'page-width', 'page-fit', 'page-actual'])

/** Unisce i rettangoli della selezione che stanno sulla stessa riga. */
function mergeLineRects(rects: NormRect[]): NormRect[] {
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x)
  const out: NormRect[] = []
  for (const r of sorted) {
    const last = out.at(-1)
    if (
      last &&
      Math.abs(last.y - r.y) < Math.min(last.h, r.h) * 0.5 &&
      r.x <= last.x + last.w + 0.01
    ) {
      const x = Math.min(last.x, r.x)
      const y = Math.min(last.y, r.y)
      const right = Math.max(last.x + last.w, r.x + r.w)
      const bottom = Math.max(last.y + last.h, r.y + r.h)
      Object.assign(last, { x, y, w: right - x, h: bottom - y })
    } else {
      out.push({ ...r })
    }
  }
  return out
}

export function PdfView(props: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  const paintAllRef = useRef<(() => void) | null>(null)
  // Le callback cambiano a ogni render: le si legge sempre dall'ultima versione.
  const propsRef = useRef(props)
  propsRef.current = props

  // --- Creazione del visualizzatore -----------------------------------------
  useEffect(() => {
    const container = containerRef.current!
    const viewerDiv = viewerRef.current!
    const abort = new AbortController()
    const eventBus = new EventBus()
    const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK })
    const findController = new PDFFindController({ eventBus, linkService })
    const viewer = new PDFViewer({
      container,
      viewer: viewerDiv,
      eventBus,
      linkService,
      findController,
      textLayerMode: 1,
      annotationMode: 1,
      annotationEditorMode: -1,
      removePageBorders: false,
      enableAutoLinking: true,
      abortSignal: abort.signal
    } as ConstructorParameters<typeof PDFViewer>[0])
    linkService.setViewer(viewer)

    const { doc, initialPage, initialScale } = propsRef.current
    viewer.setDocument(doc)
    linkService.setDocument(doc, null)

    eventBus.on('pagesinit', () => {
      viewer.currentScaleValue = initialScale || 'page-width'
      if (initialPage && initialPage > 1 && initialPage <= doc.numPages) {
        viewer.currentPageNumber = initialPage
      }
      propsRef.current.onPageChange?.(viewer.currentPageNumber, doc.numPages)
    })
    eventBus.on('pagechanging', (e: { pageNumber: number }) => {
      propsRef.current.onPageChange?.(e.pageNumber, doc.numPages)
    })
    eventBus.on('scalechanging', (e: { scale: number; presetValue?: string }) => {
      propsRef.current.onScaleChange?.(e.scale, e.presetValue)
      requestAnimationFrame(() => paintAll())
    })
    eventBus.on('pagerendered', (e: { pageNumber: number }) => paintPage(e.pageNumber))
    eventBus.on('textlayerrendered', (e: { pageNumber: number }) => paintPage(e.pageNumber))

    const reportFind = (state: number, matches?: { current: number; total: number }): void => {
      propsRef.current.onFindResult?.({
        current: matches?.current ?? 0,
        total: matches?.total ?? 0,
        state: FIND_STATES[state] ?? 'pending'
      })
    }
    eventBus.on('updatefindmatchescount', (e: { matchesCount: { current: number; total: number } }) => {
      reportFind(findController.state ? 0 : 3, e.matchesCount)
    })
    eventBus.on(
      'updatefindcontrolstate',
      (e: { state: number; matchesCount: { current: number; total: number } }) => reportFind(e.state, e.matchesCount)
    )

    // --- Evidenziazioni ----------------------------------------------------
    function paintPage(pageNumber: number): void {
      const pv = viewer.getPageView(pageNumber - 1) as { div: HTMLDivElement } | undefined
      if (!pv?.div) return
      let layer = pv.div.querySelector<HTMLDivElement>(':scope > .hl-layer')
      const list = (propsRef.current.highlights ?? []).filter((h) => h.page === pageNumber)
      if (!list.length) {
        layer?.remove()
        return
      }
      if (!layer) {
        layer = document.createElement('div')
        layer.className = 'hl-layer'
        const canvasWrapper = pv.div.querySelector(':scope > .canvasWrapper')
        if (canvasWrapper) canvasWrapper.after(layer)
        else pv.div.prepend(layer)
      }
      const frag = document.createDocumentFragment()
      for (const h of list) {
        for (const r of h.rects) {
          const el = document.createElement('div')
          el.className = `hl hl-${h.color}${h.comment ? ' has-comment' : ''}`
          el.dataset.id = h.id
          el.style.left = `${r.x * 100}%`
          el.style.top = `${r.y * 100}%`
          el.style.width = `${r.w * 100}%`
          el.style.height = `${r.h * 100}%`
          frag.appendChild(el)
        }
      }
      layer.replaceChildren(frag)
    }

    function paintAll(): void {
      for (let i = 1; i <= viewer.pagesCount; i++) paintPage(i)
    }

    // --- Utilità per coordinate -------------------------------------------
    function pageAtPoint(x: number, y: number): { page: number; rect: DOMRect } | null {
      for (let i = 0; i < viewer.pagesCount; i++) {
        const pv = viewer.getPageView(i) as { div: HTMLDivElement } | undefined
        if (!pv?.div) continue
        const r = pv.div.getBoundingClientRect()
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return { page: i + 1, rect: r }
      }
      return null
    }

    // --- Selezione del testo -----------------------------------------------
    function readSelection(): TextSelectionInfo | null {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
      const range = sel.getRangeAt(0)
      if (!viewerDiv.contains(range.commonAncestorContainer)) return null
      const text = sel.toString().replace(/\s+/g, ' ').trim()
      if (!text) return null
      const byPage = new Map<number, NormRect[]>()
      let anchor: DOMRect | null = null
      for (const r of Array.from(range.getClientRects())) {
        if (r.width < 1 || r.height < 1) continue
        const hit = pageAtPoint(r.left + r.width / 2, r.top + r.height / 2)
        if (!hit) continue
        const pr = hit.rect
        const list = byPage.get(hit.page) ?? []
        list.push({
          x: (r.left - pr.left) / pr.width,
          y: (r.top - pr.top) / pr.height,
          w: r.width / pr.width,
          h: r.height / pr.height
        })
        byPage.set(hit.page, list)
        anchor = r
      }
      if (!anchor || byPage.size === 0) return null
      for (const [p, list] of byPage) byPage.set(p, mergeLineRects(list))
      return { text, byPage, anchor }
    }

    const onMouseUp = (e: MouseEvent): void => {
      if (propsRef.current.cropMode || e.button !== 0) return
      // La selezione si aggiorna dopo il mouseup: si legge al giro successivo.
      setTimeout(() => {
        const info = readSelection()
        if (info) {
          propsRef.current.onTextSelect?.(info)
          return
        }
        propsRef.current.onTextSelect?.(null)
        // Clic senza selezione: forse su un'evidenziazione.
        const hit = pageAtPoint(e.clientX, e.clientY)
        if (!hit) return
        const nx = (e.clientX - hit.rect.left) / hit.rect.width
        const ny = (e.clientY - hit.rect.top) / hit.rect.height
        const h = (propsRef.current.highlights ?? []).find(
          (h) =>
            h.page === hit.page &&
            h.rects.some((r) => nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h)
        )
        if (h) {
          const r = h.rects[h.rects.length - 1]
          const anchor = new DOMRect(
            hit.rect.left + r.x * hit.rect.width,
            hit.rect.top + r.y * hit.rect.height,
            r.w * hit.rect.width,
            r.h * hit.rect.height
          )
          propsRef.current.onHighlightClick?.(h, anchor)
        }
      }, 0)
    }
    container.addEventListener('mouseup', onMouseUp, { signal: abort.signal })

    // --- Ritaglio di un'area ----------------------------------------------
    const onPointerDown = (e: PointerEvent): void => {
      if (!propsRef.current.cropMode || e.button !== 0) return
      const hit = pageAtPoint(e.clientX, e.clientY)
      if (!hit) return
      e.preventDefault()
      e.stopPropagation()
      const pv = viewer.getPageView(hit.page - 1) as { div: HTMLDivElement }
      const box = document.createElement('div')
      box.className = 'crop-box'
      pv.div.appendChild(box)
      const start = { x: e.clientX, y: e.clientY }
      let last: NormRect = { x: 0, y: 0, w: 0, h: 0 }
      const update = (cx: number, cy: number): void => {
        const r = pv.div.getBoundingClientRect()
        const x1 = Math.max(r.left, Math.min(start.x, cx))
        const y1 = Math.max(r.top, Math.min(start.y, cy))
        const x2 = Math.min(r.right, Math.max(start.x, cx))
        const y2 = Math.min(r.bottom, Math.max(start.y, cy))
        last = {
          x: (x1 - r.left) / r.width,
          y: (y1 - r.top) / r.height,
          w: (x2 - x1) / r.width,
          h: (y2 - y1) / r.height
        }
        box.style.left = `${last.x * 100}%`
        box.style.top = `${last.y * 100}%`
        box.style.width = `${last.w * 100}%`
        box.style.height = `${last.h * 100}%`
      }
      const move = (ev: PointerEvent): void => update(ev.clientX, ev.clientY)
      const up = (ev: PointerEvent): void => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        update(ev.clientX, ev.clientY)
        box.remove()
        if (last.w > 0.01 && last.h > 0.01) propsRef.current.onCrop?.(hit.page, last)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    }
    container.addEventListener('pointerdown', onPointerDown, { capture: true, signal: abort.signal })

    // --- Zoom con Ctrl + rotellina (e pizzico sul touchpad) ----------------
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const factor = Math.exp(-e.deltaY / (e.deltaMode === 1 ? 20 : 400))
      viewer.updateScale({ scaleFactor: factor, origin: [e.clientX, e.clientY] })
    }
    container.addEventListener('wheel', onWheel, { passive: false, signal: abort.signal })

    // --- Adattamento quando cambia la larghezza del pannello ---------------
    let raf = 0
    const ro = new ResizeObserver(() => {
      // Scheda nascosta: niente da adattare (lo si fa quando torna visibile).
      if (!container.clientWidth) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const v = viewer.currentScaleValue
        if (v && PRESETS.has(v) && viewer.pagesCount) viewer.currentScaleValue = v
      })
    })
    ro.observe(container)

    const api: PdfViewApi = {
      viewer,
      goToPage(page) {
        if (page >= 1 && page <= viewer.pagesCount) viewer.currentPageNumber = page
      },
      next: () => void viewer.nextPage(),
      prev: () => void viewer.previousPage(),
      zoomIn: () => viewer.increaseScale(),
      zoomOut: () => viewer.decreaseScale(),
      setScale(value) {
        viewer.currentScaleValue = value
      },
      rotate(delta) {
        viewer.pagesRotation = (viewer.pagesRotation + delta + 360) % 360
      },
      setSpread(on) {
        viewer.spreadMode = on ? SpreadMode.ODD : SpreadMode.NONE
      },
      find(query, opts = {}) {
        eventBus.dispatch('find', {
          source: null,
          type: opts.again ? 'again' : '',
          query,
          caseSensitive: Boolean(opts.caseSensitive),
          entireWord: Boolean(opts.entireWord),
          highlightAll: true,
          findPrevious: Boolean(opts.previous),
          matchDiacritics: false
        })
      },
      closeFind() {
        eventBus.dispatch('findbarclose', { source: null })
      },
      goToDest(dest) {
        void linkService.goToDestination(dest as string)
      },
      scrollToRect(page, rect) {
        const pv = viewer.getPageView(page - 1) as { div: HTMLDivElement } | undefined
        if (!pv?.div) {
          viewer.currentPageNumber = page
          return
        }
        const top = pv.div.offsetTop + rect.y * pv.div.clientHeight - container.clientHeight / 3
        container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
      }
    }
    paintAllRef.current = paintAll
    propsRef.current.onReady?.(api)

    return () => {
      ro.disconnect()
      cancelAnimationFrame(raf)
      abort.abort()
      try {
        viewer.cleanup()
      } catch {
        // Il documento può essere già stato distrutto.
      }
      viewerDiv.replaceChildren()
      paintAllRef.current = null
    }
  }, [props.doc])

  // Le evidenziazioni cambiano senza ricreare il visualizzatore.
  useEffect(() => {
    paintAllRef.current?.()
  }, [props.highlights])

  const cls = ['pdf-view', props.dark ? 'is-dark' : '', props.cropMode ? 'is-cropping' : '', props.className ?? '']
    .filter(Boolean)
    .join(' ')

  return (
    <div
      ref={containerRef}
      className={cls}
      style={{ ['--pdf-filter' as string]: props.filter }}
      tabIndex={-1}
    >
      <div ref={viewerRef} className="pdfViewer" />
    </div>
  )
}
