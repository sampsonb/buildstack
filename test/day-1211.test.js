import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// 2026-12-11 daily pass: price re-check facts, VEED yearly price change logged, and hand-written
// "How to choose" lines on the five indexable vs pages (free-plan sentence from tools.json).
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const app = (await import('../src/index.js')).default
async function get(path) {
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const KEPT = ['/vs/otter-vs-fireflies', '/vs/lovable-vs-bolt', '/vs/cursor-vs-windsurf', '/vs/runway-vs-kling', '/vs/midjourney-vs-ideogram']

test('Dec 11 price checks', () => {
  for (const s of ['vyond', 'luma-dream-machine', 'humata', 'getimg', 'rytr', 'elicit', 'liner', 'anara', 'veed', 'fish-audio-drama-3', 'n8n', 'hemingway-editor', 'julius']) {
    assert.equal(by[s].priceChecked, s === 'fish-audio-drama-3' ? '2026-12-15' : '2026-12-11', s) // Dec 15 re-check
    assert.match(by[s].pricingUrl, /^https:\/\//, s)
  }
  assert.equal(by.veed.priceFrom, 'from $13/mo')
  assert.match(by.veed.pricingNote, /Creator is \$13 per user/)
  assert.match(by.veed.pricingNote, /Pro is \$23 per user a month billed yearly \(30,000 credits a year\)/)
  assert.match(by['fish-audio-drama-3'].pricingNote, /Max at \$999 a month/)
  assert.doesNotMatch(by['fish-audio-drama-3'].pricingNote, /\$11 billed yearly/)
  assert.match(by.n8n.pricingNote, /US visitors see \$20, \$50, and \$800/)
  assert.doesNotMatch(by['hemingway-editor'].pricingNote, /sale/)
  assert.match(by.julius.pricingNote, /Pro is \$45 a month, or \$37 billed annually/)
  assert.equal(tools.length, 266)
  assert.ok(tools.filter((t) => t.priceChecked && t.pricingUrl).length >= 181) // 182 on 2026-12-12
  assert.equal(/[\u2013\u2014]/.test(JSON.stringify(tools)), false)
})

test('VEED Dec 11 change is on the log, its permalink, and the tool page', async () => {
  const log = await get('/price-changes')
  assert.match(log.html, /href="\/price-changes\/veed-2026-12-11"/)
  const perm = await get('/price-changes/veed-2026-12-11')
  assert.equal(perm.status, 200)
  assert.match(perm.html, /Creator \$12 and Pro \$22 per user a month billed yearly/)
  assert.match(perm.html, /Creator \$13 and Pro \$23 per user a month billed yearly/)
  assert.match(perm.html, /https:\/\/www\.veed\.io\/pricing/)
  const tool = await get('/tool/veed')
  assert.match(tool.html, /Price change logged <a href="\/price-changes\/veed-2026-12-11">/)
  assert.equal(/[\u2014]/.test(perm.html + tool.html + log.html), false)
})

test('kept vs pages: How to choose line, free-plan sentence from tools.json, robots and title unchanged', async () => {
  for (const p of KEPT) {
    const { status, html } = await get(p)
    assert.equal(status, 200, p)
    assert.match(html, /<p class="vs-choose"><strong>How to choose:<\/strong> Pick /, p)
    assert.doesNotMatch(html, /<meta name="robots"/, p)
    assert.doesNotMatch(html.match(/<title>([^<]+)<\/title>/)[1], /20\d\d/, p)
    assert.equal(html.includes('\u2014'), false, p)
    // 2026-12-12: Runway's price check moved runway-vs-kling to Dec 12.
    // 2026-12-13: Lovable and Bolt price checks moved lovable-vs-bolt to Dec 13.
    // 2026-12-17: Runway's price check moved runway-vs-kling to Dec 17.
    assert.match(html, /Last updated: Dec 1[1-8], 2026/, p)
  }
  const rk = (await get('/vs/runway-vs-kling')).html
  const free = (s) => (typeof by[s].freePlan === 'boolean' ? by[s].freePlan : by[s].freeTier === true)
  if (free('kling') && !free('runway')) assert.match(rk, /Kling AI has a lasting free plan and Runway does not\./)
  const of = (await get('/vs/otter-vs-fireflies')).html
  if (free('otter') && free('fireflies')) assert.match(of, /Both have a free plan/)
  // Noindex vs pages get no How to choose line.
  const sm = (await get('/sitemap.xml')).html
  assert.equal((sm.match(/<loc>[^<]*\/vs\//g) || []).length, 5)
})
