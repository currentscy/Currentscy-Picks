"""Phase 10.10: generate prospective candidate forecasts using the replay feature path."""
import datetime as dt
import importlib.util
import json
import pathlib
import sys
import unittest
from collections import defaultdict
spec=importlib.util.spec_from_file_location("backtest",pathlib.Path(__file__).with_name("ncaa-fbs-comprehensive-backtest.py"))
B=importlib.util.module_from_spec(spec);spec.loader.exec_module(B)
A=B.A;W=B.W;U=A.U;UTC=dt.timezone.utc
ROOT=B.ROOT
VERSION="ncaa-fbs-prospective-v1"
# Defense context is independent of the challenger gate: exact pregame fixture,
# corroborated season profiles, bounded sample requirements, no score adjustment.
def defense_context(registry,calendar,ledger,team_report,adjusted,year,now):
    ids,ok,_,_,_,_=A.collect(registry,calendar,ledger,year,now)
    valid=ok and U.fresh(team_report,"ncaa-fbs-team-intelligence-v1",year,now) and team_report.get("membershipVerified") is True and all(team_report.get("sources",{}).get(x) is True for x in ("calendar","unified")) and U.fresh(adjusted,A.VERSION,year,now) and adjusted.get("sourcesVerified") is True
    if not valid:return {}
    observed=[U.C.stamp(x["generatedAt"]) for x in (team_report,adjusted)]
    if any(x is None or x>now or now-x>dt.timedelta(hours=48) for x in observed):return {}
    out={}
    def stat(v,min_sample,rate=False):
        if not isinstance(v,dict):return None
        x,n,g=v.get("value"),v.get("sample"),v.get("games")
        if not A.finite(x) or (rate and not 0<=x<=1) or (not rate and abs(x)>15) or type(n) is not int or n<min_sample or type(g) is not int or g<3:return None
        return {"value":x,"sample":n,"games":g}
    def side(t):
        p=team_report.get("teams",{}).get(t,{});a=adjusted.get("teams",{}).get(t,{})
        last=U.C.stamp(p.get("latestGameAt"));w=p.get("windows",{}).get("season",{})
        if not last or last>=min(observed) or w.get("playEvidenceGames",0)<3 or a.get("fbsGames",0)<3:return None
        raw=w.get("defenseAllowed",{});m={}
        for key,minimum,rate in (("epaPerPlay",100,False),("passEpaPerPlay",50,False),("rushEpaPerPlay",50,False),("sackRate",50,True),("explosivePassRate20Plus",40,True),("explosiveRushRate10Plus",40,True),("stuffedRushRate",40,True),("shortYardageRushConversionRate",8,True),("thirdDownPositiveEpaRate",25,True)):
            v=stat(raw.get(key),minimum,rate)
            if v:m[key]=v
        for key in ("redZone","passingDown"):
            v=stat(raw.get(key,{}).get("epaPerPlay"),25)
            if v:m[key+"Epa"]=v
        ratings={}
        for key,minimum in (("overall",100),("passing",50),("rushing",50)):
            v=a.get("metrics",{}).get(key) or {};n=v.get("sample",{}).get("defense");x=v.get("defenseAboveMean")
            if A.finite(x) and abs(x)<=15 and type(n) is int and n>=minimum:ratings[key]={"epaPreventedAboveMean":x,"sample":n}
        sos=a.get("scheduleStrength");sn=a.get("scheduleStrengthSample")
        if "overall" not in ratings or "epaPerPlay" not in m:return None
        return {"teamId":t,"games":w["playEvidenceGames"],"fbsGames":a["fbsGames"],"latestGameAt":last.isoformat(),"allowed":m,"adjusted":ratings,"scheduleStrength":sos if A.finite(sos) and abs(sos)<=30 and type(sn) is int and sn>=3 else None,"scheduleStrengthSample":sn if type(sn) is int and sn>=3 else 0}
    for gid,g in ledger.get("games",{}).items():
        k=U.C.stamp(g.get("kickoff"));a,h=g.get("awayId"),g.get("homeId")
        if g.get("state")!="scheduled" or not k or not now<k<=now+dt.timedelta(days=8) or a not in ids or h not in ids or a==h:continue
        c=calendar.get("games",{}).get(gid)
        # The unified final fingerprint deliberately rejects scheduled games.
        # Use exact scheduled identity, not a final-score fingerprint.
        if not c or not gid.isdigit() or c.get("state")!="scheduled" or c.get("awayId")!=a or c.get("homeId")!=h or U.C.stamp(c.get("kickoff"))!=k or not dt.datetime(year,7,1,tzinfo=UTC)<=k<dt.datetime(year+1,7,1,tzinfo=UTC):continue
        av,hv=side(a),side(h)
        if av and hv:out[gid]={"policy":"ncaa-fbs-defensive-context-v1","gameId":gid,"kickoff":k.isoformat(),"awayId":a,"homeId":h,"observedAt":now.isoformat(),"teamProfileAt":team_report["generatedAt"],"adjustedProfileAt":adjusted["generatedAt"],"away":av,"home":hv,"scoringEffect":False}
    return out
def build(registry,calendar,ledger,report,year,now,team_report=None,adjusted=None):
    ids,ok,games,excluded,_,_=A.collect(registry,calendar,ledger,year,now)
    valid=ok and U.fresh(report,B.VERSION,year,now) and report.get("sourcesVerified") is True
    v=report.get("validation",{}) if valid else {}
    name=v.get("selectedCandidate")
    # If baseline wins selection, do not manufacture a challenger.
    cal=v.get("calibrators",{}).get(name) if name in W.CANDIDATES else None
    fixtures={};skipped={}
    if valid:
        for gid,g in ledger.get("games",{}).items():
            k=U.C.stamp(g.get("kickoff"));a,h=g.get("awayId"),g.get("homeId")
            if g.get("state")!="scheduled" or not k or not now<k<=now+dt.timedelta(days=8) or a not in ids or h not in ids:continue
            c=calendar.get("games",{}).get(gid,{})
            if c.get("awayId")!=a or c.get("homeId")!=h or U.C.stamp(c.get("kickoff"))!=k:
                skipped[gid]="calendar_identity";continue
            if not cal or cal.get("trainingGames",0)<100:
                skipped[gid]="no_selected_challenger";continue
            week=k.date()-dt.timedelta(days=k.weekday())
            cutoff=dt.datetime.combine(week,dt.time.min,tzinfo=UTC)-dt.timedelta(days=1)
            # Never train from a future weekly cutoff or from the target itself.
            cutoff=min(cutoff,now-dt.timedelta(days=1))
            train=[x for x in games if x["k"]<cutoff]
            model=A.fit(train,ids,"overall");hist=defaultdict(list)
            for x in reversed(train):
                t,o=x["a"],x["h"]
                hist[t].append((x["stats"][t],x["stats"][o]));hist[o].append((x["stats"][o],x["stats"][t]))
            f=W.features({"a":a,"h":h,"neutral":c.get("neutralSite")},hist,model)
            if f is None:skipped[gid]="insufficient_history";continue
            pred=W.mix(f,W.CANDIDATES[name]);p=B.predict(cal,pred[1]-pred[0])
            fixtures[gid]={"gameId":gid,"awayId":a,"homeId":h,"kickoff":k.isoformat(),"generatedAt":now.isoformat(),
                "trainingCutoff":cutoff.isoformat(),"candidate":name,"researchQualified":v.get("researchQualified") is True,
                "homeProbability":p["homeProbability"],"margin":p["margin"],"trainingGames":len(train),
                "calibrator":cal,"weights":dict(zip(W.FEATURES,W.CANDIDATES[name]))}
    return {"version":VERSION,"season":year,"generatedAt":now.isoformat(),"sourceReady":bool(valid),"researchQualified":v.get("researchQualified") is True,
            "selectedCandidate":name,"fixtures":fixtures,"skipped":skipped,"mode":"shadow_only","defenseFixtures":defense_context(registry,calendar,ledger,team_report or {},adjusted or {},year,now)}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    out=build(U.read("fbs-registry.json"),U.read("season-schedule.json"),U.read("fbs-unified-season.json"),U.read("fbs-comprehensive-backtest.json"),year,now,U.read("fbs-team-intelligence.json"),U.read("fbs-opponent-adjusted.json"))
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-prospective-fixtures.json").write_text(json.dumps(out,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({"fixtures":len(out["fixtures"]),"selected":out["selectedCandidate"],"skipped":out["skipped"],"defenseFixtures":len(out["defenseFixtures"])}))
class Tests(unittest.TestCase):
    def test_defensive_context_for_exact_scheduled_fixture(self):
        now=dt.datetime(2026,12,14,tzinfo=UTC)
        at=(now-dt.timedelta(hours=1)).isoformat()
        k=(now+dt.timedelta(days=2)).isoformat()
        g={"state":"scheduled","awayId":"1","homeId":"2","kickoff":k}
        registry={"season":2026,"membershipCountVerified":True,"expectedCount":2,"teams":[{"teamId":"1"},{"teamId":"2"}]}
        calendar={"version":"ncaa-season-schedule-v1","season":2026,"generatedAt":at,"games":{"10":g}}
        ledger={"version":"ncaa-fbs-unified-season-v1","season":2026,"generatedAt":at,"membershipVerified":True,"games":{"10":g}}
        side={"latestGameAt":"2026-12-05T00:00:00+00:00","windows":{"season":{"playEvidenceGames":5,"defenseAllowed":{"epaPerPlay":{"value":0.12,"sample":300,"games":5},"sackRate":{"value":0.08,"sample":150,"games":5}}}}}
        team={"version":"ncaa-fbs-team-intelligence-v1","season":2026,"generatedAt":at,"membershipVerified":True,"sources":{"calendar":True,"unified":True},"teams":{"1":side,"2":side}}
        adj_side={"fbsGames":5,"metrics":{"overall":{"defenseAboveMean":0.12,"sample":{"defense":300}}},"scheduleStrength":0.07,"scheduleStrengthSample":5}
        adj={"version":A.VERSION,"season":2026,"generatedAt":at,"sourcesVerified":True,"teams":{"1":adj_side,"2":adj_side}}
        result=defense_context(registry,calendar,ledger,team,adj,2026,now)
        self.assertEqual(result["10"]["away"]["adjusted"]["overall"]["epaPreventedAboveMean"],0.12)
        self.assertFalse(result["10"]["scoringEffect"])
        self.assertEqual(defense_context(registry,{**calendar,"games":{"10":{**g,"awayId":"2","homeId":"1"}}},ledger,team,adj,2026,now),{})
        self.assertEqual(defense_context(registry,calendar,ledger,{**team,"generatedAt":(now-dt.timedelta(days=3)).isoformat()},adj,2026,now),{})
    def test_missing(self):
        v=build({}, {}, {}, {},2026,dt.datetime(2026,12,14,tzinfo=UTC))
        self.assertFalse(v["sourceReady"]);self.assertEqual(v["fixtures"],{});self.assertEqual(v["mode"],"shadow_only")
if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
