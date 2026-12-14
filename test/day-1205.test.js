import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

// 2026-12-05: homepage lists the latest logged price changes with permalinks (traffic plan item 1
// extension); VEED and Rytr price changes; images coverage (NightCafe, Let's Enhance, Qwen-Image 2.1);
// new release SOV-Omni-1-Mini; FLUX 3.1 Image update.
const by = Object.fromEntries(tools.map((t) => [t.slug, t]))
async function get(path) {
  const app = (await import('../src/index.js')).default
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text() }
}

test('homepage shows the three latest logged price changes, each linked to its permalink', async () => {
  const { status, html } = await get('/')
  assert.equal(status, 200)
  const sec = html.slice(html.indexOf('id="latest-price-changes"'), html.indexOf('id="newsletter"'))
  assert.ok(sec.includes('<h2>Latest AI price changes</h2>'))
  const links = [...sec.matchAll(/<li><a href="(\/price-changes\/[a-z0-9-]+)">/g)].map((m) => m[1])
  assert.equal(links.length, 3)
  // 2026-12-11: VEED's Dec 11 change is now newest, so the Dec 5 VEED entry dropped off the home list.
  // 2026-12-14: CodeRabbit (Dec 7) is now second newest, so Rytr (Dec 5) dropped off the home list.
  assert.ok(links.includes('/price-changes/veed-2026-12-11') && links.includes('/price-changes/coderabbit-2026-12-07'))
  // 2026-12-08: Ideogram is now the newest logged change, so Captions (Nov 30) dropped off the home list.
  assert.ok(links.includes('/price-changes/ideogram-2026-12-08'))
  assert.ok(sec.includes('href="/price-changes/rss.xml"'))
  for (const l of links) assert.equal((await get(l)).status, 200, l)
  assert.ok(!/[\u2013\u2014]/.test(html))
  // Search results pages keep their layout: no price-change list there.
  assert.ok(!(await get('/?q=video')).html.includes('id="latest-price-changes"'))
})

test('VEED and Rytr changes are logged with official sources and match the listings', async () => {
  const v = (await get('/price-changes/veed-2026-12-05')).html
  assert.ok(v.includes('$29 per user a month billed yearly') && v.includes('$22 per user a month billed yearly'))
  assert.ok(v.includes('https://www.veed.io/pricing'))
  // 2026-12-11: Pro billed yearly moved again, to $23 (logged as /price-changes/veed-2026-12-11).
  assert.match(by.veed.pricingNote, /Pro is \$23 per user a month billed yearly/)
  const r = (await get('/price-changes/rytr-2026-12-05')).html
  assert.ok(r.includes('Lite at $9 a month') && r.includes('Personal at $19 a month'))
  assert.ok(r.includes('https://rytr.me/pricing'))
  assert.equal(by.rytr.priceFrom, 'from $19/mo')
  for (const s of ['veed', 'rytr']) {
    assert.ok(by[s].priceChecked >= '2026-12-05', s)
    // 2026-12-11: the tool page shows the newest logged change (VEED: Dec 11).
    assert.ok((await get(`/tool/${s}`)).html.includes(`/price-changes/${s}-${s === 'veed' ? '2026-12-11' : '2026-12-05'}`), s)
  }
  const feed = (await get('/price-changes/rss.xml')).html
  assert.ok(feed.includes('/price-changes/veed-2026-12-05') && feed.includes('/price-changes/rytr-2026-12-05'))
})

test('Dec 5 adds are placed honestly, checked only where the official page matched, and never read affiliate', async () => {
  assert.equal(by.nightcafe.rank, by['real-esrgan'].rank + 1)
  assert.equal(by['lets-enhance'].rank, by.nightcafe.rank + 1)
  assert.equal(by['qwen-image'].rank, by['lets-enhance'].rank + 1)
  assert.equal(by['sov-omni-1-mini'].rank, by['ibm-granite-speech-5'].rank + 1)
  for (const s of ['nightcafe', 'lets-enhance', 'qwen-image', 'sov-omni-1-mini']) {
    const t = by[s]
    assert.equal(t.added, '2026-12-05', s)
    assert.equal(t.affiliate, false, s)
    assert.equal(t.featured, false, s)
    assert.ok(t.url.startsWith('https://'), s)
    const { status, html } = await get(`/tool/${s}`)
    assert.equal(status, 200, s)
    assert.ok(!/\u2014/.test(html), s)
  }
  assert.ok(by['lets-enhance'].priceChecked >= '2026-12-05')
  for (const s of ['qwen-image', 'sov-omni-1-mini']) assert.equal(by[s].priceChecked, null, s)
  assert.equal(by.nightcafe.priceChecked >= '2026-12-10', true)
  assert.match(by['qwen-image'].pricingNote, /non-commercial/)
  assert.match(by.flux.pricingNote, /FLUX 3\.1 Image Fast from \$0\.015/)
  assert.equal(by.flux.priceFrom, 'from $0.008/img')
})
