import type { RaportDto } from './types'


const BASE = '/raports'

export class ApiError extends Error {
  readonly status: number
  // `detail` from a ProblemDetail (RFC 9457) error body, if the service sent one
  readonly detail?: string

  constructor(status: number, message: string, detail?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

// Reads `detail` from a ProblemDetail JSON body; any other body (HTML error page, empty) → undefined
async function readProblemDetail(response: Response): Promise<string | undefined> {
  if (!response.headers.get('Content-Type')?.includes('json')) return undefined
  try {
    const body: unknown = await response.json()
    if (typeof body === 'object' && body !== null && 'detail' in body && typeof body.detail === 'string') {
      return body.detail
    }
  } catch {
    // malformed JSON – fall back to the status code alone
  }
  return undefined
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)

  if (!response.ok) {
    throw new ApiError(response.status, `${init?.method ?? 'GET'} ${url} → ${response.status}`)
  }

  return response.json() as Promise<T>
}

// POST /raports/krs/{krs} → requestId (company: KRS, CRBR, FINANCE, then WL)
export function createKrsRaport(krs: string): Promise<string> {
  return request<string>(`${BASE}/krs/${encodeURIComponent(krs)}`, { method: 'POST' })
}

// POST /raports/nip/{nip} → requestId (sole proprietorship: CEIDG + WL)
export function createNipRaport(nip: string): Promise<string> {
  return request<string>(`${BASE}/nip/${encodeURIComponent(nip)}`, { method: 'POST' })
}

// POST /raports/{requestId}/sudop → requestId (public aid, on demand; uses the report's NIP).
// Re-sent by the backend only when there is no SUDOP row yet or it FAILED.
export function requestSudop(requestId: string): Promise<string> {
  return request<string>(`${BASE}/${encodeURIComponent(requestId)}/sudop`, { method: 'POST' })
}

// POST /raports/{requestId}/aisummary → requestId (AI description, on demand).
// The text arrives later as the "AI" source; re-sent only when there is no AI row yet or it FAILED.
export function requestAiSummary(requestId: string): Promise<string> {
  return request<string>(`${BASE}/${encodeURIComponent(requestId)}/aisummary`, { method: 'POST' })
}

// GET /raports/{requestId}
export function getRaport(requestId: string): Promise<RaportDto> {
  return request<RaportDto>(`${BASE}/${encodeURIComponent(requestId)}`)
}

// GET /raports/{requestId}/pdf → PDF generated on the fly (nothing is stored on the server).
// File name comes from Content-Disposition, with a fallback when the header is missing.
export async function downloadRaportPdf(requestId: string): Promise<{ blob: Blob; filename: string }> {
  const url = `${BASE}/${encodeURIComponent(requestId)}/pdf`
  const response = await fetch(url)

  if (!response.ok) {
    throw new ApiError(response.status, `GET ${url} → ${response.status}`)
  }

  const disposition = response.headers.get('Content-Disposition') ?? ''
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
  const filename = match ? decodeURIComponent(match[1]) : `raport-${requestId}.pdf`

  return { blob: await response.blob(), filename }
}

// POST /finance/upload (multipart, field "file") → plain-text confirmation from finance-service.
// Errors come back as ProblemDetail JSON – its `detail` is passed on in ApiError.
export async function uploadStatement(file: File): Promise<string> {
  const url = '/finance/upload'
  const body = new FormData()
  body.append('file', file)
  const response = await fetch(url, { method: 'POST', body })

  if (!response.ok) {
    throw new ApiError(response.status, `POST ${url} → ${response.status}`, await readProblemDetail(response))
  }
  return response.text()
}
