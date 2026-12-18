import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/index.js'
import tools from '../src/tools.json' with { type: 'json' }
import data from '../data/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const get = async (p) => (await app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })).text()

test('Dec 18 release watch, price checks, and Cursor alternatives price columns', async () => {
  assert.deepEqual(tools, data)
  assert.equal(tools.length, 266)
  assert.ok(by.claude.description.includes('Claude Motion generally available'))
  assert.ok(by.claude.description.includes('quick write in beta'))
  assert.equal(by.claude.priceChecked, '2026-12-18')
  assert.ok(by.elevenlabs.description.includes('Eleven Lipsync'))
  assert.equal(by.elevenlabs.priceChecked, '2026-12-18')
  assert.ok(by['seedance-2-5'].description.includes('Seedance 2.6'))
  assert.ok(by.runway.description.includes('Seedance 2.6'))
  assert.ok(by.flux.pricingNote.includes('25% off until December 31, 2026'))

  for (const s of ['claude', 'elevenlabs', 'flux', 'krea-3', 'viggle-jst-2', 'pika-h3-flex', 'intercom-fin', 'notebooklm', 'picsart']) {
    assert.equal(by[s].priceChecked, '2026-12-18', s)
    assert.ok(by[s].pricingUrl, s)
  }

  const sm = await get('/sitemap.xml')
  const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  assert.equal(urls.length, 113)

  const ca = await get('/alternatives/cursor')
  assert.ok(ca.includes('<strong>Cursor price:</strong>'))
  assert.ok(ca.includes('<th>Official source</th><th>Price checked</th>'))
  assert.ok(!ca.includes('\u2014'))

  const elHtml = await get('/tool/elevenlabs')
  assert.ok(elHtml.includes('Eleven Lipsync'))
  assert.ok(!elHtml.includes('\u2014'))
})
