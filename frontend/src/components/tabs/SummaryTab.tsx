import { useState } from 'react'
import type { RaportDto } from '../../types'
import { ApiError, requestAiSummary } from '../../api'
import { TAB_LABEL, type TabId } from '../../tabs'
import { buildSignals } from '../../signals'
import { formatDate, formatMoney, joinParts } from '../../format'
import { ceidgAddress, ceidgOwner, ceidgStatusLabel, formatPkdCode, payloadOf, raportKind, sourceOf } from '../../raport'
import { Badge, Card, Fields, Notice } from '../ui'

type Props = { raport: RaportDto; onTabChange: (tab: TabId) => void }

type SummaryTabProps = Props & { onRequested: () => void }

export function SummaryTab({ raport, onTabChange, onRequested }: SummaryTabProps) {
  const signals = buildSignals(raport)

  return (
    <div className="layout-aside">
      <div className="stack">
        <Card title="Sygnały z rejestrów" subtitle="Fakty odczytane z pobranych danych. FirmCzek nie wystawia oceny firmy.">
          {signals.length === 0 ? (
            <Notice level="wait">Sygnały pojawią się po pobraniu danych.</Notice>
          ) : (
            <ul className="signals">
              {signals.map((s) => (
                <li key={s.text} className="signal">
                  <Badge level={s.level} />
                  <span className="signal-text">{s.text}</span>
                  <button type="button" className="link signal-link" onClick={() => onTabChange(s.tab)}>
                    {TAB_LABEL[s.tab]}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {raport.status !== 'DONE' && signals.length > 0 && (
            <p className="card-foot">Raport w trakcie – lista uzupełni się automatycznie.</p>
          )}
        </Card>

        <AiSummaryCard raport={raport} onRequested={onRequested} />
      </div>

      {raportKind(raport) === 'NIP' ? (
        <CeidgKeyData raport={raport} onTabChange={onTabChange} />
      ) : (
        <KrsKeyData raport={raport} onTabChange={onTabChange} />
      )}
    </div>
  )
}

// Sole proprietorship: CEIDG + WL
function CeidgKeyData({ raport, onTabChange }: Props) {
  const ceidg = payloadOf(raport, 'CEIDG')
  const wl = payloadOf(raport, 'WL')
  const pkd = ceidg?.pkdGlowny
  const mainPkd = pkd ? joinParts([formatPkdCode(pkd.kod), pkd.nazwa], ' ') : null

  return (
    <Card title="Najważniejsze dane">
      <Fields
        columns={1}
        items={[
          {
            label: 'Forma prawna',
            value: ceidg?.maAktualnaFirme ? 'Jednoosobowa działalność gospodarcza' : null,
          },
          { label: 'Właściciel', value: ceidg && ceidgOwner(ceidg) },
          {
            label: 'Status w CEIDG',
            value: ceidg && ceidgStatusLabel(ceidg.status),
          },
          {
            label: 'Data rozpoczęcia działalności',
            value: ceidg && formatDate(ceidg.dataRozpoczecia),
          },
          { label: 'Status VAT', value: wl?.statusVat },
          {
            label: 'Adres działalności',
            value: (ceidg && ceidgAddress(ceidg)) ?? wl?.workingAddress ?? wl?.residenceAddress,
          },
          { label: 'Przeważające PKD', value: mainPkd, optional: true },
        ]}
      />
      {ceidg && (
        <p className="card-foot">
          <button type="button" className="link" onClick={() => onTabChange('ceidg')}>
            Pełny wpis w zakładce CEIDG
          </button>
        </p>
      )}
    </Card>
  )
}

// Company: KRS + WL
function KrsKeyData({ raport, onTabChange }: Props) {
  const krs = payloadOf(raport, 'KRS')
  const wl = payloadOf(raport, 'WL')

  // New KRS fields are optional – older raports don't have them
  const board = krs?.sklad?.length
    ? krs.sklad.map((c) => joinParts([joinParts([c.imie, c.nazwisko], ' '), c.funkcja?.toLowerCase()], ' – ')).join('; ')
    : null
  const partners = krs?.wspolnicy?.length ? krs.wspolnicy.map((w) => w.nazwa ?? '—').join('; ') : null
  const pkd = krs?.przedmiotPrzewazajacejDzialalnosci?.[0]
  const mainPkd = pkd ? joinParts([[pkd.kodDzial, pkd.kodKlasa, pkd.kodPodklasa].filter(Boolean).join('.'), pkd.opis], ' ') : null
  const statements = krs?.wzmiankaOZlozeniuRocznegoSprawozdaniaFinansowego
  const last = statements?.length ? statements[statements.length - 1] : null
  const lastStatement = last ? joinParts([last.zaOkresOdDo, last.dataZlozenia && `złożone ${last.dataZlozenia}`]) : null

  return (
    <Card title="Najważniejsze dane">
      <Fields
        columns={1}
        items={[
          { label: 'Forma prawna', value: krs?.formaPrawna },
          {
            label: 'Kapitał zakładowy',
            value: krs && formatMoney(krs.kapitalZakladowy, krs.kapitalWaluta),
          },
          {
            label: 'Data rejestracji w KRS',
            value: krs && formatDate(krs.dataRejestracji),
          },
          { label: 'Status VAT', value: wl?.statusVat },
          {
            label: 'Siedziba',
            value: krs && joinParts([krs.miejscowoscSiedziby ?? krs.miejscowosc, krs.wojewodztwo?.toLowerCase()]),
          },
          { label: 'Reprezentacja', value: krs?.sposobReprezentacji },
          {
            label: krs?.organReprezentacji ? `Skład: ${krs.organReprezentacji.toLowerCase()}` : 'Skład organu',
            value: board,
            optional: true,
          },
          { label: 'Wspólnicy', value: partners, optional: true },
          { label: 'Przeważające PKD', value: mainPkd, optional: true },
          {
            label: 'Ostatnie sprawozdanie finansowe',
            value: lastStatement,
            optional: true,
          },
        ]}
      />
      {krs && (
        <p className="card-foot">
          <button type="button" className="link" onClick={() => onTabChange('krs')}>
            Pełny odpis w zakładce KRS
          </button>
        </p>
      )}
    </Card>
  )
}

// Model description is generated on demand: POST /raports/{id}/aisummary creates a PENDING "AI" source,
// polling (onRequested → refresh) keeps asking until summary-service replies with the text.
function AiSummaryCard({ raport, onRequested }: { raport: RaportDto; onRequested: () => void }) {
  const s = sourceOf(raport, 'AI')
  const text = payloadOf(raport, 'AI')

  return (
    <Card
      title="Opis AI"
      subtitle="Opis wygenerowany przez model językowy na podstawie pobranych danych. Może zawierać błędy – sprawdź fakty w zakładkach."
    >
      {!s && <AiRequestButton raport={raport} onRequested={onRequested} />}
      {s?.status === 'PENDING' && <Notice level="wait">Model generuje opis… to może potrwać nawet kilka minut.</Notice>}
      {s?.status === 'FAILED' && (
        <div className="stack">
          <Notice level="error">
            Nie udało się wygenerować opisu.
            {s.errorMessage ? ` ${s.errorMessage}` : ''}
          </Notice>
          {/* backend re-sends only when the AI row is FAILED (it is reset to PENDING) */}
          <AiRequestButton raport={raport} onRequested={onRequested} label="Spróbuj ponownie" />
        </div>
      )}
      {s?.status === 'SKIPPED' && <Notice level="info">Model nie zwrócił opisu.</Notice>}
      {s?.status === 'SUCCESS' &&
        (text?.trim() ? <p className="ai-summary">{text.trim()}</p> : <Notice level="info">Model zwrócił pusty opis.</Notice>)}
    </Card>
  )
}

type AiRequestButtonProps = { raport: RaportDto; onRequested: () => void; label?: string }

function AiRequestButton({ raport, onRequested, label = 'Wygeneruj opis AI' }: AiRequestButtonProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The model needs the full data – wait until every source answered (SUDOP on demand included)
  const ready = raport.status === 'DONE' && !raport.raportSources.some((r) => r.status === 'PENDING')

  async function handleClick() {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await requestAiSummary(raport.requestId)
      // the AI row is now PENDING – polling picks it up
      onRequested()
    } catch (err) {
      setError(aiErrorText(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="sudop-request">
      <button type="button" className="btn btn-primary" onClick={handleClick} disabled={!ready || submitting}>
        {submitting ? 'Wysyłanie…' : label}
      </button>
      {!ready && <p className="help">Opis będzie można wygenerować, gdy zbieranie danych się zakończy.</p>}
      {error && (
        <p className="help help-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function aiErrorText(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Brak połączenia z serwerem.'
  if (err.status === 404) return 'Nie znaleziono raportu.'
  return `Serwer odrzucił zapytanie (${err.status}). Spróbuj ponownie.`
}
