"""Phase 10.8: bounded evidence recovery; research-only, no guessed roles.
Historical ESPN boxscore positions are team/athlete/game scoped.
NCAA reciprocal schedule proofs are separate from official boxscore proof.
"""
import datetime as dt
import importlib.util
import json
import pathlib
import sys
import unittest
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
ROOT=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa"
spec=importlib.util.spec_from_file_location("unified",pathlib.Path(__file__).with_name("ncaa-fbs-unified-season.py"))
U=importlib.util.module_from_spec(spec);spec.loader.exec_module(U)
C=U.C;UTC=dt.timezone.utc
VERSION="ncaa-fbs-evidence-recovery-v1"
POSITIONS={"QB","RB","HB","FB","WR","TE"}
LIMIT=24
def role_rows(gid,g,data,now):
    if U.espn_check(gid,g,data,now)!="matched":return None
    sides={g["awayId"],g["homeId"]};out=defaultdict(set)
    for group in (data.get("boxscore") or {}).get("players",[]) or []:
        t=str((group.get("team") or {}).get("id"))
        if t not in sides:continue
        for cat in group.get("statistics",[]) or []:
            for row in cat.get("athletes",[]) or []:
                a=row.get("athlete") or {};aid=str(a.get("id") or "")
                pos=(a.get("position") or {}).get("abbreviation")
                if aid.isdigit() and pos in POSITIONS:out[(t,aid)].add(pos)
    return {t+":"+a:sorted(p) for (t,a),p in out.items()}
def probe(gid,g,now):
    try:
        url="https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event="+gid
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Currentscy-Picks/EvidenceRecovery"}),timeout=12) as res:
            raw=res.read(4*1024*1024+1)
        if len(raw)>4*1024*1024:return None
        return role_rows(gid,g,json.loads(raw),now)
    except Exception:return None
def official_proof(gid,g,p):
    k=C.stamp(g.get("kickoff"))
    return bool(p and k and p.get("proof")=="reciprocal_ncaa_schedule" and str(p.get("espnGameId"))==gid and p.get("date") in (k.date().isoformat(),(k.date()-dt.timedelta(days=1)).isoformat()) and p.get("unorderedScores")==sorted(g["scores"]))
def build(people,archive,ledger,proofs,prior,year,now,fetch=None):
    ready=U.fresh(people,"ncaa-fbs-player-intelligence-v1",year,now) and U.fresh(archive,"ncaa-season-player-workload-v1",year,now) and U.fresh(ledger,"ncaa-fbs-unified-season-v1",year,now) and ledger.get("membershipVerified") is True
    proof_ok=U.fresh(proofs,"ncaa-official-schedule-proofs-v1",year,now)
    needs=set();known={};ambiguity=[];team_state={}
    if ready:
        for tid,t in people.get("teams",{}).items():
            team_state[tid]={"school":t.get("school"),"unknownPosition":0,"recoveredPosition":0,"currentAvailability":None,"confirmedStarters":None,"currentStaffVerified":False,"confirmedTransfers":None}
            for aid,p in t.get("season",{}).get("players",{}).items():
                key=tid+":"+aid;pos=set(p.get("positions",[]))
                if not pos:needs.add(key);team_state[tid]["unknownPosition"]+=1
                elif len(pos)>1:ambiguity.append(key)
                else:known[key]=next(iter(pos))
    eligible={};schedule_recovered=[];official_missing=[]
    if ready:
        for gid,g in ledger.get("games",{}).items():
            if g.get("state")!="final" or g.get("verification") not in ("official_or_cfbd","espn_same_upstream"):continue
            fp=U.identity(gid,g,year)
            if not fp:continue
            if g.get("sources",{}).get("ncaaOfficial")!="matched":
                official_missing.append(gid)
                if proof_ok and g.get("sources",{}).get("ncaaOfficial")!="conflict" and official_proof(gid,g,proofs.get("games",{}).get(gid)):schedule_recovered.append(gid)
            a=archive.get("games",{}).get(gid)
            if not a or U.identity(gid,a,year)!=fp:continue
            keys={t+":"+aid for t,s in a.get("teams",{}).items() for aid,v in s.get("players",{}).items() if v.get("rosterMatched") is True}
            keys &= needs
            if keys:eligible[gid]=(g,fp,keys)
    old=prior.get("checks",{}) if prior.get("season")==year else {}
    checks={};evidence=defaultdict(lambda:defaultdict(set))
    def ingest(gid,item,roles):
        for key in item[2]:
            for pos in roles.get(key,[]):
                if pos in POSITIONS:evidence[key][pos].add(gid)
    for gid,item in eligible.items():
        x=old.get(gid,{})
        at=C.stamp(x.get("checkedAt"))
        if x.get("fingerprint")!=item[1] or not at or not dt.timedelta(0)<=now-at<=dt.timedelta(days=7):continue
        checks[gid]=x
        if isinstance(x.get("roles"),dict):ingest(gid,item,x["roles"])
    remaining=needs-set(evidence);todo=[]
    pending={gid:item for gid,item in eligible.items() if gid not in checks}
    while pending and remaining and len(todo)<LIMIT and fetch:
        gid=max(pending,key=lambda g:(len(pending[g][2]&remaining),g))
        item=pending.pop(gid)
        if not item[2]&remaining:break
        todo.append((gid,item));remaining-=item[2]
    def task(x):
        gid,item=x
        return gid,item,fetch(gid,item[0],now)
    if todo:
        with ThreadPoolExecutor(max_workers=6) as pool:
            for gid,item,roles in pool.map(task,todo):
                checks[gid]={"checkedAt":now.isoformat(),"fingerprint":item[1],"roles":roles if isinstance(roles,dict) else None}
                if isinstance(roles,dict):ingest(gid,item,roles)
    recovered={};conflicts=[]
    for key,positions in evidence.items():
        if len(positions)!=1:conflicts.append(key);continue
        pos,ids=next(iter(positions.items()))
        recovered[key]={"position":pos,"source":"ESPN historical boxscore; exact athlete/team/game identity","gameIds":sorted(ids)}
        team_state[key.split(":")[0]]["recoveredPosition"]+=1
    return {"version":VERSION,"season":year,"generatedAt":now.isoformat(),"mode":"research_only","sourceReady":bool(ready),"officialScheduleProofAvailable":bool(proof_ok),
            "coverage":{"teams":len(team_state),"initialMissingPositions":len(needs),"recoveredPositions":len(recovered),"remainingMissingPositions":len(needs)-len(recovered),"historicalPositionConflicts":len(ambiguity)+len(conflicts),"espnRequests":len(todo),"officialBoxscoreMissing":len(official_missing),"reciprocalScheduleCorroborated":len(schedule_recovered),"remainingWithoutOfficialProof":len(set(official_missing)-set(schedule_recovered))},
            "officialScheduleCorroboratedIds":sorted(schedule_recovered),"remainingOfficialProofIds":sorted(set(official_missing)-set(schedule_recovered)),
            "recoveredRoles":recovered,"conflictingRoleKeys":sorted(ambiguity+conflicts),"teams":team_state,"checks":checks,
            "limitations":["Recovered position is historical only, not a current starter or game-specific snap role.","Official reciprocal schedule proof corroborates event/date/unordered scores, not home/away score orientation or boxscore statistics.","No verified nationwide injury, depth chart, coordinator or transfer enrollment feed. Null means unknown; no availability inferred.","No production scoring change."]}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    v=build(U.read("fbs-player-intelligence.json"),U.read("season-player-workload.json"),U.read("fbs-unified-season.json"),U.read("season-official-schedule-proofs.json"),U.read("fbs-evidence-recovery.json"),year,now,probe)
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-evidence-recovery.json").write_text(json.dumps(v,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps(v["coverage"]))
class Tests(unittest.TestCase):
    def test_official(self):
        g={"kickoff":"2026-09-01T18:00:00Z","scores":[20,10]}
        p={"espnGameId":"10","date":"2026-09-01","unorderedScores":[10,20],"proof":"reciprocal_ncaa_schedule"}
        self.assertTrue(official_proof("10",g,p));self.assertFalse(official_proof("11",g,p))
        self.assertFalse(official_proof("10",g,{**p,"unorderedScores":[10,21]}))
    def test_role_identity(self):
        now=dt.datetime(2026,12,14,tzinfo=UTC)
        g={"awayId":"1","homeId":"2","kickoff":"2026-09-01T18:00:00Z","scores":[20,10]}
        c={"id":"10","date":g["kickoff"],"status":{"type":{"completed":True,"name":"STATUS_FINAL"}},"competitors":[{"homeAway":s,"team":{"id":i},"score":n} for s,i,n in [("away","1","20"),("home","2","10")]]}
        data={"header":{"id":"10","competitions":[c]},"boxscore":{"players":[{"team":{"id":"1"},"statistics":[{"athletes":[{"athlete":{"id":"9","position":{"abbreviation":"QB"}}}]}]}]}}
        self.assertEqual(role_rows("10",g,data,now),{"1:9":["QB"]})
        self.assertIsNone(role_rows("11",g,data,now))
if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
