// "Sygnały z rejestrów" – plain facts derived from the fetched data.
// No scoring: every signal states what a register says and links to the tab with details.
import type { CeidgData, RaportDto, Source, WlData } from './types'
import type { TabId } from './tabs'
import { formatDate, formatMoney, plural } from './format'
import { financePeriod, financeStatements, financeTable, financeYears } from './finance'
import {
  SOURCES_OF,
  ceidgStatusLabel,
  groupBeneficiaries,
  payloadOf,
  raportKind,
  relatedCompanies,
  sourceOf,
  sudopTotals,
} from './raport'
import { errorText, notFoundText } from './sourceError'

export type SignalLevel = 'ok' | 'warn' | 'error' | 'info'

export type Signal = {
  level: SignalLevel
  text: string
  tab: TabId
}

const TAB_OF: Record<Source, TabId> = { KRS: 'krs', CRBR: 'crbr', WL: 'wl', CEIDG: 'ceidg', SUDOP: 'sudop', FINANCE: 'finance', AI: 'summary' }

export function buildSignals(raport: RaportDto): Signal[] {
  const signals: Signal[] = []
  const kind = raportKind(raport)
  const krs = payloadOf(raport, 'KRS')
  const wl = payloadOf(raport, 'WL')
  const crbr = payloadOf(raport, 'CRBR')
  const ceidg = payloadOf(raport, 'CEIDG')

  // Failed sources first – the user should know the report is incomplete
  for (const source of SOURCES_OF[kind]) {
    const s = sourceOf(raport, source)
    if (s?.status === 'FAILED') {
      signals.push({ level: 'error', text: errorText(source, s.errorCode), tab: TAB_OF[source] })
    }
    // KRS / WL replied NOT_FOUND; CEIDG and FINANCE have their own signals below
    if (s?.status === 'SKIPPED' && (source === 'KRS' || source === 'WL')) {
      signals.push({ level: 'warn', text: notFoundText(source), tab: TAB_OF[source] })
    }
  }

  // Cross-check: the same company should have the same NIP in both registers
  if (krs?.nip && wl?.nip && krs.nip !== wl.nip) {
    signals.push({
      level: 'error',
      text: `NIP w KRS (${krs.nip}) różni się od NIP na Białej Liście (${wl.nip})`,
      tab: 'wl',
    })
  }
  if (ceidg?.nip && wl?.nip && ceidg.nip !== wl.nip) {
    signals.push({
      level: 'error',
      text: `NIP w CEIDG (${ceidg.nip}) różni się od NIP na Białej Liście (${wl.nip})`,
      tab: 'wl',
    })
  }

  if (kind === 'NIP') signals.push(...ceidgSignals(raport, ceidg, wl))

  if (wl) {
    const accounts = wl.accountNumbers?.length ?? 0
    if (wl.statusVat === 'Czynny') {
      signals.push(
        accounts > 0
          ? {
              level: 'ok',
              text: `Czynny podatnik VAT, ${accounts} ${plural(accounts, 'rachunek', 'rachunki', 'rachunków')} na Białej Liście`,
              tab: 'wl',
            }
          : { level: 'warn', text: 'Czynny podatnik VAT, ale bez rachunków na Białej Liście', tab: 'wl' },
      )
    } else {
      signals.push({ level: 'warn', text: `Status VAT: ${wl.statusVat ?? 'brak danych'}`, tab: 'wl' })
    }
    if (wl.removalDate) {
      signals.push({ level: 'warn', text: `Wykreślony z rejestru VAT ${formatDate(wl.removalDate)}`, tab: 'wl' })
    }
    if (wl.hasVirtualAccounts) {
      signals.push({ level: 'info', text: 'Podmiot posiada maski kont wirtualnych', tab: 'wl' })
    }
  }

  if (crbr) {
    if (crbr.status === 'ISTNIEJA_INFORMACJE') {
      const people = groupBeneficiaries(crbr)
      const n = people.length
      signals.push({
        level: 'ok',
        text: `Zgłoszono ${n} ${plural(n, 'beneficjenta', 'beneficjentów', 'beneficjentów')} rzeczywistych`,
        tab: 'crbr',
      })
      const others = relatedCompanies(people).length
      if (others > 0) {
        signals.push({
          level: 'info',
          text: `Beneficjenci występują w ${others} ${plural(others, 'innej spółce', 'innych spółkach', 'innych spółkach')}`,
          tab: 'links',
        })
      }
    } else if (crbr.status === 'BRAK_INFORMACJI') {
      signals.push({ level: 'warn', text: 'Brak zgłoszenia beneficjentów rzeczywistych w CRBR', tab: 'crbr' })
    } else {
      signals.push({ level: 'error', text: 'CRBR zwrócił błąd formalny zapytania', tab: 'crbr' })
    }
  }

  signals.push(...financeSignals(raport))
  signals.push(...sudopSignals(raport))

  if (krs) {
    if (krs.dataRejestracji) {
      signals.push({ level: 'info', text: `Wpisany do KRS ${formatDate(krs.dataRejestracji)}`, tab: 'krs' })
    }
    if (krs.statusOpp) {
      signals.push({ level: 'info', text: 'Organizacja pożytku publicznego (OPP)', tab: 'krs' })
    }
  }

  return signals
}

// Sole proprietorship: business status from CEIDG
function ceidgSignals(raport: RaportDto, ceidg: CeidgData | null, wl: WlData | null): Signal[] {
  // SKIPPED = ceidg-service replied NOT_FOUND (no entry for this NIP)
  if (sourceOf(raport, 'CEIDG')?.status === 'SKIPPED') {
    const signals: Signal[] = [
      { level: 'warn', text: 'Brak wpisu w CEIDG – NIP nie należy do jednoosobowej działalności', tab: 'ceidg' },
    ]
    if (wl?.krs) {
      signals.push({ level: 'info', text: `Biała Lista wskazuje numer KRS ${wl.krs} – sprawdź firmę po KRS`, tab: 'ceidg' })
    }
    return signals
  }
  if (!ceidg) return []

  const signals: Signal[] = []
  if (!ceidg.maAktualnaFirme) {
    signals.push({ level: 'warn', text: 'Brak aktualnej działalności w CEIDG – wszystkie wpisy są wykreślone', tab: 'ceidg' })
  } else {
    const since = (date: string | null) => (date ? ` od ${formatDate(date)}` : '')
    switch (ceidg.status) {
      case 'AKTYWNY':
        signals.push({ level: 'ok', text: `Działalność aktywna${since(ceidg.dataRozpoczecia)}`, tab: 'ceidg' })
        break
      case 'ZAWIESZONY':
        signals.push({ level: 'warn', text: `Działalność zawieszona${since(ceidg.dataZawieszenia)}`, tab: 'ceidg' })
        break
      case 'OCZEKUJE_NA_ROZPOCZECIE_DZIALANOSCI':
        signals.push({ level: 'info', text: `Działalność oczekuje na rozpoczęcie${since(ceidg.dataRozpoczecia)}`, tab: 'ceidg' })
        break
      default:
        signals.push({ level: 'info', text: `Status w CEIDG: ${ceidgStatusLabel(ceidg.status) ?? 'brak danych'}`, tab: 'ceidg' })
    }
    if (ceidg.dataWznowienia) {
      signals.push({ level: 'info', text: `Działalność wznowiona ${formatDate(ceidg.dataWznowienia)}`, tab: 'ceidg' })
    }
  }

  const previous = ceidg.historia?.length ?? 0
  if (previous > 0) {
    signals.push({
      level: 'info',
      text: `${previous} ${plural(previous, 'wcześniejszy wpis', 'wcześniejsze wpisy', 'wcześniejszych wpisów')} w CEIDG dla tego NIP`,
      tab: 'ceidg',
    })
  }
  return signals
}

// Public aid (SUDOP) – only once the user fetched it from the tab
function sudopSignals(raport: RaportDto): Signal[] {
  const s = sourceOf(raport, 'SUDOP')
  if (!s) return []
  if (s.status === 'FAILED') {
    return [{ level: 'error', text: errorText('SUDOP', s.errorCode), tab: 'sudop' }]
  }
  // SKIPPED = sudop-service replied NOT_FOUND (zero results for this NIP)
  if (s.status === 'SKIPPED') return [{ level: 'info', text: 'Brak pomocy publicznej w SUDOP', tab: 'sudop' }]

  const aid = payloadOf(raport, 'SUDOP')
  if (!aid) return []
  if (aid.length === 0) return [{ level: 'info', text: 'Brak pomocy publicznej w SUDOP', tab: 'sudop' }]
  const { count, bruttoEur } = sudopTotals(aid)
  return [
    {
      level: 'info',
      text: `Otrzymana pomoc publiczna: ${count} ${plural(count, 'wpis', 'wpisy', 'wpisów')} w SUDOP, łącznie ${formatMoney(bruttoEur, 'EUR')} brutto`,
      tab: 'sudop',
    },
  ]
}

// Financial statement (uploaded to finance-service) – only states whether one is available.
// FAILED is already reported by the loop over SOURCES_OF.
function financeSignals(raport: RaportDto): Signal[] {
  const s = sourceOf(raport, 'FINANCE')
  if (s?.status === 'SKIPPED') {
    return [{ level: 'info', text: 'Brak wgranego sprawozdania finansowego – możesz je dodać w zakładce Finanse', tab: 'finance' }]
  }
  const table = financeTable(raport)
  const list = table ? financeStatements(table) : []
  if (list.length === 0) return []
  if (list.length > 1) {
    return [{ level: 'info', text: `Wgrane sprawozdania finansowe za ${financeYears(list)}`, tab: 'finance' }]
  }
  const period = financePeriod(list[0])
  return [{ level: 'info', text: `Wgrane sprawozdanie finansowe za ${list[0].rok}${period ? ` (${period})` : ''}`, tab: 'finance' }]
}
