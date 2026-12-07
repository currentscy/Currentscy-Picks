#!/usr/bin/env python3
"""UFC-only historical results from the existing Fight Canon snapshot.
Separate canonical IDs; never merge or imply ESPN fighter identity.
"""
import datetime as dt, json, pathlib, sqlite3, tempfile, urllib.request, shutil, collections
URL="https://github.com/Jadevit/fight-canon-db/releases/latest/download/canon.db"
SOURCE="https://github.com/Jadevit/fight-canon-db"
OUT=pathlib.Path(__file__).resolve().parents[1]/"research-ledger"/"ufc"
def recover(conn,today):
    end=dt.date.fromisoformat(today)
    start=end-dt.timedelta(days=1096)
    sql="""SELECT f.fight_id,e.event_id,e.date,a.fighter_id,b.fighter_id,a.result,b.result
       FROM fights f JOIN events e USING(event_id)
       JOIN fight_participants a ON a.fight_id=f.fight_id AND a.corner=0
       JOIN fight_participants b ON b.fight_id=f.fight_id AND b.corner=1
       WHERE e.promotion='UFC' AND e.date>=? AND e.date<?
         AND (f.bout_type='pro' OR f.bout_type IS NULL)
         AND coalesce(f.overturned,0)=0 AND a.fighter_id<>b.fighter_id
         AND ((a.result='W' AND b.result='L') OR (a.result='L' AND b.result='W'))
       ORDER BY e.date,f.fight_id"""
    rows={}; conflicts=set()
    for fight,event,date,a,b,ar,br in conn.execute(sql,(start.isoformat(),today)):
        if any(x is None for x in (fight,event,a,b)) or not date:continue
        try: day=dt.date.fromisoformat(date)
        except ValueError:continue
        if not start<=day<end:continue
        key=str(fight); row={"id":"canon:"+key,"eventId":str(event),"date":date,"ids":["canon:"+str(a),"canon:"+str(b)],"winner":0 if ar=="W" else 1}
        if key in rows and rows[key]!=row:conflicts.add(key)
        else:rows[key]=row
    data=sorted((row for key,row in rows.items() if key not in conflicts),key=lambda x:(x["date"],x["id"]))
    return {"start":start.isoformat(),"endExclusive":today,"rows":data,"conflicts":len(conflicts)}
def replay(rows):
    # Date-level embargo: every prediction uses only earlier event dates.
    import itertools
    rating=collections.defaultdict(lambda:1500.0); samples=collections.Counter()
    tests=[]
    for day,group in itertools.groupby(rows,key=lambda r:r["date"]):
        delta=collections.defaultdict(float); seen=collections.Counter()
        for r in group:
            a,b=r["ids"];p=1/(1+10**((rating[b]-rating[a])/400))
            if min(samples[a],samples[b])>=3 and abs(p-.5)>1e-9:
                tests.append({"date":day,"hit":int((0 if p>.5 else 1)==r["winner"])})
            change=24*((r["winner"]==0)-p);delta[a]+=change;delta[b]-=change;seen[a]+=1;seen[b]+=1
        for k,v in delta.items():rating[k]+=v
        samples.update(seen)
    cut=tests[len(tests)*2//3]["date"] if tests else None
    hold=[r for r in tests if cut and r["date"]>=cut]
    return {"tested":len(tests),"holdout":len(hold),"holdoutHits":sum(r["hit"] for r in hold),"holdoutAccuracy":sum(r["hit"] for r in hold)/len(hold) if hold else None,"active":False,"productionParity":False,"method":"Fixed Elo; prior dates only, reconstructed, not saved live predictions"}
def main():
    now=dt.datetime.now(dt.timezone.utc)
    with tempfile.TemporaryDirectory() as td:
        file=pathlib.Path(td)/"canon.db"
        req=urllib.request.Request(URL,headers={"User-Agent":"CurrentscyResearch/1.0"})
        with urllib.request.urlopen(req,timeout=120) as src,file.open("wb") as dst:
            resolved=src.geturl();shutil.copyfileobj(src,dst)
        with file.open("rb") as src:
            if src.read(16)!=b"SQLite format 3\x00":raise RuntimeError("Invalid database")
        with sqlite3.connect(f"file:{file}?mode=ro",uri=True) as conn:
            data=recover(conn,now.date().isoformat())
    rows=data.pop("rows")
    if not rows:raise RuntimeError("No eligible UFC archive results")
    # Do not infer provider independence from this mirror or completeness from observed event dates.
    report={"schemaVersion":1,"generatedAt":now.isoformat(),"source":SOURCE,"download":URL,"license":"MIT","identityNamespace":"fight-canon","calendarCompletenessVerified":False,"espnIdentityVerified":False,"productionChanged":False,**data,"decisiveBouts":len(rows),"observedEventDates":len({r["date"] for r in rows}),"observedEvents":len({r["eventId"] for r in rows}),"replay":replay(rows),"rows":rows}
    OUT.mkdir(parents=True,exist_ok=True)
    tmp=OUT/"historical-recovery.tmp";tmp.write_text(json.dumps(report,separators=(",",":"))+"\n");tmp.replace(OUT/"historical-recovery.json")
    print(json.dumps({k:v for k,v in report.items() if k!="rows"}))
if __name__=="__main__":main()
