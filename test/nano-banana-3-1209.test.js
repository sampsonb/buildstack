import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// Dec 9: Nano Banana 3 (announced by Google Dec 8, 2026) refresh of the existing listing only.
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const nb = tools.find((t) => t.slug === 'nano-banana')

test('nano-banana listing describes Nano Banana 3 and keeps slug, rank, and name', () => {
  assert.equal(nb.rank, 6)
  assert.equal(nb.name, 'Nano Banana')
  assert.equal(nb.updated, '2026-12-09')
  for (const f of ['description', 'rankReason', 'pricingNote']) assert.match(nb[f], /Nano Banana 3/, f)
  assert.match(nb.pricingNote, /\$0\.3402 per 8K image/)
  assert.doesNotMatch(nb.pricingNote + nb.watchOut, /2\.1 needs/)
  assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(nb)))
})

test('nano-banana page renders the new copy with no date in the title and no FAQ schema', async () => {
  const app = (await import('../src/index.js')).default
  const res = await app.request('http://local/tool/nano-banana')
  assert.equal(res.status, 200)
  const html = await res.text()
  assert.ok(html.includes('Nano Banana 3'))
  const title = html.match(/<title>([\s\S]*?)<\/title>/)[1]
  assert.doesNotMatch(title, /20\d\d|January|February|March|April|May|June|July|August|September|October|November|December/)
  assert.ok(!html.includes('FAQPage'))
  assert.ok(!/[\u2013\u2014]/.test(html))
})
