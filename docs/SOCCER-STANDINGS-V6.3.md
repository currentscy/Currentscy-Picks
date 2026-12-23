# v6.3 — Soccer standings & team performance

## User interface
Soccer → select a fixture → Matchup → Standings & Team Performance. The comparison is scoped to the selected fixture and ESPN competition/team IDs. The expandable table highlights the two clubs; group ranks are explicitly group-local. Show played, points, W/D/L, GF, GA, GD, per-match rates, games below the maximum played, and table scoring average.

## Data and limits
- Existing ESPN sports data provider, competition-qualified standings endpoint. No new market data, external xG scraping, odds, paid feeds or name-based matching. The client cache is one request per competition per 15 minutes (failed responses retry after 2 minutes), only when a selected upcoming game's Matchup tab is open.
- Parse explicit provider ranks and scores. Do not infer rank if missing; preserve point deductions. Unavailable or ambiguous competition tables are labeled unavailable. Knockouts need not have standings. Explicit conflicting slugs and fixture identities are rejected.
- Historical games display a saved, exact-identity, pre-kickoff snapshot only. Do not relabel current standings as historical. The existing evidence collector takes one shared competition snapshot when needed, stores only the two relevant rows per fixture, and preserves the first valid snapshot. Existing completed records are not backfilled with today's table.
- Season xG/xGA/xPTS are shown only if explicitly supplied by the provider. Otherwise show the existing recent competition-specific shot quality followed by a matched score/xG sample (at least 3, at most 5 matches) when available. Compute descriptive xPTS as sum of independent-Poisson 3×P(win)+P(draw) for each individual sampled match. This is not season xPTS or an actual-points total. Home/away results use up to eight verified recent competition matches.
- Expected-goals and standings context are descriptive only. No new input to scoring, winner probability, ranking, settlement, or adaptive learning. Frozen historical forecasts remain untouched. Future statistical validation requires enough newly captured pregame records; no accuracy uplift or full-season xG coverage is claimed.

## Regression
Run `node --test ai-core/soccer-score-floor.test.cjs scripts/game-capture.test.cjs`. The existing soccer gate includes the v6.3 tests: actual provider table fields, mismatches and duplicate rows, deductions, separate groups, sample integrity, no after-kickoff leakage, no extra requests on completed games, cache isolation and fixture-only UI. All new network behavior is exercised with synthetic provider payloads; live coverage depends on the existing ESPN provider endpoint.
