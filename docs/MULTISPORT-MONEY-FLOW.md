# v6.2.2 — multi-sport market display

One independent, read-only pregame card only on the selected individual match’s Prediction tab. League lists, rankings and navigation never mount or fetch the card. If a match has no verified reading, show one short status instead of a table or inactive controls. Market selections: spread, moneyline and total. The displayed favorite is the source's moneyline favorite when known, otherwise the spread favorite (labeled). A money/tickets gap is percentage points, not a dollar amount or a prediction. Soccer moneylines include draw when offered. Missing, stale, unmatched, cancelled and started events never acquire an inferred split.

- PropLine / DraftKings splits: NFL, NBA, NHL, MLB, NCAAF, NCAAB, UFC, EPL, UCL, UEL, MLS.
- PropLine / DraftKings odds only: tennis, La Liga, Serie A, Bundesliga, Ligue 1, Liga MX; money and ticket shares unavailable.
- Existing fresh DraftKings schedule odds can provide line/favorite if the independent display has no matched record; shares remain blank.
- Strict competitor matching; NBA/NHL uniquely matched team pairs may differ by up to 15 minutes for source tipoff/puck drop timing. Other sports require exact scheduled time. Near-term horizon 72h; up to 32 individual current match displays per competition and no provider archive, event IDs, raw prices, keys, or raw API responses in the site artifact. Stale source (over two hours) is not displayed.
- One bounded private fetch per competition per release (17 requests maximum); stop before exhausting the daily limit and keep the existing NFL historical job separate. Normal refresh follows the existing hourly successful settlement/release cycle, subject to Actions delays and source availability. The release creates the small display JSON in the filtered Pages copy only.
- The NFL historical kickoff section is separate and collapsed. Existing historical records and result learning are unchanged. No market share data is ingested into predictions, rankings, parlay generation or learning. No Kalshi data is used.

Provider documentation: https://prop-line.com/docs — Betting Splits: DraftKings. The feed offers percentages, not absolute dollar volume. A feed connection does not guarantee all markets or all active fixtures have data.

## Phase 1D in v6.4.1

The details panel retries unavailable feeds with a shared cooldown, expires stale readings on screen, and distinguishes empty competitions from transport failures. A fresh schedule-only reading shows the available lines without empty share columns. The separate, user-opened sports ticker has no connection to this feed. See [the release notes](PERFORMANCE-V5.4.md) for the Pages deployment setting and the isolated display.
