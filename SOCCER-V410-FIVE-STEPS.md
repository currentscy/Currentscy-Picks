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
