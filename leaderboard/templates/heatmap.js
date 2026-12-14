// UNROUTED TEMPLATES. Not imported by src/index.js and not served anywhere.
// Planned launch 2027-01-20, after the SEO freeze: a full heatmap page and a compact top-10 strip
// for the home page. Wiring them in (route, sitemap, links) is a separate, approved change.
import { AREA_LABELS, AREAS } from '../src/core.js'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// 0..100 -> a background from pale to strong green, with readable text.
export function cellColor(score) {
  if (score == null) return 'background:#f3f4f6;color:#6b7280'
  const t = Math.max(0, Math.min(100, score)) / 100
  const l = Math.round(96 - t * 58)
  return 'background:hsl(152,55%,' + l + '%);color:' + (l < 55 ? '#fff' : '#111')
}

function sourceList(heat) {
  return (heat.boards || []).map((b) => '<li><a href="' + esc(b.source_url) + '" rel="nofollow noopener">' + esc(b.label) + '</a>: ' + esc(b.n) + ' models, published ' + esc(b.published_date || 'n/a') + ', fetched ' + esc(String(b.fetched_at || '').slice(0, 16).replace('T', ' ')) + ' UTC</li>').join('')
}

export function renderHeatmapTable(heat, { limit = 40 } = {}) {
  const rows = (heat.models || []).filter((m) => m.overall_rank).slice(0, limit)
  const head = '<tr><th scope="col">#</th><th scope="col">Model</th><th scope="col">Overall</th>' + AREAS.map((a) => '<th scope="col">' + esc(AREA_LABELS[a]) + '</th>').join('') + '</tr>'
  const body = rows.map((m) => {
    const cells = AREAS.map((a) => {
      const v = m.areas[a] ? m.areas[a].score : null
      const srcs = m.cells.filter((c) => (a === 'value' ? c.area === 'value' : c.area === a)).map((c) => c.board + ' #' + c.place + ' of ' + c.n + ' (' + (c.published_date || c.fetched_at.slice(0, 10)) + ')').join('; ')
      return '<td style="' + cellColor(v) + '" title="' + esc(srcs) + '">' + (v == null ? '' : esc(v.toFixed(0))) + '</td>'
    }).join('')
    return '<tr><td>' + m.overall_rank + '</td><th scope="row">' + esc(m.name) + '</th><td style="' + cellColor(m.overall) + '">' + esc(m.overall.toFixed(0)) + '</td>' + cells + '</tr>'
  }).join('')
  return '<table class="lb-heat"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>'
}

export function renderHeatmapPage(heat) {
  return '<section class="lb"><h1>AI model leaderboard of leaderboards</h1>' +
    '<p>Scores are percentile ranks (100 is first on a board) averaged within each area. Hover a cell to see the boards and dates behind it. Updated ' + esc(String(heat.computed_at).slice(0, 16).replace('T', ' ')) + ' UTC.</p>' +
    renderHeatmapTable(heat) +
    '<h2>How this is built</h2><p>' + esc(heat.method) + '</p><h2>Sources</h2><ul>' + sourceList(heat) + '</ul></section>'
}

export function renderTop10Strip(heat) {
  const items = (heat.top10 || []).map((m) => '<li><span class="lb-rank">' + m.rank + '</span> ' + esc(m.name) + ' <span class="lb-score" style="' + cellColor(m.overall) + '">' + esc(Number(m.overall).toFixed(0)) + '</span></li>').join('')
  return '<aside class="lb-strip" aria-label="Top AI models across leaderboards"><h2>Top models across leaderboards</h2><ol>' + items + '</ol></aside>'
}
