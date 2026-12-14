import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/index.js'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const get = async (p) => (await app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })).text()

test('Dec 13 hand-written category reasons replace the repeated strength line', async () => {
  for (const s of ['dia', 'genspark', 'perplexity-comet', 'tidio', 'zendesk-ai']) {
    const html = await get('/tool/' + s)
    const m = html.match(/<p class="why"><strong>Why [^<]+<\/strong> ([^<]+)/)
    assert.ok(m, s)
    assert.ok(!m[1].startsWith(by[s].strength.replace(/'/g, '&#39;').slice(0, 40)), s)
    assert.equal(by[s].rankReason, undefined, s)
    assert.equal(by[s].updated, '2026-12-13', s)
    assert.ok(!/<meta name="robots" content="noindex/.test(html), s)
    assert.ok(!/\u2014/.test(html), s)
  }
})

test('Dec 13 price checks', () => {
  for (const s of ['lovable', 'bolt', 'hyperframes', 'zed', 'kiro', 'replit-agent', 'paperguide', 'pictory', 'invideo', 'twelvelabs-jockey', 'mistral-large-4']) assert.equal(by[s].priceChecked, '2026-12-13', s)
  assert.ok(by.invideo.pricingNote.includes('Max starts at $150 a seat a month with 5,000 credits'))
  assert.ok(!by.pictory.pricingNote.includes('Black Friday'))
  assert.equal(by['twelvelabs-jockey'].priceFrom, 'from $29/mo')
  assert.equal(by['mistral-large-4'].pricingUrl, 'https://docs.mistral.ai/models/mistral-large-4-0')
  assert.ok(tools.filter((t) => t.priceChecked && t.pricingUrl).length >= 184) // 185 after the GPT-6.3 Astra pricing check on 2026-12-13
  assert.equal(tools.length, 266)
})
