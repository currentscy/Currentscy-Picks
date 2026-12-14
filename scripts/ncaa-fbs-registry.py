"""Phase 10.1: season-scoped FBS membership and per-program evidence audit.
Membership comes from CFBD /teams/fbs?year, never from fixtures.
No credentials, raw API responses, or changes to forecast scoring.
"""
import datetime as dt
import json
import os
import pathlib
import sys
import unittest
import importlib.util

ROOT=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa"
UTC=dt.timezone.utc
VERSION="ncaa-fbs-registry-v1"
# NCAA membership composition as of 2026-09-14: 136 active + 2 transitioning.
# Unknown future years require a new independent denominator; never assume 138.
EXPECTED={2026:138}
SOURCE="https://www.ncaa.org/about-us/membership-directory/membership-composition-and-sport-sponsorship/"
spec=importlib.util.spec_from_file_location("cfbd",pathlib.Path(__file__).with_name("ncaa-cfbd.py"))
CFBD=importlib.util.module_from_spec(spec);spec.loader.exec_module(CFBD)

def read(path):
    try:
        v=json.loads(path.read_text())
        return v if isinstance(v,dict) else {}
    except (OSError,ValueError):return {}

def normalize(rows):
    if not isinstance(rows,list):return {},["invalid_response"]
    by={}; errors=[]; names={}
    for row in rows:
        if not isinstance(row,dict):
            errors.append("invalid_row");continue
        tid=CFBD.ident(row.get("id")); name=row.get("school"); conf=row.get("conference")
        if not tid or not isinstance(name,str) or not name.strip() or row.get("classification") not in (None,"fbs"):
            errors.append("invalid_team");continue
        name=name.strip()
        value={"teamId":tid,"school":name,"conference":conf.strip() if isinstance(conf,str) and conf.strip() else None}
        if tid in by and by[tid]!=value:errors.append("conflicting_id:"+tid)
        if name.casefold() in names and names[name.casefold()]!=tid:errors.append("conflicting_school:"+name)
        names[name.casefold()]=tid;by[tid]=value
    return by,sorted(set(errors))

def audit(teams,sdv,season):
    # This is evidence presence, NOT full-season completeness or a prediction.
    counts={tid:set() for tid in teams}
    if sdv.get("season")==season and sdv.get("version")=="ncaa-sdv-v1" and isinstance(sdv.get("games"),dict):
        for gid,g in sdv["games"].items():
            if not isinstance(g,dict):continue
            sides=(g.get("awayId"),g.get("homeId"))
            if None in sides or sides[0]==sides[1]:continue
            for tid in sides:
                if tid in counts and isinstance(g.get("teams"),dict) and tid in g["teams"]:
                    counts[tid].add(gid)
    return [{"teamId":tid,"derivedGameCount":len(counts[tid]),"hasEvidence":bool(counts[tid])} for tid in sorted(teams,key=int)]

def build(rows,season,now,sdv,prior,status):
    expected=EXPECTED.get(season)
    teams,errors=normalize(rows)
    fresh=status=="ok" and bool(teams) and not errors and expected is not None and len(teams)==expected
    prior_teams=prior.get("teams",[])
    prior_valid=prior.get("season")==season and prior.get("membershipCountVerified") is True and isinstance(prior_teams,list) and len(prior_teams)==expected
    cached=False
    if not fresh and prior_valid:
        saved={x["teamId"]:x for x in prior_teams if isinstance(x,dict) and "teamId" in x}
        if len(saved)==expected:
            teams=saved;cached=True
    evidence=audit(teams,sdv,season)
    return {"version":VERSION,"season":season,"generatedAt":now.isoformat(),
            "membershipSource":"CollegeFootballData.com /teams/fbs?year","expectedCountSource":SOURCE,
            "expectedCount":expected,"observedCount":len(teams),"membershipCountVerified":fresh or cached,
            "freshMembershipVerified":fresh,"cachedMembership":cached,
            "membershipFetchedAt":now.isoformat() if fresh else prior.get("membershipFetchedAt") if cached else None,
            "attemptedAt":now.isoformat(),"sourceStatus":status,"validationErrors":errors,
            "teams":sorted(teams.values(),key=lambda t:int(t["teamId"])),
            "evidence":{"source":"SportsDataverse ESPN-derived snapshot; existing rolling window",
                        "generatedAt":sdv.get("generatedAt"),"teamsWithEvidence":sum(x["hasEvidence"] for x in evidence),
                        "missingTeamIds":[x["teamId"] for x in evidence if not x["hasEvidence"]],
                        "teams":evidence},
            "scope":"Membership count cross-check only; full-season schedule and independent identity verification are separate phases."}

def main():
    now=dt.datetime.now(UTC);season=now.year-(now.month<7)
    dest=ROOT/"fbs-registry.json";prior=read(dest);sdv=read(ROOT/"sportsdataverse.json")
    last=CFBD.stamp(prior.get("membershipFetchedAt"))
    if prior.get("season")==season and prior.get("membershipCountVerified") is True and last and dt.timedelta(0)<=now-last<dt.timedelta(days=7):
        result=build(None,season,now,sdv,prior,"cached")
        result["attemptedAt"]=prior.get("attemptedAt")
        result["validationErrors"]=[]
    else:
        key=os.environ.get("CFBD_API_KEY","").strip()
        rows,status=CFBD.request("/teams/fbs",{"year":season},key) if key else (None,"secret_missing")
        result=build(rows,season,now,sdv,prior,status)
    ROOT.mkdir(parents=True,exist_ok=True)
    dest.write_text(json.dumps(result,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({k:v for k,v in result.items() if k not in ("teams","evidence")}))
    if not result["freshMembershipVerified"] and not result["cachedMembership"]:
        print("FBS membership incomplete; do not claim full coverage.")

class RegistryTests(unittest.TestCase):
    def setUp(self):
        self.now=dt.datetime(2026,12,14,tzinfo=UTC)
        self.rows=[{"id":i,"school":"School "+str(i),"classification":"fbs","conference":"Independent"} for i in range(1,139)]
    def test_membership_and_missing_evidence(self):
        sdv={"season":2026,"version":"ncaa-sdv-v1","games":{"g":{"awayId":"1","homeId":"999","teams":{"1":{},"999":{}}}}}
        v=build(self.rows,2026,self.now,sdv,{},"ok")
        self.assertTrue(v["freshMembershipVerified"]);self.assertEqual(v["observedCount"],138)
        self.assertEqual(v["evidence"]["teamsWithEvidence"],1)
        self.assertNotIn("999",[x["teamId"] for x in v["teams"]])
    def test_partial_and_conflict(self):
        self.assertFalse(build(self.rows[:-1],2026,self.now,{},{},"ok")["membershipCountVerified"])
        self.assertFalse(build(self.rows+[{"id":1,"school":"Other"}],2026,self.now,{},{},"ok")["membershipCountVerified"])
    def test_cached_and_rollover(self):
        old=build(self.rows,2026,self.now,{},{},"ok")
        v=build(None,2026,self.now,{},old,"http_503")
        self.assertTrue(v["cachedMembership"]);self.assertFalse(v["freshMembershipVerified"])
        self.assertFalse(build(None,2027,self.now,{},old,"http_503")["membershipCountVerified"])
    def test_unknown_year_and_fcs(self):
        self.assertFalse(build(self.rows,2027,self.now,{},{},"ok")["membershipCountVerified"])
        self.assertFalse(build(self.rows[:-1]+[{"id":138,"school":"FCS","classification":"fcs"}],2026,self.now,{},{},"ok")["membershipCountVerified"])

if __name__=="__main__":
    if "--self-test" in sys.argv:unittest.main(argv=[sys.argv[0]])
    else:main()
