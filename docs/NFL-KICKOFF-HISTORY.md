# NFL favorites by kickoff · v6.1.1

Open **NFL → All Games** or **Top Winners** and expand **Favorites by kickoff**. An NFL game’s Prediction page starts with its own kickoff window and both teams. The league view starts with Monday night and regular season games. The controls only filter historical results.

## Source and scope

The baseline contains 1,359 regular season games and 65 playoff games from 2021–2025 plus 223 regular season games from 2026 through December 20. Times and seasons come from [nflverse schedules](https://github.com/nflverse/nflverse-data/releases/tag/schedules), maintained by Lee Sharpe, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The initial extract uses the [corresponding source table](https://github.com/nflverse/nfldata/blob/88ca9276d6bcad1188f6c60bbbe53cd74087d478/data/games.csv). Currentscy normalizes teams and times, selects completed games, and computes the comparisons. See the [data dictionary](https://nflreadr.nflverse.com/articles/dictionary_schedules.html) for the sign convention. Some nominal home stadiums in 2025 differ from the actual venues. The [NFL international schedule](https://media.nfl.com/news-and-releases/international/nfl-announces-schedule-for-2025-international-games) identifies those seven matchups.

The regular season and postseason are separate, including January games that belong to the previous season. Night starts at 7 PM Eastern, late starts at 9 PM. Window names describe kickoff times. Broadcast affiliations can vary. Holiday games include Thanksgiving, Christmas Eve, Christmas Day and January 1.

A positive spread favors the home side. Outright wins exclude ties. Covers exclude pushes. Both favorite rates exclude zero or absent lines. Other kickoffs exclude the selected window, with all remaining filters held constant. The team table grades that team's own results whether favored or an underdog. Wilson intervals are unadjusted, descriptive 95% intervals. Team strength, rest, spread mix, repeated teams and small samples limit interpretation. There is no causal, profitability or predictive claim.

## Operation

The existing settlement workflow refreshes the schedule at most once each in-season Eastern day after 5 AM. Only games from prior dates and at least six hours past kickoff with consistent final score fields are accepted. Missing history or changed final scores retain the last checked table. Changed data goes through the existing publisher. The browser loads the schedule history and two small display files from the same site on expansion. The timestamp below the panel is the date of the last game included.

Only independent first matchup picks made before kickoff with a matching settlement can enter the comparison. Game ID, kickoff, sides and final scores must agree. Prior market-influenced picks, late saves, duplicate settlements and tactical trials are excluded. The comparison never supplies an input to prediction, ranking, learning or grading.

For an offline rebuild, run `python3 scripts/nfl_kickoff_history.py --csv /path/to/games.csv --output /tmp/history.json`. Use `--refresh` in place of `--csv` for the current published schedule. Run `node --test scripts/nfl-kickoff.test.cjs scripts/market-access.test.cjs` and `python3 -m unittest discover -s scripts -p 'test_nfl_kickoff.py'`.

## Money and ticket shares · Phase 1C activation and verification

Select **Spread** or **Moneyline**. Money measures the share of dollars bet. Tickets measure the share of bets. A 60% money share and 45% ticket share differ by 15 percentage points. Neither total dollar volume nor the identity or skill of the bettors can be inferred from those percentages.

### Automatic source

The optional automatic comparison uses the [PropLine NFL API](https://prop-line.com/docs), covering DraftKings customers. It can only read NFL scores, current splits, and changes for a matched event. [Provider terms](https://prop-line.com/terms) permit individual display and derived insights. There is no bulk feed, raw archive or provider credential in the site.

An owner who accepts the provider terms can add the free key as the **PROPLINE_API_KEY** repository [Actions secret](https://github.com/currentscy/Currentscy-Picks/settings/secrets/actions/new). Keep it out of source code, logs, issues, variables, chat and the browser. The next main [settlement run](https://github.com/currentscy/Currentscy-Picks/actions/workflows/pick-audit.yml) and subsequent Pages release pick it up without changing code. Run that workflow on main for an immediate check. The initial state is inactive until a provider check succeeds. Removing the secret stops future API reads. Saved categorical research survives.

- The website release looks for games in the next 72 hours in the existing NFL schedule. At most one league request is made per release. Only the current individual game display is written in the temporary Pages copy. The app rejects readings two hours old, at or past kickoff, or with unmatched teams. The site updates on the existing settlement and release cycle, usually hourly. The source time is shown in Eastern time. Reopen the panel to refresh after five minutes.
- The first in-season settlement after 5 AM Eastern checks for finals from November 27, 2026 onward. Earlier history is unavailable and the first day can be partial. The job compares both team IDs, kickoff, final status and scores to the checked games, then fetches a maximum of 60 event histories per batch with a total request cap of 75. Missing coverage is retried. A full comparison requires both teams at the same observation time, opposite spread lines and percentages that add to 100. Late data, ambiguous observations, conflicting team identities and truncated histories are excluded.
- The repository keeps only categories tied to a verified game. They describe which side had more money and tickets, thresholds reached, a gap of at least ten points, direction of change and the graded result. No missing share is inferred from a favorite, score, price change or pick. The favorite comes from the schedule. A different favorite in the final observed sportsbook spread or a pick’em disqualifies that spread comparison. The comparison grades the last paired pregame line, which can differ from the schedule used for the favorites panel. Bets placed earlier may have had other lines.
- Choose a team to see its outcomes when money backed it or the other team. With **All teams** the focus is the favorite. The support control sets the cutoff for money and ticket support rows, majority-backed side results and agreement with Currentscy. The gap and movement rows use the conditions shown in their labels. A dash means no eligible decisions. The published VSiN study is fixed context outside the calculations.

### Personal entries

On a scheduled game’s Prediction tab, open **Favorites by kickoff → Record my own percentages**. Enter the home side’s money and ticket shares from the same source and market. For spread entries, also enter the signed home spread. The browser derives the other side for this two-sided market. Keep the source consistent if updating it. The first and latest readings use the device clock. Personal readings are self-reported and cannot establish an independently verified history.

Entries stay in this browser on this site. Clear an entry before kickoff from its form. Clearing site data also removes all entries. After a corresponding final appears in the history table, **My entries** becomes available under History source. The app keeps personal entries separate from provider results. Neither source updates picks, confidence, learning, parlays or official grades.

### Verification

Run `python3 -m unittest discover -s scripts -p 'test_nfl_propline.py'` and `node --test scripts/nfl-kickoff*.test.cjs scripts/market-access.test.cjs`. The release tests never call the provider with test data. A separate mobile browser test uses synthetic readings and a disposable profile. On production, use the actual matched game counts and time stamps to distinguish an active source from an inactive, empty or stale one. The settlement log reports the number of requests, eligible finals, matched finals and games with verified observations. No key, raw response, URL or provider error body is logged. A successful historical check is distinct from a fresh per-game reading. A signed-in owner must configure Pages to publish the explicit Actions artifact rather than any competing branch build if the latter overwrites the transient display. Manual entries remain optional.

### Optional SportsDataIO export

The separate private offline adapter still requires a licensed production GameBettingSplit export, an explicit NFL_SPLITS_RIGHTS confirmation and --splits. Keep both input and output outside the repository. No automatic job sets that flag or publishes this provider's data.
