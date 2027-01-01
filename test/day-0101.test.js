import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const app = (await import('../src/index.js')).default
const get = async (p) => {
  const res = await app.request('http://local' + p)
  assert.equal(res.status, 200, p)
  return res.text()
}

test('Jan 1 guides show answer-first pricing and official sources with checked dates', async () => {
  const guides = [
    ['/best/ai-writing-tool', 'AI writing tools at a glance', 'claude'],
    ['/best/ai-transcription-tool', 'AI transcription tools at a glance', 'descript'],
    ['/best/ai-video-editor-for-youtube', 'AI video editors for YouTube at a glance', 'descript'],
    ['/best/ai-video-generator', 'AI video generators at a glance', 'runway'],
  ]
  for (const [path, heading, slug] of guides) {
    const html = await get(path)
    const hero = html.match(/<section class="hero">[\s\S]*?<\/section>/)[0]
    const t = tools.find((x) => x.slug === slug)
    assert.ok(hero.includes('class="guide-price"'), path)
    assert.ok(hero.includes(t.pricingUrl), path)
    const start = html.indexOf('<h2>' + heading + '</h2>')
    assert.ok(start >= 0, path)
    const table = html.slice(start, html.indexOf('</table>', start))
    const rows = [...table.matchAll(/<tr><td><a href="\/tool\/([^"]+)">[\s\S]*?<\/tr>/g)]
    assert.ok(rows.length > 0, path)
    for (const row of rows) {
      const item = tools.find((x) => x.slug === row[1])
      if (item.pricingUrl) assert.ok(row[0].includes(item.pricingUrl), path + ' ' + item.slug)
      if (item.priceChecked) assert.ok(row[0].includes('datetime="' + item.priceChecked + '"'), path + ' ' + item.slug)
    }
  }
});

test('Jan 1 Grok 5 beta and expired promotions are updated', async () => {
  const grok = await get('/tool/grok')
  assert.ok(grok.includes('Grok 5 launched in beta'))
  assert.ok(grok.includes('https://x.ai/news/grok-5'))
  const creatify = tools.find((x) => x.slug === 'creatify').pricingNote
  assert.ok(creatify.includes('Pro $55 or $38 billed yearly'))
  assert.ok(creatify.includes('Ultra $95 or $66 billed yearly'))
  assert.ok(!creatify.includes('holiday sale'))
  const seedance = await get('/tool/seedance-2-5')
  assert.ok(seedance.includes('Light is $32 for 5 million tokens'))
  assert.ok(seedance.includes('<title>Seedance 2.5 pricing: free plan and starting price | BuildStack</title>'))
});
