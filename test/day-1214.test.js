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
  assert.ok(tools.filter((t) => t.priceChecked && t.pricingUrl).length >= 185) // 186 until Relevance AI was removed Dec 14
  assert.equal(tools.length, 266)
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

const res = async (p) => app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })

test('Dec 14 Relevance AI removed, ranks closed up, old URL redirects', async () => {
  assert.equal(tools.length, 266)
  assert.equal(by['relevance-ai'], undefined)
  const ranks = tools.map((t) => t.rank).sort((a, b) => a - b)
  assert.deepEqual(ranks, Array.from({ length: 266 }, (_, i) => i + 1))
  for (const p of ['/tool/relevance-ai', '/alternatives/relevance-ai']) {
    const r = await res(p)
    assert.equal(r.status, 301, p)
    assert.equal(new URL(r.headers.get('location'), 'https://buildstack.tier11.com').pathname, '/best/ai-agent-builder', p)
  }
  assert.ok(!(await get('/sitemap.xml')).includes('relevance'))
  for (const p of ['/', '/best/ai-agent-builder', '/category/agents', '/best/ai-tools-for-small-business', '/llms.txt', '/llms-full.txt', '/tools.json', '/pricing/free-ai-agents', '/alternatives', '/vs', '/categories']) {
    const html = await get(p)
    assert.ok(!/relevance-ai|Relevance AI/.test(html), p)
  }
  assert.ok((await get('/llms.txt')).includes('Tools: 266'))
  const log = await get('/rank-changelog')
  assert.ok(log.includes('Relevance AI removed'))
  const agent = await get('/best/ai-agent-builder')
  assert.ok(agent.includes('Best for teams running many agents: Copilot Studio, AgentSpot, and Velozity'))
  assert.ok(!/[\u2013\u2014]/.test(agent + log))
})

test('Dec 14 price-change dates say First seen unless the maker stated a date', async () => {
  const stated = ['deepseek-2026-11-18', 'coderabbit-2026-12-07']
  const seen = ['higgsfield-2026-11-28', 'captions-2026-11-30', 'veed-2026-12-05', 'rytr-2026-12-05', 'ideogram-2026-12-08', 'veed-2026-12-11']
  for (const id of stated) {
    const html = await get('/price-changes/' + id)
    assert.ok(html.includes('<dt>Took effect</dt>'), id)
    assert.ok(!html.includes('First seen'), id)
  }
  for (const id of seen) {
    const html = await get('/price-changes/' + id)
    assert.ok(html.includes('<dt>First seen</dt>'), id)
    assert.ok(html.includes('<p class="muted">First seen '), id)
    assert.ok(!html.includes('Took effect'), id)
  }
  assert.ok((await get('/price-changes/higgsfield-2026-11-28')).includes('<title>Higgsfield price change: Starter and Plus monthly plans | BuildStack</title>'))
  const rss = await get('/price-changes/rss.xml')
  assert.ok(rss.includes('First seen Nov 28, 2026') && rss.includes('Took effect Nov 18, 2026'))
  const log = await get('/price-changes')
  assert.equal((log.match(/<span class="muted">First seen<\/span>/g) || []).length, 6)
  assert.equal((log.match(/<span class="muted">Took effect<\/span>/g) || []).length, 2)
  assert.ok(log.includes('<title>AI Price Changes Log: Dated Changes From Official Pricing Pages | BuildStack</title>'))
  assert.ok((await get('/llms-full.txt')).includes('2026-11-28 (first seen), Higgsfield'))
  assert.ok(!/[\u2013\u2014]/.test(log + rss))
})
