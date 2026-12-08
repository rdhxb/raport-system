import { useState } from 'react'
import type { RaportDto, SudopData } from '../../types'
import { ApiError, requestSudop } from '../../api'
import { formatDate, formatMoney, joinParts, plural } from '../../format'
import { payloadOf, raportKind, sourceOf, sudopTotals } from '../../raport'
import { Card, Expandable, Notice } from '../ui'
import { SourceErrorNotice } from '../SourceGate'

type Props = { raport: RaportDto; onRequested: () => void }

// SUDOP (public aid granted to the NIP) is not part of the automatic report –
// the user fetches it here with POST /raports/{requestId}/sudop, the same for JDG and KRS reports.
export function SudopTab({ raport, onRequested }: Props) {
  const s = sourceOf(raport, 'SUDOP')

  if (!s) {
    return (
      <Card title="Pomoc publiczna (SUDOP)" subtitle={sudopSubtitle(raport)}>
        <RequestButton raport={raport} onRequested={onRequested} label="Pobierz dane z SUDOP" />
      </Card>
    )
  }

  switch (s.status) {
    case 'PENDING':
      return <Notice level="wait">Pobieranie danych z SUDOP…</Notice>
    case 'FAILED':
      return (
        <div className="stack">
          <SourceErrorNotice source="SUDOP" s={s} />
          <RequestButton raport={raport} onRequested={onRequested} label="Spróbuj ponownie" />
        </div>
      )
    case 'SKIPPED':
      // sudop-service replied NOT_FOUND – zero results, a valid answer
      return <Notice level="info">W SUDOP nie ma informacji o pomocy publicznej udzielonej {subjectOf(raport)}.</Notice>
  }

  const aid = payloadOf(raport, 'SUDOP') ?? []
  if (aid.length === 0) {
    return <Notice level="info">W SUDOP nie ma informacji o pomocy publicznej udzielonej {subjectOf(raport)}.</Notice>
  }
  return <AidList aid={aid} />
}

function sudopSubtitle(raport: RaportDto): string {
  return `System Udostępniania Danych o Pomocy Publicznej – pomoc udzielona ${subjectOf(raport)}. Dane nie są pobierane automatycznie.`
}

// "podmiotowi o NIP 1234567890" when the report knows the NIP
function subjectOf(raport: RaportDto): string {
  const who = raportKind(raport) === 'NIP' ? 'przedsiębiorcy' : 'spółce'
  return raport.nipNumber ? `${who} o NIP ${raport.nipNumber}` : who
}

function RequestButton({ raport, onRequested, label }: Props & { label: string }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleClick() {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await requestSudop(raport.requestId)
      // the SUDOP row is now PENDING – polling picks it up
      onRequested()
    } catch (err) {
      setError(requestErrorText(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="sudop-request">
      <button type="button" className="btn btn-primary" onClick={handleClick} disabled={submitting}>
        {submitting ? 'Wysyłanie…' : label}
      </button>
      {error && (
        <p className="help help-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function requestErrorText(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Brak połączenia z serwerem.'
  switch (err.status) {
    // report without a NIP (e.g. KRS data had none)
    case 409:
      return 'Raport nie ma zapisanego numeru NIP, więc nie można odpytać SUDOP.'
    case 404:
      return 'Nie znaleziono raportu.'
    default:
      return `Serwer odrzucił zapytanie (${err.status}). Spróbuj ponownie.`
  }
}

function AidList({ aid }: { aid: SudopData[] }) {
  const totals = sudopTotals(aid)
  // newest first; missing dates go last
  const sorted = [...aid].sort((a, b) => (b.dzienUdzieleniaPomocy ?? '').localeCompare(a.dzienUdzieleniaPomocy ?? ''))
  const dates = sorted.map((a) => a.dzienUdzieleniaPomocy).filter((d): d is string => !!d)
  const range = dates.length ? `${formatDate(dates[dates.length - 1])} – ${formatDate(dates[0])}` : null

  return (
    <div className="stack">
      <Card className="sudop-totals">
        <div>
          <p className="field-label">Łączna pomoc brutto</p>
          <p className="big-value">{formatMoney(totals.bruttoPln, 'PLN')}</p>
          <p className="muted">{formatMoney(totals.bruttoEur, 'EUR')}</p>
        </div>
        <div>
          <p className="field-label">Liczba wpisów</p>
          <p className="big-value">{totals.count}</p>
          <p className="muted">{range ?? `${plural(totals.count, 'wpis', 'wpisy', 'wpisów')} w SUDOP`}</p>
        </div>
        <div>
          <p className="field-label">Wartość nominalna</p>
          <p className="big-value">{formatMoney(totals.nominalPln, 'PLN')}</p>
        </div>
      </Card>

      <Card title="Udzielona pomoc" subtitle="Wpisy z SUDOP, od najnowszego.">
        <Expandable items={sorted} limit={10}>
          {(visible) => (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Udzielający pomocy</th>
                    <th>Przeznaczenie / forma</th>
                    <th className="num">Brutto PLN</th>
                    <th className="num">Brutto EUR</th>
                  </tr>
                </thead>
                <tbody>
                  {/* SudopData has no id – index is fine, the list is static once fetched */}
                  {visible.map((a, i) => (
                    <tr key={i}>
                      <td className="mono">{formatDate(a.dzienUdzieleniaPomocy) ?? '—'}</td>
                      <td>
                        {a.nazwaUdzielajacegoPomocy ?? '—'}
                        {a.nipUdzielajacegoPomocy && <div className="muted mono">NIP {a.nipUdzielajacegoPomocy}</div>}
                      </td>
                      <td>
                        {joinParts([a.przeznaczeniePomocyNazwa, a.formaPomocyNazwa], ' · ') ?? '—'}
                        {a.srodekPomocowyNazwa && <div className="muted">{a.srodekPomocowyNazwa}</div>}
                      </td>
                      <td className="num">{formatMoney(a.wartoscBruttoPln, 'PLN') ?? '—'}</td>
                      <td className="num">{formatMoney(a.wartoscBruttoEur, 'EUR') ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Expandable>
      </Card>
    </div>
  )
}
