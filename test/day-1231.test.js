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

test('Dec 31 free AI tools guide shows each pick with its official source and checked date', async () => {
  const html = await get('/best/free-ai-tools')
  const section = html.match(/<h2>Free AI tools at a glance<\/h2>[\s\S]*?<\/table>/)
  assert.ok(section)
  const rows = [...section[0].matchAll(/<tr><td><a href="\/tool\/([^"]+)">[\s\S]*?<\/tr>/g)]
  assert.ok(rows.length > 0)
  let checked = 0
  for (const row of rows) {
    const t = tools.find((x) => x.slug === row[1])
    assert.ok(t, row[1])
    if (t.pricingUrl) assert.ok(row[0].includes(t.pricingUrl), t.slug)
    if (t.priceChecked) {
      checked++
      assert.ok(row[0].includes('datetime="' + t.priceChecked + '"'), t.slug)
    } else {
      assert.ok(row[0].includes('Not yet checked'), t.slug)
    }
  }
  assert.ok(html.includes(checked + ' of ' + rows.length + ' picks with checked prices'))
  assert.ok(!html.includes('Free plans checked on'))
})

test('Dec 31 pricing checks and Spacefast title hold', async () => {
  assert.ok((await get('/tool/world-labs-atlas')).includes('https://docs.atlas.worldlabs.ai/billing'))
  assert.ok((await get('/tool/muse-from-meta')).includes('https://www.meta.com/help/subscriptions/1021145227643680/'))
  assert.ok((await get('/tool/tk-medium')).includes('TK Pro is $12 a month'))
  assert.ok((await get('/tool/writesonic')).includes('Essentials is $79 a month'))
  const spacefast = await get('/tool/spacefast')
  assert.ok(spacefast.includes('<title>Spacefast pricing: free plan, from $1/mo | BuildStack</title>'))
  assert.ok(spacefast.includes('Personal is free with no card'))
})
