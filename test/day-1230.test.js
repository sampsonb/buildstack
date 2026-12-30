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

test('Dec 30 writing and agents categories show checked prices from tools.json', async () => {
  for (const slug of ['writing', 'agents']) {
    const html = await get('/category/' + slug)
    const section = html.match(/<section class="section" id="category-prices">[\s\S]*?<\/section>/)
    assert.ok(section, slug)
    const list = tools.filter((t) => t.category === slug)
    const checked = list.filter((t) => t.priceChecked && t.pricingUrl)
    assert.ok(section[0].includes(checked.length + ' of the ' + list.length + ' '))
    for (const t of checked.slice(0, 5)) assert.ok(section[0].includes(t.pricingUrl), t.slug)
    assert.equal((section[0].match(/<tr><th scope="row">/g) || []).length, Math.min(5, checked.length))
  }
  assert.ok(!(await get('/category/coding')).includes('id="category-prices"'))
})

test('Dec 30 releases and Sudowrite price change', async () => {
  assert.ok((await get('/tool/qwen-image')).includes('Qwen-Image-3.5'))
  assert.ok((await get('/tool/kimi-k3-1-pro')).includes('Kimi Life Science Plugin'))
  const html = await get('/price-changes/sudowrite-2026-12-08')
  assert.ok(html.includes('https://feedback.sudowrite.com/changelog/plan-updates-more-credits-for-all-plus-rollover-for-pro'))
  assert.ok(html.includes('Took effect'))
})
