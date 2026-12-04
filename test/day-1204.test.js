import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

// 2026-12-04: checked listings whose starting price is plain "Free" or "Pay as you go" get a concrete
// pricing title; coding coverage (Kilo Code, Greptile, Qodo), MiniMax M4, HunyuanVideo 1.5, ACE-Step 1.5.
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const title = (html) => decode(html.match(/<title>([^<]+)<\/title>/)[1])
const fmt = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

test('checked Free and Pay as you go starts name the answer in the title', async () => {
  assert.equal(title((await get('/tool/kilo-code')).html), `Kilo Code pricing: free plan, starts at $0, checked ${fmt(by['kilo-code'].priceChecked)} | BuildStack`)
  assert.equal(title((await get('/tool/browser-use')).html), `Browser Use pricing: free plan, pay as you go, checked ${fmt(by['browser-use'].priceChecked)} | BuildStack`)
  // Unchecked Free listings and giants are unchanged.
  const hv = title((await get('/tool/hunyuanvideo')).html)
  assert.equal(hv, 'HunyuanVideo 1.5 pricing: free plan, starting price, not yet checked | BuildStack')
  assert.equal(title((await get('/tool/notebooklm')).html), `${by.notebooklm.name}: ${by.notebooklm.tagline} | BuildStack`)
  for (const t of tools) {
    if (t.priceFrom !== 'Free' || !t.priceChecked || !t.pricingUrl) continue
    const { status, html } = await get(`/tool/${t.slug}`)
    assert.equal(status, 200, t.slug)
    assert.ok(!/\u2014/.test(html), t.slug)
  }
})

test('Dec 4 adds are placed honestly, checked only where the official page matched, and never read affiliate', () => {
  assert.equal(tools.length, 248)
  assert.equal(by['kilo-code'].rank, by.base44.rank + 1)
  assert.equal(by.greptile.rank, by['claude-ship'].rank + 1)
  assert.equal(by.qodo.rank, by.greptile.rank + 1)
  assert.equal(by['minimax-m4'].rank, by['tencent-hy4'].rank + 1)
  assert.equal(by.hunyuanvideo.rank, by['ltx-2-5'].rank + 1)
  assert.equal(by['ace-step'].rank, by.udio.rank + 1)
  for (const s of ['kilo-code', 'greptile', 'qodo', 'minimax-m4', 'hunyuanvideo', 'ace-step']) {
    assert.equal(by[s].added, '2026-12-04', s)
    assert.equal(by[s].affiliate, false, s)
    assert.equal(by[s].featured, false, s)
  }
  for (const s of ['kilo-code', 'greptile', 'qodo', 'minimax-m4']) {
    assert.equal(by[s].priceChecked, '2026-12-04', s)
    assert.match(by[s].pricingUrl, /^https:\/\//, s)
  }
  for (const s of ['hunyuanvideo', 'ace-step']) assert.equal(by[s].priceChecked, null, s)
  assert.equal(by.greptile.type, 'developer-tool')
  assert.match(by['minimax-m4'].pricingNote, /\$0\.80 per 1M input tokens, \$3\.10 per 1M output tokens/)
  assert.match(by.hunyuanvideo.pricingNote, /European Union, the United Kingdom, or South Korea/)
  assert.match(by['ace-step'].pricingNote, /MIT license/)
  assert.equal(tools.filter((t) => t.rankReason).length, 30)
  assert.equal(tools.filter((t) => t.priceChecked && t.pricingUrl).length, 156)
})

test('new tool pages render without em dashes and the counts follow tools.json', async () => {
  for (const s of ['kilo-code', 'greptile', 'qodo', 'minimax-m4', 'hunyuanvideo', 'ace-step']) {
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.ok(!/\u2014/.test(html), s)
  }
  assert.ok((await get('/llms.txt')).html.includes('Tools: 248'))
})
