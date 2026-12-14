#!/usr/bin/env python3
"""Compact, verified historical CBBD rotation evidence; never modifies production forecasts."""
import datetime as dt, importlib.util, json, math, os, re
from pathlib import Path
from collections import Counter,defaultdict
from urllib.parse import urlencode
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/"research-ledger/ncaab/rotations.json"
BASE="https://api.collegebasketballdata.com"; UTC=dt.timezone.utc
spec=importlib.util.spec_from_file_location("entitlement",Path(__file__).with_name("ncaab-provider-entitlement.py"))
api=importlib.util.module_from_spec(spec);spec.loader.exec_module(api)
def stamp(x):
    try:
        v=dt.datetime.fromisoformat(str(x).replace("Z","+00:00"))
        return v.timestamp() if v.tzinfo else None
    except (ValueError,TypeError,OverflowError):return None
def iso(t):return dt.datetime.fromtimestamp(t,UTC).isoformat()
def ident(x):return str(x) if isinstance(x,(int,str)) and not isinstance(x,bool) and str(x).isdigit() and int(x)>0 else None
def num(x,a,b):return float(x) if isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x) and a<=x<=b else None
def norm(x):return re.sub(r"[^a-z0-9]","",str(x or "").lower())
def read(p,d):
    try:return json.loads(p.read_text())
    except (OSError,ValueError):return d
def match(g,r,teams,now):
    t=stamp(g.get("startDate"));seen=stamp(r.get("observedAt"));sid=ident(g.get("sourceId"));gid=ident(g.get("id"))
    if not sid or not gid or g.get("status")!="final" or g.get("startTimeTbd") is not False or t is None or seen is None or not t<seen<=now or t>now-4*3600:return None
    if r.get("id")!="ncaab:"+sid or r.get("sport")!="ncaab" or not str(r.get("source","")).startswith("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard") or r.get("start")!=round(t*1000):return None
    a,h=g.get("awayPoints"),g.get("homePoints")
    if num(a,0,250) is None or num(h,0,250) is None or a==h or str(r.get("outcome"))!=("0" if a>h else "1"):return None
    ids=r.get("ids",[])
    if len(ids)!=2 or not all(ident(x) for x in ids) or ids[0]==ids[1]:return None
    pair={}
    for i,side in enumerate(("away","home")):
        native=ident(g.get(side+"TeamId"));name=norm(g.get(side+"Team"))
        if not native or not name or name not in {norm(x) for x in teams.get(ids[i],{}).get("aliases",[])}:return None
        pair[side]={"teamId":ids[i],"nativeId":native}
    if pair["away"]["nativeId"]==pair["home"]["nativeId"]:return None
    return {"gameId":sid,"nativeGameId":gid,"kickoff":iso(t),"finalObservedAt":r["observedAt"],"sides":pair}
def clock(x):
    if not isinstance(x,dict):return None
    p=x.get("period")
    if not isinstance(p,int) or isinstance(p,bool) or not 1<=p<=12:return None
    s=num(x.get("secondsRemaining"),0,1200 if p<=2 else 300)
    if s is None:return None
    return (p-1)*1200+1200-s if p<=2 else 2400+(p-2)*300-s
def summarize(f,lineups,subs):
    out={}
    for side,v in f["sides"].items():
        native=v["nativeId"];other=f["sides"]["home" if side=="away" else "away"]["nativeId"];units={};bad=set()
        for x in lineups:
            if ident(x.get("teamId"))!=native:continue
            a=x.get("athletes");secs=num(x.get("totalSeconds"),1,5400)
            if not isinstance(a,list) or len(a)!=5 or not all(isinstance(z,dict) and ident(z.get("id")) and isinstance(z.get("name"),str) and z["name"].strip() for z in a) or secs is None:continue
            ids=tuple(sorted(ident(z["id"]) for z in a))
            if len(set(ids))!=5:continue
            if ids in units:bad.add(ids);continue
            s=x.get("teamStats") or {};o=x.get("opponentStats") or {}
            ps,op,pts,opt=num(s.get("possessions"),0,200),num(o.get("possessions"),0,200),num(s.get("points"),0,250),num(o.get("points"),0,250)
            if None in (ps,op,pts,opt):continue
            units[ids]={"players":sorted([{"id":ident(z["id"]),"name":z["name"][:100]} for z in a],key=lambda z:z["id"]),"seconds":secs,"possessions":ps,"oppPossessions":op,"points":pts,"oppPoints":opt}
        for k in bad:units.pop(k,None)
        stints=defaultdict(set);names={}
        for x in subs:
            if ident(x.get("gameId"))!=f["nativeGameId"] or stamp(x.get("startDate"))!=stamp(f["kickoff"]) or ident(x.get("teamId"))!=native or ident(x.get("opponentId"))!=other:continue
            aid=ident(x.get("athleteId"));a,b=clock(x.get("subIn")),clock(x.get("subOut"))
            if not aid or a is None or b is None or not 0<=a<b<=5400:continue
            stints[aid].add((a,b));names[aid]=str(x.get("athlete") or aid)[:100]
        players=[]
        for aid,ss in stints.items():
            ss=sorted(ss)
            if any(x[1]>y[0] for x,y in zip(ss,ss[1:])):continue
            players.append({"id":aid,"name":names[aid],"seconds":sum(b-a for a,b in ss),"stints":len(ss)})
        total=sum(x["seconds"] for x in units.values())
        if not 0<total<=5400:units={};total=0
        out[side]={**v,"lineupSeconds":total,"lineups":sorted(units.values(),key=lambda x:-x["seconds"]),"players":sorted(players,key=lambda x:-x["seconds"])}
    return out
def main():
    now=dt.datetime.now(UTC).timestamp();today=dt.datetime.now(UTC);season=today.year+(today.month>=7)
    key=os.environ.get("CFBD_API_KEY") or os.environ.get("CBBD_API_KEY")
    old=read(OUT,{});records={k:v for k,v in old.get("games",{}).items() if (stamp(v.get("kickoff")) or 0)>now-30*86400}
    out={"version":"ncaab-cbbd-rotations-v1","generatedAt":iso(now),"source":BASE,"productionChanged":False,"games":records,"health":{"requests":0,"matched":0,"added":0,"failures":{}}};health=out["health"]
    def get(path):
        health["requests"]+=1;state,d=api.probe(BASE+path,key,"Authorization",bearer=True)
        if state.get("status")!="verified_payload":health["failures"][state.get("status","unknown")]=health["failures"].get(state.get("status","unknown"),0)+1
        return d or []
    r=read(ROOT/"research-ledger/stabilization/results/ncaab.json",[])
    lookup={x["id"].split(":")[-1]:x for x in r if isinstance(x,dict) and isinstance(x.get("id"),str)}
    teams=read(ROOT/"research-ledger/ncaab/keyless-foundation.json",{}).get("teams",{})
    upcoming=read(ROOT/"research-ledger/unified-events.json",{}).get("events",[])
    targets={str(t.get("sourceTeamId")) for e in upcoming if e.get("sport") in ("ncaa-basketball","ncaab") and not e.get("completed") and now<(stamp(e.get("scheduledStart")) or 0)<now+7*86400 for t in e.get("teams",[])}
    games=get("/games?"+urlencode({"season":season,"status":"final","startDateRange":iso(now-21*86400),"endDateRange":iso(now-4*3600)})) if key else []
    if not key:health["failures"]["secret_missing"]=1
    matches=[]
    for g in games:
        f=match(g,lookup.get(str(g.get("sourceId")),{}),teams,now)
        if f:matches.append(f)
    counts=Counter(x["teamId"] for f in records.values() for x in f.get("sides",{}).values() if x.get("lineups"))
    health["matched"]=len(matches);health["targetTeams"]=len(targets)
    remaining=[f for f in matches if f["gameId"] not in records and any(x["teamId"] in targets for x in f["sides"].values())]
    for _ in range(min(20,len(remaining))):
        remaining.sort(key=lambda f:(sum(max(0,5-counts[x["teamId"]]) for x in f["sides"].values() if x["teamId"] in targets),stamp(f["kickoff"])),reverse=True)
        f=remaining.pop(0);gid=f["nativeGameId"]
        lineups=get("/lineups/game/"+gid);subs=get("/substitutions/game/"+gid)
        if not lineups or not subs:continue
        sides=summarize(f,lineups,subs)
        if not all(x["lineups"] and x["players"] for x in sides.values()):continue
        records[f["gameId"]]={**f,"sides":sides,"observedAt":iso(dt.datetime.now(UTC).timestamp())};health["added"]+=1;counts.update(x["teamId"] for x in sides.values())
    health["targetTeamsWithSamples"]=sum(counts[t]>0 for t in targets);out["generatedAt"]=iso(dt.datetime.now(UTC).timestamp())
    OUT.parent.mkdir(parents=True,exist_ok=True);tmp=OUT.with_suffix(".tmp");tmp.write_text(json.dumps(out,separators=(",",":"),allow_nan=False)+"\n");tmp.replace(OUT);print(json.dumps(health))
if __name__=="__main__":main()
