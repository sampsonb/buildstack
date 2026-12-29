import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const ADDS = ['botpress', 'flowise', 'browser-use', 'molmoweb-2', 'gemini-4-live', 'ltx-2-5', 'real-esrgan']

test('Dec 3 adds are placed honestly, never read affiliate, and checked only where the official page matched', () => {
  assert.equal(by.botpress.rank, by.voiceflow.rank + 1)
  assert.equal(by.flowise.rank, by.crewai.rank + 1)
  assert.equal(by['browser-use'].rank, by.flowise.rank + 1)
  assert.equal(by['molmoweb-2'].rank, by['local-code'].rank + 1)
  assert.equal(by['gemini-4-live'].rank, by['mistral-voxtral-3'].rank + 1)
  assert.equal(by['ltx-2-5'].rank, by['wan-2-2'].rank + 1)
  assert.equal(by['real-esrgan'].rank, by['topaz-labs'].rank + 1)
  for (const s of ADDS) {
    const t = by[s]
    assert.equal(t.added, '2026-12-03', s)
    assert.equal(t.affiliate, false, s)
    assert.equal(t.featured, false, s)
    assert.ok(t.url.startsWith('https://'), s)
    if (t.priceChecked) assert.ok(t.pricingUrl && t.pricingUrl.startsWith('https://'), s)
  }
  for (const s of ['molmoweb-2', 'ltx-2-5', 'real-esrgan']) assert.equal(by[s].priceChecked, null, s)
})

test('Captions Max price change is in tools.json and logged with a permalink and official source', async () => {
  assert.equal(by.captions.priceFrom, 'from $29.99/mo')
  assert.ok(by.captions.pricingNote.includes('$29.99'))
  assert.ok(by.captions.priceChecked >= '2026-12-03')
  const p = await get('/price-changes/captions-2026-11-30')
  assert.equal(p.status, 200)
  assert.ok(p.html.includes('$24.99 a month'))
  assert.ok(p.html.includes('$29.99 a month'))
  assert.ok(p.html.includes('https://www.captions.ai/pricing'))
  const m = await get('/price-changes/2026-11')
  assert.ok(m.html.includes('/price-changes/captions-2026-11-30'))
  const rss = await get('/price-changes/rss.xml')
  assert.ok(rss.html.includes('captions-2026-11-30'))
})

test('tool pages show the latest logged price change under the price answer, and only when one exists', async () => {
  const c = await get('/tool/captions')
  const lead = c.html.match(/<div class="price-lead">([\s\S]*?)<\/div>/)[1]
  assert.ok(lead.includes('Price change logged <a href="/price-changes/captions-2026-12-29">Dec 29, 2026</a>'))
  assert.ok(lead.includes('no AI credits'))
  const previous = await get('/price-changes/captions-2026-11-30')
  assert.equal(previous.status, 200)
  assert.ok(previous.html.includes('$24.99 a month'))
  assert.ok(lead.indexOf('Starting price') < lead.indexOf('Official pricing page'))
  assert.ok(lead.indexOf('Official pricing page') < lead.indexOf('Price change logged'))
  const h = await get('/tool/higgsfield')
  assert.ok(h.html.includes('href="/price-changes/higgsfield-2026-11-28">Nov 28, 2026</a>'))
  const b = await get('/tool/botpress')
  assert.equal(b.status, 200)
  assert.ok(!b.html.includes('price-change-lead'))
  for (const s of ADDS.concat(['captions'])) {
    const r = await get(`/tool/${s}`)
    assert.equal(r.status, 200, s)
    assert.ok(!/\u2014/.test(r.html), s)
    assert.ok(!r.html.includes('Featured'), s)
  }
})
