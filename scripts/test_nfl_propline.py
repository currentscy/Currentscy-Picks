import datetime as dt
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import nfl_propline as p

GAME = ["401873108",2026,1796692500,"DAL","SEA",10,36,3.5,0,0,0,0,7,7]
KO = GAME[2]
NOW = KO+16*3600
def iso(t):
    return dt.datetime.fromtimestamp(t,dt.timezone.utc).isoformat()
def observations(when, money=79, bets=45, line=3.5, kind="spread"):
    return [dict(side=name,team_id="espn.nfl:"+str(id),handle_pct=m,bets_pct=t,point=point,
                 changed_at=iso(when),source_updated_at=iso(when),market=kind,
                 event_id=45,dk_event_id="123",last_change_at=iso(when))
            for name,id,m,t,point in (("home",26,money,bets,-line),("away",6,100-money,100-bets,line))]
def data(rows, field="changes", **values):
    return dict(sport=p.LEAGUE,source="draftkings",truncated=False,count=len(rows),**{field:rows},**values)
def fixture():
    return dict(id="45",sport_key=p.LEAGUE,home_team_id="espn.nfl:26",away_team_id="espn.nfl:6",
        commence_time=iso(KO),status="final",home_score=36,away_score=10)
def result(rows):
    return p.classify(p.changes(data(rows),GAME,"45",NOW),GAME)


class SplitFeedTests(unittest.TestCase):
    def test_pair_movement_thresholds_and_spread(self):
        a=observations(KO-900,50,50,5)
        b=observations(KO-60,79,45,3.5)
        self.assertEqual(result(b+a+b+observations(KO,96)),{"spread":[3,-1,1,1,-1,1]})
        self.assertEqual(result(observations(KO-60,10,49,1,"moneyline"))["moneyline"],[-5,-1,-1,None,None,1])
        self.assertEqual(result(observations(KO-1,line=26))["spread"][-1],0)
        self.assertFalse(result(observations(KO-1,line=-6)))
        self.assertFalse(result(observations(KO-1,line=0)))
        self.assertEqual([p.band(v) for v in [9,20,30,40,49,50,51,60,70,80,90]],[ -5,-4,-3,-2,-1,0,1,2,3,4,5])

    def test_no_cross_side_or_late_joins(self):
        a,b=observations(KO-10)
        for changes in ([a],[b],[a,{**b,"changed_at":iso(KO-11)}],[a,b,{**a,"point":9}],
                [a,{**b,"team_id":"espn.nfl:7"}], [a,{**b,"source_updated_at":iso(KO)}],
                [a,{**b,"handle_pct":False}], [a,{**b,"bets_pct":3}], [a,{**b,"point":9}],
                observations(KO+1),observations(KO-10,-5),observations(KO-10,61.5)):
            self.assertFalse(result(changes))
        for bad in ({"source":"other"},{"sport":"nba"},{"truncated":True},{"count":0}):
            with self.assertRaises(p.Invalid):
                p.changes({**data([a,b]),**bad},GAME,"45",NOW)
        with self.assertRaises(p.Invalid):
            p.changes(data([a,b]),GAME,"46",NOW)

    def test_day_gate_matching_and_reuse(self):
        calls=[]
        def feed(action,**params):
            calls.append((action,params))
            if action=="scores":
                return [fixture()]
            return data(observations(KO-1)+observations(KO-60,kind="moneyline"))
        old={"version":1,"results":{}}
        out=p.historical(feed,[GAME],old,NOW)
        self.assertEqual(len(calls),2)
        self.assertEqual(calls[-1][1],dict(event_id="45"))
        self.assertEqual(out["results"][GAME[0]]["spread"],[3,-1,1,None,None,1])
        self.assertEqual(len(out["results"]),1)
        self.assertEqual(out["coverage"],dict(eligible=1,attempted=1,matchedFinals=1,gamesWithNewObservations=1))
        self.assertEqual(p.historical(feed,[GAME],out,NOW+1),out)
        self.assertEqual(p.historical(feed,[GAME],out,NOW+86400),out)
        self.assertEqual(len(calls),2)
        for k in ("event_id","handle_pct","bets_pct","changed_at","point","123"):
            self.assertNotIn(k,json.dumps(out))
        for change in ({"home_score":99},{"away_team_id":"espn.nfl:7"},{"commence_time":iso(KO+1)},{"status":"upcoming"}):
            self.assertFalse(p.historical(lambda *a,**kw:[{**fixture(),**change}],[GAME],old,NOW)["results"])
        with self.assertRaises(p.Invalid):
            p.scores(lambda *a,**kw:[fixture(),fixture()],[GAME])

    def test_current_not_historical(self):
        now=KO-300
        row={**fixture(),"markets":{"spread":observations(now-50)}}
        def feed(*args,**kwargs):
            return data([row],"games",source_updated_at=iso(now-2))
        ids={p.key_for(row):GAME[:5]}
        live=p.current(feed,ids,now)
        self.assertEqual(live["games"][GAME[0]]["spread"],[79,45,1])
        for key in ("dk_event_id","price","point","changed_at","team_id","handle_pct"):
            self.assertNotIn(key,json.dumps(live))
        self.assertEqual(p.current(None,{},now)["status"],"idle")
        self.assertFalse(p.current(feed,ids,KO)["games"])
        with self.assertRaises(p.Invalid):
            p.current(feed,ids,now+7500)
        row["markets"]["spread"][0]["last_change_at"]=iso(KO)
        self.assertFalse(p.current(feed,ids,now)["games"])

    def test_schedule_and_pre_kickoff(self):
        row=dict(statusState="pre",id=GAME[0],date=iso(KO),completed=False,
                 competitors=[dict(homeAway="away",team=dict(id="6",abbreviation="DAL")),
                              dict(homeAway="home",team=dict(id="26",abbreviation="SEA"))])
        self.assertEqual(len(p.upcoming(dict(games=[row]),KO-50)),1)
        self.assertEqual(len(p.upcoming(dict(games=[row]),KO-2*86400)),1)
        for t in (KO,KO+100,KO-p.PREGAME_WINDOW-1):
            self.assertFalse(p.upcoming(dict(games=[row]),t))
        row["statusState"]="in"
        self.assertFalse(p.upcoming(dict(games=[row]),KO-1))

    def test_no_secret_no_network_or_export(self):
        with patch.dict(p.os.environ,{},clear=True),patch("sys.argv",["test"]),patch.object(p,"Feed") as network,patch.object(p,"write") as save,redirect_stdout(io.StringIO()):
            p.main()
            network.assert_not_called()
            save.assert_not_called()
        with self.assertRaises(p.Invalid):
            p.Feed("dummy",1)("https://example.com")
        self.assertIsNone(p.NoRedirect().redirect_request(None))

    def test_no_provider_errors_in_logs(self):
        stream=io.StringIO()
        with patch.dict(p.os.environ,{"PROPLINE_API_KEY":"fake-private"}),patch("sys.argv",["test"]),patch.object(p,"historical",side_effect=RuntimeError("fake-private")),patch.object(p,"write") as save,redirect_stdout(stream):
            with self.assertRaises(SystemExit):
                p.main()
            save.assert_not_called()
        self.assertNotIn("fake-private",stream.getvalue())
