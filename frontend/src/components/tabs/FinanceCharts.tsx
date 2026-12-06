import { useEffect, useId, useRef, useState } from 'react'
import type { FinanceSekcja, FinanceTable } from '../../types'
import { formatPln, rowsOf, valueOf } from '../../finance'
import { Card } from '../ui'

// Charts drawn from the same FINANCE table as the statements below – no extra data from the backend.
// Plain SVG, no chart library: three column charts, years from oldest (left) to newest (right).

type SeriesDef = { label: string; sekcja: FinanceSekcja; symbol: string; color: 'series-1' | 'series-2' }

type ChartDef = {
  title: string
  subtitle: string
  stacked: boolean // parts of one whole (only when no value is negative)
  series: [SeriesDef, SeriesDef]
}

const CHARTS: ChartDef[] = [
  {
    title: 'Przychody i zysk netto',
    subtitle: 'Rachunek zysków i strat, zł.',
    stacked: false,
    series: [
      { label: 'Przychody netto ze sprzedaży', sekcja: 'RZIS', symbol: 'A', color: 'series-1' },
      { label: 'Zysk (strata) netto', sekcja: 'RZIS', symbol: 'L', color: 'series-2' },
    ],
  },
  {
    title: 'Struktura aktywów',
    subtitle: 'Stan na koniec roku, zł.',
    stacked: true,
    series: [
      { label: 'Aktywa trwałe', sekcja: 'AKTYWA', symbol: 'A', color: 'series-1' },
      { label: 'Aktywa obrotowe', sekcja: 'AKTYWA', symbol: 'B', color: 'series-2' },
    ],
  },
  {
    title: 'Kapitał własny a zobowiązania',
    subtitle: 'Źródła finansowania na koniec roku, zł.',
    stacked: false,
    series: [
      { label: 'Kapitał (fundusz) własny', sekcja: 'PASYWA', symbol: 'A', color: 'series-1' },
      { label: 'Zobowiązania i rezerwy', sekcja: 'PASYWA', symbol: 'B', color: 'series-2' },
    ],
  },
]

type Series = SeriesDef & { values: (number | null)[] }

// Values of one position per year (oldest first); a row dropped as all-zero counts as no data
function seriesOf(table: FinanceTable, def: SeriesDef, years: number[]): Series {
  const row = rowsOf(table, def.sekcja).find((r) => r.symbol === def.symbol)
  return { ...def, values: years.map((y) => (row ? valueOf(row, y) : null)) }
}

export function FinanceCharts({ table }: { table: FinanceTable }) {
  const years = [...table.lata].sort((a, b) => a - b)
  const charts = CHARTS.map((def) => ({ def, series: def.series.map((s) => seriesOf(table, s, years)) })).filter(
    ({ series }) => series.some((s) => s.values.some((v) => v != null)),
  )
  if (charts.length === 0) return null

  return (
    <Card title="Wykresy" subtitle="Najedź na rok, żeby zobaczyć dokładne kwoty. Te same dane są w tabelach poniżej.">
      <div className="fc-grid">
        {charts.map(({ def, series }) => (
          <ColumnChart
            key={def.title}
            title={def.title}
            subtitle={def.subtitle}
            years={years}
            series={series}
            // a negative part cannot be stacked – fall back to side-by-side columns
            stacked={def.stacked && series.every((s) => s.values.every((v) => v == null || v >= 0))}
          />
        ))}
      </div>
    </Card>
  )
}

const compactFmt = new Intl.NumberFormat('pl-PL', { notation: 'compact', maximumFractionDigits: 1 })

// "1,2 mln", "350 tys." – axis ticks and the legend
function compact(value: number): string {
  return compactFmt.format(value)
}

// Width of the chart container, so text stays at its real size instead of scaling with a viewBox
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

// Clean tick values covering [min, max], always including 0
function niceTicks(min: number, max: number): number[] {
  if (min === max) return max === 0 ? [0, 1] : [Math.min(0, min), Math.max(0, max)]
  const rough = (max - min) / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude
  const ticks: number[] = []
  for (let t = Math.floor(min / step) * step; t <= Math.ceil(max / step) * step + step / 2; t += step) {
    ticks.push(Math.round(t / step) * step)
  }
  return ticks
}

const RADIUS = 4
const GAP = 2 // surface gap between touching marks
const MAX_BAR = 24
// narrower year bands (many years on a phone) get "'24" instead of "2024", so labels don't touch
const MIN_YEAR_BAND = 36
const HEIGHT = 220
const MARGIN = { top: 12, right: 8, bottom: 28, left: 56 }
const TOOLTIP_HALF = 160 // half of the tooltip's max width – keeps it inside the chart at the edges

// Column from the baseline (y0) to the value (y1): 4px rounded data end, square at the baseline
function barPath(x: number, y0: number, y1: number, w: number, roundEnd: boolean): string {
  const h = Math.abs(y0 - y1)
  if (h === 0) return ''
  const r = roundEnd ? Math.min(RADIUS, h, w / 2) : 0
  if (y1 < y0) {
    // positive: rounded top
    return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`
  }
  // negative: rounded bottom
  return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`
}

type ChartProps = { title: string; subtitle: string; years: number[]; series: Series[]; stacked: boolean }

function ColumnChart({ title, subtitle, years, series, stacked }: ChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const titleId = useId()

  const totals = years.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0))
  const all = stacked ? totals : series.flatMap((s) => s.values.filter((v): v is number => v != null))
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all))
  const lo = ticks[0]
  const hi = ticks[ticks.length - 1]

  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom
  const y = (v: number) => MARGIN.top + ((hi - v) / (hi - lo)) * plotH
  const band = years.length > 0 ? plotW / years.length : 0
  const n = stacked ? 1 : series.length
  const barW = Math.max(4, Math.min(MAX_BAR, (band * 0.6 - GAP * (n - 1)) / n))
  const groupW = n * barW + GAP * (n - 1)
  const bandX = (i: number) => MARGIN.left + i * band
  const newest = years.length - 1

  function describe(i: number): string {
    const parts = series.map((s) => `${s.label}: ${formatPln(s.values[i]) ?? 'brak danych'} zł`)
    if (stacked) parts.push(`Razem: ${formatPln(totals[i])} zł`)
    return `${years[i]}. ${parts.join(', ')}`
  }

  return (
    <figure className="fc-chart">
      <figcaption>
        <h3 id={titleId} className="fc-title">
          {title}
        </h3>
        <p className="fc-sub">{subtitle}</p>
      </figcaption>

      {/* legend: identity never by color alone; newest year's value next to each name */}
      <ul className="fc-legend">
        {series.map((s) => (
          <li key={s.label}>
            <span className={`fc-swatch fc-${s.color}`} aria-hidden="true" />
            {s.label}
            {s.values[newest] != null && (
              <span className="fc-legend-value">
                {years[newest]}: {compact(s.values[newest] as number)} zł
              </span>
            )}
          </li>
        ))}
      </ul>

      <div ref={ref} className="fc-plot">
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="group" aria-labelledby={titleId}>
            {/* gridlines + tick labels */}
            {ticks.map((t) => (
              <g key={t} aria-hidden="true">
                <line
                  className={t === 0 ? 'fc-baseline' : 'fc-gridline'}
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(t)}
                  y2={y(t)}
                />
                <text className="fc-tick" x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {compact(t)}
                </text>
              </g>
            ))}

            {years.map((year, i) => {
              const x0 = bandX(i) + (band - groupW) / 2
              return (
                <g key={year}>
                  {/* hover wash behind the columns of the active year */}
                  {active === i && (
                    <rect className="fc-wash" x={bandX(i) + 2} y={MARGIN.top} width={band - 4} height={plotH} rx={6} />
                  )}
                  {stacked ? (
                    <StackedColumn
                      x={x0}
                      w={barW}
                      values={series.map((s) => s.values[i])}
                      colors={series.map((s) => s.color)}
                      y={y}
                    />
                  ) : (
                    series.map((s, k) => {
                        const v = s.values[i]
                        if (v == null) return null
                        return (
                          <path
                            key={s.label}
                            className={`fc-bar fc-${s.color}`}
                            d={barPath(x0 + k * (barW + GAP), y(0), y(v), barW, true)}
                          />
                        )
                      })
                  )}
                  {/* stacked: total on the newest column's cap (the one direct label) */}
                  {stacked && i === newest && totals[i] > 0 && (
                    <text className="fc-cap" x={x0 + barW / 2} y={y(totals[i]) - 6} textAnchor="middle" aria-hidden="true">
                      {compact(totals[i])}
                    </text>
                  )}
                  <text
                    className={`fc-year${active === i ? ' is-active' : ''}`}
                    x={bandX(i) + band / 2}
                    y={HEIGHT - 8}
                    textAnchor="middle"
                    aria-hidden="true"
                  >
                    {band < MIN_YEAR_BAND ? `'${String(year).slice(-2)}` : year}
                  </text>
                  {/* hit target: the whole year band, focusable for keyboard users */}
                  <rect
                    className="fc-hit"
                    x={bandX(i)}
                    y={MARGIN.top}
                    width={band}
                    height={plotH + MARGIN.bottom}
                    tabIndex={0}
                    role="img"
                    aria-label={describe(i)}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                  />
                </g>
              )
            })}
          </svg>
        )}

        {active != null && width > 0 && (
          <Tooltip
            left={
              width < 2 * TOOLTIP_HALF
                ? width / 2
                : Math.min(Math.max(bandX(active) + band / 2, TOOLTIP_HALF), width - TOOLTIP_HALF)
            }
            year={years[active]}
            series={series}
            index={active}
            total={stacked ? totals[active] : null}
          />
        )}
      </div>
    </figure>
  )
}

type StackedProps = {
  x: number
  w: number
  values: (number | null)[]
  colors: string[]
  y: (v: number) => number
}

// Parts of one whole on top of each other, 2px surface gap between them, only the top part rounded
function StackedColumn({ x, w, values, colors, y }: StackedProps) {
  const parts = values.map((v) => (v != null && v > 0 ? v : 0))
  const topIndex = parts.reduce((top, v, k) => (v > 0 ? k : top), -1)
  // where each part starts: sum of the parts below it
  const starts = parts.map((_, k) => parts.slice(0, k).reduce((sum, v) => sum + v, 0))
  return (
    <>
      {parts.map((v, k) => {
        if (v === 0) return null
        const from = starts[k]
        const bottom = y(from) - (from > 0 ? GAP : 0)
        const top = y(from + v)
        if (bottom <= top) return null // part thinner than the gap
        return <path key={k} className={`fc-bar fc-${colors[k]}`} d={barPath(x, bottom, top, w, k === topIndex)} />
      })}
    </>
  )
}

type TooltipProps = { left: number; year: number; series: Series[]; index: number; total: number | null }

// Exact amounts of the active year; pointer-events off so it never steals the hover
function Tooltip({ left, year, series, index, total }: TooltipProps) {
  return (
    <div className="fc-tooltip" style={{ left }} aria-hidden="true">
      <div className="fc-tooltip-year">{year}</div>
      {series.map((s) => (
        <div key={s.label} className="fc-tooltip-row">
          <span className={`fc-swatch fc-${s.color}`} />
          <span className="fc-tooltip-label">{s.label}</span>
          <span className="fc-tooltip-value">{formatPln(s.values[index]) ?? '—'}</span>
        </div>
      ))}
      {total != null && (
        <div className="fc-tooltip-row fc-tooltip-total">
          <span className="fc-tooltip-label">Razem</span>
          <span className="fc-tooltip-value">{formatPln(total)}</span>
        </div>
      )}
    </div>
  )
}
