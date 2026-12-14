import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/index.js'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const get = async (p) => (await app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })).text()

test('Dec 14 hand-written category reasons replace the repeated strength line', async () => {
  for (const s of ['inkling-2-small', 'openbot', 'lumo-desktop', 'copilot-studio', 'constant-contact-catalyst']) {
    const html = await get('/tool/' + s)
    const m = html.match(/<p class="why"><strong>Why [^<]+<\/strong> ([^<]+)/)
    assert.ok(m, s)
    assert.ok(!m[1].startsWith(by[s].strength.replace(/'/g, '&#39;').slice(0, 40)), s)
    assert.equal(by[s].rankReason, undefined, s)
    assert.equal(by[s].updated, '2026-12-14', s)
    assert.ok(!/<meta name="robots" content="noindex/.test(html), s)
    assert.ok(!/\u2014/.test(html), s)
  }
})

test('Dec 14 release watch facts', async () => {
  assert.ok(by.deepseek.description.includes('DeepSeek-V4.1-Flash-1214'))
  assert.ok(by.deepseek.pricingNote.includes('$0.30 per 1M input tokens (cache miss) and $1.20 per 1M output tokens at peak'))
  assert.equal(by.deepseek.priceFrom, 'API from $0.30/1M in')
  assert.ok(by.midjourney.description.includes('V9 has been the default version since December 9, 2026'))
  assert.equal(by['claude-duet'].status, 'live')
  assert.ok(!/waitlist/i.test((by['claude-duet'].pricingNote + by['claude-duet'].watchOut + by['claude-duet'].description).replace(/with no waitlist/g, '')))
  const agent = await get('/best/ai-agent-builder')
  const smb = await get('/best/ai-tools-for-small-business')
  for (const html of [agent, smb]) {
    assert.ok(!/Claude Duet (has a waitlist|is a research preview)/.test(html))
    assert.ok(html.includes('not yet') && html.includes('the EEA, the UK, or Switzerland'))
  }
  // giant title unchanged on an indexable page
  assert.ok((await get('/tool/midjourney')).includes('<title>Midjourney: Artistic AI image generation | BuildStack</title>'))
})

test('Dec 14 price checks and the CodeRabbit change', async () => {
  for (const s of ['zapier', 'warp', 'amp', 'factory', 'capcut', 'coderabbit', 'deepseek']) assert.equal(by[s].priceChecked, '2026-12-14', s)
  assert.equal(by.coderabbit.priceFrom, 'from $1/review')
  assert.equal(by.coderabbit.freeTier, false)
  assert.ok(by.warp.pricingNote.includes('$45 a user a month billed yearly'))
  assert.ok(!by['pika-h3-flex'].pricingNote.includes('free daily H3 Flex'))
  assert.ok(tools.filter((t) => t.priceChecked && t.pricingUrl).length >= 186)
  assert.equal(tools.length, 267)
  const log = await get('/price-changes')
  assert.ok(log.includes('/price-changes/coderabbit-2026-12-07'))
  const perma = await get('/price-changes/coderabbit-2026-12-07')
  assert.ok(perma.includes('$1 per review on Essentials'))
  assert.ok(perma.includes('https://web.archive.org/web/20261206225838/https://www.coderabbit.ai/pricing'))
  assert.ok(!/<title>[^<]*20\d\d[^<]*<\/title>/.test(perma), 'no date in title')
  const tool = await get('/tool/coderabbit')
  assert.ok(tool.includes('coderabbit-2026-12-07'))
  assert.ok(!/[\u2013\u2014]/.test(log + perma + tool))
})
