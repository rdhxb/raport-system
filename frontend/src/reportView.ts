// View helpers: report header data and per-register status
import type { RaportDto, Source } from './types'
import type { TabId } from './tabs'
import { formatDate, formatDateTime, plural } from './format'
import { financeStatements, financeTable, financeYears, isOldFinanceFormat } from './finance'
import {
  ceidgAddress,
  ceidgOwner,
  ceidgStatusLabel,
  groupBeneficiaries,
  krsAddress,
  payloadOf,
  raportKind,
  sourceOf,
} from './raport'

type SourceState = 'ok' | 'error' | 'wait'

type HeaderInfo = {
  name: string | null | undefined
  ids: { label: string; value: string | null | undefined }[]
  extra?: string | null
  address: string | null | undefined
}

// raport.krsNumber / nipNumber – the number the report was started with, known before any payload arrives.
// Sole proprietorship: CEIDG first, WL as a fallback (e.g. CEIDG not found / failed).
export function headerInfo(raport: RaportDto): HeaderInfo {
  const wl = payloadOf(raport, 'WL')
  if (raportKind(raport) === 'NIP') {
    const ceidg = payloadOf(raport, 'CEIDG')
    const owner = ceidg && ceidgOwner(ceidg)
    return {
      name: ceidg?.nazwa ?? wl?.name,
      ids: [
        { label: 'NIP', value: ceidg?.nip ?? wl?.nip ?? raport.nipNumber },
        { label: 'REGON', value: ceidg?.regon ?? wl?.regon },
      ],
      extra: owner && `Właściciel: ${owner}`,
      address: (ceidg && ceidgAddress(ceidg)) ?? wl?.workingAddress ?? wl?.residenceAddress,
    }
  }
  const krsData = payloadOf(raport, 'KRS')
  return {
    name: krsData?.nazwa ?? wl?.name,
    ids: [
      { label: 'KRS', value: krsData?.krsNumber ?? raport.krsNumber },
      { label: 'NIP', value: krsData?.nip ?? wl?.nip },
      { label: 'REGON', value: krsData?.regon ?? wl?.regon },
    ],
    address: krsData ? krsAddress(krsData) : wl?.residenceAddress,
  }
}

export const SOURCE_TAB: Record<Source, TabId> = { KRS: 'krs', CRBR: 'crbr', WL: 'wl', CEIDG: 'ceidg', SUDOP: 'sudop', FINANCE: 'finance', AI: 'summary' }

export function describeSource(raport: RaportDto, source: Source): { state: SourceState; detail: string } {
  const s = sourceOf(raport, source)
  // Reports created before finance-service existed have no FINANCE row
  if (!s && source === 'FINANCE') return { state: 'error', detail: 'Nie odpytano' }
  if (!s) {
    return raport.status === 'DONE'
      ? { state: 'error', detail: 'Nie odpytano – brak NIP' }
      : { state: 'wait', detail: 'Czeka na NIP z KRS' }
  }
  if (s.status === 'PENDING') return { state: 'wait', detail: 'Pobieranie…' }
  if (s.status === 'FAILED') return { state: 'error', detail: 'Błąd pobierania' }
  if (s.status === 'SKIPPED') {
    // ceidg-service NOT_FOUND – the NIP has no sole-proprietorship entry;
    // finance-service NOT_FOUND – nobody uploaded a statement for this KRS
    if (source === 'CEIDG') return { state: 'error', detail: 'Brak wpisu – to nie JDG' }
    if (source === 'FINANCE') return { state: 'error', detail: 'Brak wgranego sprawozdania' }
    return { state: 'error', detail: 'Pominięto' }
  }

  switch (source) {
    case 'KRS': {
      const d = payloadOf(raport, 'KRS')
      return { state: 'ok', detail: d?.stanZDnia ? `Odpis, stan z ${formatDate(d.stanZDnia)}` : 'Odpis pobrany' }
    }
    case 'CRBR': {
      const d = payloadOf(raport, 'CRBR')
      if (!d) return { state: 'ok', detail: 'Pobrano' }
      const n = groupBeneficiaries(d).length
      const people = n ? `${n} ${plural(n, 'beneficjent', 'beneficjentów', 'beneficjentów')}` : 'Brak beneficjentów'
      return { state: 'ok', detail: d.fetchedAt ? `${people} · ${formatDateTime(d.fetchedAt)}` : people }
    }
    case 'CEIDG': {
      const d = payloadOf(raport, 'CEIDG')
      if (!d) return { state: 'ok', detail: 'Pobrano' }
      if (!d.maAktualnaFirme) return { state: 'error', detail: 'Brak aktualnej działalności' }
      const since = d.dataRozpoczecia ? `od ${formatDate(d.dataRozpoczecia)}` : null
      return { state: 'ok', detail: [ceidgStatusLabel(d.status), since].filter(Boolean).join(' · ') || 'Pobrano' }
    }
    case 'SUDOP': {
      const d = payloadOf(raport, 'SUDOP')
      const n = d?.length ?? 0
      return { state: 'ok', detail: n ? `${n} ${plural(n, 'wpis', 'wpisy', 'wpisów')}` : 'Brak pomocy' }
    }
    case 'FINANCE': {
      if (isOldFinanceFormat(raport)) return { state: 'ok', detail: 'Stary format raportu' }
      const table = financeTable(raport)
      const list = table ? financeStatements(table) : []
      if (list.length === 0) return { state: 'ok', detail: 'Pobrano' }
      return { state: 'ok', detail: `${list.length > 1 ? 'Sprawozdania' : 'Sprawozdanie'} za ${financeYears(list)}` }
    }
    case 'AI':
      return { state: 'ok', detail: 'Opis wygenerowany' }
    case 'WL': {
      const d = payloadOf(raport, 'WL')
      const date = d?.requestDateTime ? `stan na ${formatDate(d.requestDateTime)}` : null
      const detail = [d?.statusVat ? `VAT: ${d.statusVat}` : null, date].filter(Boolean).join(' · ')
      return { state: 'ok', detail: detail || 'Pobrano' }
    }
  }
}
