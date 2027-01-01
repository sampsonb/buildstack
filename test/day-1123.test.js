import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}

test('voice adds: Read AI, Rev, Cartesia are checked, honest and in voice', () => {
  for (const s of ['read-ai', 'rev', 'cartesia']) {
    const t = by[s]
    assert.ok(t, s)
    assert.equal(t.category, 'voice')
    assert.ok(t.priceChecked >= '2026-11-23', s)
    assert.match(t.pricingUrl, /^https:\/\//)
    assert.equal(t.affiliate, false)
  }
  assert.equal(by['read-ai'].rank, by.tldv.rank + 1)
  assert.equal(by.rev.rank, by.notta.rank + 1)
  assert.equal(by.speechmatics.rank, by.deepgram.rank + 1)
  assert.equal(by.cartesia.rank, by.speechmatics.rank + 1)
})

test('Netlify: coding, after Junie (still rolling out), free plan, checked prices', () => {
  const t = by.netlify
  assert.ok(t)
  assert.equal(t.category, 'coding')
  assert.equal(t.rank, by.junie.rank + 1)
  assert.equal(t.freeTier, true)
  assert.equal(t.pricingUrl, 'https://www.netlify.com/pricing/')
  assert.match(t.pricingNote, /Personal \$9 a month .*Pro \$20 a month/)
})

test('price corrections: Topaz Studio yearly and OpenBot for Business', () => {
  // 2026-12-08: the limited-time sale ended; regular prices are back (Studio $79 a month or $499 a year).
  assert.match(by['topaz-labs'].pricingNote, /Studio with every app is \$79 a month or \$499 a year/)
  assert.ok(!by['topaz-labs'].pricingNote.includes('$399'))
  // 2026-12-30: OpenBot now lists $5 for the first 5 active users and up to $29 for added users.
  assert.match(by.openbot.pricingNote, /\$5 per active user a month for the first 5 active users/)
  assert.match(by.openbot.pricingNote, /up to \$29 per added user a month/)
})

test('vs pages with a smaller tool lead with a dated price table', async () => {
  const { status, html } = await get('/vs/otter-vs-fireflies')
  assert.equal(status, 200)
  const d = by.otter.priceChecked < by.fireflies.priceChecked ? by.otter.priceChecked : by.fireflies.priceChecked
  assert.match(html, /<title>Otter\.ai vs Fireflies\.ai Pricing: Free Plans, Starting Prices \| BuildStack<\/title>/)
  assert.ok(html.indexOf('id="prices"') > 0)
  assert.ok(html.indexOf('id="prices"') < html.indexOf('at a glance'))
  assert.ok(html.includes(by.otter.pricingUrl) && html.includes(by.fireflies.pricingUrl))
  assert.ok(html.includes(by.otter.priceFrom) && html.includes(by.fireflies.priceFrom))
  assert.ok(d)
  assert.ok(!html.includes('\u2014'))
})

test('runway-vs-kling earns the dated title once Kling is checked (Nov 28)', async () => {
  const { html } = await get('/vs/runway-vs-kling')
  assert.ok(html.includes('id="prices"'))
  assert.ok(!html.includes('Not yet checked'))
  assert.match(html, /<title>Runway vs Kling[^<]* Pricing: Free Plans, Starting Prices \| BuildStack<\/title>/)
})

test('giant vs giant pages have no price table', async () => {
  const { html } = await get('/vs/chatgpt-vs-claude')
  assert.ok(!html.includes('id="prices"'))
})

test('Granola note: older notes stored, Business billed monthly, Enterprise from $35', async () => {
  const t = by.granola
  assert.ok(t.priceChecked >= '2026-11-23')
  assert.equal(t.updated, '2026-11-23')
  assert.equal(t.priceFrom, 'Free')
  assert.equal(t.freeTier, true)
  assert.equal(t.pricingUrl, 'https://www.granola.ai/pricing')
  assert.match(t.pricingNote, /older notes are stored, not deleted/)
  assert.match(t.pricingNote, /Business is \$14 per user a month, billed monthly/)
  assert.match(t.pricingNote, /Enterprise starts from \$35 per user a month/)
  assert.match(t.pricingNote, /billed monthly or annually/)
  assert.match(t.pricingNote, /No plan has a daily transcription limit/)
  assert.equal(/[\u2013\u2014]/.test(`${t.pricingNote} ${t.watchOut}`), false)
  const { status, html } = await get('/tool/granola')
  assert.equal(status, 200)
  assert.ok(html.includes('older notes are stored, not deleted'))
  assert.ok(html.includes('Enterprise starts from $35 per user a month'))
  assert.ok(html.includes('billed monthly'))
  assert.equal(html.includes('\u2014'), false)
})

test('price re-check of Nov 26 is reflected on the log', async () => {
  const { html } = await get('/price-changes')
  assert.match(html, /Latest price check: (Nov|Dec|Jan) \d{1,2}, (2026|2027)/)
})
