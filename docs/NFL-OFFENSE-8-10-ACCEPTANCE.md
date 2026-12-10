# NFL offensive phases 8–10: acceptance and remaining evidence

Scope: existing NFL matchup board, tactical collector and immutable ledger on main. No changes to the separate paper-trading project. The exact original offensive phases 8–10 roadmap was not recoverable; the following acceptance criteria implement the user's requested remaining work without inventing historical certification.

## Phase 8 — situational offensive intelligence

- Use the team's verified current-season score-state pass/run mix with minimum 30 observed plays per condition, bounded shrinkage and no invented coaching attribution.
- Replace the existing generic script adjustment when qualified; never stack a second script factor.
- Prefer the immutable official winner-board forecast for game context; for unranked fixtures use separately labeled recent team-score context with at least three unique independently verified finals for each side. Fail closed for stale, mismatched or insufficient evidence. This is not a new winner forecast.
- Preserve other offensive/defensive weights and other sport behavior; archive evidence and run regression tests.
- Live acceptance requires a genuinely captured pregame board with qualifying score-state evidence. Neutral/no qualifying context is not a failure of code but does not count as activation.

## Phase 9 — actual outcome and provenance

- Join a pre-kickoff immutable player forecast to the exact ESPN completed fixture, team/player identity, observed metric and result time. Do not infer missing participation, zero yards, or market settlement.
- Use existing scheduled NFL settlement before generation of the next board; no fabricated/backdated outcomes. Preserve mode and metric cohorts, distinct fixtures and chronological ordering.
- Retain one representative compact paired feedback trace per cohort, not raw provider feeds.

## Phase 10 — integrated feedback and production acceptance

- Archive the feedback board/game/time, weight, and evidence generation time in the next eligible forecast.
- Report a non-neutral weight used by a later distinct pregame fixture only when the trace and forecast match chronologically. A calculated weight or an active nominal factor alone is not evidence of adaptive learning.
- Run targeted NFL and shared historical learning regressions, broader audit and deployed-site checks; compare actual published weekly archive and matchup board assets. Do not claim weekly winner ranking consumes every player-prop adjustment: they are separate output paths.
- Prove real-world effectiveness separately from operation of feedback; require actual chronological results and a sufficiently large independent evaluation before making accuracy/calibration claims.

## Coverage and line intelligence boundaries

CB1/CB2, side corners, nickel, safety, linebacker and secondary help roles are projected from verified depth and availability; observed snap/coverage samples remain separate from primary assignments. No future coverage assignment is confirmed by a depth chart. Exact historical pair export must have lawful publication permission and independent completed-game/team/player validation. Configure optional HTTPS bearer endpoint using repository Actions secrets COVERAGE_ASSIGNMENTS_URL and COVERAGE_ASSIGNMENTS_TOKEN; alternatively private local COVERAGE_ASSIGNMENTS_FILE. The endpoint must return schemaVersion 1, provider, generatedAt, licenseAllowsPublication true, and assignments with gameId, playId, receiverId, defenderId, offenseTeamId, defenseTeamId, kickoff, observedAt, assignmentType primary_target_coverage, HTTPS source, complete and yards. No tokens or raw exports in repository; no credentials means unavailable. Historical pair evidence cannot establish future assignments.

Line evidence reports individual observed snap shares, team sacks/attempts and designed-run efficiency and bounds on simultaneous five-player snap overlap based on marginal shares, not actual simultaneous charted snaps or individual blocking grades. The existing line association drives scoring only when its sample qualifies.

Full route provider activation remains subject to the separate documented rights, endpoint and validation requirements in authorized-full-route-feed.md. Current-season participation and exact coverage/route data must never be replaced by invented charting.

## Operational evidence

The canonical reports in research-ledger/matchup-decisions expose feedbackStatus, latest verified feedback and nextForecast where applicable. Empty cohorts and neutral weights are not proof of learning. Await a completed real NFL fixture and a later captured board when no qualifying outcomes exist; no simulated result may be published to the real ledger.
