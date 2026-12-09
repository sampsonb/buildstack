import assert from 'node:assert/strict'
import { test } from 'node:test'
import tools from '../src/tools.json' with { type: 'json' }

// 2026-12-07 visibility pass: /contact and /privacy-policy, canonical redirects (http, workers.dev,
// trailing slash), sitemap home URL matches its canonical, SoftwareApplication offers from checked
// prices only, Organization contactPoint.
const app = (await import('../src/index.js')).default
async function get(url) {
  const res = await app.request(url.startsWith('http') ? url : `http://local${url}`, { redirect: 'manual' })
  return { status: res.status, location: res.headers.get('location'), html: await res.text() }
}
function ld(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => {
    const d = JSON.parse(m[1])
    return d['@graph'] || [d]
  })
}

test('/contact and /privacy-policy render with canonical, schema, the real email, and no em dash', async () => {
  for (const [p, type] of [['/contact', 'ContactPage'], ['/privacy-policy', 'WebPage']]) {
    const { status, html } = await get(p)
    assert.equal(status, 200, p)
    assert.ok(html.includes(`<link rel="canonical" href="https://buildstack.tier11.com${p}"`), p)
    assert.ok(html.includes('mailto:buildstack@tier11.com'), p)
    assert.ok(!/noindex/.test(html), p)
    assert.ok(!/[\u2014\u2013]/.test(html), p)
    assert.ok(ld(html).some((n) => n['@type'] === type), p)
  }
  const contact = (await get('/contact')).html
  assert.ok(contact.includes('https://x.com/itsbuildstack'))
  assert.ok(contact.includes('href="/submit"'))
  const privacy = (await get('/privacy-policy')).html
  assert.ok(privacy.includes('Google Analytics'))
  assert.ok(privacy.includes('never sell'))
})

test('/privacy redirects to /privacy-policy', async () => {
  const r = await get('/privacy')
  assert.equal(r.status, 301)
  assert.equal(new URL(r.location, 'http://local').pathname, '/privacy-policy')
})

test('footer links Contact and Privacy on every page type', async () => {
  for (const p of ['/', '/tool/claude', '/category/video', '/best/ai-video-generator', '/about']) {
    const { html } = await get(p)
    const foot = html.slice(html.indexOf('<footer'))
    assert.ok(foot.includes('<a href="/contact">Contact</a>'), p)
    assert.ok(foot.includes('<a href="/privacy-policy">Privacy</a>'), p)
  }
})

test('sitemap lists the new pages and uses the canonical home URL', async () => {
  const sm = (await get('/sitemap.xml')).html
  for (const p of ['/contact', '/privacy-policy']) assert.ok(sm.includes(`<loc>https://buildstack.tier11.com${p}</loc>`), p)
  assert.ok(sm.includes('<loc>https://buildstack.tier11.com/</loc>'))
  assert.ok(!sm.includes('<loc>https://buildstack.tier11.com</loc>'))
  const home = (await get('/')).html
  assert.ok(home.includes('<link rel="canonical" href="https://buildstack.tier11.com/"'))
  const llms = (await get('/llms.txt')).html
  assert.ok(llms.includes('https://buildstack.tier11.com/privacy-policy'))
  assert.ok(llms.includes('https://buildstack.tier11.com/contact'))
})

test('http, workers.dev, and trailing-slash URLs 301 to the canonical URL', async () => {
  let r = await get('http://buildstack.tier11.com/tool/claude?x=1')
  assert.equal(r.status, 301)
  assert.equal(r.location, 'https://buildstack.tier11.com/tool/claude?x=1')
  r = await get('https://buildstack.example.workers.dev/about')
  assert.equal(r.status, 301)
  assert.equal(r.location, 'https://buildstack.tier11.com/about')
  r = await get('/about/')
  assert.equal(r.status, 301)
  assert.equal(new URL(r.location, 'http://local').pathname, '/about')
  r = await get('https://buildstack.tier11.com/tool/claude')
  assert.equal(r.status, 200)
  r = await get('/wp-admin/')
  assert.equal(r.status, 403)
})

test('tool SoftwareApplication carries an offer only for checked prices, and never touches rank', async () => {
  let withOffer = 0
  for (const t of tools) {
    const { html } = await get(`/tool/${t.slug}`)
    const app = ld(html).find((n) => n['@type'] === 'SoftwareApplication')
    assert.ok(app, t.slug)
    if (app.offers) {
      withOffer++
      assert.ok(t.priceChecked && t.pricingUrl, t.slug)
      assert.equal(app.offers.priceCurrency, 'USD', t.slug)
      assert.match(app.offers.price, /^\d+(\.\d+)?$/, t.slug)
      if (app.offers.price === '0') assert.ok(t.freePlan === true || t.priceFrom === 'Free', t.slug)
      else assert.equal(t.priceFrom, `from $${app.offers.price}/mo`, t.slug)
    }
  }
  assert.ok(withOffer >= 50, String(withOffer))
})

test('Organization node has a contact point pointing at /contact', async () => {
  const org = ld((await get('/')).html).find((n) => n['@type'] === 'Organization')
  assert.equal(org.contactPoint.email, 'buildstack@tier11.com')
  assert.equal(org.contactPoint.url, 'https://buildstack.tier11.com/contact')
})
