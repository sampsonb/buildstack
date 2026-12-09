import assert from 'node:assert/strict'
import { test } from 'node:test'

// 2026-12-08: Google Analytics 4 tag (G-W9GBFMHD9D) in the shared layout, with Sampson's OK.
// HTML pages carry it; text, JSON and XML routes never do. Privacy policy says so.
const GA = 'G-W9GBFMHD9D'
const SRC = `https://www.googletagmanager.com/gtag/js?id=${GA}`
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, type: res.headers.get('content-type') || '', body: await res.text() }
}

test('GA tag is in the head of the home page, a tool page and a /best guide, once each', async () => {
  for (const p of ['/', '/tool/claude', '/best/ai-ugc-video-generator', '/privacy-policy']) {
    const { status, body } = await get(p)
    assert.equal(status, 200, p)
    const head = body.slice(0, body.indexOf('</head>'))
    assert.ok(head.includes(`<script async src="${SRC}"></script>`), p)
    assert.ok(head.includes(`gtag('config', '${GA}')`), p)
    assert.equal(body.split(SRC).length - 1, 1, `${p}: tag appears once`)
  }
})

test('GA tag is not in llms.txt, robots.txt, the sitemap, the JSON feed or RSS', async () => {
  for (const p of ['/llms.txt', '/robots.txt', '/sitemap.xml', '/tools.json', '/price-changes/rss.xml']) {
    const { status, body } = await get(p)
    assert.equal(status, 200, p)
    assert.ok(!body.includes(GA) && !body.includes('googletagmanager'), p)
  }
})

test('privacy policy names Google Analytics, its cookies and Google policy, with contact and no em dash', async () => {
  const { body } = await get('/privacy-policy')
  assert.ok(body.includes('We use Google Analytics to count visits'))
  assert.ok(body.includes('It sets cookies'))
  assert.ok(body.includes('href="https://policies.google.com/privacy"'))
  assert.ok(body.includes('mailto:buildstack@tier11.com'))
  assert.ok(!body.includes('sets no cookies.</li>') && !body.includes('no third-party trackers, no cookies'))
  assert.ok(!/[\u2014\u2013]/.test(body))
})
