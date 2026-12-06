// Helpers for the FINANCE payload – finance-service sends a ready table, here only reading and formatting
import type { FinanceSekcja, FinanceStatement, FinanceTable, FinanceTableRow, RaportDto } from './types'
import { formatDate } from './format'
import { payloadOf } from './raport'

const amountFmt = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const percentFmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 })

// LocalDate may come as "2025-12-31" or, from an older Jackson setup, as [2025, 12, 31]
function isoDate(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && value.length >= 3) {
    const [y, m, d] = value as number[]
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }
  return null
}

export function financeDate(value: unknown): string | null {
  return formatDate(isoDate(value))
}

// Table of the report, or null when there is none or the report holds the old format
export function financeTable(raport: RaportDto): FinanceTable | null {
  const payload = payloadOf(raport, 'FINANCE')
  return isFinanceTable(payload) ? payload : null
}

// Reports created before the table moved to finance-service hold a list of statements (or a single one)
export function isOldFinanceFormat(raport: RaportDto): boolean {
  const payload = payloadOf(raport, 'FINANCE')
  return payload != null && !isFinanceTable(payload)
}

function isFinanceTable(payload: unknown): payload is FinanceTable {
  return typeof payload === 'object' && payload != null && !Array.isArray(payload) && 'rows' in payload
}

// Uploaded statements, newest first (finance-service sends them oldest first)
export function financeStatements(table: FinanceTable): FinanceStatement[] {
  return [...(table.wgraneSprawozdania ?? [])].reverse()
}

// How years are picked – shown above the tables and in the export
export const SOURCES_RULE =
  'Każdy rok pokazujemy według najnowszego sprawozdania, które go zawiera – dane porównawcze z kolejnego roku mogą już uwzględniać korekty.'

// Rows of one table, in the order sent by finance-service
export function rowsOf(table: FinanceTable, sekcja: FinanceSekcja): FinanceTableRow[] {
  return (table.rows ?? []).filter((r) => r.sekcja === sekcja)
}

// Amount of a row in a given year; null = no value in any statement
export function valueOf(row: FinanceTableRow, year: number): number | null {
  return row.wartosci?.[String(year)] ?? null
}

export type FinanceChange = { percent: number; direction: 'up' | 'down' | 'flat' }

// Change against the previous year as sent by finance-service; null = nothing to compare with
export function changeOf(row: FinanceTableRow, year: number): FinanceChange | null {
  const percent = row.zmiana?.[String(year)]
  if (percent == null) return null
  if (percent === 0) return { percent, direction: 'flat' }
  return { percent, direction: row.isPositive?.[String(year)] ? 'up' : 'down' }
}

// "100%", "16,7%" – sign is shown by the arrow next to it, so the value stays unsigned
export function formatPercent(percent: number): string {
  return `${percentFmt.format(percent)}%`
}

// "2025, 2024" – years of the uploaded statements, each once
export function financeYears(statements: FinanceStatement[]): string {
  return [...new Set(statements.map((s) => s.rok))].join(', ')
}

// "01.01.2025 – 31.12.2025"
export function financePeriod(s: FinanceStatement): string | null {
  const from = financeDate(s.okresOd)
  const to = financeDate(s.okresDo)
  return from && to ? `${from} – ${to}` : (from ?? to)
}

// Amount as in the statement (PLN, grosze kept)
export function formatPln(amount: number | null | undefined): string | null {
  return amount == null ? null : amountFmt.format(amount)
}

// Indentation from the symbol: "B" → 0, "B.I" → 1, "B.III.1.c.1" → 2 (deeper levels share the last one)
export function depthOf(symbol: string): 0 | 1 | 2 {
  const dots = symbol.split('.').length - 1
  return dots === 0 ? 0 : dots === 1 ? 1 : 2
}
