import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8')
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const linked = tools.filter((t) => t.pricingUrl)
const latest = linked.map((t) => t.priceChecked).filter(Boolean).sort().at(-1)
const pages = linked.filter((t) => t.priceChecked === latest).length
const checked = linked.filter((t) => t.priceChecked).length

test('Nov 30 video coverage adds are checked, honest, and never read affiliate', () => {
  assert.equal(by.colossyan.rank, by['d-id'].rank + 1)
  assert.equal(by.kapwing.rank, by.veed.rank + 1)
  assert.equal(by.vyond.rank, by.pictory.rank + 1)
  for (const s of ['colossyan', 'kapwing', 'vyond']) {
    assert.equal(by[s].category, 'video', s)
    assert.equal(by[s].added, '2026-11-30', s)
    assert.equal(by[s].priceChecked, '2026-11-30', s)
    assert.ok(by[s].pricingUrl.startsWith('https://'), s)
    assert.equal(by[s].affiliate, false, s)
    assert.equal(by[s].featured, false, s)
  }
  assert.equal(by.colossyan.freePlan, true)
  assert.equal(by.kapwing.freePlan, true)
  assert.equal(by.vyond.freePlan, false)
})

test('price re-check summary is generated from tools.json, not hardcoded', async () => {
  assert.doesNotMatch(src, /PRICE_RECHECK = \{ date: '/)
  const log = (await get('/price-changes')).html
  const d = new Date(latest + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  assert.ok(log.includes(`Latest price check: ${d}`), d)
  assert.ok(log.includes(`matched the prices in our notes with ${pages} official pricing pages, and ${checked} of ${tools.length} listings now have a checked price`))
  assert.doesNotMatch(log, /Last full re-check/)
  const llms = (await get('/llms.txt')).html
  assert.ok(llms.includes(`latest price check: ${latest}, ${pages} official pricing pages matched that day; ${checked} of ${tools.length} listings have a checked price`))
  const full = (await get('/llms-full.txt')).html
  assert.ok(full.includes(`Latest price check: ${pages} official pricing pages matched on ${latest}; ${checked} of ${tools.length} listings have a checked price.`))
  for (const h of [log, llms, full]) assert.doesNotMatch(h, /[\u2013\u2014]/)
})

test('new video tools render pricing-answer tool pages', async () => {
  for (const s of ['colossyan', 'kapwing', 'vyond']) {
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.doesNotMatch(html, /\u2014/, s)
  }
})
