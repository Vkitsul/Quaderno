import { useRef, useState } from 'react'
import { Contrast, Moon, SlidersHorizontal, Sun, SunDim, Coffee, RotateCcw } from 'lucide-react'
import { DEFAULT_PDF_VIEW, useSettings, type PdfView } from '@/store/settings'
import { Popover } from '@/components/Popover'

/**
 * Comandi di lettura sempre visibili nella barra del lettore:
 * - "Inverti": da 0 (PDF originale) a 100% (sfondo nero e testo bianco);
 * - "Luminosità": abbassa la luce del solo PDF.
 * Il pulsante accanto apre le altre regolazioni e alcune combinazioni pronte.
 */

const PRESETS: { name: string; icon: typeof Sun; view: Partial<PdfView> }[] = [
  { name: 'Giorno', icon: Sun, view: { invert: 0, brightness: 1, contrast: 1, warmth: 0 } },
  { name: 'Notte', icon: Moon, view: { invert: 1, brightness: 0.9, contrast: 1, warmth: 0 } },
  { name: 'Notte morbida', icon: SunDim, view: { invert: 0.88, brightness: 0.85, contrast: 0.95, warmth: 0.15 } },
  { name: 'Seppia', icon: Coffee, view: { invert: 0, brightness: 0.95, contrast: 0.95, warmth: 0.6 } }
]

function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  label,
  format
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange(v: number): void
  label: string
  format(v: number): string
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <input
      type="range"
      className="slider"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      title={`${label}: ${format(value)}`}
      style={{ ['--fill' as string]: `${pct}%` }}
      onChange={(e) => onChange(Number(e.target.value))}
      onDoubleClick={() => onChange(label === 'Inverti colori' ? (value > 0.5 ? 0 : 1) : 1)}
    />
  )
}

export function ReadingControls() {
  const view = useSettings((s) => s.pdf)
  const setPdf = useSettings((s) => s.setPdf)
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const pct = (v: number): string => `${Math.round(v * 100)}%`

  return (
    <div className="reading-controls">
      <button
        className={`icon-btn ${view.invert >= 0.5 ? 'on' : ''}`}
        title={view.invert >= 0.5 ? 'Torna ai colori originali' : 'Inverti i colori (sfondo nero, testo bianco)'}
        onClick={() => setPdf({ invert: view.invert >= 0.5 ? 0 : 1 })}
      >
        <Contrast size={16} />
      </button>
      <Slider
        label="Inverti colori"
        value={view.invert}
        min={0}
        max={1}
        onChange={(v) => setPdf({ invert: v })}
        format={pct}
      />
      <span className="reading-sep" />
      <SunDim size={16} className="reading-icon" aria-hidden />
      <Slider
        label="Luminosità"
        value={view.brightness}
        min={0.25}
        max={1.25}
        onChange={(v) => setPdf({ brightness: v })}
        format={pct}
      />
      <button
        ref={btn}
        className={`icon-btn ${open ? 'on' : ''}`}
        title="Altre regolazioni di lettura"
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={16} />
      </button>
      {open && btn.current && (
        <Popover anchor={btn.current.getBoundingClientRect()} onClose={() => setOpen(false)} ignore={[btn.current]} className="reading-popover">
          <div className="reading-presets">
            {PRESETS.map((p) => {
              const Icon = p.icon
              return (
                <button key={p.name} onClick={() => setPdf(p.view)}>
                  <Icon size={16} />
                  {p.name}
                </button>
              )
            })}
          </div>
          <label className="reading-row">
            <span>Inverti colori</span>
            <Slider label="Inverti colori" value={view.invert} min={0} max={1} onChange={(v) => setPdf({ invert: v })} format={pct} />
            <output>{pct(view.invert)}</output>
          </label>
          <label className="reading-row">
            <span>Luminosità</span>
            <Slider label="Luminosità" value={view.brightness} min={0.25} max={1.25} onChange={(v) => setPdf({ brightness: v })} format={pct} />
            <output>{pct(view.brightness)}</output>
          </label>
          <label className="reading-row">
            <span>Contrasto</span>
            <Slider label="Contrasto" value={view.contrast} min={0.5} max={1.5} onChange={(v) => setPdf({ contrast: v })} format={pct} />
            <output>{pct(view.contrast)}</output>
          </label>
          <label className="reading-row">
            <span>Tono caldo</span>
            <Slider label="Tono caldo" value={view.warmth} min={0} max={1} onChange={(v) => setPdf({ warmth: v })} format={pct} />
            <output>{pct(view.warmth)}</output>
          </label>
          <label className="reading-check">
            <input type="checkbox" checked={view.keepHues} onChange={(e) => setPdf({ keepHues: e.target.checked })} />
            Con i colori invertiti, mantieni le tinte di immagini e grafici
          </label>
          <button className="reading-reset" onClick={() => setPdf(DEFAULT_PDF_VIEW)}>
            <RotateCcw size={14} /> Ripristina
          </button>
        </Popover>
      )}
    </div>
  )
}
