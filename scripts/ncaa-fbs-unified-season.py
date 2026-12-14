"""Phase 10.3: canonical FBS season ledger, with explicit source provenance.
No changes to live forecast weights; no raw CFBD response publication.
"""
import datetime as dt
import json
import pathlib
import importlib.util
import sys
import unittest
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa"
UTC=dt.timezone.utc
spec=importlib.util.spec_from_file_location("cfbd",pathlib.Path(__file__).with_name("ncaa-cfbd.py"))
C=importlib.util.module_from_spec(spec);spec.loader.exec_module(C)
VERSION="ncaa-fbs-unified-season-v1"

def read(name):
    try:
        v=json.loads((ROOT/name).read_text())
        return v if isinstance(v,dict) else {}
    except (OSError,ValueError):return {}

def fresh(v,version,year,now,days=2):
    t=C.stamp(v.get("generatedAt"))
    return bool(v.get("version")==version and v.get("season")==year and t and dt.timedelta(0)<=now-t<=dt.timedelta(days=days))

def identity(gid,g,year):
    k=C.stamp(g.get("kickoff"));a=g.get("awayId");h=g.get("homeId");s=g.get("scores")
    if not (isinstance(gid,str) and gid.isdigit() and isinstance(a,str) and a.isdigit() and isinstance(h,str) and h.isdigit() and a!=h and k and dt.datetime(year,7,1,tzinfo=UTC)<=k<dt.datetime(year+1,7,1,tzinfo=UTC)):return None
    if g.get("state")!="final" or not isinstance(s,list) or len(s)!=2 or not all(type(x) is int and x>=0 for x in s) or s[0]==s[1]:return None
    return C.final_fingerprint(gid,a,h,k,s)

def official_check(gid,g,f):
    if not f:return "missing"
    k=C.stamp(g.get("kickoff"))
    return "matched" if k and str(f.get("espnGameId"))==gid and f.get("date") in (k.date().isoformat(),(k.date()-dt.timedelta(days=1)).isoformat()) and f.get("scores")==g.get("scores") else "conflict"

def espn_check(gid,g,summary,now):
    header=summary.get("header") or {};comps=header.get("competitions") or []
    if str(header.get("id"))!=gid or len(comps)!=1:return "unresolved"
    c=comps[0];status=(c.get("status") or {}).get("type") or {}
    if str(c.get("id"))!=gid or status.get("completed") is not True or not str(status.get("name","")).startswith("STATUS_FINAL"):return "unresolved"
    k=C.stamp(c.get("date") or header.get("date"));expected=C.stamp(g.get("kickoff"))
    if not k or k>=now or not expected:return "unresolved"
    sides=c.get("competitors") or []
    if len(sides)!=2 or {x.get("homeAway") for x in sides}!={"away","home"}:return "unresolved"
    by={x["homeAway"]:x for x in sides}
    def score(x):
        v=x.get("score")
        if isinstance(v,dict):v=v.get("value",v.get("displayValue"))
        return int(v) if type(v) in (int,str) and str(v).isdigit() else None
    ids=[str((by[t].get("team") or {}).get("id")) for t in ("away","home")]
    scores=[score(by[t]) for t in ("away","home")]
    if None in scores:return "unresolved"
    return "matched" if k==expected and ids==[g.get("awayId"),g.get("homeId")] and scores==g.get("scores") else "conflict"

def probe(gid,g,now):
    try:
        url="https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event="+gid
        req=urllib.request.Request(url,headers={"User-Agent":"Currentscy-Picks/SeasonAudit"})
        with urllib.request.urlopen(req,timeout=12) as res:
            raw=res.read(4*1024*1024+1)
        if len(raw)>4*1024*1024:return "unresolved"
        return espn_check(gid,g,json.loads(raw),now)
    except Exception:return "unresolved"

def build(registry,calendar,official,cfbd,prior,year,now,fetch=None):
    members={t["teamId"]:t for t in registry.get("teams",[]) if isinstance(t,dict) and isinstance(t.get("teamId"),str)}
    membership_ok=registry.get("season")==year and registry.get("membershipCountVerified") is True and len(members)==registry.get("expectedCount")
    cal_ok=fresh(calendar,"ncaa-season-schedule-v1",year,now) and "schedules" not in calendar.get("errors",{})
    off_ok=fresh(official,"ncaa-official-season-finals-v1",year,now) and not any(k in official.get("errors",{}) for k in ("schedule","linescore"))
    cf_ok=fresh(cfbd,"ncaa-cfbd-season-reconciliation-v1",year,now) and cfbd.get("proofVersion")==1
    matches=set(cfbd.get("matchedFinalFingerprints",[])) if cf_ok else set()
    conflicts=set(cfbd.get("conflictingFinalFingerprints",[])) if cf_ok else set()
    bad_ids=set(cfbd.get("conflictingSourceGameIds",[])) if cf_ok else set()
    cache=prior.get("espnChecks",{}) if prior.get("season")==year else {}
    checks={};games={};todo=[]
    teams={tid:{"school":v.get("school"),"conference":v.get("conference"),"gameIds":[],"finals":0,"corroboratedFinals":0,"officialFinals":0,"unresolvedFinalIds":[],"conflictIds":[]} for tid,v in members.items()}
    for gid,g in (calendar.get("games",{}) if cal_ok else {}).items():
        a,h=g.get("awayId"),g.get("homeId")
        if not any(t in members for t in (a,h)):continue
        row={k:g.get(k) for k in ("awayId","homeId","kickoff","state","scores","playEvidence")}
        if g.get("state")=="final":
            fp=identity(gid,g,year)
            if not fp or C.stamp(g["kickoff"])>=now:
                row["verification"]="invalid";row["sources"]={};games[gid]=row;continue
            off=official_check(gid,g,official.get("games",{}).get(gid)) if off_ok else "unavailable"
            cf="conflict" if fp in conflicts or gid in bad_ids else "matched" if fp in matches else "missing" if cf_ok else "unavailable"
            row["sources"]={"sportsdataverse":"final","ncaaOfficial":off,"cfbd":cf,"espnDirect":"not_checked"}
            cached=cache.get(fp,{})
            age=C.stamp(cached.get("checkedAt")) if isinstance(cached,dict) else None
            if age and dt.timedelta(0)<=now-age<=dt.timedelta(days=7) and cached.get("status") in ("matched","conflict"):
                checks[fp]=cached;row["sources"]["espnDirect"]=cached["status"]
            elif off!="matched" and fetch is not None:
                todo.append((gid,g,fp))
        games[gid]=row
    # Bound new calls; successful checks are reused only with unchanged identities.
    def task(item):
        gid,g,fp=item
        return gid,fp,fetch(gid,g,now)
    if todo:
        with ThreadPoolExecutor(max_workers=6) as pool:
            for gid,fp,status in pool.map(task,todo[:60]):
                games[gid]["sources"]["espnDirect"]=status
                checks[fp]={"status":status,"checkedAt":now.isoformat()}
    counts={"finals":0,"officialMatched":0,"cfbdMatched":0,"espnDirectMatched":0,"corroborated":0,"officialOrCfbd":0,"unresolved":0,"conflict":0}
    for gid,g in games.items():
        final=g.get("state")=="final";src=g.get("sources",{})
        if final:
            counts["finals"]+=1
            for k,name in (("ncaaOfficial","officialMatched"),("cfbd","cfbdMatched"),("espnDirect","espnDirectMatched")):counts[name]+=int(src.get(k)=="matched")
            conflict="conflict" in src.values()
            official_or_cfbd=not conflict and (src.get("ncaaOfficial")=="matched" or src.get("cfbd")=="matched")
            corroborated=not conflict and (official_or_cfbd or src.get("espnDirect")=="matched")
            g["verification"]="conflict" if conflict else "official_or_cfbd" if official_or_cfbd else "espn_same_upstream" if corroborated else "unresolved"
            counts["corroborated"]+=int(corroborated);counts["officialOrCfbd"]+=int(official_or_cfbd)
            counts["conflict"]+=int(conflict);counts["unresolved"]+=int(not conflict and not corroborated)
        for tid in (g["awayId"],g["homeId"]):
            if tid not in teams:continue
            t=teams[tid];t["gameIds"].append(gid)
            if final:
                t["finals"]+=1;t["corroboratedFinals"]+=int(corroborated);t["officialFinals"]+=int(src.get("ncaaOfficial")=="matched" and not conflict)
                if conflict:t["conflictIds"].append(gid)
                elif not corroborated:t["unresolvedFinalIds"].append(gid)
    return {"version":VERSION,"season":year,"generatedAt":now.isoformat(),"membershipVerified":membership_ok,
            "sources":{"calendar":bool(cal_ok),"official":bool(off_ok),"cfbd":bool(cf_ok)},
            "coverage":{**counts,"teams":len(teams),"teamsWithSchedule":sum(bool(t["gameIds"]) for t in teams.values()),"scheduleGames":len(games),"espnProbes":min(len(todo),60)},
            "games":games,"teams":teams,"espnChecks":checks,
            "scope":"One ESPN event ID per season game. ESPN direct and SportsDataverse share upstream; CFBD upstream independence is not established. Conflicts excluded from corroborated counts. Coverage is observed, not an independent complete schedule guarantee."}

def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    result=build(read("fbs-registry.json"),read("season-schedule.json"),read("season-official-finals.json"),read("season-cfbd-reconciliation.json"),read("fbs-unified-season.json"),year,now,probe)
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"fbs-unified-season.json").write_text(json.dumps(result,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({k:v for k,v in result.items() if k not in ("games","teams","espnChecks")}))

class Tests(unittest.TestCase):
    def test_provenance(self):
        now=dt.datetime(2026,12,14,tzinfo=UTC)
        def env(v,**kw):return {"version":v,"season":2026,"generatedAt":now.isoformat(),**kw}
        r=env("registry",membershipCountVerified=True,expectedCount=1,teams=[{"teamId":"1","school":"A"}])
        g={"awayId":"1","homeId":"2","kickoff":"2026-09-01T18:00:00Z","state":"final","scores":[21,10],"playEvidence":True}
        cal=env("ncaa-season-schedule-v1",games={"10":g,"11":g})
        off=env("ncaa-official-season-finals-v1",games={"10":{"espnGameId":"10","date":"2026-09-01","scores":[21,10]}})
        cf=env("ncaa-cfbd-season-reconciliation-v1",proofVersion=1,matchedFinalFingerprints=[identity("11",g,2026)])
        v=build(r,cal,off,cf,{},2026,now,lambda *a:"matched")
        self.assertEqual(v["coverage"]["corroborated"],2)
        self.assertEqual(v["coverage"]["officialOrCfbd"],2)
        self.assertEqual(v["coverage"]["teams"],1)
        self.assertEqual(v["coverage"]["espnProbes"],1)
        z=build(r,cal,off,{},v,2026,now)
        self.assertEqual(z["games"]["11"]["verification"],"espn_same_upstream")
        cf["conflictingFinalFingerprints"]=[identity("11",g,2026)]
        z=build(r,cal,off,cf,v,2026,now)
        self.assertEqual(z["coverage"]["conflict"],1)
        self.assertEqual(z["coverage"]["corroborated"],1)
    def test_espn_identity(self):
        now=dt.datetime(2026,12,14,tzinfo=UTC)
        g={"awayId":"1","homeId":"2","kickoff":"2026-09-01T18:00:00Z","scores":[21,10]}
        c={"id":"10","date":g["kickoff"],"status":{"type":{"completed":True,"name":"STATUS_FINAL"}},"competitors":[{"homeAway":s,"team":{"id":i},"score":n} for s,i,n in [("away","1","21"),("home","2","10")]]}
        data={"header":{"id":"10","competitions":[c]}}
        self.assertEqual(espn_check("10",g,data,now),"matched")
        c["competitors"][0]["score"]="20"
        self.assertEqual(espn_check("10",g,data,now),"conflict")

if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
