"""Current-season SDV CFB adapter; download public season assets once per refresh.
Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; underlying ESPN.
Publish only compact derived per-game aggregates, no raw plays or betting lines.
"""
import datetime as dt, json, math, pathlib, tempfile, urllib.request, sys
from collections import defaultdict
UTC=dt.timezone.utc
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
CREDIT="Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; ESPN-derived"
VERSION="ncaa-sdv-v1"
def stamp(x):
    try:
        t=dt.datetime.fromisoformat(str(x).replace("Z","+00:00"))
        return t if t.tzinfo is not None else None
    except (ValueError,TypeError): return None
def ident(x):
    if x is None or isinstance(x,bool): return None
    try:
        i=int(x)
        return str(i) if i>0 and (isinstance(x,str) and str(i)==x.strip() or not isinstance(x,str) and i==x) else None
    except (ValueError,TypeError,OverflowError): return None
def finite(x): return isinstance(x,(float,int)) and not isinstance(x,bool) and math.isfinite(x)
def download(tag,name,cols,tmp,optional=()):
    import pyarrow.parquet as pq
    url=BASE+tag+"/"+name
    p=pathlib.Path(tmp)/name
    req=urllib.request.Request(url,headers={"User-Agent":"Currentscy-Picks-SDV/1.0"})
    with urllib.request.urlopen(req,timeout=70) as r,p.open("wb") as out:
        n=0
        while True:
            block=r.read(1024*1024)
            if not block: break
            n+=len(block)
            if n>100*1024*1024: raise ValueError("asset exceeds 100 MiB limit")
            out.write(block)
    pf=pq.ParquetFile(p)
    names=set(pf.schema_arrow.names)
    missing=set(cols)-names
    if missing: raise ValueError("missing columns "+str(sorted(missing)))
    selected=cols+[x for x in optional if x in names and x not in cols]
    return pf.read(columns=selected).to_pylist(),{"url":url,"bytes":n,"rows":pf.metadata.num_rows,"columns":selected}
def compile_games(schedules,plays,season,now,participants=(),rosters=()):
    cutoff=dt.datetime(season,7,1,tzinfo=UTC); games={}; bad=set()
    for r in schedules:
        g,a,h=map(ident,(r.get("game_id"),r.get("away_id"),r.get("home_id")))
        k=stamp(r.get("game_date")); scores=[r.get("away_score"),r.get("home_score")]
        if not g or not a or not h or a==h or r.get("season")!=season or not k or not cutoff<=k<now or r.get("status_type_completed") is not True or not str(r.get("status_type_name","")).startswith("STATUS_FINAL") or not all(isinstance(x,int) and not isinstance(x,bool) and x>=0 for x in scores): continue
        v={"kickoff":k.isoformat(),"awayId":a,"homeId":h,"scores":scores}
        if g in games and games[g]!=v: bad.add(g)
        games[g]=v
    for g in bad: games.pop(g,None)
    # Match participant IDs using exact per-game play ID representation; conflicts
    # or ambiguous numeric IDs are excluded, not rounded into a different athlete.
    participant={}; pb=set()
    for r in participants:
        g=ident(r.get("game_id")); pid=ident(r.get("play_id"))
        if g not in games or not pid: continue
        key=(g,pid); v=tuple(ident(r.get(x)) for x in ("passer_player_id","rusher_player_id","receiver_player_id"))
        if key in participant and participant[key]!=v: pb.add(key)
        participant[key]=v
    for k in pb: participant.pop(k,None)
    roster={}; rb=set()
    for r in rosters:
        g,t,a=map(ident,(r.get("game_id"),r.get("team_id"),r.get("athlete_id")))
        if g not in games or t not in (games[g]["awayId"],games[g]["homeId"]) or not a: continue
        pos=r.get("position_abbreviation") or r.get("position_abbr") or r.get("position") or None
        if not isinstance(pos,str) or pos.upper() not in ("QB","RB","HB","FB","WR","TE"): continue
        key=(g,t,a); pos=pos.upper()
        if key in roster and roster[key]!=pos: rb.add(key)
        roster[key]=pos
    for k in rb: roster.pop(k,None)
    unique={}; conflict=set(); pass_yards={}; pass_yard_conflicts=set()
    for r in plays:
        g=ident(r.get("game_id")); i=ident(r.get("game_play_number")); t=ident(r.get("start.pos_team.id")); d=ident(r.get("start.def_pos_team.id"))
        if g not in games or not i or r.get("season")!=season or {t,d}!={games[g]["awayId"],games[g]["homeId"]}: continue
        if r.get("scrimmage_play") is not True or r.get("penalty_no_play") is not False or r.get("isPenalty") is not False: continue
        e=r.get("EPA"); p=r.get("pass") is True; rush=r.get("rush") is True
        if not finite(e) or abs(e)>15 or p==rush: continue
        key=(g,i); v=(t,e,p,rush,r.get("sack") is True,r.get("yds_rushed"),ident(r.get("id")),r.get("target") is True,r.get("start.down"),r.get("start.distance"),r.get("start.yardsToEndzone"),r.get("period.number"),r.get("start.pos_score_diff"),r.get("start.pos_team_score"),r.get("start.def_pos_team_score"))
        if key in unique and unique[key]!=v: conflict.add(key)
        unique[key]=v
        # ESPN credited net play yardage; optional, independent of baseline deduplication.
        y=r.get("statYardage")
        if p and finite(y) and -100<=y<=100:
            if key in pass_yards and pass_yards[key]!=y:pass_yard_conflicts.add(key)
            pass_yards[key]=y
    # numeric ESPN play IDs may be rounded upstream; collision => no player assignment.
    ids=defaultdict(int)
    for (g,i),v in unique.items():
        if v[6]: ids[(g,v[6])]+=1
    teams=defaultdict(lambda:defaultdict(lambda:{"n":0,"epa":0.0,"success":0,"passN":0,"passEpa":0.0,"rushN":0,"rushEpa":0.0,"sacks":0,"passYardsN":0,"explosivePass":0,"explosiveRush":0,"rushYardsN":0,"stuffedRush":0,"shortRushN":0,"shortRushSuccess":0,"thirdN":0,"thirdSuccess":0,"scoreStates":defaultdict(lambda:{"n":0,"epa":0.0,"passN":0,"passEpa":0.0,"rushN":0,"rushEpa":0.0}),"passContexts":defaultdict(lambda:{"n":0,"epa":0.0,"passN":0,"passEpa":0.0}),"players":defaultdict(lambda:{"passN":0,"rushN":0,"targetN":0,"epaPass":0.0,"epaRush":0.0,"epaTarget":0.0})}))
    for (g,i),v in unique.items():
        if (g,i) in conflict: continue
        t,e,p,rush,sack,y,pid,target,down,distance,yte,period,margin,own_score,opp_score=v; x=teams[g][t]
        x["n"]+=1;x["epa"]+=e;x["success"]+=int(e>0)
        # Use only pre-play possession-relative scores; no final-score leakage.
        if finite(margin) and margin==int(margin) and abs(margin)<=100 and period in (1,2,3):
            scores_ok=not (finite(own_score) and finite(opp_score)) or margin==own_score-opp_score
            if scores_ok:
                state="close" if abs(margin)<=7 else "lead" if margin>=8 else "trail"
                key=("early" if period in (1,2) else "third")+state.capitalize()
                z=x["scoreStates"][key];z["n"]+=1;z["epa"]+=e
                if p:z["passN"]+=1;z["passEpa"]+=e
                if rush:z["rushN"]+=1;z["rushEpa"]+=e
        # Mutually exclusive down-distance contexts; red zone is a separate candidate.
        # No claim of actual routes, motion or formation based on these splits.
        contexts=[]
        if down in (1,2,3,4) and finite(distance) and 0<distance<=99:
            contexts.append("passingDown" if (down==2 and distance>=8) or (down in (3,4) and distance>=5) else "standardDown")
        if finite(yte) and 0<yte<=100:
            contexts.append("redZone" if yte<=20 else "openField")
        for ctx in contexts:
            z=x["passContexts"][ctx];z["n"]+=1;z["epa"]+=e
            if p:z["passN"]+=1;z["passEpa"]+=e
        if p:
            x["passN"]+=1;x["passEpa"]+=e;x["sacks"]+=int(sack)
            if (g,i) in pass_yards and (g,i) not in pass_yard_conflicts:
                x["passYardsN"]+=1;x["explosivePass"]+=int(not sack and pass_yards[(g,i)]>=20)
        if rush:
            x["rushN"]+=1;x["rushEpa"]+=e
            if finite(y):
                x["rushYardsN"]+=1;x["explosiveRush"]+=int(y>=10);x["stuffedRush"]+=int(y<=0)
                if down in (3,4) and finite(distance) and 0<distance<=2:
                    x["shortRushN"]+=1;x["shortRushSuccess"]+=int(y>=distance)
        if down==3: x["thirdN"]+=1;x["thirdSuccess"]+=int(e>0)
        pp=participant.get((g,pid)) if pid and ids[(g,pid)]==1 else None
        if pp:
            for a,ok,n,k in [(pp[0],p,"passN","epaPass"),(pp[1],rush,"rushN","epaRush"),(pp[2],p and target,"targetN","epaTarget")]:
                if a and ok:
                    # role attribution comes from participant table; no name joins.
                    z=x["players"][a];z[n]+=1;z[k]+=e
    out={}
    for g,game in games.items():
        t=teams.get(g,{})
        if set(t)!={game["awayId"],game["homeId"]} or any(x["n"]<20 for x in t.values()): continue
        for tid,x in t.items():
            for aid,z in x["players"].items():
                z["position"]=roster.get((g,tid,aid))
                for k in ("epaPass","epaRush","epaTarget"): z[k]=round(z[k],4)
            x["players"]=dict(x["players"])
            x["scoreStates"]={key:{**v,**{k:round(v[k],4) for k in ("epa","passEpa","rushEpa")}} for key,v in x["scoreStates"].items()}
            x["passContexts"]={key:{**v,"epa":round(v["epa"],4),"passEpa":round(v["passEpa"],4)} for key,v in x["passContexts"].items()}
            for k in ("epa","passEpa","rushEpa"): x[k]=round(x[k],4)
        out[g]={**game,"teams":dict(t)}
    return out,{"scheduleFinals":len(games),"qualifiedGames":len(out),"playRows":len(plays),"conflictingPlays":len(conflict),"participantRows":len(participants),"rosterRows":len(rosters),"attributedPlayers":sum(len(x["players"]) for g in out.values() for x in g["teams"].values())}
def season_schedule(schedules,season,now,qualified):
    """Compact season calendar, independent of play-by-play availability."""
    start=dt.datetime(season,7,1,tzinfo=UTC); end=dt.datetime(season+1,7,1,tzinfo=UTC)
    games={}; conflicts=set(); invalid=0
    for r in schedules:
        if r.get("season")!=season:continue
        g,a,h=map(ident,(r.get("game_id"),r.get("away_id"),r.get("home_id")))
        k=stamp(r.get("game_date"))
        if not g or not a or not h or a==h or not k or not start<=k<end:
            invalid+=1;continue
        status=str(r.get("status_type_name") or "").upper()
        scores=[r.get("away_score"),r.get("home_score")]
        final=(r.get("status_type_completed") is True and status.startswith("STATUS_FINAL")
               and k<now and all(type(x) is int and x>=0 for x in scores) and scores[0]!=scores[1])
        state=("final" if final else "cancelled" if "CANCEL" in status else
               "postponed" if "POSTPON" in status else "scheduled" if k>=now and r.get("status_type_completed") is False else "unresolved")
        q=qualified.get(g)
        match=bool(final and q and q["awayId"]==a and q["homeId"]==h and stamp(q["kickoff"])==k and q["scores"]==scores)
        value={"awayId":a,"homeId":h,"kickoff":k.isoformat(),"state":state,"status":status,
               "neutralSite":r.get("neutral_site") if type(r.get("neutral_site")) is bool else None,
               "scores":scores if final else None,"playEvidence":match}
        if match:
            keys=("n","epa","success","passN","passEpa","rushN","rushEpa","sacks","thirdN","thirdSuccess","passYardsN","explosivePass","rushYardsN","explosiveRush","stuffedRush","shortRushN","shortRushSuccess","scoreStates","passContexts")
            value["teams"]={tid:{key:q["teams"][tid][key] for key in keys} for tid in (a,h)}
        if g in games and games[g]!=value:conflicts.add(g)
        games[g]=value
    for g in conflicts:games.pop(g,None)
    return games,{"invalidRows":invalid,"conflictingGameIds":sorted(conflicts),"scheduleGames":len(games)}
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7);sources={}; errors={}
    dest=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa/sportsdataverse.json"
    with tempfile.TemporaryDirectory() as tmp:
        def load(key,tag,name,cols,optional=()):
            try:
                rows,meta=download(tag,name.format(year=year),cols,tmp,optional);sources[key]=meta;return rows
            except Exception as exc: errors[key]=str(exc)[:300];return []
        s=load("schedules","cfb_schedules","cfb_schedules_{year}.parquet",["game_id","season","start_date","away_id","home_id","away_points","home_points","completed","status"],["neutral_site"])
        s=[{**r,"game_date":r["start_date"],"away_score":r["away_points"],"home_score":r["home_points"],"status_type_completed":r["completed"],"status_type_name":r["status"]} for r in s]
        p=load("playByPlay","espn_cfb_pbp","play_by_play_{year}.parquet",["game_id","season","game_play_number","id","start.pos_team.id","start.def_pos_team.id","scrimmage_play","penalty_no_play","isPenalty","EPA","pass","rush","sack","yds_rushed","target","start.down"],["start.distance","start.yardsToEndzone","period.number","start.pos_score_diff","start.pos_team_score","start.def_pos_team_score","statYardage"])
        pp=load("participants","espn_cfb_play_participants","play_participants_{year}.parquet",["game_id","play_id","passer_player_id","rusher_player_id","receiver_player_id"])
        rr=load("rosters","espn_cfb_game_rosters","game_rosters_{year}.parquet",["game_id","team_id","athlete_id"],["position_abbreviation","position_abbr","position"])
        games,stats=compile_games(s,p,year,now,pp,rr)
    # Separate season workload archive; exact athlete/team/game roster joins.
    roster_members=defaultdict(set)
    for row in rr:
        gid,tid,aid=map(ident,(row.get("game_id"),row.get("team_id"),row.get("athlete_id")))
        if gid in games and tid in games[gid]["teams"] and aid:roster_members[(gid,tid)].add(aid)
    workload={}
    for gid,g in games.items():
        sides={}
        for tid,t in g["teams"].items():
            roster=roster_members[(gid,tid)]
            players={aid:{**v,"rosterMatched":aid in roster} for aid,v in t["players"].items()}
            sides[tid]={"rosterCount":len(roster),"passN":t["passN"],"rushN":t["rushN"],"players":players}
        workload[gid]={"kickoff":g["kickoff"],"awayId":g["awayId"],"homeId":g["homeId"],"scores":g["scores"],"state":"final","teams":sides}
    dest.parent.mkdir(parents=True,exist_ok=True)
    if workload and not any(k in errors for k in ("schedules","playByPlay","participants","rosters")):
        (dest.with_name("season-player-workload.json")).write_text(json.dumps({"version":"ncaa-season-player-workload-v1","season":year,"generatedAt":now.isoformat(),"credit":CREDIT,"games":workload},separators=(",",":"),allow_nan=False)+"\n")
    calendar,calendar_stats=season_schedule(s,year,now,games)
    season_out={"version":"ncaa-season-schedule-v1","season":year,"generatedAt":now.isoformat(),"credit":CREDIT,"errors":errors,"coverage":calendar_stats,"games":calendar}
    season_dest=dest.with_name("season-schedule.json")
    dest.parent.mkdir(parents=True,exist_ok=True)
    if calendar and "schedules" not in errors:season_dest.write_text(json.dumps(season_out,separators=(",",":"),allow_nan=False)+"\n")
    # Preserve the existing rolling production input; the season archive is separate.
    full_count=len(games)
    games={gid:g for gid,g in games.items() if stamp(g["kickoff"])>=now-dt.timedelta(days=56)}
    stats={**stats,"seasonQualifiedGames":full_count,"qualifiedGames":len(games),"scope":"rolling production; full-season compact evidence in season-schedule.json"}
    out={"version":VERSION,"generatedAt":dt.datetime.now(UTC).isoformat(),"season":year,"credit":CREDIT,"sources":sources,"errors":errors,"coverage":stats,"games":games}
    dest.parent.mkdir(parents=True,exist_ok=True)
    # On failed mandatory source retain an earlier snapshot; consumer enforces freshness.
    if games or not dest.exists(): dest.write_text(json.dumps(out,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({k:v for k,v in out.items() if k!="games"}))
if __name__=="__main__": main()
