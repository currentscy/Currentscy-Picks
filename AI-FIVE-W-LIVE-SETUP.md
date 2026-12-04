# Currentscy Picks — live Who / What / Where / When / Why AI connection

Production source: branch `main`. Do not change the existing Cloudflare Worker domain or replace previous routes.

## Actual status after first integration

- Website: AI 5W analysis card and statistical 5W fallback are in `index.html` and `ai-matchup-ui.js`.
- Worker route code: `worker/ai-matchup.js`, composed onto the existing `worker/index.js`.
- GitHub CI: AI security/schema/module tests and full ZIP backup.
- GitHub Pages deployment: includes the browser-side change after the corresponding successful Pages run.
- Cloudflare: **the new Worker route has not been independently verified as deployed and serving live responses**.
- Existing older `backend/worker.js` Groq/Gemini route is optional and **not** the active production Worker entrypoint.

## Deployment using the existing GitHub provider keys (December 4, 2026)

**Verified:** `GROQ_API_KEY` and `GEMINI_API_KEY` already exist as GitHub Actions secrets and each generated a valid reply. Groq used `openai/gpt-oss-20b`; Gemini used `gemini-3.5-flash-lite`. Do not recreate or paste these keys.

**Production blocker:** Cloudflare still serves `/ai-health` without build revision `gemini35-verified-20261204` and reports `configured:false`. GitHub does not currently expose `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. GitHub Pages deployment is not Cloudflare Worker deployment.

To permit an authorized production release, create a scoped Cloudflare Workers edit token with access to `currentscy-picks-api`, then save it and the Cloudflare account ID to GitHub repository Actions secrets under the exact names `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. **Never paste the token or existing provider keys into the website, repository code, or this chat.**

Run the workflow **Deploy existing Cloudflare Worker with verified Groq and Gemini** on the repository's Actions tab. Select the `DEPLOY_EXISTING_WORKER` confirmation on `main`. It requires a successful code check and pre-release audit of existing Worker script, API health and D1 bindings. The workflow uses `wrangler deploy --secrets-file` to supply the already-stored GitHub Groq and Gemini secrets to the *existing* Worker. It is not a new Worker and does not change the public API hostname. `keep_vars = true` preserves existing dashboard variables; Wrangler preserves other Worker secrets omitted from the file.

The workflow refuses to replace a Worker with unexpected additional resource bindings, refuses to proceed without D1 `PREDICTIONS_DB`, and verifies the published revision, both provider bindings, existing sports health, and a labeled synthetic AI smoke test after deployment. Cloudflare rate limiting/WAF for the public AI route is still recommended before significant public use.

Until that manual release succeeds, the browser will show an accurate data-backed explanation with AI marked unavailable. The repository code is **not proof** that Cloudflare deployed the Worker or ran model inference.

## Safely connect to the existing Worker (Cloudflare account owner)

1. Inspect the actual deployed Worker first. Export/backup its current source and confirm all existing APIs and secrets; the repository baseline might not contain every live custom route. Never overwrite a working production Worker with an unverified reduced baseline.
2. On the existing Worker `currentscy-picks-api`, configure **server-only** secret `GROQ_API_KEY` and/or `GEMINI_API_KEY` (Cloudflare Workers dashboard → Settings → Variables and Secrets). Do **not** put provider tokens in GitHub Pages, client JavaScript, logs or query URLs.
3. Optional: configure `GROQ_MODEL` and `GEMINI_MODEL` as Worker environment variables. Default Groq model in the integration is `openai/gpt-oss-20b` because the old Llama 3.3 70B default was deprecated; confirm provider model access. The default Gemini model is now `gemini-3.5-flash-lite`, verified with the existing GitHub key; older Gemini 2.5 generations returned 404 for this project. The Worker tries 3.5 Flash-Lite when an explicitly configured older model returns 404.
4. Alternatively, provision a Cloudflare Workers AI binding named `AI` on this same Worker and confirm `WORKERS_AI_MODEL` is available.
5. Review Cloudflare rate limits, quota and cost controls for the public read-only `/ai-matchup` endpoint. The code validates data, restricts browser origin, caps input and caches matched evidence, but origin checks alone are **not** abuse-proof authentication. Add a Cloudflare WAF rate-limiting rule before enabling billable public AI use.
6. Deploy the merged `worker/index.js` through the **existing** Cloudflare Worker project after checking route preservation. A local authorized Wrangler CLI may run `npx wrangler deploy` using the included `wrangler.toml`; never commit Cloudflare credentials or a temporary token.
7. From an authorized browser at `https://currentscy.github.io/Currentscy-Picks/`, check `GET https://currentscy-picks-api.johnnybawmie.workers.dev/ai-health`; `configured:true` only means credentials are present, not that inference succeeded.
8. Open an upcoming NFL or NBA matchup's **Prediction** tab. The **Why this prediction?** card must show `Reviewed with Groq`, `Reviewed with Gemini` or `Reviewed with Workers AI` after a successful inference, and display the AI's 5Ws and baseline/defensive/uncertain challenge.
9. If the configured endpoint fails, the card displays the statistical-only 5Ws and an explicit AI unavailable label. This is a safe fallback, **not** live AI reasoning.
10. Monitor and grade forecasts against actual games before claiming calibrated period-winner percentages or market value.

## What the AI may and may not claim

- **WHO:** Which team has the stronger evidence-backed baseline, and which named touchdown candidates have documented recent scoring (not the first scorer unless scoring-order evidence exists).
- **WHAT:** Baseline and defensive scoring possibilities, without altering the quantitative model's scores.
- **WHERE:** Both offenses versus the actual opposing defenses, including uncertainty where pass rush / defender assignments aren't verified.
- **WHEN:** Four quarters and two halves **only when** actual scoring-by-period logs exist; outputs are allocations, not independently calibrated period-win probabilities.
- **WHY:** Citations to the statistics and absences supplied to the model, plus evidence gaps and risks.
- AI outputs are non-calibrated qualitative audits. Kalshi buy prices are a **separate**, strictly matched benchmark, not a source of ground-truth outcome probabilities or guaranteed profitable edges.

## Test commands

```bash
node --test ai-matchup.test.mjs
node --test nfl-situational.test.cjs basketball-picks.test.cjs
node --check worker/index.js
```

Every added source change and test is committed to `main`. The full backup can be downloaded from the `AI Five Questions integration, validation and backup` GitHub Actions run.
