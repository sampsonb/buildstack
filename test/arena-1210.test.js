import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// 2026-12-10: Arena Multimodal Index (launched Dec 9, 2026) facts on existing listings, and the
// Muse Ember 1.1 refresh. No rank, title, tagline, or indexing change.
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const app = (await import('../src/index.js')).default
async function get(path) {
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const CHANGED = ['claude', 'chatgpt', 'gemini', 'gemini-4-neon', 'gpt-6-1-terra', 'gpt-6-2-astra-sol', 'muse-ember', 'muse-wonder', 'minimax-m4']

test('Arena Multimodal Index lines, with Arena numbers', () => {
  for (const s of CHANGED) {
    assert.match(by[s].description, /Arena's Multimodal Index, launched December 9, 2026/, s)
    assert.equal(by[s].updated, ['gemini', 'claude'].includes(s) ? '2026-12-17' : s === 'muse-ember' ? '2026-12-16' : s === 'chatgpt' ? '2026-12-15' : s === 'gpt-6-2-astra-sol' ? '2026-12-13' : '2026-12-10', s) // 2026-12-13: GPT-6.3 Astra; 2026-12-15: Skydive, Gemini agent, Claude widgets
  }
  assert.match(by.claude.description, /Claude Fable 5\.2 \(Max\) is first with a score of 1,449, 71 points ahead/)
  assert.match(by['gpt-6-1-terra'].description, /tenth with 1,250.*\$1\.35 per task/)
  assert.match(by.gemini.description, /Gemini 4 Carbon \(High\) is third with 1,323 at a median \$3\.67/)
  assert.match(by['minimax-m4'].description, /fourteenth with 1,222 at a median \$1\.10/)
  assert.match(by['muse-ember'].description, /1,126 at a median \$0\.03/)
  assert.ok(by.claude.rankReason.length <= 170)
  assert.equal(by['meta-ai'].description.includes('Arena'), false)
  assert.equal(by['claude-code'].description.includes('Arena'), false)
})

test('ranks unchanged, no new rank reasons on noindex pages', () => {
  const ranks = { claude: 2, chatgpt: 3, gemini: 4, 'claude-code': 12, 'meta-ai': 18, 'muse-wonder': 59, 'muse-ember': 60, 'gemini-4-neon': 133, 'gpt-6-2-astra-sol': 161, 'gpt-6-1-terra': 162, 'minimax-m4': 165 }
  for (const [s, r] of Object.entries(ranks)) assert.equal(by[s].rank, r, s)
  for (const s of ['gemini-4-neon', 'gpt-6-1-terra', 'gpt-6-2-astra-sol', 'muse-ember', 'muse-wonder', 'minimax-m4']) assert.equal(by[s].rankReason, undefined, s)
})

test('Muse Ember 1.1 price', () => {
  assert.equal(by['muse-ember'].priceFrom, 'API from $0.07/1M in')
  assert.match(by['muse-ember'].pricingNote, /\$0\.07 per million input tokens, \$0\.002 per million cached input tokens, and \$0\.35 per million output tokens/)
  assert.doesNotMatch(by['muse-ember'].description, /muse-ember-1\.0/)
})

test('pages render, indexing as before, no em dash', async () => {
  for (const s of CHANGED) {
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.ok(html.includes("Arena&#39;s Multimodal Index") || html.includes("Arena's Multimodal Index"), s)
    assert.ok(!html.includes('\u2014'), s)
    const noindex = /<meta name="robots" content="[^"]*noindex/.test(html)
    assert.equal(noindex, !['claude', 'chatgpt', 'gemini'].includes(s), s)
  }
  const sm = (await get('/sitemap.xml')).html
  assert.equal((sm.match(/<loc>/g) || []).length, 113) // 2026-12-11: plus the VEED price-change permalink; 2026-12-14: plus the CodeRabbit one, minus /tool/relevance-ai (removed)
})
