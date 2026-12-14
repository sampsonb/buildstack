import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { normalizeModelName, tokenize, parseVersion, compareVersions, percentileRanks, collapseBoard, diffBoards, buildToolsIndex, matchTool, buildHeatmap, detectFlags } from '../leaderboard/src/core.js'
import { extractLiveBenchReleases, liveBenchRows, openRouterRows, openRouterRecent, arenaRows, BOARDS, MAJOR_BOARDS } from '../leaderboard/src/sources.js'
import { renderHeatmapPage, renderTop10Strip } from '../leaderboard/templates/heatmap.js'

// 2026-12-14: leaderboard collector and release detector (separate internal Worker).

test('model names normalize across boards', () => {
  const same = ['Claude Fable 5.1 (Max)', 'claude-fable-5.1', 'Anthropic: Claude Fable 5.1', 'anthropic/claude-fable-5.1', 'anthropic/claude-fable-5.1:free', 'Claude Fable 5.1 Preview']
  for (const n of same) assert.equal(normalizeModelName(n), 'claude fable 5.1', n)
  assert.equal(normalizeModelName('Gemini 4 Carbon (High)'), 'gemini 4 carbon')
  assert.equal(normalizeModelName('DeepSeek: DeepSeek V4.1 Flash 1214'), 'deepseek 4.1 flash')
  assert.equal(normalizeModelName('deepseek/deepseek-v4.1-flash-1214'), 'deepseek 4.1 flash')
  assert.equal(normalizeModelName('gpt-6.3-astra-2026-12-11'), 'gpt 6.3 astra')
  assert.equal(normalizeModelName('Qwen4-Max'), normalizeModelName('Qwen 4 Max'))
  assert.equal(normalizeModelName('GPT-Image-2.6 Sunburst (Medium)'), 'gpt image 2.6 sunburst')
  assert.notEqual(normalizeModelName('Gemini 4 Argon'), normalizeModelName('Gemini 4 Carbon'))
  assert.notEqual(normalizeModelName('Claude Fable 5.1'), normalizeModelName('Claude Fable 5.2'))
  assert.deepEqual(tokenize('GLM-5.4, end.'), ['glm', '5.4', 'end'])
})

test('versions parse and compare', () => {
  assert.deepEqual(parseVersion('gpt 6.3 astra'), { family: 'gpt # astra', version: [6, 3], index: 1 })
  assert.equal(parseVersion('claude').version, null)
  assert.equal(compareVersions([6, 3], [6, 2]), 1)
  assert.equal(compareVersions([5], [5, 0]), 0)
  assert.equal(compareVersions([4, 9], [4, 10]), -1)
})

test('percentile ranks: best 100, worst 0, ties averaged', () => {
  const p = percentileRanks([{ key: 'a', score: 10 }, { key: 'b', score: 8 }, { key: 'c', score: 8 }, { key: 'd', score: 1 }])
  assert.equal(p.get('a').pct, 100)
  assert.equal(p.get('b').pct, 50)
  assert.equal(p.get('c').pct, 50)
  assert.equal(p.get('d').pct, 0)
  assert.equal(percentileRanks([{ key: 'x', score: 3 }]).get('x').pct, 100)
  const price = percentileRanks([{ key: 'cheap', score: 0.5 }, { key: 'mid', score: 2 }, { key: 'dear', score: 9 }], false)
  assert.equal(price.get('cheap').pct, 100)
  assert.equal(price.get('mid').pct, 50)
  assert.equal(price.get('dear').pct, 0)
  assert.equal(percentileRanks([{ key: 'n', score: NaN }]).size, 0)
})

test('a board keeps the best variant of each model', () => {
  const list = collapseBoard([{ name: 'X 1 (High)', score: 10 }, { name: 'X 1 (Max)', score: 12 }, { name: 'Y 2', score: 11 }])
  assert.deepEqual(list.map((r) => [r.key, r.place, r.score]), [['x 1', 1, 12], ['y 2', 2, 11]])
})

const rowsN = (names) => names.map((n, i) => ({ name: n, score: 1000 - i }))

test('board diff: baseline, new models, and 10-place jumps', () => {
  assert.equal(diffBoards(null, rowsN(['a'])).baseline, true)
  const prev = rowsN(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11', 'riser'])
  const cur = rowsN(['riser', 'brand new', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11'])
  const d = diffBoards(prev, cur)
  assert.deepEqual(d.newKeys.map((k) => k.key), ['brand new'])
  assert.deepEqual(d.jumps, [{ key: 'riser', name: 'riser', from: 13, to: 1 }])
  const small = diffBoards(rowsN(['a', 'b', 'c']), rowsN(['c', 'a', 'b']))
  assert.equal(small.jumps.length, 0)
})

const TOOLS = [
  { slug: 'gpt-6-2-astra-sol', name: 'GPT-6.3 Astra and GPT-6.2 Sol', tagline: 'OpenAI models', description: 'GPT-6.3 Astra is out.' },
  { slug: 'claude', name: 'Claude', tagline: 'Chat', description: 'Claude Fable 5.2 leads.' },
  { slug: 'deepseek', name: 'DeepSeek', tagline: 'Open models', description: 'DeepSeek V4.1 Flash refresh.' }
]

test('tools matching: listed, newer version, older version, unlisted', () => {
  const ix = buildToolsIndex(TOOLS)
  assert.deepEqual(matchTool(ix, 'gpt 6.3 astra'), { status: 'listed', slug: 'gpt-6-2-astra-sol' })
  assert.equal(matchTool(ix, 'deepseek 4.1 flash').slug, 'deepseek')
  assert.deepEqual(matchTool(ix, 'claude fable 5.3'), { status: 'newer', slug: 'claude', listedVersion: '5.2' })
  assert.equal(matchTool(ix, 'claude fable 5.1').status, 'listed-older')
  assert.equal(matchTool(ix, 'gpt 7 astra').status, 'newer')
  assert.equal(matchTool(ix, 'zeta 1').status, 'unlisted')
  assert.equal(matchTool(ix, 'astra').status, 'listed')
  assert.equal(matchTool(ix, 'ast').status, 'unlisted')
})

const snap = (id) => ({ id, fetched_at: '2026-12-14T15:00:00.000Z', published_date: '2026-12-13', source_url: 'https://example.test/' + id })
const BOARDS_T = [
  { id: 'b-code', label: 'Code', area: 'coding', major: true, snapshot: snap(1), rows: rowsN(['A 1', 'B 1', 'C 1']) },
  { id: 'b-chat', label: 'Chat', area: 'writing', major: true, snapshot: snap(2), rows: rowsN(['B 1', 'A 1', 'C 1']) },
  { id: 'b-img', label: 'Img', area: 'images', major: false, snapshot: snap(3), rows: rowsN(['A 1 (High)', 'C 1']) },
  { id: 'b-price', label: 'Price', area: 'value', higherIsBetter: false, snapshot: snap(4), rows: [{ name: 'X: A 1', score: 9 }, { name: 'B 1', score: 1 }, { name: 'Only Priced 1', score: 0.1 }] }
]

test('heatmap: area means, overall, eligibility, and traceable cells', () => {
  const h = buildHeatmap(BOARDS_T, { computedAt: '2026-12-14T15:00:00.000Z', minBoardsForTop: 3 })
  const a = h.models.find((m) => m.key === 'a 1')
  assert.equal(a.areas.coding.score, 100)
  assert.equal(a.areas.writing.score, 50)
  assert.equal(a.areas.images.score, 100)
  assert.equal(a.overall, 83.3)
  assert.equal(a.areas.value.score, 41.7)
  assert.equal(a.eligible, true)
  assert.equal(a.overall_rank, 1)
  assert.equal(a.name, 'A 1')
  const b = h.models.find((m) => m.key === 'b 1')
  assert.equal(b.eligible, false)
  assert.equal(b.overall_rank, null)
  assert.equal(h.models.some((m) => m.key === 'only priced 1'), false)
  assert.deepEqual(h.top10.map((m) => m.key), ['a 1', 'c 1'])
  for (const m of h.models) for (const c of m.cells) {
    for (const f of ['board', 'snapshot_id', 'fetched_at', 'published_date', 'source_url', 'place', 'n', 'pct']) assert.ok(c[f] != null, f)
  }
  assert.equal(h.boards.length, 4)
})

test('release flags: new model, newer version, rank jump on major boards only, top-of-board unlisted', () => {
  const ix = buildToolsIndex(TOOLS)
  const heat = buildHeatmap([{ id: 'arena-text', label: 'T', area: 'writing', major: true, snapshot: snap(9), rows: rowsN(['Zeta 1', 'Claude Fable 5.3', 'GPT-6.3 Astra (Max)', 'Claude Fable 5.1']) }])
  const diffs = [
    { board: 'arena-text', snapshot: snap(9), diff: { newKeys: [{ key: 'omega 2', name: 'Omega 2', place: 3 }, { key: 'gpt 6.3 astra', name: 'GPT-6.3 Astra', place: 2 }], jumps: [{ key: 'gpt 6.3 astra', name: 'GPT-6.3 Astra', from: 20, to: 2 }] } },
    { board: 'livebench-coding', snapshot: snap(10), diff: { newKeys: [], jumps: [{ key: 'q 1', name: 'Q 1', from: 30, to: 5 }] } }
  ]
  const flags = detectFlags({ heat, diffs, toolsIndex: ix, majorBoards: ['arena-text'] })
  const by = Object.fromEntries(flags.map((f) => [f.flag_key, f]))
  assert.equal(by['unlisted|omega 2'].type, 'new_model')
  assert.equal(by['unlisted|omega 2'].source_url, 'https://example.test/9')
  assert.equal(by['newer_version|claude fable 5.3'].tool_slug, 'claude')
  assert.equal(by['newer_version|claude fable 5.3'].detail.listed_version, '5.2')
  assert.equal(by['unlisted|zeta 1'].type, 'unlisted')
  assert.equal(by['rank_jump|arena-text|gpt 6.3 astra|9'].detail.places, 18)
  assert.equal(flags.some((f) => f.flag_key.includes('livebench-coding')), false)
  assert.equal(flags.some((f) => f.flag_key === 'unlisted|gpt 6.3 astra'), false)
  assert.equal(flags.some((f) => f.model_key === 'claude fable 5.1'), false)
  const recent = detectFlags({ heat: { boards: [], models: [] }, recent: [{ key: 'nova 1', name: 'Nova 1', board: 'openrouter-price', created_at: '2026-12-14T00:00:00Z', snapshot: snap(4) }], toolsIndex: ix, majorBoards: [] })
  assert.equal(recent[0].type, 'new_model')
  for (const f of flags) for (const k of ['flag_key', 'type', 'model_key', 'board', 'snapshot_id', 'source_url', 'fetched_at']) assert.ok(f[k] != null, f.flag_key + ' ' + k)
})

test('source parsers', () => {
  assert.deepEqual(extractLiveBenchReleases('x=["2024-06-24"],Yt=["20261014","20261025","20261106"],z=["20250101"]'), ['20261014', '20261025', '20261106'])
  const csv = 'model,long_agentic,coding\nclaude-fable-5.2,82.9,79.2\nbad,,\n'
  assert.deepEqual(liveBenchRows(csv, 'coding', '2026-11-06'), [{ name: 'claude-fable-5.2', org: null, score: 79.2, published_date: '2026-11-06' }])
  const or = openRouterRows([{ id: 'a/x', name: 'A: X', pricing: { prompt: '0.000001', completion: '0.000004' } }, { id: 'a/x:free', name: 'free', pricing: { prompt: '0', completion: '0' } }, { id: 'openrouter/auto', pricing: { prompt: '-1', completion: '-1' } }])
  assert.equal(or.length, 1)
  assert.equal(or[0].score, 1.75)
  const now = Date.parse('2026-12-14T15:00:00Z')
  const rec = openRouterRecent([{ id: 'a/new', name: 'A: New 1', created: now / 1000 - 3600 }, { id: 'a/old', name: 'Old', created: now / 1000 - 10 * 86400 }], now)
  assert.deepEqual(rec.map((r) => r.key), ['new 1'])
  const ar = arenaRows([{ row: { model_name: 'M (High)', organization: 'o', rating: 1500.5, rank: 1, leaderboard_publish_date: '2026-12-13', vote_count: 9 } }, { row: { model_name: 'Agent', score: 0.3, cost_per_task_p50: 1.1 } }])
  assert.equal(ar[0].score, 1500.5)
  assert.equal(ar[1].cost_per_task, 1.1)
  assert.equal(BOARDS.length, 9)
  assert.ok(MAJOR_BOARDS.includes('arena-text'))
})

test('worker endpoints are token protected and nothing else is served', async () => {
  const w = (await import('../leaderboard/src/worker.js')).default
  const tok = 'x'.repeat(48)
  let r = await w.fetch(new Request('https://lb.test/api/internal/leaderboard-flags'), {})
  assert.equal(r.status, 503)
  r = await w.fetch(new Request('https://lb.test/api/internal/leaderboard-flags?token=nope'), { LB_TOKEN: tok })
  assert.equal(r.status, 401)
  r = await w.fetch(new Request('https://lb.test/api/internal/leaderboard-heatmap', { headers: { authorization: 'Bearer ' + 'y'.repeat(48) } }), { LB_TOKEN: tok })
  assert.equal(r.status, 401)
  r = await w.fetch(new Request('https://lb.test/'), { LB_TOKEN: tok })
  assert.equal(r.status, 404)
  r = await w.fetch(new Request('https://lb.test/api/internal/leaderboard-run?token=' + tok), { LB_TOKEN: tok })
  assert.equal(r.status, 405)
})

test('blast radius: public site untouched, templates unrouted, no em dashes', async () => {
  const index = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8')
  assert.equal(/leaderboard\//.test(index), false)
  assert.equal(index.includes('leaderboard-flags'), false)
  const rootToml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  assert.equal(rootToml.includes('crons'), false)
  const lbToml = readFileSync(new URL('../leaderboard/wrangler.toml', import.meta.url), 'utf8')
  assert.match(lbToml, /crons = \["\*\/15 \* \* \* \*"\]/)
  assert.equal(/routes|custom_domain|buildstack\.tier11\.com"/.test(lbToml.replace(/^#.*$/gm, '')), false)
  const app = (await import('../src/index.js')).default
  for (const p of ['/leaderboard', '/leaderboards', '/api/internal/leaderboard-flags', '/api/internal/leaderboard-heatmap']) {
    const res = await app.request('http://local' + p)
    assert.equal(res.status, 404, p)
  }
  const sm = await (await app.request('http://local/sitemap.xml')).text()
  assert.equal(sm.includes('leaderboard'), false)
  const home = await (await app.request('http://local/')).text()
  assert.equal(home.includes('lb-strip'), false)
  const files = ['src/core.js', 'src/sources.js', 'src/worker.js', 'templates/heatmap.js', 'wrangler.toml', 'schema.sql']
  for (const f of files) assert.equal(readFileSync(new URL('../leaderboard/' + f, import.meta.url), 'utf8').includes('\u2014'), false, f)
  const heat = buildHeatmap(BOARDS_T, { computedAt: '2026-12-14T15:00:00.000Z' })
  const html = renderHeatmapPage(heat) + renderTop10Strip(heat)
  assert.equal(html.includes('\u2014'), false)
  assert.match(html, /Top models across leaderboards/)
  assert.ok(readdirSync(new URL('../leaderboard/templates/', import.meta.url)).length >= 1)
})
