const headers = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

function authorized(request, password) {
  const encoder = new TextEncoder();
  const expected = encoder.encode("Basic " + btoa("ballpark:" + password));
  const actual = encoder.encode(request.headers.get("Authorization") || "");
  return actual.length === expected.length && crypto.subtle.timingSafeEqual(actual, expected);
}

const num = value => value.toLocaleString("en-US");
const rate = ({ visits, clicks }) => visits ? (100 * clicks / visits).toFixed(1) + "%" : "—";
const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const empty = () => ({ visits: 0, clicks: 0, top: 0, bottom: 0 });

function add(total, row) {
  total.visits += row.visits;
  total.top += row.top_clicks;
  total.bottom += row.bottom_clicks;
  total.clicks += row.top_clicks + row.bottom_clicks;
}

function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row[key])) groups.set(row[key], empty());
    add(groups.get(row[key]), row);
  }
  return groups;
}

function breakdown(title, key, rows, days) {
  const entries = [...group(rows, key)].sort((a,b) => b[1].visits - a[1].visits);
  const body = entries.map(([label, stats]) => {
    let name = escape(label || "Untagged");
    if (key === "campaign") name = `<a href="?days=${days}&amp;campaign=${encodeURIComponent(label)}">${name}</a>`;
    if (key === "language") name = name.toUpperCase();
    return `<tr><th scope="row">${name}</th><td>${num(stats.visits)}</td><td>${num(stats.clicks)}</td><td>${rate(stats)}</td></tr>`;
  }).join("");
  return `<section class="${key}"><h2>${title}</h2><table>
    <thead><tr><th>${key}</th><th>Visits</th><th>Clicks</th><th>Rate</th></tr></thead>
    <tbody>${body || '<tr><td colspan="4">No visits recorded</td></tr>'}</tbody>
  </table></section>`;
}

function chart(dates, rows) {
  const daily = group(rows, "day");
  const peak = Math.max(1, ...[...daily.values()].map(s => Math.max(s.visits, s.clicks)));
  const step = 900 / dates.length;
  const w = Math.min(60, step * 0.74);
  const bars = dates.map((day,i) => {
    const s = daily.get(day) || empty();
    const x = (i + 0.5) * step - w / 2;
    const bar = (n, fill) => {
      const height = 145 * n / peak;
      return `<rect x="${x}" y="${150-height}" width="${w}" height="${height}" rx="2" fill="${fill}"/>`;
    };
    return `<g><title>${day} · ${s.visits} visits · ${s.clicks} clicks</title>
      ${bar(s.visits,"#f9c3ad")}${bar(s.clicks,"#de352a")}</g>`;
  }).join("");
  return `<section><div class="row"><h2>Daily activity</h2><span class="legend">Visits <b>App Store clicks</b></span></div>
    <svg viewBox="0 0 900 151" role="img" aria-label="Daily visits and clicks, peak ${peak}">${bars}</svg>
    <div class="row muted"><span>${dates[0]}</span><span>${dates.length > 1 ? dates.at(-1) : "Today"} · UTC</span></div>
    </section>`;
}

function render(rows, dates, campaign) {
  const stats = empty();
  for (const row of rows) add(stats, row);
  const days = dates.length;
  const filter = campaign === null ? "" : "&amp;campaign=" + encodeURIComponent(campaign);
  const periods = [1,7,30,90].map(n =>
    `<a href="?days=${n}${filter}" ${days === n ? 'aria-current="page"' : ""}>${n === 1 ? "Today" : n+" days"}</a>`).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ballpark · App Store clicks</title><link rel="stylesheet" href="/dashboard.css">
<link rel="icon" href="/assets/favicon.png"></head>
<body><main>
<header class="row"><strong><img src="/assets/icon.png" alt="" width="34" height="34"> Ballpark</strong>Private analytics</header>
<div class="row"><h1>App Store clicks</h1><nav>${periods}</nav></div>
${campaign === null ? "" : `<p>Campaign · <strong>${escape(campaign || "Untagged")}</strong> &nbsp; <a href="?days=${days}">All campaigns</a></p>`}
<div class="summary">
<section>Visits<strong>${num(stats.visits)}</strong></section>
<section>Clicks<strong>${num(stats.clicks)}</strong></section>
<section>Click rate<strong>${rate(stats)}</strong></section>
</div>
${rows.length ? chart(dates,rows) : "<p>No activity recorded in this period.</p>"}
${breakdown("Campaigns","campaign",rows,days)}
<div class="split">${breakdown("Landing language","language",rows,days)}${breakdown("Device estimates","device",rows,days)}</div>
<section class="row"><h2>First button clicked</h2><span>Top &nbsp;<strong>${num(stats.top)}</strong></span><span>Bottom &nbsp;<strong>${num(stats.bottom)}</strong></span></section>
<footer>Each visible page load counts as one visit. Only its first App Store click counts, even if both buttons are used. Click rate is clicks divided by visits. These counts measure outgoing clicks, not confirmed downloads. Blocked or interrupted requests can affect totals.</footer>
</main></body></html>`;
}

export async function onRequest({ request, env }) {
  if (!env.DASHBOARD_PASSWORD || !env.METRICS) return new Response(null,{ status: 503, headers });
  if (!authorized(request, env.DASHBOARD_PASSWORD)) {
    return new Response("Sign in to view Ballpark analytics.", {
      status: 401, headers: { ...headers, "WWW-Authenticate": 'Basic realm="Ballpark analytics"' },
    });
  }
  const params = new URL(request.url).searchParams;
  const range = Number(params.get("days"));
  const days = [1,7,30,90].includes(range) ? range : 7;
  const campaign = params.get("campaign");
  if (campaign && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,29}$/.test(campaign)) {
    return new Response("Invalid campaign", { status: 400, headers });
  }
  const now = Date.now();
  const dates = Array.from({length: days}, (_, i) =>
    new Date(now - (days - 1 - i) * 86400000).toISOString().slice(0,10));
  const { results } = await env.METRICS.prepare(
    "SELECT * FROM daily_metrics WHERE day BETWEEN ?1 AND ?2 AND (?3 IS NULL OR campaign = ?3)"
  ).bind(dates[0], dates.at(-1), campaign).all();
  return new Response(render(results, dates, campaign), {
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}
