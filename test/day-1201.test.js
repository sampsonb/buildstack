import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }
import { allPromoDates, dataDate, promoDates } from '../scripts/promo-dates.mjs'

const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8')
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}

test('no copy says an offer runs through a date that has already passed', () => {
  const ref = dataDate(tools)
  assert.ok(ref >= '2026-12-01', ref)
  const expired = allPromoDates(tools, src).filter((p) => p.date < ref)
  assert.deepEqual(expired, [], JSON.stringify(expired))
})

test('promo date finder reads end dates and skips past-tense sentences', () => {
  assert.deepEqual(promoDates('A launch price of $10 through December 14, 2026; then $50.'), [{ date: '2026-12-14', text: 'through December 14, 2026' }])
  assert.deepEqual(promoDates('50% off ends November 17, 2026.'), [{ date: '2026-11-17', text: 'ends November 17, 2026' }])
  assert.deepEqual(promoDates('That offer ended November 30, 2026.'), [])
  assert.deepEqual(promoDates('Models marked for removal Nov 30, 2026.'), [{ date: '2026-11-30', text: 'removal Nov 30, 2026' }])
  assert.deepEqual(promoDates('Free from November 4 to 15, 2026; then paid.'), [{ date: '2026-11-15', text: 'from November 4 to 15, 2026' }])
  assert.deepEqual(promoDates('The price was due to end on November 12, through November 30, 2026.'), [])
})

test('Dec 1 promo fixes match the official pages read that day', async () => {
  assert.match(by['fish-audio-drama-3'].pricingNote, /\$10 launch price ended on December 14, 2026/) // Dec 15: launch price ended
  assert.match(by.heygen.watchOut, /3 free generations/)
  assert.doesNotMatch(by.heygen.watchOut, /free through November 30/)
  assert.match(by.gemini.description, /\$4 per million input tokens and \$20 per million output tokens since December 1, 2026/)
  assert.match(by.windsurf.description, /offer ended November 30, 2026/)
  assert.match(by['minimax-h3-image'].pricingNote, /limited-time offer with no end date listed/)
  assert.match(by['google-antigravity'].watchOut, /only Gemini 4 Hydrogen/)
  assert.match(by['tencent-hy4'].watchOut, /has ended/)
  const guide = (await get('/best/ai-voice-generator')).html
  assert.ok(guide.includes('launch price ended on December 14, 2026'))
  assert.ok(!guide.includes('through November 30, 2026'))
})

test('Dec 1 voice coverage and open-source adds are placed honestly and never read affiliate', () => {
  assert.equal(by.superwhisper.rank, by['wispr-flow'].rank + 1)
  assert.equal(by.speechmatics.rank, by.deepgram.rank + 1)
  assert.equal(by['f5-tts'].rank, by['gradium-phonon'].rank + 1)
  assert.equal(by.whisperx.rank, by['openai-whisper'].rank + 1)
  for (const s of ['superwhisper', 'speechmatics', 'f5-tts', 'whisperx']) {
    assert.equal(by[s].category, 'voice', s)
    assert.equal(by[s].added, '2026-12-01', s)
    assert.equal(by[s].affiliate, false, s)
    assert.equal(by[s].featured, false, s)
  }
  for (const s of ['superwhisper', 'speechmatics']) assert.ok(by[s].priceChecked >= '2026-12-01', s)
  for (const s of ['f5-tts', 'whisperx']) { assert.equal(by[s].pricingUrl, null, s); assert.equal(by[s].priceChecked, null, s) }
  assert.match(by['f5-tts'].pricingNote, /non-commercial/)
})

test('open-source voice adds do not crowd consumer voice searches', async () => {
  const html = (await get('/?q=dictation+app')).html
  assert.ok(html.indexOf('Superwhisper') > -1)
})
