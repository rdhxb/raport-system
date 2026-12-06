import type { CeidgData, RaportDto } from '../../types'
import { formatDate, formatDateTime, joinParts } from '../../format'
import { ceidgAddress, ceidgOwner, ceidgStatusLabel, formatPkdCode, payloadOf, sourceOf } from '../../raport'
import { SourceGate } from '../SourceGate'
import { Card, Expandable, Fields, Masonry, Notice } from '../ui'
import { CheckCompanyButton } from './LinksTab'

type Props = {
  raport: RaportDto
  onCheckCompany: (krs: string) => Promise<void>
}

export function CeidgTab({ raport, onCheckCompany }: Props) {
  // NOT_FOUND from ceidg-service → SKIPPED: the NIP is not a sole proprietorship
  if (sourceOf(raport, 'CEIDG')?.status === 'SKIPPED') {
    const krs = payloadOf(raport, 'WL')?.krs
    return (
      <Card title="Brak wpisu w CEIDG">
        <p className="muted">
          W Centralnej Ewidencji i Informacji o Działalności Gospodarczej nie ma wpisu dla tego numeru NIP. Podmiot nie
          jest jednoosobową działalnością gospodarczą – może to być spółka zarejestrowana w KRS.
        </p>
        {krs ? (
          <>
            <p className="muted" style={{ marginTop: 12 }}>
              Biała Lista podaje dla tego NIP numer KRS <span className="mono">{krs}</span>.
            </p>
            <CheckCompanyButton krs={krs} onCheckCompany={onCheckCompany} label="Sprawdź firmę po KRS" />
          </>
        ) : (
          <p className="muted" style={{ marginTop: 12 }}>
            Jeśli znasz numer KRS, utwórz nowy raport w trybie KRS.
          </p>
        )}
      </Card>
    )
  }

  return (
    <SourceGate raport={raport} source="CEIDG">
      {(ceidg) => (
        <div className="stack">
          {ceidg.maAktualnaFirme ? (
            <CurrentBusiness ceidg={ceidg} />
          ) : (
            <Notice level="warn">
              Dla NIP {ceidg.nip} nie ma aktualnej działalności w CEIDG – wszystkie wpisy są wykreślone. Poniżej historia wpisów.
            </Notice>
          )}
          <History ceidg={ceidg} />
          <Card title="Zapytanie do CEIDG">
            <Fields
              items={[
                { label: 'Identyfikator wpisu', value: ceidg.ceidgId, mono: true, wide: true },
                { label: 'Data pobrania', value: formatDateTime(ceidg.fetchedAt) },
              ]}
            />
          </Card>
        </div>
      )}
    </SourceGate>
  )
}

const STATUS_TONE: Record<string, string> = {
  AKTYWNY: 'tone-ok',
  ZAWIESZONY: 'tone-warn',
  WYKRESLONY: 'tone-error',
}

function CurrentBusiness({ ceidg }: { ceidg: CeidgData }) {
  const pkd = ceidg.pkd ?? []
  const main = ceidg.pkdGlowny
  // pkdGlowny is usually repeated in the full list – show it once, in its own section
  const other = pkd.filter((p) => p.kod !== main?.kod)

  return (
    <>
      <Card className="vat-card">
        <div className="vat-status">
          <p className="field-label">Status działalności w CEIDG</p>
          <p className={`big-value ${(ceidg.status && STATUS_TONE[ceidg.status]) ?? ''}`}>
            {ceidgStatusLabel(ceidg.status) ?? 'Brak danych'}
          </p>
          {ceidg.dataRozpoczecia && <p className="muted">Działalność rozpoczęta {formatDate(ceidg.dataRozpoczecia)}</p>}
        </div>
        <Fields
          items={[
            { label: 'Rozpoczęcie', value: formatDate(ceidg.dataRozpoczecia) },
            { label: 'Zawieszenie', value: formatDate(ceidg.dataZawieszenia), optional: true },
            { label: 'Wznowienie', value: formatDate(ceidg.dataWznowienia), optional: true },
            { label: 'Zakończenie', value: formatDate(ceidg.dataZakonczenia), optional: true },
            { label: 'Wykreślenie', value: formatDate(ceidg.dataWykreslenia), optional: true },
          ]}
        />
      </Card>

      <Masonry>
        <Card title="Przedsiębiorca">
          <Fields
            items={[
              { label: 'Nazwa firmy', value: ceidg.nazwa, wide: true },
              { label: 'Właściciel', value: ceidgOwner(ceidg) },
              { label: 'Obywatelstwo', value: ceidg.obywatelstwa?.join(', ') },
              { label: 'NIP', value: ceidg.nip, mono: true },
              { label: 'REGON', value: ceidg.regon, mono: true },
              { label: 'Wspólność majątkowa', value: ceidg.wspolnoscMajatkowa, optional: true },
            ]}
          />
        </Card>

        <Card title="Adres działalności">
          <Fields
            items={[
              { label: 'Adres', value: joinParts([ceidgAddress(ceidg), ceidg.kraj]), wide: true },
              {
                label: 'Lokalizacja',
                value: joinParts([ceidg.gmina && `gm. ${ceidg.gmina}`, ceidg.powiat && `pow. ${ceidg.powiat}`, ceidg.wojewodztwo]),
                wide: true,
              },
              { label: 'Adres do doręczeń', value: ceidg.adresKorespondencyjny, wide: true, optional: true },
            ]}
          />
        </Card>

        <Card title="Kontakt">
          <Fields
            items={[
              { label: 'Telefon', value: ceidg.telefon },
              { label: 'E-mail', value: ceidg.email },
              { label: 'Strona WWW', value: ceidg.www, wide: true },
            ]}
          />
        </Card>

        <Card title="Przedmiot działalności" subtitle={ceidg.rokPkd ? `Klasyfikacja PKD ${ceidg.rokPkd}` : undefined}>
          <h3 className="subhead">Przeważająca działalność</h3>
          {main ? <PkdTable rows={[main]} /> : <p className="muted">Brak danych.</p>}
          <h3 className="subhead">Pozostała działalność</h3>
          {other.length ? <PkdTable rows={other} /> : <p className="muted">Brak danych.</p>}
        </Card>
      </Masonry>
    </>
  )
}

function PkdTable({ rows }: { rows: NonNullable<CeidgData['pkd']> }) {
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
                <tr key={pkd.kod ?? i}>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>{formatPkdCode(pkd.kod) ?? '—'}</td>
                  <td>{pkd.nazwa ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Expandable>
  )
}

// Previous businesses of the same NIP (backend sorts newest first)
function History({ ceidg }: { ceidg: CeidgData }) {
  const rows = ceidg.historia ?? []
  return (
    <Card
      title="Historia wpisów w CEIDG"
      subtitle={rows.length ? 'Wcześniejsze działalności prowadzone pod tym NIP' : 'Brak wcześniejszych wpisów dla tego NIP'}
    >
      {rows.length > 0 && (
        <Expandable items={rows}>
          {(visible) => (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Nazwa</th>
                    <th>Status</th>
                    <th>Rozpoczęcie</th>
                    <th>Zakończenie</th>
                    <th>Wykreślenie</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((h, i) => (
                    <tr key={h.ceidgId ?? i}>
                      <td>{h.nazwa ?? '—'}</td>
                      <td>{ceidgStatusLabel(h.status) ?? '—'}</td>
                      <td className="mono">{formatDate(h.dataRozpoczecia) ?? '—'}</td>
                      <td className="mono">{formatDate(h.dataZakonczenia) ?? '—'}</td>
                      <td className="mono">{formatDate(h.dataWykreslenia) ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Expandable>
      )}
    </Card>
  )
}
