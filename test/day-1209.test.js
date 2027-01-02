import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// 2026-12-09 daily pass: rank reasons for the six already-indexable tools ranked 31 to 80, the
// methodology copy that lists them, Dec 9 price re-check facts, and no indexing change.
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const app = (await import('../src/index.js')).default
async function get(path) {
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const NEW = ['qwen-code', 'junie', 'acrobat-ai-assistant', 'consensus', 'canva', 'adobe-express']
const NOINDEX = '<meta name="robots" content="noindex, follow"/>'

test('rank reasons below the top 30 only on pages that were already indexable', async () => {
  const below = tools.filter((t) => t.rankReason && t.rank > 30).map((t) => t.slug).sort()
  assert.deepEqual(below, [...NEW].sort())
  const meth = (await get('/methodology')).html
  for (const s of NEW) {
    const t = by[s]
    assert.ok(t.rank > 30 && t.rank <= 80, s)
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200)
    assert.ok(!html.includes(NOINDEX), s)
    assert.ok(html.includes(`<strong>Why #${t.rank} overall:</strong> ${esc(t.rankReason)}`), s)
    assert.ok(meth.includes(esc(t.rankReason)), s)
    assert.equal(t.affiliate, false)
  }
  assert.ok(meth.includes('Why these 36 tools sit where they do'))
  assert.ok(!meth.includes('first 36 ranks'))
})

test('sitemap is unchanged at 112 URLs and still has no dates in titles', async () => {
  const xml = (await get('/sitemap.xml')).html
  // 2026-12-11: 113, the only addition is the VEED price-change permalink (/price-changes/veed-2026-12-11).
  // 2026-12-14: 114, plus the CodeRabbit price-change permalink (/price-changes/coderabbit-2026-12-07).
  // 2026-12-14: 113, /tool/relevance-ai left the sitemap when Relevance AI was removed (it 301s to /best/ai-agent-builder).
  assert.equal((xml.match(/<loc>/g) || []).length, 113)
  for (const s of NEW) assert.ok(xml.includes(`/tool/${s}<`), s)
  assert.ok((await get('/tool/wix-studio-two')).html.includes(NOINDEX))
})

test('Dec 9 price re-check facts', () => {
  for (const s of ['vapi', 'recraft', 'stable-diffusion', 'writer', 'paperpal', 'quillbot', 'lumo-desktop', 'mintlify-autopilot', 'voiceflow']) {
    assert.equal(by[s].priceChecked, s === 'lumo-desktop' ? '2027-01-02' : '2026-12-09', s)
    assert.ok(by[s].pricingUrl, s)
  }
  assert.equal(by.paperpal.priceFrom, 'from $25/mo')
  assert.equal(by.paperpal.freeTier, true)
  assert.equal(by.quillbot.priceFrom, 'from $8.33/mo')
  assert.equal(by['lumo-desktop'].priceFrom, 'from $12.99/mo')
  assert.equal(by['mintlify-autopilot'].priceFrom, 'from $150/mo')
  assert.match(by['mintlify-autopilot'].pricingNote, /250 credits/)
  assert.doesNotMatch(by.junie.tagline, /stops Dec 3/)
  assert.equal(tools.length, 266)
  assert.ok(tools.filter((t) => t.priceChecked && t.pricingUrl).length >= 181) // 182 on 2026-12-12
  assert.equal(/[\u2013\u2014]/.test(JSON.stringify(tools)), false)
})

test('Search Console title rewrites: no dates, facts match the listing, snippets fit', async () => {
  const DATE_IN_TITLE = /\b20\d\d\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b/
  const want = {
    deepgram: ['$200 free credit', '$0.0043 per minute', '$0.0048 per minute', '$4,000 a year'],
    'inkling-2-small': ['$0.30 per 1M input tokens', '$1.00 per 1M output', '$1.50 per 1M training tokens'],
    dia: ['free with no AI features', '$10 a month', '$100 a month', '14-day trial'],
    zed: ['$0 with your own API keys', '$10 per month with $5 of tokens', '$30 per seat per month'],
    vapi: ['$0.05 a minute', '$0.08 to $0.13 a minute'],
  }
  for (const [s, facts] of Object.entries(want)) {
    for (const f of facts) assert.ok(by[s].pricingNote.includes(f), `${s}: ${f}`)
    assert.ok(by[s].priceChecked >= '2026-12-06', s)
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200)
    const title = /<title>([^<]*)<\/title>/.exec(html)[1]
    const desc = /<meta name="description" content="([^"]*)"/.exec(html)[1]
    assert.ok(!DATE_IN_TITLE.test(title), title)
    assert.ok(title.endsWith(' | BuildStack') && title.length <= 85, title)
    assert.ok(desc.length >= 100 && desc.length <= 175, `${s} ${desc.length}`)
    assert.ok(!/[\u2013\u2014]/.test(title + desc), s)
    assert.ok(!html.includes(NOINDEX), s)
  }
})
