# Historical release notes

Consolidated from the root at 3a473da098635281b3e28abf277bc3262acbd17d. Historical claims describe their original releases, not current production.

## POSTGAME-DIAGNOSIS-V4.2.28.md

# V4.2.28 — AI postgame diagnosis

A dedicated hourly scheduled diagnosis consumes immutable pregame winner, matchup, upset and NFL/NBA player-leg archives and independently settled official results. It never creates hindsight forecasts. It validates final summary identity, paired observed metrics, archived scoring error, workload/efficiency, draw estimates, and explicitly reported incidents. Groq then Gemini may prioritize category-specific numbered evidence; arbitrary model-generated causes are not published. Deterministic evidence review is labeled separately when a provider is unavailable, with retries and bounded queues. Diagnoses are append-only and original predictions/results stay unchanged. The sport Postgame AI tab and started/completed-match Postgame tab expose the latest reviews. Learning candidates are grouped by sport, model, selection kind, and unique physical game; candidates are hypotheses for future pregame validation, not training labels or automatic weight changes. Existing API/worker addresses are unchanged. Detailed tennis/UFC summary coverage depends on provider availability; player workload is limited to independently graded NFL/NBA matchup legs. Historical diagnoses cannot establish causality or a 90% accuracy target.


---

## README.me


# Currentscy Picks


---

## REPOSITORY-CLEANUP.md

# Stage 4 repository cleanup inventory

Snapshot: fcab2ba7dff3f72cf59fe970ccf60895e675badb. Inventory only; no deletion authorized by this report. Direct HTML references are not a complete dependency graph.

## File counts by directory
- research-ledger: 15797
- (root): 177
- scripts: 83
- .github: 25
- monitor: 19
- ai-core: 8
- worker: 7
- v2: 4
- backend: 3
- storage: 2
- cloudflare: 1
- tests: 1
- workers: 1

## Direct production HTML dependencies — retain
- ai-core/evidence.js
- nfl-player-picks.js
- nfl-matchup-intelligence.js
- nfl-market-compare.js
- ai-matchup-ui.js
- ai-core/ai-theme.css
- period-score.css
- nfl-game-learning.css
- soccer-game-learning.css
- soccer-research.css
- ai-core/tactics.js
- weekly-picks.js
- period-score.js
- ai-core/adaptive.js
- ai-core/events.js
- nfl-game-learning.js
- soccer-research.js
- soccer-game-learning.js
- research-ledger-bridge.js
- basketball-picks.js
- basketball-data.js

## Identical root file contents (same Git blob SHA)
None

## Legacy candidates — not confirmed obsolete
- page-01.txt
- page-02.txt
- page-03.txt
- page-04.txt
- page-05.txt
- page-06.txt
- page-07.txt
- page-08.txt
- page-09.txt
- page-10.txt
- page-11.txt
- page-12.txt
- page-13.txt
- page-14.txt
- page-15.txt
- page-16.txt
- page-17.txt
- page-18.txt
- preview-v2.html
- script-01.js
- script-02.js
- style-01.css
- style-02.css
- style-03.css
- style-04.css
- style-05.css
- v100-injury-compact.js
- v100-ncaa-sportsdataverse.js
- v101-ncaa-evidence-fusion.js
- v102-ncaa-simulation.js
- v103-cfbd-connection.js
- v104-ncaa-cfbd-history.js
- v2-1-hide-nfl-refresh.js
- v2-1-nba-injuries.js
- v2-1-nfl-injuries.js
- v2-2-gold-theme.css
- v2-2-ncaa-advanced-simulation.js
- v2-2-ncaa-availability.js
- v2-2-ncaa-five-leg-engine.js
- v2-2-ncaa-player-diagnostic.js
- v2-2-ncaa-player-research.js
- v2-2-team-logos.js
- v2-3-ncaa-five-leg.js
- v2-3-ncaa-history.js
- v2-3-ncaa-isolation.js
- v2-3-ncaa-layout.css
- v2-3-ncaa-nfl-layout.js
- v2-4-coverage-engine.js
- v2-4-ncaa-evidence.js
- v2-4-ncaa-layout.css
- v2-4-ncaa-layout.js
- v2-5-coaching-data.js
- v2-5-coaching-profiles.js
- v2-5-ufc-cleanup.css
- v2-5-ufc-cleanup.js
- v2-6-coach-matchups.js
- v2-6-ufc-data-readiness.js
- v2-7-dynamic-coaching.js
- v2-7-ufc-history.js
- v2-8-coaching-backtest.js
- v2-8-ufc-tactics.js
- v2-9-coaching-ingestion.js
- v2-9-ufc-outcome-gate.js
- v3-0-espn-diagnostics.js
- v3-0-ufc-validation.js
- v3-1-defensive-charting.js
- v3-1-ufc-final-layout.css
- v3-2-coaching-activation.js
- v3-3-espn-live-selftest.js
- v3-4-defensive-provider-audit.js
- v3-5-ncaa-free-defense.js
- v3-6-ncaa-coaching-research.js
- v3-7-historical-audit.js
- v3-8-model-deployment-gate.js
- v3-9-nfl-layout-and-summary.js
- v375-soccer-shotmap.css
- v375-soccer-shotmap.js
- v4-0-coaching-math.js
- v4-1-clean-prediction-ui.css
- v4-2-evidence-gate.js
- v4-3-coaching-integration.js
- v4-4-sport-isolation.js
- v4-6-release.js
- v4-6-soccer-compact.css
- v4-7-soccer-injury.js
- v4-8-multisport-injury.js
- v4-9-home-league-logos.css
- v4-9-home-league-logos.js
- v5-14-top-five-cards.js
- v5-16-provisional-scores.js
- v5-18-unified-top-five.js
- v5-19-ufc-content-isolation.js
- v5-2-navigation-isolation.css
- v5-3-sport-nav-polish.css
- v5-4-emoji-fallback.css
- v5-4-team-font-colors.js
- v5-compact-sport-navigation.css
- v77.css
- v77.js
- v78.css
- v79.css
- v81.css
- v81.js
- v82.css
- v82.js
- v83.css
- v83.js
- v84.css
- v84.js
- v85-nba-defense.css
- v85-nba-defense.js
- v86-defenders.css
- v86-defenders.js
- v87-daily-three.css
- v87-daily-three.js
- v87-layout.css
- v87-layout.js
- v87-player-research.js
- v87-release.js
- v87-synergy.css
- v87-synergy.js
- v88-premium-theme.css
- v89-matchup.js
- v89-theme.css
- v95-espn-nfl.js
- v95-nfl-sources.js
- v95-nflverse.js
- v95-sportradar.js
- v95-sportsdataio.js
- v96-nfl-integrated.js
- v97-injury-links.js
- v99-ncaa-history-fix.js

## Cleanup gates
Check references in workflows, tests, workers, alternate HTML, dynamic imports and deployment configuration. Preserve historical records and API endpoints. Migrate useful logic, run regression tests, then delete only verified unused files. Do not delete by filename alone.


---

## SOCCER-V410-FIVE-STEPS.md

# Currentscy Picks V4.1.0 — Soccer five-step upgrade

1. **Audit and preserve.** Retain V4.0.9 league schedules, official logos, match outcome model, incident timeline, injury gating, and pregame forecast archive. Do not change Cloudflare Worker routes or API addresses.
2. **Halftime and second-half learning.** Only count completed matches whose goal-event history reconciles exactly with the scoreboard. Record halftime leads later lost, halftime deficits later overturned, and second-half goal margins. Five reconciled source matches per team are the minimum to display a tendency. Send these verified aggregates into future Gemini/Groq research evidence; never infer cardio, coaching or tactical causation.
3. **Goal/assist shortlist.** Derive scoring and explicitly credited assists from source-identified goal events. Rank up to three candidates by observed occurrences in the most recent ten *team matches* with complete event coverage. Never call them verified player appearance rates, market selections, confirmed starters, verified defender matchups or calibrated probabilities without additional source evidence. Empty or insufficient datasets must not fabricate three picks.
4. **Game page architecture.** Keep Prediction focused on team winner, score and live event review. Put halftime/late-game team comparisons in Matchup. Put the goal+assist watchlist in Players, alongside the existing player statistics. Keep individual injuries in Injuries. Preserve black/gold and team-color design.
5. **Release and evaluation.** Run unit, AI evidence, syntax, tab isolation, historic-event validity and production smoke checks. Keep the archived pregame result immutable; update later only via distinct source-timestamped game states. Publish the source ZIP as a GitHub Actions artifact and verify the exact deployed build.

## What V4.1.0 still does not claim

- Verified lineup/starting XI, exact player appearances and minutes, defender-by-defender matchups, or injury replacements are not available in the archived event records.
- Data-derived goal+assist watchlists are **not** completed 3-leg bets. A real 3-leg probability model would require individual appearances, starting lineups, opponent positional defense, dependencies between legs, actual betting thresholds, and chronological outcome validation.
- Single-source ESPN event feeds may omit goals or vary by league. They are rejected for halftime trend analysis when goal counts do not reconcile with final scores.
- Recent-match rankings are empirical descriptions and **not** calibrated probabilities; no demonstrated profitable betting edge.
- V4.0.9's soccer live simulation triggers on observed events/halftime and retains the pregame forecast, but live updates have not yet been observed and settled across a meaningful real-world sample. No automatic model promotion is authorized.


---

## STABILIZATION-V4.2.28.1.md

# V4.2.28.1 stabilization

Backlog recovery: push/manual runs use up to 160 initial/retry records and 48 AI decision attempts, with time and provider-failure guards. Hourly runs use bounded smaller batches. Each eligible settled record is independently diagnosed; unavailable detail and non-AI reviews remain explicitly labeled. No original forecast is rewritten.

Historical replay: a resumable 18-feed scoreboard collector requests seven-day windows across rolling two- or three-year targets, reuses existing unified finals and tennis histories, and records request failures/caps. Compact result-only snapshots are separate from the prediction ledger. The replay is a new results-only research baseline (recent form and venue/surface), not a replay of the full production tactical model. It embargoes previous results by two days as a conservative assumption, holds out later events, and tests bounded single-weight changes on equal paired coverage. Tennis surface is used where present; UFC and tennis have incomplete source coverage. No historical lineup, injury, odds or tactical evidence is inferred.

Production: readiness counts distinct genuine settled games by scope, prediction kind and exact model version. A fail-closed control implements sample, improvement, coverage and 5% weight-change gates plus rollback logic; the production adapter is intentionally not activated until exact feature parity, verified prospective results, and explicit adapter release. The controller is tested, not wired to live automatic deployment. Existing models and Worker/API URLs remain unchanged. The Postgame AI tab displays coverage and learning progress.

Calendar-aligned historical weeks avoid moving-window repetition. Capped or failed weekly responses split into individual dates; completeness is never inferred. NCAA unified ledger aliases map to canonical sports. Scheduled diagnosis reserves queue capacity for retries while processing new decisions.

Live diagnostics revealed HTTP 400 on team range requests. The collector now uses single calendar dates (not repeated date ranges), resumes successful dates, and prioritizes MLB in-season collection while still visiting other dates. Existing individually verified UFC finals can be reused. Recovery immediately processes never-attempted queued AI reviews, while actual provider failures retain cooldown. Historical collection remains incremental and completeness is not asserted.

Prospective factor shadow: immutable pre-kickoff capture compares the genuine archived winner with a fixed experimental +5% defensive-factor multiplier. An overlay changes a winner only when original factor aggregation agrees with the archived pick. Draws and unsupported inputs retain the original pick. This is a research challenger, not the production formula or an automatically deployable weight adjustment. Official settled results are joined by immutable prediction ID, and duplicate physical games per scope/kind/version are counted once.

Provider quotas: diagnosis requests now rotate available providers by actual call counts, persist HTTP 429/503 cooldowns in the existing evidence ledger, respect Retry-After, and skip blocked providers instead of repeatedly spending quota. The AI selects short IDs from prevalidated evidence-supported candidates, reducing malformed output while preserving independent validation. Provider quotas remain externally controlled.

Exact production learning adapter (NBA, NCAA basketball, NHL, MLB): snapshots the real score-model inputs at forecast time, reproduces baseline score/rank, computes the same formula with a fixed +5% defense coefficient, retains baseline when challenger would abstain, and archives both before kickoff. The control only considers genuine matchup archive results. First 100 training games followed by 50 pre-captured independent holdout games (after all training outcomes observed) must demonstrate positive training delta and at least +5 pp holdout gain. One activation policy per sport, with expiry/fail-closed on unavailable configuration. After activation, 50 paired live comparisons with >=3 pp deterioration latch rollback. This is a new research policy, not an accuracy claim. Other sport-specific models, player legs and upset selection are not integrated yet.

NFL production adapter: freezes real ESPN-derived drive input and evidence at forecast time, reproduces score and winner-ranking baselines, and independently tests a +5% nonzero scoring-event relative frequency and a +5% tactical-agreement coefficient. The drive policy uses paired matchup winner accuracy and score error; weekly ranking uses full pre-first-kickoff equal-size Top 5 cohorts and verified results, never individual rank changes as winner improvements. Weekly published selections are immutable and deliberately use original scoring inputs even when the matchup score policy is active. A 100/50 chronological gate and latched rollback apply to both. Missing drive inputs stay baseline. Coaching/individual defender evidence remains limited to available verified features; these two policies do not learn separate weights for every tactical factor.

Weekly rank changes are gated on a new, complete pre-first-kickoff board with equal candidate/baseline count and exact selection parity. Existing published boards are never recaptured as if a new policy selected them. If the slate is incomplete, the weekly board retains original ranking even if the policy is active. Audit verifies the actual published selection before counting a weekly comparison.

NCAA Football production integration: two independent policies reproduce the real college drive-event simulator and opponent-adjusted score fallback, respectively. Both preserve the original baseline unless their own 100/50 prospective evidence gate passes with at least five percentage points improvement and nonworsening score error. Rollback latches at 3-point winner deterioration or >5% score-error deterioration on 50 paired decisions. Daily Top 5 and upset selection stay baseline, separate from matchup score learning. Current production inputs are ESPN scoring, opponent strength, venue, rest and verified drive history; CFBD conference/QB/trench/coaching-specific weights are not consumed by this formula and remain future work. No NFL weights or historical reconstructed results enter this validation.

Soccer production adapter: nine independent competition policies, exact baseline product and Poisson parity, bounded joint +5% coefficient on opponent-normalized attack and defense deviations from neutral. Recent form, venue, rest and verified tactical inputs stay unchanged. Three-way winner, draw, Brier and score error gate. 100 training and 50 later pre-captured holdout games, at least five actual draws and no worsening draw recall, score or Brier loss. Latched rollback on three-point winner deterioration, >5% score/Brier error deterioration or worse draw recall on 50 live paired decisions. No global pooled promotion or knockout advancement validation. Server daily winners/upsets remain baseline; separate board validation still required. Goal rates are model-derived, not event-level measured xG. No new external feeds.

Soccer learning requires explicit official regulation-time proof (completed period 2, no extra-time or shootout markers). Ambiguous or extended matches do not enter the policy sample, even if the existing outcome ledger records a result. Older records without proof remain excluded.

Tennis/UFC production learning: six verified ATP/WTA hard, clay, grass profiles plus separate UFC detailed statistics and career fallback. Fixed +5% surface, wrestling, or cross-promotion Elo coefficient; original eligibility gates preserved. Candidate abstentions retain baseline. Native weighted tennis build keeps set projections coherent. Immutable matchup archive distinct from original daily board. Explicit gender or dated singles rankings required for upcoming tour proof; inferred surfaces excluded. Career-only picks remain ineligible for Top 5. Independent 100/50 prospective gate, +5 pp improvement, latched -3 pp rollback. No board or upset promotion; no additional factor-specific policy or historical data completeness claim.

Regression compatibility: optional tennis IDs in secondary enrichment are handled without assigning a guessed tour. Preserve previous verified tour and distinguish newly observed surfaces from inferred surfaces. Both individual adapters fail closed on unrecognized profiles or invalid UFC prior-fight identity/time.

Step 6: harden archive capture time (not old pinned board time), strict finite numeric gates and official score settlement, separate legacy kind groups, publisher retry limit 12. Prospective selection shadow captures full qualified Top Winners/Upset pool on first actual publication, a fixed +5% ranking-only evidence-depth boost, equal selection count, official result and published baseline parity, deduplicated physical games. NFL weekly winners continue native weekly-specific test. Player comparison uses native rank and identical quality/personnel/verified quote/correlation gates, fixed +5% ranking-only stress-quality boost, freezes candidate and baseline legs, grades both from exact official final box score, counts independent game cohorts rather than correlated legs. System verification report reads all initial policy manifests and separate selection/player reports. Research selection and player promotion remain off pending independent evidence and validated promotion integration. All additional tactical weights are not implied adjustable.

Selection policy promotion: all 35 independent top/upset scope groups (NFL top remains its specialized weekly policy) now have live hold/active/latched rollback state. First actual board only; published candidate must match frozen order and equal count, validated against official results. Stale or invalid policy falls back to original ordering. Holdout 100/50, +5 pp improvement, -3 pp rollback on 50 later selections. No change to already-published boards. Player policy remains shadow-only until its own promotion integration.

NFL/NBA player selection promotion integrated: separate game-level policies with equal leg count and unchanged native eligibility, exact quotes, lineup and correlation gates. Frozen original and candidate legs, official final settlement for both, and actual published selection parity. Activation on new game cohorts only after 100/50 independent games and +5 pp game-weighted leg improvement without worse perfect-board frequency. Rollback on -3 pp leg deterioration or worse perfect-board frequency after 50 paired activated games; latched and fail-closed if manifest stale. No joint odds or market settlement inference.

Final engineering closure: calendar query coverage reports checked/nonempty/empty/failed/capped/unqueried dates without equating HTTP success with dataset completeness. Historical tennis replay requires explicit verified tour and exact ESPN route; previously stored unverified rows excluded from eligible replay (original sources and Git history retained).

Final capture reliability: pinned daily boards no longer suppress subsequent matchup collection. Tennis new boards use the actual publication timestamp, exclude started matches and retain previously published boards. Detailed summary recovery now retries individual sports as well; already reviewed records are not resent to AI unless independently verified detail is recovered.

Release gate: independently checks all 62 expected policy manifests (25 model, 35 selection, 2 player), actual active-policy authorization, stale/missing/invalid and rollback states, unique inventory, initial diagnosis completeness and historical coverage reporting. Engineering may be declared ready for next-version development only with these integrity checks and regression tests passing. Prospective sample collection, externally controlled provider quotas, incomplete historical coverage and additional tactical-factor adapters remain separate empirical/data work; automatic policy activation never bypasses individual validation. This is not a claim of 90% accuracy or live validation.


---

## UPSET-INTELLIGENCE-V4.2.27.md

# V4.2.27 — Multi-sport upset intelligence

Shared pregame upset snapshots use independently generated existing sport forecasts and exact market-identified underdogs. No candidate is generated without a valid pregame market and at least one supporting model factor. Soccer retains a separate draw outcome. Tennis/UFC retain ranking scores only. Generic Kalshi series candidates are fail-closed: ambiguous or unavailable markets yield no pick. The browser shows daily all-league soccer rankings assembled from independently published league boards and marks incomplete coverage; each league keeps its own board. NFL uses the existing official week cohort. Every other sport uses the Pacific calendar day. The first nonempty shared upset board is retained, with immutable separate `kind: upset` audit records and normal official-result reconciliation. Existing winner publication, worker addresses and game/parlay functionality are unchanged. No model is calibrated or automatically promoted by this release. Live market coverage, prospective accuracy and sport-specific tactical inputs remain subject to validation.

Global soccer rankings are also published and audited under `soccer:all` when all nine league boards are available; an incomplete browser aggregation is explicitly provisional. Same-day duplicate opponent pairings are rejected instead of guessing market identity. Shared board snapshots retain compact forecast and fixture fields. Scheduled reevaluations preserve the first board and append material pregame changes to `upset-revisions`; this is a scheduled comparison, not an instant injury-event trigger.

Global publication records its actual capture time and excludes matches already underway; original league observation time is preserved separately. Upset cards surface material scheduled revisions, and winner cards show an independent upset-risk note when the published candidate reaches the conservative screening threshold. Tennis validation now checks the intended collapsed details and renders a shadow backtest only when real report data are present.


---

## V375-SOCCER-SHOTMAP.md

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


---

## V376-RELEASE-ROADMAP.md

# Currentscy Picks — V3.7.6 release audit and next roadmap

**Audit date:** 2026-12-04 UTC  
**Release branch:** `main` only  
**Public site:** https://currentscy.github.io/Currentscy-Picks/  
**Code:** https://github.com/currentscy/Currentscy-Picks  
**Release scope:** Safely publish durable research and Gemini/Groq evidence-based *advisory* NBA/NFL 5W game reviews without changing the existing production prediction math, worker addresses, or design.

## V3.7.6 — verified release acceptance

| Requirement | Status | Evidence |
| --- | --- | --- |
| V3.7.6 displayed on GitHub Pages | PASS | GitHub Actions public website smoke run #47416892410: HTTP 200, version visible |
| Game review archive delivered to site | PASS | Same smoke run confirmed JSON + browser bridge HTTP 200 |
| AI-generated game reviews | PASS, advisory only | `research-ledger/ai/game-reviews.json`, generated 2026-12-04T20:18:32Z: 28 successful reviews; Gemini and Groq both used |
| Historic NFL score data | PASS, single-source only | `research-ledger/nfl-backfill-status.json`: 190 final NFL games in ledger, 0 failed daily date requests |
| Data collection, reconciliation and archive | PASS for scheduled foundation | `research-ledger/integration-health.json`: available layers, reports and archives refreshed |
| Retry-safe main-branch publication | PASS in workflow tests | `scripts/publish-research-ledger.py` and seven unit tests; latest workflow #47417224360 passed |
| NBA/NFL AI review tests and browser integration | PASS | `scripts/test_research_ai_review.mjs` and `scripts/test_research_bridge.cjs`, workflow #47417224360 passed |
| Full release ZIP backup | PASS | GitHub Actions workflow #47417224360 artifact `Currentscy-Picks-V3.7.6-Backup` (subject to GitHub's retention window) |
| Latest Pages deployment on `main` | PASS | GitHub Pages deployment for commit `9495fb7bf53c33a8d2ef176d699f0e5759cbf00e` succeeded |
| Independently verified provider/player evidence | **NOT READY** | `research-ledger/stage2/quality.json`: 0 model-eligible observations, no authenticated lineups or injuries |
| Cloudflare live AI health | **NOT READY** | Public smoke reports `cloudflareConfigured: false`; AI cross-check previously showed Cloudflare 403 |
| AI candidate promoted into production predictions | **NOT READY BY DESIGN** | 0 paired scored candidate cases and production gate closed; existing live formula preserved |

**Production safety:** 237 saved pregame forecasts and 200 scored outcomes in the latest stage3/4 reports. The baseline is being measured, but this is not independently verified evidence, player-level matchups, model validation, or proof of superior picks. No live formula should change until verification, clean chronological holdouts, calibration and release gates pass.

## Proposed 10-phase project roadmap (re-baselined)

This is a *project-wide* roadmap, not the research-ledger's separate Stage 1–5 data-processing names. A usable foundation does not equal production-proven predictions.

1. **Website and consistent mobile UI** — *foundation running; complete interactive per-sport regression still required*. Preserve existing black/gold base and sport/team accents.
2. **Schedules and multi-sport data gateway** — *integrations exist; provider coverage and each sport need end-to-end checks*. Keep existing Worker/API URLs unchanged.
3. **Evidence collection and historical archive** — *running, ESPN-centric and incomplete*. Source timestamping/history retained; independent verification missing.
4. **Forecast capture, outcomes and feedback** — *running for some sports*. 237 archived pregame forecasts, 200 scored; expanded reliable coverage needed.
5. **AI 5W advisory second-pass reviews** — **V3.7.6 delivered for NBA/NFL**. 28 qualified advisory reviews. AI cannot claim evidence not present or silently change a prediction.
6. **Trusted provider identity, injury, lineup and player evidence** — **NEXT: V3.7.7**. Verified provider registry, licensed/authorized source adapters, team/player ID crosswalks, timestamped observations, freshness and conflicts.
7. **Tactical matchup feature engine** — *planned*. NBA pace, rotation/defense; NFL QB/OL/DL/coverage; player minutes/opportunities; precise reasons and scenario deltas; deterministic fallback if a feed fails.
8. **Candidate model, calibrated probabilities and chronological validation** — *planned*. Pair candidate vs baseline on the same pregame games. Repeated holdout checks, intervals, sport-level accuracy/coverage and audited provenance. No promotion on 200 samples alone.
9. **Sport-by-sport parity** — *planned*. Complete NCAA football/basketball, soccer, NHL, UFC, tennis, MLB independently, with their own fit-for-sport data and scenarios. No claiming connected when only schedules are available.
10. **Gated production rollout and operating quality** — *planned*. Regression tests per game screen, failure alerts, performance, rollback, trusted monitoring, backup retention and release approval before production AI changes.

**Current project checkpoint:** Phase 5's advisory AI milestone is delivered, Phases 1–4 have partial-to-working foundations, and **five major project phases (6–10)** remain for a production-validated, fully multi-sport system. A more fine-grained implementation plan follows.

## V3.7.7 priority: Trusted Evidence Bridge

Deliver as six concrete acceptance steps:

1. **Audit source coverage** — inventory live availability of team roster, injuries, projected/confirmed starters, player logs and advanced defense/possession/line data by sport; distinguish verified data from missing.
2. **Cross-source identity and licensing** — provider registry, explicit event/team/player crosswalks, source authentication rules and legally usable APIs. Never match players just by display name.
3. **Immutable pregame evidence** — record observation time, kickoff, game/team/player identity, source URL, change history, and independent cross-check; do not allow post-kickoff features to leak backward.
4. **Truthful NBA/NFL tactical comparisons** — compute only from verified timely data; attach source-backed H2H, player impacts, projected scores, deciding factors and explicit upset/failure cases. Missing data lowers confidence instead of producing guesses.
5. **Shadow predictions and outcome reconciliation** — run candidate alongside baseline but never overwrite live picks; daily results and calibrated metrics. Do not show unsupported percentages.
6. **End-to-end release gate** — automated unit + UI + Pages + Worker smoke and ZIP backup; prove no loading regressions, no broken sports, and no changes to protected Worker/API URLs, then commit exclusively to `main`.

**Definition of done for V3.7.7:** Verified time-stamped injury/lineup/player evidence reaches research ledger for at least one sport and selected real games; UI displays source and freshness; missing evidence is labeled correctly; an independently reproducible audit passes. **Not** approval to promote an AI model automatically.

## Operational constraints

- All work and release verification on `main`. Preserve website style/functionality and Worker/API endpoints.
- Keep Gemini/Groq as evidence challengers and explanation writers, never inventing injuries, props or precise winner probabilities.
- Avoid exposing access tokens or committing provider credentials.
- Cloudflare AI secrets/403 cannot be considered fixed until the actual binding and endpoint pass a live check.
- A completed GitHub Actions job and HTTP-200 deployment alone do **not** prove per-sport correctness or independent data provenance.
- Maintain ZIP backups for meaningful releases. These expire under Actions retention and are not permanent offsite storage.


---

## V4.3.0-TACTICAL-INTELLIGENCE.md

# Currentscy Picks V4.3.0 — integrated tactical intelligence

## Scope
All nine sports and 18 sport/competition routes share the tactical evidence contract, scheduled collector, immutable pregame fixture snapshots, read-only game tab and prospective result comparison. NBA/NCAA basketball derive estimated possessions, points per 100 estimated possessions and effective field goal rate from identity-matched finals. NFL/NCAA football use passing, rushing, protection, execution and situational efficiency; NFL adds timely fixture-linked advanced metrics and historical coaching context when available. Soccer uses chance creation, goals/xG, possession and verified source-reported tactical observations. NHL uses shots, special teams and activity; MLB uses contact, plate discipline, power, runs and fielding. Tennis/UFC use native model features recorded with new immutable forecasts; no reconstruction of missing native inputs. Personnel, market and player contexts remain separately source-labelled. Missing exact defender assignments, starting goalies/pitchers, verified lineups or other unavailable evidence are explicitly disclosed.

## Model integrity
The tactical challenger compares distinct evidence domains at equal weight, abstains without two directional domains or when edge is too small, and never changes the original numerical forecast, market selection, or pinned Top Winners/Upsets. First eligible pregame challenger is evaluated against the same archived matchup and independently settled result. No historical backdating, probability calibration claim, exact future coverage claim, or automatic promotion from advisory results. Existing 62 production policies and their prospective gates remain intact. Postgame AI can cite the corresponding pregame tactical snapshot as an advisory signal, never as a proved cause.

## Operating contract
Hourly at minute 38, bounded to 18 prioritized fixtures and 210 distinct requests, with per-request timeout, historical summary cache, immutable revisions and conflict-safe publication. A successful request or an adapter being present is not evidence of complete provider coverage. Sport-specific report lists actual coverage, missing dimensions, captured/settled comparisons and productionChanged=false. Existing Worker and API addresses remain unchanged. Future independently validated tactical policy release required before modifying prediction math.

Final regression fix: legacy build-number checks accept V4.3.0; NFL advanced source timing is evaluated separately from the initial evidence timestamp. QB1 and formation evidence are explicitly source-reported; detailed injury lists remain in Injuries. A partial lineup does not establish complete starting personnel.


---

## V4.4.0-BACKTEST-CALIBRATION.md

# V4.4.0 historical backtesting and probability calibration

- Existing result ledger: 18 competition feeds, multi-season collection remains resumable. Results-only historical form/venue and Elo research model uses an assumed two-day observation embargo, monthly expanding-window fitting and strictly later tests. Retrospective records are not live or production-parity forecasts. Soccer historical scoreboard outcome is not guaranteed regulation-time outcome.
- Actual prediction archive: first immutable decision per physical game, scope, selection kind, model version, source model, recorded policy identity and raw-probability availability. Explicit source route, identity/score consistency, observed timestamps, and soccer regulation proof are required for calibration. Top winners, upset and matchup cohorts remain separate. NFL/NBA player threshold research uses one eligible leg per game per metric/direction, never joint probabilities.
- Monotone regularized logistic mapping converts rank to selected-outcome probability; original raw estimates are not silently treated as calibrated. 100 train, 50 chronological holdout, 50 additional frozen prospective decisions; both proper scores must improve over training base rate by 0.005, calibration error <=0.10, sufficient hits and misses, no worsening against available explicit raw estimates. Actual forward predictions are frozen and written before kickoff. No production weight or selection changes. A failed forward cohort is latched rejected. Active display rolls back after 50 later captured decisions if proper scores degrade or calibration error >0.15; stale/invalid manifests fail closed. Validation applies to a selected outcome, not a complete mutually exclusive probability vector. No promise of 90% accuracy.
- Hourly workflow at :55 Pacific-independent UTC schedule; source archive, replay, proper scoring, reliability bins, Wilson intervals, coverage and calibration status in Backtesting tab. Calibrated estimate appears in Prediction only for a matching pregame archived active-display capture under a currently authorized manifest. Original worker and API addresses and all 62 weight/selection policies retained.

Legacy soccer recovery: fetch the exact archived source scoreboard (up to 24 distinct requests per run); require identical fixture ID, kickoff within 15 minutes, venue identities, result, score and explicit regulation period. Store independent append-only proof records without overwriting the original settlement. Calibration sees the later proof observation timestamp, never a backdated verification. Unavailable proof remains excluded.


---

## V4.5.0-LIVE-INTELLIGENCE.md

# V4.5.0 — live intelligence and prospective score correction
- Existing weekly and daily publication, APIs, and immutable predictions stay unchanged.
- NFL Top Winners and Top Upsets show source-identified ESPN score, clock, possession and play snapshots when available, with observation time and stale label. Kalshi quote matching uses the existing exact-fixture matcher in an explicitly live-only mode; pregame checks stay unchanged.
- Scheduled five-minute workflow is best effort, not a streaming feed or guaranteed latency. Final outcomes remain in existing source-final pick audit. Live observations append to a separate immutable history.
- NFL score challenger uses completed pre-kickoff history, shrinks small samples, adjusts for opponent history before each historical game, and compares on future captured matchup records only. It never replaces the published scores or changes rankings automatically.
- Score validation reports paired point and margin MAE and winner accuracy, chronological cohorts (100 training, 50 later holdout minimum), and requires at least 5% point MAE improvement with no margin or winner degradation. Eligible means review only, not automatic deployment.
- Existing sport-specific calibration and postgame diagnosis remain in use; no claim of live parity for non-NFL sports. No verified edge or calibrated probability is inferred from a ranking score.
- Deployment verification and historical/forward sample maturity must be checked separately.


---

## V4.5.1-DATA-RELIABILITY.md

# V4.5.1 — Data completeness and prediction reliability

Scope: 18 competition feeds across nine sports. The release improves historical collection classification, race-safe calendar publication, and evidence coverage reporting. Existing pregame predictions, weekly/daily boards, APIs and model weights remain unchanged by this release.

* Historical collector distinguishes empty team schedule responses, nonempty but unusable source data, inconclusive individual-sport responses and capped responses (including range fallback).
* Calendar windows merge by their own timestamps, preserving separately recovered dates.
* Matchup/top/upset cohorts are reported separately; source freshness, tactical evidence, personnel/workload, player selection and parlay correlation coverage are visible. Tour-specific tennis evidence is not inferred from an undifferentiated archive. NFL/NBA parlay data is not generalized to other sports.
* No missing evidence is represented as zero accuracy, no claim of verified complete datasets, and no new automatic activation. Coverage does not establish predictive accuracy.
* Existing replay and settlement workflows continue collecting; dedicated tests and public smoke checks verify changes. Empirical improvement requires future source observations and validation.


---

## V4.5.2-PROVIDER-VERIFICATION.md

# V4.5.2 — Sports and API connection verification

This release implements Phase 2 connection verification as a separate, read-only audit. No Worker URL, API address, existing saved prediction, schedule cadence, or model weight is replaced. No Worker deployment is attempted without independently verifying bindings.

- 18 competition scopes: daily ESPN scoreboards, known archived fixture cross-check, exact-team summary identity, and team schedule fallback where applicable.
- ATP/WTA require explicit tour evidence; missing/empty/offseason results do not count as successful payloads.
- Public Worker health, AI health, CFBD, FPL, TheSportsDB, API-Football, Striker health, UFC independent-source status, public Kalshi and existing NFL/NBA market routes, NFL personnel.
- Existing direct Gemini/Groq credential diagnostics on release/manual workflow runs; sanitized results only. Direct inference does not verify Worker bindings.
- Browser CORS, HTTP status, observation time, response age, and source timestamp type are distinct. Gateway retrieval is not a verified upstream timestamp.
- Archive fallbacks are labeled as archived rather than live/independent; live failures remain explicit.
- Compact audit in Model Accuracy tab; scheduled every three hours; no artificial completion when routes remain unsupported, rate-limited or unverified.


---

## V4.5.3-HISTORICAL-RECOVERY.md

# V4.5.3
Prioritized historical recovery and postgame diagnosis. NFL prospective score research separates raw and opponent-adjusted form, uses a conservative offense/defense blend, identity-checked historical drive evidence, bounded turnover and pressure adjustments when available, and explicit QB risk. QB uncertainty is recorded rather than inventing a backup penalty. Existing predictions, scores and rankings are unchanged; new challenger is inactive pending independent chronological validation. Final NFL winner/upset cards grade saved selections and separate the observation timestamp. No API changes.


---

## V400-RELEASE-STATUS.md

# Currentscy Picks — V3.7.7 → V4.0.0 release and evidence audit

Audit date: 2026-12-04 (UTC). All code and release assets are on the repository's **main** branch. Existing Cloudflare Worker URL, GitHub Pages URL, D1 binding, and production scoring formula were not changed.

## What has shipped

| Version | Scope shipped to main | Acceptance evidence |
|---|---|---|
| **V3.7.7** | `ai-core/evidence.js` independently checks provider allowlist, HTTPS host, explicit mapped event IDs, source-observation IDs, entity IDs, timestamps, exact cross-provider agreement and conflicts. Single source fails closed. | `ai-core/evidence.test.cjs` passes in V4 CI |
| **V3.7.8** | `ai-core/tactics.js` provides AI-first source-constrained scenario selection, matchup explanations, disagreement flags and stable numeric baseline; `ai-core/ai-theme.css` gives the compact game-page UI; `index.html` mounts it before score cards. | `ai-core/tactics.test.cjs`, `ai-matchup.test.mjs`, and static JS checks pass |
| **V3.8.0** | `scripts/ai-shadow-evaluation.mjs` pairs real archived pregame records with recorded outcomes, excludes post-kickoff leaks and evaluates AI-conditioned *shadow* scenarios. The release gate remains closed where independent evidence is absent. | `scripts/ai-shadow-evaluation.test.mjs` and CI shadow no-promotion checks pass |
| **V4.0.0** | `research-ledger-bridge.js` maps league-qualified sports, Gemini/Groq research expands to qualified NHL, NBA, NFL, NCAA football/basketball, soccer leagues and MLB scoreboards. The site displays **BUILD V4.0.0** and loads the AI-first analysis, preserving existing fallbacks and game functions. | GitHub Pages public smoke run #47420284348 passed; V4 integration suite run #47420161281 passed with uploaded `Currentscy-Picks-V4.0.0-Backup` |

New browser test and integration coverage: `ai-core/flow.test.cjs`, `scripts/v400-static-assert.mjs`, `.github/workflows/v400-ai-foundation-ci.yml`. The scheduled Gemini/Groq review publisher still reconciles changes against moving main rather than overwriting older pregame predictions. V4's sport-specific prompts forbid inventing tactical data that the observed scoreboards do not contain.

## What has NOT been independently verified or activated

- **Cloudflare live AI**: The successful public-site smoke test reported `/ai-health` HTTP 200 with `configured: false`. Github-side Gemini and Groq reviews are a separate workflow and do not prove that Cloudflare Worker secrets are bound, nor that its endpoint is serving live AI replies.
- **Two-source player/injury verification**: Stage 2 quality report has **0** independently eligible observations. The validator is implemented, but there is no authorized independent provider registry + provider-event/player crosswalk in production. Do not label a single ESPN observation as verified.
- **Live prediction model promotion**: Historical baseline scoring has begun. There is **no independently audited paired AI candidate sample**, no trustworthy full player-level validation, and no safe justification to override displayed score/probabilities with LLM guesses. This is a deliberately closed release gate.
- **All-sports LLM coverage**: Two-team scoreboard sports now use the shared research path where enough complete history exists. UFC and tennis do not have enough comparable game-level completed data for the same rule. No LLM fight/tennis prediction should be fabricated.
- **Player-level tactical certainty**: OL/DL, QB injury, individual defender matchups, official starting lineups, NHL goalies, soccer xG, pitcher matchups and player prop probabilities require dedicated authenticated data feeds, timestamps and measured accuracy.

## Correct architecture

```
Verified source registry and timed observations
    |  (reject untrusted source/late data)
    v
Research ledger -- identity, archives, outcomes, conflicts
    |  (keep baseline and candidate snapshots separate)
    v
Gemini/Groq evidence challenger -- who, what, where, when, why + uncertainties
    |  (AI chooses descriptive tactical scenario; numeric overrides gated)
    v
AI Foundation on game page -> fallback score + explicit source grade
    |
Shadow validation -> chronological holdout -> audited calibration
    |
Human-approved promotion and rollback -> future production model
```

**The AI-first presentation and advisory challenger are operational. A fully independently verified, AI-controlled numerical prediction engine is not yet production-ready.** Claiming otherwise would require inventing source confirmation, model accuracy, or credentials.

## Remaining acceptance requirements

1. Configure authorized two-source provider connections and exact event/player identity crosswalks; confirm real-game pre-kickoff freshness and cross-source agreement.
2. Restore Cloudflare Worker live AI by auditing secrets, Access/WAF 403 policy and existing production deployment authorization. Preserve original API addresses and all existing routes.
3. Publish independently verified player/injury/lineup observations and game outcomes; test per-sport feature coverage, scoring accuracy, simulation stability and uncertainty.
4. Build 200+ genuinely paired independently audited prospective candidate observations (minimum review threshold, **not** itself proof of model superiority), chronological holdouts, statistical comparisons and rollback gates.
5. Extend legitimate fight/tennis and other off-season feeds sport-by-sport. Only mark the full numerical V4 production milestone accepted once all checks pass.

## Useful entry points

- Website: https://currentscy.github.io/Currentscy-Picks/
- Source: https://github.com/currentscy/Currentscy-Picks/tree/main
- Passing public smoke: https://github.com/currentscy/Currentscy-Picks/actions/runs/47420284348
- Passing V4 integration and ZIP backup: https://github.com/currentscy/Currentscy-Picks/actions/runs/47420161281

No credentials, secret keys, unverified injury assignments, or fabricated percentages are committed to the repository.


---

## V95-NFL-FOUR-STEPS.md

# V95 NFL multi-source upgrade — four stages

This is a **development branch**, not a verified four-provider live connection.

1. **nflverse** — adapter definition for historical play-by-play and player usage. Data is not fetched by the browser; review commercial rights before public deployment.
2. **SportsDataIO** — subscription-based injuries and active depth charts; credentials must stay in a server-side secret. No account/key configured.
3. **Sportradar** — subscription-based live game, injury, and player data; credentials must stay server-side. No account/key configured.
4. **ESPN** — existing unofficial public feeds remain as secondary sources, not proof of commercial data rights.

New `v95-nfl-sources.js` exposes `window.CurrentscyNFLV95`: a strict normalized-record verifier, source conflict detector, and five-leg readiness check. All records require source URL, timestamp, game/player IDs, public/commercial authorization, and provider identity. Premium feeds also require a server-verification flag.

**Not done:** actual provider subscriptions, backend API endpoints, credential setup, real-world multi-provider joins, individual CB assignments, walk-forward calibration, cross-leg correlation modeling, and production testing. The module does not change existing predictions, display fabricated probabilities, or claim a PFF connection.

Next implementation requires selecting a backend and obtaining commercial licenses. Before deploying any licensed data, confirm the provider's terms for derived predictions and public display. The current public main branch remains unchanged.


---

## V95-STEP1-NFLVERSE.md

# V95 Step 1 — nflverse player history

**Implemented:** Python downloader `scripts/v95_nflverse_ingest.py`, GitHub Actions workflow `.github/workflows/v95-nflverse.yml`, and read-only browser adapter `v95-nflverse.js`.

Source: [nflverse player stats release](https://github.com/nflverse/nflverse-data/releases/tag/player_stats). The collector discovers the CSV release asset for the specified season, validates essential columns and minimum record count, then writes `data/v95-nflverse-player-stats.json` atomically. It preserves the five most recent weekly rows per player, provenance and UTC collection timestamp.

**To activate:** Run the GitHub Actions workflow manually for branch `v95-nfl-multisource` with season 2026, or run `NFL_SEASON=2026 python scripts/v95_nflverse_ingest.py` and commit the output. Note: GitHub's scheduled workflows run from the default branch; the schedule in this development branch will **not** run automatically until the workflow is present on the default branch. GitHub Actions may also require repository workflow permissions.

**Not yet verified:** live release asset name/schema, workflow execution, generated JSON, browser fetching, commercial rights for each dataset, and model calibration. A failed download leaves any existing output untouched. No data is invented or bundled as a fake example. The browser reader fails with an explicit error until a successful collector run.

**Not yet connected to picks:** This module exposes historical player values for a future backtest but does not change the existing five-leg research algorithm. No defender coverage, player injuries, PFF data, five-leg joint probabilities, or calibrated estimates are provided. Preserve the live website until the workflow has run and the outputs are inspected.


---

## V95-STEP2-SPORTSDATAIO.md

# V95 Step 2 — SportsDataIO private injury-feed validation

Implemented on development branch only:
- `scripts/v95_sportsdataio_private.py` — HTTPS-only, domain-restricted collector with secret header, JSON/schema checks, and no exception-body logging.
- `.github/workflows/v95-sportsdataio.yml` — manually triggered GitHub Action, reads secret `SPORTSDATAIO_API_KEY` and repository variable `SPORTSDATAIO_INJURIES_URL`.
- `v95-sportsdataio.js` — browser adapter explicitly returns *unverified* until a permitted public integration is available.

To test: acquire a SportsDataIO subscription, verify the licensed injury endpoint and its JSON schema against your plan, configure the secret and URL in GitHub repository Actions settings, then manually run the workflow on the development branch. **Do not paste API keys in chat or commit them.**

The runner writes `private-output/sportsdataio-injuries.json` locally for validation, but the workflow does not commit or upload it. Its only public output is the count in the Actions log. For an operational public website, obtain permission for commercial/public use and use a protected backend to generate permitted derived availability flags; never expose subscription keys or unlicensed raw feed in GitHub Pages.

**Not yet done:** live subscription connection, endpoint/schema verification, injuries used by NFL five-leg predictions, historical calibration, and licensing approval. No injury data is fabricated. This step does not affect the live site.


---

## V95-STEP3-SPORTRADAR.md

# V95 Step 3 — Sportradar NFL integration foundation

Implemented:
- `scripts/v95_sportradar_private.py`: restricted HTTPS-domain collector that checks authenticated NFL JSON responses and prints only high-level schema keys, never raw licensed records.
- `.github/workflows/v95-sportradar.yml`: manually triggered validation job.
- `v95-sportradar.js`: public-side adapter that reports *unverified* until a licensed server feed is operational.

**Activation requirements:** Obtain a Sportradar NFL subscription and confirm whether your product supports `x-api-key` header authentication. Configure GitHub Actions secret `SPORTRADAR_API_KEY` and repository variable `SPORTRADAR_NFL_FEED_URL` (full HTTPS NFL endpoint without query string). Do not paste credentials into chat or frontend files. Run the workflow manually and inspect its schema-only output. If your contracted endpoint requires query-string authentication, modify the private server adapter appropriately without logging or publishing credentials.

**Not implemented or verified:** actual subscription request, game/player field mapping, player-to-defender assignment, live injury status, permission for public/commercial derivative analytics, correlation or calibration, and integration with NFL picks. The workflow does not upload or commit licensed records. Existing public main branch is unchanged.


---

## V95-STEP4-ESPN.md

# V95 Step 4 — ESPN secondary NFL research

Added `v95-espn-nfl.js`, loaded only on the V95 development branch.

Functions:
- `CurrentscyESPNNFL.scoreboard({dates:'YYYYMMDD'})` fetches a current NFL scoreboard and normalizes game ID, teams, date and state.
- `CurrentscyESPNNFL.summary(eventId)` validates a game summary and reports whether player box scores are present, without redistributing raw stats.
- `CurrentscyESPNNFL.crossCheckGame(a,b)` compares the game ID and both team IDs, **not** player metrics or injury status.

**Restrictions:** ESPN site endpoints are publicly accessible but not a documented licensed commercial data feed. This module is research-only and explicitly sets `publicDisplayAuthorized:false` and `commercialUseAuthorized:false`. No ESPN data enters the V95 licensed multi-source verification pipeline or changes public predictions. No PFF data is used.

**Still required:** run endpoint smoke tests, confirm ESPN terms/rights, obtain licensed data for a commercial product, map reliable player identities across sources, verify injuries and coverage assignments, and perform walk-forward historical probability calibration.

The current live website remains untouched. The V95 footer is V95; no production release is claimed.


---

## V96-RELEASE-STATUS.md

# Currentscy Picks V96 — NFL integration release gate

The development website title and visible version text are normalized to **V96**. Existing sports and simulations remain in place. The NFL source coordinator is `v96-nfl-integrated.js`.

## What is actually wired
- Calls the nflverse historical data reader, which fails closed if the generated JSON has not been produced.
- Calls the ESPN secondary NFL scoreboard reader for game context. Public endpoint access does not confer commercial usage rights.
- Checks SportsDataIO and Sportradar adapters for actual connected/verified status. They remain disconnected until licensed server integrations exist.
- `evaluateInputs()` returns missing evidence; it does not silently substitute fabricated measurements.
- `playerSummary()` permits licensed, authorized, fresh PFF content **only** when context equals `five-leg-player-parlay`. No PFF key, feed, scraped content, or summary is included.
- DOM text-node normalization replaces visible legacy version numbers with V96; it does not rename historical filenames or code symbols.

## What is NOT done
The current five-leg simulation implementation has **not** been replaced by a four-provider joint model. There is no authenticated SportsDataIO or Sportradar account connection, no nflverse collector run confirmed, no verified player-ID mapping, no individual defender assignment data, no licensed PFF summary service, and no out-of-sample calibration. Source health is not equivalent to prediction accuracy. The coordinator provides a fail-closed readiness report, not a new calibrated probability.

## Promotion checklist
1. Run nflverse collector and inspect the generated 2026 player data.
2. Obtain commercial rights and configure private backend credentials for SportsDataIO and Sportradar.
3. Verify IDs, freshness, injury status and metric parity across feeds.
4. Validate any PFF player summary license and server-side delivery restricted to five-leg player summary.
5. Run historical walk-forward and joint-parlay correlation tests, then wire only verified signals into simulation.
6. Test all sports navigation, footer, and deployment before promoting this branch to main.

The public main branch remains unchanged until these checks pass.


---

## V97-README.md

Currentscy Picks V97 backup branch. Preserves all website files and sports from the V96 development branch. Visible website version is V97. NFL integrations remain at their previous development status: ESPN research adapter; nflverse collector not verified; SportsDataIO and Sportradar require licensed connections; PFF permitted only when authorized data is available. No claim of a calibrated multi-source prediction engine or live deployment. Download the complete branch as a ZIP using GitHub's branch archive.

---

