import type { PkdData, RaportDto } from '../../types'
import { formatBool, formatDate, formatMoney, joinParts, maskedName } from '../../format'
import { krsAddress } from '../../raport'
import { SourceGate } from '../SourceGate'
import { Card, CopyButton, Expandable, ExternalIcon, Fields, Masonry, Notice } from '../ui'

// KRS API returns the register as a code
const REGISTER_LABEL: Record<string, string> = {
  RejP: 'Rejestr przedsiębiorców (P)',
  RejS: 'Rejestr stowarzyszeń (S)',
}

// "62" + "01" + "Z" → "62.01.Z"
function pkdCode(pkd: PkdData): string {
  return [pkd.kodDzial, pkd.kodKlasa, pkd.kodPodklasa].filter(Boolean).join('.')
}

function PkdTable({ rows }: { rows: PkdData[] }) {
  return (
    <Expandable items={rows}>
      {(visible) => (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Kod</th>
                <th>Opis</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((pkd, i) => (
                // no stable id in the data – index is fine for a static list
                <tr key={i}>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>{pkdCode(pkd) || '—'}</td>
                  <td>{pkd.opis ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Expandable>
  )
}

const KRS_SEARCH_URL = 'https://wyszukiwarka-krs.ms.gov.pl/'

// The KRS API (Ministry of Justice) masks personal data – full names are only in the official PDF extract
function MaskedDataInfo({ krs }: { krs: string }) {
  return (
    <div className="stack">
      <Notice level="info">
        Dane pochodzą z oficjalnego API Krajowego Rejestru Sądowego (Ministerstwo Sprawiedliwości). API nie udostępnia
        pełnych imion i nazwisk osób – dlatego pokazujemy tylko inicjały. Pełne dane znajdziesz w odpisie PDF z
        wyszukiwarki KRS.
      </Notice>
      <details className="guide">
        <summary>Jak pobrać odpis PDF z pełnymi imionami i nazwiskami?</summary>
        <ol className="guide-steps">
          <li>
            Otwórz{' '}
            <a href={KRS_SEARCH_URL} target="_blank" rel="noopener noreferrer" className="ext-link">
              Wyszukiwarkę KRS
              <ExternalIcon />
              <span className="sr-only">(otwiera się w nowej karcie)</span>
            </a>{' '}
            – oficjalną stronę Ministerstwa Sprawiedliwości.
          </li>
          <li>
            Wpisz numer KRS <span className="guide-value mono">{krs}</span>
            <CopyButton value={krs} label="numer KRS" />, wybierz rejestr (przedsiębiorców lub stowarzyszeń) i kliknij{' '}
            <strong>Szukaj</strong>.
          </li>
          <li>Otwórz szczegóły znalezionego podmiotu.</li>
          <li>
            Pobierz <strong>odpis aktualny</strong> w formacie PDF (albo <strong>odpis pełny</strong>, jeśli potrzebujesz
            też historii zmian).
          </li>
          <li>
            W odpisie, w dziale 1 (wspólnicy) i dziale 2 (zarząd, prokurenci), znajdziesz pełne imiona i nazwiska. Odpis
            pobrany z wyszukiwarki ma moc dokumentu urzędowego.
          </li>
        </ol>
      </details>
    </div>
  )
}

export function KrsTab({ raport }: { raport: RaportDto }) {
  return (
    <SourceGate raport={raport} source="KRS">
      {(krs) => {
        const sklad = krs.sklad ?? []
        const wspolnicy = krs.wspolnicy ?? []
        const pkdMain = krs.przedmiotPrzewazajacejDzialalnosci ?? []
        const pkdOther = krs.przedmiotPozostalejDzialalnosci ?? []
        // KRS lists statements oldest first – show the newest on top
        const sprawozdania = [...(krs.wzmiankaOZlozeniuRocznegoSprawozdaniaFinansowego ?? [])].reverse()
        return (
          <div className="stack">
          <MaskedDataInfo krs={krs.krsNumber} />
          <Masonry>
            <Card title="Nagłówek odpisu">
              <Fields
                items={[
                  { label: 'Rejestr', value: krs.rejestr && (REGISTER_LABEL[krs.rejestr] ?? krs.rejestr) },
                  { label: 'Numer KRS', value: krs.krsNumber, mono: true },
                  { label: 'Data rejestracji w KRS', value: formatDate(krs.dataRejestracji) },
                  { label: 'Stan z dnia', value: formatDate(krs.stanZDnia) },
                  { label: 'Numer ostatniego wpisu', value: krs.numerOstatniegoWpisu },
                  { label: 'Data ostatniego wpisu', value: formatDate(krs.dataOstatniegoWpisu) },
                ]}
              />
            </Card>

            <Card title="Dział 1. Podmiot">
              <Fields
                items={[
                  { label: 'Nazwa', value: krs.nazwa, wide: true },
                  { label: 'Forma prawna', value: krs.formaPrawna },
                  { label: 'NIP', value: krs.nip, mono: true },
                  { label: 'REGON', value: krs.regon, mono: true },
                  { label: 'Status OPP', value: formatBool(krs.statusOpp) },
                  {
                    label: 'Siedziba',
                    value: joinParts([krs.miejscowoscSiedziby, krs.gmina && `gm. ${krs.gmina}`, krs.powiat && `pow. ${krs.powiat}`, krs.wojewodztwo]),
                    wide: true,
                  },
                  { label: 'Adres', value: joinParts([krsAddress(krs), krs.kraj]), wide: true },
                  { label: 'E-mail', value: krs.email },
                  { label: 'Strona WWW', value: krs.www },
                ]}
              />
            </Card>

            <Card title="Dział 1. Kapitał">
              <Fields
                items={[
                  { label: 'Kapitał zakładowy', value: formatMoney(krs.kapitalZakladowy, krs.kapitalWaluta) },
                  { label: 'Waluta', value: krs.kapitalWaluta },
                ]}
              />
            </Card>

            <Card title="Dział 1. Wspólnicy" subtitle={wspolnicy.length ? undefined : 'Brak wspólników w odpisie (np. S.A., stowarzyszenie)'}>
              {wspolnicy.length > 0 && (
                <Expandable items={wspolnicy}>
                  {(visible) => (
                    <div className="table-scroll">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Wspólnik</th>
                            <th>Udziały</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((w, i) => (
                            <tr key={i}>
                              <td>
                                {/* a person is masked by KRS ("J*** K******"), a company name is not */}
                                <div>{maskedName(w.nazwa) ?? '—'}</div>
                                {(w.krs || w.nip) && (
                                  <div className="muted mono">
                                    {joinParts([w.krs && `KRS ${w.krs}`, w.nip && `NIP ${w.nip}`])}
                                  </div>
                                )}
                                {w.caloscUdzialow && <div className="muted">Jedyny wspólnik</div>}
                              </td>
                              <td>{w.udzialy ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Expandable>
              )}
            </Card>

            <Card title="Dział 2. Reprezentacja">
              <Fields
                items={[
                  { label: 'Organ', value: krs.organReprezentacji, wide: true },
                  { label: 'Sposób reprezentacji', value: krs.sposobReprezentacji, wide: true },
                ]}
              />
            </Card>

            <Card
              title="Dział 2. Skład organu"
              subtitle={sklad.length ? krs.organReprezentacji : 'Brak składu organu w odpisie'}
            >
              {sklad.length > 0 && (
                <Expandable items={sklad}>
                  {(visible) => (
                    <div className="table-scroll">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Imię i nazwisko</th>
                            <th>Funkcja</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((c, i) => (
                            <tr key={i}>
                              <td>
                                {maskedName(joinParts([c.imie, c.nazwisko], ' ')) ?? '—'}
                                {c.zawieszony && <div className="tone-warn">Zawieszony w czynnościach</div>}
                              </td>
                              <td>{c.funkcja ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Expandable>
              )}
            </Card>

            <Card title="Dział 3. Przedmiot działalności">
              <h3 className="subhead">Przeważająca działalność</h3>
              {pkdMain.length ? <PkdTable rows={pkdMain} /> : <p className="muted">Brak danych.</p>}
              <h3 className="subhead">Pozostała działalność</h3>
              {pkdOther.length ? <PkdTable rows={pkdOther} /> : <p className="muted">Brak danych.</p>}
            </Card>

            <Card title="Dział 3. Sprawozdania finansowe" subtitle="Wzmianki o złożeniu rocznego sprawozdania">
              {sprawozdania.length > 0 ? (
                <Expandable items={sprawozdania}>
                  {(visible) => (
                    <div className="table-scroll">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Za okres</th>
                            <th>Data złożenia</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((r, i) => (
                            <tr key={i}>
                              <td>{r.zaOkresOdDo ?? '—'}</td>
                              <td className="mono">{r.dataZlozenia ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Expandable>
              ) : (
                <p className="muted">Brak złożonych sprawozdań w odpisie.</p>
              )}
            </Card>
          </Masonry>
          </div>
          )
      }}
    </SourceGate>
  )
}
