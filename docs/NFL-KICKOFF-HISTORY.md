# NFL favorites by kickoff · v6.0.1

Open **NFL → All Games** or **Top Winners** and expand **Favorites by kickoff**. An NFL game’s Prediction page starts with its own kickoff window and both teams. The league view starts with Monday night and regular season games. The controls only filter historical results.

## Source and scope

The baseline contains 1,359 regular season games and 65 playoff games from 2021–2025 plus 223 regular season games from 2026 through December 20. Times and seasons come from [nflverse schedules](https://github.com/nflverse/nflverse-data/releases/tag/schedules), maintained by Lee Sharpe, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The initial extract uses the [corresponding source table](https://github.com/nflverse/nfldata/blob/88ca9276d6bcad1188f6c60bbbe53cd74087d478/data/games.csv). Currentscy normalizes teams and times, selects completed games, and computes the comparisons. See the [data dictionary](https://nflreadr.nflverse.com/articles/dictionary_schedules.html) for the sign convention. Some nominal home stadiums in 2025 differ from the actual venues. The [NFL international schedule](https://media.nfl.com/news-and-releases/international/nfl-announces-schedule-for-2025-international-games) identifies those seven matchups.

The regular season and postseason are separate, including January games that belong to the previous season. Night starts at 7 PM Eastern, late starts at 9 PM. Window names describe kickoff times. Broadcast affiliations can vary. Holiday games include Thanksgiving, Christmas Eve, Christmas Day and January 1.

A positive spread favors the home side. Outright wins exclude ties. Covers exclude pushes. Both favorite rates exclude zero or absent lines. Other kickoffs exclude the selected window, with all remaining filters held constant. The team table grades that team's own results whether favored or an underdog. Wilson intervals are unadjusted, descriptive 95% intervals. Team strength, rest, spread mix, repeated teams and small samples limit interpretation. There is no causal, profitability or predictive claim.

## Operation

The existing settlement workflow refreshes the schedule at most once each in-season Eastern day after 5 AM. Only games from prior dates and at least six hours past kickoff with consistent final score fields are accepted. Missing history or changed final scores retain the last checked table. Changed data goes through the existing publisher. The browser fetches one same-origin file on expansion. The timestamp below the panel is the date of the last game included.

Only independent first matchup picks made before kickoff with a matching settlement can enter the comparison. Game ID, kickoff, sides and final scores must agree. Prior market-influenced picks, late saves, duplicate settlements and tactical trials are excluded. The comparison never supplies an input to prediction, ranking, learning or grading.

For an offline rebuild, run `python3 scripts/nfl_kickoff_history.py --csv /path/to/games.csv --output /tmp/history.json`. Use `--refresh` in place of `--csv` for the current published schedule. Run `node --test scripts/nfl-kickoff.test.cjs scripts/market-access.test.cjs` and `python3 -m unittest discover -s scripts -p 'test_nfl_kickoff.py'`.

## Money and ticket shares

The public build has no sportsbook connection. The optional private adapter reads an array of production [SportsDataIO NFL GameBettingSplit exports](https://sportsdata.io/developers/data-dictionary/nfl) only after rights for analysis and public display are confirmed. It requires a separate operator attestation via NFL_SPLITS_RIGHTS and an explicit --splits file. The input and output must stay outside the repository. No scheduled job sets this flag or requests this feed. Using the adapter cannot publish shares. Verify feed entitlement, provider identifiers, paired timestamps and any display restrictions before a future release.

The adapter keeps full-game moneyline and spread records separate. It matches the season, stage, kickoff and both teams. Home and away observations must share a time and total 100% for each measure. Only the first and last paired observations before kickoff contribute to movement. Shares are equal-weighted per game. The 60%, 70%, 80% and 90% filters are descriptive thresholds. A money split cannot identify dollars, professional bettors or an exact historical spread at that sportsbook.
