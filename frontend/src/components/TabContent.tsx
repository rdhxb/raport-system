import type { RaportDto } from '../types'
import type { TabId } from '../tabs'
import { SummaryTab } from './tabs/SummaryTab'
import { KrsTab } from './tabs/KrsTab'
import { CrbrTab } from './tabs/CrbrTab'
import { WlTab } from './tabs/WlTab'
import { LinksTab } from './tabs/LinksTab'
import { CeidgTab } from './tabs/CeidgTab'
import { SudopTab } from './tabs/SudopTab'
import { FinanceTab } from './tabs/FinanceTab'

type TabContentProps = {
  raport: RaportDto
  tab: TabId
  onTabChange: (tab: TabId) => void
  onCheckCompany: (krs: string) => Promise<void>
  onSourceRequested: () => void
}

// Body of the active tab
export function TabContent({ raport, tab, onTabChange, onCheckCompany, onSourceRequested }: TabContentProps) {
  return (
    <>
      {tab === 'summary' && <SummaryTab raport={raport} onTabChange={onTabChange} onRequested={onSourceRequested} />}
      {tab === 'krs' && <KrsTab raport={raport} />}
      {tab === 'crbr' && <CrbrTab raport={raport} />}
      {tab === 'ceidg' && <CeidgTab raport={raport} onCheckCompany={onCheckCompany} />}
      {tab === 'wl' && <WlTab raport={raport} />}
      {tab === 'links' && <LinksTab raport={raport} onCheckCompany={onCheckCompany} />}
      {tab === 'finance' && <FinanceTab raport={raport} onCheckCompany={onCheckCompany} />}
      {tab === 'sudop' && <SudopTab raport={raport} onRequested={onSourceRequested} />}
    </>
  )
}
