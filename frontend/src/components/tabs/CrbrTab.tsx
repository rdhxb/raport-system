import type { RaportDto, StatusCrbr } from '../../types'
import { formatAmount, formatDateTime } from '../../format'
import { groupBeneficiaries, relatedCompanies } from '../../raport'
import { SourceGate } from '../SourceGate'
import { Card, Fields, Masonry, Notice } from '../ui'

const STATUS_LABEL: Record<StatusCrbr, string> = {
  ISTNIEJA_INFORMACJE: 'Istnieją informacje',
  BRAK_INFORMACJI: 'Brak informacji',
  BLAD_FORMALNY: 'Błąd formalny',
}

export function CrbrTab({ raport }: { raport: RaportDto }) {
  return (
    <SourceGate raport={raport} source="CRBR">
      {(crbr) => {
        const people = groupBeneficiaries(crbr)
        const companies = relatedCompanies(people)
        return (
          <Masonry>
            {people.length === 0 && (
              <Notice level="warn">CRBR nie zwrócił beneficjentów rzeczywistych dla tej spółki.</Notice>
            )}

            {people.map((p) => (
              <Card key={p.key} title={p.name}>
                <Fields
                  items={[
                    { label: 'PESEL', value: p.pesel, mono: true },
                    { label: 'Inne spółki w CRBR', value: p.related.length },
                  ]}
                />

                <h3 className="subhead">Udziały i uprawnienia w badanej spółce</h3>
                {p.rights.some((r) => r.rodzajUprawnien) ? (
                  <div className="table-scroll">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Rodzaj uprawnień</th>
                          <th className="num">Wielkość</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.rights.map((r, i) => (
                          // no stable id in the data – index is fine for a static list
                          <tr key={i}>
                            <td>{r.rodzajUprawnien ?? '—'}</td>
                            <td className="num">{formatAmount(r.ilosc, r.jednostkaMiary) ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted">Zgłoszony jako beneficjent bez szczegółów uprawnień.</p>
                )}
              </Card>
            ))}

            <Card title="Zgłoszenie">
              <Fields
                items={[
                  { label: 'Identyfikator wniosku', value: crbr.identyfikatorWniosku, mono: true, wide: true },
                  { label: 'Status zapytania', value: STATUS_LABEL[crbr.status] ?? crbr.status },
                  { label: 'Pobrano', value: formatDateTime(crbr.fetchedAt) },
                  { label: 'Numer KRS', value: crbr.krsNumber, mono: true },
                  { label: 'Liczba beneficjentów', value: people.length },
                  { label: 'Powiązane spółki', value: companies.length },
                ]}
              />
            </Card>
          </Masonry>
        )
      }}
    </SourceGate>
  )
}
