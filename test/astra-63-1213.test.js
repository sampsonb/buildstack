import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// 2026-12-13: GPT-6.3 Astra (released Dec 11, 2026) facts on existing OpenAI listings. No new page,
// slug, rank, noindex, or sitemap change; the listing stays noindex and out of the sitemap.
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const app = (await import('../src/index.js')).default
async function get(path) {
  const res = await app.request('http://local' + path)
  return { status: res.status, html: await res.text() }
}

test('GPT-6.3 Astra listing facts', () => {
  const t = by['gpt-6-2-astra-sol']
  assert.equal(t.name, 'GPT-6.3 Astra and GPT-6.2 Sol')
  assert.equal(t.rank, 161)
  assert.equal(t.updated, '2026-12-13')
  assert.equal(t.url, 'https://openai.com/index/introducing-gpt-6-3-astra/')
  assert.match(t.description, /released on December 11, 2026/)
  assert.match(t.description, /gpt-6\.3-astra/)
  assert.match(t.description, /has not announced a 6\.3 version of Sol/)
  assert.match(t.pricingNote, /gpt-6\.3-astra, same price as GPT-6\.2 Astra\) \$8 per 1M input, \$40 per 1M output \(\$0\.40 cached input\)/)
  assert.match(t.pricingNote, /Sol \$2 per 1M input, \$10 per 1M output/)
  assert.equal(t.pricingUrl, 'https://developers.openai.com/api/docs/pricing')
  assert.equal(t.priceChecked, '2026-12-13')
})

test('other OpenAI listings mention 6.3 Astra, ranks unchanged', () => {
  assert.match(by.chatgpt.description, /On December 11, 2026, OpenAI released GPT-6\.3 Astra/)
  assert.match(by['chatgpt-work'].description, /runs GPT-6\.3 Astra/)
  assert.doesNotMatch(by['chatgpt-work'].description, /runs GPT-6\.2 Astra/)
  assert.match(by['openai-codex'].description, /0\.177\.3 \(December 11, 2026\) made GPT-6\.3 Astra the default model/)
  const ranks = { chatgpt: 3, 'chatgpt-work': 28, 'openai-codex': 13, 'gpt-6-2-astra-sol': 161 }
  for (const [s, r] of Object.entries(ranks)) assert.equal(by[s].rank, r, s)
  assert.equal(by['gpt-6-2-astra-sol'].rankReason, undefined)
})

test('listing stays noindex and out of the sitemap; no price-change page', async () => {
  const { status, html } = await get('/tool/gpt-6-2-astra-sol')
  assert.equal(status, 200)
  assert.match(html, /<meta name="robots" content="noindex, follow"\/>/)
  assert.match(html, /GPT-6\.3 Astra and GPT-6\.2 Sol/)
  assert.equal(html.includes('\u2014'), false)
  const sm = (await get('/sitemap.xml')).html
  assert.equal(sm.includes('gpt-6-2-astra-sol'), false)
  assert.equal((sm.match(/<loc>/g) || []).length, 113) // 2026-12-14: plus /price-changes/coderabbit-2026-12-07, minus /tool/relevance-ai (removed)
})

test('indexable pages keep titles and have no em dash', async () => {
  for (const s of ['chatgpt', 'openai-codex', 'chatgpt-work']) {
    const { status, html } = await get('/tool/' + s)
    assert.equal(status, 200, s)
    assert.equal(html.includes('\u2014'), false, s)
    assert.doesNotMatch(html.match(/<title>([^<]+)<\/title>/)[1], /20\d\d/, s)
  }
  assert.match((await get('/tool/chatgpt')).html, /GPT-6\.3 Astra/)
})
