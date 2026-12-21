import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import nfl_kickoff_history as history
from nfl_betting_splits import approved_splits, eastern, summarize

NOW = dt.datetime.fromisoformat("2026-12-21T14:00:00+00:00")
ROW = dict(game_id="2026_13_DAL_SEA", espn="401873108", season="2026", gameday="2026-12-07",
           gametime="20:15", game_type="REG", home_team="SEA", away_team="DAL",
           home_score="36", away_score="10", home_rest="7", away_rest="10",
           result="26", total="46", overtime="0", spread_line="3.5", div_game="0",
           location="Home", stadium_id="SEA00", stadium="Lumen Field")
GAME = history.normalize(ROW, NOW)
AUTH = {"NFL_SPLITS_RIGHTS":"sportsdataio-production-analysis-and-public-display"}


def snapshot(time="2026-12-07T17:00:00", money=70, tickets=42):
    return [dict(BettingMarketID=1, Created=time, BettingOutcomeType=team, MoneyPercentage=m, BetPercentage=t)
            for team, m, t in (("Home", money, tickets),("Away",100-money,100-tickets))]


def market(rows):
    return dict(BettingBetType="Moneyline", BettingPeriodType="Full Game", BettingMarketID=1, BettingSplits=rows)


class HistoryTests(unittest.TestCase):
    def test_final_only(self):
        self.assertEqual(GAME[:8], ["401873108",2026,1796692500,"DAL","SEA",10,36,3.5])
        for change in [dict(game_type="PRE"),dict(result=""),dict(overtime=""),dict(home_score="")]:
            self.assertIsNone(history.normalize({**ROW, **change}, NOW))
        self.assertIsNone(history.normalize(ROW, dt.datetime.fromisoformat("2026-12-08T05:50:00+00:00")))
        for change in [dict(spread_line="nan"),dict(result="20"),dict(home_team="DAL"),dict(total="49")]:
            with self.assertRaises(ValueError):
                history.normalize({**ROW, **change}, NOW)
        self.assertIsNone(history.normalize({**ROW,"spread_line":""}, NOW)[7])

    def test_offline_refresh_keeps_history(self):
        with patch("urllib.request.urlopen", side_effect=OSError):
            self.assertEqual(history.refresh([GAME], NOW), ([GAME], True))
        self.assertFalse(history.due(NOW.isoformat(), NOW))
        self.assertTrue(history.due((NOW-dt.timedelta(days=1)).isoformat(), NOW))
        self.assertFalse(history.due(None,NOW.replace(month=6)))

    def test_verified_join(self):
        p = dict(id=GAME[0],start=GAME[2]*1000,away="DAL",home="SEA",awayScore=10,homeScore=36,pick=-1)
        self.assertEqual(history.verified_picks([GAME],[p]),{GAME[0]:-1})
        for change in [dict(away="SEA"),dict(start=0),dict(awayScore=11),dict(pick=0),dict(id="999")]:
            self.assertFalse(history.verified_picks([GAME],[{**p,**change}]))
        self.assertFalse(history.verified_picks([GAME],[p,p]))

    def test_paired_pregame_only(self):
        kickoff = GAME[2]
        self.assertIsNone(eastern("2026-11-01T01:30:00"))
        partial = snapshot()[:1]
        inconsistent = [snapshot()[0],snapshot(money=69)[1]]
        unpaired = [snapshot()[0],snapshot("2026-12-07T18:30:00")[1]]
        too_late = snapshot("2026-12-07T20:15:00")
        for rows in [partial,inconsistent,unpaired,too_late,snapshot()+snapshot(money=12),
                     snapshot(money=-1),snapshot(tickets=101)]:
            self.assertIsNone(summarize(market(rows),kickoff))
        observed = snapshot() + snapshot("2026-12-07T19:45:00",81,61) + too_late
        self.assertEqual(summarize(market(observed),kickoff),dict(first=[70,42],last=[81,61],observations=2))

    def test_feed_off_without_rights_and_exact_game(self):
        item=dict(ScoreId=123, Season=2026, SeasonType=1, Date="2026-12-07T20:15:00", AwayTeam="DAL",
                  HomeTeam="SEA", BettingMarketSplits=[market(snapshot())])
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)/"test.json"
            with self.assertRaises(PermissionError):
                approved_splits(dest,[GAME],NOW,{})
            def run(**changes):
                dest.write_text(json.dumps([{**item,**changes}]))
                return approved_splits(dest,[GAME],NOW,AUTH)
            self.assertEqual(run(),{GAME[0]:{"moneyline":{"first":[70,42],"last":[70,42],"observations":1}}})
            self.assertFalse(run(HomeTeam="PIT"))
            self.assertFalse(run(Date="2026-12-07T20:10:00"))
            self.assertFalse(run(BettingMarketSplits=[{**market(snapshot()),"BettingPeriodType":"1st Half"}]))
            with self.assertRaises(ValueError):
                run(BettingMarketSplits=[market(snapshot()),market(snapshot())])


if __name__ == "__main__":
    unittest.main()
