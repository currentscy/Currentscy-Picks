"""Phase 10.7: chronological FBS candidate-weight competition.
Research only: never writes production policy. Same eligible games for every model.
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
spec=importlib.util.spec_from_file_location("adjusted",pathlib.Path(__file__).with_name("ncaa-fbs-opponent-adjusted.py"))
A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
UTC=dt.timezone.utc
VERSION="ncaa-fbs-adaptive-weights-v1"
FEATURES=("last3","last5","season","adjusted","situational")
# Fixed finite candidate family; not optimized against holdout outcomes.
CANDIDATES={
 "last3":(1,0,0,0,0),"last5":(0,1,0,0,0),"season":(0,0,1,0,0),
 "adjusted":(0,0,0,1,0),"balanced":(.15,.15,.25,.45,0),
 "recent_adjusted":(.25,.25,0,.5,0),"season_adjusted":(0,0,.5,.5,0),
 "situational_blend":(.15,.15,.20,.40,.10)}
BASE="season"
def mean(xs):return sum(xs)/len(xs) if xs else None
def r(x):return round(x,6) if x is not None else None
def metrics(records,name):
    n=len(records)
    if not n:return {"games":0,"epaMae":None,"winnerAccuracy":None,"ties":0}
    losses=[];hits=0;ties=0
    for x in records:
        a,h=x["predictions"][name];ya,yh=x["actualEpa"]
        losses.append((abs(a-ya)+abs(h-yh))/2)
        delta=h-a
        if abs(delta)<1e-12:ties+=1
        else:hits+=int((delta>0)==x["homeWon"])
    return {"games":n,"epaMae":r(mean(losses)),"winnerAccuracy":r(hits/n),"ties":ties}
def mix(features,weights):
    return [sum(w*features[k][i] for k,w in zip(FEATURES,weights)) for i in range(2)]
def avg_rate(stats,num,den):
    valid=[(s[num],s[den]) for s in stats if A.finite(s.get(num)) and A.finite(s.get(den)) and s[den]>0]
    return sum(x for x,y in valid)/sum(y for x,y in valid) if valid else None
def features(g,history,model):
    a,h=g["a"],g["h"]
    if not model or min(model["samples"][t][k] for t in (a,h) for k in ("offense","defense"))<100:return None
    if min(len(history[t]) for t in (a,h))<3:return None
    # Raw models account for opposing defense as well as own offense.
    def pair(limit):
        v=[]
        for t,o in ((a,h),(h,a)):
            own=history[t][:limit];opp=history[o][:limit]
            off=avg_rate([x[0] for x in own],"epa","n")
            allowed=avg_rate([x[1] for x in opp],"epa","n")
            if off is None or allowed is None:return None
            v.append((off+allowed)/2)
        return v
    values={"last3":pair(3),"last5":pair(5),"season":pair(None),"adjusted":A.forecast(model,g)}
    if any(v is None for v in values.values()):return None
    # Situational proxy: historical red-zone EPA, blended with general EPA.
    # No actual red-zone conversion or causal coaching effect is inferred.
    ctx=[]
    for t,o in ((a,h),(h,a)):
        off=avg_rate([x[0].get("passContexts",{}).get("redZone",{}) for x in history[t]],"epa","n")
        allowed=avg_rate([x[1].get("passContexts",{}).get("redZone",{}) for x in history[o]],"epa","n")
        if off is None or allowed is None:return None
        ctx.append((off+allowed)/2)
    values["situational"]=[.75*x+.25*y for x,y in zip(values["season"],ctx)]
    return values
def select(records):
    # Only earlier evaluated weeks are passed here.
    if len(records)<100:return BASE
    scores={k:metrics(records,k)["epaMae"] for k in CANDIDATES}
    return min(scores,key=lambda k:(scores[k],k))
def assess(records,holdout):
    train=[x for x in records if x["week"]<holdout]
    test=[x for x in records if x["week"]>=holdout]
    chosen=select(train)
    table={k:{"training":metrics(train,k),"holdout":metrics(test,k),"weights":dict(zip(FEATURES,w))} for k,w in CANDIDATES.items()}
    b=table[BASE]["holdout"];c=table[chosen]["holdout"]
    qualifies=bool(chosen!=BASE and len(train)>=100 and len(test)>=100 and c["epaMae"] is not None and b["epaMae"] is not None and c["epaMae"]<=.98*b["epaMae"] and c["winnerAccuracy"]>=b["winnerAccuracy"])
    return {"selectedCandidate":chosen,"trainingGames":len(train),"holdoutGames":len(test),"candidates":table,
            "researchQualified":qualifies,"productionEligible":False,
            "reason":"Archive replay only; prospective production parity and calibration still required."}
def replay(games,ids,year):
    weeks=defaultdict(list)
    for g in games:
        d=g["k"].date();weeks[d-dt.timedelta(days=d.weekday())].append(g)
    records=[];skipped=0;weekly=[]
    # Predeclared calendar split; later weeks never choose the frozen candidate.
    holdout=dt.date(year,11,1)
    for week,targets in sorted(weeks.items()):
        cutoff=dt.datetime.combine(week,dt.time.min,tzinfo=UTC)-dt.timedelta(days=1)
        training=[g for g in games if g["k"]<cutoff]
        model=A.fit(training,ids,"overall")
        history=defaultdict(list)
        for g in reversed(training):
            a,h=g["a"],g["h"]
            history[a].append((g["stats"][a],g["stats"][h]))
            history[h].append((g["stats"][h],g["stats"][a]))
        chosen=select(records);batch=[]
        for g in targets:
            f=features(g,history,model)
            if f is None:skipped+=1;continue
            actual=[g["stats"][t]["epa"]/g["stats"][t]["n"] for t in (g["a"],g["h"])]
            preds={k:mix(f,w) for k,w in CANDIDATES.items()}
            preds["adaptive"]=preds[chosen]
            batch.append({"id":g["id"],"week":week,"actualEpa":actual,"homeWon":g["scores"][1]>g["scores"][0],"predictions":preds})
        weekly.append({"week":str(week),"trainingCutoff":cutoff.isoformat(),"trainingGames":len(training),"evaluatedGames":len(batch),"adaptiveCandidate":chosen,"adaptive":metrics(batch,"adaptive")})
        records.extend(batch)
    return {"evaluatedGames":len(records),"skippedGames":skipped,"holdoutStart":str(holdout),
            "frozenCompetition":assess(records,holdout),"adaptiveWeekly":metrics(records,"adaptive"),
            "baselineOverall":metrics(records,BASE),"weeks":weekly}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    ids,ok,games,excluded,nonfbs,allgames=A.collect(A.U.read("fbs-registry.json"),A.U.read("season-schedule.json"),A.U.read("fbs-unified-season.json"),year,now)
    report={"version":VERSION,"season":year,"generatedAt":now.isoformat(),"mode":"research_only","sourcesVerified":ok,
            "coverage":{"teams":len(ids),"fbsGames":len(games),"excludedGameIds":excluded},
            "featureStatus":{"last3":"competing","last5":"competing","season":"competing","opponentAdjusted":"competing","situational":"competing",
                             "playerWorkloads":"hold: no validated player-to-team scoring mapping","coachingTransfers":"hold: no historical point-in-time personnel proof","injuries":"hold: no verified feed"},
            "validation":replay(games,ids,year),"productionChanged":False,
            "definitions":{"winnerAccuracy":"sign of predicted home-minus-away EPA; ties count as misses; not production winner forecast",
                           "holdout":"frozen selection from weeks before November 1; weekly adaptive choice uses earlier evaluated weeks only",
                           "baseline":"unadjusted full-season-to-date offense and opposing defense blend, not website baseline",
                           "scope":"retrospective archived data, not proof of contemporaneous availability; FBS-v-FBS only; shared eligible cohort; no probability calibration"}}
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-adaptive-weights.json").write_text(json.dumps(report,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="validation"}))
    print(json.dumps(report["validation"]["frozenCompetition"]))
class Tests(unittest.TestCase):
    def test_weights(self):
        for w in CANDIDATES.values():self.assertAlmostEqual(sum(w),1)
        f={k:[1,2] for k in FEATURES}
        for w in CANDIDATES.values():
            self.assertAlmostEqual(mix(f,w)[0],1);self.assertAlmostEqual(mix(f,w)[1],2)
    def test_holdout_and_ties(self):
        def row(w):
            p={k:[0,1] for k in CANDIDATES};p["adjusted"]=[0,2]
            return {"week":w,"actualEpa":[0,2],"homeWon":True,"predictions":p}
        train=[row(dt.date(2026,10,1)) for _ in range(100)]
        test=[row(dt.date(2026,11,2)) for _ in range(100)]
        v=assess(train+test,dt.date(2026,11,1))
        self.assertEqual(v["selectedCandidate"],"adjusted")
        self.assertTrue(v["researchQualified"]);self.assertFalse(v["productionEligible"])
        self.assertEqual(select(train[:99]),BASE)
        q=row(dt.date(2026,11,2));q["predictions"][BASE]=[0,0]
        self.assertEqual(metrics([q],BASE)["winnerAccuracy"],0)
if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
