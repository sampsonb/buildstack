import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

// 2026-12-06: weekly price-change signup and RSS on every category page (traffic plan item 1
// extension); research coverage (Liner, Anara, Paperguide); new release MAI Transcribe 2.5.
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}

test('every category page ends with the weekly price-change signup and the RSS link', async () => {
  for (const slug of ['agents', 'coding', 'images', 'research', 'video', 'voice', 'writing']) {
    const { status, html } = await get(`/category/${slug}`)
    assert.equal(status, 200, slug)
    assert.ok(html.includes(`data-source="category-${slug}"`), slug)
    assert.ok(html.includes(`id="nl-email-category-${slug}"`), slug)
    assert.ok(html.includes('href="/price-changes/rss.xml"'), slug)
    assert.ok(html.indexOf('id="newsletter"') > html.indexOf('class="rows catrows"'), slug)
    assert.equal(html.split('id="newsletter"').length, 2, slug)
    assert.ok(!/\u2014/.test(html), slug)
  }
})

test('Dec 6 adds are placed honestly, checked only where the official page matched, and never read affiliate', () => {
  assert.equal(by.liner.rank, by.sciground.rank + 1)
  assert.equal(by.anara.rank, by.liner.rank + 1)
  assert.equal(by.paperguide.rank, by.anara.rank + 1)
  assert.equal(by['mai-transcribe-2-5'].rank, by.cartesia.rank + 1)
  for (const s of ['liner', 'anara', 'paperguide']) {
    const t = by[s]
    assert.equal(t.category, 'research', s)
    assert.equal(t.priceChecked, '2026-12-06', s)
    assert.match(t.pricingUrl, /^https:\/\//, s)
    assert.equal(t.affiliate, false, s)
    assert.equal(t.featured, false, s)
    assert.equal(t.added, '2026-12-06', s)
  }
  const m = by['mai-transcribe-2-5']
  assert.equal(m.category, 'voice')
  assert.equal(m.type, 'api-model')
  assert.equal(m.pricingUrl, null)
  assert.equal(m.priceChecked, null)
  assert.match(m.pricingNote, /\$0\.10 per hour of audio/)
  assert.match(m.watchOut, /Microsoft's own claims/)
})

test('Dec 6 tool pages render without em dashes and checked adds carry pricing-intent titles', async () => {
  for (const s of ['liner', 'anara', 'paperguide', 'mai-transcribe-2-5']) {
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.ok(!/\u2014/.test(html), s)
  }
  const { html } = await get('/tool/liner')
  assert.match(html, /<title>Liner pricing: free plan, from \$14\.99\/mo \| BuildStack<\/title>/)
})
