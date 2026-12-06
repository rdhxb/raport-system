import { useEffect, useState } from 'react'
import { createKrsRaport } from './api'
import { ConsoleShell } from './components/ConsoleShell'
import { raportKind, type RaportKind } from './raport'
import { TABS_OF, isTabId, type TabId } from './tabs'
import { useRaportPolling } from './useRaportPolling'
import { useTheme } from './useTheme'
import './App.css'
import './console.css'

// Report state lives in the URL (?id=…&tab=…), so F5 and shared links reopen the same report.
// Kind and number come from the report itself (RaportDto.generatedFrom / krsNumber / nipNumber).
function readUrl(): { requestId: string | null; tab: TabId } {
  const params = new URLSearchParams(window.location.search)
  const tab = params.get('tab')
  return {
    requestId: params.get('id'),
    tab: isTabId(tab) ? tab : 'summary',
  }
}

function App() {
  const { theme, toggleTheme } = useTheme()
  const [initial] = useState(readUrl)
  const [requestId, setRequestId] = useState<string | null>(initial.requestId)
  const [tab, setTab] = useState<TabId>(initial.tab)
  // Mode of the last started report – the search opens in the same mode
  const [startKind, setStartKind] = useState<RaportKind>('KRS')

  const { raport, error, refresh } = useRaportPolling(requestId)

  // Tabs depend on the report kind, so they appear once the first GET returns
  const tabs = raport ? TABS_OF[raportKind(raport)] : null
  // e.g. ?tab=krs on a NIP report → fall back to the summary
  const activeTab = !tabs || tabs.some((t) => t.id === tab) ? tab : 'summary'

  useEffect(() => {
    const params = new URLSearchParams()
    if (requestId) {
      params.set('id', requestId)
      if (activeTab !== 'summary') params.set('tab', activeTab)
    }
    const search = params.toString()
    window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname)
  }, [requestId, activeTab])

  function handleStarted(id: string, kind: RaportKind) {
    setRequestId(id)
    setStartKind(kind)
    setTab('summary')
  }

  // Used by the links graph and the CEIDG tab; errors propagate to the caller, which shows them
  async function checkCompany(krsNumber: string) {
    const id = await createKrsRaport(krsNumber)
    handleStarted(id, 'KRS')
    window.scrollTo({ top: 0 })
  }

  function handleTabChange(next: TabId) {
    setTab(next)
    window.scrollTo({ top: 0 })
  }

  return (
    <ConsoleShell
      theme={theme}
      onToggleTheme={toggleTheme}
      requestId={requestId}
      raport={raport}
      error={error}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      onHome={() => setRequestId(null)}
      startKind={startKind}
      onStarted={handleStarted}
      onCheckCompany={checkCompany}
      onSourceRequested={refresh}
      pdfReady={raport?.requestId === requestId && raport?.status === 'DONE'}
    />
  )
}

export default App
