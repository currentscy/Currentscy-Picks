# Currentscy Picks — shared development principle

Applies to NFL, NBA, NCAA football, NCAA basketball, soccer, NHL, MLB, UFC and tennis. Use the existing engines and verified data; never rebuild unnecessarily.

1. One canonical matchup forecast per sport, fixture, and capture time. Winner, upset, score and player views consume the appropriate outputs, not independent conflicting directional forecasts. Market comparison is separate from underlying sporting evidence. Player props and team outcomes may need different units and valid evidence; do not reuse raw weights across sports or markets.
2. Integrate credible, applicable, pregame evidence with small bounded initial weights. Unsupported data stays neutral, rather than invented. Measured observations take priority over estimated assignments. Source rights and chronology are mandatory.
3. Share fixed budgets across overlapping tactical families; preserve opposing evidence, prevent duplicate inputs, and retain baseline and leave-one-factor-out traces.
4. Record actual prospective predictions and verify official outcomes. AI questions assumptions afterward against frozen evidence, including hits, misses and major errors. AI hypotheses are never training labels or proof of cause.
5. Use observed errors and chronological results to adjust the influence of factors with conservative shrinkage. Compare against the unchanged baseline, report uncertainty and abstentions; do not label unvalidated estimates calibrated or claim a target accuracy without evidence. Major model replacement or claims of improvement require independent evaluation and rollback safeguards.
6. Preserve already-published weekly/daily records, avoid lookahead and cross-sport regressions. Code integration, deployed activation, evidence coverage and empirical improvement are different acceptance states.

This is the engineering standard for future sport implementations; existing sport engines must be audited against it individually before being certified compliant. NFL team hybrid v1 is the first application alongside the existing 24-factor player model.
