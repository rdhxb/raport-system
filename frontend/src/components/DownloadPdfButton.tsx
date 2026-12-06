import { useState } from 'react'
import { downloadRaportPdf } from '../api'
import { saveBlob } from '../download'
import { Spinner } from './ui'

type Props = {
  requestId: string
  ready: boolean // PDF only once all sources answered (raport DONE) – earlier it would be incomplete
}

type State = 'idle' | 'loading' | 'error'

// Fetch + blob instead of a plain <a download>: lets us show a spinner while the PDF renders
// and keep the user on the page when the backend fails (a link would open the error response).
export function DownloadPdfButton({ requestId, ready }: Props) {
  const [state, setState] = useState<{ id: string; value: State }>({ id: requestId, value: 'idle' })
  // Reset when another report is opened (e.g. "Sprawdź tę spółkę")
  const current = state.id === requestId ? state.value : 'idle'

  async function handleClick() {
    setState({ id: requestId, value: 'loading' })
    try {
      const { blob, filename } = await downloadRaportPdf(requestId)
      saveBlob(blob, filename)
      setState({ id: requestId, value: 'idle' })
    } catch {
      setState({ id: requestId, value: 'error' })
    }
  }

  const title = !ready
    ? 'PDF będzie dostępny, gdy zbieranie danych się zakończy'
    : current === 'error'
      ? 'Nie udało się wygenerować PDF – kliknij, aby spróbować ponownie'
      : 'Pobierz raport jako PDF'

  return (
    <button
      type="button"
      className={`pill-btn is-secondary${current === 'error' ? ' is-error' : ''}`}
      onClick={handleClick}
      disabled={!ready || current === 'loading'}
      title={title}
      aria-busy={current === 'loading'}
    >
      {current === 'loading' ? <Spinner /> : <DownloadIcon />}
      <span>
        {current === 'loading' ? (
          'Generuję…'
        ) : current === 'error' ? (
          'Ponów PDF'
        ) : (
          <>
            <span className="pill-label-long">Pobierz </span>PDF
          </>
        )}
      </span>
    </button>
  )
}

function DownloadIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 2.5v7.5M4.8 7L8 10.2 11.2 7M3 13.5h10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
