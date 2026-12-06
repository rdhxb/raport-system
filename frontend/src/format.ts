// Display helpers. Most return null for empty input, so callers can show a placeholder.

const dateFmt = new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('pl-PL', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const numberFmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 })

// "2016-09-14" → "14.09.2016"
export function formatDate(iso: string | null): string | null {
  return iso ? dateFmt.format(new Date(iso)) : null
}

// Instant / LocalDateTime → "02.11.2026, 15:27"
export function formatDateTime(iso: string | null): string | null {
  return iso ? dateTimeFmt.format(new Date(iso)) : null
}

// 500000 + "PLN" → "500 000,00 PLN"; unknown currency code falls back to number + code
export function formatMoney(amount: number | null, currency: string | null): string | null {
  if (amount == null) return null
  try {
    return new Intl.NumberFormat('pl-PL', {
      style: 'currency',
      currency: currency ?? 'PLN',
      currencyDisplay: 'code',
    }).format(amount)
  } catch {
    return formatAmount(amount, currency)
  }
}

// 5000 + "PLN" → "5 000 PLN", 60 + "procent" → "60 procent"
export function formatAmount(amount: number | null, unit: string | null): string | null {
  if (amount == null) return null
  return `${numberFmt.format(amount)} ${unit ?? ''}`.trim()
}

export function formatBool(value: boolean | null): string | null {
  return value == null ? null : value ? 'Tak' : 'Nie'
}

// Polish NRB (26 digits) → "83 1160 2202 0000 0005 7285 1046"
export function formatAccount(nrb: string): string {
  if (!/^\d{26}$/.test(nrb)) return nrb
  return `${nrb.slice(0, 2)} ${nrb.slice(2).replace(/(\d{4})(?=\d)/g, '$1 ')}`
}

// Joins non-empty parts, e.g. address pieces
export function joinParts(parts: (string | null | undefined)[], separator = ', '): string | null {
  const filled = parts.filter((p): p is string => !!p && p.trim() !== '')
  return filled.length ? filled.join(separator) : null
}

// KRS API masks personal data: "E**** L*******" → "E.L.", "A**** K****-N*****" → "A.K.-N.".
// Words without "*" are kept as they are, so an unmasked name is shown in full.
export function maskedName(name: string | null | undefined): string | null {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? []
  if (words.length === 0) return null

  const isMasked = (word: string) => word.includes('*')
  const shortened = words.map((word) =>
    isMasked(word)
      ? word
          .split('-')
          .map((part) => (part.includes('*') ? `${part.replace(/\*+/g, '')}.` : part))
          .join('-')
      : word,
  )
  // initials only → glue them together (E.L.); mixed → keep spaces between words
  return shortened.join(words.every(isMasked) ? '' : ' ')
}

// Polish plural: 1 rachunek, 2 rachunki, 5 rachunków
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one
  const d = n % 10
  const h = n % 100
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many
}
