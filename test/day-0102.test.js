import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const app = (await import('../src/index.js')).default
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const get = async (p) => {
  const res = await app.request('http://local' + p)
  assert.equal(res.status, 200, p)
  return res.text()
}

test('Jan 2 research, voice, and image guides show generated pricing and official sources', async () => {
  const guides = [
    ['/best/ai-research-assistant', 'AI research assistants at a glance', 'claude'],
    ['/best/ai-voice-generator', 'AI voice generators at a glance', 'elevenlabs'],
    ['/best/ai-image-generator', 'AI image generators at a glance', 'nano-banana'],
  ]
  for (const [path, heading, slug] of guides) {
    const html = await get(path)
    const hero = html.match(/<section class="hero">[\s\S]*?<\/section>/)[0]
    const lead = tools.find((x) => x.slug === slug)
    assert.ok(hero.includes('class="guide-price"'), path)
    assert.ok(hero.includes(lead.pricingUrl), path)
    const start = html.indexOf('<h2>' + heading + '</h2>')
    assert.ok(start >= 0, path)
    const table = html.slice(start, html.indexOf('</table>', start))
    const rows = [...table.matchAll(/<tr><td><a href="\/tool\/([^"]+)">[\s\S]*?<\/tr>/g)]
    assert.ok(rows.length > 0, path)
    for (const row of rows) {
      const item = tools.find((x) => x.slug === row[1])
      assert.ok(row[0].includes(esc(item.pricingNote)), path + ' ' + item.slug)
      if (item.pricingUrl) assert.ok(row[0].includes(item.pricingUrl), path + ' ' + item.slug)
      if (item.priceChecked) assert.ok(row[0].includes('datetime="' + item.priceChecked + '"'), path + ' ' + item.slug)
    }
  }
  const voice = await get('/best/ai-voice-generator')
  assert.ok(!voice.includes('Current pricing could not be verified on hume.ai'))
});

test('Jan 2 Lumo price change is logged with Proton effective date', async () => {
  const tool = await get('/tool/lumo-desktop')
  assert.ok(tool.includes('Lumo Plus is $24.99 a month'))
  assert.ok(tool.includes('<title>Lumo Desktop by Proton pricing: free plan, Plus $12.99 a month'))
  const log = await get('/price-changes/lumo-desktop-2026-12-10')
  assert.ok(log.includes('Took effect'))
  assert.ok(log.includes('$12.99'))
  assert.ok(log.includes('$24.99'))
  assert.ok(log.includes('https://proton.me/blog/lumo-code-api'))
});
