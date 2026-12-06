// Zoom (wheel, buttons, double click) + pan (drag) for an SVG drawn in fixed viewBox coordinates.
// Children are rendered inside a transformed <g>; clicks that end a drag are swallowed,
// so dragging over a node does not select it.
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react'

type View = { k: number; x: number; y: number } // view = k * world + (x, y)

const MIN_K = 0.5
const MAX_K = 4
const STEP = 1.25
const DRAG_THRESHOLD = 4 // px before a press becomes a drag

const IDENTITY: View = { k: 1, x: 0, y: 0 }

export type ZoomPanHandle = {
  centerOn: (x: number, y: number) => void // pan to a world point, keeping the zoom
  reset: () => void // back to "fit to window"
}

function clampK(k: number) {
  return Math.min(MAX_K, Math.max(MIN_K, k))
}

export function ZoomPan({
  viewBox,
  label,
  children,
  overlay,
  ref,
  className = '',
}: {
  viewBox: { minX: number; minY: number; width: number; height: number }
  label: string
  children: ReactNode
  overlay?: ReactNode // HTML on top of the SVG (tooltip)
  ref?: Ref<ZoomPanHandle>
  className?: string
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [view, setView] = useState<View>(IDENTITY)
  const [animate, setAnimate] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ id: number; sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null)
  const swallowClick = useRef(false)

  // Client (px) → viewBox coordinates
  const toSvg = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return { x: 0, y: 0 }
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }, [])

  // Zoom keeping the point c (viewBox coords) fixed on screen
  const zoomAt = useCallback((factor: number, c: { x: number; y: number }, smooth: boolean) => {
    setAnimate(smooth)
    setView((v) => {
      const k = clampK(v.k * factor)
      const r = k / v.k
      return { k, x: c.x - (c.x - v.x) * r, y: c.y - (c.y - v.y) * r }
    })
  }, [])

  const center = { x: viewBox.minX + viewBox.width / 2, y: viewBox.minY + viewBox.height / 2 }

  useImperativeHandle(ref, () => ({
    reset() {
      setAnimate(true)
      setView(IDENTITY)
    },
    centerOn(x, y) {
      setAnimate(true)
      setView((v) => ({ k: v.k, x: center.x - v.k * x, y: center.y - v.k * y }))
    },
  }))

  // Wheel must be a non-passive listener, otherwise preventDefault (page scroll) is ignored
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    function onWheel(e: WheelEvent) {
      e.preventDefault()
      // Trackpads send many small deltas – scale smoothly by delta size
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015))
      zoomAt(factor, toSvg(e.clientX, e.clientY), false)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [toSvg, zoomAt])

  useEffect(() => {
    function onChange() {
      setFullscreen(document.fullscreenElement === stageRef.current)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  function onPointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false }
  }

  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (!d.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      d.moved = true
      setDragging(true)
      // Capture only once it is a real drag – capturing on press would retarget the click
      svgRef.current?.setPointerCapture(e.pointerId)
    }
    const scale = svgRef.current?.getScreenCTM()?.a ?? 1 // px per viewBox unit
    setAnimate(false)
    setView((v) => ({ ...v, x: d.vx + dx / scale, y: d.vy + dy / scale }))
  }

  function onPointerUp(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    swallowClick.current = d.moved
    drag.current = null
    setDragging(false)
  }

  function toggleFullscreen() {
    const stage = stageRef.current
    if (!stage) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stage.requestFullscreen?.()
  }

  const percent = Math.round(view.k * 100)
  const changed = view.k !== 1 || view.x !== 0 || view.y !== 0

  return (
    <div ref={stageRef} className={`zp-stage${fullscreen ? ' is-fullscreen' : ''} ${className}`}>
      <svg
        ref={svgRef}
        className={`zp-svg${dragging ? ' is-dragging' : ''}`}
        viewBox={`${viewBox.minX} ${viewBox.minY} ${viewBox.width} ${viewBox.height}`}
        style={{ aspectRatio: `${viewBox.width} / ${viewBox.height}` }}
        role="group"
        aria-label={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          if (swallowClick.current) {
            e.stopPropagation()
            swallowClick.current = false
          }
        }}
        onDoubleClick={(e) => zoomAt(STEP * STEP, toSvg(e.clientX, e.clientY), true)}
      >
        <g
          className={animate ? 'zp-animate' : undefined}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
        >
          {children}
        </g>
      </svg>

      <div className="zp-controls" role="toolbar" aria-label="Powiększenie grafu">
        <button type="button" className="zp-btn" onClick={() => zoomAt(STEP, center, true)} aria-label="Powiększ">
          +
        </button>
        <span className="zp-level" aria-live="polite">
          {percent}%
        </span>
        <button type="button" className="zp-btn" onClick={() => zoomAt(1 / STEP, center, true)} aria-label="Pomniejsz">
          −
        </button>
        <button
          type="button"
          className="zp-btn"
          onClick={() => {
            setAnimate(true)
            setView(IDENTITY)
          }}
          disabled={!changed}
          aria-label="Dopasuj do okna"
          title="Dopasuj do okna"
        >
          <FitIcon />
        </button>
        {typeof document !== 'undefined' && document.fullscreenEnabled && (
          <button
            type="button"
            className="zp-btn"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? 'Zamknij pełny ekran' : 'Pełny ekran'}
            title={fullscreen ? 'Zamknij pełny ekran' : 'Pełny ekran'}
          >
            <FullscreenIcon exit={fullscreen} />
          </button>
        )}
      </div>

      <p className="zp-hint">Kółko myszy – powiększenie · przeciągnij – przesuwanie · dwuklik – przybliż</p>
      {overlay}
    </div>
  )
}

function FitIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 1.5v2.5M8 12v2.5M1.5 8H4M12 8h2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function FullscreenIcon({ exit }: { exit: boolean }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={
          exit
            ? 'M6 2.5V6H2.5M10 2.5V6h3.5M6 13.5V10H2.5M10 13.5V10h3.5'
            : 'M2.5 6V2.5H6M13.5 6V2.5H10M2.5 10v3.5H6M13.5 10v3.5H10'
        }
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
