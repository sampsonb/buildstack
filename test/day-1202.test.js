import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }
import { rankTools, topShown } from '../src/search.js'
import { upcomingOffers, promoDates as srcPromoDates } from '../src/promo-dates.js'
import { promoDates } from '../scripts/promo-dates.mjs'

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const ADDS = ['hemingway-editor', 'rytr', 'writer', 'comfyui', 'wan-2-2', 'amazon-ergo', 'fish-audio-s3-pro']

test('Dec 2 adds are placed honestly, never read affiliate, and checked only where the official page matched', () => {
  assert.equal(by['hemingway-editor'].rank, by.writesonic.rank + 1)
  assert.equal(by.rytr.rank, by['hemingway-editor'].rank + 1)
  assert.equal(by.writer.rank, by.rytr.rank + 1)
  assert.equal(by.comfyui.rank, by['stable-diffusion'].rank + 1)
  assert.equal(by['wan-2-2'].rank, by['magi-2'].rank + 1)
  assert.equal(by['amazon-ergo'].rank, by['mistral-large-4'].rank + 1)
  assert.equal(by['fish-audio-s3-pro'].rank, by['fish-audio-drama-3'].rank + 1)
  for (const s of ADDS) {
    const t = by[s]
    assert.equal(t.added, '2026-12-02', s)
    assert.equal(t.affiliate, false, s)
    assert.equal(t.featured, false, s)
    assert.ok(t.url.startsWith('https://'), s)
    assert.ok(!t.bestFor.join(' ').toLowerCase().includes('writing'), s)
    assert.ok(t.rank > 30, s)
  }
  for (const s of ['hemingway-editor', 'rytr', 'comfyui', 'fish-audio-s3-pro']) assert.ok(by[s].priceChecked >= '2026-12-02', s)
  for (const s of ['wan-2-2', 'amazon-ergo']) assert.equal(by[s].priceChecked, null, s)
  assert.ok(by.writer.priceChecked >= '2026-12-09')
  assert.equal(by.writer.priceFrom, 'See pricing')
  assert.match(by['amazon-ergo'].pricingNote, /\$1 per 1M input tokens, \$0\.03 cached input, and \$3 per 1M output/)
  assert.match(by['fish-audio-s3-pro'].pricingNote, /\$15 per 1M UTF-8 bytes/)
  assert.match(by.rytr.pricingNote, /Personal \$19 a month .*Pro \$49 a month .*the \$9 Lite writing plan is no longer offered/)
  assert.match(by['hemingway-editor'].pricingNote, /\$25 a month or \$100 a year \(\$8\.33 a month\)/)
  assert.ok(by.n8n.priceChecked >= '2026-12-02')
  assert.match(by.n8n.pricingNote, /20 euros and Pro 50 euros/)
})

test('a cheap short-text writer does not take a blog post slot', () => {
  for (const q of ['ai for writing blog posts', 'blog post', 'write blog posts']) {
    const top = topShown(rankTools(tools, q), 3).map((t) => t.slug)
    assert.ok(!top.includes('rytr'), `${q}: ${top.join(', ')}`)
  }
  assert.ok(topShown(rankTools(tools, 'readability'), 3).some((t) => t.slug === 'hemingway-editor'))
})

test('offers with an end date come from tools.json, soonest first, and drop once they end', async () => {
  const rows = upcomingOffers(tools, '2026-12-02')
  assert.ok(rows.length >= 1)
  assert.deepEqual(rows.map((r) => r.date), [...rows.map((r) => r.date)].sort())
  for (const r of rows) {
    assert.ok(r.date >= '2026-12-02')
    assert.ok(r.t.pricingNote.includes(r.clause), r.t.slug)
    assert.equal(srcPromoDates(r.clause).some((p) => p.date === r.date), true, r.t.slug)
  }
  // Dec 15: the Fish Audio Drama 3 launch price ended, so its note no longer carries an offer clause.
  assert.ok(!rows.some((r) => r.t.slug === 'fish-audio-drama-3'))
  assert.ok(!upcomingOffers(tools, '2026-12-15').some((r) => r.t.slug === 'fish-audio-drama-3'))
  assert.equal(promoDates, srcPromoDates)
  const page = await get('/price-changes')
  assert.equal(page.status, 200)
  const live = upcomingOffers(tools, new Date().toISOString().slice(0, 10))
  assert.equal(/<h2>Offers with an end date<\/h2>/.test(page.html), live.length > 0)
  for (const r of live) assert.ok(page.html.includes(`<a href="/tool/${r.t.slug}">${r.t.name}</a>`), r.t.slug)
  assert.ok(!/[\u2013\u2014]/.test(page.html))
})

test('Dec 2 tool pages render without em dashes and carry pricing-intent titles when checked', async () => {
  for (const s of ADDS) {
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.ok(!html.includes('\u2014'), s)
  }
  const rytr = (await get('/tool/rytr')).html
  assert.match(rytr, /<title>[^<]*Rytr pricing: free plan, from \$19\/mo \| BuildStack<\/title>/)
})
