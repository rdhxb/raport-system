import { useState, type FormEvent } from 'react'
import { ApiError, createKrsRaport, createNipRaport } from './api'
import type { RaportKind } from './raport'

// KRS and NIP are both 10 digits – the user picks which one they type
const TEN_DIGITS = /^\d{10}$/
const NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7]

// NIP check digit: weighted sum of the first 9 digits mod 11 (10 is never valid)
function isValidNip(nip: string): boolean {
  if (!TEN_DIGITS.test(nip)) return false
  const sum = NIP_WEIGHTS.reduce((acc, w, i) => acc + w * Number(nip[i]), 0)
  const check = sum % 11
  return check !== 10 && check === Number(nip[9])
}

export type Mode = {
  label: string
  short: string // segmented control label
  hint: string
  sections: { title: string; text: string }[]
  // gets digits only; returns an error message or null when valid
  validate: (digits: string) => string | null
  create: (digits: string) => Promise<string>
}

export const MODES: Record<RaportKind, Mode> = {
  KRS: {
    label: 'Numer KRS',
    short: 'Spółka (KRS)',
    hint: 'Spółki, fundacje i stowarzyszenia. Możesz wpisać numer z myślnikami lub spacjami.',
    sections: [
      { title: 'KRS', text: 'Dane rejestrowe, kapitał, siedziba i sposób reprezentacji' },
      { title: 'CRBR', text: 'Beneficjenci rzeczywiści i ich uprawnienia' },
      { title: 'Biała Lista', text: 'Status VAT i zarejestrowane rachunki bankowe' },
    ],
    validate: (d) => (d.length === 0 ? 'Wpisz numer KRS.' : TEN_DIGITS.test(d) ? null : 'Numer KRS musi mieć 10 cyfr.'),
    create: createKrsRaport,
  },
  NIP: {
    label: 'NIP przedsiębiorcy',
    short: 'JDG (NIP)',
    hint: 'Jednoosobowa działalność gospodarcza (CEIDG). Możesz wpisać NIP z prefiksem PL i myślnikami.',
    sections: [
      { title: 'CEIDG', text: 'Właściciel, status działalności, adres, PKD i historia wpisów' },
      { title: 'Biała Lista', text: 'Status VAT i zarejestrowane rachunki bankowe' },
    ],
    validate: (d) =>
      d.length === 0
        ? 'Wpisz numer NIP.'
        : !TEN_DIGITS.test(d)
          ? 'NIP musi mieć 10 cyfr.'
          : isValidNip(d)
            ? null
            : 'Nieprawidłowy NIP – nie zgadza się cyfra kontrolna.',
    create: createNipRaport,
  },
}

// State + submit of the "KRS / NIP number" form (start screen and header search)
export function useNumberForm(initialKind: RaportKind, onStarted: (requestId: string, kind: RaportKind) => void) {
  const [kind, setKind] = useState<RaportKind>(initialKind)
  const [input, setInputValue] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const mode = MODES[kind]
  // user may paste "PL 525-000-12-34" or "0000 123 456" – keep digits only
  const digits = input.replace(/^\s*PL/i, '').replace(/\D/g, '')

  function switchKind(next: RaportKind) {
    setKind(next)
    setError(null)
  }

  function setInput(value: string) {
    setInputValue(value)
    setError(null)
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    // without this the browser reloads the page on submit
    e.preventDefault()
    const invalid = mode.validate(digits)
    if (invalid) {
      setError(invalid)
      return
    }
    if (submitting) return

    setSubmitting(true)
    setError(null)
    try {
      const id = await mode.create(digits)
      onStarted(id, kind)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `Serwer odrzucił zapytanie (${err.status}). Spróbuj ponownie.`
          : // fetch throws only on network failure (backend / proxy down)
            'Brak połączenia z serwerem.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return { kind, switchKind, input, setInput, submitting, error, mode, handleSubmit }
}
