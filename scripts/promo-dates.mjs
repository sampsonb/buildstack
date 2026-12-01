// Promo end-date guard (2026-12-01). Copy that says a price or offer runs "through", "until", or "ends"
// on a date goes stale the day after, and pages then disagree with the calendar. This finds every such
// date in tools.json and src/index.js. The test fails on any end date before the data date (the latest
// updated or priceChecked in tools.json); run `node scripts/promo-dates.mjs` in a daily pass to list
// the ones ending in the next 14 days so they get re-checked on the official page before they lapse.
// Sentences that already say the offer ended, expired, or was due are past tense and are skipped.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON = MONTHS.map((m) => m.slice(0, 3))
const MONTH_RE = `(${MONTHS.join('|')}|${MON.join('|')})\\.?`
// "through March 3, 2027", "until Nov 30, 2026", "ends on ...", "for removal on ...", and ranges like
// "from November 4 to 15, 2026" (the end day counts).
const END_RE = new RegExp(`\\b(?:through|until|ends?|ending|removal|removed)\\s+(?:on\\s+)?${MONTH_RE}\\s+(\\d{1,2}),\\s+(\\d{4})|\\bfrom\\s+${MONTH_RE}\\s+\\d{1,2}\\s+(?:to|through|until)\\s+(\\d{1,2}),\\s+(\\d{4})`, 'g')
const PAST_RE = /\b(?:ended|has ended|expired|was due|were due|were marked|was marked)\b/i
const FIELDS = ['tagline', 'description', 'pricingNote', 'watchOut', 'strength', 'rankReason']

export function promoDates(text) {
  const out = []
  for (const sentence of String(text || '').split(/(?<=[.;])\s+/)) {
    if (PAST_RE.test(sentence)) continue
    for (const m of sentence.matchAll(END_RE)) {
      const [mon, day, year] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]]
      const k = mon.slice(0, 3)
      const mm = String(MON.indexOf(k) + 1).padStart(2, '0')
      out.push({ date: `${year}-${mm}-${day.padStart(2, '0')}`, text: m[0] })
    }
  }
  return out
}

export function dataDate(tools) {
  return tools.flatMap((t) => [t.updated, t.priceChecked]).filter(Boolean).sort().at(-1)
}

export function allPromoDates(tools, src) {
  const found = []
  for (const t of tools) for (const f of FIELDS) for (const p of promoDates(t[f])) found.push({ where: `${t.slug}.${f}`, ...p })
  const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
  for (const p of promoDates(code)) found.push({ where: 'src/index.js', ...p })
  return found.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url)
  const tools = JSON.parse(readFileSync(new URL('src/tools.json', root), 'utf8'))
  const src = readFileSync(new URL('src/index.js', root), 'utf8')
  const today = process.argv[2] || new Date().toISOString().slice(0, 10)
  const soon = new Date(Date.parse(today + 'T00:00:00Z') + 14 * 86400000).toISOString().slice(0, 10)
  for (const p of allPromoDates(tools, src)) {
    const tag = p.date < today ? 'EXPIRED' : p.date <= soon ? 'SOON' : 'later'
    console.log(tag, p.date, p.where, p.text)
  }
}
