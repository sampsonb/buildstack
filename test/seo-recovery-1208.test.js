import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// SEO recovery (2026-12-08, Fable plan plus the Search Console read): thin pages are noindex and
// out of the sitemap, template tells are gone, and the dead tier11.com footer link is removed.
const tools = JSON.parse(readFileSync(new URL('../src/tools.json', import.meta.url), 'utf8'))
const app = (await import('../src/index.js')).default
async function get(path) {
  const res = await app.request(`http://local${path}`)
  return { status: res.status, html: await res.text(), headers: res.headers }
}
const NOINDEX = '<meta name="robots" content="noindex, follow"/>'
const DATE_IN_TITLE = /\b20\d\d\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b/
const locs = (xml) => [...xml.matchAll(/<loc>https:\/\/buildstack\.tier11\.com([^<]*)<\/loc>/g)].map((m) => m[1])

test('cut pages stay live but are noindex, follow and out of the sitemap', async () => {
  const sm = locs((await get('/sitemap.xml')).html)
  for (const p of ['/tool/hume', '/tool/writesonic', '/vs/chatgpt-vs-claude', '/vs/cursor-vs-github-copilot', '/pricing/free-plan', '/pricing/up-to-10-a-month', '/pricing/free-ai-agents', '/price-changes/2026-11', '/price-changes/2026-12', '/rank-changelog', '/best/ai-ugc-video-generator', '/best/ai-coding-agent-for-beginners', '/category/coding', '/category/voice']) {
    const { status, html } = await get(p)
    assert.equal(status, 200, p)
    assert.ok(html.includes(NOINDEX), p)
    assert.ok(!sm.includes(p), p)
  }
})

test('kept pages are indexable and in the sitemap', async () => {
  const sm = locs((await get('/sitemap.xml')).html)
  for (const p of ['/', '/tool/cursor', '/tool/chatgpt', '/tool/deepgram', '/tool/inkling-2-small', '/tool/kling', '/vs', '/vs/otter-vs-fireflies', '/vs/lovable-vs-bolt', '/vs/cursor-vs-windsurf', '/vs/runway-vs-kling', '/vs/midjourney-vs-ideogram', '/pricing', '/pricing/free-ai-writing-tools', '/pricing/free-ai-coding-tools', '/pricing/free-ai-video-tools', '/guides/how-celebrity-deepfakes-are-made', '/best/ai-video-editor-for-youtube', '/best/ai-agent-builder', '/category/agents', '/category/writing', '/alternatives/grammarly', '/price-changes', '/price-changes/rytr-2026-12-05', '/methodology', '/about']) {
    const { status, html } = await get(p)
    assert.equal(status, 200, p)
    assert.ok(!html.includes('name="robots"'), p)
    assert.ok(sm.includes(p), p)
  }
  for (const t of tools.filter((x) => x.rankReason)) assert.ok(sm.includes(`/tool/${t.slug}`), t.slug)
})

test('sitemap lists only indexable HTML pages: no feeds or data files, no FAQPage, no dates in titles, no em dashes', async () => {
  const xml = (await get('/sitemap.xml')).html
  const urls = locs(xml)
  assert.ok(urls.length >= 80 && urls.length <= 130, String(urls.length))
  assert.equal(new Set(urls).size, urls.length)
  for (const p of ['/tools.json', '/llms.txt', '/llms-full.txt', '/price-changes/rss.xml']) assert.ok(!urls.includes(p), p)
  for (const p of urls) {
    const { status, html } = await get(p)
    assert.equal(status, 200, p)
    assert.ok(!html.includes('name="robots"'), p)
    assert.ok(!html.includes('FAQPage'), p)
    const title = html.match(/<title>([^<]*)<\/title>/)[1]
    assert.ok(!DATE_IN_TITLE.test(title), `${p}: ${title}`)
    assert.ok(!html.includes('\u2014'), p)
    assert.ok(html.includes('G-W9GBFMHD9D'), p)
  }
  // lastmod only where the date is the page's own change.
  for (const m of xml.matchAll(/<url><loc>https:\/\/buildstack\.tier11\.com([^<]*)<\/loc>(<lastmod>[^<]*<\/lastmod>)?<\/url>/g)) {
    const own = m[1].startsWith('/tool/') || m[1].startsWith('/price-changes')
    assert.equal(Boolean(m[2]), own, m[1])
  }
})

test('no page publishes FAQPage schema, and the visible FAQ stays', async () => {
  for (const p of ['/', '/tool/claude', '/tool/hume', '/vs/lovable-vs-bolt', '/alternatives/zapier', '/best/ai-coding-assistant', '/guides/how-celebrity-deepfakes-are-made']) {
    const { html } = await get(p)
    assert.ok(!html.includes('FAQPage'), p)
    assert.ok(html.includes('id="faq"'), p)
  }
})

test('titles drop checked dates and "not yet checked"', async () => {
  const unchecked = tools.find((t) => !t.priceChecked && !['chatgpt', 'claude', 'grok'].includes(t.slug))
  for (const p of [`/tool/${unchecked.slug}`, '/tool/rytr', '/vs/otter-vs-fireflies', '/pricing', '/pricing/free-plan', '/alternatives/chatgpt', '/best/ai-coding-assistant', '/price-changes/rytr-2026-12-05']) {
    const title = (await get(p)).html.match(/<title>([^<]*)<\/title>/)[1]
    assert.ok(!DATE_IN_TITLE.test(title), `${p}: ${title}`)
    assert.ok(!/not yet checked/i.test(title), `${p}: ${title}`)
  }
})

test('home shows the six newest tools with no Show all count; /best redirects to the guides', async () => {
  const { html } = await get('/')
  assert.equal(/Show all \d+ new/.test(html), false)
  const r = await app.request('http://local/best')
  assert.equal(r.status, 301)
  assert.equal(r.headers.get('location'), '/#guides')
  assert.ok(html.includes('id="guides"'))
})

test('coding and agents guides show the top 10 and point to the category for the full list', async () => {
  for (const [p, cat] of [['/best/ai-coding-assistant', 'coding'], ['/best/ai-agent-builder', 'agents']]) {
    const { html } = await get(p)
    const n = tools.filter((t) => t.category === cat).length
    assert.ok(html.includes(`The top 10 of ${n}. See all ${n} in the <a href="/category/${cat}">`), p)
    const glance = html.slice(html.indexOf('id="decide"'), html.indexOf('</section>', html.indexOf('id="decide"')))
    assert.equal((glance.match(/<article class="card/g) || []).length, 10, p)
  }
})

test('footer: no dead tier11.com link, Listed on line intact', async () => {
  for (const p of ['/', '/tool/cursor', '/about', '/contact']) {
    const { html } = await get(p)
    assert.ok(!html.includes('href="https://tier11.com'), p)
    const foot = html.slice(html.indexOf('<footer'))
    assert.ok(foot.includes('Listed on'), p)
    for (const x of ['alt="Twelve Tools"', 'alt="TinyLaunch"', '>Fazier</a>']) assert.ok(foot.includes(x), `${p} ${x}`)
  }
})

test('data files: fetchable, allowed in robots.txt, X-Robots-Tag noindex, no GA tag', async () => {
  const robots = (await get('/robots.txt')).html
  assert.ok(robots.includes('Allow: /'))
  assert.ok(!/Disallow/.test(robots))
  for (const p of ['/llms.txt', '/llms-full.txt', '/tools.json']) {
    const { status, html, headers } = await get(p)
    assert.equal(status, 200, p)
    assert.equal(headers.get('x-robots-tag'), 'noindex', p)
    assert.ok(!html.includes('G-W9GBFMHD9D'), p)
  }
  const rss = await get('/price-changes/rss.xml')
  assert.equal(rss.status, 200)
  assert.ok(rss.html.includes('<rss version="2.0">'))
  assert.equal((await get('/tool/cursor')).headers.get('x-robots-tag'), null)
})

test('internal links to /?q= search pages are nofollow, and search pages stay noindex', async () => {
  for (const p of ['/', '/?q=write%20blog%20posts', '/?q=translate%20a%20document']) {
    const { html } = await get(p)
    const anchors = [...html.matchAll(/<a [^>]*href="\/\?q=[^"]*"[^>]*>/g)].map((m) => m[0])
    assert.ok(anchors.length >= 1, p)
    for (const a of anchors) assert.ok(a.includes('rel="nofollow"'), `${p}: ${a}`)
  }
  assert.ok((await get('/?q=voice')).html.includes(NOINDEX))
})

test('no affiliate or sponsor is live', () => {
  assert.equal(tools.filter((t) => t.affiliate).length, 0)
  assert.equal(tools.filter((t) => t.featured).length, 0)
})
