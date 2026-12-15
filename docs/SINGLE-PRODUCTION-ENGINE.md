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
