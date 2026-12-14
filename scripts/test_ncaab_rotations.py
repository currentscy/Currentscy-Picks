import importlib.util,pathlib,unittest
p=pathlib.Path(__file__).with_name("ncaab-rotations.py")
s=importlib.util.spec_from_file_location("rotations",p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class Tests(unittest.TestCase):
 def setUp(self):
  self.g={"sourceId":"123","id":77,"status":"final","startTimeTbd":False,"startDate":"2026-12-01T20:00:00Z","awayTeamId":11,"homeTeamId":22,"awayTeam":"A","homeTeam":"B","awayPoints":70,"homePoints":80}
  self.r={"id":"ncaab:123","sport":"ncaab","source":"https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard","start":round(m.stamp(self.g["startDate"])*1000),"ids":["1","2"],"outcome":"1","observedAt":"2026-12-02T00:00:00Z"}
  self.teams={"1":{"aliases":["A"]},"2":{"aliases":["B"]}};self.now=m.stamp("2026-12-03T00:00:00Z")
 def test_identity(self):
  self.assertIsNotNone(m.match(self.g,self.r,self.teams,self.now))
  for bad in ({"sourceId":"124"},{"awayTeam":"C"},{"status":"scheduled"},{"awayPoints":90},{"startTimeTbd":True}):
   self.assertIsNone(m.match({**self.g,**bad},self.r,self.teams,self.now))
 def test_clock(self):
  self.assertEqual(m.clock({"period":2,"secondsRemaining":1200}),1200)
  self.assertEqual(m.clock({"period":3,"secondsRemaining":300}),2400)
  self.assertIsNone(m.clock({"period":3,"secondsRemaining":301}))
 def test_lineup_and_stint(self):
  f=m.match(self.g,self.r,self.teams,self.now)
  row={"teamId":11,"athletes":[{"id":i,"name":str(i)} for i in range(1,6)],"totalSeconds":600,"teamStats":{"possessions":20,"points":22},"opponentStats":{"possessions":20,"points":19}}
  sub={"gameId":77,"startDate":self.g["startDate"],"teamId":11,"opponentId":22,"athleteId":1,"athlete":"A","subIn":{"period":1,"secondsRemaining":1200},"subOut":{"period":1,"secondsRemaining":600}}
  x=m.summarize(f,[row],[sub,sub])["away"]
  self.assertEqual(x["lineupSeconds"],600);self.assertEqual(x["players"][0]["seconds"],600)
  self.assertEqual(m.summarize(f,[row,row],[sub])["away"]["lineups"],[])
  self.assertEqual(m.summarize(f,[row],[{**sub,"gameId":78}])["away"]["players"],[])
