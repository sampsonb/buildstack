import assert from 'node:assert/strict'
import { test } from 'node:test'

// 2026-12-07: "Listed on" footer line with link-backs required by free directory listings
// (Twelve Tools badge, TinyLaunch badge, Fazier text link). Static images only, no scripts.
const app = (await import('../src/index.js')).default
async function get(p) {
  const res = await app.request(`http://local${p}`)
  return { status: res.status, html: await res.text() }
}
function listedOf(html) {
  const foot = html.match(/<footer class="footer">([\s\S]*?)<\/footer>/)[1]
  const m = foot.match(/<p class="footlisted">([\s\S]*?)<\/p>/)
  return m && m[1]
}

test('every page type has one Listed on line in the footer with the three link-backs', async () => {
  for (const p of ['/', '/tool/claude', '/category/video', '/best/ai-video-generator', '/vs/chatgpt-vs-claude', '/alternatives/cursor', '/price-changes', '/about', '/contact', '/privacy-policy', '/no-such-page']) {
    const { html } = await get(p)
    const line = listedOf(html)
    assert.ok(line, p)
    assert.equal(html.split('class="footlisted"').length, 2, p)
    assert.ok(line.startsWith('Listed on '), p)
    assert.ok(line.includes('<a href="https://twelve.tools"><img src="https://twelve.tools/badge0-light.svg" alt="Twelve Tools"'), p)
    assert.ok(line.includes('<a href="https://tinylaunch.com"><img src="https://www.tinylaunch.com/tinylaunch_badge_launching_soon.svg" alt="TinyLaunch"'), p)
    assert.ok(line.includes('<a class="txt" href="https://fazier.com">Fazier</a>'), p)
    assert.ok(!/[\u2014\u2013]/.test(line), p)
  }
})

test('badges are light: sized, lazy, no nofollow or sponsored, no scripts', async () => {
  const line = listedOf((await get('/')).html)
  const imgs = line.match(/<img [^>]*>/g)
  assert.equal(imgs.length, 2)
  for (const i of imgs) {
    assert.match(i, /width="\d+"/)
    assert.match(i, /height="32"/)
    assert.match(i, /loading="lazy"/)
    assert.match(i, /alt="[^"]+"/)
  }
  assert.equal((line.match(/<a /g) || []).length, 3)
  assert.ok(!/nofollow|sponsored|ugc/.test(line))
  assert.ok(!/<script/i.test(line))
})
