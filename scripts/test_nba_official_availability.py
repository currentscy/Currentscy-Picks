import unittest, importlib.util, datetime as dt
from pathlib import Path
spec=importlib.util.spec_from_file_location("availability",Path(__file__).with_name("nba-official-availability.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class TestOfficial(unittest.TestCase):
 def test_exact_fixture_and_not_submitted(self):
  widths=[15,15,12,26,28,20,35]
  line=lambda *cells:"".join(x.ljust(w) for x,w in zip(cells,widths))
  t=dt.datetime(2026,12,14,18,0,tzinfo=m.ET)
  text="\n".join(["Injury Report: 12/14/26 06:00 PM",line("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason"),line("12/14/2026","07:00 (ET)","BKN@DET","Brooklyn Nets","Player, A","Out","Injury"),line("","","","Detroit Pistons","","","NOT YET SUBMITTED")])
  rows=m.parse(text,t);self.assertEqual(len(rows),2);self.assertEqual(rows[1]["state"],"not_submitted")
  event={"sport":"nba","completed":False,"sourceEventId":"99","scheduledStart":"2026-12-15T00:00:00Z","teams":[{"name":"Brooklyn Nets","homeAway":"away","sourceTeamId":"17"},{"name":"Detroit Pistons","homeAway":"home","sourceTeamId":"8"}]}
  self.assertEqual(m.match_fixtures(rows,[event],t,t)["99"]["sides"]["away"]["teamId"],"17")
  self.assertEqual(m.match_fixtures(rows,[{**event,"scheduledStart":"2026-12-15T01:00:00Z"}],t,t),{})
  self.assertEqual(m.parse(text,t+dt.timedelta(minutes=15)),[])
