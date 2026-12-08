// rdhxb.raportservice.model.RaportStatus
export type RaportStatus = 'IN_PROGRESS' | 'DONE'

// rdhxb.raportservice.model.SourceStatus
export type SourceStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'SKIPPED'

// rdhxb.common.base.Source
export type Source = 'KRS' | 'WL' | 'CRBR' | 'CEIDG' | 'SUDOP' | 'FINANCE' | 'AI'

// rdhxb.common.base.ErrorCode – why a source failed; null on SUCCESS and in reports saved before it existed
export type ErrorCode =
  | 'NOT_FOUND'
  | 'RATE_LIMIT'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'AUTH'
  | 'BAD_RESPONSE'
  | 'INVALID_INPUT'
  | 'INTERNAL'

// rdhxb.raportservice.dto.RaportSourceDto
export type RaportSourceDto = {
  source: Source
  status: SourceStatus
  errorMessage: string | null // technical, for "Szczegóły techniczne" only
  payload: unknown
  errorCode: ErrorCode | null
}

// rdhxb.raportservice.model.GeneratedFrom
export type GeneratedFrom = 'KRS' | 'NIP'

// rdhxb.raportservice.dto.RaportDto
export type RaportDto = {
  requestId: string
  status: RaportStatus
  completedAt: string | null // Instant → ISO string, np. "2026-11-04T15:55:07.649Z"; null dopóki IN_PROGRESS
  raportSources: RaportSourceDto[]
  generatedFrom: GeneratedFrom | null
  krsNumber: string | null // number the report was started with (KRS flow)
  nipNumber: string | null // number the report was started with (NIP flow)
}

// ===== Payloads (RaportSourceDto.payload, depends on source) =====
// LocalDate / LocalDateTime / Instant → ISO string, BigDecimal → number

// rdhxb.common.krs.KrsData
export type KrsData = {
  krsNumber: string
  rejestr: string | null
  stanZDnia: string | null
  dataRejestracji: string | null
  numerOstatniegoWpisu: number | null
  dataOstatniegoWpisu: string | null
  nazwa: string | null
  formaPrawna: string | null
  nip: string | null
  regon: string | null
  statusOpp: boolean | null
  ulica: string | null
  nrDomu: string | null
  nrLokalu: string | null
  miejscowosc: string | null
  kodPocztowy: string | null
  poczta: string | null
  kraj: string | null
  krajSiedziby: string | null
  wojewodztwo: string | null
  powiat: string | null
  gmina: string | null
  miejscowoscSiedziby: string | null
  email: string | null
  www: string | null
  kapitalZakladowy: number | null
  kapitalWaluta: string | null
  organReprezentacji: string | null
  sposobReprezentacji: string | null
  // Optional: raports stored before these fields existed don't have them
  sklad?: CzlonekOrganuData[] | null
  przedmiotPrzewazajacejDzialalnosci?: PkdData[] | null
  przedmiotPozostalejDzialalnosci?: PkdData[] | null
  wzmiankaOZlozeniuRocznegoSprawozdaniaFinansowego?: SprawozdanieFinansoweData[] | null
  wspolnicy?: WspolnikData[] | null
}

// rdhxb.common.krs.CzlonekOrganuData
export type CzlonekOrganuData = {
  imie: string | null
  nazwisko: string | null
  funkcja: string | null
  zawieszony: boolean | null
}

// rdhxb.common.krs.WspolnikData
export type WspolnikData = {
  nazwa: string | null
  nip: string | null
  krs: string | null
  udzialy: string | null // free text from KRS, e.g. "100 UDZIAŁÓW O ŁĄCZNEJ WARTOŚCI 5 000,00 ZŁ"
  caloscUdzialow: boolean | null
}

// rdhxb.common.krs.PkdData
export type PkdData = {
  opis: string | null
  kodDzial: string | null
  kodKlasa: string | null
  kodPodklasa: string | null
}

// rdhxb.common.krs.SprawozdanieFinansoweData (dates kept as KRS strings, "dd.MM.yyyy")
export type SprawozdanieFinansoweData = {
  dataZlozenia: string | null
  zaOkresOdDo: string | null
}

// rdhxb.common.nip.WlData
export type WlData = {
  name: string | null
  nip: string | null
  statusVat: string | null
  regon: string | null
  pesel: string | null
  krs: string | null
  residenceAddress: string | null
  workingAddress: string | null
  registrationLegalDate: string | null
  registrationDenialDate: string | null
  registrationDenialBasis: string | null
  restorationDate: string | null
  restorationBasis: string | null
  removalDate: string | null
  removalBasis: string | null
  exemptionSmeDate: string | null
  accountNumbers: string[] | null
  hasVirtualAccounts: boolean | null
  wlRequestId: string | null
  requestDateTime: string | null
}

// rdhxb.common.crbr.StatusCrbr
export type StatusCrbr = 'ISTNIEJA_INFORMACJE' | 'BRAK_INFORMACJI' | 'BLAD_FORMALNY'

// rdhxb.common.crbr.CrbrPowiazanieData
export type CrbrPowiazanieData = {
  pesel: string | null
  imie: string | null
  nazwisko: string | null
  krs: string | null
  nazwa: string | null
  nip: string | null
  rodzajUprawnien: string | null
  ilosc: number | null
  jednostkaMiary: string | null
  zrodlowa: boolean | null
}

// rdhxb.common.crbr.CrbrData
export type CrbrData = {
  krsNumber: string
  status: StatusCrbr
  identyfikatorWniosku: string | null
  fetchedAt: string | null
  powiazania: CrbrPowiazanieData[] | null
}

// rdhxb.common.ceidg.CeidgPkdData – code like "4339Z"
export type CeidgPkdData = {
  kod: string | null
  nazwa: string | null
}

// rdhxb.common.ceidg.CeidgHistoriaData – previous (non-current) business of the same NIP
export type CeidgHistoriaData = {
  ceidgId: string | null
  nazwa: string | null
  status: string | null
  dataRozpoczecia: string | null
  dataZakonczenia: string | null
  dataWykreslenia: string | null
}

// rdhxb.common.ceidg.CeidgData
// When maAktualnaFirme is false only nip, fetchedAt and historia are filled
export type CeidgData = {
  fetchedAt: string | null
  nip: string | null
  maAktualnaFirme: boolean | null
  ceidgId: string | null
  nazwa: string | null
  status: string | null // AKTYWNY, ZAWIESZONY, WYKRESLONY, OCZEKUJE_NA_ROZPOCZECIE_DZIALANOSCI, …
  numerStatusu: number | null
  imie: string | null
  nazwisko: string | null
  regon: string | null
  obywatelstwa: string[] | null
  dataRozpoczecia: string | null
  dataZawieszenia: string | null
  dataWznowienia: string | null
  dataZakonczenia: string | null
  dataWykreslenia: string | null
  ulica: string | null
  budynek: string | null
  lokal: string | null
  miasto: string | null
  kodPocztowy: string | null
  wojewodztwo: string | null
  powiat: string | null
  gmina: string | null
  kraj: string | null
  adresKorespondencyjny: string | null
  telefon: string | null
  email: string | null
  www: string | null
  wspolnoscMajatkowa: string | null
  rokPkd: string | null
  pkdGlowny: CeidgPkdData | null
  pkd: CeidgPkdData[] | null
  historia: CeidgHistoriaData[] | null
}

// rdhxb.common.sudop.SudopData – one granted public aid (SUDOP payload is a list of these)
export type SudopData = {
  dzienUdzieleniaPomocy: string | null
  nipUdzielajacegoPomocy: string | null
  nazwaUdzielajacegoPomocy: string | null
  srodekPomocowyNazwa: string | null
  przeznaczeniePomocyKod: string | null
  przeznaczeniePomocyNazwa: string | null
  formaPomocyKod: string | null
  formaPomocyNazwa: string | null
  wartoscNominalnaPln: number | null
  wartoscBruttoPln: number | null
  wartoscBruttoEur: number | null
}

// ===== Financial statement (finance-service, uploaded XML) =====

// rdhxb.common.finance.Sekcja – which table a row belongs to
export type FinanceSekcja = 'AKTYWA' | 'PASYWA' | 'RZIS'

// rdhxb.common.finance.FinanceTable.FinanceRow – one position across all years, in the order of the form.
// symbol "" marks a total row (Aktywa razem / Pasywa razem)
export type FinanceTableRow = {
  sekcja: FinanceSekcja
  symbol: string
  nazwa: string
  // Map<Integer, BigDecimal> → JSON object with string keys, e.g. { "2024": 123.45 }; missing year = no value
  wartosci: Record<string, number | null>
  // % change against the previous year, always without a sign; key = the newer year.
  // Missing for the oldest year and when the previous year is 0 or empty. Optional – older reports lack it
  zmiana?: Record<string, number | null>
  // direction of the change for the same keys: true = higher than the previous year
  isPositive?: Record<string, boolean>
}

// rdhxb.common.finance.FinanceTable.WgraneSprawozdanie – one uploaded statement (oldest first)
export type FinanceStatement = {
  rok: number
  okresOd: string | null
  okresDo: string | null
  dataSporzadzenia: string | null
  czyKontynuacja: boolean
}

// rdhxb.common.finance.FinanceTable – the FINANCE payload: table built by finance-service from all
// statements uploaded for the report's KRS. Each year already comes from the newest statement containing it.
// Reports created earlier hold a list of FinanceData (or a single object) – treated as an old format.
export type FinanceTable = {
  nazwa: string | null
  krs: string | null
  nip: string | null
  lata: number[] // newest first
  // RZIS rows are missing for the cost-by-function variant (RZiSKalk, not parsed yet)
  rows: FinanceTableRow[]
  wgraneSprawozdania: FinanceStatement[]
}
