# Currentscy Picks V3.7.5 — Arsenal shot map and xG

This release is an additive feature on `main`, based on the V3.7.4 NFL-history hotfix.

## Where it appears
Open Soccer → Premier League. The **Arsenal · Shot Map & xG** panel shows:
- Shots for / shots conceded (switch).
- Actual goals vs season xG / xGA and the difference.
- Shot, on-target and located-shot counts.
- An attacking-half grouped shot-location map.

Only Arsenal is enabled in V3.7.5 to bound StrikerAPI credits. The panel is separate from matchup predictions. Its season selection follows the Premier League season start (August).

## Security and data rights
- The browser calls the existing Cloudflare Worker address `https://currentscy-picks-api.johnnybawmie.workers.dev`.
- The Worker invokes StrikerAPI over HTTPS and reads `env.STRIKERAPI_API_KEY` from a **Cloudflare Worker secret**. No API key is committed or exposed to JavaScript.
- The Worker returns binned/grouped spatial statistics, not the original shot-by-shot feed.
- The Worker caches successful response bodies at the edge for 12 hours to reduce provider usage; the browser reuses one response per six hours.
- Backend route: `GET /soccer-shot-map?team=ARS&season=2026&against=0` (or `against=1`).
- Source: https://strikerapi.com/docs/get-shot-map

## Deployment
1. Keep Cloudflare Worker name, domain, and all existing routes unchanged.
2. Confirm the Cloudflare Worker secret `STRIKERAPI_API_KEY` exists (set through Cloudflare dashboard or `wrangler secret put STRIKERAPI_API_KEY`; do not put the key in `wrangler.toml`).
3. Deploy the **existing** Worker project from `main` using the current deployment workflow.
4. Publish the static site from `main` as before.
5. Open Soccer → Premier League and confirm the source returns totals. If the Worker is not deployed or the key is missing, the panel shows an explicit unavailable message rather than fictional data.

### Compatibility
No existing ESPN, NFL, NCAA, soccer prediction, D1, scheduled monitoring, Worker URL, or existing API route was removed or replaced. This adds only a new Worker route and a self-contained UI component.

### Validation
- Static client files: `v375-soccer-shotmap.js` and `v375-soccer-shotmap.css`.
- Worker module: `worker/striker-shotmap.js` wrapped around the monitored production Worker.
- Requires a live StrikerAPI key and deployed Worker for an end-to-end data test.
