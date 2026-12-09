import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

// 2026-12-08: new guide /best/ai-ugc-video-generator (AI actors and avatars for ads, Sampson OK
// 2026-12-07); UGC adds Arcads, Creatify, MakeUGC; new releases HappyWan and Cohere Transcribe 2;
// voice coverage AssemblyAI and Typecast; Ideogram yearly price change logged; Topaz sale ended.
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
const UGC = '/best/ai-ugc-video-generator'
const SLUGS = ['higgsfield', 'heygen', 'synthesia', 'd-id', 'arcads', 'creatify', 'makeugc', 'invideo', 'veed', 'captions']
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}

test('UGC guide renders every pick in overall rank order, with the signup and RSS panel and no em dashes', async () => {
  const { status, html } = await get(UGC)
  assert.equal(status, 200)
  assert.ok(html.includes('<h1>Best AI UGC Video Generators in 2026: AI Actors and Avatars for Ads</h1>'))
  const order = [...SLUGS].sort((a, b) => by[a].rank - by[b].rank)
  const table = html.slice(html.indexOf('<table class="cmp">'), html.indexOf('</table>'))
  const seen = [...table.matchAll(/<tr><td><a href="\/tool\/([a-z0-9-]+)">/g)].map((m) => m[1])
  assert.deepEqual(seen, order)
  assert.ok(seen.length <= 15)
  for (const s of SLUGS) assert.ok(html.includes(`<td>#${by[s].rank}</td>`), s)
  assert.ok(html.includes('data-source="guide-ai-ugc-video-generator"'))
  assert.ok(html.includes('href="/price-changes/rss.xml"'))
  assert.equal(html.split('id="newsletter"').length, 2)
  assert.ok(html.includes('https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-465/section-465.2'))
  assert.ok(!/[\u2013\u2014]/.test(html))
  assert.ok(!html.includes('Featured'))
  assert.ok(html.includes(`${SLUGS.length} picks`))
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
  const g = ld.flatMap((x) => x['@graph'] || [x])
  const list = g.find((x) => x['@type'] === 'ItemList')
  assert.equal(list.numberOfItems, SLUGS.length)
  assert.equal(list.itemListElement[0].url, `https://buildstack.tier11.com/tool/${order[0]}`)
  assert.ok(!g.find((x) => x['@type'] === 'FAQPage'))
})

test('UGC guide never reads the affiliate flag and is linked from sitemap, llms files, home, video category and tool pages', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/index.js', import.meta.url), 'utf8')
  const block = src.slice(src.indexOf('const UGC_PICKS = ['), src.indexOf('// The editor. One Person node'))
  assert.ok(block.length > 1000)
  assert.ok(!block.includes('affiliate'))
  // SEO recovery (2026-12-08): the UGC guide stays live and linked but is noindex and out of the sitemap.
  assert.ok(!(await get('/sitemap.xml')).html.includes(`<loc>https://buildstack.tier11.com${UGC}</loc>`))
  assert.ok((await get(UGC)).html.includes('<meta name="robots" content="noindex, follow"/>'))
  assert.ok((await get('/llms.txt')).html.includes(`https://buildstack.tier11.com${UGC}`))
  assert.ok((await get('/llms-full.txt')).html.includes(`https://buildstack.tier11.com${UGC}`))
  assert.ok((await get('/')).html.includes(`href="${UGC}"`))
  assert.ok((await get('/category/video')).html.includes(`href="${UGC}"`))
  for (const s of ['arcads', 'creatify', 'heygen']) assert.ok((await get(`/tool/${s}`)).html.includes(`href="${UGC}"`), s)
  assert.ok(!(await get('/tool/runway')).html.includes(`href="${UGC}"`))
})

test('Dec 8 adds are placed honestly, checked only where the official page matched, and never read affiliate', async () => {
  assert.equal(by.arcads.rank, by.colossyan.rank + 1)
  assert.equal(by.creatify.rank, by.arcads.rank + 1)
  assert.equal(by.makeugc.rank, by.creatify.rank + 1)
  assert.equal(by.happywan.rank, by['hailuo-ai'].rank + 1)
  assert.equal(by['cohere-transcribe-2'].rank, by['nvidia-nemotron-transcribe'].rank + 1)
  assert.equal(by.assemblyai.rank, by['mai-transcribe-2-5'].rank + 1)
  assert.equal(by.typecast.rank, by['deepl-voice'].rank + 1)
  const adds = ['arcads', 'creatify', 'makeugc', 'happywan', 'cohere-transcribe-2', 'assemblyai', 'typecast']
  for (const s of adds) {
    const t = by[s]
    assert.equal(t.added, '2026-12-08', s)
    assert.equal(t.affiliate, false, s)
    assert.equal(t.featured, false, s)
    assert.ok(t.url.startsWith('https://'), s)
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.ok(!/\u2014/.test(html), s)
  }
  for (const s of ['creatify', 'makeugc', 'happywan', 'assemblyai', 'typecast']) { assert.equal(by[s].priceChecked, '2026-12-08', s); assert.match(by[s].pricingUrl, /^https:\/\//, s) }
  for (const s of ['arcads', 'cohere-transcribe-2']) { assert.equal(by[s].priceChecked, null, s); assert.equal(by[s].pricingUrl, null, s) }
  assert.equal(by.arcads.priceFrom, 'See pricing')
  assert.ok(!/\$\d/.test(by.arcads.pricingNote))
  assert.equal(by['cohere-transcribe-2'].type, 'open-weight-model')
  assert.equal(by.creatify.freeTier, true)
  assert.equal(by.makeugc.freeTier, false)
  assert.equal(tools.length, 267)
})

test('Ideogram yearly price change is logged with a permalink, official source and archive, and the tool page shows it', async () => {
  assert.equal(by.ideogram.priceFrom, 'from $16/mo')
  assert.equal(by.ideogram.priceChecked, '2026-12-08')
  assert.ok(by.ideogram.pricingNote.includes('Max $99'))
  const p = await get('/price-changes/ideogram-2026-12-08')
  assert.equal(p.status, 200)
  assert.ok(p.html.includes('href="https://ideogram.ai/pricing"'))
  assert.ok(p.html.includes('web.archive.org/web/20261206110233'))
  assert.ok((await get('/price-changes')).html.includes('href="/price-changes/ideogram-2026-12-08"'))
  assert.ok((await get('/price-changes/rss.xml')).html.includes('ideogram-2026-12-08'))
  assert.ok((await get('/tool/ideogram')).html.includes('href="/price-changes/ideogram-2026-12-08"'))
  assert.equal(by['topaz-labs'].priceFrom, 'from $19/mo')
  assert.ok(!by['topaz-labs'].pricingNote.includes('$12 a month'))
})
