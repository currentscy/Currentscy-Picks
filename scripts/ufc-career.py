#!/usr/bin/env python3
"""Read the openly published Fight Canon SQLite snapshot; never mix regional pace with UFC stats."""
import collections, datetime as dt, json, math, pathlib, re, sqlite3, sys, tempfile, urllib.request
from ufc_fighter_pipeline import upcoming_names, mirror_csv, normalized_name
SOURCE="https://github.com/Jadevit/fight-canon-db"
URL="https://github.com/Jadevit/fight-canon-db/releases/latest/download/canon.db"
OUT=pathlib.Path(__file__).resolve().parents[1]/"research-ledger"/"ufc"
def norm(s):
    return re.sub(r"[^a-z0-9]","",normalized_name(s or ""))
def method(s):
    s=(s or "").lower()
    return "ko" if re.match(r"^(?:ko|tko|knockout|technical knockout)\b",s) else "submission" if s.startswith("submission") else "decision" if "decision" in s else None
def summary(rows,rating,prior):
    recent=rows[-5:]; q=[r for r in recent if r["opponentPrior"]>=3]
    return {"record":{"wins":sum(r["result"]=="W" for r in rows),"losses":sum(r["result"]=="L" for r in rows),"draws":sum(r["result"]=="D" for r in rows),"noContests":sum(r["result"]=="NC" for r in rows)},"sample":len(rows),"ufcBouts":sum(r["promotion"]=="UFC" for r in rows),"lastFightDate":rows[-1]["date"] if rows else None,"rating":rating if prior else None,"ratingBouts":prior,"recent":{"n":len(recent),"wins":sum(r["result"]=="W" for r in recent)},"opponentQuality":{"n":len(q),"value":sum(r["opponentRating"] for r in q)/len(q) if q else None},"methods":{"koWins":sum(r["result"]=="W" and r["method"]=="ko" for r in rows),"submissionWins":sum(r["result"]=="W" and r["method"]=="submission" for r in rows),"decisionWins":sum(r["result"]=="W" and r["method"]=="decision" for r in rows),"decisionLosses":sum(r["result"]=="L" and r["method"]=="decision" for r in rows),"finishLosses":sum(r["result"]=="L" and r["method"] in ("ko","submission") for r in rows)},"promotions":dict(collections.Counter(r["promotion"] for r in rows)),"recentBouts":list(reversed(rows[-10:]))}
def collect(conn,names,roster,today):
    # Require exact UFCStats identity when the roster supplies it; no fuzzy match.
    wanted={norm(n):n for n in names}; ids=collections.defaultdict(set)
    for row in roster:
        n=norm(row.get("FIRST","")+" "+row.get("LAST",""))
        url=row.get("URL","")
        if n in wanted and re.fullmatch(r"https?://(?:www\.)?ufcstats\.com/fighter-details/[a-f0-9]+",url):ids[n].add(url.rsplit("/",1)[1])
    aliases=collections.defaultdict(set)
    for fid,source_id in conn.execute("SELECT fighter_id,source_id FROM fighter_aliases WHERE source='ufcstats'"):
        aliases[str(source_id).rsplit("/",1)[-1]].add(fid)
    selected={}
    for n,keys in ids.items():
        if len(keys)!=1:continue
        key=next(iter(keys)); matches=aliases[key]
        if len(matches)==1:selected[next(iter(matches))]=(wanted[n],"ufcstats:"+key)
    # Canonical two-participant pro results; UFC official bouts accepted when bout_type unclassified.
    query="""SELECT f.fight_id,e.date,e.promotion,f.method,a.fighter_id,b.fighter_id,a.result,b.result
    FROM fights f JOIN events e USING(event_id)
    JOIN fight_participants a ON a.fight_id=f.fight_id AND a.corner=0
    JOIN fight_participants b ON b.fight_id=f.fight_id AND b.corner=1
    WHERE e.date<? AND length(e.date)=10 AND a.fighter_id<>b.fighter_id
    AND (f.bout_type='pro' OR (e.promotion='UFC' AND f.bout_type IS NULL))
    AND coalesce(f.overturned,0)=0
    AND ((a.result='W' AND b.result='L') OR (a.result='L' AND b.result='W') OR (a.result='D' AND b.result='D') OR (a.result='NC' AND b.result='NC'))
    ORDER BY e.date,f.fight_id"""
    ratings=collections.defaultdict(lambda:1500.0); prior=collections.Counter(); histories=collections.defaultdict(list); replay=[]
    import itertools
    for date,group in itertools.groupby(conn.execute(query,(today,)),key=lambda x:x[1]):
        rows=list(group);deltas=collections.defaultdict(float);counts=collections.Counter()
        for fight,day,promo,m,a,b,ar,br in rows:
            if promo=="UFC" and ar in ("W","L") and min(len(histories[a]),len(histories[b]))>=5:
                sa=summary(histories[a],ratings[a],prior[a]);sb=summary(histories[b],ratings[b],prior[b])
                if min(sa["ufcBouts"],sb["ufcBouts"])<5:
                    # Features contain only history before this event day. Omit current bios.
                    replay.append({"date":day,"fighters":[sa,sb],"winner":0 if ar=="W" else 1})
            if ar not in ("W","L","D"):continue
            ra,rb=ratings[a],ratings[b];expect=1/(1+10**((rb-ra)/400))
            outcome=1 if ar=="W" else 0 if ar=="L" else .5
            delta=24*(outcome-expect);deltas[a]+=delta;deltas[b]-=delta;counts[a]+=1;counts[b]+=1
        for fight,day,promo,m,a,b,ar,br in rows:
            for own,other,result in [(a,b,ar),(b,a,br)]:
                histories[own].append({"fightId":fight,"date":day,"promotion":promo,"result":result,"method":method(m),"opponentId":other,"opponentRating":round(ratings[other],2),"opponentPrior":prior[other]})
        for fid,delta in deltas.items():ratings[fid]+=delta
        prior.update(counts)
    profiles=[]
    for fid,(name,identity) in selected.items():
        row=conn.execute("SELECT dob,height_in,reach_in,stance,sex FROM fighters WHERE fighter_id=?",(fid,)).fetchone()
        if not row:continue
        dob,height,reach,stance,sex=row
        s=summary(histories[fid],ratings[fid],prior[fid])
        if not s["sample"]:continue
        for bout in s["recentBouts"]:
            other=conn.execute("SELECT name FROM fighters WHERE fighter_id=?",(bout["opponentId"],)).fetchone()
            bout["opponent"]=other[0] if other else None
        profiles.append({"fighterId":identity,"canonId":fid,"name":name,"source":SOURCE,"bio":{"dob":dob,"heightIn":height,"reachIn":reach,"stance":stance,"sex":sex},**s})
    return profiles,replay
def main():
    now=dt.datetime.now(dt.timezone.utc); names=upcoming_names();roster=mirror_csv("ufc_fighter_details.csv")
    if not names:raise RuntimeError("No announced fighters")
    with tempfile.TemporaryDirectory() as td:
        path=pathlib.Path(td)/"canon.db"
        req=urllib.request.Request(URL,headers={"User-Agent":"CurrentscyResearch/1.0"})
        with urllib.request.urlopen(req,timeout=120) as src,path.open("wb") as dst:
            import shutil
            resolved=src.geturl()
            shutil.copyfileobj(src,dst)
        if path.stat().st_size<1024 or path.open("rb").read(16)!=b"SQLite format 3\x00":raise RuntimeError("Invalid database")
        with sqlite3.connect(f"file:{path}?mode=ro",uri=True) as conn:
            profiles,replay=collect(conn,names,roster,now.date().isoformat())
    if not profiles:raise RuntimeError("No exact identity matches; prior career snapshot retained")
    OUT.mkdir(parents=True,exist_ok=True)
    result={"observedAt":now.isoformat(),"source":SOURCE,"download":URL,"license":"MIT","fighterCount":len(profiles),"unmatchedNames":[n for n in names if norm(n) not in {norm(p["name"]) for p in profiles}],"fighters":profiles}
    tmp=OUT/"career.tmp";tmp.write_text(json.dumps(result,ensure_ascii=False)+"\n");tmp.replace(OUT/"career.json")
    # Workflow temp, not in the published ledger.
    pathlib.Path(sys.argv[1]).write_text(json.dumps(replay))
    print(json.dumps({"profiles":len(profiles),"replay":len(replay),"unmatched":result["unmatchedNames"]}))
if __name__=="__main__":main()
