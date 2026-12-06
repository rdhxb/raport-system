import type { RaportKind } from './raport'

export type TabId = 'summary' | 'krs' | 'crbr' | 'ceidg' | 'wl' | 'links' | 'sudop' | 'finance'

export type Tab = { id: TabId; label: string }

const SUMMARY: Tab = { id: 'summary', label: 'Podsumowanie' }
const WL: Tab = { id: 'wl', label: 'Biała Lista' }
// Fetched on demand (button in the tab) – available for both kinds
const SUDOP: Tab = { id: 'sudop', label: 'Pomoc publiczna' }
// Statement uploaded by the user (XML) – only companies file statements to KRS
const FINANCE: Tab = { id: 'finance', label: 'Finanse' }

// Tabs shown per report kind – a sole proprietorship has no KRS / CRBR / links graph
export const TABS_OF: Record<RaportKind, Tab[]> = {
  KRS: [SUMMARY, { id: 'krs', label: 'KRS' }, { id: 'crbr', label: 'CRBR' }, WL, FINANCE, SUDOP, { id: 'links', label: 'Powiązania' }],
  NIP: [SUMMARY, { id: 'ceidg', label: 'CEIDG' }, WL, SUDOP],
}

export const TAB_LABEL: Record<TabId, string> = {
  summary: 'Podsumowanie',
  krs: 'KRS',
  crbr: 'CRBR',
  ceidg: 'CEIDG',
  wl: 'Biała Lista',
  links: 'Powiązania',
  sudop: 'Pomoc publiczna',
  finance: 'Finanse',
}

export function isTabId(value: string | null): value is TabId {
  return value != null && value in TAB_LABEL
}
