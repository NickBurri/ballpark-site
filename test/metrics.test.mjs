import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { timingSafeEqual } from "node:crypto";
import { runInNewContext } from "node:vm";
import { onRequest as track } from "../functions/api/metrics.js";
import { onRequest as dashboard } from "../functions/dashboard.js";

crypto.subtle.timingSafeEqual ??= timingSafeEqual;
const origin = "https://ballpark-macrotracker.pages.dev";
const visit = { campaign: "pesto_de", language: "de", device: "mobile", event: "visit" };

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("metrics.sql", "utf8"));
  const env = {
    DASHBOARD_PASSWORD: "local-test",
    METRICS: {
      prepare(sql) {
        const stmt = db.prepare(sql);
        return { bind: (...values) => ({
          run: () => stmt.run(...values),
          all: () => ({ results: stmt.all({1:values[0], 2:values[1], 3:values[2]}) }),
        }) };
      },
    },
  };
  function post(data, from = origin) {
    const body = JSON.stringify(data);
    const request = new Request(origin + "/api/metrics", { method: "POST", body, headers: {
      Origin: from, "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)),
    }});
    return track({ env, request });
  }
  function report(search = "", password = "local-test") {
    const request = new Request(origin + "/dashboard" + search, {
      headers: password ? { Authorization: "Basic " + btoa("ballpark:" + password) } : {},
    });
    return dashboard({ env, request });
  }
  return { db, env, post, report };
}

test("daily counters separate campaigns, count both positions, and compute the filtered rate", async () => {
  const { db, post, report } = setup();
  for (const event of ["visit","visit","visit","bottom","top"]) {
    assert.equal((await post({ ...visit, event })).status, 204);
  }
  await post({ ...visit, campaign: "" });
  const result = db.prepare("SELECT * FROM daily_metrics WHERE campaign = ?").get("pesto_de");
  assert.deepEqual([result.visits, result.top_clicks, result.bottom_clicks], [3,1,1]);
  const page = await report("?days=1&campaign=pesto_de");
  assert.equal(page.status, 200);
  assert.match(page.headers.get("Cache-Control"), /no-store/);
  assert.match(await page.text(), /66\.7%/);
  assert.match(await (await report()).text(), /50\.0%/);
  assert.doesNotMatch(await (await report("?campaign=")).text(), /pesto_de/);
});

test("untrusted or invalid events are rejected before writing", async () => {
  const { db, post } = setup();
  assert.equal((await post(visit, "https://example.com")).status, 403);
  for (const bad of [{campaign:"<script>"}, {campaign:"a".repeat(31)}, {event:"unknown"}, {device:"user-agent"}, {language:"xx"}]) {
    assert.equal((await post({ ...visit, ...bad })).status, 400);
  }
  assert.equal(db.prepare("SELECT count(*) n FROM daily_metrics").get().n, 0);
});

test("dashboard fails closed and rejects invalid campaign filters", async () => {
  const { env, report } = setup();
  for (const pw of ["","wrong-pass"]) assert.equal((await report("", pw)).status, 401);
  assert.equal((await report("?campaign=%3Cscript%3E")).status, 400);
  delete env.DASHBOARD_PASSWORD;
  assert.equal((await report()).status, 503);
});

test("one visible visit, first trusted click only, and navigation survives tracking failure", async () => {
  const source = readFileSync("landing/site.js", "utf8");
  const sent = [];
  const buttons = ["top","bottom"].map(store => ({
    dataset: { store }, addEventListener(type, callback) { this[type] = callback; },
  }));
  const document = {
    visibilityState: "hidden", querySelectorAll: () => buttons,
    addEventListener(type, callback) { this[type] = callback; },
  };
  const language = { value: "de" };
  const navigator = { userAgent: "iPhone", sendBeacon(_, body) { sent.push(body); return true; } };
  runInNewContext(source.slice(source.indexOf("function measureStoreVisits")), {
    document, language, navigator, location: new URL(origin), Blob, URL,
    destination: "https://apps.apple.com/app/apple-store/id6792507439?ct=pesto_de",
  });
  assert.equal(sent.length, 0);
  document.visibilityState = "visible";
  document.visibilitychange();
  language.value = "en";
  document.visibilitychange();
  buttons[0].click({ isTrusted: false });
  buttons[1].click({ isTrusted: true, currentTarget: buttons[1] });
  buttons[0].click({ isTrusted: true, currentTarget: buttons[0] });
  assert.equal(sent.length, 2);
  const click = JSON.parse(await sent[1].text());
  assert.deepEqual(click, { ...visit, event: "bottom", day: click.day });
  navigator.sendBeacon = () => { throw Error("offline"); };
  runInNewContext(source.slice(source.indexOf("function measureStoreVisits")), {
    document, language, navigator, location: new URL(origin), Blob, URL, destination: origin,
  });
  assert.doesNotThrow(() => buttons[0].click({ isTrusted: true, currentTarget: buttons[0] }));
});
