"""Phase 10.5 research only: observed player usage and roster evidence.
Never infer availability, snaps, starter status or confirmed transfers from absence.
"""
import datetime as dt
import importlib.util
import json
import math
import os
import pathlib
import sys
import unittest
from collections import defaultdict

spec=importlib.util.spec_from_file_location("unified",pathlib.Path(__file__).with_name("ncaa-fbs-unified-season.py"))
U=importlib.util.module_from_spec(spec);spec.loader.exec_module(U)
C=U.C;UTC=dt.timezone.utc
ROOT=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa"
VERSION="ncaa-fbs-player-intelligence-v1"

def write(name,v):
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/name).write_text(json.dumps(v,separators=(",",":"),allow_nan=False)+"\n")

def context(registry,coaches,portal,year,now):
    schools={t["school"]:t["teamId"] for t in registry.get("teams",[])}
    out={tid:{"coachSeasonRecords":None,"portalReportedIncoming":None,"portalReportedOutgoing":None} for tid in schools.values()}
    if isinstance(coaches,list):
        counts=defaultdict(set)
        for c in coaches:
            if not isinstance(c,dict) or not C.ident(c.get("id")):continue
            for s in c.get("seasons",[]) or []:
                if s.get("year")==year and s.get("school") in schools:
                    counts[schools[s["school"]]].add(str(c["id"]))
        for t,ids in counts.items():out[t]["coachSeasonRecords"]=len(ids)
    if isinstance(portal,list):
        incoming=defaultdict(set);outgoing=defaultdict(set)
        for r in portal:
            if not isinstance(r,dict) or r.get("season")!=year or r.get("eligibility")=="Withdrawn":continue
            k=C.stamp(r.get("transferDate"))
            if not k or k>now:continue
            first,last=r.get("firstName"),r.get("lastName")
            if not isinstance(first,str) or not isinstance(last,str) or not first.strip() or not last.strip():continue
            origin,dest=r.get("origin"),r.get("destination")
            key=(first,last,origin,dest,r.get("position"),k.isoformat())
            if origin in schools:outgoing[schools[origin]].add(key)
            if dest in schools and dest!=origin:incoming[schools[dest]].add(key)
        # Positive reported evidence only. Missing rows do not prove zero transfers.
        for t,rows in incoming.items():out[t]["portalReportedIncoming"]=len(rows)
        for t,rows in outgoing.items():out[t]["portalReportedOutgoing"]=len(rows)
    return out

def refresh_context(registry,year,now):
    prior=U.read("fbs-personnel-context.json")
    last=C.stamp(prior.get("generatedAt"))
    if prior.get("season")==year and last and dt.timedelta(0)<=now-last<dt.timedelta(days=7):return prior
    key=os.environ.get("CFBD_API_KEY","").strip()
    if not key:return {}
    coaches,cs=C.request("/coaches",{"year":year},key)
    portal,ps=C.request("/player/portal",{"year":year},key)
    v={"version":"ncaa-fbs-personnel-context-v1","season":year,"generatedAt":now.isoformat(),"source":"CollegeFootballData.com; derived counts only","status":{"coaches":cs,"portal":ps},"teams":context(registry,coaches,portal,year,now)}
    write("fbs-personnel-context.json",v)
    return v

def summarize(rows):
    players={}
    for gid,k,side in rows:
        for aid,v in side.get("players",{}).items():
            if not isinstance(v,dict) or v.get("rosterMatched") is not True:continue
            counts=[v.get(x) for x in ("passN","rushN","targetN")]
            if not all(type(n) is int and n>=0 for n in counts) or not any(counts):continue
            if any(not isinstance(v.get(x),(int,float)) or not math.isfinite(v[x]) for x in ("epaPass","epaRush","epaTarget")):continue
            p=players.setdefault(aid,{"games":0,"passN":0,"rushN":0,"targetN":0,"epaPass":0,"epaRush":0,"epaTarget":0,"positions":set(),"lastObservedAt":k})
            p["games"]+=1
            for x in ("passN","rushN","targetN","epaPass","epaRush","epaTarget"):p[x]+=v[x]
            if v.get("position") in ("QB","RB","HB","FB","WR","TE"):p["positions"].add(v["position"])
    for p in players.values():
        p["positions"]=sorted(p["positions"])
        for n,e in (("passN","epaPass"),("rushN","epaRush"),("targetN","epaTarget")):
            p[e]=round(p[e],5)
            p[e+"PerObservedPlay"]=round(p[e]/p[n],5) if p[n] else None
    return {"games":len(rows),"rosterEvidenceGames":sum(s.get("rosterCount",0)>0 for _,_,s in rows),"players":players}

def build(registry,archive,ledger,ctx,year,now):
    members={t["teamId"]:t for t in registry.get("teams",[])}
    registry_ok=registry.get("season")==year and registry.get("membershipCountVerified") is True
    archive_ok=U.fresh(archive,"ncaa-season-player-workload-v1",year,now)
    ledger_ok=U.fresh(ledger,"ncaa-fbs-unified-season-v1",year,now) and ledger.get("membershipVerified") is True
    ctx_ok=U.fresh(ctx,"ncaa-fbs-personnel-context-v1",year,now,days=8)
    histories=defaultdict(list);missing=[];accepted=0
    if registry_ok and archive_ok and ledger_ok:
        for gid,g in ledger.get("games",{}).items():
            if g.get("state")!="final" or g.get("verification") not in ("official_or_cfbd","espn_same_upstream"):continue
            a=archive.get("games",{}).get(gid)
            fp=U.identity(gid,g,year)
            if not a or not fp or U.identity(gid,a,year)!=fp or C.stamp(g["kickoff"])>=now:
                missing.append(gid);continue
            accepted+=1
            for tid in (g["awayId"],g["homeId"]):
                if tid in members:
                    histories[tid].append((gid,g["kickoff"],a.get("teams",{}).get(tid,{})))
    teams={}
    for tid,t in members.items():
        rows=sorted(histories[tid],key=lambda x:(C.stamp(x[1]),x[0]),reverse=True)
        season=summarize(rows);last5=summarize(rows[:5]);last3=summarize(rows[:3])
        recent=set(last3["players"]);previous=set(summarize(rows[3:6])["players"])
        teams[tid]={"school":t["school"],"season":season,"last5":last5,"last3":last3,
                    "newlyObservedVsPrior3":sorted(recent-previous) if len(rows)>=6 else None,
                    "notObservedVsPrior3":sorted(previous-recent) if len(rows)>=6 else None,
                    "personnelContext":ctx.get("teams",{}).get(tid) if ctx_ok else None,
                    "currentAvailability":None,"confirmedStarters":None}
    return {"version":VERSION,"season":year,"generatedAt":now.isoformat(),"mode":"research_only",
            "sources":{"registry":registry_ok,"archive":archive_ok,"unified":ledger_ok,"personnelContext":ctx_ok},
            "coverage":{"teams":len(teams),"acceptedFinals":accepted,"missingGameIds":missing,
                        "teamsWithPlayerEvidence":sum(bool(t["season"]["players"]) for t in teams.values()),
                        "teamsWithRosterEvidence":sum(t["season"]["rosterEvidenceGames"]>0 for t in teams.values()),
                        "distinctTeamAthletePairs":sum(len(t["season"]["players"]) for t in teams.values()),
                        "teamsWithCoachRecords":sum((t["personnelContext"] or {}).get("coachSeasonRecords") is not None for t in teams.values()),
                        "teamsWithPortalEvidence":sum(any((t["personnelContext"] or {}).get(k) is not None for k in ("portalReportedIncoming","portalReportedOutgoing")) for t in teams.values())},
            "definitions":{"usage":"Roster-corroborated participant counts on qualifying plays; not official attempts, snaps or complete target share.",
                           "change":"Observed participant-set differences only; no injury, starter or transfer inference.",
                           "coaches":"Season head-coach record counts, not current staff or coordinator assignments.",
                           "portal":"Reported entry counts for provider season convention, not verified enrollment; null is unknown.",
                           "availability":"No reliable current source; remain unknown."},"teams":teams}

def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    r=U.read("fbs-registry.json")
    ctx=refresh_context(r,year,now) if r.get("membershipCountVerified") is True else {}
    v=build(r,U.read("season-player-workload.json"),U.read("fbs-unified-season.json"),ctx,year,now)
    write("fbs-player-intelligence.json",v)
    print(json.dumps({k:x for k,x in v.items() if k!="teams"}))

class Tests(unittest.TestCase):
    def test_workload(self):
        a={"passN":10,"rushN":2,"targetN":0,"epaPass":2,"epaRush":1,"epaTarget":0,"position":"QB","rosterMatched":True}
        side={"rosterCount":80,"players":{"1":a,"2":{**a,"rosterMatched":False}}}
        p=summarize([("1","2026-09-01",side),("2","2026-08-30",side)])
        self.assertEqual(p["players"]["1"]["passN"],20)
        self.assertEqual(p["players"]["1"]["epaPassPerObservedPlay"],.2)
        self.assertNotIn("2",p["players"])
    def test_context(self):
        now=dt.datetime(2026,12,14,tzinfo=UTC)
        r={"teams":[{"teamId":"1","school":"A"},{"teamId":"2","school":"B"}]}
        p={"season":2026,"firstName":"X","lastName":"Y","origin":"A","destination":"B","position":"QB","transferDate":"2026-09-01T00:00:00Z"}
        c=context(r,[{"id":1,"seasons":[{"year":2026,"school":"A"}]}],[p,p],2026,now)
        self.assertEqual(c["1"]["coachSeasonRecords"],1)
        self.assertEqual(c["2"]["portalReportedIncoming"],1)
        self.assertIsNone(c["2"]["portalReportedOutgoing"])

if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
