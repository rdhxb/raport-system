import type { ReactNode } from 'react'
import type { RaportDto, Source } from '../types'
import { SOURCE_LABEL, payloadOf, sourceOf, type PayloadMap } from '../raport'
import { Notice } from './ui'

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
      return <Notice level="wait">Pobieranie danych z {label}…</Notice>
    case 'FAILED':
      return <Notice level="error">Nie udało się pobrać danych z {label}. {s.errorMessage}</Notice>
    case 'SKIPPED':
      return <Notice level="info">Rejestr {label} został pominięty.</Notice>
    default:
      return <Notice level="warn">{label} nie zwrócił danych.</Notice>
  }
}
