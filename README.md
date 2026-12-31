# Ballpark website

Cloudflare Pages serves `landing/` on ballpark-macrotracker.pages.dev. The repository also hosts the GitHub Pages support and app privacy pages.

## App Store click counts

Open `/dashboard` on the Cloudflare site over HTTPS. Sign in as `ballpark` with the production Pages secret `DASHBOARD_PASSWORD`. To rotate, generate a new long random password in a password manager, run `wrangler pages secret put DASHBOARD_PASSWORD --project-name ballpark-macrotracker` and redeploy. Never commit credentials.

Use ad URLs like `https://ballpark-macrotracker.pages.dev/?lang=de&campaign=pesto_de`. Campaign names are case-sensitive, start with a letter or digit, and allow letters, digits, dots, hyphens and underscores up to 30 characters. Use shared ad names only. Never put personal information or per-visitor identifiers in campaign names. A missing, malformed or repeated campaign is counted as untagged. Both download buttons forward valid campaign names to Apple as `ct`.

Each visible document counts once. Refreshing starts another visit. The first App Store click is attributed to the initial language, campaign, estimated device type and UTC day. New clicks on documents more than a day old use the current UTC day. Daily totals in D1 contain no visitor IDs, IP addresses, full URLs or user agents. No cookies or browser storage are used for this measurement. Aggregate counts persist until manually removed. Public events are best effort and may be missing or inflated. Compare trends, not exact counts, with Cloudflare Web Analytics or App Store Connect.

## Development

Run `node --test` with Node 24. For a separate local database, run the following from the repository root with Wrangler 4 and a temporary local-only password in `.dev.vars` under `DASHBOARD_PASSWORD`.

```sh
wrangler d1 execute ballpark-site-metrics --env production --local --file=metrics.sql
wrangler pages dev landing --d1 METRICS=55907b0e-ee9f-4a0b-8e0e-168b6383304f
```

The production D1 binding is declared in `wrangler.toml`. The initial schema is in `metrics.sql`. Only `/api/metrics` and `/dashboard` use Pages Functions. Preview deployments have no production database binding. If analytics is unavailable, App Store links still work directly.
