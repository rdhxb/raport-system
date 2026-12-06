// Helpers for reading a RaportDto: typed payload access, grouping, derived data.
import type {
  CeidgData,
  CrbrData,
  CrbrPowiazanieData,
  FinanceTable,
  GeneratedFrom,
  KrsData,
  SudopData,
  RaportDto,
  Source,
  RaportSourceDto,
  WlData,
} from './types'
import { joinParts, maskedName } from './format'

export type PayloadMap = { KRS: KrsData; WL: WlData; CRBR: CrbrData; CEIDG: CeidgData; SUDOP: SudopData[]; FINANCE: FinanceTable; AI: string }

export const SOURCE_LABEL: Record<Source, string> = {
  KRS: 'KRS',
  CRBR: 'CRBR',
  WL: 'Biała Lista',
  CEIDG: 'CEIDG',
  SUDOP: 'SUDOP',
  FINANCE: 'Sprawozdanie',
  AI: 'Opis AI',
}

// KRS – company report (POST /raports/krs), NIP – sole proprietorship (POST /raports/nip)
export type RaportKind = GeneratedFrom

export function raportKind(raport: RaportDto): RaportKind {
  // Fallback for rows without generatedFrom: only the NIP flow creates a CEIDG source
  return raport.generatedFrom ?? (sourceOf(raport, 'CEIDG') ? 'NIP' : 'KRS')
}

// Registers queried automatically per report kind, in display order (backend returns WL last, after the KRS reply).
// SUDOP is not here – it is fetched on demand from its tab (POST /raports/{id}/sudop).
// FINANCE = statement uploaded earlier to finance-service, looked up by KRS (KRS reports only).
export const SOURCES_OF: Record<RaportKind, Source[]> = {
  KRS: ['KRS', 'CRBR', 'WL', 'FINANCE'],
  NIP: ['CEIDG', 'WL'],
}

export function sourceOf(raport: RaportDto, source: Source): RaportSourceDto | undefined {
  return raport.raportSources.find((s) => s.source === source)
}

// The `source` field tells us the payload shape – this is the only place we cast it
export function payloadOf<S extends Source>(raport: RaportDto, source: S): PayloadMap[S] | null {
  const s = sourceOf(raport, source)
  return s?.status === 'SUCCESS' && s.payload != null ? (s.payload as PayloadMap[S]) : null
}

// "UL. TERESPOLSKA 158/2, 05-074 NOWY KONIK"
export function krsAddress(krs: KrsData): string | null {
  const street = joinParts([krs.ulica, joinParts([krs.nrDomu, krs.nrLokalu], '/')], ' ')
  return joinParts([street, joinParts([krs.kodPocztowy, krs.miejscowosc], ' ')])
}

export type Beneficiary = {
  key: string
  name: string
  pesel: string | null
  rights: CrbrPowiazanieData[] // rows about the examined company
  related: CrbrPowiazanieData[] // rows about OTHER companies of the same person
}

// Row describes the examined company (CRBR marks it "zrodlowa"; KRS match as a fallback)
function isExaminedRow(crbr: CrbrData, row: CrbrPowiazanieData): boolean {
  if (row.krs) return row.krs === crbr.krsNumber
  return row.zrodlowa === true
}

// CRBR returns one row per (person, company, right) – group rows into people
export function groupBeneficiaries(crbr: CrbrData): Beneficiary[] {
  const byKey = new Map<string, Beneficiary>()
  for (const row of crbr.powiazania ?? []) {
    const fullName = joinParts([row.imie, row.nazwisko], ' ')
    // key from the raw name: two different people can share the same initials
    const key = `${row.pesel ?? ''}|${fullName ?? ''}`
    let person = byKey.get(key)
    if (!person) {
      person = { key, name: maskedName(fullName) ?? 'Nieznana osoba', pesel: row.pesel, rights: [], related: [] }
      byKey.set(key, person)
    }
    if (isExaminedRow(crbr, row)) person.rights.push(row)
    else person.related.push(row)
  }
  return [...byKey.values()]
}

export type RelatedCompany = {
  key: string // KRS, or name when KRS is missing
  krs: string | null
  nip: string | null
  name: string
  links: { person: Beneficiary; row: CrbrPowiazanieData }[]
}

// Other companies reachable through beneficiaries, deduplicated (two people can share one)
export function relatedCompanies(people: Beneficiary[]): RelatedCompany[] {
  const byKey = new Map<string, RelatedCompany>()
  for (const person of people) {
    for (const row of person.related) {
      const key = row.krs ?? row.nazwa ?? `${person.key}-${byKey.size}`
      let company = byKey.get(key)
      if (!company) {
        company = { key, krs: row.krs, nip: row.nip, name: row.nazwa ?? 'Nieznana spółka', links: [] }
        byKey.set(key, company)
      }
      company.links.push({ person, row })
    }
  }
  return [...byKey.values()]
}

// CEIDG business status codes → Polish label
const CEIDG_STATUS_LABEL: Record<string, string> = {
  AKTYWNY: 'Aktywna',
  ZAWIESZONY: 'Zawieszona',
  WYKRESLONY: 'Wykreślona',
  OCZEKUJE_NA_ROZPOCZECIE_DZIALANOSCI: 'Oczekuje na rozpoczęcie',
  WYLACZNIE_W_FORMIE_SPOLKI: 'Wyłącznie w formie spółki cywilnej',
}

export function ceidgStatusLabel(status: string | null): string | null {
  return status ? (CEIDG_STATUS_LABEL[status] ?? status) : null
}

export function ceidgOwner(ceidg: CeidgData): string | null {
  return maskedName(joinParts([ceidg.imie, ceidg.nazwisko], ' '))
}

// "ul. Długa 5/2, 00-001 Warszawa"
export function ceidgAddress(ceidg: CeidgData): string | null {
  const street = joinParts([ceidg.ulica, joinParts([ceidg.budynek, ceidg.lokal], '/')], ' ')
  return joinParts([street, joinParts([ceidg.kodPocztowy, ceidg.miasto], ' ')])
}

// "4339Z" → "43.39.Z" (same notation as KRS PKD)
export function formatPkdCode(kod: string | null): string | null {
  if (!kod) return null
  const m = /^(\d{2})(\d{2})([A-Z])$/.exec(kod)
  return m ? `${m[1]}.${m[2]}.${m[3]}` : kod
}

type SudopTotals = { count: number; bruttoPln: number; bruttoEur: number; nominalPln: number }

// Sums of the granted aid (BigDecimal → number; null counts as 0)
export function sudopTotals(aid: SudopData[]): SudopTotals {
  return aid.reduce<SudopTotals>(
    (t, a) => ({
      count: t.count + 1,
      bruttoPln: t.bruttoPln + (a.wartoscBruttoPln ?? 0),
      bruttoEur: t.bruttoEur + (a.wartoscBruttoEur ?? 0),
      nominalPln: t.nominalPln + (a.wartoscNominalnaPln ?? 0),
    }),
    { count: 0, bruttoPln: 0, bruttoEur: 0, nominalPln: 0 },
  )
}
