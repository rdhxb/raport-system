import type { ReactNode } from 'react'
import type { RaportDto, RaportSourceDto, Source } from '../types'
import { SOURCE_LABEL, payloadOf, sourceOf, type PayloadMap } from '../raport'
import { SOURCE_GENITIVE, errorText, notFoundText } from '../sourceError'
import { Notice } from './ui'

// FAILED source: friendly text from errorCode, the raw backend message folded away.
// fallback replaces the generic text when errorCode is missing (old reports).
export function SourceErrorNotice({ source, s, fallback }: { source: Source; s: RaportSourceDto; fallback?: string }) {
  const text = !s.errorCode && fallback ? fallback : errorText(source, s.errorCode)
  return (
    <Notice level="error">
      {text}
      {s.errorMessage && (
        <details className="error-details">
          <summary>Szczegóły techniczne</summary>
          <span className="mono">{s.errorMessage}</span>
        </details>
      )}
    </Notice>
  )
}

// Renders children only when the source has data; otherwise a status notice
export function SourceGate<S extends Source>({
  raport,
  source,
  children,
}: {
  raport: RaportDto
  source: S
  children: (data: PayloadMap[S]) => ReactNode
}) {
  const data = payloadOf(raport, source)
  if (data) return <>{children(data)}</>

  const s = sourceOf(raport, source)
  const label = SOURCE_LABEL[source]

  if (!s) {
    // WL row is created only after the KRS reply delivers the NIP
    return raport.status === 'DONE' ? (
      <Notice level="warn">Rejestr {label} nie został odpytany – brak numeru NIP z KRS.</Notice>
    ) : (
      <Notice level="wait">Czekam na NIP z KRS, żeby odpytać {label}…</Notice>
    )
  }
  switch (s.status) {
    case 'PENDING':
      return <Notice level="wait">Pobieranie danych z {SOURCE_GENITIVE[source]}…</Notice>
    case 'FAILED':
      return <SourceErrorNotice source={source} s={s} />
    case 'SKIPPED':
      // service replied NOT_FOUND – a valid "no entry" answer, not an error
      return <Notice level="info">{notFoundText(source)}</Notice>
    default:
      return <Notice level="warn">{label} nie zwrócił danych.</Notice>
  }
}
