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

 def test_workload_history_requires_exact_observed_final_and_rejects_conflicts(self):
  now="2026-12-14T18:00:00Z"
  final={"id":"ncaab:100","sport":"ncaab","start":int(m.timestamp("2026-12-10T20:00:00Z")*1000),"observedAt":"2026-12-11T02:00:00Z","ids":["1","2"],"outcome":"0","source":"https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261210"}
  events=[{"sport":"ncaa-basketball","completed":False,"scheduledStart":"2026-12-15T20:00:00Z","teams":[{"sourceTeamId":"1"}]}]
  rows=[{"game_id":"100","team_id":"1","athlete_id":str(i),"game_date":"2026-12-10","minutes":"25","field_goals_attempted":"8"} for i in range(10,16)]
  result=m.workload_history(rows,[final],events,now)
  self.assertEqual(len(result["1"][0]["players"]),6)
  self.assertEqual(result["1"][0]["players"][0]["metrics"],{"minutes":25,"fga":8})
  self.assertIsNone(result["1"][0]["players"][0]["starter"])
  self.assertEqual(m.workload_history(rows,[{**final,"observedAt":"2026-12-15T00:00:00Z"}],events,now),{})
  self.assertEqual(m.workload_history(rows,[final,{**final,"outcome":"1"}],events,now),{})
  self.assertEqual(m.workload_history([{**r,"team_id":"3"} for r in rows],[final],events,now),{})
  result=m.workload_history(rows+[{**rows[0],"minutes":"30"}],[final],events,now)
  self.assertEqual(len(result["1"][0]["players"]),5)
