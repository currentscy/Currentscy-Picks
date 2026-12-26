# Market intelligence for v5.4 · Phase 2 · site v6.4.5

Open a match, select **Prediction**, then look for **Market money flow**. Switch between spread, moneyline and total. The ticket and dollar shares describe DraftKings customers. Pinnacle, FanDuel and BetMGM provide independent price comparisons where available. Ticket share counts bets. Handle share measures dollars. The public side here means the ticket majority at DraftKings. The data cannot distinguish professional and casual bettors.

## Reading the five levels

These are conservative screening rules. No historical win rate has been established. They give no probability of winning or estimate of how many professionals bet.

| Card label | Meaning |
| --- | --- |
| Insufficient evidence | No clear split, or a possible signal has conflicting evidence. |
| Public tickets | One side has over 50% of tickets and no other side meets the larger-wager rule. Handle is displayed separately. |
| Potential sharp money | One side has over 50% of the handle on more than zero and under 50% of the tickets, with a gap of at least 10 percentage points. This is a size imbalance. A single large wager could explain it. |
| Strong evidence | The imbalance is backed by a recent reverse move consistent with the overall move, a stable ticket majority, and injury coverage for both teams. No observed conflict or recent alert. |
| Very strong evidence | Strong evidence plus at least two other books moving the same way on the same basis. Late readings also require lineup coverage for supported competitions. |

Ticket share, handle share, their difference and the estimated relative average stake come from the same bets. They count once. Rounding can distort small shares. An outcome below 3% of tickets or 1% of dollars caps a potential signal at that level. Absolute betting volume is unavailable.

For example, suppose A has 78% of tickets at both readings. A moves from −3.5 to −2.5. B moves from +3.5 to +2.5, with 22% of tickets and 55% of the handle. The gap on B is +33 percentage points. The average B stake is roughly 4.3 times A's, calculated as (55/22) divided by (45/78). The estimate uses rounded shares and requires both sides with positive values. A single reading shows the imbalance alone.

## Checking movement and other explanations

- Compare each sportsbook with its own previous price on the same event, full-game market, start time and sides. The first verified reading can be later than the opening line. A lower signed spread moves toward that team. A higher total moves toward the over. Reverse movement requires the same ticket majority at both ends and a move against it.
- For moneyline or fixed-line price movement, divide each implied price probability by their sum. A unique largest gain of at least one percentage point counts. The ticket majority's share must fall to qualify as reverse. DraftKings can fill its own missing prices from a matching main line within five minutes of the split. A change of price source cannot establish movement.
- The most recent interval must confirm the direction and type of the overall move to qualify for a strong signal. A gap over three hours blocks a strong rating. Both observations at least 24 hours out count as early. Both in the final 90 minutes count as late. An interval crossing those boundaries has uncertain timing. Strict crossings of 3 or 7 on NFL spreads appear separately and add no weight.
- Compare only distinct books with fresh main lines and overlapping time windows. The price checks reject withdrawals, copy books, ambiguous duplicates and observations older than 15 minutes. A rapid move requires at least three aligned books including DraftKings with the entire observed change bracketed within five minutes. Normal hourly updates cannot establish that timing.
- An opposing book, reversal, change of ticket majority, a different current DraftKings line, movement against the larger wagers, or a relevant injury, lineup or news alert blocks a sharp rating. The underlying direction and reason remain visible.
- Injury and lineup reports use dated changes for matched teams. Only confirmed lineup announcements count. Alerts cover the latest move interval up to three hours plus a 30-minute buffer. Without a new move use 90 minutes plus the buffer. Missing reports stay unknown. Dated team headlines already loaded for the same game are checked on the device for injury, roster, weather and related terms. This limited screen can miss important news or flag unrelated updates. No player names or headline text enter the market records. A device alert can suppress a rating locally without changing the shared review.

## Permission and coverage

Reviewed December 26, 2026. [PropLine terms, sections 1 and 2](https://prop-line.com/terms) permit individual values and insights inside the product and local records for research. Bulk publication, data resale and redistribution as a feed need separate rights. Section 2a limits prices from Caesars, Circa and bet365 by plan. Those three books remain disabled. Only the four named books above are requested through the same API. [DraftKings splits documentation](https://prop-line.com/docs) describes one sportsbook across its jurisdictions. A public webpage or a consumer subscription alone does not establish reuse rights.

- PropLine supplies DraftKings splits where available for NFL, NBA, NHL, MLB, NCAAF, NCAAB, UFC, EPL, UCL, UEL and MLS. A soccer moneyline must include the draw.
- PropLine supplies DraftKings odds only for tennis, La Liga, Serie A, Bundesliga, Ligue 1 and Liga MX. The display cannot infer shares from odds.
- No direct website collection from DraftKings, Action Network, VSiN, Pregame, Covers, Pinnacle, Circa or Bookmaker. No third-party market scraping. Kalshi frames, charts, links, storage and ingestion are disabled pending documented authorization. No broader permissions for sports feeds or league rights are assumed.

## Capture and review

1. The Pages workflow runs the existing 17 requests first with the private PropLine key. It then makes up to 14 optional calls for active split competitions, with a 40-second budget for starting calls. Prices come first, then injuries, then supported lineups within six hours. Unknown or low remaining quota stops optional calls. The reserve covers 17 calls per remaining UTC hour plus 100 for other work. Timing follows successful releases, normally about hourly and subject to delays. The UI checks the published data at two-minute intervals while a selected match is open. No API key reaches the browser or the display build subprocess.
2. The adapter accepts up to 32 near-term fixtures per competition. It validates source, event times, sides, lines, sums and team identity. The pregame horizon is 72 hours. Readings expire after two hours. The selected match must uniquely match both competitors and the scheduled time. NBA and NHL allow up to 15 minutes of schedule difference, with capture limited by the earlier start. Postponed, ambiguous and canceled fixtures cannot generate a new signal.
3. The Pages copy holds a fixture index and individual current cards. Only the selected match loads a card. The builder checks the prior site's corresponding card for a first observation and the last comparable prices. Each active match holds one current set of normalized comparison quotes. A first deployment needs a later refresh before it can confirm other books. The upgrade accepts only the previous verified pregame display within 24 hours. Missing or incompatible comparisons produce no inferred movement. The shared postgame review carries directions, times, coverage flags and evidence levels for up to 14 days or 1,500 fixtures. It is best effort across releases and can be interrupted by a missing prior site. No shared archive of raw percentages, line series or prices is produced.
4. An open match also saves validated exact pregame splits on that browser in the separate IndexedDB database `currentscy-display-v1`. It keeps the first and most recent readings up to 128 per fixture and expires records on access after 90 days. On a later visit, choose a saved time within the same match. Device storage may be cleared, blocked or evicted. No pregame visit means only the shared directional review may be available. No postgame data can fill an earlier gap.
5. The card accepts a copy of the fixture identity. It has no access to prediction state, ranking functions or training storage. The application rejects marked market records from learning. Existing NFL kickoff history remains separate. This release leaves sports models, original picks, parlays, settlements and historical checkpoints in place.

## Release checks

Run `node --test scripts/money-flow.test.cjs scripts/market-access.test.cjs scripts/phase5-production-audit.test.cjs` and `python3 -m unittest discover -s scripts -p 'test_multisport_propline.py'`. The browser check runs when Google Chrome is installed and uses only synthetic data on loopback. The Pages check validates the market index, recomputes evidence levels and checks all split cards and compares live assets, including up to two current split cards, with the built release.
