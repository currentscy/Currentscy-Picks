import importlib.util, pathlib, unittest
p=pathlib.Path(__file__).with_name("ncaab-keyless.py")
spec=importlib.util.spec_from_file_location("keyless",p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Tests(unittest.TestCase):
 def test_no_future_or_duplicate(self):
  r={"game_id":"1","team_id":"2","game_date":"2026-12-10","team_score":"80","opponent_team_score":"70"}
  x=m.team_summary([r,r,{**r,"game_id":"2","game_date":"2026-12-12"}],"2026-12-12")
  self.assertEqual(x["2"]["games"],1)
  self.assertIsNone(x["2"]["poss"])
 def test_bad_payload(self):
  for fn,arg in [(m.rows,"<html>"),(m.torvik,"not ratings"),(m.ncaa,'{}')]:
   with self.assertRaises(ValueError):fn(arg)
 def test_ncaa_native_id(self):
  x=m.ncaa('{"games":[{"game":{"gameID":"123","away":{"names":{"short":"A"},"score":"70"},"home":{"names":{"short":"B"},"score":"80"},"gameState":"final"}}]}')
  self.assertEqual(x[0]["scores"],[70,80])
 def test_player(self):
  r={"team_id":"2","athlete_id":"3","game_id":"1","game_date":"2026-12-10","minutes":"25","points":"12","starter":"true"}
  self.assertEqual(m.player_summary([r,r],"2026-12-12")["2"]["3"]["historicalStarts"],1)

 def test_player_display_name_source(self):
  r={"team_id":"2","athlete_id":"3","game_id":"1","game_date":"2026-12-10","minutes":"25","athlete_display_name":"Player A"}
  self.assertEqual(m.player_summary([r],"2026-12-12")["2"]["3"]["name"],"Player A")
  self.assertIsNone(m.player_summary([{**r,"athlete_display_name":""}],"2026-12-12")["2"]["3"]["name"])
