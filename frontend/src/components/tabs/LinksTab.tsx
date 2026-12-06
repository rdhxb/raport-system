import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { CrbrData, CzlonekOrganuData, KrsData, RaportDto, WspolnikData } from '../../types'
import { formatAmount, joinParts, plural } from '../../format'
import { ApiError } from '../../api'
import { groupBeneficiaries, payloadOf, relatedCompanies, type Beneficiary, type RelatedCompany } from '../../raport'
import { SourceGate } from '../SourceGate'
import { Card, Fields, Notice } from '../ui'
import { ZoomPan, type ZoomPanHandle } from '../ZoomPan'

// ===== Parties: people / entities tied to the examined company =====
// CRBR (beneficiaries) and KRS (board, shareholders) are merged by name, since KRS has no PESEL.

type Role = 'beneficiary' | 'board' | 'partner'

const ROLE_LABEL: Record<Role, string> = {
  beneficiary: 'Beneficjenci',
  board: 'Zarząd',
  partner: 'Wspólnicy',
}

type Party = {
  id: string // node id
  kind: 'person' | 'entity' // entity = shareholder that is a company
  name: string
  pesel: string | null
  krs: string | null
  nip: string | null
  beneficiary: Beneficiary | null
  board: CzlonekOrganuData[]
  partner: WspolnikData | null
}

function normalize(s: string): string {
  return s.toUpperCase().replace(/\s+/g, ' ').trim()
}

// "JAN MARIA" + "KOWALSKI-NOWAK" → "JAN KOWALSKI-NOWAK": first given name + surname,
// so a second name present in one register but not in the other still matches
function personKey(fullName: string): string {
  const tokens = normalize(fullName).split(' ')
  return tokens.length > 1 ? `${tokens[0]} ${tokens[tokens.length - 1]}` : tokens[0]
}

function roles(p: Party): Role[] {
  const r: Role[] = []
  if (p.beneficiary) r.push('beneficiary')
  if (p.board.length) r.push('board')
  if (p.partner) r.push('partner')
  return r
}

function buildParties(people: Beneficiary[], krs: KrsData | null): Party[] {
  const byKey = new Map<string, Party>()
  const get = (key: string, init: () => Party) => {
    let p = byKey.get(key)
    if (!p) {
      p = init()
      byKey.set(key, p)
    }
    return p
  }
  const newPerson = (key: string, name: string): Party => ({
    id: `p:${key}`,
    kind: 'person',
    name,
    pesel: null,
    krs: null,
    nip: null,
    beneficiary: null,
    board: [],
    partner: null,
  })

  for (const b of people) {
    const key = personKey(b.name)
    const p = get(key, () => newPerson(key, b.name))
    p.beneficiary = b
    p.pesel = b.pesel
  }

  for (const c of krs?.sklad ?? []) {
    const name = joinParts([c.imie, c.nazwisko], ' ')
    if (!name) continue
    const key = personKey(name)
    get(key, () => newPerson(key, name)).board.push(c)
  }

  for (const w of krs?.wspolnicy ?? []) {
    if (!w.nazwa) continue
    const key = personKey(w.nazwa)
    if (byKey.has(key) || (!w.krs && !w.nip)) {
      get(key, () => newPerson(key, w.nazwa as string)).partner = w
    } else {
      // A company as shareholder – its own node, can be checked like related companies
      const entityKey = `e:${w.krs ?? w.nip}`
      get(entityKey, () => ({
        ...newPerson(entityKey, w.nazwa as string),
        id: `p:${entityKey}`,
        kind: 'entity',
        krs: w.krs,
        nip: w.nip,
      })).partner = w
    }
  }

  return [...byKey.values()]
}

// ===== Display helpers =====

function capitalize(s: string): string {
  const lower = s.toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

function initials(name: string): string {
  const t = name.split(/\s+/).filter(Boolean)
  return ((t[0]?.[0] ?? '') + (t.length > 1 ? t[t.length - 1][0] : '')).toUpperCase()
}

type AmountRow = { ilosc: number | null; jednostkaMiary: string | null }

function amountLabel(rows: AmountRow[]): string | null {
  const r = rows.find((x) => x.ilosc != null)
  return r ? formatAmount(r.ilosc, r.jednostkaMiary) : null
}

// Share in percent, when CRBR expresses the right as a percentage
function percentOf(rows: AmountRow[]): number | null {
  const r = rows.find((x) => x.ilosc != null && /proc|%/i.test(x.jednostkaMiary ?? ''))
  return r?.ilosc ?? null
}

function roleTags(p: Party): { role: Role; text: string }[] {
  const tags: { role: Role; text: string }[] = []
  if (p.beneficiary) {
    tags.push({ role: 'beneficiary', text: joinParts(['Beneficjent', amountLabel(p.beneficiary.rights)], ' ') ?? 'Beneficjent' })
  }
  for (const c of p.board) tags.push({ role: 'board', text: c.funkcja ? capitalize(c.funkcja) : 'Członek organu' })
  if (p.partner) tags.push({ role: 'partner', text: p.partner.caloscUdzialow ? 'Jedyny wspólnik' : 'Wspólnik' })
  return tags
}

// ===== Explorable ego graph =====
// The centre is whatever we are looking at: the examined company, a person or a related company.
// Clicking a node moves it to the centre and lays out its own connections around it;
// nodes present in both views glide to their new place, so it is easy to follow.

const ROOT_R = 36
const PARTY_R = 24
const COMPANY_R = 18
const CENTER_SCALE = 1.25
const MIN_GAP = 120 // arc length between neighbours on a ring
const RING_GAP = 175 // inner ring → outer ring
const MARGIN = 110 // room for outer labels
const TWEEN_MS = 520

type NodeKind = 'root' | 'party' | 'company'

// key = entity: 'root' | party id ('p:…') | 'c:<company>'
type GNode = { key: string; kind: NodeKind; x: number; y: number; angle: number }

type EdgeStyle = Role | 'other'

type GEdge = { id: string; from: string; to: string; style: EdgeStyle; label: string | null; weight: number }

type Layout = { nodes: GNode[]; edges: GEdge[]; extent: number } // extent = half of the drawing size

function polar(r: number, angle: number) {
  return { x: r * Math.cos(angle), y: r * Math.sin(angle) }
}

function ownCompanies(p: Party, companyByKey: Map<string, RelatedCompany>): RelatedCompany[] {
  if (!p.beneficiary) return []
  return [...new Set(p.beneficiary.related.map((r) => r.krs ?? r.nazwa ?? ''))]
    .map((k) => companyByKey.get(k))
    .filter((c): c is RelatedCompany => !!c)
}

function shareWeight(pct: number | null): number {
  return pct != null ? 1.5 + (Math.min(100, pct) / 100) * 3.5 : 1.75
}

// Centre: examined company. Inner ring: parties, each owning a sector; outer ring: their companies.
function layoutRoot(parties: Party[], companies: RelatedCompany[], showCompanies: boolean): Layout {
  const companyByKey = new Map(companies.map((c) => [c.key, c]))
  const placed = new Set<string>()
  const own = parties.map((p) => {
    if (!showCompanies) return []
    const list = ownCompanies(p, companyByKey).filter((c) => !placed.has(c.key))
    list.forEach((c) => placed.add(c.key))
    return list
  })

  const slots = own.map((l) => Math.max(1, l.length))
  const total = slots.reduce((a, b) => a + b, 0)
  const ring1 = Math.max(160, (MIN_GAP * total) / (2 * Math.PI))
  const ring2 = ring1 + RING_GAP

  const nodes: GNode[] = [{ key: 'root', kind: 'root', x: 0, y: 0, angle: Math.PI / 2 }]
  const edges: GEdge[] = []

  let start = -Math.PI / 2 // first party at the top
  parties.forEach((p, i) => {
    const sector = (2 * Math.PI * slots[i]) / total
    const mid = parties.length === 1 ? -Math.PI / 2 : start + sector / 2
    nodes.push({ key: p.id, kind: 'party', ...polar(ring1, mid), angle: mid })
    edges.push({
      id: `root|${p.id}`,
      from: 'root',
      to: p.id,
      style: roles(p)[0] ?? 'other',
      label: p.beneficiary ? amountLabel(p.beneficiary.rights) : null,
      weight: shareWeight(p.beneficiary ? percentOf(p.beneficiary.rights) : null),
    })
    // Keep a party's companies close behind it (≤ 40° each), even when its sector is huge
    const spread = Math.min(sector, own[i].length * (Math.PI / 4.5))
    own[i].forEach((c, j) => {
      const a = mid - spread / 2 + ((j + 0.5) * spread) / own[i].length
      nodes.push({ key: `c:${c.key}`, kind: 'company', ...polar(ring2, a), angle: a })
    })
    start += sector
  })

  const shown = new Set(parties.map((p) => p.id))
  for (const c of companies) {
    if (!placed.has(c.key)) continue
    for (const link of c.links) {
      const from = `p:${personKey(link.person.name)}`
      if (shown.has(from)) {
        edges.push({ id: `${from}|c:${c.key}`, from, to: `c:${c.key}`, style: 'other', label: null, weight: 1.5 })
      }
    }
  }

  return { nodes, edges, extent: (placed.size ? ring2 : ring1) + MARGIN }
}

// Centre: a person. Examined company on the left, their other companies fanned out on the right.
function layoutParty(p: Party, companies: RelatedCompany[]): Layout {
  const companyByKey = new Map(companies.map((c) => [c.key, c]))
  const cs = ownCompanies(p, companyByKey)
  const n = cs.length
  const span = Math.min(2 * Math.PI - 1.4, Math.max(0.6, n * 0.55)) // leave room around the root
  const r = Math.max(220, (MIN_GAP * n) / span)

  const nodes: GNode[] = [
    { key: p.id, kind: 'party', x: 0, y: 0, angle: Math.PI / 2 },
    { key: 'root', kind: 'root', ...polar(r, Math.PI), angle: Math.PI },
  ]
  const edges: GEdge[] = [
    {
      id: `root|${p.id}`,
      from: p.id,
      to: 'root',
      style: roles(p)[0] ?? 'other',
      label: roleTags(p)
        .map((t) => t.text)
        .slice(0, 2)
        .join(' · '),
      weight: shareWeight(p.beneficiary ? percentOf(p.beneficiary.rights) : null),
    },
  ]
  cs.forEach((c, j) => {
    const a = n === 1 ? 0 : -span / 2 + ((j + 0.5) * span) / n
    nodes.push({ key: `c:${c.key}`, kind: 'company', ...polar(r, a), angle: a })
    const row = p.beneficiary?.related.find((x) => (x.krs ?? x.nazwa ?? '') === c.key)
    edges.push({
      id: `${p.id}|c:${c.key}`,
      from: p.id,
      to: `c:${c.key}`,
      style: 'other',
      label: row ? amountLabel([row]) : null,
      weight: shareWeight(row ? percentOf([row]) : null),
    })
  })
  return { nodes, edges, extent: r + MARGIN }
}

// Centre: a related company. Its people (that we know) around it, the examined company behind them.
function layoutCompany(c: RelatedCompany, partyById: Map<string, Party>): Layout {
  const owners = [...new Map(c.links.map((l) => [`p:${personKey(l.person.name)}`, l])).entries()].filter(([id]) =>
    partyById.has(id),
  )
  const m = owners.length
  const span = Math.min(1.7 * Math.PI, Math.max(0.5, m * 0.6))
  const r1 = Math.max(200, (MIN_GAP * m) / span)
  const r2 = r1 + RING_GAP

  const nodes: GNode[] = [
    { key: `c:${c.key}`, kind: 'company', x: 0, y: 0, angle: Math.PI / 2 },
    { key: 'root', kind: 'root', ...polar(r2, Math.PI), angle: Math.PI },
  ]
  const edges: GEdge[] = []
  owners.forEach(([id, link], j) => {
    const p = partyById.get(id) as Party
    const a = Math.PI + (m === 1 ? 0 : -span / 2 + ((j + 0.5) * span) / m)
    nodes.push({ key: id, kind: 'party', ...polar(r1, a), angle: a })
    edges.push({
      id: `${id}|c:${c.key}`,
      from: `c:${c.key}`,
      to: id,
      style: 'other',
      label: amountLabel([link.row]),
      weight: shareWeight(percentOf([link.row])),
    })
    edges.push({ id: `root|${id}`, from: id, to: 'root', style: roles(p)[0] ?? 'other', label: null, weight: 1.75 })
  })
  return { nodes, edges, extent: r2 + MARGIN }
}

type Point = { x: number; y: number }

// Animates node positions between layouts. New nodes grow out of the centre.
function useTween(target: Map<string, Point>, signature: string): Map<string, Point> {
  const [pos, setPos] = useState<Map<string, Point>>(() => new Map([...target.keys()].map((k) => [k, { x: 0, y: 0 }])))
  const shown = useRef(pos)

  useEffect(() => {
    const from = shown.current
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const duration = reduce ? 0 : TWEEN_MS
    const t0 = performance.now()
    let frame = 0
    function step(now: number) {
      const k = duration ? Math.min(1, (now - t0) / duration) : 1
      const e = 1 - Math.pow(1 - k, 3) // ease-out cubic
      const next = new Map<string, Point>()
      for (const [key, to] of target) {
        const f = from.get(key) ?? { x: 0, y: 0 }
        next.set(key, { x: f.x + (to.x - f.x) * e, y: f.y + (to.y - f.y) * e })
      }
      shown.current = next
      setPos(next)
      if (k < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
    // target changes identity every render – the signature says when the layout really changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  return pos
}

// SVG text does not wrap – greedy word wrap, last line gets an ellipsis
function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (next.length <= maxChars || !line) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  const kept = lines.slice(0, maxLines)
  return kept.map((l, i) =>
    l.length > maxChars || (i === kept.length - 1 && lines.length > maxLines) ? `${l.slice(0, maxChars - 1)}…` : l,
  )
}

// Arc of a ring around a node: role segments for people with several roles
function arcPath(r: number, from: number, to: number): string {
  const a = polar(r, from)
  const b = polar(r, to)
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${b.x} ${b.y}`
}

function RoleRing({ list, r }: { list: Role[]; r: number }) {
  if (list.length <= 1) return <circle r={r} className={`ring ring-${list[0] ?? 'other'}`} />
  const gap = 0.35
  const step = (2 * Math.PI) / list.length
  return (
    <>
      {list.map((role, i) => {
        const from = -Math.PI / 2 + i * step + gap / 2
        return <path key={role} d={arcPath(r, from, from + step - gap)} className={`ring ring-${role}`} />
      })}
    </>
  )
}

// Label with a halo in the card colour (readable over edges); relative to the node centre
function Label({ angle, r, lines, meta, center }: { angle: number; r: number; lines: string[]; meta?: string | null; center: boolean }) {
  // The centre and nodes at the top/bottom get a label below / above; sides get it outwards
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  let x = 0
  let y = r + 18
  let anchor: 'start' | 'middle' | 'end' = 'middle'
  if (!center) {
    if (cos > 0.35) {
      x = r + 10
      y = -4
      anchor = 'start'
    } else if (cos < -0.35) {
      x = -(r + 10)
      y = -4
      anchor = 'end'
    } else if (sin < 0) {
      y = -(r + 12) - (lines.length - 1) * 14 - (meta ? 15 : 0)
    }
  }
  return (
    <text x={x} y={y} textAnchor={anchor} className={`glabel${center ? ' glabel-center' : ''}`}>
      {lines.map((l, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : '1.2em'}>
          {l}
        </tspan>
      ))}
      {meta && (
        <tspan x={x} dy="1.3em" className="glabel-meta">
          {meta}
        </tspan>
      )}
    </text>
  )
}

// ===== Tab =====

type Props = {
  raport: RaportDto
  onCheckCompany: (krs: string) => Promise<void>
}

export function LinksTab({ raport, onCheckCompany }: Props) {
  const crbr = payloadOf(raport, 'CRBR')
  const krs = payloadOf(raport, 'KRS')
  // Without both registers there is nothing to draw – reuse the CRBR status notice
  if (!crbr && !krs) return <SourceGate raport={raport} source="CRBR">{() => null}</SourceGate>
  return <LinksView crbr={crbr} krs={krs} onCheckCompany={onCheckCompany} />
}

function LinksView({
  crbr,
  krs,
  onCheckCompany,
}: {
  crbr: CrbrData | null
  krs: KrsData | null
  onCheckCompany: (krs: string) => Promise<void>
}) {
  const people = crbr ? groupBeneficiaries(crbr) : []
  const companies = relatedCompanies(people)
  const allParties = buildParties(people, krs)
  const partyById = new Map(allParties.map((p) => [p.id, p]))
  const companyById = new Map(companies.map((c) => [`c:${c.key}`, c]))

  const [path, setPath] = useState<string[]>(['root']) // breadcrumb; last = centre
  const [hovered, setHovered] = useState<string | null>(null)
  // Start simple: the company and its beneficiaries; board / shareholders are one click away.
  // Without CRBR data there are no beneficiaries – then show everything KRS has.
  const [hiddenRoles, setHiddenRoles] = useState<Set<Role>>(
    () => new Set(allParties.some((p) => p.beneficiary) ? (['board', 'partner'] as Role[]) : []),
  )
  const zoomRef = useRef<ZoomPanHandle>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)

  // Entities can vanish (new data, filters) – keep only the valid part of the path
  const validPath = path.filter((k) => k === 'root' || partyById.has(k) || companyById.has(k))
  const focusKey = validPath[validPath.length - 1] ?? 'root'

  const presentRoles = (['beneficiary', 'board', 'partner'] as Role[]).filter((r) =>
    allParties.some((p) => roles(p).includes(r)),
  )
  const parties = allParties.filter((p) => roles(p).some((r) => !hiddenRoles.has(r)))

  // Overview has no outer ring – a person's companies open when they move to the centre
  const rootLayout = layoutRoot(parties, companies, false)
  const focusParty = partyById.get(focusKey)
  const focusCompany = companyById.get(focusKey)
  const layout = focusParty
    ? layoutParty(focusParty, companies)
    : focusCompany
      ? layoutCompany(focusCompany, partyById)
      : rootLayout

  const target = new Map(layout.nodes.map((n) => [n.key, { x: n.x, y: n.y }]))
  const signature = `${focusKey}|${layout.nodes.map((n) => n.key).join(',')}`
  const pos = useTween(target, signature)

  if (allParties.length === 0) {
    return <Notice level="warn">Rejestry nie zwróciły osób powiązanych ze spółką – brak powiązań do pokazania.</Notice>
  }

  // Fixed drawing size (the larger of the overview and the current view), so zoom does not jump
  const extent = Math.max(rootLayout.extent, layout.extent)

  // Focus + context: hovering a node dims everything not connected to it
  const lit = new Set<string>()
  if (hovered && hovered !== focusKey) {
    lit.add(hovered)
    for (const e of layout.edges) {
      if (e.from === hovered) lit.add(e.to)
      if (e.to === hovered) lit.add(e.from)
    }
  }
  const dim = lit.size > 0
  const edgeLit = (e: GEdge) => dim && lit.has(e.from) && lit.has(e.to)

  function navigate(key: string) {
    setHovered(null)
    setPath((prev) => {
      const at = prev.indexOf(key)
      return at >= 0 ? prev.slice(0, at + 1) : [...prev, key]
    })
    zoomRef.current?.reset()
  }

  function toggleRole(r: Role) {
    setHiddenRoles((prev) => {
      const next = new Set(prev)
      if (next.has(r)) next.delete(r)
      else next.add(r)
      return next
    })
  }

  // Tooltip follows the pointer without re-rendering the graph
  function moveTooltip(e: PointerEvent<HTMLDivElement>) {
    const tip = tooltipRef.current
    if (!tip) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    const flip = x > box.width - 280
    tip.style.transform = `translate(${flip ? x - 16 : x + 16}px, ${y + 16}px) translateX(${flip ? '-100%' : '0'})`
  }

  const rootName = krs?.nazwa ?? people[0]?.rights[0]?.nazwa ?? crbr?.krsNumber ?? 'Badana spółka'
  const rootKrs = krs?.krsNumber ?? crbr?.krsNumber ?? null
  const nameOf = (key: string) =>
    key === 'root' ? rootName : (partyById.get(key)?.name ?? companyById.get(key)?.name ?? key)
  const presentEdgeStyles = new Set(layout.edges.map((e) => e.style))

  return (
    <div className="layout-aside">
      <Card
        title="Mapa powiązań"
        subtitle="Na start spółka i jej beneficjenci. Kliknij osobę, żeby przenieść ją na środek i rozwinąć jej inne spółki; ścieżka nad grafem prowadzi z powrotem."
      >
        <nav className="graph-crumbs" aria-label="Ścieżka w grafie">
          {validPath.length > 1 && (
            <button type="button" className="crumb-back" onClick={() => navigate(validPath[validPath.length - 2])}>
              ← Wróć
            </button>
          )}
          <ol>
            {validPath.map((key, i) => (
              <li key={key}>
                {i === validPath.length - 1 ? (
                  <span aria-current="location">{nameOf(key)}</span>
                ) : (
                  <button type="button" className="link" onClick={() => navigate(key)}>
                    {nameOf(key)}
                  </button>
                )}
              </li>
            ))}
          </ol>
        </nav>

        {focusKey === 'root' && (
          <div className="graph-toolbar" role="group" aria-label="Filtry grafu">
            {presentRoles.map((r) => (
              <button
                key={r}
                type="button"
                className={`chip chip-${r}`}
                aria-pressed={!hiddenRoles.has(r)}
                onClick={() => toggleRole(r)}
              >
                <span className="chip-dot" />
                {ROLE_LABEL[r]}
                <span className="chip-count">{allParties.filter((p) => roles(p).includes(r)).length}</span>
              </button>
            ))}
          </div>
        )}

        {focusKey === 'root' && parties.length === 0 ? (
          <p className="muted">Wszystkie grupy są ukryte – włącz któryś filtr powyżej.</p>
        ) : (
          <div className="graph-stage" onPointerMove={moveTooltip} onPointerLeave={() => setHovered(null)}>
            <ZoomPan
              ref={zoomRef}
              viewBox={{ minX: -extent, minY: -extent, width: extent * 2, height: extent * 2 }}
              label="Mapa powiązań"
              overlay={
                <div ref={tooltipRef} className={`graph-tip${hovered ? ' is-visible' : ''}`} aria-hidden="true">
                  {hovered && (
                    <Tooltip
                      id={hovered}
                      isCenter={hovered === focusKey}
                      rootName={rootName}
                      rootKrs={rootKrs}
                      parties={partyById}
                      companies={companyById}
                    />
                  )}
                </div>
              }
            >
              {/* Edges */}
              {layout.edges.map((e) => {
                const a = pos.get(e.from)
                const b = pos.get(e.to)
                if (!a || !b) return null
                const isLit = edgeLit(e)
                return (
                  <line
                    key={e.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    strokeWidth={isLit ? e.weight + 1 : e.weight}
                    className={`gedge edge-${e.style}${isLit ? ' is-lit' : ''}${dim && !isLit ? ' is-dimmed' : ''}`}
                  />
                )
              })}

              {/* Labels on edges leaving the centre */}
              {layout.edges.map((e) => {
                if (!e.label) return null
                const a = pos.get(e.from)
                const b = pos.get(e.to)
                if (!a || !b) return null
                const x = a.x + (b.x - a.x) * 0.52
                const y = a.y + (b.y - a.y) * 0.52
                const w = e.label.length * 6.2 + 16
                return (
                  <g key={`l:${e.id}`} className={`gpill edge-label-${e.style}${dim && !edgeLit(e) ? ' is-dimmed' : ''}`}>
                    <rect x={x - w / 2} y={y - 10} width={w} height={20} rx={10} />
                    <text x={x} y={y} dy="0.35em" textAnchor="middle">
                      {e.label}
                    </text>
                  </g>
                )
              })}

              {/* Nodes */}
              {layout.nodes.map((n) => {
                const at = pos.get(n.key)
                if (!at) return null
                const isCenter = n.key === focusKey
                const cls = `gnode gnode-${n.kind}${isCenter ? ' is-center' : ''}${dim && !lit.has(n.key) ? ' is-dimmed' : ''}`
                const activate = () => (isCenter ? undefined : navigate(n.key))
                const common = {
                  role: 'button',
                  tabIndex: 0,
                  onClick: activate,
                  onKeyDown: (e: KeyboardEvent) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      activate()
                    }
                  },
                  onMouseEnter: () => setHovered(n.key),
                  onMouseLeave: () => setHovered(null),
                  onFocus: () => setHovered(n.key),
                  onBlur: () => setHovered(null),
                  transform: `translate(${at.x} ${at.y})`,
                }
                const scale = isCenter ? CENTER_SCALE : 1

                if (n.kind === 'root') {
                  return (
                    <g key={n.key} {...common} aria-label={`Badana spółka: ${rootName}`} className={cls}>
                      <g className="gscale" style={{ transform: `scale(${scale})` }}>
                        <circle r={ROOT_R + 12} className="root-halo" />
                        <circle r={ROOT_R} className="gshape" />
                        <g transform="translate(-13 -13) scale(1.625)" className="gicon">
                          <BuildingPath />
                        </g>
                      </g>
                      <Label
                        angle={n.angle}
                        r={ROOT_R * scale}
                        center={isCenter}
                        lines={wrap(rootName, 24, 2)}
                        meta={rootKrs && `KRS ${rootKrs}`}
                      />
                    </g>
                  )
                }

                if (n.kind === 'company') {
                  const c = companyById.get(n.key)
                  if (!c) return null
                  const owners = new Set(c.links.map((l) => l.person.key)).size
                  return (
                    <g key={n.key} {...common} aria-label={`Spółka: ${c.name}`} className={cls}>
                      <g className="gscale" style={{ transform: `scale(${scale})` }}>
                        <rect x={-COMPANY_R - 6} y={-COMPANY_R - 6} width={(COMPANY_R + 6) * 2} height={(COMPANY_R + 6) * 2} rx={12} className="sel-ring" />
                        <rect x={-COMPANY_R} y={-COMPANY_R} width={COMPANY_R * 2} height={COMPANY_R * 2} rx={8} className="gshape" />
                        <g transform="translate(-9 -9) scale(1.125)" className="gicon">
                          <BuildingPath />
                        </g>
                        {owners > 1 && !isCenter && (
                          <g className="gbadge">
                            <circle cx={COMPANY_R} cy={-COMPANY_R} r={9} />
                            <text x={COMPANY_R} y={-COMPANY_R} dy="0.35em" textAnchor="middle">
                              {owners}
                            </text>
                          </g>
                        )}
                      </g>
                      <Label
                        angle={n.angle}
                        r={COMPANY_R * scale}
                        center={isCenter}
                        lines={wrap(c.name, isCenter ? 26 : 20, 2)}
                        meta={c.krs && `KRS ${c.krs}`}
                      />
                    </g>
                  )
                }

                const p = partyById.get(n.key)
                if (!p) return null
                const list = roles(p)
                const count = p.beneficiary ? ownCompanies(p, new Map(companies.map((c) => [c.key, c]))).length : 0
                return (
                  <g key={n.key} {...common} aria-label={p.name} className={cls}>
                    <g className="gscale" style={{ transform: `scale(${scale})` }}>
                      <circle r={PARTY_R + 9} className="sel-ring" />
                      <circle r={PARTY_R} className={`gshape avatar-${list[0] ?? 'other'}`} />
                      <RoleRing list={list} r={PARTY_R + 4} />
                      {p.kind === 'entity' ? (
                        <g transform="translate(-10 -10) scale(1.25)" className={`gicon avatar-${list[0] ?? 'other'}`}>
                          <BuildingPath />
                        </g>
                      ) : (
                        <text dy="0.36em" textAnchor="middle" className={`ginitials avatar-${list[0] ?? 'other'}`}>
                          {initials(p.name)}
                        </text>
                      )}
                      {/* How many more companies open up when this person moves to the centre */}
                      {count > 0 && !isCenter && (
                        <g className="gbadge gbadge-more">
                          <circle cx={PARTY_R - 2} cy={-PARTY_R + 2} r={10} />
                          <text x={PARTY_R - 2} y={-PARTY_R + 2} dy="0.35em" textAnchor="middle">
                            +{count}
                          </text>
                        </g>
                      )}
                    </g>
                    <Label
                      angle={n.angle}
                      r={(PARTY_R + 4) * scale}
                      center={isCenter}
                      lines={wrap(p.name, 18, 2)}
                      meta={roleTags(p)[0]?.text}
                    />
                  </g>
                )
              })}
            </ZoomPan>
          </div>
        )}

        <ul className="graph-legend">
          {(['beneficiary', 'board', 'partner', 'other'] as EdgeStyle[])
            .filter((s) => presentEdgeStyles.has(s))
            .map((s) => (
              <li key={s}>
                <span className={`legend-line legend-${s}`} />
                {s === 'beneficiary' && 'Beneficjent (CRBR) – grubość = udział'}
                {s === 'board' && 'Członek organu (KRS)'}
                {s === 'partner' && 'Wspólnik (KRS)'}
                {s === 'other' && 'Udział w innej spółce'}
              </li>
            ))}
          {focusKey === 'root' && companies.length > 0 && (
            <li>
              <span className="legend-badge">+2</span> Beneficjent ma inne spółki – kliknij go, żeby je rozwinąć
            </li>
          )}
        </ul>
      </Card>

      <DetailsPanel
        selected={focusKey}
        rootName={rootName}
        rootKrs={rootKrs}
        krs={krs}
        crbr={crbr}
        parties={allParties}
        companies={companies}
        onSelect={navigate}
        onCheckCompany={onCheckCompany}
      />
    </div>
  )
}

// Hover card: who/what the node is, at a glance
function Tooltip({
  id,
  isCenter,
  rootName,
  rootKrs,
  parties,
  companies,
}: {
  id: string
  isCenter: boolean
  rootName: string
  rootKrs: string | null
  parties: Map<string, Party>
  companies: Map<string, RelatedCompany>
}) {
  const hint = isCenter ? null : <span className="tip-hint">Kliknij, żeby przenieść na środek</span>
  if (id === 'root') {
    return (
      <>
        <span className="tip-kind">Badana spółka</span>
        <strong>{rootName}</strong>
        {rootKrs && <span className="tip-meta mono">KRS {rootKrs}</span>}
        {hint}
      </>
    )
  }
  const p = parties.get(id)
  if (p) {
    const others = p.beneficiary?.related.length ?? 0
    return (
      <>
        <span className="tip-kind">{p.kind === 'entity' ? 'Podmiot – wspólnik' : 'Osoba'}</span>
        <strong>{p.name}</strong>
        <span className="node-tags tip-tags">
          {roleTags(p).map((t, i) => (
            <span key={i} className={`tag tag-${t.role}`}>
              {t.text}
            </span>
          ))}
        </span>
        {others > 0 && (
          <span className="tip-meta">
            {others} {plural(others, 'inna spółka', 'inne spółki', 'innych spółek')} w CRBR
          </span>
        )}
        {hint}
      </>
    )
  }
  const c = companies.get(id)
  if (c) {
    const people = new Set(c.links.map((l) => l.person.key)).size
    return (
      <>
        <span className="tip-kind">Spółka powiązana</span>
        <strong>{c.name}</strong>
        {c.krs && <span className="tip-meta mono">KRS {c.krs}</span>}
        <span className="tip-meta">
          przez {people} {plural(people, 'osobę', 'osoby', 'osób')}: {c.links.map((l) => l.person.name).join(', ')}
        </span>
        {hint}
      </>
    )
  }
  return null
}

// ===== Side panel for the selected node =====

function DetailsPanel({
  selected,
  rootName,
  rootKrs,
  krs,
  crbr,
  parties,
  companies,
  onSelect,
  onCheckCompany,
}: {
  selected: string
  rootName: string
  rootKrs: string | null
  krs: KrsData | null
  crbr: CrbrData | null
  parties: Party[]
  companies: RelatedCompany[]
  onSelect: (id: string) => void
  onCheckCompany: (krs: string) => Promise<void>
}) {
  const party = parties.find((p) => p.id === selected)
  if (party) return <PartyPanel party={party} onSelect={onSelect} onCheckCompany={onCheckCompany} />

  const company = companies.find((c) => `c:${c.key}` === selected)
  if (company) return <CompanyPanel company={company} onSelect={onSelect} onCheckCompany={onCheckCompany} />

  const count = (r: Role) => parties.filter((p) => roles(p).includes(r)).length
  return (
    <Card>
      <p className="field-label">Badana spółka</p>
      <h2 className="panel-name">{rootName}</h2>
      <Fields
        columns={1}
        items={[
          { label: 'KRS', value: rootKrs, mono: true },
          { label: 'NIP', value: krs?.nip, mono: true, optional: true },
          { label: 'Beneficjenci (CRBR)', value: crbr ? count('beneficiary') : 'Brak danych z CRBR' },
          { label: 'Członkowie organu (KRS)', value: krs ? count('board') : 'Brak danych z KRS' },
          { label: 'Wspólnicy (KRS)', value: krs ? count('partner') : 'Brak danych z KRS' },
          { label: 'Inne spółki beneficjentów', value: companies.length },
        ]}
      />
      <p className="card-foot">Kliknij osobę albo spółkę na grafie, żeby zobaczyć jej szczegóły.</p>
    </Card>
  )
}

function PartyPanel({
  party,
  onSelect,
  onCheckCompany,
}: {
  party: Party
  onSelect: (id: string) => void
  onCheckCompany: (krs: string) => Promise<void>
}) {
  const b = party.beneficiary
  const rights = b
    ? joinParts(
        b.rights.map((r) => joinParts([r.rodzajUprawnien, formatAmount(r.ilosc, r.jednostkaMiary)], ' – ')),
        '; ',
      )
    : null

  return (
    <Card>
      <p className="field-label">{party.kind === 'entity' ? 'Podmiot – wspólnik' : 'Osoba powiązana'}</p>
      <h2 className="panel-name">{party.name}</h2>
      <div className="node-tags panel-tags">
        {roleTags(party).map((t, i) => (
          <span key={i} className={`tag tag-${t.role}`}>
            {t.text}
          </span>
        ))}
      </div>
      <Fields
        columns={1}
        items={[
          { label: 'PESEL', value: party.pesel, mono: true, optional: true },
          { label: 'KRS', value: party.krs, mono: true, optional: true },
          { label: 'NIP', value: party.nip, mono: true, optional: true },
          { label: 'Uprawnienia w badanej spółce (CRBR)', value: b ? (rights ?? 'Bez szczegółów') : null, optional: true },
          {
            label: 'Funkcja w organie (KRS)',
            value: party.board.length
              ? party.board.map((c) => joinParts([c.funkcja && capitalize(c.funkcja), c.zawieszony ? 'zawieszony' : null], ', ')).join('; ')
              : null,
            optional: true,
          },
          { label: 'Udziały (KRS)', value: party.partner?.udzialy, optional: true },
          {
            label: 'Inne spółki',
            value:
              b && b.related.length > 0 ? (
                <ul className="plain-list">
                  {b.related.map((r, i) => (
                    <li key={i}>
                      <button type="button" className="link" onClick={() => onSelect(`c:${r.krs ?? r.nazwa ?? ''}`)}>
                        {r.nazwa ?? r.krs}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null,
            optional: true,
          },
        ]}
      />
      {party.kind === 'entity' && party.krs && <CheckCompanyButton krs={party.krs} onCheckCompany={onCheckCompany} />}
    </Card>
  )
}

function CompanyPanel({
  company,
  onSelect,
  onCheckCompany,
}: {
  company: RelatedCompany
  onSelect: (id: string) => void
  onCheckCompany: (krs: string) => Promise<void>
}) {
  const people = new Set(company.links.map((l) => l.person.key)).size
  return (
    <Card>
      <p className="field-label">Spółka powiązana</p>
      <h2 className="panel-name">{company.name}</h2>
      <Fields
        columns={1}
        items={[
          { label: 'KRS', value: company.krs, mono: true },
          { label: 'NIP', value: company.nip, mono: true },
          {
            label: `Powiązana przez ${people} ${plural(people, 'osobę', 'osoby', 'osób')}`,
            value: (
              <ul className="plain-list">
                {company.links.map((l, i) => (
                  <li key={i}>
                    <button type="button" className="link" onClick={() => onSelect(`p:${personKey(l.person.name)}`)}>
                      {l.person.name}
                    </button>
                    {l.row.rodzajUprawnien && <span className="muted"> – {l.row.rodzajUprawnien}</span>}
                  </li>
                ))}
              </ul>
            ),
          },
        ]}
      />
      {company.krs && <CheckCompanyButton krs={company.krs} onCheckCompany={onCheckCompany} />}
    </Card>
  )
}

// Starts a new KRS report; also used by the CEIDG tab when the NIP belongs to a company
export function CheckCompanyButton({
  krs,
  onCheckCompany,
  label = 'Sprawdź tę spółkę',
}: {
  krs: string
  onCheckCompany: (krs: string) => Promise<void>
  label?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function check() {
    setBusy(true)
    setError(null)
    try {
      await onCheckCompany(krs)
    } catch (err) {
      setError(err instanceof ApiError ? `Serwer odrzucił zapytanie (${err.status}).` : 'Brak połączenia z serwerem.')
      setBusy(false)
    }
  }

  return (
    <div className="panel-actions">
      <button type="button" className="btn btn-secondary" onClick={check} disabled={busy}>
        {busy ? 'Tworzenie raportu…' : label}
      </button>
      {error && <p className="help help-error">{error}</p>}
    </div>
  )
}

// 16×16 building glyph, drawn inside the graph's SVG
function BuildingPath() {
  return (
    <path
      d="M2.5 14.5h11M3.5 14.5V3a1 1 0 011-1h5a1 1 0 011 1v11.5M10.5 6.5h1.5a1 1 0 011 1v7M6 5h2M6 8h2M6 11h2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  )
}
