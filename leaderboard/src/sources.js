// Board definitions and parsers for each source. Fetching lives in worker.js.
import { normalizeModelName } from './core.js'

export const UA = 'BuildStackLeaderboard/1.0 (+https://buildstack.tier11.com; buildstack@tier11.com)'

export const ARENA_DATASET = 'lmarena-ai/leaderboard-dataset'
export const ARENA_REVISION_URL = 'https://huggingface.co/api/datasets/' + ARENA_DATASET + '/revision/main'
export const ARENA_PAGE = 100
export function arenaPageUrl(config, offset) {
  const where = encodeURIComponent('"category"=' + "'overall'")
  return 'https://datasets-server.huggingface.co/filter?dataset=' + encodeURIComponent(ARENA_DATASET) + '&config=' + config + '&split=latest&where=' + where + '&offset=' + offset + '&length=' + ARENA_PAGE
}

export const LIVEBENCH_HOME = 'https://livebench.ai/'
export const OPENROUTER_MODELS = 'https://openrouter.ai/api/v1/models'
export const TOOLS_URL = 'https://buildstack.tier11.com/tools.json'

// group: which fetcher fills the board. major boards can raise rank-jump and top-of-board flags.
export const BOARDS = [
  { id: 'arena-text', group: 'arena', config: 'text', label: 'Arena Text', area: 'writing', major: true },
  { id: 'arena-document', group: 'arena', config: 'document', label: 'Arena Document', area: 'writing', major: false },
  { id: 'arena-webdev', group: 'arena', config: 'webdev', label: 'Arena WebDev', area: 'coding', major: true },
  { id: 'arena-vision', group: 'arena', config: 'vision', label: 'Arena Vision', area: 'images', major: true },
  { id: 'arena-text-to-image', group: 'arena', config: 'text_to_image', label: 'Arena Text to Image', area: 'images', major: true },
  { id: 'arena-agent', group: 'arena', config: 'agent', label: 'Arena Agent', area: 'agents', major: true },
  { id: 'livebench-coding', group: 'livebench', column: 'coding', label: 'LiveBench Coding', area: 'coding', major: false },
  { id: 'livebench-agentic', group: 'livebench', column: 'long_agentic', label: 'LiveBench Long Agentic', area: 'agents', major: false },
  { id: 'openrouter-price', group: 'openrouter', label: 'OpenRouter price (3:1 input to output, per 1M tokens)', area: 'value', major: false, higherIsBetter: false }
]
export const MAJOR_BOARDS = BOARDS.filter((b) => b.major).map((b) => b.id)

// Minutes between checks for each group. Arena and LiveBench checks are tiny when nothing
// changed (a revision id and an ETag), so every 15 minutes is polite.
export const GROUPS = { tools: 60, arena: 15, livebench: 15, openrouter: 30 }

export function arenaRows(apiRows) {
  return (apiRows || []).map((x) => x.row || x).filter((r) => r && r.model_name).map((r) => {
    const score = Number.isFinite(r.rating) ? r.rating : r.score
    const out = { name: r.model_name, org: r.organization || null, score: Number(score), rank: r.rank ?? null, published_date: r.leaderboard_publish_date || null }
    if (r.vote_count != null) out.votes = r.vote_count
    if (r.cost_per_task_p50 != null) out.cost_per_task = r.cost_per_task_p50
    return out
  }).filter((r) => Number.isFinite(r.score))
}

// LiveBench lists its 2.0 release dates inside its app bundle, as an array like ["20261014","20261106"].
export function extractLiveBenchReleases(js) {
  let best = []
  for (const m of String(js || '').matchAll(/\[("20[0-9]{6}"(?:,"20[0-9]{6}")*)\]/g)) {
    const ds = m[1].split(',').map((s) => s.replace(/"/g, ''))
    if (ds.length > best.length || (ds.length === best.length && ds[ds.length - 1] > best[best.length - 1])) best = ds
  }
  return best.slice().sort()
}

export function parseCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return []
  const split = (l) => {
    const out = []
    let cur = ''
    let q = false
    for (let i = 0; i < l.length; i++) {
      const ch = l[i]
      if (q) {
        if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false
        else cur += ch
      } else if (ch === '"') q = true
      else if (ch === ',') { out.push(cur); cur = '' } else cur += ch
    }
    out.push(cur)
    return out
  }
  const head = split(lines[0]).map((h) => h.trim())
  return lines.slice(1).map((l) => {
    const v = split(l)
    return Object.fromEntries(head.map((h, i) => [h, (v[i] ?? '').trim()]))
  })
}

export function liveBenchRows(csvText, column, publishedDate) {
  return parseCsv(csvText).filter((r) => r.model && r[column] !== undefined && r[column] !== '').map((r) => ({ name: r.model, org: null, score: Number(r[column]), published_date: publishedDate })).filter((r) => Number.isFinite(r.score))
}

// OpenRouter list prices: blended USD per 1M tokens at 3 input to 1 output. Free (0) and
// router entries (negative) are skipped.
export function openRouterRows(models) {
  const rows = []
  for (const m of models || []) {
    const p = Number(m.pricing && m.pricing.prompt)
    const c = Number(m.pricing && m.pricing.completion)
    if (!(p > 0) || !(c > 0)) continue
    const blended = Math.round(((3 * p + c) / 4) * 1e6 * 10000) / 10000
    rows.push({ name: m.name || m.id, id: m.id, org: String(m.id || '').split('/')[0] || null, score: blended, created: m.created || null })
  }
  return rows
}

export function openRouterRecent(models, nowMs, hours = 72) {
  const cutoff = nowMs / 1000 - hours * 3600
  return (models || []).filter((m) => m.created && m.created >= cutoff && !String(m.id).endsWith(':free')).map((m) => ({ key: normalizeModelName(m.name || m.id), name: (m.name || m.id).replace(/^[^:/]{1,40}:\s+/, ''), id: m.id, created_at: new Date(m.created * 1000).toISOString() })).filter((r) => r.key)
}

export function compactTools(tools) {
  return (tools || []).map((t) => ({ slug: t.slug, name: t.name, tagline: t.tagline || '', description: t.description || '', keywords: t.keywords || [] }))
}
