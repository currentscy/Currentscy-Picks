# Currentscy Picks — optional Cloudflare Worker backend (V3.6.29)

The GitHub Pages frontend still works independently. This is a **deployment-ready starting point, not a deployed integration**.

## Deployment requirements
1. In your existing Cloudflare account, inspect the original Worker and its existing routes before replacing anything. Deploy this backend as a **separate Worker** to avoid breaking previous services.
2. Create a D1 database and run `backend/schema.sql`. Bind it as `DB` in Worker settings.
3. Configure Worker secrets `ADMIN_TOKEN`, `CFBD_API_KEY`, `STRIKER_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`. Configure `STRIKER_BASE_URL` as a Worker environment variable only after confirming the correct provider endpoint and authentication scheme.
4. Set `GROQ_MODEL` and `GEMINI_MODEL` if needed. Never place API credentials or `ADMIN_TOKEN` in GitHub Pages, URLs, browser local storage or public GitHub files.
5. Deploy `backend/worker.js` as a module Worker. Test `GET /api/health` and public `GET /api/kalshi/markets`; restricted endpoints require `Authorization: Bearer <ADMIN_TOKEN>`.
6. Add a trusted server-side scheduler for simulation batches and pregame prediction archives. Do not call protected endpoints from the browser. Store the backend URL in the frontend only once verified.
7. Validate all provider paths and response schemas before using data in projections.

## API routes
- `GET /api/health` — non-secret configuration flags
- `GET /api/kalshi/markets?event_ticker=...` — public Kalshi market catalog, **not** verified game/player mapping
- `GET /api/source/striker?path=...` — authenticated allowlisted proxy; currently requires verifying StrikerAPI endpoint and header
- `GET /api/source/cfbd?path=/games&year=...` — authenticated allowlisted CFBD proxy
- `POST /api/tactical` — Groq or Gemini structured evidence summary; outputs are **not independently verified**
- `POST /api/predictions/archive` — pregame immutable D1 archive, protected
- `POST /api/simulations/create` — creates an evidence-backed job with target 100,000,000
- `POST /api/simulations/batch` — executes up to 25,000 samples per batch and records idempotent batch IDs
- `GET /api/simulations/status?gameId=...` — completed count and **experimental, uncalibrated** observed frequencies

## Limitations
- 100 million requires **4,000 batches of 25,000**, scheduling, CPU and D1 quotas; free limits may not accommodate that for every game.
- The engine is a preliminary normal/Poisson score distribution. It is **not** a complete tactical simulator and its output is **not calibrated**.
- There is no historical backtest, accuracy grader, automatic scheduler, live verified Kalshi player-market mapping, or production job monitoring in this backend yet.
- StrikerAPI, CFBD, Groq, Gemini may have rate limits or paid tiers; free availability is provider-dependent.
- Keep the existing ESPN frontend intact until this backend is tested. Never report simulated games until `completed` is confirmed.
