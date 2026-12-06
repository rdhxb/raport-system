import { useCallback, useEffect, useState } from 'react'
import { ApiError, getRaport } from './api'
import type { RaportDto } from './types'

const POLL_INTERVAL_MS = 2000

type PollingState = {
  raport: RaportDto | null
  error: string | null
}

type PollingResult = PollingState & {
  // Restarts polling after the report was DONE (e.g. an on-demand SUDOP request)
  refresh: () => void
}

// Result tagged with the requestId it belongs to
type PollResult = PollingState & { requestId: string }

// Still waiting for something: the report itself, or an on-demand source (SUDOP)
// that is PENDING while the report is already DONE (backend doesn't reopen it)
function needsPolling(raport: RaportDto): boolean {
  return raport.status !== 'DONE' || raport.raportSources.some((s) => s.status === 'PENDING')
}

// Polls GET /raports/{requestId} until the report is DONE and no source is PENDING.
// Pass null to stop polling (e.g. before the first POST).
export function useRaportPolling(requestId: string | null): PollingResult {
  const [result, setResult] = useState<PollResult | null>(null)
  // Bumped by refresh() – re-runs the effect, which starts a new polling loop
  const [round, setRound] = useState(0)
  const refresh = useCallback(() => setRound((r) => r + 1), [])

  useEffect(() => {
    if (!requestId) return

    // Set by cleanup: after unmount / requestId change we must not touch
    // the state or schedule another request (stale response from old id).
    let cancelled = false
    // Mutable holder (not a reassigned variable) – read by cleanup
    const timer: { id?: ReturnType<typeof setTimeout> } = {}

    // setTimeout chain instead of setInterval: the next request is scheduled
    // only after the previous one finished, so slow responses never overlap.
    function scheduleNext(id: string) {
      timer.id = setTimeout(() => poll(id), POLL_INTERVAL_MS)
    }

    async function poll(id: string) {
      try {
        const raport = await getRaport(id)
        if (cancelled) return

        setResult({ requestId: id, raport, error: null })
        if (needsPolling(raport)) scheduleNext(id)
      } catch (err) {
        if (cancelled) return

        let error: string
        if (err instanceof ApiError && err.status === 404) {
          // unknown requestId – retrying won't help
          error = 'Report not found'
        } else if (err instanceof ApiError) {
          error = `Server error (${err.status})`
        } else {
          error = 'Cannot reach the server'
        }
        setResult({ requestId: id, raport: null, error })
      }
    }

    poll(requestId)

    // Stops the loop on requestId change and unmount (also keeps StrictMode to one loop)
    return () => {
      cancelled = true
      clearTimeout(timer.id)
    }
  }, [requestId, round])

  // Derived during render instead of resetting state in the effect:
  // a result for an older requestId is simply ignored.
  if (!result || result.requestId !== requestId) {
    return { raport: null, error: null, refresh }
  }
  return { raport: result.raport, error: result.error, refresh }
}
