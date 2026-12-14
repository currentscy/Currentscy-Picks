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
def build(registry,calendar,ledger,report,year,now):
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
            "selectedCandidate":name,"fixtures":fixtures,"skipped":skipped,"mode":"shadow_only"}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    out=build(U.read("fbs-registry.json"),U.read("season-schedule.json"),U.read("fbs-unified-season.json"),U.read("fbs-comprehensive-backtest.json"),year,now)
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-prospective-fixtures.json").write_text(json.dumps(out,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({"fixtures":len(out["fixtures"]),"selected":out["selectedCandidate"],"skipped":out["skipped"]}))
class Tests(unittest.TestCase):
    def test_missing(self):
        v=build({}, {}, {}, {},2026,dt.datetime(2026,12,14,tzinfo=UTC))
        self.assertFalse(v["sourceReady"]);self.assertEqual(v["fixtures"],{});self.assertEqual(v["mode"],"shadow_only")
if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
