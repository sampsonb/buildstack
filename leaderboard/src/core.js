// Pure leaderboard logic: name normalization, percentile ranks, heatmap, release flags.
// No I/O here so it can be unit tested in node and bundled into the Worker.

export const AREAS = ['coding', 'writing', 'images', 'agents', 'value']
export const QUALITY_AREAS = ['coding', 'writing', 'images', 'agents']
export const AREA_LABELS = { coding: 'Coding', writing: 'Writing and chat', images: 'Images and vision', agents: 'Agents', value: 'Value' }

const TAG_WORDS = new Set(['preview', 'latest', 'exp', 'experimental', 'thinking', 'instruct', 'beta'])

// Lowercase word tokens. Dots survive only between digits, letters and digits are split
// ("qwen4" -> "qwen 4", "v4.1" -> "4.1"), so "Qwen4-Max", "qwen4 max" and "Qwen 4 Max" agree.
export function tokenize(text) {
  let s = String(text || '').toLowerCase()
  s = s.replace(/[^a-z0-9.]+/g, ' ')
  s = s.replace(/(^|[^0-9])\.|\.(?![0-9])/g, '$1 ')
  s = s.replace(/([a-z])([0-9])/g, '$1 $2').replace(/([0-9])([a-z])/g, '$1 $2')
  s = s.replace(/(^| )v (?=[0-9])/g, '$1')
  return s.split(' ').filter(Boolean)
}

export function normalizeText(text) {
  return tokenize(text).join(' ')
}

function isMonthDay(d) {
  const m = Number(d.slice(0, 2))
  const day = Number(d.slice(2, 4))
  return m >= 1 && m <= 12 && day >= 1 && day <= 31
}

// Model name -> cross-board key. Drops the maker prefix ("DeepSeek: ", "anthropic/"),
// effort or mode tags in brackets ("(High)", "(Max)"), date stamps, and words like "preview".
export function normalizeModelName(raw) {
  let s = String(raw || '').trim()
  s = s.replace(/:(free|beta|extended|thinking|nitro|floor|online)$/i, '')
  s = s.replace(/^[^:/]{1,40}:\s+/, '')
  s = s.replace(/^[a-z0-9._-]+\//i, '')
  s = s.replace(/\s*\([^)]*\)/g, ' ').replace(/\s*\[[^\]]*\]/g, ' ')
  s = s.trim()
  s = s.replace(/[-_ ]?20[0-9]{2}[-_]?[01][0-9][-_]?[0-3][0-9]$/, '')
  const md = s.match(/[-_ ]([0-9]{4})$/)
  if (md && isMonthDay(md[1]) && /[a-z]/i.test(s.slice(0, md.index))) s = s.slice(0, md.index)
  const toks = tokenize(s).filter((t) => !TAG_WORDS.has(t))
  return toks.join(' ')
}

export function variantOf(raw) {
  const m = String(raw || '').match(/\(([^)]*)\)/)
  return m ? m[1].trim() : ''
}

// "gpt 6.3 astra" -> { family: "gpt # astra", version: [6, 3] }. No numeric token -> version null.
export function parseVersion(key) {
  const toks = String(key || '').split(' ').filter(Boolean)
  const i = toks.findIndex((t) => /^[0-9]+(\.[0-9]+)*$/.test(t))
  if (i < 0) return { family: toks.join(' '), version: null, index: -1 }
  const version = toks[i].split('.').map(Number)
  const fam = toks.slice()
  fam[i] = '#'
  return { family: fam.join(' '), version, index: i }
}

export function compareVersions(a, b) {
  const n = Math.max(a.length, b.length)
  for (let i = 0; i < n; i++) {
    const x = a[i] || 0
    const y = b[i] || 0
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

// Percentile rank on one board. Best = 100, worst = 0, ties share their average position.
// items: [{ key, score }]; higherIsBetter false for prices. Returns Map key -> { pct, pos, n }.
export function percentileRanks(items, higherIsBetter = true) {
  const list = items.filter((it) => Number.isFinite(it.score))
  const sorted = list.slice().sort((a, b) => (higherIsBetter ? b.score - a.score : a.score - b.score))
  const n = sorted.length
  const out = new Map()
  let i = 0
  while (i < n) {
    let j = i
    while (j + 1 < n && sorted[j + 1].score === sorted[i].score) j++
    const pos = (i + 1 + (j + 1)) / 2
    const pct = n === 1 ? 100 : Math.round((1000 * (n - pos)) / (n - 1)) / 10
    for (let k = i; k <= j; k++) out.set(sorted[k].key, { pct, pos, n })
    i = j + 1
  }
  return out
}

// One board's rows -> best variant per normalized key, ordered best first, with places 1..n.
export function collapseBoard(rows, higherIsBetter = true) {
  const best = new Map()
  for (const r of rows) {
    const key = normalizeModelName(r.name)
    if (!key || !Number.isFinite(r.score)) continue
    const cur = best.get(key)
    if (!cur || (higherIsBetter ? r.score > cur.score : r.score < cur.score)) best.set(key, { ...r, key })
  }
  const list = [...best.values()].sort((a, b) => (higherIsBetter ? b.score - a.score : a.score - b.score))
  list.forEach((r, i) => { r.place = i + 1 })
  return list
}

// Compare a board's new snapshot with its previous one: models new to the board, and
// models that moved up by at least minJump places.
export function diffBoards(prevRows, curRows, higherIsBetter = true, minJump = 10) {
  if (!prevRows || !prevRows.length) return { baseline: true, newKeys: [], jumps: [] }
  const prev = new Map(collapseBoard(prevRows, higherIsBetter).map((r) => [r.key, r]))
  const cur = collapseBoard(curRows, higherIsBetter)
  const newKeys = []
  const jumps = []
  for (const r of cur) {
    const p = prev.get(r.key)
    if (!p) newKeys.push({ key: r.key, name: r.name, place: r.place })
    else if (p.place - r.place >= minJump) jumps.push({ key: r.key, name: r.name, from: p.place, to: r.place })
  }
  return { baseline: false, newKeys, jumps }
}

// tools.json -> one searchable string. Each tool's text is padded with spaces so
// " key " matches only whole words, and offsets map a hit back to its tool slug.
export function buildToolsIndex(tools) {
  let corpus = ' '
  const spans = []
  for (const t of tools || []) {
    const text = normalizeText([t.name, t.slug && t.slug.replace(/-/g, ' '), t.tagline, t.description, (t.keywords || []).join(' ')].filter(Boolean).join(' '))
    const start = corpus.length
    corpus += text + ' | '
    spans.push({ slug: t.slug, start, end: corpus.length })
  }
  return { corpus, spans }
}

function slugAt(index, pos) {
  let lo = 0
  let hi = index.spans.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const s = index.spans[mid]
    if (pos < s.start) hi = mid - 1
    else if (pos >= s.end) lo = mid + 1
    else return s.slug
  }
  return null
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Board names that differ from how we list the same model. Rewritten before matching, so a newer
// version still shows up as newer ("gemini nano banana 4" becomes "nano banana 4").
const KEY_REWRITES = [
  [/^gemini nano banana\b/, 'nano banana'],
  [/^gemini 3\.1 flash image$/, 'nano banana 2']
]

// Model families we cover under one product listing without naming each version. A model in the
// family at or below max counts as listed (older than what the listing leads with); anything above
// max still raises a flag.
const FAMILY_ALIASES = [
  { family: 'claude sonnet #', slug: 'claude', max: [5, 5] },
  { family: 'muse spark #', slug: 'meta-ai', max: [1, 3] },
  { family: 'gemini # pro', slug: 'gemini', max: [3, 9] },
  { family: 'gemini # flash', slug: 'gemini', max: [3, 9] },
  { family: 'gemini # flash lite', slug: 'gemini', max: [3, 9] }
]

function rewriteKey(key) {
  let k = String(key || '')
  for (const [re, to] of KEY_REWRITES) k = k.replace(re, to)
  return k
}

// Is this model key listed? Returns { status: 'listed' | 'listed-older' | 'newer' | 'unlisted', slug, listedVersion }.
export function matchTool(index, rawKey) {
  const key = rewriteKey(rawKey)
  if (!key) return { status: 'unlisted' }
  const hit = index.corpus.indexOf(' ' + key + ' ')
  if (hit >= 0) return { status: 'listed', slug: slugAt(index, hit + 1) }
  const { family, version } = parseVersion(key)
  const alias = version && FAMILY_ALIASES.find((a) => a.family === family && compareVersions(version, a.max) <= 0 && index.spans.some((s) => s.slug === a.slug))
  if (alias) return { status: 'listed-older', slug: alias.slug }
  if (!version) return { status: 'unlisted' }
  const parts = family.split(' ').map((t) => (t === '#' ? '([0-9]+(?:\\.[0-9]+)*)' : escapeRe(t)))
  const re = new RegExp(' ' + parts.join(' ') + ' ', 'g')
  let best = null
  let m
  while ((m = re.exec(index.corpus))) {
    const v = m[1].split('.').map(Number)
    if (!best || compareVersions(v, best.v) > 0) best = { v, pos: m.index + 1 }
    re.lastIndex = m.index + 1
  }
  if (!best) return { status: 'unlisted' }
  if (compareVersions(version, best.v) > 0) return { status: 'newer', slug: slugAt(index, best.pos), listedVersion: best.v.join('.') }
  return { status: 'listed-older', slug: slugAt(index, best.pos), listedVersion: best.v.join('.') }
}

function mean(xs) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null
}
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10)

// boards: [{ id, label, area, major, higherIsBetter, snapshot: { id, fetched_at, published_date, source_url }, rows: [{ name, org, score }] }]
// Returns heatmap data where every cell names its board, snapshot id, fetch time and publish date.
export function buildHeatmap(boards, { minBoardsForTop = 3, computedAt = new Date().toISOString() } = {}) {
  const models = new Map()
  const boardMeta = []
  for (const b of boards) {
    const hib = b.higherIsBetter !== false
    const list = collapseBoard(b.rows || [], hib)
    if (!list.length) continue
    const pr = percentileRanks(list, hib)
    boardMeta.push({ id: b.id, label: b.label, area: b.area, major: !!b.major, n: list.length, snapshot_id: b.snapshot.id, fetched_at: b.snapshot.fetched_at, published_date: b.snapshot.published_date || null, source_url: b.snapshot.source_url })
    for (const r of list) {
      const p = pr.get(r.key)
      let m = models.get(r.key)
      if (!m) {
        m = { key: r.key, name: null, org: r.org || null, cells: [], nameFromValue: false }
        models.set(r.key, m)
      }
      if (!m.name || (b.area !== 'value' && m.nameFromValue)) {
        m.name = String(r.name).replace(/^[^:/]{1,40}:\s+/, '').replace(/\s*\([^)]*\)/g, '').trim()
        m.nameFromValue = b.area === 'value'
      }
      if (!m.org && r.org) m.org = r.org
      m.cells.push({ board: b.id, area: b.area, pct: p.pct, place: r.place, n: p.n, score: r.score, variant: variantOf(r.name) || null, snapshot_id: b.snapshot.id, fetched_at: b.snapshot.fetched_at, published_date: b.snapshot.published_date || null, source_url: b.snapshot.source_url })
    }
  }
  const out = []
  for (const m of models.values()) {
    const areas = {}
    for (const a of QUALITY_AREAS) {
      const cs = m.cells.filter((c) => c.area === a)
      if (cs.length) areas[a] = { score: r1(mean(cs.map((c) => c.pct))), boards: cs.length }
    }
    const q = QUALITY_AREAS.filter((a) => areas[a]).map((a) => areas[a].score)
    const quality = q.length ? mean(q) : null
    const price = m.cells.find((c) => c.area === 'value')
    if (price && quality != null) areas.value = { score: r1((price.pct + quality) / 2), boards: 1, price_pct: price.pct }
    const qualityBoards = m.cells.filter((c) => c.area !== 'value').length
    if (!qualityBoards) continue
    out.push({ key: m.key, name: m.name, org: m.org, overall: r1(quality), quality_boards: qualityBoards, eligible: qualityBoards >= minBoardsForTop, areas, cells: m.cells })
  }
  out.sort((a, b) => (b.eligible - a.eligible) || ((b.overall ?? -1) - (a.overall ?? -1)) || (b.quality_boards - a.quality_boards) || a.key.localeCompare(b.key))
  let rank = 0
  for (const m of out) m.overall_rank = m.eligible && m.overall != null ? ++rank : null
  const top10 = out.filter((m) => m.overall_rank && m.overall_rank <= 10).map((m) => ({ rank: m.overall_rank, key: m.key, name: m.name, org: m.org, overall: m.overall, quality_boards: m.quality_boards, areas: Object.fromEntries(Object.entries(m.areas).map(([k, v]) => [k, v.score])) }))
  return {
    computed_at: computedAt,
    method: 'Each board is turned into percentile ranks (best 100, worst 0, ties averaged) after keeping the best variant of each model. An area score is the mean of a model\'s percentiles on that area\'s boards. Overall is the mean of its quality area scores (coding, writing, images, agents). Value is the mean of the price percentile (cheaper is higher) and overall quality. Only models on at least ' + minBoardsForTop + ' quality boards get an overall rank.',
    boards: boardMeta,
    top10,
    models: out
  }
}

// Release flags from board diffs, top-of-board models, recent OpenRouter arrivals, and the tools index.
// diffs: [{ board, snapshot, diff }]; heat: buildHeatmap output; recent: [{ board, key, name, created_at, snapshot }]
export function detectFlags({ heat, diffs = [], recent = [], toolsIndex, topN = 15, majorBoards = [] }) {
  const flags = new Map()
  const boardById = Object.fromEntries((heat.boards || []).map((b) => [b.id, b]))
  const add = (f) => { if (!flags.has(f.flag_key)) flags.set(f.flag_key, f) }
  const trace = (boardId, snap) => {
    const b = boardById[boardId] || {}
    const s = snap || b
    return { board: boardId, snapshot_id: s.snapshot_id ?? s.id ?? null, source_url: s.source_url || null, fetched_at: s.fetched_at || null, published_date: s.published_date || null }
  }
  const check = (key, name, boardId, why, snap, extra = {}) => {
    const m = matchTool(toolsIndex, key)
    if (m.status === 'listed' || m.status === 'listed-older') return
    if (m.status === 'newer') add({ flag_key: 'newer_version|' + key, type: 'newer_version', model_key: key, model_name: name, tool_slug: m.slug, detail: { listed_version: m.listedVersion, version: parseVersion(key).version.join('.'), why, ...extra }, ...trace(boardId, snap) })
    else add({ flag_key: 'unlisted|' + key, type: why === 'new_on_board' || why === 'new_on_openrouter' ? 'new_model' : 'unlisted', model_key: key, model_name: name, tool_slug: null, detail: { why, ...extra }, ...trace(boardId, snap) })
  }
  for (const d of diffs) {
    for (const nk of d.diff.newKeys || []) check(nk.key, nk.name, d.board, 'new_on_board', d.snapshot, { place: nk.place })
    if (majorBoards.includes(d.board)) {
      for (const j of d.diff.jumps || []) add({ flag_key: 'rank_jump|' + d.board + '|' + j.key + '|' + d.snapshot.id, type: 'rank_jump', model_key: j.key, model_name: j.name, tool_slug: matchTool(toolsIndex, j.key).slug || null, detail: { from: j.from, to: j.to, places: j.from - j.to }, ...trace(d.board, d.snapshot) })
    }
  }
  for (const r of recent) check(r.key, r.name, r.board, 'new_on_openrouter', r.snapshot, { created_at: r.created_at })
  for (const m of heat.models || []) {
    for (const c of m.cells) {
      if (c.area === 'value' || c.place > topN || !majorBoards.includes(c.board)) continue
      check(m.key, m.name, c.board, 'top_' + topN, null, { place: c.place })
      break
    }
  }
  return [...flags.values()]
}
