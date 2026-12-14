"""Phase 10.9: comparable chronological outcome and calibration research.
Never changes production weights. Archive replay is not prospective proof.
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
spec=importlib.util.spec_from_file_location("weights",pathlib.Path(__file__).with_name("ncaa-fbs-adaptive-weights.py"))
W=importlib.util.module_from_spec(spec);spec.loader.exec_module(W)
A=W.A;UTC=dt.timezone.utc
VERSION="ncaa-fbs-comprehensive-backtest-v1"
BASE="score_baseline"
NAMES=(BASE,)+tuple(W.CANDIDATES)
MIN_TRAIN=100
def mean(xs):return sum(xs)/len(xs) if xs else None
def rnd(x):return round(x,6) if x is not None else None
def sigmoid(x):return 1/(1+math.exp(-max(-35,min(35,x))))
def score_baseline(g,hist):
    a,h=g["a"],g["h"]
    if min(len(hist[t]) for t in (a,h))<3:return None
    # Prior completed FBS games only, season-to-date points and points allowed.
    vals=[]
    for t,o in ((a,h),(h,a)):
        vals.append((mean([x[0] for x in hist[t]])+mean([x[1] for x in hist[o]]))/2)
    return vals[1]-vals[0]
def collect_predictions(games,ids):
    weeks=defaultdict(list)
    for g in games:
        d=g["k"].date();weeks[d-dt.timedelta(days=d.weekday())].append(g)
    records=[];skipped=[]
    for week,targets in sorted(weeks.items()):
        cutoff=dt.datetime.combine(week,dt.time.min,tzinfo=UTC)-dt.timedelta(days=1)
        train=[g for g in games if g["k"]<cutoff]
        model=A.fit(train,ids,"overall");history=defaultdict(list);scores=defaultdict(list)
        for g in reversed(train):
            a,h=g["a"],g["h"];s=g["scores"]
            history[a].append((g["stats"][a],g["stats"][h]));history[h].append((g["stats"][h],g["stats"][a]))
            scores[a].append((s[0],s[1]));scores[h].append((s[1],s[0]))
        for g in targets:
            f=W.features(g,history,model);baseline=score_baseline(g,scores)
            if f is None or baseline is None:skipped.append(g["id"]);continue
            values={k:W.mix(f,w) for k,w in W.CANDIDATES.items()}
            signals={k:v[1]-v[0] for k,v in values.items()}
            signals[BASE]=baseline
            a,h=g["a"],g["h"]
            records.append({"id":g["id"],"week":week,"cutoff":cutoff.isoformat(),"kickoff":g["k"].isoformat(),
                            "away":a,"home":h,"awayConference":ids[a].get("conference"),"homeConference":ids[h].get("conference"),
                            "venue":"neutral" if g["neutral"] is True else "home" if g["neutral"] is False else "unknown",
                            "signals":signals,"margin":g["scores"][1]-g["scores"][0]})
    return records,skipped
def fit(records,name):
    # Train on already-out-of-fold signals only. Fixed ridge on standardized signal.
    if len(records)<MIN_TRAIN:return None
    xs=[x["signals"][name] for x in records];ys=[x["margin"] for x in records]
    mu=mean(xs);scale=max(1e-6,math.sqrt(mean([(x-mu)**2 for x in xs])))
    zs=[(x-mu)/scale for x in xs];ym=mean(ys)
    beta=sum(z*(y-ym) for z,y in zip(zs,ys))/(len(zs)+20)
    # Logistic calibration with fixed L2 shrinkage; no holdout tuning.
    b=0.;w=0.
    for _ in range(400):
        ps=[sigmoid(b+w*z) for z in zs];errors=[p-int(y>0) for p,y in zip(ps,ys)]
        b-=.2*mean(errors);w-=.2*(mean([e*z for e,z in zip(errors,zs)])+.05*w)
    return {"center":mu,"scale":scale,"marginIntercept":ym,"marginSlope":beta,"logitIntercept":b,"logitSlope":w,"trainingGames":len(records)}
def predict(m,signal):
    z=(signal-m["center"])/m["scale"]
    return {"margin":m["marginIntercept"]+m["marginSlope"]*z,"homeProbability":sigmoid(m["logitIntercept"]+m["logitSlope"]*z)}
def grade(records,name):
    if not records:return {"games":0,"accuracy":None,"marginMae":None,"brier":None,"logLoss":None,"calibrationError":None,"bins":[],"baselineUnderdogCalls":0,"baselineUnderdogHits":0,"baselineUnderdogPrecision":None}
    bins=defaultdict(list);hit=0;mae=[];brier=[];log=[];calls=0;upsets=0
    for x in records:
        p=x["predictions"][name];q=p["homeProbability"];y=int(x["margin"]>0)
        choice=1 if q>.5 else 0 if q<.5 else None
        hit+=int(choice==y);mae.append(abs(p["margin"]-x["margin"]))
        brier.append((q-y)**2);q1=max(1e-9,min(1-1e-9,q));log.append(-(y*math.log(q1)+(1-y)*math.log(1-q1)))
        bins[min(9,int(q*10))].append((q,y))
        # Upset relative to score-baseline favorite, NOT a sportsbook or market.
        base=x["predictions"][BASE]["homeProbability"]
        if choice is not None and abs(base-.5)>=.1-1e-12 and choice!=int(base>.5):
            calls+=1;upsets+=int(choice==y)
    n=len(records);cal=[];ece=0
    for i,vals in sorted(bins.items()):
        p=mean([x[0] for x in vals]);y=mean([x[1] for x in vals]);ece+=len(vals)/n*abs(p-y)
        cal.append({"lower":i/10,"upper":(i+1)/10,"games":len(vals),"meanProbability":rnd(p),"observedHomeWinRate":rnd(y)})
    return {"games":n,"accuracy":rnd(hit/n),"marginMae":rnd(mean(mae)),"brier":rnd(mean(brier)),"logLoss":rnd(mean(log)),
            "calibrationError":rnd(ece),"bins":cal,"baselineUnderdogCalls":calls,"baselineUnderdogHits":upsets,"baselineUnderdogPrecision":rnd(upsets/calls if calls else None)}
def qualify(base,candidate,train_n,test_n):
    return bool(train_n>=MIN_TRAIN and test_n>=100 and candidate["brier"] is not None and base["brier"] is not None
                and candidate["brier"]<=.98*base["brier"] and candidate["logLoss"]<=base["logLoss"]
                and candidate["marginMae"]<=base["marginMae"] and candidate["accuracy"]>=base["accuracy"])
def evaluate(records,year):
    holdout=dt.date(year,11,1)
    # Nested chronological selection: earlier weeks generate out-of-fold calibrated
    # predictions, then select a challenger without observing the frozen holdout.
    train=[x for x in records if x["week"]<holdout];test=[x for x in records if x["week"]>=holdout]
    inner=[];prior=[]
    for week in sorted({x["week"] for x in train}):
        batch=[x for x in train if x["week"]==week]
        models={name:fit(prior,name) for name in NAMES}
        if all(models.values()):
            for x in batch:inner.append({**x,"predictions":{k:predict(m,x["signals"][k]) for k,m in models.items()}})
        prior.extend(batch)
    internal={k:grade(inner,k) for k in NAMES}
    chosen=min(NAMES,key=lambda k:(internal[k]["brier"],k)) if len(inner)>=50 else BASE
    models={k:fit(train,k) for k in NAMES}
    frozen=[{**x,"predictions":{k:predict(m,x["signals"][k]) for k,m in models.items()}} for x in test] if all(models.values()) else []
    grades={k:grade(frozen,k) for k in NAMES}
    groups=defaultdict(list)
    for x in frozen:
        a,h=x["awayConference"],x["homeConference"]
        groups["venue:"+x["venue"]].append(x)
        groups["matchup:"+("same_conference" if a and a==h else "cross_conference" if a and h else "unknown")].append(x)
        for conf in set([a,h])-{None,""}:groups["conference:"+conf].append(x)
    segments={k:{"baseline":grade(v,BASE),"selected":grade(v,chosen),"smallSample":len(v)<30} for k,v in sorted(groups.items())}
    eligible=chosen!=BASE and qualify(grades[BASE],grades[chosen],len(train),len(frozen))
    return {"holdoutStart":str(holdout),"trainingGames":len(train),"innerSelectionGames":len(inner),"holdoutGames":len(frozen),
            "selectedCandidate":chosen,"selectionMetrics":internal,"holdoutMetrics":grades,"calibrators":models,"segments":segments,
            "researchQualified":eligible,"productionEligible":False,
            "reason":"Requires prospective pregame capture and exact website model parity; retrospective result alone cannot activate production."}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    ids,ok,games,excluded,nonfbs,allgames=A.collect(A.U.read("fbs-registry.json"),A.U.read("season-schedule.json"),A.U.read("fbs-unified-season.json"),year,now)
    records,skipped=collect_predictions(games,ids)
    v={"version":VERSION,"season":year,"generatedAt":now.isoformat(),"mode":"research_only","sourcesVerified":ok,
       "coverage":{"teams":len(ids),"fbsGames":len(games),"commonCohort":len(records),"skippedGameIds":skipped,"excludedGameIds":excluded},
       "validation":evaluate(records,year),"productionChanged":False,
       "definitions":{"baseline":"pregame season-to-date scoring average blended with opposing points allowed; NOT exact website baseline",
                      "probability":"logistic calibration on earlier out-of-fold signals; not a market probability",
                      "margin":"home minus away points, ridge-fitted mapping from historical signals",
                      "upset":"call against score-baseline favorite with probability at least 60%; not market upset",
                      "holdout":"November 1 onward, selection only on nested earlier chronological folds; all models use equal games",
                      "limitations":"One season archive replay, potential historical source revisions, no point-in-time personnel, no player prop or parlay validation."}}
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-comprehensive-backtest.json").write_text(json.dumps(v,separators=(",",":"),allow_nan=False)+"\n")
    q=v["validation"]
    print(json.dumps({"coverage":{k:x for k,x in v["coverage"].items() if not isinstance(x,list)},"selected":q["selectedCandidate"],"train":q["trainingGames"],"holdout":q["holdoutGames"],"qualified":q["researchQualified"],"holdoutMetrics":q["holdoutMetrics"]}))
class Tests(unittest.TestCase):
    def test_calibration(self):
        rows=[{"signals":{k:float(i%2) for k in NAMES},"margin":10 if i%2 else -10} for i in range(120)]
        m=fit(rows,BASE)
        self.assertLess(predict(m,0)["homeProbability"],.5)
        self.assertGreater(predict(m,1)["homeProbability"],.5)
        self.assertIsNone(fit(rows[:99],BASE))
    def test_grading(self):
        x={"margin":10,"predictions":{BASE:{"margin":-5,"homeProbability":.3},"last3":{"margin":8,"homeProbability":.8}}}
        g=grade([x],"last3")
        self.assertEqual(g["accuracy"],1);self.assertEqual(g["marginMae"],2);self.assertEqual(g["brier"],.04)
        self.assertEqual(g["baselineUnderdogHits"],1);self.assertEqual(g["baselineUnderdogCalls"],1)
        self.assertFalse(qualify(grade([x],BASE),g,99,100))
    def test_empty_holdout(self):
        v=evaluate([],2026)
        self.assertFalse(v["researchQualified"]);self.assertFalse(v["productionEligible"])
        self.assertEqual(v["holdoutGames"],0)
if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
