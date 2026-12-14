import unittest,datetime as dt,importlib.util,pathlib
spec=importlib.util.spec_from_file_location("cfbd",pathlib.Path(__file__).with_name("ncaa-cfbd.py"));M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
class TestCFBD(unittest.TestCase):
 def test_derived_only_and_identity(self):
  now=dt.datetime(2026,12,10,tzinfo=M.UTC);games=[];adv=[];sdv={"version":"ncaa-sdv-v1","season":2026,"generatedAt":now.isoformat(),"games":{}}
  for team in [1,2]:
   for i in range(4):
    gid=team*100+i;other=team*1000+i;k=(now-dt.timedelta(days=2+i)).isoformat()
    games.append(dict(id=gid,season=2026,seasonType="regular",week=i+1,awayId=team,homeId=other,awayTeam=str(team),homeTeam=str(other),startDate=k,completed=True,awayPoints=20,homePoints=10))
    sdv["games"][str(gid)]=dict(kickoff=k,awayId=str(team),homeId=str(other),scores=[20,10])
    o=dict(plays=50,ppa=.3 if team==1 else -.2,successRate=.5 if team==1 else .4,lineYards=4 if team==1 else 2,stuffRate=.1 if team==1 else .3);d=dict(plays=50,ppa=0,successRate=.45,lineYards=3,stuffRate=.2)
    for a,b,x,y in [(team,other,o,d),(other,team,d,o)]:adv.append(dict(gameId=gid,season=2026,seasonType="regular",week=i+1,team=str(a),opponent=str(b),offense=x,defense=y))
  games.append(dict(id=999,season=2026,awayId=1,homeId=2,startDate=(now+dt.timedelta(days=2)).isoformat(),completed=False))
  f,c=M.derive(games,adv,sdv,2026,now);self.assertEqual(c["matchedFinals"],8);self.assertGreater(f["999"]["edge"],0);self.assertNotIn("ppa",f["999"]);self.assertGreater(f["999"]["lineEdge"],0);self.assertEqual(M.derive(games,adv,{**sdv,"games":{}},2026,now)[0],{})
  old=games[0].copy();old["startDate"]="2026-09-01T18:00:00Z"
  c={"version":"ncaa-season-schedule-v1","season":2026,"games":{str(old["id"]):{"awayId":str(old["awayId"]),"homeId":str(old["homeId"]),"kickoff":old["startDate"],"state":"final","scores":[20,10]}}}
  z=M.season_reconciliation([old],c,2026,now)
  self.assertEqual(z["teams"]["1"]["matchedFinals"],1)
  self.assertEqual(M.season_reconciliation([old],{},2026,now)["teams"]["1"]["missingFinal"],1)
if __name__=="__main__":unittest.main()
