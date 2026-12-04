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
