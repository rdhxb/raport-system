// Small shared building blocks: Card, Fields, Badge, icons, status messages
import { Children, useEffect, useState, type ReactNode } from 'react'
import type { SignalLevel } from '../signals'

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: ReactNode
  subtitle?: ReactNode
  action?: ReactNode // e.g. an export button, shown on the right of the title
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`card ${className}`}>
      {(title || subtitle || action) && (
        <header className={`card-head${action ? ' card-head-action' : ''}`}>
          <div className="card-head-text">
            {title && <h2 className="card-title">{title}</h2>}
            {subtitle && <p className="card-sub">{subtitle}</p>}
          </div>
          {action && <div className="card-action">{action}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

type FieldItem = {
  label: string
  value: ReactNode | null | undefined
  mono?: boolean // numbers: KRS, NIP, PESEL, accounts
  wide?: boolean // spans both columns
  optional?: boolean // hide the row entirely when empty (instead of "—")
}

// Label-above-value grid (2 columns, 1 on narrow screens). Empty value → "—".
export function Fields({ items, columns = 2 }: { items: FieldItem[]; columns?: 1 | 2 }) {
  return (
    <dl className={`fields fields-${columns}`}>
      {items
        .filter((f) => !(f.optional && (f.value == null || f.value === '')))
        .map((f) => (
          <div key={f.label} className={`field${f.wide ? ' field-wide' : ''}`}>
            <dt>{f.label}</dt>
            <dd className={f.mono ? 'mono' : undefined}>{f.value == null || f.value === '' ? '—' : f.value}</dd>
          </div>
        ))}
    </dl>
  )
}

const BADGE_LABEL: Record<SignalLevel, string> = {
  ok: 'OK',
  warn: 'Uwaga',
  error: 'Błąd',
  info: 'Info',
}

export function Badge({ level }: { level: SignalLevel }) {
  return <span className={`badge badge-${level}`}>{BADGE_LABEL[level]}</span>
}

// Shown inside a tab when its source has no data (yet)
export function Notice({ level, children }: { level: SignalLevel | 'wait'; children: ReactNode }) {
  return (
    <div className={`notice notice-${level}`} role={level === 'error' ? 'alert' : 'status'}>
      {level === 'wait' && <Spinner />}
      <span>{children}</span>
    </div>
  )
}

// Copies a value (KRS, NIP, account…) and confirms with a check mark for a moment
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(id)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      // clipboard blocked (insecure origin / permissions) – nothing sensible to do
    }
  }

  return (
    <button
      type="button"
      className={`copy-btn${copied ? ' is-copied' : ''}`}
      onClick={copy}
      aria-label={copied ? `Skopiowano ${label}` : `Kopiuj ${label}`}
      title={copied ? 'Skopiowano' : `Kopiuj ${label}`}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  )
}

// Two columns of cards stacked like bricks: cards alternate left/right and each one moves up under
// the previous card in its column, so a short card leaves no hole. On narrow screens the columns
// dissolve (display: contents) and `order` restores the original top-to-bottom sequence.
export function Masonry({ children }: { children: ReactNode }) {
  // toArray drops null/false from conditional children and flattens mapped arrays
  const items = Children.toArray(children)
  const columns = [0, 1].map((col) => items.filter((_, i) => i % 2 === col))

  return (
    <div className="masonry">
      {columns.map((column, col) => (
        <div key={col} className="masonry-col">
          {column.map((item, row) => (
            <div key={row} className="masonry-item" style={{ order: row * 2 + col }}>
              {item}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// Long lists (accounts, PKD, history…) show the first `limit` items + a toggle for the rest
const LIST_LIMIT = 5

export function Expandable<T>({
  items,
  limit = LIST_LIMIT,
  children,
}: {
  items: T[]
  limit?: number
  children: (visible: T[]) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const hidden = items.length - limit
  const visible = open || hidden <= 0 ? items : items.slice(0, limit)

  return (
    <>
      {children(visible)}
      {hidden > 0 && (
        <button type="button" className="show-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Zwiń listę' : `Pokaż jeszcze ${hidden} (wszystkich: ${items.length})`}
          <ChevronIcon />
        </button>
      )}
    </>
  )
}

// ===== Icons (inline SVG, inherit currentColor) =====

export function CheckIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function CrossIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />
}

export function SunIcon() {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6L16 16M4 16l1.4-1.4M14.6 5.4L16 4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function MoonIcon() {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M16.5 12.2A7 7 0 017.8 3.5a7 7 0 108.7 8.7z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 3.5v-.5A1.5 1.5 0 009 1.5H4A1.5 1.5 0 002.5 3v5A1.5 1.5 0 004 9.5h.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function ChevronIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function FileIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 1.5h5L12.5 5v8.5a1 1 0 01-1 1h-7.5a1 1 0 01-1-1v-11a1 1 0 011-1z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 1.5V5h3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

export function ExternalIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 9.5v3a1 1 0 01-1 1H3.5a1 1 0 01-1-1V5a1 1 0 011-1h3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
