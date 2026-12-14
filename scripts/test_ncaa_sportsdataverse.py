import unittest, datetime as dt, importlib.util, pathlib
spec=importlib.util.spec_from_file_location("sdv",pathlib.Path(__file__).with_name("ncaa-sportsdataverse.py")); M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
class TestSDV(unittest.TestCase):
 def test_aggregate_and_identity(self):
  now=dt.datetime(2026,12,10,tzinfo=M.UTC)
  s=[dict(game_id=1,season=2026,game_date="2026-12-01T18:00:00Z",away_id=2,home_id=3,away_score=20,home_score=10,status_type_completed=True,status_type_name="STATUS_FINAL")]
  p=[{"game_id":1,"season":2026,"game_play_number":i+1,"id":100+i,"start.pos_team.id":2 if i<25 else 3,"start.def_pos_team.id":3 if i<25 else 2,"scrimmage_play":True,"penalty_no_play":False,"isPenalty":False,"EPA":.2 if i<25 else -.2,"pass":True,"rush":False,"sack":False,"target":True,"start.down":3} for i in range(50)]
  pp=[dict(game_id=1,play_id=100,passer_player_id="99",receiver_player_id="88")]
  g,a=M.compile_games(s,p+p,2026,now,pp)
  self.assertEqual(g["1"]["teams"]["2"]["n"],25)
  self.assertEqual(g["1"]["teams"]["2"]["players"]["99"]["passN"],1)
  self.assertEqual(a["qualifiedGames"],1)
  passing=[{**x,"statYardage":25 if i%2==0 else 5} for i,x in enumerate(p)]
  z,_=M.compile_games(s,passing,2026,now)
  self.assertEqual(z["1"]["teams"]["2"]["passYardsN"],25)
  self.assertEqual(z["1"]["teams"]["2"]["explosivePass"],13)
  self.assertEqual(g["1"]["teams"]["2"]["passYardsN"],0)
  z,_=M.compile_games(s,passing+[dict(passing[0],statYardage=5)],2026,now)
  self.assertEqual(z["1"]["teams"]["2"]["passYardsN"],24)
  self.assertEqual(z["1"]["teams"]["2"]["n"],25)

  runs=[{**x,"pass":False,"rush":True,"yds_rushed":0 if i%2==0 else 3,"start.distance":2} for i,x in enumerate(p)]
  z,_=M.compile_games(s,runs,2026,now)
  v=z["1"]["teams"]["2"]
  self.assertEqual(v["stuffedRush"],13)
  self.assertEqual(v["shortRushN"],25)
  self.assertEqual(v["shortRushSuccess"],12)
  missing=[{k:v for k,v in x.items() if k!="start.distance"} for x in runs]
  z,_=M.compile_games(s,missing,2026,now)
  self.assertEqual(z["1"]["teams"]["2"]["shortRushN"],0)
  contextual=[{**x,"start.distance":8 if i%2==0 else 2,"start.yardsToEndzone":15 if i%2==0 else 50} for i,x in enumerate(p)]
  z,_=M.compile_games(s,contextual,2026,now)
  contexts=z["1"]["teams"]["2"]["passContexts"]
  self.assertEqual(contexts["passingDown"]["passN"],13)
  self.assertEqual(contexts["standardDown"]["passN"],12)
  self.assertEqual(contexts["redZone"]["passN"],13)
  self.assertEqual(contexts["openField"]["passN"],12)
  self.assertAlmostEqual(contexts["passingDown"]["passEpa"],2.6)
  z,_=M.compile_games(s,p,2026,now)
  self.assertEqual(z["1"]["teams"]["2"]["passContexts"],{})
  situational=[{**x,"period.number":1 if i%3 else 3,"start.pos_score_diff":8 if i%3==1 else 0,"start.pos_team_score":8 if i%3==1 else 0,"start.def_pos_team_score":0} for i,x in enumerate(p)]
  z,_=M.compile_games(s,situational,2026,now)
  states=z["1"]["teams"]["2"]["scoreStates"]
  self.assertEqual(states["earlyLead"]["n"],8)
  self.assertEqual(states["earlyClose"]["n"],8)
  self.assertEqual(states["thirdClose"]["n"],9)
  z,_=M.compile_games(s,[{**x,"start.pos_score_diff":99} for x in situational],2026,now)
  self.assertEqual(z["1"]["teams"]["2"]["scoreStates"],{})
  z,_=M.compile_games(s,p,2026,now)
  self.assertEqual(z["1"]["teams"]["2"]["scoreStates"],{})
  self.assertFalse(M.compile_games([{**s[0],"status_type_completed":False}],p,2026,now)[0])
  self.assertFalse(M.compile_games(s,[{**x,"penalty_no_play":True} for x in p],2026,now)[0])
  old=[{**s[0],"game_date":"2026-09-01T18:00:00Z"}]
  full,_=M.compile_games(old,p,2026,now)
  self.assertIn("1",full)
  cal,stats=M.season_schedule(old+[dict(old[0],game_id=2,game_date="2026-12-20T18:00:00Z",status_type_completed=False,status_type_name="STATUS_SCHEDULED",away_score=None,home_score=None)],2026,now,full)
  self.assertEqual(cal["1"]["state"],"final")
  self.assertTrue(cal["1"]["playEvidence"])
  self.assertEqual(cal["2"]["state"],"scheduled")
  self.assertEqual(M.season_schedule(old+[dict(old[0],away_score=21)],2026,now,full)[1]["conflictingGameIds"],["1"])
if __name__=="__main__":unittest.main()
