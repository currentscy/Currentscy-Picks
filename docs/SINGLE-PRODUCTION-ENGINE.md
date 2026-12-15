# Single production prediction engine per sport

V4.8.14 follow-up architecture requirement. This is a migration contract, not a claim that the migration has been completed.

- One production forecast per sport, fixture identity and pregame checkpoint. NFL, NCAA Football, NBA, NCAA Basketball, NHL, MLB, Soccer, Tennis and UFC each own one canonical forecast path. Different competitions retain their own parameters without independently publishing competing forecasts.
- A hybrid is allowed only inside the sport's canonical engine: combine relevant same-sport evidence with validated weights and one calibrated output. Related sports may share algorithms and data schemas, not fitted weights or player records without validation.
- Winner, score, total, draw where applicable, ranking and matchup analysis are read from the same versioned prediction. Top Winners, Top Upsets and game pages consume that record rather than independently recomputing or selecting a winner. An upset board may rank a market underdog as a separately labeled scenario, not overwrite the canonical winner.
- Player outcomes and player target selection are separate outputs of the same sport pipeline, with identity, workload, availability and market evidence; do not force targets or create predictions where evidence is missing.
- Legacy baselines and alternative models remain offline challengers or internal diagnostics only. Promotion requires strictly pregame, out-of-sample comparison, calibration and data coverage checks. Promote atomically per sport; do not publish parallel production results or silently fall back to a different engine. Rollback uses one previous approved version, not simultaneous production.
- Freeze original forecasts and quotes at their recorded checkpoint; final settlement and learning attach as separate records. Model upgrades never rewrite past picks. Missing prices stay unavailable.

## Current migration candidates

The main browser path `buildForecasts` already assembles NFL, NCAA Football, NBA, NCAA Basketball, NHL, MLB and Soccer predictions, including bounded soccer hybrid evidence. Tennis and UFC use specialized paths. The UFC daily board explicitly prefers `individualBoardBaseline` while the game page can use the adjusted projection. Other baseline references, board publishers and archived forecasts must be traced end-to-end before replacing them. Existing historical comparison code is retained until proven unused or moved behind a research-only boundary.

## Acceptance criteria

For each sport, verify that board and matchup consumers resolve the same canonical forecast ID/version/checkpoint, that no challenger can publish a public prediction, that settled history remains unchanged, and that data gaps remain explicit. Test representative scheduled, in-progress, final, rescheduled and unavailable fixtures. Require deployment and live smoke verification before declaring completion.

## V4.8.15 phase 1

The shared public-board boundary `ai-core/production-forecast.js` selects the existing engine's active output, not `productionBoardBaseline`, `ncaaDailyBaseline`, `soccerBoardBaseline` or `individualBoardBaseline`. Generic daily and NCAA publishers, their upset input, NCAA browser daily selection and UFC browser daily selection are aligned. NCAA and UFC matchup cards can reuse an exact frozen board entry. Existing model activation policies, research comparisons, ranking quality gates and pinned pregame records are retained. Remaining work: audit other public consumers, tennis specialized publication, archive/checkpoint precedence and exact shared model version parity for every sport; verify complete CI and live deployment. No accuracy improvement is claimed without new evaluation.

## V4.8.15.1 phase 2

All team-game detail pages consult identity-matched frozen daily/weekly selections before independently cached forecasts. Saved daily boards now retain fixture identity for local checkpoints. Shared daily archive lookup keeps the board's saved checkpoint instead of merging contradictory matchup scores. Tennis keeps the existing server-selected champion and immutable forecast archive; daily ranking filters competition-shadow rows, chooses earliest approved pregame records deterministically and validates full player identity and checkpoint. Tennis detail prioritizes the exact daily-board model, with browser-only computations no longer presented as published predictions. Lower-tour identity checks and separately labeled research remain. No learning threshold or model weight was changed. Historical records are not rewritten. Remaining: full CI, production verification, publisher cross-process version parity and player-output consolidation.

## Revised V4.8.15.2 — Intelligence preservation and discrepancy reduction

Reference: V4.8.15 commit `28c455967d1e0a5961b3378b099b9f481c930d40`; reviewed the V4.8.15.1 changes at `7e1f2ea2b76c4e050f585b76c1abca2338c2ded3`. Do not reset main or erase generated research ledgers. Keep validated hybrids, alternative-model learning, scoring trials, tactical inputs, simulation, calibration, and sport-specific analysis. A saved public pick remains immutable and must never suppress separate richer research. Distinguish different checkpoints rather than forcing their values to agree. Reinstated the detailed tennis local research preview with explicit non-production labeling; preserved independent archived matchup checkpoints and NFL score trials separately from frozen board picks. Corrected four-part version validation and actual game-tab cache dependencies. No scoring weights or qualification filters changed in this corrective phase. Remaining player work must share candidate evidence/identity and quote/settlement validation without replacing tactical or correlation logic. Full CI and live verification remain required.
