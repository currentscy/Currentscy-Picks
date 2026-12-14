"""CFBD server-side integration; publish only independently derived matchup edges.
No credentials, raw responses, bulk tables or account identity in public files.
"""
import datetime as dt, json, math, os, pathlib, urllib.request, urllib.parse, urllib.error, hashlib
from collections import defaultdict
UTC=dt.timezone.utc
VERSION="ncaa-cfbd-v1"
BASE="https://api.collegefootballdata.com"
ROOT=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa"
def stamp(x):
    try:
        t=dt.datetime.fromisoformat(str(x).replace("Z","+00:00"))
        return t if t.tzinfo else None
    except (ValueError,TypeError):return None
def ident(x):return str(x) if isinstance(x,int) and not isinstance(x,bool) and x>0 else None
def finite(x):return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)
def clamp(x):return max(-1,min(1,x))
def request(path,params,key):
    url=BASE+path+"?"+urllib.parse.urlencode(params)
    req=urllib.request.Request(url,headers={"Authorization":"Bearer "+key,"Accept":"application/json","User-Agent":"Currentscy-Picks/CFBD"})
    # Never print exception bodies, request headers, or response rows.
    try:
        with urllib.request.urlopen(req,timeout=45) as r:
            raw=r.read(32*1024*1024+1)
            if len(raw)>32*1024*1024: return None,"response_too_large"
            data=json.loads(raw)
            return (data,"ok") if isinstance(data,list) else (None,"unexpected_schema")
    except urllib.error.HTTPError as e:return None,"http_"+str(e.code)
    except Exception as e:return None,type(e).__name__
def derive(games,advanced,sdv,year,now):
    # Cross-source final identity, exact event, team IDs, kickoff, and score.
    verified=sdv.get("games",{}) if sdv.get("season")==year and sdv.get("version")=="ncaa-sdv-v1" and stamp(sdv.get("generatedAt")) and dt.timedelta(0)<=now-stamp(sdv["generatedAt"])<=dt.timedelta(days=7) else {}
    by={};bad=set();upcoming={}
    for r in games:
        if not isinstance(r,dict):continue
        g,a,h=map(ident,(r.get("id"),r.get("awayId"),r.get("homeId")));k=stamp(r.get("startDate"))
        if not g or not a or not h or a==h or r.get("season")!=year or not k or r.get("startTimeTBD") is True:continue
        if r.get("completed") is False and now<k<=now+dt.timedelta(days=8):
            v=(a,h,k)
            if g in upcoming and upcoming[g]!=v:bad.add(g)
            upcoming[g]=v
        if r.get("completed") is not True or not now-dt.timedelta(days=56)<=k<now:continue
        s=verified.get(g)
        if not s or stamp(s.get("kickoff"))!=k or s.get("awayId")!=a or s.get("homeId")!=h or s.get("scores")!=[r.get("awayPoints"),r.get("homePoints")]:continue
        if not all(isinstance(x,int) and not isinstance(x,bool) and x>=0 for x in s["scores"]):continue
        an,hn=r.get("awayTeam"),r.get("homeTeam")
        if not isinstance(an,str) or not isinstance(hn,str) or not an or not hn or an==hn:continue
        v=(a,h,k,an,hn,r.get("seasonType"),r.get("week"))
        if g in by and by[g]!=v:bad.add(g)
        by[g]=v
    for g in bad:by.pop(g,None);upcoming.pop(g,None)
    rows={};conflicts=set()
    for r in advanced:
        if not isinstance(r,dict):continue
        g=ident(r.get("gameId"));v=by.get(g)
        if not v or r.get("season")!=year or r.get("seasonType")!=v[5] or r.get("week")!=v[6]:continue
        a,h,k,an,hn,_,_=v
        if (r.get("team"),r.get("opponent"))==(an,hn):tid=a
        elif (r.get("team"),r.get("opponent"))==(hn,an):tid=h
        else:continue
        o,d=r.get("offense"),r.get("defense")
        if not isinstance(o,dict) or not isinstance(d,dict):continue
        def get(x):
            n,p,s=x.get("plays"),x.get("ppa"),x.get("successRate")
            if isinstance(n,int) and not isinstance(n,bool) and 20<=n<=150 and finite(p) and abs(p)<=5 and finite(s) and 0<=s<=1:
                ly,st=x.get("lineYards"),x.get("stuffRate")
                # The advanced endpoint does not expose matching rush counts.
                # Equal-weight game rates, not fabricated per-rush denominators.
                line=(ly,st) if finite(ly) and -5<=ly<=10 and finite(st) and 0<=st<=1 else None
                return (n,p,s,line)
        x,y=get(o),get(d)
        if not x or not y:continue
        key=(g,tid);z=(x,y)
        if key in rows and rows[key]!=z:conflicts.add(key)
        rows[key]=z
    for key in conflicts:rows.pop(key,None)
    histories=defaultdict(list);matched=0
    for g,(a,h,k,*_) in by.items():
        x,y=rows.get((g,a)),rows.get((g,h))
        if not x or not y:continue
        # Ensure offensive vs opposing defensive sample consistency.
        if abs(x[0][0]-y[1][0])>2 or abs(y[0][0]-x[1][0])>2:continue
        histories[a].append((k,g,x[0],x[1]));histories[h].append((k,g,y[0],y[1]));matched+=1
    fixtures={}
    for g,(a,h,k) in upcoming.items():
        def profile(t):
            xs=sorted(histories[t],reverse=True)[:5]
            if len(xs)<3:return None
            def avg(i,j):return sum(x[i][0]*x[i][j] for x in xs)/sum(x[i][0] for x in xs)
            if min(sum(x[2][0] for x in xs),sum(x[3][0] for x in xs))<100:return None
            line_rows=[x for x in xs if x[2][3] and x[3][3]]
            line=None
            if len(line_rows)>=3:
                def rate(j,k):return sum(x[j][3][k] for x in line_rows)/len(line_rows)
                line=(rate(2,0),rate(3,0),rate(2,1),rate(3,1))
            return (len(xs),[x[1] for x in xs],avg(2,1),avg(3,1),avg(2,2),avg(3,2),line)
        x,y=profile(a),profile(h)
        if not x or not y:continue
        # PPA and success are overlapping efficiency evidence. Fixed shared budget.
        ppa=clamp(((x[2]+y[3])-(y[2]+x[3]))/.8)
        success=clamp(((x[4]+y[5])-(y[4]+x[5]))/.25)
        edge=.75*ppa+.25*success
        line=None
        if x[6] and y[6]:
            a1,a2,a3,a4=x[6];b1,b2,b3,b4=y[6]
            line=.6*clamp(((a1+b2)-(b1+a2))/3)+.4*clamp(-((a3+b4)-(b3+a4))/.25)
        fixtures[g]={"awayId":a,"homeId":h,"kickoff":k.isoformat(),"sample":[x[0],y[0]],"historyIds":[x[1],y[1]],"edge":round(edge,6),**({"lineEdge":round(line,6)} if line is not None else {})}
    return fixtures,{"gameRows":len(games),"advancedRows":len(advanced),"matchedFinals":matched,"qualifiedFixtures":len(fixtures)}
def final_fingerprint(g,a,h,k,score):
    return hashlib.sha256(json.dumps([str(g),str(a),str(h),k.astimezone(UTC).isoformat(),score],separators=(",",":")).encode()).hexdigest()

def season_reconciliation(games,calendar,year,now):
    """Derived coverage only; no raw CFBD rows or bulk schedules published."""
    source=calendar.get("games",{}) if calendar.get("season")==year and calendar.get("version")=="ncaa-season-schedule-v1" else {}
    by={};conflicts=set()
    for r in games:
        if not isinstance(r,dict) or r.get("season")!=year:continue
        g,a,h=map(ident,(r.get("id"),r.get("awayId"),r.get("homeId")));k=stamp(r.get("startDate"))
        if not g or not a or not h or a==h or not k or not dt.datetime(year,7,1,tzinfo=UTC)<=k<dt.datetime(year+1,7,1,tzinfo=UTC):continue
        score=[r.get("awayPoints"),r.get("homePoints")]
        final=r.get("completed") is True and k<now and all(type(x) is int and x>=0 for x in score) and score[0]!=score[1]
        v=(a,h,k,final,score if final else None)
        if g in by and by[g]!=v:conflicts.add(g)
        by[g]=v
    counts=defaultdict(lambda:{"schedule":0,"finals":0,"matchedFinals":0,"missingSchedule":0,"missingFinal":0,"conflictingFinal":0,"missingGameIds":[]})
    matched_fingerprints=[]; conflicting_fingerprints=[]
    for g,(a,h,k,final,score) in by.items():
        if g in conflicts:continue
        x=source.get(g);same=bool(x and x.get("awayId")==a and x.get("homeId")==h and stamp(x.get("kickoff"))==k)
        match=bool(final and same and x.get("state")=="final" and x.get("scores")==score)
        if match:matched_fingerprints.append(final_fingerprint(g,a,h,k,score))
        elif final and x and x.get("state")=="final":
            xk=stamp(x.get("kickoff"));xs=x.get("scores")
            if xk and isinstance(xs,list):conflicting_fingerprints.append(final_fingerprint(g,x.get("awayId"),x.get("homeId"),xk,xs))
        for t in (a,h):
            c=counts[t];c["schedule"]+=1;c["finals"]+=int(final);c["matchedFinals"]+=int(match)
            if not same:c["missingSchedule"]+=1;c["missingGameIds"].append(g)
            if final and not match:
                if same and x.get("state")=="final":c["conflictingFinal"]+=1
                else:c["missingFinal"]+=1
    return {"version":"ncaa-cfbd-season-reconciliation-v1","season":year,"generatedAt":now.isoformat(),
            "calendarGeneratedAt":calendar.get("generatedAt"),"source":"CollegeFootballData.com; derived coverage counts",
            "proofVersion":1,"matchedFinalFingerprints":sorted(set(matched_fingerprints)),"conflictingFinalFingerprints":sorted(set(conflicting_fingerprints)),
            "conflictingSourceGameIds":sorted(conflicts),"teams":dict(counts)}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7)
    dest=ROOT/"cfbd-evidence.json";health=ROOT/"cfbd-health.json"
    ROOT.mkdir(parents=True,exist_ok=True)
    try:prior=json.loads(health.read_text())
    except Exception:prior={}
    # At most two calls per refresh, normally one refresh per 20h, even on pushes.
    last=stamp(prior.get("attemptedAt"))
    if last and dt.timedelta(0)<=now-last<dt.timedelta(hours=20) and prior.get("season")==year and prior.get("seasonProofRevision")==1:
        print("CFBD refresh skipped: recent attempt");return
    key=os.environ.get("CFBD_API_KEY","").strip()
    report={"version":VERSION,"season":year,"attemptedAt":now.isoformat(),"authenticated":False,"requests":0,"endpoints":{},"seasonProofRevision":1}
    def save():health.write_text(json.dumps(report,separators=(",",":"))+"\n");print(json.dumps(report))
    if not key:
        report["status"]="secret_missing";save();return
    games,status=request("/games",{"year":year,"seasonType":"both"},key)
    report["requests"]+=1;report["endpoints"]["games"]=status
    if games is None:report["status"]=status;save();return
    report["authenticated"]=True
    try:calendar=json.loads((ROOT/"season-schedule.json").read_text())
    except (OSError,ValueError):calendar={}
    if calendar.get("season")==year and calendar.get("games"):
        recon=season_reconciliation(games,calendar,year,now)
        (ROOT/"season-cfbd-reconciliation.json").write_text(json.dumps(recon,separators=(",",":"),allow_nan=False)+"\n")
    advanced,status=request("/stats/game/advanced",{"year":year,"seasonType":"both","excludeGarbageTime":"true"},key)
    report["requests"]+=1;report["endpoints"]["advancedGame"]=status
    if advanced is None:report["status"]=status;save();return
    try:sdv=json.loads((ROOT/"sportsdataverse.json").read_text())
    except Exception:sdv={}
    fixtures,coverage=derive(games,advanced,sdv,year,now)
    report["coverage"]=coverage;report["status"]="active_evidence" if fixtures else "no_qualified_fixtures"
    snapshot={"version":VERSION,"season":year,"generatedAt":dt.datetime.now(UTC).isoformat(),"source":"Data provided by CollegeFootballData.com; derived matchup efficiency evidence only","fixtures":fixtures}
    dest.write_text(json.dumps(snapshot,separators=(",",":"),allow_nan=False)+"\n");save()
if __name__=="__main__":main()
