# Currentscy Picks — V7.0 Master Roadmap

Central requirements reference • 2026-12-29

**Scope:** 5 batches, 18 core phases × 7 steps = 126 core steps, plus 7 mandatory Phase 12A ITF steps = **133 original implementation requirements**, plus mandatory supplemental checkpoint P02.08 (**134 total**).

The 19 phase lists below are transcribed from the owner's screenshots IMG_1604 through IMG_1622. Stable IDs (e.g. P05.01 and P12A.07) are added for progress tracking, not new requirements. For current implementation/deployment evidence, read [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md); for all 39 named integrations, read [PROVIDER_REGISTRY.json](PROVIDER_REGISTRY.json). This is a requirements document, not proof of completion.

## Permanent development rules

1. Resume from the last verified working state. Do not restart completed development; use the existing production implementation on main.
2. Working functionality is the priority, not repeated reports or investigations. Perform only the minimal necessary inspection of the active production path.
3. Preserve working functionality, historical predictions, original records, learning evidence, routes, bindings, credentials and data. Do not undo prior accomplishments.
4. Reuse existing encrypted GitHub/Cloudflare credentials. Never commit secret values. Confirm provider identity, auth scheme, actual permissions, coverage and endpoint behavior before activation.
5. Connect and use all authorized useful capabilities in the provider registry. Use every authorized sport/statistical capability, including lower divisions when supported. Respect legal access restrictions and subscription terms.
6. Consolidate existing code into the active implementation: one advanced engine per sport with shared cross-sport intelligence. Do not create parallel engines, redundant modules, or unnecessary versions. Recover useful older logic without importing outdated architectures; preserve incompatible/unverified features for later evaluation without disrupting production.
7. Share fixture/player identities, normalized statistics, prediction outputs and evidence across the engines and website. Do not create conflicting predictions per page.
8. Minimize duplicate API requests, Cloudflare D1/R2/Worker consumption and unnecessary persistent writes. Use authorized provider data on demand with shared request coordination, batching, caching and freshness policies. Preserve only essential historical predictions, outcomes, provenance and learning evidence; do not sacrifice intelligence.
9. Never fabricate statistics, fixtures, missing historical evidence, probabilities or prices. Clearly indicate missing/insufficient evidence, quarantine conflicts, and avoid future-data leakage and overfitting.
10. Kalshi is eligibility/display only. It must never influence prediction generation, confidence, ranking, scoring or adaptive learning. Every displayed actionable player prop and parlay leg across every sport must match an actual Kalshi catalog player, matchup, statistic and exact threshold. Unsupported props can remain independent analytical inputs only. Do not show unsupported legs as eligible.
11. Target the three matchup parlay tiers defined in MX.04 without forcing selections. Evaluate correlations and combined uncertainty independently of Kalshi.
12. Fail fast: on any blocker or failed operation, stop immediately. Report the exact error, completed work and what is needed next. Do not automatically retry, circumvent, troubleshoot, audit further or spend additional development minutes without owner authorization.
13. Follow the active execution roadmap sequence and verify working functionality before advancing. Phase 12A is mandatory before dashboard-stage completion and final activation. Owner-confirmed successful verification is sufficient to continue; do not demand redundant confirmation.
14. Run targeted regressions, deploy the existing main implementation, identify the deployment revision/version and verify the intended production behavior. Preserve all existing functionality.
15. After every verified development change, incrementally update DEVELOPMENT_STATUS.md with requirement IDs, commit/deployment reference, evidence, blocker and next action; update PROVIDER_REGISTRY.json when provider evidence changes. Refer to these three files first in new sessions, rather than searching prior chats.
16. Do not treat documentation, credential presence, a successful commit, or a successful HTTP response alone as proof that an API supplies usable production intelligence or that a roadmap phase is complete.

## Mandatory product acceptance — complete matchup experience (2026-12-30)

This is the controlling product acceptance specification for the existing production reconstruction. Preserve all prior requirements, provider inventory, Intelligent Core criteria, credentials, historical evidence and working features. Prioritize end-to-end working fixtures and matchup functionality over adding layers or isolated modules.

- **MX.01 — Fixture visibility and recovery:** display every verified fixture within authorized coverage across every supported sport, including ATP/WTA/Challenger/ITF, UFC, boxing, soccer and all existing leagues. Never suppress a fixture solely because prediction data or Kalshi markets are unavailable. Distinguish feed failures from genuinely empty schedules; preserve completed-event drilldowns and dynamic daily navigation.
- **MX.02 — Immediate independent forecast:** when a fixture first appears, generate the best evidence-supported winner probability, score/outcome distribution and plausible sport-specific game script using the existing authoritative engine. Show uncertainty or abstain when evidence is insufficient. Refresh as verified inputs change, including lineups, injuries, roles, weather where relevant, and workload.
- **MX.03 — Emerging player intelligence:** distinguish established historical achievement rates from projected probabilities; use chronological form, opponent quality, role, expected minutes/snaps, routes, targets, carries, touches, usage and equivalent sport-specific opportunities. Detect rookies, replacements, breakout players and changing responsibilities using evidence and uncertainty-aware small-sample methods. Require script alignment and evaluate adverse scenarios.
- **MX.04 — Three matchup parlay tiers:** target 10 conservative legs at independently estimated 95–99% individual probability; 5 moderate legs at 85–90%; 3 aggressive legs around 80% or higher. These are qualification targets, not guaranteed outcomes or observed hit rates. Display fewer qualified legs or an unavailable tier when evidence or exact eligible contracts are insufficient; never force selections or inflate probabilities. Avoid duplicate/redundant legs, quantify dependence and joint uncertainty, and label combined probability separately.
- **MX.05 — Exact market display:** every actionable leg must match the actual Kalshi player/event/statistic/exact threshold and show current verified contract price, quote side and freshness. Owner's illustrative aggressive price range is 50–65 cents; show it as market context only, never as an input to independent prediction, confidence, ranking or learning. No fabricated quotes or unsupported combinations; distinguish analytical bundles from actually executable combined contracts.
- **MX.06 — Automatic matchup refresh:** on first fixture discovery and matchup opening, refresh predictions, script, tiers and market display when relevant inputs are stale or changed; reuse shared cached outputs and coalesce requests. Keep original timestamped pregame forecasts and subsequent material revisions, distinguish live/postgame data, preserve completed games for research, and prevent future leakage.
- **MX.07 — Historical parlay evidence:** verify whether PropLine, SportsGameOdds or additional authorized providers offer timestamped historical parlays, individual leg outcomes, settled wins and losses, and historical prices. Add verified new providers to the registry and roadmap before integration. Study successes and failures, correlations and selection bias; external recommendations are research evidence, not automatic selections. Keep Kalshi independent.
- **MX.08 — Performance qualification:** track prospective winner, milestone, individual-leg and complete-tier accuracy, coverage, abstention, calibration, sample size, score errors and joint probability reliability by sport and tier. Compare against simple baselines and historical cohorts, including emerging-player cohorts. Owner targets approximately 80% individual aggressive-leg accuracy; validate rather than claim achievement. Report actual results even below targets. Require regression tests for previously working coverage and full fixture-to-completed-research flow.

Execution priority: A1 provider and Intelligent Core integration together with MX.01 fixture recovery, then MX.02–03 forecasts and scripts, MX.04–07 matchup tiers and refresh, and MX.08 qualification. Deliver these end-to-end in small verified sport checkpoints while preserving the existing stage requirements. Do not defer basic fixture visibility until all integrations are complete. No additional parallel engines.

## Active execution roadmap — manageable delivery stages (2026-12-30)

Owner-directed execution order below supersedes the original numerical phase order where dependencies require it; the original 134 requirements and IDs remain intact as the acceptance inventory. Resume existing verified work, not a restart. Each checkpoint is independently implemented, tested, deployed where applicable, and recorded in DEVELOPMENT_STATUS.md before moving to the next. No parallel engines or new version branches. Phase 12A remains mandatory before dashboard-stage completion and final activation.

### Stage A — Provider integration and sport recovery (first priority)
- **A1 — Shared provider integration:** reconcile all 39 registered providers against existing evidence; preserve the 20 owner-reported connected providers and connect the remaining 19 if still outstanding. Include newly authorized providers in the same registry, verify actual entitlements and production consumers, and do not invent connections. Integrate missing providers in small checkpoints alongside the sport recovery they enable; avoid waiting for unrelated providers before starting a supported sport fix. P01, P05.
- **A2 — Tennis recovery:** use all authorized fixture sources, not ESPN as the sole gate; recover ATP, WTA, Challenger and ITF schedules, identities, surface/history, predictions and settlement. Verify the 14-day view against supported fixture feeds; distinguish no fixtures from stale or failed feeds. P09, P12A.
- **A3 — UFC recovery:** recover verified professional and cross-promotion histories, detailed fight statistics, scheduled rounds, styles and opponent-adjusted evidence; support sparse samples with validated uncertainty-aware methods rather than fabricated rates or forced winners. Verify the Spann–Sutherland and Kazama–Garza screenshot cases if still available; distinguish career lean from qualified forecast. P09, P03, P04.
- **A4 — Boxing recovery:** connect authorized boxing sources, recover fixtures, boxer identities, records, styles, round formats and supported predictions; verify production cards, results and learning. Add Boxing to top navigation as part of this checkpoint. P10.
- **A5 — Soccer fixture expansion:** expand verified major leagues, cups, international, women's and lower-division coverage using authorized feeds; extend beyond the current 7-day/48-hour windows where supported, with freshness-aware caching, deduplication and competition/date filters. Keep all current fixtures and completed games accessible. P08, P05, P16.

### Foundation gate — complete provider inventory and unified Intelligent Core (A1)

All 39 named integrations below are mandatory integration targets, subject to verified authorization and actual available capabilities. Some are permitted public/reference sources rather than conventional APIs. Preserve the owner-reported 20 connected providers; reconcile existing evidence and connect the remaining 19 if outstanding. Unchecked entries mean verification evidence is not established in the canonical registry, not that the connection is necessarily absent. The registry remains the authoritative per-provider status and credential-reference record; never commit secrets. Add every subsequently owner-authorized provider to both this inventory and the registry before its integration checkpoint. Do not silently omit a provider or claim unsupported access.

#### Multisport and league data

- [ ] **API-01 — API-Sports:** Every authorized sport and statistical capability; tennis where supported.
- [ ] **API-02 — API-Football:** Soccer, lower divisions, player statistics, fixtures, tactical intelligence.
- [ ] **API-03 — Highlightly:** All authorized multisport capabilities, including tennis where supported.
- [ ] **API-04 — BALLDONTLIE:** All authorized sports, historical statistics, player profiles and available advanced metrics.
- [ ] **API-05 — TheSportsDB:** Multisport profiles, schedules, events and results; tennis where supported.
- [ ] **API-06 — SportStatsAPI:** All authorized sports and statistical capabilities.
- [ ] **API-07 — StrikerAPI:** Soccer and applicable statistical intelligence.
- [ ] **API-08 — Statyx:** All authorized statistical capabilities.
- [ ] **API-09 — Cito:** All authorized useful data capabilities.
- [ ] **API-10 — BigBalls:** All authorized useful data capabilities.
- [ ] **API-11 — CollegeFootballData (CFBD):** College football intelligence.
- [ ] **API-12 — Sportscore:** Tennis and all other authorized supported sports.
- [ ] **API-13 — ESPN public endpoints:** Permitted multisport schedules, results and statistical information; tennis where supported.
- [ ] **API-14 — NHL public API:** Permitted hockey statistics and historical information.
- [ ] **API-15 — MLB StatsAPI:** Permitted baseball statistics and historical information.

#### Combat sports

- [ ] **API-16 — UFCalendar:** UFC events, schedules and available fighter information.
- [ ] **API-17 — FighterAPI:** Authorized fighter profiles, records and historical information.
- [ ] **API-18 — BoxingAPI:** Authorized boxing records, schedules and matchup information.
- [ ] **API-19 — Boxing Data / Boxing RapidAPI:** Additional authorized boxing coverage; determine if distinct from BoxingAPI.
- [ ] **API-20 — UFCStats:** Permitted detailed UFC fight statistics.
- [ ] **API-21 — Sherdog:** Permitted professional MMA career history.
- [ ] **API-22 — Tapology:** Permitted regional, developmental, professional and relevant amateur fight history.
- [ ] **API-23 — FightMatrix:** Permitted cross-promotion rankings and opponent-quality information.
- [ ] **API-24 — BoxRec:** Authorized professional boxing records.
- [ ] **API-25 — CompuBox:** Authorized punch statistics.
- [ ] **API-26 — Association of Boxing Commissions:** Permitted official records and regulatory references.
- [ ] **API-27 — WBC:** Permitted official boxing rankings and championship information.
- [ ] **API-28 — WBA:** Permitted official boxing rankings and championship information.
- [ ] **API-29 — IBF:** Permitted official boxing rankings and championship information.
- [ ] **API-30 — WBO:** Permitted official boxing rankings and championship information.

#### Tennis

- [ ] **API-31 — API-Tennis:** Authorized professional, developmental and lower-level tennis information.
- [ ] **API-32 — Live Tennis API:** Authorized schedules, results, player information and available statistics.

#### Milestones and market eligibility

- [ ] **API-33 — PropLine:** Authorized historical player props, statistical trends, hit rates and applicable parlay research.
- [ ] **API-34 — SportsGameOdds:** Authorized player statistics, player props, alternate thresholds, results and settlement information.
- [ ] **API-35 — Kalshi:** Authorized catalog eligibility and display only.

#### AI infrastructure

- [ ] **API-36 — Gemini:** Authorized AI support for evidence-backed analysis and intelligence.
- [ ] **API-37 — Groq:** Authorized AI support for evidence-backed analysis and intelligence.
- [ ] **API-38 — Cloudflare AI Gateway:** Authorized AI request routing, observability and efficiency.
- [ ] **API-39 — Cloudflare Workers AI:** Authorized AI inference via existing Worker binding.

#### Intelligent Core — mandatory foundation acceptance criteria

- [ ] **IC.01 — Shared ingestion:** reuse existing provider adapters and dispatcher, normalize identities, fixtures, players, results, lineups and statistics into shared contracts; coordinate requests, freshness, caching, deduplication and quota.
- [ ] **IC.02 — Evidence intelligence:** validate provenance, completeness, recency, sample size, conflicts and coverage; distinguish missing data from zero and verified facts from estimates; reconcile authorized sources without double counting.
- [ ] **IC.03 — Shared analytical core:** integrate existing sport-specific engines with common role, matchup, workload, form, momentum, probability, uncertainty and simulation services. One authoritative engine per sport; no parallel replacement engine.
- [ ] **IC.04 — AI orchestration:** reuse authorized Gemini, Groq, Workers AI and AI Gateway capabilities for evidence-backed analysis, structured validation and efficient routing; never fabricate data or substitute AI text for validated quantitative calculations.
- [ ] **IC.05 — Production consumers:** verify that connected providers supply usable intelligence to actual fixture, matchup, player, prediction, settlement and learning paths, prioritizing tennis, UFC, boxing and soccer recovery as their dependencies become ready.
- [ ] **IC.06 — Learning and publication:** preserve original timestamped predictions, verified outcomes and factor-level evidence; synchronize outputs across website sections, prevent future leakage and activate only validated adaptive changes.
- [ ] **IC.07 — Independence and efficiency:** Kalshi catalog/prices remain a separate eligibility/display layer, never a prediction or learning input; minimize API, Worker, D1 and R2 usage without sacrificing necessary evidence.
- [ ] **IC.08 — Foundation verification:** verify each provider's identity, permitted access, endpoint, entitlement, normalized output and production consumer; run targeted regression and cross-sport tests; record evidence in DEVELOPMENT_STATUS.md and PROVIDER_REGISTRY.json. A blocked or unauthorized source is not a completed integration; stop and report under fail-fast rules. Final activation requires all foundation criteria and resolution of mandatory provider targets with owner-approved decisions for unavailable access.

Execute A1 and the Intelligent Core as the first development priority, integrating each provider into the shared core and repairing dependent sports as their data becomes available. Do not postpone core architecture until after sport recovery, and do not restart previously verified functionality.

### Stage B — Research accessibility and daily navigation
- **B1 — Permanent completed-event access:** across every sport, especially NFL and soccer, completed fixtures must remain clickable from completed-game lists and historical/date views using stable event IDs. Preserve pregame predictions, lineup-adjusted predictions, matchup/player/injury data as available, final scores, verified statistics and settlement; distinguish pregame evidence from postgame data. Verify navigation after status transition and across dates, including mobile. P01.05–06, P11, P13, P17.
- **B2 — Daily sport navigation:** keep Home fixed and include Boxing alongside all existing sports. Order sports with verified live or scheduled games today (Pacific time) before inactive sports; within the active group prioritize major professional leagues/sports, then NCAA basketball and football, then other competitions as applicable. Use stable tie-breaking and preserve access to inactive sports and historical research; do not hide tabs on provider failure. Apply equivalent ordering to home fixture groups; within soccer prioritize active major leagues before other competitions while preserving filters. P13, P08.
- **B3 — Consistent research UI:** verify matchup cards, completed-game drilldowns, mobile layouts, Kalshi price display where exact eligible markets exist, and clearly labeled missing/stale data. Preserve independent prediction generation. P13, P17.

### Stage C — Match-specific prediction intelligence
- **C1:** complete outstanding dynamic role and confirmed lineup checkpoint P02.08, tactical intelligence and shared authoritative predictions. P02, P03, P17.
- **C2:** complete milestones, distributions, contextual value, multi-window form and momentum with validated uncertainty. P04, P06, P14, P15.
- **C3:** complete Sharp Money V3, exact Kalshi eligibility and correlation-aware selections without forced picks. P07.

### Stage D — Learning, integrity and final activation
- **D1:** recover historical learning and validate adaptive updates without future leakage. P11, P12.
- **D2:** verify remaining all-sport coverage, data integrity, consistency, quota/storage optimization and dashboard requirements not already verified. P01, P05, P08, P13, P16, P17.
- **D3:** reconcile every original requirement and P02.08 plus all supplemental execution acceptance criteria above, run targeted and all-sport regressions, deploy and verify production, then activate V7.0. P18.

The new stage checkpoints are mandatory acceptance criteria, not a claim of implementation or a replacement numbering scheme. All 134 existing IDs remain tracked; new stage labels organize delivery and capture the additional owner-requested behavior. A provider failure triggers the existing fail-fast rule; no unauthorized retry or bypass.

## Phase requirements

## Batch 1 — Foundation & Intelligence

### Phase 1 — Unified Architecture

1. **P01.01** — Unify production prediction engines.
2. **P01.02** — Consolidate duplicate modules and renderers.
3. **P01.03** — Establish shared fixture and player identities.
4. **P01.04** — Standardize statistics and prediction structures.
5. **P01.05** — Synchronize data across all website sections.
6. **P01.06** — Preserve historical predictions and learning records.
7. **P01.07** — Verify production architecture across every sport.

### Phase 2 — Dynamic Player Roles

1. **P02.01** — Identify sport-specific player roles.
2. **P02.02** — Analyze individual workload and opportunities.
3. **P02.03** — Detect lineup and formation changes.
4. **P02.04** — Evaluate injuries and replacement players.
5. **P02.05** — Identify changing responsibilities and usage.
6. **P02.06** — Integrate role intelligence into player projections.
7. **P02.07** — Validate dynamic roles across all supported sports.

### Mandatory supplemental checkpoint — P02.08: Dynamic Lineup & Match-Specific Intelligence

**Status: Pending implementation and production verification.** Owner-requested addition, 2026-12-30. Extends P02.03–P02.07 and P03.01–P03.07 without replacing or renumbering the original requirements.

- Retrieve and synchronize verified current starting lineups, substitutes, injuries, suspensions and formations; distinguish confirmed, projected, historical and unavailable data.
- Identify actual match-specific positions, tactical responsibilities, direct opponents, replacement players, expected playing time and substitution probabilities using supported evidence.
- Adjust historical player statistics and milestone projections for availability, expected minutes, roles, opponent and formation; distinguish observed historical achievement rates from current-match probabilities. Never treat a nonstarter as a confirmed starter or assume missing lineup data.
- Recalculate player projections, team probabilities, expected goals and scorelines when confirmed lineups or material availability changes arrive; synchronize all website sections using the existing engines and shared identities.
- Keep Kalshi independent of prediction generation and apply exact catalog eligibility to actionable player props and parlay legs.
- Preserve original pregame predictions and separately timestamp lineup-adjusted predictions with provenance for prospective evaluation and adaptive learning; avoid future-data leakage and redundant storage.
- Apply equivalent sport-specific availability, workload and role intelligence across all supported sports, using existing authorized providers and shared request coordination.
- Mandatory regression case: Arsenal vs. Fulham, 2026-12-30. Owner screenshots show Saka absent from the displayed starting XI while historical shot milestone lists rank him first. Verify lineup identity/status against authorized evidence, appropriate projection adjustment, historical-rate labeling and consistent outputs; do not infer bench or injury status from absence alone.
- Verify the active production path, targeted regressions, all-sport applicability and deployed behavior before marking P02.08 complete. Record evidence in DEVELOPMENT_STATUS.md. Final activation requires this checkpoint in addition to the original 133 requirements.

### Phase 3 — Tactical Matchup Intelligence

1. **P03.01** — Analyze offensive and defensive systems.
2. **P03.02** — Evaluate individual player matchups.
3. **P03.03** — Analyze coaching strategies and tendencies.
4. **P03.04** — Identify tactical strengths and weaknesses.
5. **P03.05** — Evaluate game scripts and situational adjustments.
6. **P03.06** — Integrate verified tactical factors into predictions.
7. **P03.07** — Validate tactical performance across all sports.

### Phase 4 — Milestone & Probability Intelligence

1. **P04.01** — Expand sport-specific player milestones.
2. **P04.02** — Build statistical probability distributions.
3. **P04.03** — Analyze workload and milestone conversion.
4. **P04.04** — Generate consistent alternative thresholds.
5. **P04.05** — Evaluate adverse scenarios and uncertainty.
6. **P04.06** — Remove synthetic prices and misleading probabilities.
7. **P04.07** — Validate milestone predictions against actual outcomes.

## Batch 2 — Advanced Prediction Intelligence

### Phase 5 — Unified API Intelligence

1. **P05.01** — Consolidate existing data providers.
2. **P05.02** — Establish shared API request management.
3. **P05.03** — Eliminate redundant requests.
4. **P05.04** — Optimize caching and historical storage.
5. **P05.05** — Implement provider reliability and fallback systems.
6. **P05.06** — Monitor quotas, permissions and data freshness.
7. **P05.07** — Verify coverage, accuracy and resource consumption.

### Phase 6 — Contextual Value Intelligence

1. **P06.01** — Identify overlooked statistical opportunities.
2. **P06.02** — Evaluate matchup-specific advantages.
3. **P06.03** — Incorporate injuries and tactical mismatches.
4. **P06.04** — Analyze unusual but supported player outcomes.
5. **P06.05** — Distinguish sustainable trends from anomalies.
6. **P06.06** — Rank opportunities independently of Kalshi.
7. **P06.07** — Validate contextual predictions through historical results.

### Phase 7 — Sharp Money V3

1. **P07.01** — Upgrade independent player selection intelligence.
2. **P07.02** — Integrate tactical and contextual factors.
3. **P07.03** — Analyze correlations between selections.
4. **P07.04** — Implement dynamic parlay construction.
5. **P07.05** — Target up to 10 qualified legs without forcing selections.
6. **P07.06** — Evaluate combined uncertainty and adverse scenarios.
7. **P07.07** — Validate individual and combined prediction performance.

### Phase 8 — All-Sport Expansion

1. **P08.01** — Optimize NFL and college football.
2. **P08.02** — Optimize NBA and college basketball.
3. **P08.03** — Expand MLB intelligence.
4. **P08.04** — Expand NHL intelligence.
5. **P08.05** — Expand domestic and international soccer.
6. **P08.06** — Integrate individual-sport intelligence.
7. **P08.07** — Standardize all-sport predictions and coverage verification.

## Batch 3 — Combat Sports & Learning

### Phase 9 — UFC & Tennis Integration Recovery

1. **P09.01** — Restore reliable API connectivity.
2. **P09.02** — Verify fighters, players and fixtures.
3. **P09.03** — Recover historical performance data.
4. **P09.04** — Analyze fighting styles and tennis surfaces.
5. **P09.05** — Improve match and fight simulations.
6. **P09.06** — Integrate supported statistical milestones.
7. **P09.07** — Verify predictions, results and learning integration.

### Phase 10 — Professional Boxing Integration

1. **P10.01** — Complete boxing API and data integration.
2. **P10.02** — Establish verified boxer profiles and histories.
3. **P10.03** — Analyze fighting styles and tactical matchups.
4. **P10.04** — Develop round-by-round simulations.
5. **P10.05** — Develop winner and method-of-victory probabilities.
6. **P10.06** — Integrate supported punch and round milestones.
7. **P10.07** — Verify fixtures, settlement and historical learning.

### Phase 11 — Historical Learning Recovery

1. **P11.01** — Recover available historical records.
2. **P11.02** — Preserve original predictions.
3. **P11.03** — Reconcile verified historical results.
4. **P11.04** — Identify successful and unsuccessful patterns.
5. **P11.05** — Analyze performance by sport and prediction category.
6. **P11.06** — Establish reliable historical evaluation cohorts.
7. **P11.07** — Reconnect verified historical evidence to learning engines.

### Phase 12 — Adaptive Learning V2

1. **P12.01** — Establish unified learning architecture.
2. **P12.02** — Evaluate factor-level prediction accuracy.
3. **P12.03** — Detect changing teams, players and strategies.
4. **P12.04** — Test adaptive model weight adjustments.
5. **P12.05** — Prevent overfitting and future-data contamination.
6. **P12.06** — Activate improvements that pass validation.
7. **P12.07** — Verify adaptive learning across every sport.

### Phase 12A — Complete ITF Recovery

**Mandatory supplemental phase. Must be resolved before advancing to Phase 13. Separate from the 126 core steps.**

1. **P12A.01** — Verify ITF fixture discovery.
2. **P12A.02** — Restore authorized historical data access.
3. **P12A.03** — Resolve player identity matching.
4. **P12A.04** — Build verified player profiles and surface histories.
5. **P12A.05** — Generate evidence-supported ITF predictions.
6. **P12A.06** — Integrate result settlement and adaptive learning.
7. **P12A.07** — Verify actual ITF production coverage.

## Batch 4 — Optimization & Expanded Intelligence

### Phase 13 — Dashboard Optimization

1. **P13.01** — Unify the website design across sports.
2. **P13.02** — Optimize matchup and player pages.
3. **P13.03** — Improve prediction and milestone presentation.
4. **P13.04** — Remove redundant information and rejected elements.
5. **P13.05** — Optimize mobile navigation and responsiveness.
6. **P13.06** — Improve loading speed and caching.
7. **P13.07** — Verify every dashboard section.

### Phase 14 — Multi-Window Form Intelligence

1. **P14.01** — Analyze the last three games.
2. **P14.02** — Analyze the last five games.
3. **P14.03** — Analyze the last ten games.
4. **P14.04** — Analyze the last twenty games.
5. **P14.05** — Compare short-term and long-term performance.
6. **P14.06** — Incorporate opponent strength and contextual difficulty.
7. **P14.07** — Validate and integrate effective form weighting.

### Phase 15 — Momentum & Streak Intelligence

1. **P15.01** — Identify chronological performance trends.
2. **P15.02** — Detect winning and losing streaks.
3. **P15.03** — Analyze individual player momentum.
4. **P15.04** — Identify scoring and workload changes.
5. **P15.05** — Detect sustainable improvements and regression.
6. **P15.06** — Evaluate momentum under matchup conditions.
7. **P15.07** — Validate momentum's influence on predictions.

### Phase 16 — Automated Conflict Detection & Data Integrity

1. **P16.01** — Detect contradictory statistics.
2. **P16.02** — Detect duplicate or incorrect fixtures.
3. **P16.03** — Identify player and team identity conflicts.
4. **P16.04** — Detect stale, incomplete and unreliable data.
5. **P16.05** — Quarantine unsupported evidence.
6. **P16.06** — Automatically reconcile recoverable discrepancies.
7. **P16.07** — Verify integrity across every data pipeline.

## Batch 5 — Consistency & Final Activation

### Phase 17 — Prediction Consistency & Intelligence Integration

1. **P17.01** — Establish authoritative predictions for every fixture.
2. **P17.02** — Synchronize scores, winners and probabilities.
3. **P17.03** — Reconcile player projections and milestones.
4. **P17.04** — Synchronize matchup, parlay and ranking pages.
5. **P17.05** — Integrate verified intelligence from previous phases.
6. **P17.06** — Preserve prediction checkpoints and historical results.
7. **P17.07** — Verify complete cross-sport production consistency.

### Phase 18 — Testing & Production Activation

1. **P18.01** — Verify all 126 core implementation steps.
2. **P18.02** — Complete all-sport regression testing.
3. **P18.03** — Validate historical and prospective prediction performance.
4. **P18.04** — Verify API, storage and computational optimization.
5. **P18.05** — Verify independent predictions without Kalshi influence.
6. **P18.06** — Deploy and validate the complete production website.
7. **P18.07** — Activate the final V7.0 release.

## Completion gate

Every requirement must have evidence appropriate to the functionality, not merely code presence. Record the exact tested path and result, the revision, sports/providers covered and any remaining limitations. Phase 18.01 explicitly verifies all 126 core steps; final activation additionally requires all seven Phase 12A steps, supplemental checkpoint P02.08 and every active execution roadmap acceptance criterion, including the complete provider inventory, Intelligent Core foundation gate and MX.01–MX.08 product acceptance.
