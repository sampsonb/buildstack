// The visible FAQ on a page, as { name, acceptedAnswer: { text } } rows. FAQPage JSON-LD was
// removed in the SEO recovery (2026-12-08), so tests read the questions people actually see.
const unesc = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
export function visibleFaq(html) {
  const i = html.indexOf('id="faq"')
  if (i < 0) return []
  const sec = html.slice(i, html.indexOf('</section>', i))
  return [...sec.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>(?:<\/summary>)?\s*<p>([\s\S]*?)<\/p>/g)].map((m) => ({ name: unesc(m[1]), acceptedAnswer: { text: unesc(m[2]) } }))
}
