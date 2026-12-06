// Export of the Finanse tab to .xlsx – the same years and rows as on screen (table from finance-service).
// ExcelJS is loaded only when the user exports.
import type { Workbook, Worksheet } from 'exceljs'
import type { FinanceSekcja, FinanceTable } from './types'
import { SOURCES_RULE, depthOf, financeDate, financePeriod, financeStatements, rowsOf, valueOf } from './finance'
import { saveBlob } from './download'

const SHEETS: { name: string; sekcja: FinanceSekcja }[] = [
  { name: 'Aktywa', sekcja: 'AKTYWA' },
  { name: 'Pasywa', sekcja: 'PASYWA' },
  { name: 'RZiS', sekcja: 'RZIS' },
]

// Negative amounts in red, like on screen; grosze kept
const AMOUNT_FORMAT = '#,##0.00;[Red]-#,##0.00'
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8ECEA' } } as const
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export async function exportFinanceXlsx(table: FinanceTable): Promise<void> {
  const mod = await import('exceljs')
  // the browser build is UMD, so depending on the bundler the classes sit on the namespace or on its default
  const ExcelJS = mod.Workbook ? mod : (mod as unknown as { default: typeof mod }).default
  const workbook: Workbook = new ExcelJS.Workbook()
  workbook.created = new Date()

  for (const { name, sekcja } of SHEETS) {
    addStatementSheet(workbook.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] }), table, sekcja)
  }
  addSourcesSheet(workbook.addWorksheet('Źródła'), table)

  const buffer = await workbook.xlsx.writeBuffer()
  saveBlob(new Blob([buffer], { type: XLSX_TYPE }), fileName(table))
}

// One table: Symbol | Pozycja | one column per year, newest first
function addStatementSheet(ws: Worksheet, table: FinanceTable, sekcja: FinanceSekcja) {
  const years = table.lata
  ws.columns = [
    { header: 'Symbol', width: 10 },
    { header: 'Pozycja', width: 62 },
    ...years.map((year) => ({ header: String(year), width: 18 })),
  ]

  const header = ws.getRow(1)
  header.font = { bold: true }
  header.eachCell((cell, col) => {
    cell.fill = HEADER_FILL
    if (col > 2) cell.alignment = { horizontal: 'right' }
  })

  const rows = rowsOf(table, sekcja)
  if (rows.length === 0) {
    ws.addRow(['', sekcja === 'RZIS' ? 'Brak danych (wariant kalkulacyjny RZiS nie jest jeszcze odczytywany)' : 'Brak danych'])
    return
  }

  for (const row of rows) {
    // null = no value for that year → empty cell, so Excel sums still work
    const r = ws.addRow([row.symbol, row.nazwa, ...years.map((year) => valueOf(row, year))])
    const total = row.symbol === ''
    const depth = depthOf(row.symbol)
    r.getCell(2).alignment = { indent: depth * 2 }
    for (let col = 3; col <= years.length + 2; col++) r.getCell(col).numFmt = AMOUNT_FORMAT
    if (total || depth === 0) r.font = { bold: true }
    if (total) {
      r.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = { top: { style: 'thin' } }
      })
    }
  }
}

// Company data, how years are picked, and the list of uploaded statements
function addSourcesSheet(ws: Worksheet, table: FinanceTable) {
  ws.columns = [{ width: 22 }, { width: 48 }, { width: 22 }, { width: 26 }]

  const bold = (rowNumber: number) => {
    ws.getRow(rowNumber).font = { bold: true }
  }

  ws.addRow(['Jednostka', table.nazwa ?? '—'])
  ws.addRow(['KRS', table.krs ?? '—'])
  ws.addRow(['NIP', table.nip ?? '—'])
  ws.addRow([])

  ws.addRow([SOURCES_RULE])
  ws.mergeCells(ws.rowCount, 1, ws.rowCount, 4)
  ws.getRow(ws.rowCount).getCell(1).alignment = { wrapText: true, vertical: 'top' }
  ws.getRow(ws.rowCount).height = 32
  ws.addRow([])

  bold(ws.addRow(['Wgrane sprawozdania']).number)
  bold(ws.addRow(['Rok', 'Okres', 'Data sporządzenia', 'Kontynuacja działalności']).number)
  for (const st of financeStatements(table)) {
    ws.addRow([
      st.rok,
      financePeriod(st) ?? '—',
      financeDate(st.dataSporzadzenia) ?? '—',
      st.czyKontynuacja ? 'tak' : 'nie',
    ])
  }
}

// "finance_ORLEN_SPÓŁKA_AKCYJNA.xlsx"; falls back to KRS when the company name is missing
function fileName(table: FinanceTable): string {
  const name = (table.nazwa ?? '')
    .replace(/[\\/:*?"<>|]/g, '') // characters not allowed in file names (Windows)
    .trim()
    .replace(/\s+/g, '_')
  return `finance_${name || table.krs || 'bez-nazwy'}.xlsx`
}
