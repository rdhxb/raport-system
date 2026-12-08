import { useRef, useState, type FormEvent } from 'react'
import type { FinanceSekcja, FinanceStatement, FinanceTable, RaportDto } from '../../types'
import type { FinanceChange } from '../../finance'
import { ApiError, uploadStatement } from '../../api'
import { formatBool } from '../../format'
import {
  SOURCES_RULE,
  changeOf,
  depthOf,
  financeDate,
  financePeriod,
  financeStatements,
  financeTable,
  formatPercent,
  formatPln,
  isOldFinanceFormat,
  rowsOf,
  valueOf,
} from '../../finance'
import { payloadOf, sourceOf } from '../../raport'
import { Card, CopyButton, ExternalIcon, Fields, FileIcon, Notice } from '../ui'
import { SourceErrorNotice } from '../SourceGate'
import { FinanceCharts } from './FinanceCharts'

type Props = { raport: RaportDto; onCheckCompany: (krs: string) => Promise<void> }

// finance-service does not fetch anything – it answers from statements uploaded here (POST /finance/upload).
// The report asks for FINANCE once, when it is created, so a fresh upload shows up in a NEW report.
export function FinanceTab({ raport, onCheckCompany }: Props) {
  const [showChange, setShowChange] = useState(readShowChange)
  // hidden rather than selected years, so a year from a newly uploaded statement shows up by default
  const [hiddenYears, setHiddenYears] = useState<ReadonlySet<number>>(new Set())
  function toggleChange(next: boolean) {
    setShowChange(next)
    saveShowChange(next)
  }
  const s = sourceOf(raport, 'FINANCE')
  const table = financeTable(raport)
  const upload = <UploadCard raport={raport} onCheckCompany={onCheckCompany} hasData={table != null} />

  if (!s) {
    return (
      <div className="stack">
        <Notice level="info">Ten raport powstał, zanim dodaliśmy sprawozdania finansowe – nie odpytano finance-service.</Notice>
        {upload}
      </div>
    )
  }

  switch (s.status) {
    case 'PENDING':
      return <Notice level="wait">Szukanie sprawozdania finansowego…</Notice>
    case 'FAILED':
      return (
        <div className="stack">
          <SourceErrorNotice source="FINANCE" s={s} fallback="Nie udało się pobrać sprawozdania." />
          {upload}
        </div>
      )
    case 'SKIPPED':
      // finance-service replied NOT_FOUND – nothing uploaded for this KRS yet
      return (
        <div className="stack">
          <Notice level="info">Dla tej spółki nie wgrano jeszcze sprawozdania finansowego.</Notice>
          {upload}
        </div>
      )
  }

  if (isOldFinanceFormat(raport)) {
    return (
      <div className="stack">
        <Notice level="info">Raport w starym formacie – utwórz nowy raport, żeby zobaczyć tabelę finansową.</Notice>
        <NewReportButton raport={raport} onCheckCompany={onCheckCompany} />
      </div>
    )
  }

  if (!table || table.lata.length === 0) return <Notice level="warn">Sprawozdanie nie zawiera danych.</Notice>

  const statements = financeStatements(table)
  const tableView = { showChange, onToggleChange: toggleChange }
  // charts, tables and the export read only table.lata, so narrowing it filters all of them
  const shown: FinanceTable = { ...table, lata: table.lata.filter((y) => !hiddenYears.has(y)) }

  return (
    <div className="stack">
      {upload}
      {statements.length > 1 && <Notice level="info">{SOURCES_RULE}</Notice>}
      <StatementCard table={table} statements={statements} />
      {table.lata.length > 1 && <YearFilter years={table.lata} hidden={hiddenYears} onChange={setHiddenYears} />}
      <FinanceCharts table={shown} />
      <BilansCard table={shown} view={tableView} />
      <RzisCard table={shown} view={tableView} withExport={!hasBilans(shown)} />
    </div>
  )
}

type YearFilterProps = { years: number[]; hidden: ReadonlySet<number>; onChange: (next: ReadonlySet<number>) => void }

// Toggle pills, one per year; the last visible year cannot be switched off
function YearFilter({ years, hidden, onChange }: YearFilterProps) {
  const visibleCount = years.length - years.filter((y) => hidden.has(y)).length

  function toggle(year: number) {
    const next = new Set(hidden)
    if (next.has(year)) next.delete(year)
    else next.add(year)
    onChange(next)
  }

  return (
    <fieldset className="year-filter">
      <legend className="year-filter-legend">Pokaż lata</legend>
      <div className="year-filter-options">
        {years.map((year) => {
          const checked = !hidden.has(year)
          return (
            <label key={year} className={`year-pill${checked ? ' is-on' : ''}`}>
              <input
                type="checkbox"
                className="year-pill-input"
                checked={checked}
                disabled={checked && visibleCount === 1}
                onChange={() => toggle(year)}
              />
              {year}
            </label>
          )
        })}
        {hidden.size > 0 && (
          <button type="button" className="year-filter-reset" onClick={() => onChange(new Set())}>
            Pokaż wszystkie
          </button>
        )}
      </div>
    </fieldset>
  )
}

// Company data from the newest statement + the list of all uploaded statements
function StatementCard({ table, statements }: { table: FinanceTable; statements: FinanceStatement[] }) {
  return (
    <Card
      title={statements.length > 1 ? 'Sprawozdania finansowe' : 'Sprawozdanie finansowe'}
      subtitle="Sprawozdania wgrane dla tego numeru KRS. Kwoty w PLN, tak jak w plikach XML."
    >
      <div className="stack">
        <Fields
          items={[
            { label: 'Jednostka', value: table.nazwa, wide: true },
            { label: 'KRS', value: table.krs, mono: true },
            { label: 'NIP', value: table.nip, mono: true },
          ]}
        />
        <div className="table-scroll">
          <table className="table">
            <caption className="sr-only">Wgrane sprawozdania</caption>
            <thead>
              <tr>
                <th>Rok</th>
                <th>Okres</th>
                <th>Data sporządzenia</th>
                <th>Kontynuacja działalności</th>
              </tr>
            </thead>
            <tbody>
              {statements.map((st, i) => (
                <tr key={i}>
                  <td>{st.rok}</td>
                  <td>{financePeriod(st) ?? '—'}</td>
                  <td>{financeDate(st.dataSporzadzenia) ?? '—'}</td>
                  <td>{formatBool(st.czyKontynuacja)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  )
}

// Whether the year-over-year change is shown under the amounts – shared by both cards, remembered per browser
type TableView = { showChange: boolean; onToggleChange: (next: boolean) => void }

const SHOW_CHANGE_KEY = 'finance.showChange'

function readShowChange(): boolean {
  try {
    return localStorage.getItem(SHOW_CHANGE_KEY) !== 'false'
  } catch {
    return true
  }
}

function saveShowChange(value: boolean) {
  try {
    localStorage.setItem(SHOW_CHANGE_KEY, String(value))
  } catch {
    // storage blocked – the choice just is not remembered
  }
}

function hasChanges(table: FinanceTable): boolean {
  return (table.rows ?? []).some((r) => r.zmiana && Object.keys(r.zmiana).length > 0)
}

const CHANGE_HINT = 'Pod kwotą zmiana względem poprzedniego roku.'

// Header of the first data table: one change switch for both tables (only when the payload has changes) + export
function TableActions({ table, view }: { table: FinanceTable; view: TableView }) {
  return (
    <div className="fin-actions">
      {hasChanges(table) && <ChangeSwitch checked={view.showChange} onChange={view.onToggleChange} />}
      <ExportXlsxButton table={table} />
    </div>
  )
}

// Native checkbox with role="switch" (keyboard + screen readers), drawn as a track with a sliding knob
function ChangeSwitch({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="fin-switch">
      <input
        type="checkbox"
        role="switch"
        className="fin-switch-input"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="fin-switch-track" aria-hidden="true">
        <span className="fin-switch-knob" />
      </span>
      <span className="fin-switch-label">Zmiana r/r</span>
    </label>
  )
}

function subtitleOf(base: string, table: FinanceTable, view: TableView): string {
  return view.showChange && hasChanges(table) ? `${base} ${CHANGE_HINT}` : base
}

function hasBilans(table: FinanceTable): boolean {
  return rowsOf(table, 'AKTYWA').length > 0 || rowsOf(table, 'PASYWA').length > 0
}

// The export button sits on the first data table (Bilans, or RZiS when there is no balance sheet)
function BilansCard({ table, view }: { table: FinanceTable; view: TableView }) {
  if (!hasBilans(table)) {
    return (
      <Card title="Bilans">
        <Notice level="info">W plikach nie odczytano bilansu.</Notice>
      </Card>
    )
  }
  return (
    <Card
      title="Bilans"
      subtitle={subtitleOf('Stan na koniec każdego roku obrotowego.', table, view)}
      action={<TableActions table={table} view={view} />}
    >
      <div className="stack">
        <StatementTable caption="Aktywa" table={table} sekcja="AKTYWA" showChange={view.showChange} />
        <StatementTable caption="Pasywa" table={table} sekcja="PASYWA" showChange={view.showChange} />
      </div>
    </Card>
  )
}

function RzisCard({ table, view, withExport }: { table: FinanceTable; view: TableView; withExport: boolean }) {
  const hasRows = rowsOf(table, 'RZIS').length > 0
  return (
    <Card
      title="Rachunek zysków i strat"
      subtitle={hasRows ? subtitleOf('Wariant porównawczy.', table, view) : 'Wariant porównawczy.'}
      action={hasRows && withExport ? <TableActions table={table} view={view} /> : undefined}
    >
      {hasRows ? (
        <StatementTable
          caption="Rachunek zysków i strat"
          table={table}
          sekcja="RZIS"
          hideCaption
          showChange={view.showChange}
        />
      ) : (
        // finance-service parses only RZiSPor; for RZiSKalk no RZIS rows are sent
        <Notice level="info">Rachunek zysków i strat w wariancie kalkulacyjnym nie jest jeszcze odczytywany.</Notice>
      )}
    </Card>
  )
}

type TableProps = {
  caption: string
  table: FinanceTable
  sekcja: FinanceSekcja
  hideCaption?: boolean
  showChange: boolean
}

// One column per fiscal year, newest first; a missing value is shown as "—"
function StatementTable({ caption, table, sekcja, hideCaption = false, showChange }: TableProps) {
  return (
    <div className="table-scroll">
      <table className="table fin-table">
        <caption className={hideCaption ? 'sr-only' : 'fin-caption'}>{caption}</caption>
        <thead>
          <tr>
            <th>Pozycja</th>
            {table.lata.map((year) => (
              <th key={year} className="num">
                {year}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rowsOf(table, sekcja).map((row) => {
            const total = row.symbol === ''
            const depth = depthOf(row.symbol)
            return (
              <tr key={`${row.symbol}|${row.nazwa}`} className={total ? 'fin-total' : depth === 0 ? 'fin-main' : undefined}>
                <td className={`fin-depth-${depth}`}>{row.nazwa}</td>
                {table.lata.map((year) => (
                  <AmountCell
                    key={year}
                    value={valueOf(row, year)}
                    change={showChange ? changeOf(row, year) : null}
                    year={year}
                  />
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

type AmountCellProps = { value: number | null | undefined; change: FinanceChange | null; year: number }

// Amount as in the statement, the change against the previous year as a pill under it
function AmountCell({ value, change, year }: AmountCellProps) {
  return (
    <td className={`num${value != null && value < 0 ? ' tone-error' : ''}`}>
      <span className="fin-amount">{formatPln(value) ?? '—'}</span>
      {change && <ChangeBadge change={change} year={year} />}
    </td>
  )
}

const CHANGE_VIEW = {
  up: { arrow: '▲', tone: 'fin-change-up', label: 'wzrost o' },
  down: { arrow: '▼', tone: 'fin-change-down', label: 'spadek o' },
  flat: { arrow: '=', tone: 'fin-change-flat', label: 'bez zmian,' },
} as const

// Change against the previous year under the amount; the arrow carries the direction, not only the color
function ChangeBadge({ change, year }: { change: FinanceChange; year: number }) {
  const view = CHANGE_VIEW[change.direction]
  return (
    <span className={`fin-change ${view.tone}`} title={`Zmiana względem ${year - 1}`}>
      <span className="fin-change-arrow" aria-hidden="true">
        {view.arrow}
      </span>
      <span className="sr-only">{view.label} </span>
      {formatPercent(change.percent)}
      <span className="sr-only"> względem {year - 1}</span>
    </span>
  )
}

// Same years and rows as the tables above; ExcelJS is downloaded on the first click
function ExportXlsxButton({ table }: { table: FinanceTable }) {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')

  async function handleClick() {
    setState('loading')
    try {
      const { exportFinanceXlsx } = await import('../../financeExport')
      await exportFinanceXlsx(table)
      setState('idle')
    } catch (err) {
      // the message on screen is generic, the cause goes to the browser console
      console.error('XLSX export failed', err)
      setState('error')
    }
  }

  return (
    <div className="export-action">
      <button
        type="button"
        className="btn btn-export"
        onClick={handleClick}
        disabled={state === 'loading'}
        aria-busy={state === 'loading'}
      >
        <DownloadIcon />
        {state === 'loading' ? 'Tworzę plik…' : state === 'error' ? 'Spróbuj ponownie' : 'Eksportuj do Excela (.xlsx)'}
      </button>
      {state === 'error' && (
        <span className="help help-error" role="alert">
          Nie udało się utworzyć pliku Excel.
        </span>
      )}
    </div>
  )
}

function DownloadIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 2v8M4.5 6.5L8 10l3.5-3.5M2.5 13.5h11"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// Old-format reports: one click creates a fresh report for the same KRS
function NewReportButton({ raport, onCheckCompany }: Props) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const krs = payloadOf(raport, 'KRS')?.krsNumber ?? raport.krsNumber
  if (!krs) return null

  async function handleClick() {
    if (!krs || busy) return
    setBusy(true)
    setFailed(false)
    try {
      await onCheckCompany(krs)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div>
      <button type="button" className="btn btn-secondary" onClick={handleClick} disabled={busy}>
        {busy ? 'Tworzenie…' : 'Utwórz nowy raport'}
      </button>
      {failed && (
        <p className="help help-error" role="alert">
          Nie udało się utworzyć nowego raportu. Spróbuj ponownie.
        </p>
      )}
    </div>
  )
}

type UploadProps = Props & { hasData: boolean }

function UploadCard({ raport, onCheckCompany, hasData }: UploadProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploadedKrs, setUploadedKrs] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [restarting, setRestarting] = useState(false)
  const [dragging, setDragging] = useState(false)

  const reportKrs = payloadOf(raport, 'KRS')?.krsNumber ?? raport.krsNumber

  function pickFile(picked: File | null) {
    setFile(picked)
    setError(null)
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (submitting) return
    if (!file) {
      setError('Wybierz plik sprawozdania.')
      return
    }
    if (!/\.(xml|xades)$/i.test(file.name)) {
      setError('Obsługiwane są pliki XML sprawozdania (.xml lub .xades).')
      return
    }
    setSubmitting(true)
    setError(null)
    setMessage(null)
    try {
      const text = await uploadStatement(file)
      setMessage(text)
      // "Wgrano sprawozdanie dla krs : 0000871625" – the only place the KRS of the file is known
      setUploadedKrs(/\d{10}/.exec(text)?.[0] ?? null)
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
    } catch (err) {
      setError(uploadErrorText(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleNewReport() {
    if (!reportKrs || restarting) return
    setRestarting(true)
    try {
      await onCheckCompany(reportKrs)
    } catch {
      setError('Nie udało się utworzyć nowego raportu. Spróbuj ponownie.')
      setRestarting(false)
    }
  }

  const otherCompany = uploadedKrs && reportKrs && uploadedKrs !== reportKrs

  return (
    <Card
      title={hasData ? 'Wgraj kolejne sprawozdanie' : 'Wgraj sprawozdanie finansowe'}
      subtitle="Plik XML ze sprawozdaniem z Repozytorium Dokumentów Finansowych. Raport pokazuje wszystkie sprawozdania wgrane dla danego KRS."
    >
      <RdfGuide krs={reportKrs} />

      <form className="finance-upload" onSubmit={handleSubmit} noValidate>
        {/* the native input stays in the DOM (keyboard, screen readers) but is visually replaced by the label */}
        <input
          ref={inputRef}
          id="finance-file"
          className="sr-only"
          type="file"
          accept=".xml,.xades,text/xml,application/xml"
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'finance-file-error' : undefined}
        />
        <label
          htmlFor="finance-file"
          className={`file-drop${dragging ? ' is-dragging' : ''}${file ? ' has-file' : ''}${error ? ' is-invalid' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            pickFile(e.dataTransfer.files[0] ?? null)
          }}
        >
          <span className="file-drop-icon">
            <FileIcon />
          </span>
          <span className="file-drop-text">
            {file ? (
              <>
                <span className="file-drop-name">{file.name}</span>
                <span className="file-drop-hint">{formatSize(file.size)} · kliknij, żeby zmienić plik</span>
              </>
            ) : (
              <>
                <span className="file-drop-name">Wybierz plik sprawozdania</span>
                <span className="file-drop-hint">albo przeciągnij go tutaj · .xml lub .xades, do 5 MB</span>
              </>
            )}
          </span>
        </label>
        <button type="submit" className="btn btn-primary" disabled={submitting || !file}>
          {submitting ? 'Wysyłanie…' : 'Wgraj plik'}
        </button>
      </form>

      {error && (
        <p id="finance-file-error" className="help help-error finance-error" role="alert">
          {error}
        </p>
      )}

      {message && (
        <div className="stack finance-result">
          <Notice level={otherCompany ? 'warn' : 'ok'}>
            {message}
            {otherCompany && ` – to inna spółka niż w tym raporcie (KRS ${reportKrs}).`}
          </Notice>
          {!otherCompany && reportKrs && (
            <div className="sudop-request">
              <p className="muted">Ten raport pobrał dane przy utworzeniu. Utwórz nowy, żeby uwzględnić wgrane sprawozdanie.</p>
              <button type="button" className="btn btn-secondary" onClick={handleNewReport} disabled={restarting}>
                {restarting ? 'Tworzenie…' : 'Utwórz nowy raport'}
              </button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

const RDF_URL = 'https://rdf-przegladarka.ms.gov.pl/'

// Step-by-step: where to get the statement file. Collapsed by default so it does not push the form down.
function RdfGuide({ krs }: { krs: string | null | undefined }) {
  return (
    <details className="guide guide-in-card">
      <summary>Jak pobrać sprawozdanie z RDF?</summary>
      <ol className="guide-steps">
        <li>
          Otwórz{' '}
          <a href={RDF_URL} target="_blank" rel="noopener noreferrer" className="ext-link">
            Repozytorium Dokumentów Finansowych (RDF)
            <ExternalIcon />
            <span className="sr-only">(otwiera się w nowej karcie)</span>
          </a>
          .
        </li>
        <li>
          Wpisz numer KRS spółki
          {krs && (
            <>
              {' '}
              <span className="guide-value mono">{krs}</span>
              <CopyButton value={krs} label="numer KRS" />
            </>
          )}{' '}
          i kliknij <strong>Wyszukaj</strong>.
        </li>
        <li>
          Na liście dokumentów znajdź <strong>Roczne sprawozdanie finansowe</strong> za wybrany rok i otwórz jego szczegóły.
        </li>
        <li>
          Pobierz plik sprawozdania w formacie <strong>XML</strong> (rozszerzenie <span className="mono">.xml</span> lub{' '}
          <span className="mono">.xades</span>). Pliki PDF i skany nie są obsługiwane.
        </li>
        <li>
          Wgraj pobrany plik poniżej. Możesz wgrać sprawozdania z kilku lat – raport zestawi je obok siebie w tabeli.
        </li>
      </ol>
    </details>
  )
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function uploadErrorText(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Brak połączenia z finance-service.'
  switch (err.status) {
    case 400:
      // detail names the actual problem (bad XML, unsupported statement type, missing KRS…)
      return err.detail
        ? `Plik nie jest poprawnym sprawozdaniem finansowym: ${err.detail}`
        : 'Plik nie jest poprawnym sprawozdaniem finansowym.'
    case 413:
      return 'Plik jest za duży (limit 5 MB).'
    case 500:
      return 'Nie udało się odczytać sprawozdania – sprawdź, czy to plik XML ze sprawozdaniem.'
    default:
      return `Serwer odrzucił plik (${err.status}). Spróbuj ponownie.`
  }
}
