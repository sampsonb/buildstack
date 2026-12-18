import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/index.js'
import tools from '../src/tools.json' with { type: 'json' }
import data from '../data/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const get = async (p) => (await app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })).text()
const ALT = ['chatgpt', 'claude', 'gemini', 'github-copilot', 'midjourney', 'perplexity', 'elevenlabs', 'runway', 'notion-ai', 'grammarly', 'otter', 'zapier']

test('Dec 17 release watch facts on existing listings, names and slugs untouched', async () => {
  assert.deepEqual(tools, data)
  assert.equal(tools.length, 266)
  assert.ok(by.cline.description.includes('On December 16, 2026, Replit acquired Cline'))
  assert.ok(!by.cline.description.includes('began rolling out Cline Cloud sessions'))
  assert.ok(by.cline.pricingNote.includes('no longer sells Cline credits or ClinePass'))
  assert.ok(by['replit-agent'].description.includes('Replit acquired Cline'))
  assert.ok(by['gemini-4-live'].description.includes('Google released Gemini Live 1'))
  assert.ok(!by['gemini-4-live'].strength.includes('newest'))
  assert.ok(by.gemini.description.includes('computer use in the Gemini app for Mac free'))
  assert.ok(by['muse-from-meta'].description.includes('Muse Video 2'))
  assert.ok(by['meta-ai'].description.includes('Muse Image 2'))
  assert.ok(by.runway.description.includes('ACE Music 1.0'))
  assert.ok(by.claude.description.includes('Claude for Outlook'))
  assert.ok(by['phonic-1'].description.includes('Phonic-1.1'))
  const names = { cline: 'Cline', 'gemini-4-live': 'Gemini 4 Live', 'phonic-1': 'Phonic-1', 'muse-from-meta': 'Muse from Meta' }
  for (const [s, n] of Object.entries(names)) assert.equal(by[s].name, n, s)
  for (const s of ['cline', 'replit-agent', 'gemini-4-live', 'gemini', 'muse-from-meta', 'meta-ai', 'runway', 'claude', 'phonic-1', 'suno', 'notion-ai']) {
    assert.equal(by[s].updated, ['claude', 'runway'].includes(s) ? '2026-12-18' : '2026-12-17', s)
    const html = await get('/tool/' + s)
    assert.ok(!html.includes('\u2014'), s) // em dash; an aria-hidden en dash placeholder is in an existing table
  }
})

test('Dec 17 price checks: dates only where the page was read, starting prices unchanged', () => {
  for (const s of ['phonic-1', 'prowritingaid', 'wordtune', 'jenni', 'copy-ai', 'jasper', 'suno', 'firecrawl', 'notion-ai', 'runway', 'gemini-4-live', 'cline']) {
    assert.equal(by[s].priceChecked, '2026-12-17', s)
    assert.ok(by[s].pricingUrl, s)
  }
  assert.equal(by['phonic-1'].priceFrom, 'from $0.07/min')
  assert.ok(by['phonic-1'].pricingNote.includes('$30 in free credits every month'))
  assert.equal(by.suno.priceFrom, 'from $10/mo')
  assert.ok(by.suno.pricingNote.includes('Platinum is $120 a month'))
  assert.equal(by['notion-ai'].priceFrom, 'from $20/mo')
  assert.equal(by.cline.priceFrom, 'Free')
})

test('alternatives pages: dated price table and answer-first price line', async () => {
  for (const slug of ALT) {
    const t = by[slug]
    const html = await get('/alternatives/' + slug)
    assert.ok(html.includes('<th>Official source</th><th>Price checked</th>'), slug)
    assert.ok(!html.includes('Prices are short summaries'), slug)
    assert.ok(html.includes('A date means every price in that listing matched the official pricing page on that day'), slug)
    if (t.pricingUrl) {
      const i = html.indexOf('<strong>' + t.name.replace(/&/g, '&amp;') + ' price:</strong>')
      assert.ok(i > 0 && i < html.indexOf('Last updated:'), slug)
    }
    assert.ok(!/[\u2013\u2014]/.test(html), slug)
    assert.ok(/<title>Best .+ Alternatives, Ranked \| BuildStack<\/title>/.test(html), slug)
    assert.ok(!/<meta name="robots" content="noindex/.test(html), slug)
  }
  const otter = await get('/alternatives/otter')
  assert.ok(otter.includes('Otter.ai price:</strong> free plan, from $16.99/mo'))
  assert.ok(otter.includes('>Dec 16, 2026</td>'))
})
