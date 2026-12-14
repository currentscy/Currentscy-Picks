"""Phase 10.4: season-long FBS offensive/defensive research profiles.
Only corroborated finals with exact calendar identities; no forecast weight changes.
Defensive measures are opponent offensive plays allowed, not inferred charting.
"""
import datetime as dt
import importlib.util
import json
import math
import pathlib
import sys
import unittest
from collections import defaultdict

ROOT=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa"
spec=importlib.util.spec_from_file_location("unified",pathlib.Path(__file__).with_name("ncaa-fbs-unified-season.py"))
U=importlib.util.module_from_spec(spec);spec.loader.exec_module(U)
UTC=dt.timezone.utc
VERSION="ncaa-fbs-team-intelligence-v1"

def finite(x):
    return type(x) in (int,float) and math.isfinite(x)

def rate(rows,num,den):
    total=0;sample=0;games=0
    for r in rows:
        x,y=r.get(num),r.get(den)
        if finite(x) and finite(y) and y>0:
            total+=x;sample+=y;games+=1
    return {"value":round(total/sample,5) if sample else None,"sample":sample,"games":games}

def context(rows,field,key):
    return [r[field][key] for r in rows if isinstance(r.get(field),dict) and isinstance(r[field].get(key),dict)]

def efficiency(rows):
    out={}
    for label,num,den in [
        ("epaPerPlay","epa","n"),("positiveEpaRate","success","n"),
        ("passEpaPerPlay","passEpa","passN"),("rushEpaPerPlay","rushEpa","rushN"),
        ("passPlayRate","passN","n"),("sackRate","sacks","passN"),
        ("thirdDownPositiveEpaRate","thirdSuccess","thirdN"),
        ("explosiveRushRate10Plus","explosiveRush","rushYardsN"),
        ("stuffedRushRate","stuffedRush","rushYardsN"),
        ("shortYardageRushConversionRate","shortRushSuccess","shortRushN")]:
        out[label]=rate(rows,num,den)
    out["explosivePassRate20Plus"]=rate(rows,"explosivePass","passYardsN")
    for key in ("passingDown","standardDown","redZone","openField"):
        r=context(rows,"passContexts",key)
        out[key]={"epaPerPlay":rate(r,"epa","n"),"passEpaPerPlay":rate(r,"passEpa","passN")}
    for key in ("earlyClose","earlyLead","earlyTrail","thirdClose","thirdLead","thirdTrail"):
        r=context(rows,"scoreStates",key)
        out[key]={"epaPerPlay":rate(r,"epa","n"),"passPlayRate":rate(r,"passN","n")}
    return out

def profile(games):
    n=len(games)
    qualified=[g for g in games if g["off"] is not None and g["def"] is not None]
    off=[g["off"] for g in qualified];defense=[g["def"] for g in qualified]
    def average(k):return round(sum(g[k] for g in games)/n,5) if n else None
    return {"games":n,"playEvidenceGames":len(qualified),"gameIds":[g["id"] for g in games],
            "wins":sum(g["pf"]>g["pa"] for g in games),"losses":sum(g["pf"]<g["pa"] for g in games),
            "pointsForPerGame":average("pf"),"pointsAgainstPerGame":average("pa"),
            "offense":efficiency(off),"defenseAllowed":efficiency(defense)}

def build(registry,calendar,ledger,season,now):
    members={t["teamId"]:t for t in registry.get("teams",[]) if isinstance(t,dict) and isinstance(t.get("teamId"),str)}
    membership_ok=registry.get("season")==season and registry.get("membershipCountVerified") is True and len(members)==registry.get("expectedCount")
    cal_ok=U.fresh(calendar,"ncaa-season-schedule-v1",season,now) and "schedules" not in calendar.get("errors",{})
    led_ok=U.fresh(ledger,"ncaa-fbs-unified-season-v1",season,now) and ledger.get("membershipVerified") is True
    histories=defaultdict(list);rejected=[];unavailable=[];accepted=0
    if cal_ok and led_ok:
        for gid,g in ledger.get("games",{}).items():
            if g.get("state")!="final":continue
            if g.get("verification") not in ("official_or_cfbd","espn_same_upstream"):
                rejected.append(gid);continue
            c=calendar.get("games",{}).get(gid)
            fp=U.identity(gid,g,season)
            if not c or not fp or U.identity(gid,c,season)!=fp or U.C.stamp(g["kickoff"])>=now:
                rejected.append(gid);continue
            a,h=g["awayId"],g["homeId"]
            stats=c.get("teams",{})
            evidence=c.get("playEvidence") is True and isinstance(stats,dict) and all(isinstance(stats.get(t),dict) and finite(stats[t].get("n")) and stats[t]["n"]>0 for t in (a,h))
            if not evidence:unavailable.append(gid)
            accepted+=1
            for t,o,i in ((a,h,0),(h,a,1)):
                if t not in members:continue
                histories[t].append({"id":gid,"kickoff":g["kickoff"],"opponentId":o,"fbsOpponent":o in members,
                                     "pf":g["scores"][i],"pa":g["scores"][1-i],
                                     "off":stats[t] if evidence else None,"def":stats[o] if evidence else None})
    teams={}
    for tid,t in members.items():
        rows=sorted(histories[tid],key=lambda g:(U.C.stamp(g["kickoff"]),g["id"]),reverse=True)
        teams[tid]={"school":t.get("school"),"conference":t.get("conference"),"latestGameAt":rows[0]["kickoff"] if rows else None,
                    "windows":{"season":profile(rows),"last5":profile(rows[:5]),"last3":profile(rows[:3]),
                               "fbsOpponents":profile([g for g in rows if g["fbsOpponent"]])}}
    fields=("epaPerPlay","passEpaPerPlay","rushEpaPerPlay","explosiveRushRate10Plus","explosivePassRate20Plus","stuffedRushRate","shortYardageRushConversionRate","thirdDownPositiveEpaRate")
    availability={key:sum(all(t["windows"]["season"][side][key]["value"] is not None for side in ("offense","defenseAllowed")) for t in teams.values()) for key in fields}
    availability["redZoneEpa"]=sum(all(t["windows"]["season"][side]["redZone"]["epaPerPlay"]["value"] is not None for side in ("offense","defenseAllowed")) for t in teams.values())
    return {"version":VERSION,"season":season,"generatedAt":now.isoformat(),"mode":"research_only",
            "membershipVerified":membership_ok,"sources":{"calendar":bool(cal_ok),"unified":bool(led_ok)},
            "coverage":{"registeredTeams":len(teams),"teamsWithFinals":sum(bool(t["windows"]["season"]["games"]) for t in teams.values()),
                        "teamsWithPlayEvidence":sum(bool(t["windows"]["season"]["playEvidenceGames"]) for t in teams.values()),
                        "acceptedFinals":accepted,"rejectedFinalIds":rejected,"missingPlayEvidenceIds":unavailable,"metricTeamCounts":availability},
            "definitions":{"success":"positive EPA, not conventional down-distance success",
                           "thirdDownPositiveEpaRate":"positive-EPA third-down plays, not actual conversion rate",
                           "redZone":"EPA on plays starting inside opponent 20; not touchdown or drive conversion rate",
                           "line":"sack, stuff and short-yardage proxies; no charted blocking attribution",
                           "defenseAllowed":"opposing offensive rates; lower EPA and positive EPA rate generally better",
                           "explosiveRushRate10Plus":"runs of at least 10 yards among runs with known yardage",
                           "explosivePassRate20Plus":"pass plays of at least 20 yards among plays with known yardage, unavailable without source field",
                           "windows":"last 3 and 5 completed games, not last 3 or 5 available evidence games; FCS games included and separate FBS-only comparison"},
            "teams":teams}

def main():
    now=dt.datetime.now(UTC);season=now.year-(now.month<7)
    v=build(U.read("fbs-registry.json"),U.read("season-schedule.json"),U.read("fbs-unified-season.json"),season,now)
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-team-intelligence.json").write_text(json.dumps(v,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({k:x for k,x in v.items() if k!="teams"}))

class Tests(unittest.TestCase):
    def test_profile(self):
        rows=[{"id":str(i),"pf":21,"pa":10,"off":{"n":20,"epa":10,"passN":10,"passEpa":2},"def":{"n":40,"epa":-4}} for i in range(6)]
        z=profile(rows)
        self.assertEqual(z["games"],6)
        self.assertEqual(z["offense"]["epaPerPlay"],{"value":.5,"sample":120,"games":6})
        self.assertEqual(z["defenseAllowed"]["epaPerPlay"]["value"],-.1)
        self.assertIsNone(z["offense"]["explosivePassRate20Plus"]["value"])
        self.assertEqual(profile(rows[:3])["games"],3)
        self.assertIsNone(profile([])["pointsForPerGame"])
    def test_identity_and_windows(self):
        now=dt.datetime(2026,12,14,tzinfo=UTC)
        def env(v,**kw):return {"version":v,"season":2026,"generatedAt":now.isoformat(),**kw}
        r=env("registry",membershipCountVerified=True,expectedCount=2,teams=[{"teamId":"1","school":"A"},{"teamId":"2","school":"B"}])
        games={}
        for i in range(6):
            games[str(i+10)]={"awayId":"1","homeId":"3","kickoff":(now-dt.timedelta(days=i+1)).isoformat(),"state":"final","scores":[21,10],"playEvidence":True,"teams":{"1":{"n":20,"epa":10},"3":{"n":40,"epa":-4}},"verification":"official_or_cfbd"}
        c=env("ncaa-season-schedule-v1",games=games)
        l=env("ncaa-fbs-unified-season-v1",membershipVerified=True,games=games)
        v=build(r,c,l,2026,now)
        self.assertEqual(v["teams"]["1"]["windows"]["last5"]["games"],5)
        self.assertEqual(v["teams"]["1"]["windows"]["last3"]["gameIds"],["10","11","12"])
        self.assertEqual(v["teams"]["1"]["windows"]["fbsOpponents"]["games"],0)
        self.assertEqual(v["teams"]["2"]["windows"]["season"]["games"],0)
        self.assertEqual(v["coverage"]["teamsWithPlayEvidence"],1)
        self.assertEqual(build(r,c,{**l,"season":2025},2026,now)["coverage"]["acceptedFinals"],0)

if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
