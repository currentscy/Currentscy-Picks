"""NCAA-origin statistics through SportsDataverse's public CC BY releases.
Do not scrape NCAA, publish raw boxes, or assume NCAA IDs equal ESPN IDs.
"""
import datetime as dt, json, pathlib, re, tempfile, importlib.util
from collections import defaultdict
spec=importlib.util.spec_from_file_location("sdv",pathlib.Path(__file__).with_name("ncaa-sportsdataverse.py"))
S=importlib.util.module_from_spec(spec);spec.loader.exec_module(S)
UTC=S.UTC
VERSION="ncaa-official-stats-v1"
CREDIT="Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; stats.ncaa.org-derived"
def norm(v): return re.sub(r"[^a-z0-9]","",str(v or "").lower())
def pid(v):
    if v is None: return None
    x=str(v).strip()
    return x if x and x.lower() not in ("none","nan","null","na") else None
def integer(v):
    if v is None or isinstance(v,bool): return None
    m=re.fullmatch(r"-?\d+",str(v).strip())
    return int(m[0]) if m else None
def date(v):
    t=S.stamp(v)
    if t: return t.date().isoformat()
    for fmt in ("%Y-%m-%d","%m/%d/%Y","%m/%d/%y","%Y-%m-%d %H:%M:%S"):
        try: return dt.datetime.strptime(str(v),fmt).date().isoformat()
        except (TypeError,ValueError): pass
    return None
def position(v):
    return {"rb":"RB","runningback":"RB","hb":"RB","halfback":"RB","fb":"FB","fullback":"FB","qb":"QB","quarterback":"QB","wr":"WR","widereceiver":"WR","te":"TE","tightend":"TE"}.get(norm(v))
def ratio(v):
    m=re.fullmatch(r"(\d+)\s*[-/]\s*(\d+)",str(v or "").strip())
    if m and 0<=int(m[1])<=int(m[2])<=50 and int(m[2])>0:return [int(m[1]),int(m[2])]
    return None
def compile_stats(schedules,lines,teams,players,rosters,season,now):
    cutoff=dt.date(season,7,1).isoformat();today=now.date().isoformat()
    # Schedule rows provide the NCAA team-ID namespace. Resolve only reciprocal
    # completed W/L rows with matching scores and mapped ESPN event ID.
    contest=defaultdict(dict); bad=set()
    for r in schedules:
        c,g,t,o=map(pid,(r.get("contest_id"),r.get("espn_game_id"),r.get("team_id"),r.get("opponent_id")))
        day=date(r.get("date"));score,opp=integer(r.get("team_score")),integer(r.get("opponent_score"))
        if r.get("season")!=season or not c or not t or (o and t==o) or not day or not cutoff<=day<=today or score is None or opp is None or min(score,opp)<0 or score==opp:continue
        if norm(r.get("outcome")) not in (("w","win","won") if score>opp else ("l","loss","lost")):continue
        name=str(r.get("team_name") or "").strip()
        if not norm(name):continue
        v=(S.ident(g),o,day,score,opp,name)
        if t in contest[c] and contest[c][t]!=v:bad.add(c)
        contest[c][t]=v
    # Linescore side and final score are independent of schedule row order.
    final=defaultdict(dict); linebad=set()
    for r in lines:
        c,g=pid(r.get("contest_id")),S.ident(r.get("espn_game_id"));side=str(r.get("home_away") or "").lower();score=integer(r.get("final"));name=str(r.get("team") or "").strip()
        if r.get("season")!=season or not c or side not in ("home","away") or score is None or score<0 or not norm(name):continue
        v=(g,score,name,date(r.get("game_date")))
        if side in final[c] and final[c][side]!=v:linebad.add(c)
        final[c][side]=v
    games={}; cidmap={}; duplicates=set(); diagnostics=defaultdict(int)
    for c,rows in contest.items():
        diagnostics["scheduleContests"]+=1
        if c in bad or c in linebad or set(final[c])!={"home","away"}:
            diagnostics["missingOrConflictingLines"]+=1;continue
        aw,ho=final[c]["away"],final[c]["home"]
        if aw[1]==ho[1] or norm(aw[2])==norm(ho[2]):continue
        days={x[2] for x in rows.values()}
        if len(days)!=1:diagnostics["conflictingDates"]+=1;continue
        day=next(iter(days))
        if any(v[3] and abs((dt.date.fromisoformat(v[3])-dt.date.fromisoformat(day)).days)>1 for v in (aw,ho)):continue
        # The schedule ESPN mapping may be absent. Use the game-level linescore
        # mapping when present; never equate NCAA contest/team IDs with ESPN IDs.
        gids={v[0] for v in [aw,ho,*rows.values()] if v[0]}
        if len(gids)>1:diagnostics["conflictingEspnIds"]+=1;continue
        gid=next(iter(gids),None);g=gid or "ncaa:"+c
        sideids={}
        for side,(mapped,score,name,lday) in final[c].items():
            other=final[c]["home" if side=="away" else "away"][1]
            choices=[t for t,z in rows.items() if z[3]==score and z[4]==other and norm(z[5])==norm(name)]
            if len(choices)==1:sideids[side]=choices[0]
        # Schedule and linescore school labels can use different display names.
        # A mapped contest with two reciprocal NCAA team IDs, opposite W/L scores,
        # and unique final-score orientation provides an exact namespace join.
        # The consumer STILL checks both linescore school names and final scores
        # against the verified ESPN final; no fuzzy name matching is introduced.
        if len(rows)==2 and gid:
            a=[t for t,z in rows.items() if z[3]==aw[1] and z[4]==ho[1]]
            h=[t for t,z in rows.items() if z[3]==ho[1] and z[4]==aw[1]]
            if len(a)==len(h)==1 and a[0]!=h[0] and rows[a[0]][1]==h[0] and rows[h[0]][1]==a[0]:
                pair={"away":a[0],"home":h[0]}
                if any(pair[k]!=v for k,v in sideids.items()):
                    diagnostics["conflictingScheduleSide"]+=1;continue
                if len(sideids)<2:diagnostics["reciprocalScoreIdentity"]+=1
                sideids=pair
        # One-sided schedules still require the existing exact school alias.
        if not sideids:
            diagnostics["noExactScheduleSide"]+=1;continue
        if len(sideids)==2 and sideids["away"]==sideids["home"]:continue
        if g in games:duplicates.add(g);continue
        v={"contestId":c,"espnGameId":gid,"date":day,"sides":{s:{"ncaaTeamId":sideids.get(s),"name":z[2],"score":z[1],"stats":{},"runners":[]} for s,z in final[c].items()}}
        games[g]=v;cidmap[c]=g
        diagnostics["mappedEspn" if gid else "unmappedEspn"]+=1
    for g in duplicates:games.pop(g,None)
    # Preserve only explicit comparable whole-game values; don't sum quarters.
    metrics=defaultdict(dict); metricbad=set(); labels=defaultdict(int)
    for r in teams:
        c=pid(r.get("contest_id"));g=cidmap.get(c)
        if g not in games or r.get("season")!=season or (S.ident(r.get("espn_game_id")) and S.ident(r.get("espn_game_id"))!=games[g]["espnGameId"]):continue
        label=norm(r.get("stat"));period=norm(r.get("period"))
        labels[str(r.get("stat"))[:100]+" / "+str(r.get("period"))[:30]]+=1
        if period not in ("","total","totals","game","final","all","0"):continue
        key={"third down conversions":"third","3rd down conversions":"third","third down efficiency":"third","3rd down efficiency":"third"}
        if label not in set(map(norm,key)):continue
        for side in ("away","home"):
            if norm(r.get(side+"_team"))!=norm(games[g]["sides"][side]["name"]):continue
            v=ratio(r.get(side+"_value"))
            if v is None:continue
            k=(g,side,"third")
            if k in metrics and metrics[k]!=v:metricbad.add(k)
            metrics[k]=v
    for (g,side,k),v in metrics.items():
        if (g,side,k) not in metricbad:games[g]["sides"][side]["stats"][k]=v
    # NCAA roster identity is team-season scoped; player game row must independently
    # match name and team, with jersey agreement when both provided. No fuzzy joins.
    roster=defaultdict(set)
    for r in rosters:
        t=pid(r.get("team_id"));name=norm(r.get("player_name"));pos=position(r.get("position"));jersey=pid(r.get("jersey"));aid=pid(r.get("player_id"))
        if r.get("season")==season and t and name and pos and aid:roster[(t,name)].add((aid,pos,jersey))
    verified=defaultdict(dict); conflicts=set(); player_rows=0
    for r in players:
        c=pid(r.get("contest_id"));g=cidmap.get(c)
        if g not in games or r.get("season")!=season or (S.ident(r.get("espn_game_id")) and S.ident(r.get("espn_game_id"))!=games[g]["espnGameId"]):continue
        if norm(r.get("category"))!="rushing":continue
        t=pid(r.get("team_id"));name=norm(r.get("name"));att=integer(r.get("rush_attempts"));yds=integer(r.get("yds_rush"));jersey=pid(r.get("number"))
        side=next((s for s,z in games[g]["sides"].items() if z["ncaaTeamId"]==t),None)
        if not side or not name or att is None or not 1<=att<=100 or yds is None or abs(yds)>1000:continue
        player_rows+=1
        matches=roster.get((t,name),set())
        if len(matches)!=1:continue
        aid,pos,rj=next(iter(matches))
        if jersey and rj and norm(jersey)!=norm(rj):continue
        boxpos=position(r.get("position"))
        if boxpos and boxpos!=pos:continue
        k=(g,side,name);v={"nameKey":name,"position":pos,"carries":att,"yards":yds}
        if k in verified and verified[k]!=v:conflicts.add(k)
        verified[k]=v
    for (g,side,name),v in verified.items():
        if (g,side,name) not in conflicts:games[g]["sides"][side]["runners"].append(v)
    stats={"scheduleRows":len(schedules),"lineScoreRows":len(lines),"teamStatRows":len(teams),"playerStatRows":len(players),"rosterRows":len(rosters),"qualifiedGames":len(games),"matchedRushingRows":player_rows,"verifiedRushingRoles":sum(len(x["runners"]) for g in games.values() for x in g["sides"].values()),"thirdDownGameSides":sum("third" in x["stats"] for g in games.values() for x in g["sides"].values()),"teamStatLabels":sorted(labels.items(),key=lambda x:-x[1])[:35],"identityDiagnostics":dict(diagnostics),"scheduleSchemaSample":[{k:r.get(k) for k in ("contest_id","espn_game_id","team_id","opponent_id","date","outcome","team_score","opponent_score","season")} for r in schedules[:3]],"linescoreSchemaSample":[{k:r.get(k) for k in ("contest_id","espn_game_id","home_away","final","season")} for r in lines[:3]]}
    return games,stats
def reciprocal_schedule_finals(schedules,lines,season,now):
    """Independent NCAA schedule-only proof; never a replacement for box scores."""
    contests=defaultdict(dict);bad=set();line_evidence=defaultdict(set);line_scores=defaultdict(set)
    for row in schedules:
        c,g,t,o=map(pid,(row.get("contest_id"),S.ident(row.get("espn_game_id")),row.get("team_id"),row.get("opponent_id")))
        day=date(row.get("date"));a,b=integer(row.get("team_score")),integer(row.get("opponent_score"))
        if row.get("season")!=season or not all((c,g,t,o,day)) or t==o or a is None or b is None or min(a,b)<0 or a==b or not dt.date(season,7,1).isoformat()<=day<=now.date().isoformat():continue
        if norm(row.get("outcome")) not in (("w","win","won") if a>b else ("l","loss","lost")):continue
        val=(g,o,day,a,b)
        if t in contests[c] and contests[c][t]!=val:bad.add(c)
        contests[c][t]=val
    for row in lines:
        c=pid(row.get("contest_id"));g=S.ident(row.get("espn_game_id"));score=integer(row.get("final"))
        if row.get("season")==season and c:
            if g:line_evidence[c].add(g)
            if score is not None:line_scores[c].add(score)
    result={};dup=set()
    for c,pairs in contests.items():
        if c in bad or len(pairs)!=2:continue
        (t,x),(o,y)=list(pairs.items())
        if x[0]!=y[0] or x[1]!=o or y[1]!=t or x[2]!=y[2] or x[3:]!=(y[4],y[3]):continue
        gid=x[0]
        if line_evidence[c] and line_evidence[c]!={gid}:continue
        if line_scores[c]-set(x[3:]):continue
        v={"contestId":c,"espnGameId":gid,"date":x[2],"unorderedScores":sorted(x[3:]),"proof":"reciprocal_ncaa_schedule"}
        if gid in result and result[gid]!=v:dup.add(gid)
        result[gid]=v
    for gid in dup:result.pop(gid,None)
    return result
def main():
    now=dt.datetime.now(UTC);year=now.year-(now.month<7);sources={};errors={}
    with tempfile.TemporaryDirectory() as tmp:
        def load(key,tag,cols):
            try:
                rows,meta=S.download(tag,tag+"_"+str(year)+".parquet",cols,tmp);sources[key]=meta;return rows
            except Exception as e:errors[key]=str(e)[:400];return []
        s=load("schedule","ncaa_mfb_schedule",["contest_id","espn_game_id","team_id","team_name","opponent_id","date","outcome","team_score","opponent_score","season"])
        l=load("linescore","ncaa_mfb_linescore",["contest_id","espn_game_id","home_away","team","final","game_date","season"])
        t=load("teamStats","ncaa_mfb_team_stats",["contest_id","espn_game_id","category","stat","period","away_team","home_team","away_value","home_value","season"])
        p=load("playerStats","ncaa_mfb_player_stats",["contest_id","espn_game_id","team_id","number","name","position","category","rush_attempts","yds_rush","season"])
        r=load("rosters","ncaa_mfb_rosters",["team_id","player_id","player_name","jersey","position","season"])
        games,coverage=compile_stats(s,l,t,p,r,year,now)
    root=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa";root.mkdir(parents=True,exist_ok=True)
    proofs=reciprocal_schedule_finals(s,l,year,now)
    if proofs and "schedule" not in errors and "linescore" not in errors:
        (root/"season-official-schedule-proofs.json").write_text(json.dumps({"version":"ncaa-official-schedule-proofs-v1","season":year,"generatedAt":now.isoformat(),"credit":CREDIT,"games":proofs},separators=(",",":"),allow_nan=False)+"\n")
    finals={gid:{"espnGameId":g.get("espnGameId"),"date":g["date"],
                 "scores":[g["sides"]["away"]["score"],g["sides"]["home"]["score"]]}
            for gid,g in games.items()}
    archive={"version":"ncaa-official-season-finals-v1","season":year,"generatedAt":now.isoformat(),"credit":CREDIT,"errors":errors,"games":finals}
    if finals and not any(k in errors for k in ("schedule","linescore")):
        (root/"season-official-finals.json").write_text(json.dumps(archive,separators=(",",":"),allow_nan=False)+"\n")
    # Keep the existing production snapshot window and metric definitions.
    full_count=len(games);cutoff=(now-dt.timedelta(days=56)).date().isoformat()
    games={gid:g for gid,g in games.items() if g["date"]>=cutoff}
    coverage={**coverage,"seasonQualifiedGames":full_count,"qualifiedGames":len(games)}
    out={"version":VERSION,"season":year,"generatedAt":dt.datetime.now(UTC).isoformat(),"credit":CREDIT,"sources":sources,"errors":errors,"coverage":coverage,"games":games}
    dest=pathlib.Path(__file__).resolve().parent.parent/"research-ledger/ncaa/official-stats.json";dest.parent.mkdir(parents=True,exist_ok=True)
    if games or not dest.exists():dest.write_text(json.dumps(out,separators=(",",":"),allow_nan=False)+"\n")
    print(json.dumps({k:v for k,v in out.items() if k!="games"}))
if __name__=="__main__":main()
