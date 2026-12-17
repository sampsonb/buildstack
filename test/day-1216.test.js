import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/index.js'
import tools from '../src/tools.json' with { type: 'json' }

const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const get = async (p) => (await app.fetch(new Request('https://buildstack.tier11.com' + p), { STRIPE_MODE: 'test' })).text()
const NOINDEX = '<meta name="robots" content="noindex'

test('Dec 16 release watch facts on existing listings', async () => {
  assert.ok(by.gemini.description.includes('On December 15, 2026, Google released Gemini Decision 2'))
  assert.ok(by.gemini.description.includes('Lyria 4 music model in the Gemini app as an early preview'))
  assert.ok(by.kling.description.includes('available to all creators worldwide'))
  assert.ok(by['assemblyai-tts-1'].description.includes('AssemblyAI-TTS-1.1, which replaces TTS-1'))
  for (const s of ['gemini', 'kling', 'assemblyai-tts-1']) {
    assert.equal(by[s].updated, s === 'gemini' ? '2026-12-17' : '2026-12-16', s) // Dec 17: Gemini Live 1
    const html = await get('/tool/' + s)
    assert.ok(!html.includes('\u2014'), s)
  }
  assert.equal(by['assemblyai-tts-1'].name, 'AssemblyAI-TTS-1') // name and slug frozen
  const voice = await get('/best/ai-voice-generator')
  assert.ok(voice.includes('TTS-1.1 speaks 25 languages') && !voice.includes('not yet available'))
})

test('Dec 16 price checks and corrections', async () => {
  for (const s of ['botpress', 'momentic-mo', 'gumloop', 'otter', 'fireflies', 'krisp', 'speechify', 'assemblyai-tts-1', 'wispr-flow', 'chatbase', 'retell-ai']) {
    assert.equal(by[s].priceChecked, '2026-12-16', s)
    assert.ok(by[s].pricingUrl, s)
  }
  assert.equal(by.chatbase.priceFrom, 'from $32/mo')
  assert.ok(by.chatbase.pricingNote.includes('Hobby is $32 a month billed yearly ($40 month to month)'))
  assert.ok((await get('/tool/chatbase')).includes('$32 a month billed yearly (Hobby'))
  const r = by['retell-ai']
  assert.ok(r.pricingNote.includes('$0.07 to $0.44 per minute'))
  assert.ok(!/\$10/.test(r.description + r.pricingNote + r.watchOut))
  assert.ok(by['wispr-flow'].pricingNote.includes('Growth is $23 per limited seat or $33 per full seat'))
  assert.ok(!/robotic/.test(by.speechify.description + by.speechify.pricingNote + by.speechify.watchOut))
  assert.equal(tools.length, 266)
})

test('Dec 16 category reasons for the last two indexable tools', async () => {
  for (const s of ['opencode-browse', 'github-agentic-workflows']) {
    const html = await get('/tool/' + s)
    const m = html.match(/<p class="why"><strong>Why [^<]+<\/strong> ([^<]+)/)
    assert.ok(m, s)
    assert.ok(!m[1].startsWith(by[s].strength.replace(/'/g, '&#39;').slice(0, 40)), s)
    assert.equal(by[s].rankReason, undefined, s)
    assert.ok(!html.includes(NOINDEX), s)
  }
})

test('Dec 16 Search Console rewrites: no dates, facts from the listing, snippets fit', async () => {
  const DATE_IN_TITLE = /\b20\d\d\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b/
  const want = {
    'copilot-studio': ['$0.01 per Copilot Credit', '$200 a month', '25,000 credits', 'save up to 20%'],
    tidio: ['50 conversations a month', '50 Lyro AI conversations once', '$33 a month billed yearly', '$63 a month'],
    'mistral-vibe': ['limited messages, web searches, and coding sessions', '$14.99 a month', '$5.99 for verified students'],
    'google-translate': ['website and app are free', '$20 per million characters'],
    'acrobat-ai-assistant': ['included with Acrobat Studio', '$24.99 a month on annual billing', 'add-on for some existing Acrobat plans'],
  }
  for (const [s, facts] of Object.entries(want)) {
    for (const f of facts) assert.ok(by[s].pricingNote.includes(f), `${s}: ${f}`)
    const html = await get('/tool/' + s)
    const title = /<title>([^<]*)<\/title>/.exec(html)[1]
    const desc = /<meta name="description" content="([^"]*)"/.exec(html)[1]
    assert.ok(!DATE_IN_TITLE.test(title), title)
    assert.ok(title.endsWith(' | BuildStack') && title.length <= 85, title)
    assert.ok(desc.length >= 100 && desc.length <= 175, `${s} ${desc.length}`)
    assert.ok(!/[\u2013\u2014]/.test(title + desc), s)
    assert.ok(!html.includes(NOINDEX), s)
  }
})

test('Dec 16 blog searches rank on blog words, not loose article matches', async () => {
  const { rankTools, topShown } = await import('../src/search.js')
  const top = (q, n = 3) => topShown(rankTools(tools, q), n).map((t) => t.slug)
  for (const q of ['write blog posts', 'write blog post', 'ai for writing blog posts', 'write a blog', 'blog writing', 'blog']) {
    const t = top(q)
    assert.equal(t[0], 'claude', q + ': ' + t.join(', '))
    assert.ok(!t.includes('writesonic'), q + ': ' + t.join(', '))
    assert.ok(t.includes('grammarly'), q + ': ' + t.join(', '))
  }
  // A listing that says "articles" is still found for a blog search, just not ranked on that word.
  assert.ok(rankTools(tools, 'write blog posts').some((t) => t.slug === 'writesonic'))
  // Searches that literally say articles or SEO still lead with Writesonic.
  assert.equal(top('write articles')[0], 'writesonic')
  assert.equal(top('seo blog posts')[0], 'writesonic')
  const home = await get('/')
  const shelf = home.slice(home.indexOf('id="sample-h"'))
  const names = [...shelf.slice(0, shelf.indexOf('</ol>')).matchAll(/<h3><a href="\/tool\/([a-z0-9-]+)">/g)].map((m) => m[1])
  assert.deepEqual(names, ['claude', 'grammarly', 'quillbot'])
})
