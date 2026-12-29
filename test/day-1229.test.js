import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const app = (await import('../src/index.js')).default

test('Dec 29 pricing index has an answer-first summary and a dated table from tools.json', async () => {
  const res = await app.request('http://local/pricing')
  assert.equal(res.status, 200)
  const html = await res.text()
  const checked = tools.filter((t) => t.priceChecked && t.pricingUrl)
  const free = checked.filter((t) => typeof t.freePlan === 'boolean' ? t.freePlan : t.freeTier === true)
  assert.ok(html.includes(free.length + ' of the ' + checked.length + ' tools with checked prices have a free plan.'))
  const hero = html.match(/<section class="hero">[\s\S]*?<\/section>/)[0]
  assert.ok(hero.includes('official pricing'))
  assert.ok(html.includes('id="pricing-by-category"'))
  assert.ok(html.includes('Price checked'))
  assert.ok(!html.includes(String.fromCharCode(0x2014)))
})

test('Dec 29 price changes have permalinks and first-seen dates', async () => {
  for (const [id, source] of [
    ['captions-2026-12-29', 'https://www.captions.ai/pricing'],
    ['creatify-2026-12-29', 'https://creatify.ai/pricing'],
    ['greptile-2026-12-28', 'https://www.greptile.com/pricing'],
  ]) {
    const res = await app.request('http://local/price-changes/' + id)
    assert.equal(res.status, 200, id)
    const html = await res.text()
    assert.ok(html.includes(source), id)
    assert.ok(html.includes('First seen'), id)
  }
})
