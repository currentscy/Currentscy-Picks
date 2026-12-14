"""Phase 10.6: opponent-adjusted FBS efficiency, research only.
Ridge-shrunk offense/defense ratings on FBS-v-FBS plays; FCS separately audited.
Chronological holdout uses only games at least 24h before the target kickoff.
"""
import datetime as dt
import importlib.util
import json
import math
import pathlib
import sys
import unittest
from collections import defaultdict, Counter
ROOT=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa"
spec=importlib.util.spec_from_file_location("unified",pathlib.Path(__file__).with_name("ncaa-fbs-unified-season.py"))
U=importlib.util.module_from_spec(spec);spec.loader.exec_module(U)
UTC=dt.timezone.utc
VERSION="ncaa-fbs-opponent-adjusted-v1"
METRICS={"overall":("epa","n"),"passing":("passEpa","passN"),"rushing":("rushEpa","rushN")}
RIDGE=200.0
def finite(x):return type(x) in (float,int) and math.isfinite(x)
def mean(xs):return sum(xs)/len(xs) if xs else None
def rnd(x):return round(x,6) if x is not None else None
def rows(games,metric):
    num,den=METRICS[metric];out=[]
    for g in games:
        for t,o,sign in ((g["a"],g["h"],-1),(g["h"],g["a"],1)):
            s=g["stats"].get(t,{})
            n,y=s.get(den),s.get(num)
            if finite(n) and n>0 and finite(y):
                # Home designation alone is not venue evidence.
                v=sign if g["neutral"] is False else 0
                out.append((t,o,n,y/n,v,g["neutral"] is not None))
    return out
def fit(games,ids,metric):
    data=rows(games,metric)
    if not data:return None
    total=sum(x[2] for x in data);base=sum(x[2]*x[3] for x in data)/total
    off=dict.fromkeys(ids,0.0);defense=dict.fromkeys(ids,0.0)
    byoff=defaultdict(list);bydef=defaultdict(list)
    for t,o,n,y,v,known in data:
        byoff[t].append((o,n,y,v));bydef[o].append((t,n,y,v))
    known_rows=[x for x in data if x[5] and x[4]]
    venue=sum(x[2] for x in known_rows);home=0.0
    # Fixed ridge and convergence budget; not tuned on this season.
    for _ in range(50):
        for t,xs in byoff.items():
            off[t]=sum(n*(y-base+defense[o]-home*v) for o,n,y,v in xs)/(RIDGE+sum(n for _,n,_,_ in xs))
        for t,xs in bydef.items():
            defense[t]=sum(n*(base+off[o]+home*v-y) for o,n,y,v in xs)/(RIDGE+sum(n for _,n,_,_ in xs))
        if venue>=1000:
            home=sum(n*v*(y-base-off[t]+defense[o]) for t,o,n,y,v,_ in known_rows)/(venue+RIDGE)
        base=sum(n*(y-off[t]+defense[o]-home*v) for t,o,n,y,v,_ in data)/total
    samples={t:{"offense":sum(x[1] for x in byoff[t]),"defense":sum(x[1] for x in bydef[t])} for t in ids}
    return {"baseline":base,"off":off,"def":defense,"samples":samples,"home":home if venue>=1000 else None,"venuePlays":venue}
def collect(registry,calendar,ledger,year,now):
    ids={t["teamId"]:t for t in registry.get("teams",[])}
    valid=registry.get("season")==year and registry.get("membershipCountVerified") is True and len(ids)==registry.get("expectedCount")
    source_ok=bool(valid and U.fresh(calendar,"ncaa-season-schedule-v1",year,now) and U.fresh(ledger,"ncaa-fbs-unified-season-v1",year,now) and ledger.get("membershipVerified") is True)
    games=[];excluded=[];nonfbs=Counter();allgames=Counter()
    if source_ok:
        for gid,g in ledger.get("games",{}).items():
            if g.get("state")!="final":continue
            c=calendar.get("games",{}).get(gid);fp=U.identity(gid,g,year);k=U.C.stamp(g.get("kickoff"))
            if g.get("verification") not in ("official_or_cfbd","espn_same_upstream") or not c or not fp or U.identity(gid,c,year)!=fp or not k or k>=now:
                excluded.append(gid);continue
            a,h=g["awayId"],g["homeId"]
            for t in (a,h):
                if t in ids:allgames[t]+=1
            if a not in ids or h not in ids:
                for t in (a,h):
                    if t in ids:nonfbs[t]+=1
                continue
            stats=c.get("teams",{})
            if c.get("playEvidence") is not True or not all(isinstance(stats.get(t),dict) and finite(stats[t].get("n")) and stats[t]["n"]>0 for t in (a,h)):
                excluded.append(gid);continue
            games.append({"id":gid,"a":a,"h":h,"k":k,"stats":stats,"neutral":c.get("neutralSite") if type(c.get("neutralSite")) is bool else None,"scores":g["scores"]})
    return ids,source_ok,sorted(games,key=lambda x:(x["k"],x["id"])),excluded,nonfbs,allgames
def forecast(model,g):
    a,h=g["a"],g["h"]
    v=1 if g["neutral"] is False else 0
    home=(model["home"] or 0)*v
    return [model["baseline"]+model["off"][a]-model["def"][h]-home,model["baseline"]+model["off"][h]-model["def"][a]+home]
def replay(games,ids):
    # Weekly holdout; conservative 24-hour finalization embargo. Archive replay,
    # not a proof that historical source revisions were available in real time.
    groups=defaultdict(list)
    for g in games:
        day=g["k"].date();week=day-dt.timedelta(days=day.weekday())
        groups[week].append(g)
    out=[];raw_errors=[];adj_errors=[];skipped=0
    for week,targets in sorted(groups.items()):
        cutoff=dt.datetime.combine(week,dt.time.min,tzinfo=UTC)-dt.timedelta(days=1)
        train=[g for g in games if g["k"]<cutoff]
        m=fit(train,ids,"overall")
        if not m:skipped+=len(targets);continue
        rs=rows(train,"overall");tot=defaultdict(lambda:[0,0])
        for t,o,n,y,v,known in rs:tot[t][0]+=n*y;tot[t][1]+=n
        nobs=0;err_raw=0;err_adj=0
        for g in targets:
            a,h=g["a"],g["h"]
            if min(m["samples"][a]["offense"],m["samples"][a]["defense"],m["samples"][h]["offense"],m["samples"][h]["defense"])<100:
                skipped+=1;continue
            predicted=forecast(m,g)
            naive=[tot[t][0]/tot[t][1] for t in (a,h)]
            actual=[g["stats"][t]["epa"]/g["stats"][t]["n"] for t in (a,h)]
            e0=sum(abs(x-y) for x,y in zip(naive,actual))/2
            e1=sum(abs(x-y) for x,y in zip(predicted,actual))/2
            raw_errors.append(e0);adj_errors.append(e1);nobs+=1;err_raw+=e0;err_adj+=e1
        out.append({"week":str(week),"trainingCutoff":cutoff.isoformat(),"trainingGames":len(train),"evaluatedGames":nobs,"rawMae":rnd(err_raw/nobs if nobs else None),"adjustedMae":rnd(err_adj/nobs if nobs else None)})
    return {"evaluatedGames":len(raw_errors),"skippedGames":skipped,"rawMae":rnd(mean(raw_errors)),"adjustedMae":rnd(mean(adj_errors)),"weeks":out,"scope":"retrospective EPA forecast, not winner accuracy; no same-week or post-cutoff training"}
def build(registry,calendar,ledger,year,now):
    ids,ok,games,excluded,nonfbs,allgames=collect(registry,calendar,ledger,year,now)
    models={k:fit(games,ids,k) for k in METRICS}
    teams={};opponents=defaultdict(list);inter=Counter()
    for g in games:
        a,h=g["a"],g["h"];opponents[a].append(h);opponents[h].append(a)
        if ids[a].get("conference")!=ids[h].get("conference"):
            inter[a]+=1;inter[h]+=1
    for t,v in ids.items():
        metrics={}
        for k,m in models.items():
            if not m or min(m["samples"][t].values())<=0:
                metrics[k]=None;continue
            metrics[k]={"offenseAboveMean":rnd(m["off"][t]),"defenseAboveMean":rnd(m["def"][t]),"net":rnd(m["off"][t]+m["def"][t]),"sample":m["samples"][t]}
        m=models["overall"]
        opp=[m["off"][o]+m["def"][o] for o in opponents[t] if m and min(m["samples"][o].values())>0]
        teams[t]={"school":v.get("school"),"conference":v.get("conference"),"allCorroboratedFinals":allgames[t],"nonFbsFinals":nonfbs[t],"fbsGames":len(opponents[t]),"interconferenceGames":inter[t],"metrics":metrics,"scheduleStrength":rnd(mean(opp)),"scheduleStrengthSample":len(opp)}
    conf=defaultdict(list)
    for t,v in teams.items():
        if v["conference"] and v["metrics"]["overall"] is not None:conf[v["conference"]].append(v["metrics"]["overall"]["net"])
    return {"version":VERSION,"season":year,"generatedAt":now.isoformat(),"mode":"research_only","sourcesVerified":ok,
            "coverage":{"teams":len(teams),"ratedTeams":sum(t["metrics"]["overall"] is not None for t in teams.values()),"fbsGames":len(games),"nonFbsTeamGameSides":sum(nonfbs.values()),"excludedGameIds":excluded,"explicitVenueGames":sum(g["neutral"] is not None for g in games)},
            "model":{"ridgePseudoPlays":RIDGE,"metrics":{k:{"baseline":rnd(m["baseline"]),"homeEpaPerPlay":rnd(m["home"]),"venuePlays":m["venuePlays"]} if m else None for k,m in models.items()}},
            "conferences":{k:{"teams":len(xs),"meanNetEpa":rnd(mean(xs))} for k,xs in sorted(conf.items())},
            "backtest":replay(games,ids),"teams":teams,
            "definitions":{"offenseAboveMean":"ridge-shrunk opponent-adjusted EPA per play above league mean","defenseAboveMean":"EPA prevented above league mean; positive is better","scheduleStrength":"average opponent net rating over FBS matchups, retrospective not pregame","conference":"equal-team average adjusted net EPA, not causal conference effect","nonFbs":"excluded from rating fit; not assumed equally weak","venue":"explicit non-neutral games only; absent flags neutralized; home adjustment not applied to live scores","backtest":"walk-forward archive replay of EPA, with 24h embargo; not point-in-time source proof or production forecast validation"}}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    v=build(U.read("fbs-registry.json"),U.read("season-schedule.json"),U.read("fbs-unified-season.json"),year,now)
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-opponent-adjusted.json").write_text(json.dumps(v,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({k:x for k,x in v.items() if k!="teams"}))
class Tests(unittest.TestCase):
    def test_adjustment(self):
        def g(a,h,y,z,k):
            return {"id":a+h+str(k),"a":a,"h":h,"k":dt.datetime(2026,9,k,tzinfo=UTC),"neutral":None,"stats":{a:{"n":100,"epa":100*y},h:{"n":100,"epa":100*z}}}
        games=[g("1","2",.5,-.5,1),g("1","3",.5,-.5,8),g("2","3",.1,-.1,15)]
        m=fit(games,["1","2","3","4"],"overall")
        self.assertGreater(m["off"]["1"],m["off"]["3"])
        self.assertGreater(m["def"]["1"],m["def"]["3"])
        self.assertIsNone(m["home"]);self.assertEqual(m["samples"]["4"]["offense"],0)
        self.assertIsNone(fit(games,["1","2","3"],"passing"))
        r=replay(games,["1","2","3"])
        self.assertLessEqual(r["evaluatedGames"],len(games))
        self.assertEqual(r["evaluatedGames"]+r["skippedGames"],len(games))
if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
