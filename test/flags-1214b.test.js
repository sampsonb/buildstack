import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import app from '../src/index.js'
import { buildToolsIndex, matchTool, detectFlags, buildHeatmap } from '../leaderboard/src/core.js'
import { compactTools } from '../leaderboard/src/sources.js'

// 2026-12-14: resolve the first 13 release flags without adding tools or pages (SEO freeze to 2027-01-20).
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const ix = buildToolsIndex(compactTools(tools))
const get = async (p) => app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })

test('MAI Code 2.1 is on the existing listing, with no new tool, title, tagline or price claim', async () => {
  const t = by['mai-code-2']
  assert.equal(t.name, 'MAI Code 2')
  assert.equal(t.rank, 139)
  assert.equal(t.updated, '2026-12-14')
  assert.equal(t.tagline, "Microsoft AI's coding models for everyday enterprise work, available in GitHub Copilot")
  assert.match(t.description, /On December 10, 2026, Microsoft AI announced MAI Code 2\.1/)
  assert.match(t.description, /up 14 points from MAI Code 2/)
  assert.match(t.pricingNote, /has not published a price or a date for MAI Code 2\.1/)
  assert.equal(t.priceChecked, undefined)
  assert.equal(t.priceFrom, 'See pricing')
  assert.equal(tools.length, 266)
  assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(t)))
  const res = await get('/tool/mai-code-2')
  assert.equal(res.status, 200)
  const html = await res.text()
  assert.ok(html.includes('MAI Code 2.1'))
  assert.ok(/<meta name="robots" content="noindex, follow"/.test(html)) // unchanged: this listing is not indexed, so nothing goes to IndexNow
  assert.ok(!/\u2014/.test(html)) // the en dash in the empty Pricing source cell is a site-wide placeholder, not ours
  const title = html.match(/<title>([\s\S]*?)<\/title>/)[1]
  assert.doesNotMatch(title, /20\d\d|2\.1/)
  assert.ok(!html.includes('FAQPage'))
})

test('board names map to the listing we already have, and only older versions are treated as covered', () => {
  assert.equal(matchTool(ix, 'mai code 2.1').status, 'listed')
  assert.equal(matchTool(ix, 'gemini nano banana 3').status, 'listed')
  assert.equal(matchTool(ix, 'gemini nano banana 3').slug, 'nano-banana')
  for (const k of ['gemini nano banana 2.1', 'gemini 3.1 flash image']) {
    const m = matchTool(ix, k)
    assert.equal(m.status, 'listed-older', k)
    assert.equal(m.slug, 'nano-banana', k)
  }
  assert.equal(matchTool(ix, 'gemini nano banana 4').status, 'newer')
  assert.equal(matchTool(ix, 'gemini 3 pro').slug, 'gemini')
  assert.equal(matchTool(ix, 'gemini 3 pro').status, 'listed-older')
  assert.notEqual(matchTool(ix, 'gemini 5 pro').status, 'listed-older')
  assert.equal(matchTool(ix, 'muse spark 1.3').slug, 'meta-ai')
  assert.equal(matchTool(ix, 'muse spark 1.2').status, 'listed-older')
  assert.equal(matchTool(ix, 'muse spark 2').status, 'unlisted')
  assert.equal(matchTool(ix, 'claude sonnet 5.5').slug, 'claude')
  // 2026-12-21: the Claude listing now names Sonnet 5.6, so a Sonnet 6 board entry reads as a newer version of a listed model.
  assert.equal(matchTool(ix, 'claude sonnet 6').status, 'newer')
  assert.equal(matchTool(ix, 'claude sonnet 6').slug, 'claude')
})

test('models we truly do not list still raise flags', () => {
  // 2026-12-17: Muse Image 2 is now named on the existing Meta listings, so it no longer flags as unlisted.
  assert.equal(matchTool(ix, 'muse image 2').status, 'listed')
  for (const k of ['mimo 2.6 pro', 'reve 2.0', 'reve 2.1', 'grok imagine image 2.0']) assert.equal(matchTool(ix, k).status, 'unlisted', k)
  const rows = ['Reve 2.1', 'Gemini Nano Banana 3', 'Claude Sonnet 5.5', 'Muse Spark 1.3'].map((name, i) => ({ name, score: 1300 - i, org: null }))
  const heat = buildHeatmap([{ id: 'arena-text', label: 'T', area: 'writing', major: true, snapshot: { id: 1, fetched_at: 'x', published_date: null, source_url: 'u' }, rows }])
  const flags = detectFlags({ heat, toolsIndex: ix, majorBoards: ['arena-text'] })
  assert.deepEqual(flags.map((f) => f.flag_key), ['unlisted|reve 2.1'])
})

let DatabaseSync = null
try { ({ DatabaseSync } = await import('node:sqlite')) } catch {}

test('deferred flags stay deferred, close once the model is listed, and aliased flags resolve', { skip: !DatabaseSync }, async () => {
  const { recompute } = await import('../leaderboard/src/worker.js')
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync(new URL('../leaderboard/schema.sql', import.meta.url), 'utf8'))
  const db = {
    prepare(q) {
      const st = sql.prepare(q)
      let params = []
      const o = { bind(...p) { params = p; return o }, async run() { st.run(...params) }, async all() { return { results: st.all(...params) } }, async first() { return st.get(...params) ?? null } }
      return o
    },
    async batch(stmts) { for (const s of stmts) await s.run() }
  }
  const at = '2026-12-14T12:00:00.000Z'
  sql.prepare('INSERT INTO lb_meta (key, value, updated_at) VALUES (?, ?, ?)').run('tools', JSON.stringify({ fetched_at: at, source_url: 'u', tools: compactTools(tools) }), at)
  const rows = ['Reve 2.1', 'Gemini Nano Banana 3', 'Brand New 9'].map((name, i) => ({ name, score: 1300 - i, org: null }))
  sql.prepare("INSERT INTO lb_snapshots (board_id, source_url, fetched_at, content_hash, row_count, rows_json, diff_json, processed) VALUES ('arena-text-to-image', 'u', ?, 'h', 3, ?, '{}', 1)").run(at, JSON.stringify(rows))
  const ins = sql.prepare("INSERT INTO lb_flags (flag_key, type, model_key, model_name, board_id, first_seen_at, last_seen_at, status) VALUES (?, 'unlisted', ?, ?, 'arena-text-to-image', ?, ?, ?)")
  ins.run('unlisted|reve 2.1', 'reve 2.1', 'Reve 2.1', at, at, 'deferred')
  ins.run('unlisted|gemini nano banana 3', 'gemini nano banana 3', 'Gemini Nano Banana 3', at, at, 'open')
  ins.run('unlisted|elsewhere 1', 'elsewhere 1', 'Elsewhere 1', at, at, 'deferred')
  ins.run('unlisted|mai code 2.1', 'mai code 2.1', 'MAI-Code-2.1', at, at, 'deferred')
  for (let pass = 0; pass < 2; pass++) {
    const r = await recompute({ DB: db }, Date.parse(at) + 60000)
    assert.equal(r.recomputed, true)
    const st = Object.fromEntries(sql.prepare('SELECT flag_key, status, resolved_reason FROM lb_flags').all().map((x) => [x.flag_key, x]))
    assert.equal(st['unlisted|reve 2.1'].status, 'deferred')
    assert.equal(st['unlisted|gemini nano banana 3'].status, 'resolved')
    assert.match(st['unlisted|gemini nano banana 3'].resolved_reason, /nano-banana/)
    assert.equal(st['unlisted|elsewhere 1'].status, 'deferred')
    assert.equal(st['unlisted|mai code 2.1'].status, 'resolved')
    assert.equal(st['unlisted|brand new 9'].status, 'open')
  }
  const open = sql.prepare("SELECT flag_key FROM lb_flags WHERE status = 'open'").all().map((x) => x.flag_key)
  assert.deepEqual(open, ['unlisted|brand new 9'])
})
