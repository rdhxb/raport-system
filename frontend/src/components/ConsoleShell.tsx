// App layout: sticky header with search, hero with KPI tiles, tabs with status dots.
import { useEffect, useRef, type ReactNode } from 'react'
import type { ShellProps } from '../shell'
import type { RaportDto, Source } from '../types'
import type { TabId } from '../tabs'
import { formatDate, formatDateTime, formatMoney, plural } from '../format'
import {
  SOURCE_LABEL,
  SOURCES_OF,
  ceidgOwner,
  ceidgStatusLabel,
  groupBeneficiaries,
  payloadOf,
  raportKind,
  sourceOf,
} from '../raport'
import { SOURCE_TAB, describeSource, headerInfo } from '../reportView'
import { WEB_NAME } from '../site'
import { MODES, useNumberForm } from '../useNumberForm'
import { TabContent } from './TabContent'
import { DownloadPdfButton } from './DownloadPdfButton'
import { CheckIcon, CopyButton, CrossIcon, MoonIcon, Notice, Spinner, SunIcon } from './ui'

export function ConsoleShell(p: ShellProps) {
  return (
    <div className="cs">
      <header className="cs-top">
        <button type="button" className="cs-brand" onClick={p.onHome} aria-label={`${WEB_NAME} – strona główna`}>
          <span className="cs-logo" aria-hidden="true">
            <svg viewBox="0 0 20 20">
              <path d="M4 14l4-5 3 3 5-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="cs-brand-name">{WEB_NAME}</span>
        </button>

        {/* Key by report: after "check this company" the field starts empty again */}
        {p.requestId && <SearchForm key={p.requestId} compact initialKind={p.startKind} onStarted={p.onStarted} />}

        <div className="cs-top-actions">
          {p.requestId && <DownloadPdfButton requestId={p.requestId} ready={p.pdfReady} />}
          {p.requestId && (
            <button type="button" className="pill-btn cs-new-btn" onClick={p.onHome}>
              Nowy raport
            </button>
          )}
          <button
            type="button"
            className="cs-icon-btn"
            onClick={p.onToggleTheme}
            aria-label={p.theme === 'dark' ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'}
          >
            {p.theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </button>
        </div>
      </header>

      <main className="cs-main">{p.requestId ? <ConsoleReport {...p} /> : <ConsoleStart {...p} />}</main>
    </div>
  )
}

type SearchProps = {
  initialKind: ShellProps['startKind']
  onStarted: ShellProps['onStarted']
  compact?: boolean
}

function SearchForm({ initialKind, onStarted, compact = false }: SearchProps) {
  const { kind, switchKind, input, setInput, submitting, error, mode, handleSubmit } = useNumberForm(initialKind, onStarted)
  const inputId = compact ? 'cs-search-compact' : 'cs-search'

  return (
    <form className={`cs-search${compact ? ' is-compact' : ''}`} onSubmit={handleSubmit} noValidate role="search">
      <div className="cs-search-box">
        <div className="cs-seg" role="group" aria-label="Rodzaj numeru">
          {(['KRS', 'NIP'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`cs-seg-btn${k === kind ? ' is-active' : ''}`}
              aria-pressed={k === kind}
              onClick={() => switchKind(k)}
              title={MODES[k].short}
            >
              {k}
            </button>
          ))}
        </div>
        <label htmlFor={inputId} className="sr-only">
          {mode.label}
        </label>
        <input
          id={inputId}
          className="cs-search-input mono"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          inputMode="numeric"
          placeholder={compact ? `Nowy raport – ${mode.label.toLowerCase()}` : `${mode.label} – 10 cyfr`}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={`${inputId}-help`}
        />
        <button type="submit" className="cs-search-btn" disabled={submitting} aria-label="Sprawdź firmę">
          {submitting ? <Spinner /> : <SearchIcon />}
          {!compact && <span>{submitting ? 'Wysyłanie…' : 'Sprawdź'}</span>}
        </button>
      </div>
      <p
        id={`${inputId}-help`}
        className={`cs-search-help${error ? ' is-error' : ''}${compact && !error ? ' sr-only' : ''}`}
        role={error ? 'alert' : undefined}
      >
        {error ?? mode.hint}
      </p>
    </form>
  )
}

function ConsoleStart({ startKind, onStarted }: ShellProps) {
  const features = [
    { title: 'KRS', text: 'Dane rejestrowe, kapitał, zarząd, wspólnicy i PKD', icon: <BuildingIcon /> },
    { title: 'CRBR', text: 'Beneficjenci rzeczywiści i graf powiązań między spółkami', icon: <NodesIcon /> },
    { title: 'CEIDG', text: 'Jednoosobowe działalności: właściciel, status, historia', icon: <IdIcon /> },
    { title: 'Biała Lista', text: 'Status VAT i weryfikacja rachunku bankowego', icon: <ShieldIcon /> },
    { title: 'SUDOP', text: 'Otrzymana pomoc publiczna, na żądanie', icon: <CoinIcon /> },
    { title: 'Finanse', text: 'Bilans i rachunek zysków i strat z wgranego sprawozdania (XML)', icon: <ChartIcon /> },
  ]

  return (
    <div className="cs-start">
      <div className="cs-glow" aria-hidden="true" />
      <p className="cs-eyebrow">
        <span className="cs-live" aria-hidden="true" /> 5 rejestrów publicznych · dane na bieżąco
      </p>
      <h1 className="cs-hero-title">
        Sprawdź kontrahenta
        <br />
        <span className="cs-gradient">w kilka sekund.</span>
      </h1>
      <p className="cs-hero-lead">Wpisz KRS spółki albo NIP przedsiębiorcy – resztę zbierzemy z publicznych rejestrów.</p>

      <SearchForm initialKind={startKind} onStarted={onStarted} />

      <ul className="cs-features">
        {features.map((f) => (
          <li key={f.title} className="cs-feature">
            <span className="cs-feature-icon">{f.icon}</span>
            <strong>{f.title}</strong>
            <span>{f.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const TAB_ICON: Record<TabId, ReactNode> = {
  summary: <GridIcon />,
  krs: <BuildingIcon />,
  crbr: <PeopleIcon />,
  ceidg: <IdIcon />,
  wl: <ShieldIcon />,
  sudop: <CoinIcon />,
  finance: <ChartIcon />,
  links: <NodesIcon />,
}

const TAB_SOURCE: Partial<Record<TabId, Source>> = { krs: 'KRS', crbr: 'CRBR', ceidg: 'CEIDG', wl: 'WL', sudop: 'SUDOP', finance: 'FINANCE' }

function ConsoleReport(p: ShellProps) {
  const { raport, error } = p
  if (error) {
    return (
      <div className="cs-report">
        <Notice level="error">{error}</Notice>
      </div>
    )
  }
  if (!raport) {
    return (
      <div className="cs-report">
        <Notice level="wait">Tworzenie raportu…</Notice>
      </div>
    )
  }

  return (
    <div className="cs-report">
      <ConsoleHero raport={raport} active={p.activeTab} onOpen={p.onTabChange} />
      <KpiGrid raport={raport} />

      {p.tabs && <ReportTabs raport={raport} tabs={p.tabs} active={p.activeTab} onChange={p.onTabChange} />}

      <div className="cs-body">
        <TabContent
          raport={raport}
          tab={p.activeTab}
          onTabChange={p.onTabChange}
          onCheckCompany={p.onCheckCompany}
          onSourceRequested={p.onSourceRequested}
        />
      </div>
    </div>
  )
}

type ReportTabsProps = {
  raport: RaportDto
  tabs: NonNullable<ShellProps['tabs']>
  active: TabId
  onChange: (tab: TabId) => void
}

function ReportTabs({ raport, tabs, active, onChange }: ReportTabsProps) {
  const navRef = useRef<HTMLElement>(null)

  // On narrow screens the bar scrolls sideways – bring the active tab into view,
  // also when it was opened from elsewhere (hero, signals). Scrolls the bar only, never the page.
  useEffect(() => {
    const nav = navRef.current
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !tab) return
    const left = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2
    nav.scrollTo({ left, behavior: 'smooth' })
  }, [active])

  return (
    <nav ref={navRef} className="cs-tabs" aria-label="Sekcje raportu">
      {tabs.map((t) => {
        const isActive = t.id === active
        const source = TAB_SOURCE[t.id]
        const status = source ? sourceOf(raport, source)?.status : undefined
        return (
          <button
            key={t.id}
            type="button"
            className={`cs-tab${isActive ? ' is-active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(t.id)}
          >
            {TAB_ICON[t.id]}
            {t.label}
            {status && <span className={`cs-dot is-${status.toLowerCase()}`} aria-hidden="true" />}
          </button>
        )
      })}
    </nav>
  )
}

function ConsoleHero({ raport, active, onOpen }: { raport: RaportDto; active: TabId; onOpen: (tab: TabId) => void }) {
  const { name, ids, extra, address } = headerInfo(raport)
  const done = raport.status === 'DONE'

  return (
    <section className="cs-hero">
      <div className="cs-hero-main">
        <p className={`cs-status${done ? ' is-done' : ''}`} role="status">
          {done ? <CheckIcon /> : <Spinner />}
          {done ? `Raport gotowy · ${formatDateTime(raport.completedAt) ?? ''}` : 'Zbieranie danych…'}
        </p>
        <h1 className="cs-name">{name ?? 'Pobieranie danych firmy…'}</h1>
        <div className="cs-ids">
          {ids
            .filter((i) => i.value)
            .map((i) => (
              <span key={i.label} className="cs-id">
                <span className="cs-id-label">{i.label}</span>
                <span className="mono">{i.value}</span>
                <CopyButton value={i.value as string} label={i.label} />
              </span>
            ))}
        </div>
        {(extra || address) && <p className="cs-address">{[extra, address].filter(Boolean).join(' · ')}</p>}
      </div>

      <ul className="cs-sources" aria-label="Źródła danych">
        {SOURCES_OF[raportKind(raport)].map((source) => {
          const { state, detail } = describeSource(raport, source)
          const tab = SOURCE_TAB[source]
          return (
            <li key={source}>
              <button
                type="button"
                className={`cs-source is-${state}${tab === active ? ' is-active' : ''}`}
                onClick={() => onOpen(tab)}
              >
                <span className="cs-source-icon">
                  {state === 'ok' && <CheckIcon />}
                  {state === 'error' && <CrossIcon />}
                  {state === 'wait' && <Spinner />}
                </span>
                <span className="cs-source-name">{SOURCE_LABEL[source]}</span>
                <span className="cs-source-detail">{detail}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type Kpi = { label: string; value: string | null; tone?: 'ok' | 'warn' | 'error'; hint?: string | null }

// Headline numbers per report kind – derived only from fetched payloads
function kpisOf(raport: RaportDto): Kpi[] {
  const wl = payloadOf(raport, 'WL')
  const accounts = wl?.accountNumbers?.length ?? null
  const vat: Kpi = {
    label: 'Status VAT',
    value: wl?.statusVat ?? null,
    tone: wl ? (wl.statusVat === 'Czynny' ? 'ok' : 'warn') : undefined,
    hint: wl?.requestDateTime ? `stan na ${formatDate(wl.requestDateTime)}` : null,
  }
  const accountsKpi: Kpi = {
    label: 'Rachunki na Białej Liście',
    value: accounts == null ? null : String(accounts),
    tone: accounts === 0 && wl?.statusVat === 'Czynny' ? 'warn' : undefined,
    hint: wl?.hasVirtualAccounts ? 'maski kont wirtualnych' : null,
  }

  if (raportKind(raport) === 'NIP') {
    const ceidg = payloadOf(raport, 'CEIDG')
    const history = ceidg?.historia?.length ?? null
    return [
      {
        label: 'Działalność',
        value: ceidg ? (ceidg.maAktualnaFirme ? ceidgStatusLabel(ceidg.status) : 'Brak aktualnej') : null,
        tone: ceidg ? (ceidg.status === 'AKTYWNY' && ceidg.maAktualnaFirme ? 'ok' : 'warn') : undefined,
        hint: ceidg && ceidgOwner(ceidg),
      },
      vat,
      { label: 'Działa od', value: ceidg ? formatDate(ceidg.dataRozpoczecia) : null },
      accountsKpi,
      {
        label: 'Wcześniejsze wpisy',
        value: history == null ? null : String(history),
        hint: history ? plural(history, 'wpis w CEIDG', 'wpisy w CEIDG', 'wpisów w CEIDG') : null,
      },
    ]
  }

  const krs = payloadOf(raport, 'KRS')
  const crbr = payloadOf(raport, 'CRBR')
  const people = crbr?.status === 'ISTNIEJA_INFORMACJE' ? groupBeneficiaries(crbr).length : crbr ? 0 : null
  return [
    vat,
    {
      label: 'Kapitał zakładowy',
      value: krs ? formatMoney(krs.kapitalZakladowy, krs.kapitalWaluta) : null,
      hint: krs?.formaPrawna?.toLowerCase(),
    },
    {
      label: 'Beneficjenci rzeczywiści',
      value: people == null ? null : String(people),
      tone: people === 0 ? 'warn' : undefined,
      hint: people === 0 ? 'brak zgłoszenia w CRBR' : null,
    },
    { label: 'W KRS od', value: krs ? formatDate(krs.dataRejestracji) : null, hint: krs?.statusOpp ? 'status OPP' : null },
    accountsKpi,
  ]
}

function KpiGrid({ raport }: { raport: RaportDto }) {
  return (
    <ul className="cs-kpis">
      {kpisOf(raport).map((k) => (
        <li key={k.label} className={`cs-kpi${k.tone ? ` tone-${k.tone}` : ''}`}>
          <span className="cs-kpi-label">{k.label}</span>
          <span className="cs-kpi-value">{k.value ?? '—'}</span>
          {k.hint && <span className="cs-kpi-hint">{k.hint}</span>}
        </li>
      ))}
    </ul>
  )
}

// ===== Icons (20×20 line, inherit currentColor) =====

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

function SearchIcon() {
  return (
    <Icon>
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="M13 13l4.5 4.5" />
    </Icon>
  )
}

function GridIcon() {
  return (
    <Icon>
      <rect x="3" y="3" width="6" height="6" rx="1.4" />
      <rect x="11" y="3" width="6" height="6" rx="1.4" />
      <rect x="3" y="11" width="6" height="6" rx="1.4" />
      <rect x="11" y="11" width="6" height="6" rx="1.4" />
    </Icon>
  )
}

function PeopleIcon() {
  return (
    <Icon>
      <circle cx="7.5" cy="7" r="2.8" />
      <path d="M2.5 16.5c0-2.8 2.2-5 5-5s5 2.2 5 5" />
      <circle cx="14" cy="7.5" r="2.2" />
      <path d="M13.5 12c2.4-.3 4.3 1.6 4.3 4.3" />
    </Icon>
  )
}

function BuildingIcon() {
  return (
    <Icon>
      <path d="M3 17.5h14M5 17.5V4a1 1 0 011-1h8a1 1 0 011 1v13.5M8 6h1M11 6h1M8 9.5h1M11 9.5h1M8.5 17.5V14h3v3.5" />
    </Icon>
  )
}

function NodesIcon() {
  return (
    <Icon>
      <circle cx="5" cy="10" r="2.2" />
      <circle cx="15" cy="5" r="2.2" />
      <circle cx="15" cy="15" r="2.2" />
      <path d="M7 9l6-3M7 11l6 3" />
    </Icon>
  )
}

function IdIcon() {
  return (
    <Icon>
      <rect x="2.5" y="4" width="15" height="12" rx="2" />
      <circle cx="7.5" cy="9" r="1.8" />
      <path d="M5 13.5c.4-1.3 1.4-2 2.5-2s2.1.7 2.5 2M12 8h3M12 11h2" />
    </Icon>
  )
}

function ShieldIcon() {
  return (
    <Icon>
      <path d="M10 2.5l6 2.2v4.6c0 4-2.5 7-6 8.4-3.5-1.4-6-4.4-6-8.4V4.7z" />
      <path d="M7.3 10l2 2 3.6-3.8" />
    </Icon>
  )
}

function CoinIcon() {
  return (
    <Icon>
      <circle cx="10" cy="10" r="7" />
      <path d="M12.2 7.3H9.2a1.5 1.5 0 000 3h1.6a1.5 1.5 0 010 3H7.7M10 5.6v1.7M10 13.3v1.5" />
    </Icon>
  )
}

function ChartIcon() {
  return (
    <Icon>
      <path d="M3 17h14M5.5 14V9.5M10 14V5M14.5 14v-6" />
    </Icon>
  )
}
