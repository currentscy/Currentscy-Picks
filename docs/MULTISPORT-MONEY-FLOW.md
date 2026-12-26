# Market intelligence foundation for v5.4 · site v6.4.3

Open a match, select **Prediction**, then look for **Market money flow**. Switch between spread, moneyline and total. The card shows a single sportsbook's customers. Ticket share counts bets. Handle share measures dollars. The public side here means the ticket majority at DraftKings. The data cannot distinguish professional and casual bettors.

## How to interpret the signal

- **Larger bets** requires a side with more than half the handle, fewer than half but more than zero tickets by percentage, and at least a 10 percentage point gap between handle and tickets.
- **Reverse movement** requires two different pregame readings of the same market, matchup, start and source. The same side must hold a ticket majority in both readings, while the line or price moves toward another side. The first observation can be later than the actual opener.
- **Possible sharp action** requires both conditions favoring the same side. These are initial screening rules. They carry no win probability or confidence adjustment. News, low volume, book adjustments and individual large wagers can all produce similar patterns.
- A lower signed spread moves toward that team. A higher total moves toward the over. For a moneyline or an unchanged line, divide each implied price probability by the sum across all outcomes. A unique largest gain of at least one percentage point counts as a price move. An unavailable price has no implied direction.
- The card notes moves observed at least 24 hours before the start. It can flag integer crossings such as 3 or 7 between spreads. Neither condition adds weight. Touching a number is distinct from crossing it.
- A separate detector requires aligned changes across at least three distinct book identifiers within a five-minute window. It remains disconnected. This single-book release cadence cannot verify multi-book steam.

For example, suppose A has 78% of tickets at both readings. A moves from −3.5 to −2.5. B moves from +3.5 to +2.5, with 22% of tickets and 55% of the handle. The gap on B is +33 percentage points. The average B stake is roughly 4.3 times A's, calculated as (55/22) divided by (45/78). The estimate uses rounded shares and requires both sides with positive values. A single reading shows the imbalance alone.

## Permission and coverage

Reviewed December 25, 2026. [PropLine terms, sections 1 and 2](https://prop-line.com/terms) permit individual values and insights inside the product and local records for research. Bulk publication, data resale and redistribution as a feed need separate rights. Section 2a limits prices from Caesars, Circa and bet365 by plan. No additional books are enabled. [DraftKings splits documentation](https://prop-line.com/docs) describes one sportsbook across its jurisdictions. A public webpage or a consumer subscription alone does not establish reuse rights.

- PropLine supplies DraftKings splits where available for NFL, NBA, NHL, MLB, NCAAF, NCAAB, UFC, EPL, UCL, UEL and MLS. A soccer moneyline must include the draw.
- PropLine supplies DraftKings odds only for tennis, La Liga, Serie A, Bundesliga, Ligue 1 and Liga MX. The display cannot infer shares from odds.
- No direct website collection from DraftKings, Action Network, VSiN, Pregame, Covers, Pinnacle, Circa or Bookmaker. No third-party market scraping. The official Kalshi display is a separate user-opened widget with no data bridge. No broader permissions for sports feeds or league rights are assumed.

## Capture and review

1. The existing Pages workflow requests each configured competition at most once per release with the private PropLine key. There are at most 17 calls with the existing quota stop. Timing follows successful releases, normally about hourly and subject to delays. The UI checks the published data at two-minute intervals while a selected match is open. No API key reaches the browser or the display build subprocess.
2. The adapter accepts up to 32 near-term fixtures per competition. It validates source, event times, sides, lines, sums and team identity. The pregame horizon is 72 hours. Readings expire after two hours. The selected match must uniquely match both competitors and the scheduled time. NBA and NHL allow up to 15 minutes of schedule difference, with capture limited by the earlier start. Postponed, ambiguous and canceled fixtures cannot generate a new signal.
3. The Pages copy holds a fixture index and individual current cards. Only the selected match loads a card. The builder checks the prior site's corresponding card for a first observation. The upgrade accepts only the previous verified pregame display within 24 hours. Missing or incompatible comparisons produce no inferred movement. The shared postgame review carries directions and times for up to 14 days or 1,500 fixtures. It is best effort across releases and can be interrupted by a missing prior site. No shared archive of raw percentages, line series or prices is produced.
4. An open match also saves validated exact pregame splits on that browser in the separate IndexedDB database `currentscy-display-v1`. It keeps the first and most recent readings up to 128 per fixture and expires records on access after 90 days. On a later visit, choose a saved time within the same match. Device storage may be cleared, blocked or evicted. No pregame visit means only the shared directional review may be available. No postgame data can fill an earlier gap.
5. The card accepts a copy of the fixture identity. It has no access to prediction state, ranking functions or training storage. The application rejects marked market records from learning. Existing NFL kickoff history remains separate. This release leaves sports models, original picks, parlays, settlements and historical checkpoints in place.

## Release checks

Run `node --test scripts/money-flow.test.cjs scripts/market-access.test.cjs scripts/phase5-production-audit.test.cjs` and `python3 -m unittest discover -s scripts -p 'test_multisport_propline.py'`. The browser check runs when Google Chrome is installed and uses only synthetic data on loopback. The Pages check validates the market index and all split cards and compares live assets, including up to two current split cards, with the built release.
