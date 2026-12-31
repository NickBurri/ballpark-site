// No event log or visitor identifiers. Keep only daily counts.
const increment = `
  INSERT INTO daily_metrics (day, campaign, language, device, visits, top_clicks, bottom_clicks)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (day, campaign, language, device) DO UPDATE SET
    visits = visits + excluded.visits,
    top_clicks = top_clicks + excluded.top_clicks,
    bottom_clicks = bottom_clicks + excluded.bottom_clicks`;

function respond(status) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return respond(405);
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  if ((site && site !== "same-origin") || origin !== new URL(request.url).origin) return respond(403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return respond(415);
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 256) return respond(413);

  const data = await request.json().catch(() => null);
  if (!data || typeof data !== "object") return respond(400);
  const { campaign, device, language, event, day } = data;
  if (typeof campaign !== "string" || (campaign && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,29}$/.test(campaign)) ||
      !["mobile", "tablet", "desktop"].includes(device) ||
      !["en", "de", "es", "it", "fr", "ru"].includes(language) ||
      !["visit", "top", "bottom"].includes(event)) return respond(400);

  // A page opened just before midnight may convert the next UTC day.
  const now = Date.now();
  const utc = time => new Date(time).toISOString().slice(0, 10);
  const bucket = day === utc(now - 86400000) ? day : utc(now);
  if (!env.METRICS) return respond(503);
  await env.METRICS.prepare(increment).bind(bucket, campaign, language, device,
    Number(event === "visit"), Number(event === "top"), Number(event === "bottom")).run();
  return respond(204);
}
