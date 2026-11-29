import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}

test('Nov 29 research coverage adds are checked, honest, and never read affiliate', () => {
  assert.equal(by.kagi.rank, by['acrobat-ai-assistant'].rank + 1)
  assert.equal(by.humata.rank, by.chatpdf.rank + 1)
  assert.equal(by['connected-papers'].rank, by.litmaps.rank + 1)
  for (const s of ['kagi', 'humata', 'connected-papers']) {
    assert.equal(by[s].category, 'research', s)
    assert.equal(by[s].added, '2026-11-29', s)
    assert.equal(by[s].priceChecked, '2026-11-29', s)
    assert.ok(by[s].pricingUrl.startsWith('https://'), s)
    assert.equal(by[s].affiliate, false, s)
    assert.equal(by[s].featured, false, s)
  }
  assert.equal(by.kagi.freePlan, false)
  assert.equal(by.humata.freePlan, true)
  assert.equal(by['connected-papers'].freePlan, true)
})

test('vs pages carry the price-alert signup and RSS link', async () => {
  const { status, html } = await get('/vs/otter-vs-fireflies')
  assert.equal(status, 200)
  assert.match(html, /data-source="vs-otter-vs-fireflies"/)
  assert.match(html, /<a href="\/price-changes\/rss.xml">RSS feed<\/a>/)
  assert.doesNotMatch(html, /\u2014/)
})

test('new research tools render pricing-answer tool pages', async () => {
  for (const s of ['kagi', 'humata', 'connected-papers']) {
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.doesNotMatch(html, /\u2014/, s)
  }
})
