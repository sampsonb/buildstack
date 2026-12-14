// buildstack-leaderboard: a separate Worker (not the public site) that collects AI model
// leaderboards every 15 minutes into D1, builds percentile heatmap data, and raises release flags.
// Only token-protected internal JSON endpoints are served. Nothing here is linked from or routed on
// buildstack.tier11.com, and nothing is added to the sitemap (SEO freeze until 2027-01-20).
import { buildHeatmap, buildToolsIndex, detectFlags, diffBoards, matchTool } from './core.js'
import { ARENA_REVISION_URL, ARENA_PAGE, arenaPageUrl, arenaRows, BOARDS, GROUPS, LIVEBENCH_HOME, MAJOR_BOARDS, OPENROUTER_MODELS, TOOLS_URL, UA, compactTools, extractLiveBenchReleases, liveBenchRows, openRouterRecent, openRouterRows } from './sources.js'

const MIN = 60 * 1000
const MAX_BACKOFF_MIN = 6 * 60
const JUMP_FLAG_DAYS = 7

class FetchError extends Error {
  constructor(url, status, retryAfter) {
    super('HTTP ' + status + ' for ' + url)
    this.status = status
    this.retryAfter = retryAfter
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url, { headers = {}, timeout = 20000, allow304 = false } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, ...headers }, signal: AbortSignal.timeout(timeout) })
  if (res.status === 304 && allow304) return res
  if (!res.ok) {
    const ra = Number(res.headers.get('retry-after'))
    throw new FetchError(url, res.status, Number.isFinite(ra) ? ra : null)
  }
  return res
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const iso = (ms) => new Date(ms).toISOString()

async function logFetch(db, groupId, url, status, changed, error, at) {
  await db.prepare('INSERT INTO lb_fetch_log (group_id, url, fetched_at, status, changed, error) VALUES (?, ?, ?, ?, ?, ?)').bind(groupId, url, at, status, changed ? 1 : 0, error ? String(error).slice(0, 300) : null).run()
}

async function getMeta(db, key) {
  const r = await db.prepare('SELECT value FROM lb_meta WHERE key = ?').bind(key).first()
  return r ? r.value : null
}
function setMetaStmt(db, key, value, at) {
  return db.prepare('INSERT INTO lb_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(key, value, at)
}

async function latestSnapshot(db, boardId) {
  return db.prepare('SELECT id, content_hash, rows_json FROM lb_snapshots WHERE board_id = ? ORDER BY id DESC LIMIT 1').bind(boardId).first()
}

// Store a board snapshot only when its rows changed. Returns true when a new snapshot was written.
async function storeBoard(db, board, rows, meta) {
  const hash = await sha256(JSON.stringify(rows))
  const prev = await latestSnapshot(db, board.id)
  if (prev && prev.content_hash === hash && !meta.forceDiff) return false
  const diff = prev ? diffBoards(JSON.parse(prev.rows_json), rows, board.higherIsBetter !== false) : { baseline: true, newKeys: [], jumps: [] }
  if (meta.extraDiff) Object.assign(diff, meta.extraDiff)
  const published = rows.reduce((m, r) => (r.published_date && r.published_date > m ? r.published_date : m), meta.published_date || '') || null
  await db.prepare('INSERT INTO lb_snapshots (board_id, source_url, revision, fetched_at, published_date, content_hash, row_count, rows_json, diff_json, processed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)')
    .bind(board.id, meta.source_url, meta.revision || null, meta.fetched_at, published, hash, rows.length, JSON.stringify(rows), JSON.stringify(diff)).run()
  return true
}

// Each group returns { heavy, changed }. heavy means it parsed and stored data this run.
const RUNNERS = {
  async tools(env, src, now) {
    const at = iso(now)
    let res
    if (env.SITE) res = await env.SITE.fetch(new Request(TOOLS_URL, { headers: { 'user-agent': UA } }))
    else res = await get(TOOLS_URL)
    if (!res.ok) throw new FetchError(TOOLS_URL, res.status)
    const text = await res.text()
    const hash = await sha256(text)
    await logFetch(env.DB, 'tools', TOOLS_URL, res.status, hash !== src.revision, null, at)
    if (hash === src.revision) return { heavy: false, changed: false, revision: hash }
    const data = JSON.parse(text)
    const tools = compactTools(data.tools || data)
    await setMetaStmt(env.DB, 'tools', JSON.stringify({ fetched_at: at, source_url: TOOLS_URL, tools }), at).run()
    return { heavy: true, changed: true, revision: hash }
  },

  async arena(env, src, now) {
    const at = iso(now)
    const revRes = await get(ARENA_REVISION_URL)
    const rev = await revRes.json()
    const sha = rev.sha || null
    const boards = BOARDS.filter((b) => b.group === 'arena')
    const have = await env.DB.prepare("SELECT COUNT(DISTINCT board_id) AS n FROM lb_snapshots WHERE board_id LIKE 'arena-%'").first()
    const unchanged = sha && sha === src.revision && have && have.n >= boards.length
    await logFetch(env.DB, 'arena', ARENA_REVISION_URL, revRes.status, !unchanged, null, at)
    if (unchanged) return { heavy: false, changed: false, revision: sha }
    let changed = false
    for (const b of boards) {
      const first = arenaPageUrl(b.config, 0)
      let rows = []
      let total = Infinity
      for (let off = 0; off < total && off < 2000; off += ARENA_PAGE) {
        if (off) await sleep(300)
        const r = await get(arenaPageUrl(b.config, off))
        const j = await r.json()
        total = j.num_rows_total ?? 0
        rows = rows.concat(arenaRows(j.rows))
        if (!j.rows || !j.rows.length) break
      }
      const wrote = await storeBoard(env.DB, b, rows, { source_url: first, revision: sha, fetched_at: at })
      await logFetch(env.DB, 'arena', first, 200, wrote, null, at)
      changed = changed || wrote
      await sleep(300)
    }
    return { heavy: true, changed, revision: sha }
  },

  async livebench(env, src, now) {
    const at = iso(now)
    const have = await env.DB.prepare("SELECT COUNT(DISTINCT board_id) AS n FROM lb_snapshots WHERE board_id LIKE 'livebench-%'").first()
    const complete = have && have.n >= 2
    const headers = complete && src.etag ? { 'if-none-match': src.etag } : {}
    const home = await get(LIVEBENCH_HOME, { headers, allow304: true })
    if (home.status === 304) {
      await logFetch(env.DB, 'livebench', LIVEBENCH_HOME, 304, false, null, at)
      return { heavy: false, changed: false, etag: src.etag, revision: src.revision }
    }
    const html = await home.text()
    const etag = home.headers.get('etag')
    const m = html.match(/src="([^"]*main\.[0-9a-f]+\.js)"/)
    if (!m) throw new Error('LiveBench bundle not found')
    const jsUrl = new URL(m[1], LIVEBENCH_HOME).toString()
    const js = await (await get(jsUrl)).text()
    const releases = extractLiveBenchReleases(js)
    if (!releases.length) throw new Error('LiveBench release list not found')
    const latest = releases[releases.length - 1]
    const published = latest.slice(0, 4) + '-' + latest.slice(4, 6) + '-' + latest.slice(6, 8)
    const csvUrl = new URL('./data/' + latest + '/table.csv', LIVEBENCH_HOME).toString()
    const csvRes = await get(csvUrl)
    const csv = await csvRes.text()
    let changed = false
    for (const b of BOARDS.filter((x) => x.group === 'livebench')) {
      const rows = liveBenchRows(csv, b.column, published)
      const wrote = await storeBoard(env.DB, b, rows, { source_url: csvUrl, revision: latest, fetched_at: at, published_date: published })
      changed = changed || wrote
    }
    await logFetch(env.DB, 'livebench', csvUrl, csvRes.status, changed, null, at)
    return { heavy: true, changed, etag, revision: latest }
  },

  async openrouter(env, src, now) {
    const at = iso(now)
    const res = await get(OPENROUTER_MODELS, { timeout: 30000 })
    const text = await res.text()
    const hash = await sha256(text)
    if (hash === src.revision) {
      await logFetch(env.DB, 'openrouter', OPENROUTER_MODELS, res.status, false, null, at)
      return { heavy: false, changed: false, revision: hash }
    }
    const models = (JSON.parse(text).data) || []
    const board = BOARDS.find((b) => b.id === 'openrouter-price')
    const rows = openRouterRows(models).map(({ created, ...r }) => r)
    const recent = openRouterRecent(models, now)
    const prevRecent = JSON.parse((await getMeta(env.DB, 'openrouter_recent')) || '[]')
    const recentChanged = JSON.stringify(recent.map((r) => r.id)) !== JSON.stringify(prevRecent.map((r) => r.id))
    const wrote = await storeBoard(env.DB, board, rows, { source_url: OPENROUTER_MODELS, revision: hash.slice(0, 16), fetched_at: at, published_date: at.slice(0, 10), forceDiff: recentChanged, extraDiff: { recent } })
    if (recentChanged) await setMetaStmt(env.DB, 'openrouter_recent', JSON.stringify(recent), at).run()
    await logFetch(env.DB, 'openrouter', OPENROUTER_MODELS, res.status, wrote, null, at)
    return { heavy: true, changed: wrote, revision: hash }
  }
}

async function loadSources(db) {
  const { results } = await db.prepare('SELECT * FROM lb_sources').all()
  const by = Object.fromEntries(results.map((r) => [r.group_id, r]))
  return Object.keys(GROUPS).map((g) => by[g] || { group_id: g, fail_count: 0 })
}

async function saveSource(db, src) {
  await db.prepare('INSERT INTO lb_sources (group_id, etag, last_modified, revision, last_checked_at, last_changed_at, next_check_at, fail_count, last_status, last_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(group_id) DO UPDATE SET etag = excluded.etag, last_modified = excluded.last_modified, revision = excluded.revision, last_checked_at = excluded.last_checked_at, last_changed_at = excluded.last_changed_at, next_check_at = excluded.next_check_at, fail_count = excluded.fail_count, last_status = excluded.last_status, last_error = excluded.last_error')
    .bind(src.group_id, src.etag || null, src.last_modified || null, src.revision || null, src.last_checked_at || null, src.last_changed_at || null, src.next_check_at || null, src.fail_count || 0, src.last_status ?? null, src.last_error || null).run()
}

async function runGroup(env, src, now) {
  const at = iso(now)
  try {
    const out = await RUNNERS[src.group_id](env, src, now)
    src.revision = out.revision ?? src.revision
    if (out.etag !== undefined) src.etag = out.etag
    src.last_checked_at = at
    if (out.changed) src.last_changed_at = at
    src.fail_count = 0
    src.last_status = 200
    src.last_error = null
    // Small slack so a check that finished a little after its slot still runs next cron tick.
    src.next_check_at = iso(now + GROUPS[src.group_id] * MIN - 90 * 1000)
    await saveSource(env.DB, src)
    return out
  } catch (e) {
    src.fail_count = (src.fail_count || 0) + 1
    src.last_status = e.status || 0
    src.last_error = String(e.message || e).slice(0, 300)
    src.last_checked_at = at
    let wait = Math.min(GROUPS[src.group_id] * 2 ** src.fail_count, MAX_BACKOFF_MIN)
    if (e.retryAfter) wait = Math.max(wait, Math.ceil(e.retryAfter / 60))
    src.next_check_at = iso(now + wait * MIN)
    await saveSource(env.DB, src)
    try { await logFetch(env.DB, src.group_id, e.url || src.group_id, e.status || 0, false, src.last_error, at) } catch {}
    return { heavy: false, changed: false, error: src.last_error }
  }
}

async function loadBoards(db) {
  const { results } = await db.prepare('SELECT s.id, s.board_id, s.source_url, s.fetched_at, s.published_date, s.rows_json FROM lb_snapshots s JOIN (SELECT board_id, MAX(id) AS id FROM lb_snapshots GROUP BY board_id) m ON s.id = m.id').all()
  const by = Object.fromEntries(results.map((r) => [r.board_id, r]))
  return BOARDS.filter((b) => by[b.id]).map((b) => {
    const s = by[b.id]
    return { ...b, snapshot: { id: s.id, fetched_at: s.fetched_at, published_date: s.published_date, source_url: s.source_url }, rows: JSON.parse(s.rows_json) }
  })
}

export async function recompute(env, now) {
  const db = env.DB
  const at = iso(now)
  const toolsMeta = JSON.parse((await getMeta(db, 'tools')) || 'null')
  if (!toolsMeta) return { recomputed: false, reason: 'tools not loaded yet' }
  const toolsIndex = buildToolsIndex(toolsMeta.tools)
  const boards = await loadBoards(db)
  const heat = buildHeatmap(boards, { computedAt: at })
  heat.tools_fetched_at = toolsMeta.fetched_at
  const { results: pending } = await db.prepare('SELECT id, board_id, source_url, fetched_at, published_date, diff_json FROM lb_snapshots WHERE processed = 0 ORDER BY id').all()
  const diffs = pending.map((p) => ({ board: p.board_id, snapshot: { id: p.id, source_url: p.source_url, fetched_at: p.fetched_at, published_date: p.published_date }, diff: JSON.parse(p.diff_json || '{}') }))
  const orBoard = boards.find((b) => b.id === 'openrouter-price')
  const recentRaw = JSON.parse((await getMeta(db, 'openrouter_recent')) || '[]')
  const recent = orBoard ? recentRaw.map((r) => ({ ...r, board: 'openrouter-price', snapshot: orBoard.snapshot })) : []
  const flags = detectFlags({ heat, diffs, recent, toolsIndex, majorBoards: MAJOR_BOARDS })
  const stmts = []
  if (flags.length) {
    const payload = JSON.stringify(flags.map((f) => ({ ...f, detail_json: JSON.stringify(f.detail || {}) })))
    stmts.push(db.prepare("INSERT INTO lb_flags (flag_key, type, model_key, model_name, board_id, tool_slug, detail_json, snapshot_id, source_url, fetched_at, published_date, first_seen_at, last_seen_at, status) SELECT json_extract(value, '$.flag_key'), json_extract(value, '$.type'), json_extract(value, '$.model_key'), json_extract(value, '$.model_name'), json_extract(value, '$.board'), json_extract(value, '$.tool_slug'), json_extract(value, '$.detail_json'), json_extract(value, '$.snapshot_id'), json_extract(value, '$.source_url'), json_extract(value, '$.fetched_at'), json_extract(value, '$.published_date'), ?1, ?1, 'open' FROM json_each(?2) WHERE true ON CONFLICT(flag_key) DO UPDATE SET last_seen_at = excluded.last_seen_at, model_name = excluded.model_name, tool_slug = excluded.tool_slug, detail_json = excluded.detail_json, status = CASE WHEN lb_flags.status IN ('dismissed', 'deferred') THEN lb_flags.status ELSE 'open' END, resolved_at = CASE WHEN lb_flags.status IN ('dismissed', 'deferred') THEN lb_flags.resolved_at ELSE NULL END, resolved_reason = CASE WHEN lb_flags.status IN ('dismissed', 'deferred') THEN lb_flags.resolved_reason ELSE NULL END").bind(at, payload))
  }
  // Resolve open flags whose model is now listed, top-of-board flags that dropped out, and old jumps.
  const { results: open } = await db.prepare("SELECT flag_key, type, model_key, detail_json, first_seen_at, status FROM lb_flags WHERE status IN ('open', 'deferred')").all()
  const seen = new Set(flags.map((f) => f.flag_key))
  const resolve = []
  for (const f of open) {
    if (seen.has(f.flag_key)) continue
    if (f.status === 'deferred') {
      // Deferred flags wait for a listing (post-freeze backlog); they only close once the model is listed.
      const dm = matchTool(toolsIndex, f.model_key)
      if (dm.status === 'listed' || dm.status === 'listed-older') resolve.push({ k: f.flag_key, why: 'now in tools.json (' + (dm.slug || '') + ')' })
      continue
    }
    if (f.type === 'rank_jump') {
      if (now - Date.parse(f.first_seen_at) > JUMP_FLAG_DAYS * 24 * 60 * MIN) resolve.push({ k: f.flag_key, why: 'older than ' + JUMP_FLAG_DAYS + ' days' })
      continue
    }
    const m = matchTool(toolsIndex, f.model_key)
    if (m.status === 'listed' || m.status === 'listed-older') resolve.push({ k: f.flag_key, why: 'now in tools.json (' + (m.slug || '') + ')' })
    else if (f.type === 'unlisted') resolve.push({ k: f.flag_key, why: 'no longer near the top of a major board' })
  }
  if (resolve.length) stmts.push(db.prepare("UPDATE lb_flags SET status = 'resolved', resolved_at = ?1, resolved_reason = json_extract(j.value, '$.why') FROM (SELECT value FROM json_each(?2)) AS j WHERE lb_flags.flag_key = json_extract(j.value, '$.k') AND lb_flags.status IN ('open', 'deferred')").bind(at, JSON.stringify(resolve)))
  stmts.push(db.prepare('INSERT INTO lb_heatmaps (computed_at, model_count, top10_json, data_json) VALUES (?, ?, ?, ?)').bind(at, heat.models.length, JSON.stringify(heat.top10), JSON.stringify(heat)))
  stmts.push(db.prepare('DELETE FROM lb_heatmaps WHERE id NOT IN (SELECT id FROM lb_heatmaps ORDER BY id DESC LIMIT 48)'))
  if (pending.length) stmts.push(db.prepare('UPDATE lb_snapshots SET processed = 1 WHERE processed = 0 AND id <= ?').bind(pending[pending.length - 1].id))
  stmts.push(setMetaStmt(db, 'dirty', '0', at))
  stmts.push(db.prepare('DELETE FROM lb_fetch_log WHERE fetched_at < ?').bind(iso(now - 14 * 24 * 60 * MIN)))
  stmts.push(db.prepare("DELETE FROM lb_snapshots WHERE board_id = 'openrouter-price' AND processed = 1 AND fetched_at < ? AND id NOT IN (SELECT MAX(id) FROM lb_snapshots WHERE board_id = 'openrouter-price')").bind(iso(now - 14 * 24 * 60 * MIN)))
  await db.batch(stmts)
  return { recomputed: true, models: heat.models.length, boards: heat.boards.length, flags: flags.length, resolved: resolve.length }
}

// One cron tick: recompute if a previous tick stored new data, otherwise check due groups in
// order and stop after the first one that had to parse and store data (keeps each tick small).
export async function runOnce(env, now = Date.now()) {
  const db = env.DB
  const at = iso(now)
  const lock = await db.prepare("INSERT INTO lb_meta (key, value, updated_at) VALUES ('lock', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE lb_meta.value < ?2 RETURNING value").bind(iso(now + 5 * MIN), at).first()
  if (!lock) return { skipped: 'another run holds the lock' }
  try {
    const sources = await loadSources(db)
    const tools = sources.find((s) => s.group_id === 'tools')
    const dirty = (await getMeta(db, 'dirty')) === '1'
    if (dirty && tools.revision) return { step: 'recompute', ...(await recompute(env, now)) }
    const due = sources.filter((s) => !s.next_check_at || s.next_check_at <= at).sort((a, b) => (a.group_id === 'tools' && !a.revision ? -1 : 0) || String(a.next_check_at || '').localeCompare(String(b.next_check_at || '')))
    const done = []
    let changed = false
    for (const s of due) {
      const out = await runGroup(env, s, now)
      done.push({ group: s.group_id, heavy: out.heavy, changed: out.changed, error: out.error })
      changed = changed || out.changed
      if (out.heavy) break
    }
    if (changed) await setMetaStmt(db, 'dirty', '1', at).run()
    return { step: 'collect', groups: done }
  } finally {
    await db.prepare("UPDATE lb_meta SET value = '0' WHERE key = 'lock'").run()
  }
}

function tokenOk(request, env) {
  const want = env.LB_TOKEN
  if (!want || want.length < 32) return false
  const url = new URL(request.url)
  const auth = request.headers.get('authorization') || ''
  const got = url.searchParams.get('token') || (auth.startsWith('Bearer ') ? auth.slice(7) : '')
  if (got.length !== want.length) return false
  let diff = 0
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i)
  return diff === 0
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 1), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const routes = ['/api/internal/leaderboard-flags', '/api/internal/leaderboard-heatmap', '/api/internal/leaderboard-status', '/api/internal/leaderboard-run']
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } })
    if (!routes.includes(url.pathname)) return new Response('Not found', { status: 404, headers: { 'x-robots-tag': 'noindex, nofollow' } })
    if (!env.LB_TOKEN) return json({ error: 'not configured' }, 503)
    if (!tokenOk(request, env)) return json({ error: 'unauthorized' }, 401)
    const db = env.DB
    if (url.pathname === '/api/internal/leaderboard-run') {
      if (request.method !== 'POST') return json({ error: 'use POST' }, 405)
      return json(await runOnce(env))
    }
    if (url.pathname === '/api/internal/leaderboard-flags') {
      const status = url.searchParams.get('status') || 'open'
      const since = url.searchParams.get('since') || ''
      const q = status === 'all' ? 'SELECT * FROM lb_flags WHERE first_seen_at >= ? ORDER BY first_seen_at DESC, id DESC LIMIT 500' : 'SELECT * FROM lb_flags WHERE status = ? AND first_seen_at >= ? ORDER BY first_seen_at DESC, id DESC LIMIT 500'
      const stmt = status === 'all' ? db.prepare(q).bind(since) : db.prepare(q).bind(status, since)
      const { results } = await stmt.all()
      const hm = await db.prepare('SELECT computed_at FROM lb_heatmaps ORDER BY id DESC LIMIT 1').first()
      return json({ generated_at: new Date().toISOString(), heatmap_computed_at: hm ? hm.computed_at : null, count: results.length, flags: results.map(({ detail_json, ...f }) => ({ ...f, detail: JSON.parse(detail_json || '{}') })) })
    }
    if (url.pathname === '/api/internal/leaderboard-heatmap') {
      const row = await db.prepare('SELECT data_json FROM lb_heatmaps ORDER BY id DESC LIMIT 1').first()
      if (!row) return json({ error: 'no heatmap yet' }, 404)
      const heat = JSON.parse(row.data_json)
      if (url.searchParams.get('full') !== '1') heat.models = heat.models.filter((m) => m.eligible || m.quality_boards >= 2)
      return json(heat)
    }
    const sources = (await db.prepare('SELECT * FROM lb_sources ORDER BY group_id').all()).results
    const boards = (await db.prepare('SELECT board_id, COUNT(*) AS snapshots, MAX(fetched_at) AS last_snapshot_at, MAX(published_date) AS published_date FROM lb_snapshots GROUP BY board_id').all()).results
    const recent = (await db.prepare('SELECT group_id, url, fetched_at, status, changed, error FROM lb_fetch_log ORDER BY id DESC LIMIT 30').all()).results
    return json({ sources, boards, recent_fetches: recent })
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runOnce(env, controller.scheduledTime || Date.now()).then((r) => console.log(JSON.stringify(r))))
  }
}
