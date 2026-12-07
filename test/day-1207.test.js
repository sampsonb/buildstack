import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

// 2026-12-07: weekly price-change signup and RSS on every guide page (traffic plan item 1
// extension); video coverage (LTX Studio, Submagic, Lumen5); new release GLM-5.4; Relevance AI and
// Manus listings corrected to their official pricing pages.
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}
const GUIDES = ['ai-coding-agent-for-beginners', 'ai-research-assistant', 'free-ai-tools', 'ai-voice-generator', 'ai-coding-assistant', 'ai-agent-builder', 'ai-tools-for-small-business', 'ai-transcription-tool', 'ai-writing-tool', 'ai-image-generator', 'ai-video-editor-for-youtube', 'ai-video-generator']

test('every /best guide and the deepfake guide end with one weekly price-change signup and the RSS link', async () => {
  const paths = [...GUIDES.map((g) => `/best/${g}`), '/guides/how-celebrity-deepfakes-are-made']
  for (const p of paths) {
    const { status, html } = await get(p)
    const slug = p.split('/').pop()
    assert.equal(status, 200, p)
    assert.ok(html.includes(`data-source="guide-${slug}"`), p)
    assert.ok(html.includes(`id="nl-email-guide-${slug}"`), p)
    assert.ok(html.includes('href="/price-changes/rss.xml"'), p)
    assert.equal(html.split('id="newsletter"').length, 2, p)
    assert.ok(html.indexOf('id="newsletter"') < html.indexOf('</main>'), p)
    assert.ok(!/\u2014/.test(html), p)
  }
})

test('pages that already had a signup keep exactly one, and non-guide pages get no guide signup', async () => {
  for (const p of ['/', '/category/video', '/price-changes', '/vs/heygen-vs-synthesia', '/tool/lumen5']) {
    const { status, html } = await get(p)
    assert.equal(status, 200, p)
    assert.ok(html.split('id="newsletter"').length <= 2, p)
    assert.ok(!html.includes('data-source="guide-'), p)
  }
  for (const p of ['/about', '/methodology']) {
    const { html } = await get(p)
    assert.ok(!html.includes('data-source="guide-'), p)
  }
})

test('Dec 7 adds are placed honestly, checked only where the official page matched, and never read affiliate', () => {
  assert.equal(by['ltx-studio'].rank, by['luma-dream-machine'].rank + 1)
  assert.equal(by.submagic.rank, by.lumen5.rank + 1)
  assert.equal(by.lumen5.rank, by.riverside.rank + 1)
  assert.equal(by['glm-5-4'].rank, by['amazon-ergo'].rank + 1)
  for (const s of ['ltx-studio', 'submagic', 'lumen5', 'glm-5-4']) {
    const t = by[s]
    assert.equal(t.category, s === 'glm-5-4' ? 'coding' : 'video', s)
    assert.equal(t.priceChecked, '2026-12-07', s)
    assert.match(t.pricingUrl, /^https:\/\//, s)
    assert.equal(t.affiliate, false, s)
    assert.equal(t.featured, false, s)
    assert.equal(t.added, '2026-12-07', s)
  }
  assert.equal(by['glm-5-4'].type, 'api-model')
  assert.equal(by.lumen5.freeTier, true)
  assert.equal(by['ltx-studio'].freeTier, false)
  assert.equal(by.submagic.freeTier, false)
})

test('Relevance AI and Manus match their pricing pages', () => {
  assert.equal(by['relevance-ai'].priceFrom, 'Contact sales')
  assert.ok(!/\$19|\$234/.test(by['relevance-ai'].pricingNote))
  assert.match(by.manus.pricingNote, /Max \$200 a month with 40,000 credits/)
  for (const s of ['relevance-ai', 'manus']) assert.equal(by[s].priceChecked, '2026-12-07', s)
})

test('new tool pages render without em dashes', async () => {
  for (const s of ['ltx-studio', 'submagic', 'lumen5', 'glm-5-4', 'relevance-ai', 'manus']) {
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.ok(!/\u2014/.test(html), s)
  }
})
