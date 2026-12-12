import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// 2026-12-10 daily pass: price re-check facts, and the two-line price answer on giant tool pages
// that have a checked price (official link in the first two lines under the name). No indexing or
// title change for giants.
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const app = (await import('../src/index.js')).default
async function get(path) {
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const GIANTS = ['chatgpt', 'claude', 'gemini', 'github-copilot', 'microsoft-copilot', 'midjourney', 'perplexity', 'grok', 'meta-ai', 'cursor', 'elevenlabs', 'runway', 'nano-banana', 'chatgpt-images', 'openai-codex', 'claude-code', 'notebooklm', 'canva', 'notion-ai', 'deepl-translator']
const NOINDEX = '<meta name="robots" content="noindex, follow"/>'

test('Dec 10 price checks', () => {
  for (const s of ['nightcafe', 'base44', 'kudonovel', 'kling', 'udio', 'tldv']) {
    assert.equal(by[s].priceChecked, '2026-12-10', s)
    assert.match(by[s].pricingUrl, /^https:\/\//, s)
  }
  assert.equal(by.make.priceFrom, 'from $12/mo')
  assert.equal(by.make.priceChecked, undefined)
  assert.equal(by.leonardo.priceChecked, undefined)
  assert.match(by.kling.pricingNote, /December 10, 2026/)
  assert.doesNotMatch(by.kling.pricingNote, /November 28, 2026 new subscribers/)
  assert.match(by.udio.pricingNote, /\$24 a month billed annually/)
  assert.match(by.tldv.pricingNote, /\$18 and Business \$29/)
  assert.equal(tools.length, 267)
  assert.ok(tools.filter((t) => t.priceChecked && t.pricingUrl).length >= 181) // 182 on 2026-12-12
  assert.equal(/[\u2013\u2014]/.test(JSON.stringify(tools)), false)
})

test('giant pages: price answer with official link only when the price is checked; title and robots unchanged', async () => {
  for (const slug of GIANTS) {
    const t = by[slug]
    const { status, html } = await get(`/tool/${slug}`)
    assert.equal(status, 200, slug)
    const title = html.match(/<title>([^<]+)<\/title>/)[1]
    assert.ok(!/ pricing: /.test(title), slug)
    const lead = html.match(/<div class="price-lead">([\s\S]*?)<\/div>/)
    if (t.priceChecked && t.pricingUrl) {
      assert.ok(lead, slug)
      assert.ok(lead[1].includes(`href="${t.pricingUrl}"`), slug)
      assert.ok(lead[1].includes('Free plan:') && lead[1].includes('Starting price:'), slug)
      const h1 = html.indexOf('<h1>'), pl = html.indexOf('class="price-lead"')
      assert.ok(h1 > 0 && pl > h1 && pl - h1 < 1500, slug)
    } else {
      assert.equal(lead, null, slug)
    }
    assert.equal(/\u2014/.test(html), false, slug)
  }
  assert.equal((await get('/tool/notion-ai')).html.includes(NOINDEX), true)
  assert.equal((await get('/tool/chatgpt')).html.includes(NOINDEX), false)
})
