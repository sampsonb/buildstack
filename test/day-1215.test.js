import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/index.js'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const get = async (p) => (await app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })).text()

test('Dec 15 hand-written category reasons replace the repeated strength line', async () => {
  for (const s of ['momentic-mo', 'deepl-translator', 'google-translate', 'jenni', 'kudonovel']) {
    const html = await get('/tool/' + s)
    const m = html.match(/<p class="why"><strong>Why [^<]+<\/strong> ([^<]+)/)
    assert.ok(m, s)
    assert.ok(!m[1].startsWith(by[s].strength.replace(/'/g, '&#39;').slice(0, 40)), s)
    assert.equal(by[s].rankReason, undefined, s)
    assert.equal(by[s].updated, '2026-12-15', s)
    assert.ok(!/<meta name="robots" content="noindex/.test(html), s)
    assert.ok(!html.includes('\u2014'), s)
  }
})

test('Dec 15 release watch facts', async () => {
  assert.ok(by.chatgpt.description.includes('On December 14, 2026, OpenAI introduced Skydive'))
  assert.ok(by.gemini.description.includes('the new Gemini agent'))
  assert.ok(by.claude.description.includes('Home Screen widgets in beta'))
  assert.ok(by.kling.description.includes('Kling 4.5 Preview'))
  for (const s of ['chatgpt', 'gemini', 'claude', 'kling']) assert.equal(by[s].updated, ['gemini', 'claude'].includes(s) ? '2026-12-17' : s === 'kling' ? '2026-12-16' : '2026-12-15', s) // Dec 17: Gemini Live 1 and Mac computer use, Claude for Outlook updates // Dec 16: Gemini Decision 2 and Lyria 4, Kling 4.5 Preview for everyone
  const fa = by['fish-audio-drama-3']
  assert.ok(!/through December 14|runs through/.test(fa.description + fa.pricingNote + fa.watchOut))
  assert.ok(fa.pricingNote.startsWith('API $50 per 1M UTF-8 bytes'))
  const voice = await get('/best/ai-voice-generator')
  assert.ok(!voice.includes('through December 14, 2026') && voice.includes('$10 launch price ended on December 14, 2026'))
  assert.ok(!voice.includes('\u2014'))
  // giant titles unchanged on indexable pages
  assert.ok((await get('/tool/kling')).includes('<title>'))
  for (const s of ['chatgpt', 'gemini', 'claude', 'kling']) assert.ok(!(await get('/tool/' + s)).includes('\u2014'), s)
})

test('Dec 15 price checks', async () => {
  for (const s of ['remotion', 'liquid-lfm3', 'kimi-k3-1-pro', 'browser-use', 'expo-simulators', 'minimax-h3-image', 'minimax-m3-1-flash', 'fish-audio-drama-3']) assert.ok(by[s].priceChecked >= '2026-12-15', s)
  assert.ok(by['expo-simulators'].pricingNote.includes('included until 2027'))
  assert.equal(tools.length, 266)
})
