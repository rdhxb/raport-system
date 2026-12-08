// User-facing texts for failed / not-found sources, chosen by ErrorCode sent by the backend.
// errorMessage stays technical (for "Szczegóły techniczne"); these texts are what the user reads.
import type { ErrorCode, Source } from './types'

// Source name in the genitive case, so sentences like "z Białej Listy" read correctly
export const SOURCE_GENITIVE: Record<Source, string> = {
  KRS: 'KRS',
  CRBR: 'CRBR',
  WL: 'Białej Listy',
  CEIDG: 'CEIDG',
  SUDOP: 'SUDOP',
  FINANCE: 'bazy sprawozdań',
  AI: 'modelu AI',
}

// Full sentence for a FAILED source. errorCode is null for reports saved before the backend sent it.
export function errorText(source: Source, code: ErrorCode | null | undefined): string {
  const of = SOURCE_GENITIVE[source]
  switch (code) {
    case 'NOT_FOUND':
      return `Nie znaleziono danych ${of} dla tego numeru.`
    case 'RATE_LIMIT':
      // WL: 100 requests a day, reset at midnight; CEIDG: blocked for 3 minutes
      if (source === 'WL') return 'Wyczerpano dzienny limit zapytań do Białej Listy. Spróbuj ponownie po północy.'
      if (source === 'CEIDG') return 'Przekroczono limit zapytań do CEIDG. Spróbuj ponownie za kilka minut.'
      return `Przekroczono limit zapytań do ${of}. Spróbuj ponownie później.`
    case 'UNAVAILABLE':
      return `Serwis ${of} jest chwilowo niedostępny. Spróbuj ponownie później.`
    case 'TIMEOUT':
      return `Przekroczono czas oczekiwania na odpowiedź ${of}.`
    case 'AUTH':
      return `Brak dostępu do ${of} – klucz dostępu jest nieważny lub wygasł. Skontaktuj się z administratorem.`
    case 'BAD_RESPONSE':
      return `Odpowiedź ${of} jest nieprawidłowa – nie udało się jej odczytać.`
    case 'INVALID_INPUT':
      return `Zapytanie do ${of} zostało odrzucone – sprawdź, czy numer jest poprawny.`
    case 'INTERNAL':
      return `Wewnętrzny błąd systemu podczas pobierania danych z ${of}.`
    default:
      return `Nie udało się pobrać danych z ${of}.`
  }
}

// Short label for the sources list next to the report header
export function errorShort(code: ErrorCode | null | undefined): string {
  switch (code) {
    case 'NOT_FOUND':
      return 'Brak danych'
    case 'RATE_LIMIT':
      return 'Limit zapytań'
    case 'UNAVAILABLE':
      return 'Serwis niedostępny'
    case 'TIMEOUT':
      return 'Brak odpowiedzi'
    case 'AUTH':
      return 'Brak dostępu'
    case 'BAD_RESPONSE':
      return 'Błędna odpowiedź'
    case 'INVALID_INPUT':
      return 'Odrzucony numer'
    case 'INTERNAL':
      return 'Błąd systemu'
    default:
      return 'Błąd pobierania'
  }
}

// SKIPPED = the service replied NOT_FOUND: a valid answer "no entry", not an error.
// CEIDG, FINANCE and SUDOP have their own, richer messages in their tabs.
export function notFoundText(source: Source): string {
  switch (source) {
    case 'KRS':
      return 'W KRS nie ma podmiotu o tym numerze.'
    case 'WL':
      return 'Na Białej Liście nie ma podatnika VAT o tym numerze NIP.'
    default:
      return `Brak danych ${SOURCE_GENITIVE[source]} dla tego numeru.`
  }
}

export function notFoundShort(source: Source): string {
  switch (source) {
    case 'KRS':
      return 'Brak wpisu w KRS'
    case 'WL':
      return 'Brak na Białej Liście'
    case 'CEIDG':
      return 'Brak wpisu – to nie JDG'
    case 'FINANCE':
      return 'Brak wgranego sprawozdania'
    default:
      return 'Brak danych'
  }
}
