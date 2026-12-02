// Promo end dates (2026-12-02). Copy that says a price or offer runs "through", "until", or "ends"
// on a date goes stale the day after. promoDates finds those dates in a piece of copy; sentences that
// already say the offer ended, expired, or was due are past tense and are skipped. Used by
// scripts/promo-dates.mjs (daily pass and test guard) and by the "Offers with an end date" list on
// /price-changes, so the page and the guard read dates the same way.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON = MONTHS.map((m) => m.slice(0, 3))
const MONTH_RE = `(${MONTHS.join('|')}|${MON.join('|')})\\.?`
// "through March 3, 2027", "until Nov 30, 2026", "ends on ...", "for removal on ...", and ranges like
// "from November 4 to 15, 2026" (the end day counts).
const END_RE = new RegExp(`\\b(?:through|until|ends?|ending|removal|removed)\\s+(?:on\\s+)?${MONTH_RE}\\s+(\\d{1,2}),\\s+(\\d{4})|\\bfrom\\s+${MONTH_RE}\\s+\\d{1,2}\\s+(?:to|through|until)\\s+(\\d{1,2}),\\s+(\\d{4})`, 'g')
const PAST_RE = /\b(?:ended|has ended|expired|was due|were due|were marked|was marked)\b/i
export const PROMO_FIELDS = ['tagline', 'description', 'pricingNote', 'watchOut', 'strength', 'rankReason']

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

// One row per tool whose pricing note names an offer end date on or after `from`: the soonest such
// date and the clause of the note that states it (split on semicolons). Soonest first.
export function upcomingOffers(tools, from) {
  const rows = []
  for (const t of tools) {
    const clauses = String(t.pricingNote || '').split(/;\s+/)
    let best = null
    for (const clause of clauses) {
      for (const p of promoDates(clause)) {
        if (p.date >= from && (!best || p.date < best.date)) best = { date: p.date, clause: clause.trim().replace(/\.$/, '') }
      }
    }
    if (best) rows.push({ t, ...best })
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.t.rank - b.t.rank))
}
