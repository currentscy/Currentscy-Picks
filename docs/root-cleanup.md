# Root cleanup checkpoint · v6.9.1

Base: `3a473da098635281b3e28abf277bc3262acbd17d`. Root entrypoints `index.html`, `_config.yml` and `wrangler.toml` MUST remain. Protected browser modules, tests and still-referenced historical utilities reside in `dashboard/`; existing folders remain unchanged except for updated references. The four adjacent detail stylesheets have been consolidated into `dashboard/game-details.css` with original declaration order. No prediction engine was merged or replaced.

**Do not delete any folders.** The loose files listed below are retained for manual deletion only after successful production release and regression. The source archive preserves the historical source, and release notes retain the original written content. A static dependency scan does not prove external historical deployments no longer use old URLs. Current main is the supported deployment.

## Protected project references

- [MASTER_ROADMAP.md](MASTER_ROADMAP.md)
- [PROVIDER_REGISTRY.json](PROVIDER_REGISTRY.json)
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md)

These three recently added files remain protected; their relative links are preserved. Offline regression and historical-reference modules are excluded from the Pages artifact, not deleted.

## Deletion candidates (after successful checks)

- `POSTGAME-DIAGNOSIS-V4.2.28.md`
- `README.me`
- `REPOSITORY-CLEANUP.md`
- `SOCCER-V410-FIVE-STEPS.md`
- `STABILIZATION-V4.2.28.1.md`
- `UPSET-INTELLIGENCE-V4.2.27.md`
- `V375-SOCCER-SHOTMAP.md`
- `V376-RELEASE-ROADMAP.md`
- `V4.3.0-TACTICAL-INTELLIGENCE.md`
- `V4.4.0-BACKTEST-CALIBRATION.md`
- `V4.5.0-LIVE-INTELLIGENCE.md`
- `V4.5.1-DATA-RELIABILITY.md`
- `V4.5.2-PROVIDER-VERIFICATION.md`
- `V4.5.3-HISTORICAL-RECOVERY.md`
- `V400-RELEASE-STATUS.md`
- `V95-NFL-FOUR-STEPS.md`
- `V95-STEP1-NFLVERSE.md`
- `V95-STEP2-SPORTSDATAIO.md`
- `V95-STEP3-SPORTRADAR.md`
- `V95-STEP4-ESPN.md`
- `V96-RELEASE-STATUS.md`
- `V97-README.md`
- `nfl-game-learning.css`
- `period-score.css`
- `preview-v2.html`
- `soccer-game-learning.css`
- `soccer-research.css`
- `style-01.css`
- `style-02.css`
- `style-03.css`
- `style-04.css`
- `style-05.css`
- `unified-reference-theme.css`
- `unified-theme-ui.js`
- `v-learning-feedback.js`
- `v100-ncaa-sportsdataverse.js`
- `v101-ncaa-evidence-fusion.js`
- `v103-cfbd-connection.js`
- `v104-ncaa-cfbd-history.js`
- `v2-1-nba-injuries.js`
- `v2-2-gold-theme.css`
- `v2-2-ncaa-availability.js`
- `v2-2-ncaa-five-leg-engine.js`
- `v2-2-ncaa-player-diagnostic.js`
- `v2-2-ncaa-player-research.js`
- `v2-2-team-logos.js`
- `v2-3-ncaa-five-leg.js`
- `v2-3-ncaa-history.js`
- `v2-3-ncaa-isolation.js`
- `v2-3-ncaa-layout.css`
- `v2-3-ncaa-nfl-layout.js`
- `v2-4-coverage-engine.js`
- `v2-4-ncaa-evidence.js`
- `v2-4-ncaa-layout.css`
- `v2-4-ncaa-layout.js`
- `v2-5-coaching-profiles.js`
- `v2-5-ufc-cleanup.css`
- `v2-5-ufc-cleanup.js`
- `v2-6-coach-matchups.js`
- `v2-6-ufc-data-readiness.js`
- `v2-7-dynamic-coaching.js`
- `v2-7-ufc-history.js`
- `v2-8-ufc-tactics.js`
- `v2-9-coaching-ingestion.js`
- `v2-9-ufc-outcome-gate.js`
- `v3-0-espn-diagnostics.js`
- `v3-0-ufc-validation.js`
- `v3-1-defensive-charting.js`
- `v3-1-ufc-final-layout.css`
- `v3-2-coaching-activation.js`
- `v3-3-espn-live-selftest.js`
- `v3-4-defensive-provider-audit.js`
- `v3-5-ncaa-free-defense.js`
- `v3-6-ncaa-coaching-research.js`
- `v3-7-historical-audit.js`
- `v375-soccer-shotmap.css`
- `v375-soccer-shotmap.js`
- `v4-1-clean-prediction-ui.css`
- `v4-2-evidence-gate.js`
- `v4-3-coaching-integration.js`
- `v4-4-sport-isolation.js`
- `v4-6-soccer-compact.css`
- `v4-9-home-league-logos.css`
- `v4-9-home-league-logos.js`
- `v5-14-top-five-cards.js`
- `v5-16-provisional-scores.js`
- `v5-18-unified-top-five.js`
- `v5-19-ufc-content-isolation.js`
- `v5-2-navigation-isolation.css`
- `v5-3-sport-nav-polish.css`
- `v5-4-emoji-fallback.css`
- `v5-compact-sport-navigation.css`
- `v77.css`
- `v78.css`
- `v79.css`
- `v81.css`
- `v82.css`
- `v82.js`
- `v83.css`
- `v83.js`
- `v84.css`
- `v85-nba-defense.css`
- `v86-defenders.css`
- `v87-daily-three.css`
- `v87-layout.css`
- `v87-synergy.css`
- `v88-premium-theme.css`
- `v89-theme.css`
- `v99-ncaa-history-fix.js`

## Protected root files

- `index.html` — public entrypoint
- `_config.yml` — Pages filtering
- `wrangler.toml` — Worker bindings and deployment configuration

Historical predictions and verified results under `research-ledger/` were not modified. Provider keys and quota settings were not changed.
