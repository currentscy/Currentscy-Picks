# Currentscy Picks — V7.0 Master Roadmap

Central requirements reference • 2026-12-29

**Scope:** 5 batches, 18 core phases × 7 steps = 126 core steps, plus 7 mandatory Phase 12A ITF steps = **133 original implementation requirements**, plus mandatory supplemental checkpoint P02.08 (**134 total**).

The 19 phase lists below are transcribed from the owner's screenshots IMG_1604 through IMG_1622. Stable IDs (e.g. P05.01 and P12A.07) are added for progress tracking, not new requirements. For current implementation/deployment evidence, read [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md); for all 39 named integrations, read [PROVIDER_REGISTRY.json](PROVIDER_REGISTRY.json). This is a requirements document, not proof of completion.

## Owner-authorized execution amendments — 2027-01-01

The original requirement IDs and targets remain intact. The owner explicitly superseded Kalshi-specific eligibility/display: use exact available lines from authorized SportsGameOdds and The Odds API, with accurate source/side/timestamp labels and no unlicensed Kalshi catalog or price usage. Keep markets separate from independent statistical forecast generation and learning. No new paid plans without approval.

The owner also authorized continuing the entire roadmap through all 134 requirements, skipping verified completed work and parking blocked requirements with concrete evidence and next action. Continue independently achievable work, revisit parked blockers after the other work, and never claim completion or activate V7.0 before the actual acceptance gates. This supersedes the older stop-on-any-blocker execution rule; all safeguards and original requirement IDs remain.

The owner requires one shared soccer engine with measured, separately scoped competition parameters for every supported league/division/cup (including women and international competitions). Keep exact competition identity, competition scoring environment and venue/draw evidence distinct; tactical and form adjustments require competition-local evidence and chronological validation. Sparse leagues retain transparent conservative defaults rather than borrowing another league’s weights or inventing results. No separate per-league engines.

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

Execution priority: follow Stages 1–7 below, preserving working fixture visibility throughout.

## Active execution roadmap — dependency-ordered delivery

Resume verified work; original IDs remain unchanged. Each stage starts with a .00 checkpoint to reconcile existing evidence and unresolved blockers. Verify each checkpoint before advancing; follow permanent fail-fast rules.

### Stage 1 — API integration and consumption optimization
- S1.00 Reconcile provider registry and existing verified integrations.
- S1.01–09: identify unused authorized capabilities; connect outstanding providers; verify actual consumers; batch compatible requests using documented endpoints; coalesce identical in-flight requests; share normalized data; apply freshness-aware caching, quotas and throttling; route fallback only under authorized conditions; compare request counts, errors, token usage, Worker/D1/R2 consumption, coverage and output quality before and after. Group Gemini/Groq analysis by compatible fixture cohorts with structured outputs and token budgets; invoke only when evidence changes or analysis is needed. Do not force batching where latency, provider limits or correctness would suffer. Preserve existing working feeds and separate Kalshi eligibility. P05, API-01–39.
- **A1 — Shared provider integration:** reconcile all 39 registered providers against existing evidence; preserve the 20 owner-reported connected providers and connect the remaining 19 if still outstanding. Include newly authorized providers in the same registry, verify actual entitlements and production consumers, and do not invent connections. Integrate missing providers in small checkpoints alongside the sport recovery they enable; avoid waiting for unrelated providers before starting a supported sport fix. P01, P05.

### Stage 1 provider inventory — mandatory foundation targets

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

### Stage 2 — Unified core intelligence
- S2.00 Reconcile existing core evidence and blockers.
- S2.01 Complete shared identities, ingestion, integrity, dynamic roles, tactical intelligence and authoritative forecast contracts. P01–P04, P16–P17.

#### Intelligent Core — mandatory foundation acceptance criteria

- [ ] **IC.01 — Shared ingestion:** reuse existing provider adapters and dispatcher, normalize identities, fixtures, players, results, lineups and statistics into shared contracts; coordinate requests, freshness, caching, deduplication and quota.
- [ ] **IC.02 — Evidence intelligence:** validate provenance, completeness, recency, sample size, conflicts and coverage; distinguish missing data from zero and verified facts from estimates; reconcile authorized sources without double counting.
- [ ] **IC.03 — Shared analytical core:** integrate existing sport-specific engines with common role, matchup, workload, form, momentum, probability, uncertainty and simulation services. One authoritative engine per sport; no parallel replacement engine.
- [ ] **IC.04 — AI orchestration:** reuse authorized Gemini, Groq, Workers AI and AI Gateway capabilities for evidence-backed analysis, structured validation and efficient routing; never fabricate data or substitute AI text for validated quantitative calculations.
- [ ] **IC.05 — Production consumers:** verify that connected providers supply usable intelligence to actual fixture, matchup, player, prediction, settlement and learning paths, prioritizing tennis, UFC, boxing and soccer recovery as their dependencies become ready.
- [ ] **IC.06 — Learning and publication:** preserve original timestamped predictions, verified outcomes and factor-level evidence; synchronize outputs across website sections, prevent future leakage and activate only validated adaptive changes.
- [ ] **IC.07 — Independence and efficiency:** Kalshi catalog/prices remain a separate eligibility/display layer, never a prediction or learning input; minimize API, Worker, D1 and R2 usage without sacrificing necessary evidence.
- [ ] **IC.08 — Foundation verification:** verify each provider's identity, permitted access, endpoint, entitlement, normalized output and production consumer; run targeted regression and cross-sport tests; record evidence in DEVELOPMENT_STATUS.md and PROVIDER_REGISTRY.json. A blocked or unauthorized source is not a completed integration; stop and report under fail-fast rules. Final activation requires all foundation criteria and resolution of mandatory provider targets with owner-approved decisions for unavailable access.

Provider integration is Stage 1; Intelligent Core acceptance is Stage 2. Preserve working fixture visibility throughout.


### Stage 3 — Individual sport engines
- S3.00 Reconcile existing sport coverage and blockers.
- **A2 — Tennis recovery:** use all authorized fixture sources, not ESPN as the sole gate; recover ATP, WTA, Challenger and ITF schedules, identities, surface/history, predictions and settlement. Verify the 14-day view against supported fixture feeds; distinguish no fixtures from stale or failed feeds. P09, P12A.
- **A3 — UFC recovery:** recover verified professional and cross-promotion histories, detailed fight statistics, scheduled rounds, styles and opponent-adjusted evidence; support sparse samples with validated uncertainty-aware methods rather than fabricated rates or forced winners. Verify the Spann–Sutherland and Kazama–Garza screenshot cases if still available; distinguish career lean from qualified forecast. P09, P03, P04.
- **A4 — Boxing recovery:** connect authorized boxing sources, recover fixtures, boxer identities, records, styles, round formats and supported predictions; verify production cards, results and learning. Add Boxing to top navigation as part of this checkpoint. P10.
- **A5 — Soccer fixture expansion:** expand verified major leagues, cups, international, women's and lower-division coverage using authorized feeds; extend beyond the current 7-day/48-hour windows where supported, with freshness-aware caching, deduplication and competition/date filters. Keep all current fixtures and completed games accessible. P08, P05, P16.


- S3.06 Verify NFL, NCAA football, NBA, NCAA basketball, MLB, NHL and every other supported sport individually. Each sport must pass fixture, winner, script, player evidence, settlement and research-access checks. P08–P10, P12A, MX.01–03.
### Stage 4 — Prediction tuning and adaptive learning
- S4.00 Reconcile existing validation and blockers.
- **C1:** complete outstanding dynamic role and confirmed lineup checkpoint P02.08, tactical intelligence and shared authoritative predictions. P02, P03, P17.
- **C2:** complete milestones, distributions, contextual value, multi-window form and momentum with validated uncertainty. P04, P06, P14, P15.

- Recover historical learning and validate adaptive updates without future leakage. P11, P12, P14, P15, MX.08.
### Stage 5 — Kalshi and parlay qualification
- S5.00 Reconcile existing selection and catalog evidence.
- **C3:** complete Sharp Money V3, exact Kalshi eligibility and correlation-aware selections without forced picks. P07.


- Apply MX.04–07, exact catalog eligibility and independent probability qualification.
### Stage 6 — Dashboard and visual polishing
- S6.00 Reconcile existing dashboard evidence.
- **B1 — Permanent completed-event access:** across every sport, especially NFL and soccer, completed fixtures must remain clickable from completed-game lists and historical/date views using stable event IDs. Preserve pregame predictions, lineup-adjusted predictions, matchup/player/injury data as available, final scores, verified statistics and settlement; distinguish pregame evidence from postgame data. Verify navigation after status transition and across dates, including mobile. P01.05–06, P11, P13, P17.
- **B2 — Daily sport navigation:** keep Home fixed and include Boxing alongside all existing sports. Order sports with verified live or scheduled games today (Pacific time) before inactive sports; within the active group prioritize major professional leagues/sports, then NCAA basketball and football, then other competitions as applicable. Use stable tie-breaking and preserve access to inactive sports and historical research; do not hide tabs on provider failure. Apply equivalent ordering to home fixture groups; within soccer prioritize active major leagues before other competitions while preserving filters. P13, P08.
- **B3 — Consistent research UI:** verify matchup cards, completed-game drilldowns, mobile layouts, Kalshi price display where exact eligible markets exist, and clearly labeled missing/stale data. Preserve independent prediction generation. P13, P17.


### Stage 7 — Final production qualification
- S7.00 Reconcile all outstanding acceptance evidence.
- **D2:** verify remaining all-sport coverage, data integrity, consistency, quota/storage optimization and dashboard requirements not already verified. P01, P05, P08, P13, P16, P17.
- **D3:** reconcile every original requirement and P02.08 plus all supplemental execution acceptance criteria above, run targeted and all-sport regressions, deploy and verify production, then activate V7.0. P18.


All 134 original IDs and supplemental acceptance criteria remain mandatory. Phase 12A must pass before dashboard completion and final activation.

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

## Historical implementation evidence — V6.9 checkpoint (not a second roadmap)

The following recovered evidence is historical, not current authorization or completion status. Current execution order above supersedes historical phase sequencing and batch authorization. Preserve implementation details, limits and commit references; consult DEVELOPMENT_STATUS.md for current evidence.

| Phase (original confirmed name) | Actual active path / remaining work at this checkpoint |
| --- | --- |
| 1 Unified Architecture | Seven-step checklist implemented in the existing production paths; see the exact acceptance checklist and release gate below. Final production verification requires the source commit to pass the main regression and live Pages exact-asset check. |
| 2 Dynamic Player Roles | Existing production workload/role paths extended across supported sports; exact seven steps below. Role changes now constrain existing predictions, ranking and contextual eligibility where supported by evidence. Historical and prospective coverage limits remain explicit; live asset verification required. |
| 3 Tactical Matchup Intelligence | Existing `ai-core/tactical-intelligence.js` rejects contradictory same-event histories, wrong/incomplete fixture identities and current-game contamination. Active NFL/NBA contextual workloads use cutoff-safe opponent history. Existing verified sport-specific integrations retained; all-sport challenger promotion still requires prospective evidence. |
| 4 Milestone & Probability Intelligence | Current matchup/league card renderer removes rejected equivalent prices; newly generated forecasts also omit those fields, add exact athlete/team binding and validate complementary/monotonic same-distribution milestone ladders. Other thresholds shown only in collapsible model evidence, not picks. Historical records and prospective validation limits retained. |
| 5 Unified API Intelligence | Existing production paths now share bounded request management, scoped quotas, validated Worker caches and consolidated provider evidence. See the original seven requirements below; live release and unavailable provider entitlements remain separate gates. |
| 6 Contextual Value Intelligence | Existing bounded context and adaptive attenuation remain active where validated; no fictitious equivalent prices or market data in sports models. Full contextual-value upgrade not established. |
| 7 Sharp Money V3 | Existing V2 statistical selection preserved; corrected user-facing probability display; original V3 promotion not established. Do not relabel V2 as V3. |
| 8 All-Sport Expansion | Existing nine sports retained; professional boxing gets a live website entry and independent sports-only collector. Complete all-sport scope not established. |
| 9 UFC & Tennis Integration Recovery | Corrected actual UFC measured-stat aggregation and progression conflicts; recovered ITF scores independent of measured rates, conflicting results quarantine, targeted scheduling and exact selector identity. Actual ITF current fixture coverage remains gated. |
| 10 Professional Boxing Integration | Owner-selected BoxingAPI.net / Boxing-Data.com via RapidAPI (reported keys in GitHub secrets). `ai-core/boxing.js`, `scripts/boxing-research.cjs`, existing UFC refresh and Pages integration: cross-source fixture verification, exact Rapid fighter-ID histories, chronological form, provisional explicit abstention/lean, historical round/method evidence and two-source settlement. No calibrated probability, punch projections, contract matching or verified live access yet. No betting prices used. |
| 11 Historical Learning Recovery | Prior immutable records kept; boxing publisher merges forecasts and settlements by fixture ID; existing tennis/UFC recovery and form evidence retained. Full historical recovery unverified. |
| 12 Adaptive Learning V2 | Existing validated learning gates and archived observations retained; no untested weights promoted. Full V2 activation and prospective quality verification outstanding. |

## Phase 1 — Unified Architecture: owner-approved seven steps

| Step | Implementation and acceptance |
| --- | --- |
| 1. Unify production prediction engines | The existing final browser/headless team predictor stamps the exact fixture after the last active overlay. Existing NFL weekly, NCAA daily, other team daily, UFC, tennis, and boxing paths consume the established production-forecast authority; no replacement model or scoring policy. |
| 2. Consolidate duplicate modules and renderers | Retire the diverging archived team/UFC readers and separate injury name-only merges in favor of one shared identity and archive gate. Existing renderers retain sport-specific statistics without modifying the live engine cache from a board. |
| 3. Establish shared fixture and player identities | Scope, event ID, actual kickoff, ordered participant IDs, and competition source when available. Player validation binds an exact athlete ID to a verified participant team; same-name different-ID athletes do not merge. Tennis retains source-specific ordered IDs, and boxing requires both independent provider ID pairs. |
| 4. Standardize statistics and prediction structures | Shared immutable capture time and production fixture reference; exact scope/venue/winner and observation cutoff validation; public board checkpoints use unchanged model scores and winner fields. Sport-native units, historical legacy capture shape, uncalibrated rankings, and abstentions remain explicit. |
| 5. Synchronize data across all website sections | Top Winners and direct All Games detail select the pinned official board first, then the original top archive, then independent archive, then eligible current engine only before start. NFL weekly and NCAA nested daily board paths restored. Tennis board and detail share first qualifying immutable archive authority, and UFC/boxing use the same verification boundary. Conflicting reused IDs cannot inherit frozen predictions. |
| 6. Preserve historical predictions and learning records | Existing archive/settlement files remain untouched. New captures record exact fixture reference and never overwrite original IDs; duplicate appends do not rewrite unchanged files. Independent analysis and rejected/shadow evidence remain separately retained and cannot substitute for the official forecast. Kalshi remains separate. |
| 7. Verify production architecture across every sport | Permanent regression cases for seven team sports, UFC, tennis and boxing, direct archived game loads and stale fixture/athlete conflicts. Main gate includes these tests and the Pages exact-asset verification includes all changed public engine modules. Provider-specific availability and prospective calibration remain separate from architectural verification. |

Source modules: `index.html`, `ai-core/production-forecast.js`, `ai-core/ncaa-daily.js`, `weekly-picks.js`, `ai-core/tennis.js`, `ai-core/tennis-daily.js`, `ai-core/ufc-factor-learning.js`, `ai-core/boxing.js`, `matchup-board.js`, `matchup-parlays.js`, `scripts/ncaa-daily.cjs`, `scripts/pick-audit.cjs`, and `scripts/game-capture.cjs`. The source commit containing this checklist is the implementation checkpoint. Complete Phase 1 only after production release verification, not just code presence. The owner subsequently authorized Phase 2 alone. Phases 3–18 are not authorized for this implementation batch.


## Phase 2 — Dynamic Player Roles: owner-approved seven steps

| Step | Active implementation and data limits |
| --- | --- |
| 1. Identify sport-specific player roles | Existing player-intelligence module distinguishes football passing/rushing/receiving roles, basketball rotations, hockey skater/goalkeeper exposure, soccer position/participation, MLB batting/pitching, tennis match workload and measured service/return, UFC observed activity and boxing measured round exposure. Positions are not proof of current roles. |
| 2. Analyze individual workload and opportunities | Existing NFL and NBA boxes, NCAA offense history and shared historical game reader retain actual matched game identities, minutes/ice time, attempts, targets, starts, plate appearances, pitches, bout duration/activity and completed tennis games. At least eight distinct prior observations for a measured shift; contradictory, current/future, missing and duplicate evidence withheld. |
| 3. Detect lineup and formation changes | Explicit prior starter/bench flags compare last five with prior cohort. Current soccer XI/formation comes only from the existing identity-verified pregame summary and is compared to recorded prior shapes. NCAA already verifies primary passer continuity and rushing committees. No invented current lineup or formation. |
| 4. Evaluate injuries and replacement players | NFL exact-player depth/absence and existing replacement workload analysis retained; verified sustained workload can exceed old position-slot target ceilings, not inherited injury volume. NBA exact regular teammate absence gates contextual uplift; matched complete rotation boxes compare actual minutes with/without that teammate when three observations per group exist. NHL exact-ID roster/availability filtering avoids wrong-ID names. Missing feeds or insufficient replacement histories do not yield inferred impact. |
| 5. Identify changing responsibilities and usage | Existing role trends apply only to the relevant metric, compare measured recent and earlier opportunities, distinguish expanding/declining/stable, and retain current-lineup uncertainty. Observed game history remains authoritative. |
| 6. Integrate role intelligence into player projections | NFL, NBA and NHL incumbent selectors apply bounded adverse role risk to ranking and deny stable-role contextual expansion when verified changes occur. Existing matchup/Sharp Money and elite evidence gates consume those role-change flags. Tennis exact-score estimates withhold on measured service/return deterioration; UFC full-distance pace withholds after measured activity decline; existing winner model/calibration and NCAA role-based scoring retained. Other sports with no verified prop engine present role history only; do not manufacture props or activate new weights. |
| 7. Validate dynamic roles across all supported sports | Tests cover every sport family, identity and time leakage, lineup conflicts, transfers/absences, role-sensitive ranking, fixture-binding, and first verified archive settlement. Existing performance report groups actual settled NFL/NBA legs by exact frozen role cohort without retraining. Local existing Cito Dec. 28 source snapshot: 498 native result rows, 325 players with usable completed-set rows, only one player with two chronological matched next-workload replay observations (baseline MAE 2.243 games; recent-window MAE 1.800); descriptive and far too small for an accuracy claim. No historic prediction or provider history rewritten. Production release checks and ongoing actual outcomes required; unavailable role/lineup/companion prop feeds and ITF/boxing identity coverage are real data limits, not completed validation. |

Production modules: `ai-core/player-intelligence-v647.js`, `nfl-player-picks.js`, `basketball-picks.js`, `historical-player-research.js`, `index.html` (same NHL browser/headless selector and existing player panels), `ai-core/ncaa-offense.js`, `ai-core/tennis.js`, `ai-core/ufc.js`, `ai-core/boxing.js`, and the existing `scripts/v647-performance.cjs` archive report. No new engine, API route, scheduler, database table, market input, or separate prediction ledger. Phase 1 source commit `8ae64f54ddbfb1b368daa476c0e8311c0be8f4d6` and release smoke compatibility commit `97b00dde1546e68587712417231a67766efc6b44`. Phase 2 source is the commit adding this checklist; Git history is authoritative. Version remains V6.9.

## Original Phase 10 scope recovered from prior conversation
APIs/data; boxer identity/history; tactical matchup; round simulation; probability engine; punch milestones; price/contract matching and historical learning. Under the owner's current market-isolation rule, no exchange price enters the sports model and no unauthorized quotes are added. Current data sources: [BoxingAPI upcoming](https://boxingapi.net/documentation/fights-upcoming), [results](https://boxingapi.net/documentation/results-guide), [Boxing Data schedule and fighter-filtered fight history](https://boxing-data.com/docs/endpoints/fights/). Only documented free/read-only endpoints are called with owner-reported keys server-side. Max two BoxingAPI calls/day, three RapidAPI calls/day and 75 RapidAPI calls/month; no new schedule, no Worker/D1 writes. No data on credentials or private payloads is published. Two-source verification remains mandatory; no forecast if insufficient results.

## Commit continuity
- `9023008171b46bfc234895f32d653198d480b837`: initial V6.9 form and forecast integrity.
- `def2d97cd5a81359f9a84af1da1924e95d74d837`: UFC progression and regression corrections.
- `78c358f1fa10c8193ab5f18039d5e472e90dc2e2`: quota-aware ITF identity recovery.
- `c3296cdf219f99cd76817407691127d9d965b6c7`: static form regression.
- `796bd374e99795c650d518db25e9dd2cb2588f26`: public smoke form fix.
- `e3aa1cf9e16da6853ea65861d96c8cb4902c00e2`: ITF targeted Cito evidence.
- `e9651d1fb5f8c47160f48d28380616879b77704d`: Phase 12A consolidated recovery.
- Current checkpoint is the source commit containing this document; read its Git history for exact SHA. Original ledger history is not rewritten. The pre-change main snapshot was `0155e0909a0892a5a37091776df27236cd5b8292`.

## Evidence and blockers
Pre-change ITF report (2026-12-28): 67 upcoming ITF fixtures, 1 with both identities linked, 0 eligible forecasts; 7 archived forecasts, 4 verified winner settlements, zero independently verified set-score settlements. Live Tennis bulk player history returned 403, details and upcoming route available. Do not relax the two distinct-opponent anchors or calibration requirements to inflate coverage. Cito targeted recovery now uses remaining slots within its established ceiling. Existing principal models, frozen historical outcomes, and prospective learning thresholds remain intact.

The new production path must pass full all-sport regression and Pages exact-asset smoke. Live provider access, live boxing fixtures/settlements, ITF actual forecast availability, and model improvements cannot be claimed from local synthetic tests or a merged commit. Phase 13 is blocked.

## Phase 3 — Tactical Matchup Intelligence: original recovered seven steps

Original approved checklist (2026-12-28), preserved rather than renumbered:

1. Analyze individual offensive and defensive matchups.
2. Evaluate injured defenders and replacement quality.
3. Identify coverage and tactical vulnerabilities.
4. Analyze coaching tendencies and adjustments.
5. Evaluate player-specific strengths and weaknesses.
6. Model expected game scenarios.
7. Quantify contextual statistical adjustments.

The later owner checklist restated the same objective: analyze offensive and defensive systems; evaluate individual player matchups; analyze coaching strategies and tendencies; identify tactical strengths and weaknesses; evaluate game scripts and situational adjustments; integrate verified tactical factors into predictions; validate tactical performance across all sports. Individual assignments, replacements, similar opponents, workload and game script must be grounded in actual measured data, apply consistently to higher/lower milestones and avoid double-counting.

| Step | Active implementation and honest boundaries |
| --- | --- |
| 1 | Existing shared tactical team comparison validates game, side, competition, date and official outcome, quarantines conflicting source observations, and computes sport-native offensive/defensive measures. NBA browser and headless matchup history now use the same verified historical box parser. NFL native line, route, target and coverage evidence remains active. |
| 2 | NBA exact team/player reported-out regular defender rotation contrasts require complete verified rotations and distinct present/absent games; a single qualified absence only. NFL defender and line replacement evidence requires explicit identities; name-only/conflicting report cannot become a measured absence. No guessed individual assignments or causal grades. |
| 3 | Use existing actual NFL coverage/target-area/front/scheme factors. NBA measured position-group points per estimated shooting opportunity, three-pointers per attempt, rebounds/assists per minute and own opponent-specific production per opportunity replace/blend, not stack, with positional baseline. Missing denominators, duplicate player IDs and conflicting aliases withhold evidence. |
| 4 | Preserve active NFL coaching/score-state and existing NCAA, soccer and combat sport native model features. Historical NBA participation in wide/close final-margin games is descriptive scenario evidence, not a claimed coach decision or confirmed future minutes. Other sports without verified coach/adjustment records retain explicit uncertainty. |
| 5 | NBA matched past opponents and NHL same-opponent output per ice minute affect incumbent player ranking only with stable measured roles, current personnel checks and sufficient distinct events. UFC and tennis use existing native individual features; boxing exact opponent/form support remains provisional pending Phase 10. |
| 6 | Remove the unsupported blanket NBA starter blowout penalty. The actual player's historical minutes in matched completed wide/close margin games provide a bounded script contrast only when the expected margin is wide and both cohorts qualify. NFL existing measured score-state workload mix and adaptive trials preserved. |
| 7 | Shared NBA contextual adjustment is used by daily and matchup paths, with the same modeled mean for both directions; competing evidence is blended within the incumbent budget. Existing NHL selector used by browser and archive applies the bounded observed matchup effect. Preserve measured NFL role shifts even when a replacement is identified, without discarding verified stable replacement cases. Frozen archives and existing measurement/learning policies remain unchanged. Existing archive report adds settled tactical cohorts; general team challenger remains advisory until prospective calibration supports promotion. |

Implementation modules: `scripts/precompute-matchup-history.cjs`, `matchup-history.js`, `basketball-data.js`, `basketball-picks.js`, `matchup-parlays.js`, `scripts/matchup-board.cjs`, `scripts/defender-matchups.cjs`, `ai-core/tactical-intelligence.js`, `historical-player-research.js`, `index.html` (existing NHL selector), and `scripts/v647-performance.cjs`. No additional provider requests, storage tables, recurring jobs, historic record rewrites or market inputs. Source commit is the commit adding this section; Phase 2 implementation source `3c2a974b3001b941d9a4c8f65cb4c39cbf64aea1`. V6.9 only. Actual cross-sport prospective accuracy, unavailable charted individual assignments and unavailable current coaching/lineup or ITF/boxing provider evidence cannot be certified by regression results. Phase 4 not authorized in this batch.

### Phase 3 add-on — Advanced Tactical, Personnel & Coaching Intelligence (owner extension, not a new phase)

Original requested objectives: (1) personnel ability versus deployed tactics, injuries/depth/fatigue; (2) coaches and coordinator preferences, predictability, adjustments, leads/deficits, similar opponents, 3/5/10-game and longer histories; (3) observed primary threats and actual defensive capacity/adjustments without assuming suppression; (4) secondary targets/carries/attempts, minutes/usage/assists/rebounds/shots, sustainable role changes; (5) counter-strategies requiring personnel, scheme, coach capability and comparable results; (6) multiple evidence-based game scripts, pace/usage, substitutions and late changes; (7) contextual value for both directions, independent of market popularity and Kalshi; (8) correlated/script-compatible parlay legs, dynamic size with no forced picks; (9) sport-specific NFL, basketball, soccer, MLB, NHL, tennis, UFC and boxing evidence; (10) frozen predicted vs observed adjustment/opportunity/script/accuracy learning, no overfit/leakage; (11) integrate, consolidate, test and deploy on main, preserve records, explicitly report gaps.

Implementation: the existing `ai-core/tactical-intelligence.js` verifies complete final linescores and exposes observed team score-response windows, without attributing team outcomes to particular coaches. Shared `matchup-history.js` computes matched empirical score-state masses and shrunken observed workload effects for NFL/NBA (NHL own-team only when exact pregame history supports it), and secondary-player redistribution conditioned on a measured primary's historical share and opponent positional allowance. `basketball-picks.js`, `nfl-player-picks.js`, the existing NHL selector in `index.html`, `matchup-parlays.js`, `ai-core/player-intelligence-v647.js`, and `ai-core/sharp-money-v2.js` consume the bounded context; no separate engine or market inputs. Existing individual coach, tactical and sport-specific models remain enabled, not replaced. The existing basketball coaching collector exposes complete 3/5/10-game bench and rotation windows when available. `scripts/matchup-board.cjs` and `scripts/v647-performance.cjs` track exact postgame checkpoints, observed workload, prospective score-state Brier/usage error and independent direction-specific tactical adaptive cohorts. No fabricated live play, individual assignment, or injury replacement evidence, no automatic elite player suppression. Scenario frequencies describe measured samples, not independently calibrated future outcomes. Generic team-outcome challenger remains gated by actual prospective performance. No new provider polling, database, scheduler, historical prediction rewrite or V7 change.

Open evidence limits: confirmed current opposing coordinator decisions, charted coverage/individual assignments and substitutions across all sports; finer-grained soccer/MLB/NHL player tactical inputs, tennis point-level tactics, ITF fixtures, boxing punch/round/corner evidence and verified coach identities/attribution are not universally provided. Missing signals are excluded, not inferred. Some teams have insufficient complete chronological histories; newly connected cohorts must settle before automatic adaptive policies can pass their independent holdout gates. Do not certify every add-on component or move to Phase 4 until these limits are resolved.

Follow-up production correction: team tactical cards now consume the same existing identity-checked matchup cache as player projections and emit sample-qualified checkpoint distributions; fresh archived packets can be enriched as new immutable revisions without refetching their source or refreshing other evidence timestamps. Corrected implementation source: `727dcfc22437ceb2ab5085cdd87295f247daffee` (initial add-on source `d25b330e1c0659a153e4f175c62ce1ca6246e3b4`).

### Owner-directed universal cross-sport consistency correction (Phase 3 add-on, V6.9)

No additional phase. Shared changes must operate at global or sport scope; competition-specific differences are restricted to verified rules, formats, identities and data coverage. Preserve original picks, archive one explicitly versioned pregame update for legacy captures, and continue existing independent adaptive validation. The 118 registry competitions use the same soccer forecast identity, archive, goal diagnostics, form and tactical routing; other team sports use the same production boundaries and verified scoreboard flow where available. Individual sports retain existing verified native models and selection gates.

## Phase 4 — Milestone & Probability Intelligence (original seven requirements)

Recovered from the owner's original Phase 4 screenshot (IMG_1607):
1. Expand sport-specific player milestones — existing NFL/NBA/NHL/soccer/MLB and college ladders retained; added measured NCAA attempts, targets and touchdowns, and NCAAB shooting attempts, steals and blocks in the existing completed-summary reader.
2. Build statistical probability distributions — same existing bounded empirical and recency-weighted distributions, quartiles, baseline and enhanced estimates; historical-only research is explicitly unvalidated.
3. Analyze workload and milestone conversion — exact same-event workload, observed production per measured opportunity, workload-cohort hit counts; impossible nonzero output with zero opportunities excluded from conversion only.
4. Generate consistent alternative thresholds — complete monotonic ladders, selected probability/vector and stress agreement, exact athlete/fixture binding; no additional forced picks.
5. Evaluate adverse scenarios and uncertainty — existing bounded scenario replay, conservative estimates, Wilson intervals, observed distribution and matched workload evidence exposed.
6. Remove synthetic prices and misleading probabilities — no equivalent prices for new forecasts; no exchange influence on selection/evaluation, no relabeling estimates as calibrated probabilities.
7. Validate milestone predictions against actual outcomes — existing immutable pregame captures and independently verified final grades; per-line Brier, log loss, mean forecast, observed rate/interval and descriptive calibration error. Contradictory finals stay quarantined. Existing production evaluation had 177 milestone-line observations across 56 groups (NBA/NFL report 2026-12-29T17:28:21Z); multiple lines can describe one player/game.

Code implementation covers the seven requirements on supported evidence paths. No new provider requests, scheduler, engine, version or archive rewrite. Final release requires passing the existing deployment checks. Actual prospective calibration and direct result-grade coverage for every sport/metric (including ITF and boxing) remain evidence-limited; do not certify those as validated or promote untested weights.


## Phase 5 — Unified API Intelligence (original seven requirements, IMG_1608)
1. Consolidate existing data providers — existing sports-specific evidence collectors and production engines retained. The provider status report now consumes their existing Live Tennis, Cito, boxing, CFBD and NFL matched-evidence reports instead of duplicate paid probes; Propline remains display-only, Kalshi excluded.
2. Establish shared API request management — one bounded session-local JSON request policy in the existing provider verification script, also consumed by matchup-history and tactical collection; validated Worker JSON cache extends the existing transport.
3. Eliminate redundant requests — exact in-flight/same-session reuse, NBA/NFL five-day schedule batches with single-date safety fallback, no unnecessary ESPN team schedule probe when exact summary confirms detail. Distant matchups reuse valid recent history. Removed routine full repository backup artifacts from the two touched workflows; historical archives retained.
4. Optimize caching and historical storage — short TTL validated cache on existing CFBD and soccer/public proxy routes, original retrieval timestamp retained, no failed/empty payload cached, key values never exposed; existing compact ledgers, no new D1/KV/R2 writes, tables or jobs.
5. Implement provider reliability and fallback systems — rate-restricted session scope pauses, exact identity and incumbent fallback retained, RapidAPI permission cooldown with explicit operator retry after change, tennis/Cito stop further restricted work. Authenticated BYOK-only Groq gateway route is enabled only by successful real inference evidence; direct provider fallback only after definitive auth/route refusal, no retries after uncertain generation.
6. Monitor quotas, permissions and data freshness — actual network/reuse/suppression counts and safe quota headers in current report and existing integration panel; known plan limits and archive freshness are explicit.
7. Verify coverage, accuracy and resource consumption — fixtures, final score conflicts, individual-sport match coverage, independent source gates and existing frozen performance reports retained; regression tests exercise caching and fallback cost. Report live check results separately. No claim of a calibrated accuracy gain without prospective outcomes.

Remaining external gates: Boxing RapidAPI subscription refusal, ITF exact identity and history coverage, broader Striker and other API entitlements; AI gateway inference and Worker-only AI keys require real tests and secure bindings. No new model version, provider plan or prediction engine.

### Shared score and player forecast checkpoint (2026-12-31)
- One score-derived script uses the same production forecast and exact fixture identity. Fight/tennis scripts expose only established winner or set/round evidence; unavailable exact details are not manufactured.
- NFL/NBA: separate independent 10/5/3-player forecast tiers; supports both over and under with distinct players, verified role, score context, compatibility, and prospective model evidence. No forced fill or assumed joint probability. The original pregame selection ledger remains intact; new tiers are stored and settled separately.
- Soccer: one moderate card only (up to five verified starters, goals/assists only, recent-weighted expected actual output >1 and within the independent team goal expectation). It remains provisional until prospectively validated; no post-kickoff reconstruction. Other sports have no player parlay.
- Public Kalshi catalog: read-only isolated HTML for NFL/NBA, lazily opened on request. Separate short-lived cache, no script, CORS data bridge, account access, order routes, prediction inputs, training, odds ranking or implied-value claim. Unmatched/stale/unsupported contracts remain unavailable.
- These changes reuse existing data and do not constitute proof of complete provider coverage; each source still needs the earlier connection-to-production evidence checks.

- Final two-hour pregame catalog display independently checks exact available contract identity and shows already validated, compatible reserve targets if the primary contract is confirmed absent. Prices never select a reserve; no change to the frozen model forecast, rank, score, player estimates, or ledger grade. Shown only in the isolated catalog, when opened; no extra background polling.

### 2026-12-31 — personalized fixture narrative and boxing access
- Existing score projection stays authoritative. Read-only game script now combines exact-fixture season schedule results, cutoff-filtered recent form/direction, offense versus defense scoring, and matching saved player projections or explicitly labeled same-team historical leaders. Never market inputs or invented names; completed games do not reuse postgame leader feeds. No new provider requests.
- Boxing: main sports navigation and provider-listed upcoming bouts remain visible even without cross-source confirmation. Primary verified amateur/Olympic history may supplement sparse professional samples, weighted by verified competition level, recency and known opposition; provisional only. Two daily history requests maximum, cooldown on refusal, existing official forecast and settlement preserved.
- Existing Worker deployment includes player-catalog module changes and isolated, closed-document smoke test.
