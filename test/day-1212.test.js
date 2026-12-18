import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/index.js'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const get = async (p) => (await app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })).text()

test('Dec 12 hand-written category reasons replace the repeated strength line', async () => {
  for (const s of ['kling', 'deepgram', 'vapi', 'chatbase', 'topaz-labs']) {
    const html = await get('/tool/' + s)
    const m = html.match(/<p class="why"><strong>Why [^<]+<\/strong> ([^<]+)/)
    assert.ok(m, s)
    assert.ok(!m[1].startsWith(by[s].strength.replace(/'/g, '&#39;').slice(0, 40)), s)
    assert.equal(by[s].rankReason, undefined, s)
    assert.equal(by[s].updated, ['kling', 'chatbase'].includes(s) ? '2026-12-16' : '2026-12-12', s) // Dec 15 and 16: Kling 4.5 Preview; Dec 16: Chatbase Hobby plan
    assert.ok(!/<meta name="robots" content="noindex/.test(html), s)
  }
})

test('Dec 12 price checks', () => {
  for (const s of ['qwen4-max', 'netlify', 'consensus', 'gradium-phonon']) assert.equal(by[s].priceChecked, '2026-12-12', s)
  assert.ok(by.elevenlabs.priceChecked >= '2026-12-12') // re-checked 2026-12-18
  assert.ok(by.runway.priceChecked >= '2026-12-12') // re-checked 2026-12-17
  assert.ok(by.deepseek.priceChecked >= '2026-12-12') // re-checked 2026-12-14 with the V4.1-Flash-1214 update
  assert.ok(by.netlify.pricingNote.includes('$10 per 1,500 on Pro'))
  assert.ok(by.consensus.pricingNote.startsWith('Free plan with limited usage'))
  assert.ok(by['gradium-phonon'].pricingNote.includes('XS at $8 a month'))
  assert.equal(tools.length, 266)
})
