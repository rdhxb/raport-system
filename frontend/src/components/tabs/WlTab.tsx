import { useState, type FormEvent } from 'react'
import type { RaportDto, WlData } from '../../types'
import { formatAccount, formatDate, formatDateTime } from '../../format'
import { SourceGate } from '../SourceGate'
import { Card, Expandable, Fields, Masonry } from '../ui'

export function WlTab({ raport }: { raport: RaportDto }) {
  return (
    <SourceGate raport={raport} source="WL">
      {(wl) => {
        const accounts = wl.accountNumbers ?? []
        return (
          <div className="stack">
            <Card className="vat-card">
              <div className="vat-status">
                <p className="field-label">Status VAT{wl.requestDateTime && ` na ${formatDate(wl.requestDateTime)}`}</p>
                <p className={`big-value ${wl.statusVat === 'Czynny' ? 'tone-ok' : 'tone-warn'}`}>{wl.statusVat ?? 'Brak danych'}</p>
                {wl.registrationLegalDate && (
                  <p className="muted">Podatnik zarejestrowany od {formatDate(wl.registrationLegalDate)}</p>
                )}
              </div>
              <AccountCheck wl={wl} />
            </Card>

            <Masonry>
              <Card
                title="Rachunki na Białej Liście"
                subtitle={wl.hasVirtualAccounts ? 'Podmiot posiada maski kont wirtualnych.' : 'Podmiot nie posiada masek kont wirtualnych.'}
              >
                {accounts.length === 0 ? (
                  <p className="muted">Brak zgłoszonych rachunków.</p>
                ) : (
                  <Expandable items={accounts}>
                    {(visible) => (
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Numer rachunku</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((nrb) => (
                            <tr key={nrb}>
                              <td className="mono">{formatAccount(nrb)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </Expandable>
                )}
              </Card>

              <Card title="Dane podatnika">
                <Fields
                  items={[
                    { label: 'Nazwa', value: wl.name, wide: true },
                    { label: 'NIP', value: wl.nip, mono: true },
                    { label: 'REGON', value: wl.regon, mono: true },
                    { label: 'KRS', value: wl.krs, mono: true },
                    { label: 'PESEL', value: wl.pesel, mono: true },
                    { label: 'Adres siedziby', value: wl.residenceAddress, wide: true },
                    { label: 'Adres działalności', value: wl.workingAddress, wide: true, optional: true },
                  ]}
                />
              </Card>

              <Card title="Historia rejestracji VAT">
                <Fields
                  items={[
                    { label: 'Rejestracja', value: formatDate(wl.registrationLegalDate) },
                    { label: 'Odmowa rejestracji', value: formatDate(wl.registrationDenialDate) },
                    { label: 'Wykreślenie', value: formatDate(wl.removalDate) },
                    { label: 'Przywrócenie', value: formatDate(wl.restorationDate) },
                    { label: 'Podstawa odmowy', optional: true, value: wl.registrationDenialBasis, wide: true },
                    { label: 'Podstawa wykreślenia', optional: true, value: wl.removalBasis, wide: true },
                    { label: 'Podstawa przywrócenia', optional: true, value: wl.restorationBasis, wide: true },
                    { label: 'Zwolnienie (MŚP)', value: formatDate(wl.exemptionSmeDate) },
                  ]}
                />
              </Card>

              <Card title="Zapytanie do Białej Listy">
                <Fields
                  items={[
                    { label: 'Identyfikator zapytania', value: wl.wlRequestId, mono: true, wide: true },
                    { label: 'Data zapytania', value: formatDateTime(wl.requestDateTime) },
                  ]}
                />
              </Card>
            </Masonry>
          </div>
        )
      }}
    </SourceGate>
  )
}

// Checks an invoice account against the accounts already fetched (client-side, no API call)
function AccountCheck({ wl }: { wl: WlData }) {
  const [input, setInput] = useState('')
  const [result, setResult] = useState<'found' | 'missing' | 'invalid' | null>(null)

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // accept spaces, dashes and an optional "PL" prefix
    const nrb = input.replace(/^\s*PL/i, '').replace(/\D/g, '')
    if (nrb.length !== 26) {
      setResult('invalid')
      return
    }
    setResult((wl.accountNumbers ?? []).includes(nrb) ? 'found' : 'missing')
  }

  return (
    <form className="account-check" onSubmit={handleSubmit} noValidate>
      <label htmlFor="nrb" className="field-label-strong">
        Sprawdź numer rachunku z faktury
      </label>
      <div className="inline-form">
        <input
          id="nrb"
          className="input mono"
          value={input}
          onChange={(e) => {
            setInput(e.target.value)
            setResult(null)
          }}
          inputMode="numeric"
          placeholder="26 cyfr"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-secondary">
          Sprawdź rachunek
        </button>
      </div>
      <p className="help" role="status">
        {result === 'found' && <span className="tone-ok">Rachunek jest na Białej Liście.</span>}
        {result === 'missing' &&
          (wl.hasVirtualAccounts ? (
            <span className="tone-warn">
              Rachunku nie ma na liście, ale podmiot ma konta wirtualne – sprawdź go na stronie Ministerstwa Finansów.
            </span>
          ) : (
            <span className="tone-error">Rachunku nie ma na Białej Liście.</span>
          ))}
        {result === 'invalid' && <span className="tone-error">Numer rachunku musi mieć 26 cyfr.</span>}
      </p>
    </form>
  )
}
