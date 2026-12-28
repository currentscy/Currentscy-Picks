# V6.9 — Phase 12A: ITF end-to-end recovery (before Phase 13)

Phase 13 is gated on this recovery, without renumbering the owner's 18 main phases. This is not complete merely because fixtures are displayed.

Baseline (2026-12-27 PT): Live Tennis auth and upcoming list HTTP 200, 79 listings including 51 ITF; 1,337 tracked lower-tour fixtures, 311 detail finals, 113 conflicts. Its player-filtered bulk history request returned HTTP 403 on December 12 PT. Cito's ITF list endpoint returned HTTP 200, 494 retained lower-tour results, 239 with measured rates, a capped page, and zero targeted players in the latest daily cycle. These are coverage measurements, not calibrated predictions.

1. Provider recovery: use authorized scheduled Live Tennis fixture/detail and Cito player/history routes; respect permissions, quotas and no additional paid plan. Do not retry blocked bulk history outside existing policy.
2. Identity bridge: collect upcoming-player-specific histories; require two independent distinct-opponent result anchors and reject collisions. Keep source IDs, tour, timestamp and match status separate.
3. Historical and matchup intelligence: deduplicate complete results, exclude walkovers and retirements from normal-match forecasts, validate historical surface and form and use measured statistics where available.
4. Forecast pipeline: verify both players and sufficient evidence; review separate ITF baseline and calibrated challenger, no forced picks, no exchange input or fabricated data.
5. Settlement: preserve immutable pregame forecasts; independently corroborate final winner and complete set scores, track conflicts and abstentions.
6. Coverage and model quality: report ITF-specific fixture/identity/forecast/settlement coverage, reason-coded failures, source availability, prospective accuracy and chronological held-out calibration by gender and surface. Set coverage targets against an observed representative slate before promotion; do not treat missing matches as misses.
7. Production: all-sport regressions, live ITF pipeline checks and published forecast/settlement proof, with no regression to ATP/WTA/Challenger. Phase 13 remains gated until actual ITF forecasts and verified settlements are demonstrated and remaining coverage limitations resolved or explicitly accepted by owner.

First implementation: prioritize ITF in the existing Cito targeted-history queue, prioritize the ITF lower-circuit page, keep existing per-run request ceiling and credit reserve, retain per-player cooldowns. Existing ATP/WTA target selection remains in the queue and Challenger remains eligible for targeted recovery. A name lookup is only a search hint; no identity or forecast promotion based on names. Quarantine conflicting or pre-result Cito rows from result recovery. Local targeted tests: 26 passed, 0 failed. No live targeted Cito calls confirmed yet; next authorized daily collector must execute. No changes to probability weights or historical frozen picks.



## Whole-phase implementation batch (production verification required)

- Reuse the existing Cito and Live Tennis scheduled jobs; use exact fixture-linked prior anchor progress to prioritize scarce detail and history requests. No request ceiling, reserve, cron frequency, or access permission changed.
- Reserve bounded detail slots for exact past frozen forecast fixtures awaiting settlement (up to half the existing detail budget), while preserving FIFO and upcoming-player recovery. No extra provider requests or schedules.
- Keep two distinct independent opponent anchors; reject incomplete or unsupported historical set-score strings instead of assuming an ordinary completed result. This can reduce available history for uncommon scoring formats. Recheck representative coverage before accepting.
- Add verified chronological 3/5/10/20 evidence, same-surface record and measured-stat sample, all before the existing 48-hour cutoff. No probability weights are changed. Show the compact verified ten-match sequence on the ITF detail page, and separate it from name-only descriptive history.
- Validate the selected model's exact provider fixture, player orientation, capture time and valid winner; an abstaining or mismatched selector cannot create a production forecast.
- Reject conflicting source finals before settlement. Preserve frozen historical forecasts and existing paired calibration policy.
- Embed ITF fixture, identity, supported forecast and verified settlement counts by gender/surface in the two existing tennis report objects. No new generated ledger file or new job. Readiness explicitly remains false until representative coverage, calibration and live forecast/settlement evidence are reviewed.

Local validation: 39 tennis tests passed, including a synthetic fully supported forecast, snapshot identity mismatch/abstention, chronology, and conflict settlement. Broader local subset: 411 passed, 1 skipped, 0 failed; website static gate passed. Full GitHub CI and prospective data collection must verify the release revision.

Production cutover: one reviewed source change on main; run full existing regressions, publish through the existing workflow, verify exact website assets and live ITF collector output. Do not force push or reset history. Keep V6.9 and Phase 13 blocked while actual evidence is insufficient. The last live checkpoint still had 46 of 49 lower-tour fixtures awaiting identity anchors and three insufficient model evidence; live Cito improved retained results 494 to 498, measured 239 to 241, but did not improve that slate's prediction coverage.
