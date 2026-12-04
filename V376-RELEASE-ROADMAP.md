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
