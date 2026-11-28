import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}

test('Nov 28 images coverage adds are checked, honest, and never read affiliate', () => {
  assert.equal(by.openart.rank, by.getimg.rank + 1)
  assert.equal(by.pixlr.rank, by.picsart.rank + 1)
  for (const s of ['openart', 'pixlr']) {
    assert.equal(by[s].category, 'images', s)
    assert.equal(by[s].added, '2026-11-28', s)
    assert.equal(by[s].priceChecked, '2026-11-28', s)
    assert.ok(by[s].pricingUrl.startsWith('https://'), s)
    assert.equal(by[s].affiliate, false, s)
    assert.equal(by[s].featured, false, s)
    assert.ok(by[s].rank > 30, s)
  }
  assert.equal(by.openart.freePlan, false)
  assert.equal(by.pixlr.freePlan, true)
})

test('Higgsfield price change is logged with a permalink and the new prices on the tool', async () => {
  assert.equal(by.higgsfield.priceFrom, 'from $19/mo')
  assert.equal(by.higgsfield.priceChecked, '2026-11-28')
  const log = await get('/price-changes')
  assert.ok(log.html.includes('href="/price-changes/higgsfield-2026-11-28"'))
  const p = await get('/price-changes/higgsfield-2026-11-28')
  assert.equal(p.status, 200)
  assert.ok(p.html.includes('Starter $15 a month with 200 credits; Plus $49 a month with 1,000 credits'))
  assert.ok(p.html.includes('Starter $19 a month with 270 credits; Plus $59 a month with 1,200 credits'))
  assert.ok(p.html.includes('href="https://higgsfield.ai/pricing"'))
  assert.ok(!p.html.includes('\u2014'))
  const rss = await get('/price-changes/rss.xml')
  assert.ok(rss.html.includes('higgsfield-2026-11-28'))
  const tool = await get('/tool/higgsfield')
  assert.ok(tool.html.includes('href="/price-changes/higgsfield-2026-11-28"'))
})

test('price lists and vs price tables link a tool\'s logged price change', async () => {
  const list = await get('/pricing/free-ai-video-tools')
  assert.ok(list.html.includes('/tool/higgsfield'), 'higgsfield is on the free video list')
  assert.ok(list.html.includes('<a class="muted" style="font-size:.85rem" href="/price-changes/higgsfield-2026-11-28">Price change logged Nov 28, 2026</a>'))
  const vs = await get('/vs/runway-vs-kling')
  assert.ok(!vs.html.includes('Price change logged'), 'no link when neither tool has a logged change')
})

test('Kling note uses the official regular prices and names the launch offer', () => {
  assert.equal(by.kling.priceChecked, '2026-11-28')
  assert.equal(by.kling.priceFrom, 'from $10/mo')
  assert.ok(by.kling.pricingNote.includes('$120 a year'))
  assert.ok(by.kling.pricingNote.includes('50% off the first year'))
})
