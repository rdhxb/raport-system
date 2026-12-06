import type { RaportKind } from './raport'
import type { Tab, TabId } from './tabs'
import type { RaportDto } from './types'
import type { Theme } from './useTheme'

// Everything the layout needs – state lives in App, the shell only renders it
export type ShellProps = {
  theme: Theme
  onToggleTheme: () => void
  requestId: string | null
  raport: RaportDto | null
  error: string | null
  tabs: Tab[] | null // null until the first GET tells the report kind
  activeTab: TabId
  onTabChange: (tab: TabId) => void
  onHome: () => void
  startKind: RaportKind
  onStarted: (requestId: string, kind: RaportKind) => void
  onCheckCompany: (krs: string) => Promise<void>
  onSourceRequested: () => void
  pdfReady: boolean
}
