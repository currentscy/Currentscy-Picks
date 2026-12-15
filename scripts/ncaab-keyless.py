#!/usr/bin/env python3
"""Keyless men's D1 basketball foundation. Compact, attributed evidence, no model promotion."""
import csv, datetime as dt, io, json, math, re, urllib.request
from collections import defaultdict
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"research-ledger/ncaab/keyless-foundation.json"
UTC=dt.timezone.utc
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
def now(): return dt.datetime.now(UTC).isoformat()
def fetch(url, limit=100_000_000):
    req=urllib.request.Request(url,headers={"User-Agent":"CurrentscyPicks research collector/1.0","Accept":"*/*"})
    with urllib.request.urlopen(req,timeout=45) as r:
        data=r.read(limit+1)
    if len(data)>limit: raise ValueError("response exceeds bound")
    return data.decode("utf-8-sig")
def rows(text):
    if text.lstrip().startswith("<"): raise ValueError("HTML instead of CSV")
    return list(csv.DictReader(io.StringIO(text)))
def num(v):
    try:
        n=float(v)
        return n if math.isfinite(n) else None
    except (ValueError,TypeError): return None
def ident(v):
    return str(v or "").strip().removesuffix(".0")
def name(v):
    return re.sub(r"[^a-z0-9]","",str(v or "").lower())
def average(v):
    v=[x for x in v if x is not None]
    return round(sum(v)/len(v),4) if v else None
def team_summary(data,day):
    if not data or not {"game_id","team_id","game_date","team_score","opponent_team_score"}.issubset(data[0]): raise ValueError("unexpected team box schema")
    teams=defaultdict(list); seen=set()
    for x in data:
        k=(ident(x["game_id"]),ident(x["team_id"]))
        date=x["game_date"][:10]
        if not k[0] or not k[1] or not date or date>=day or k in seen: continue
        pts,opp=num(x["team_score"]),num(x["opponent_team_score"])
        if pts is None or opp is None or pts==opp: continue
        seen.add(k)
        fga,fgm,tpm,fta,orb,to=[num(x.get(y)) for y in ("field_goals_attempted","field_goals_made","three_point_field_goals_made","free_throws_attempted","offensive_rebounds","total_turnovers")]
        poss=fga+.44*fta-orb+to if all(v is not None for v in (fga,fta,orb,to)) else None
        teams[k[1]].append({"aliases":[x.get(y) for y in ("team_location","team_display_name","team_short_display_name") if x.get(y)],"date":date,"points":pts,"allowed":opp,"poss":poss if poss and poss>0 else None,"efg":(fgm+.5*tpm)/fga if fga and fgm is not None and tpm is not None else None,"turnovers":to,"offRebounds":orb,"freeThrows":fta})
    return {k:{"aliases":sorted({a for x in v for a in x["aliases"]}),"games":len(v),"through":max(x["date"] for x in v),**{m:average([x[m] for x in v]) for m in ("points","allowed","poss","efg","turnovers","offRebounds","freeThrows")}} for k,v in teams.items()}
def player_summary(data,day):
    if not data or not {"game_id","team_id","athlete_id","game_date","minutes"}.issubset(data[0]): raise ValueError("unexpected player box schema")
    players=defaultdict(list);seen=set()
    for x in data:
        k=(ident(x["team_id"]),ident(x["athlete_id"]),ident(x["game_id"]))
        date=x["game_date"][:10]; mins=num(x["minutes"])
        if not all(k) or not date or date>=day or mins is None or mins<=0 or k in seen: continue
        seen.add(k);players[k[:2]].append((date,x,mins))
    out=defaultdict(dict)
    for (team,player),v in players.items():
        v.sort(key=lambda x:x[0],reverse=True);v=v[:10]
        out[team][player]={"name":next((str(z[1].get(k)).strip() for z in v for k in ("athlete_display_name","athlete_full_name","athlete_short_name") if z[1].get(k) and str(z[1][k]).strip()),None),"games":len(v),"through":v[0][0],"minutes":average([z[2] for z in v]),"points":average([num(z[1].get("points")) for z in v]),"rebounds":average([num(z[1].get("rebounds")) for z in v]),"assists":average([num(z[1].get("assists")) for z in v]),"fga":average([num(z[1].get("field_goals_attempted")) for z in v]),"historicalStarts":sum(str(z[1].get("starter")).lower()=="true" for z in v)}
    return dict(out)

def read_json(path, fallback):
    try: return json.loads(path.read_text())
    except (OSError,ValueError): return fallback

def timestamp(value):
    try:
        d=dt.datetime.fromisoformat(str(value).replace("Z","+00:00"))
        return d.timestamp() if d.tzinfo else None
    except (ValueError,TypeError,OverflowError): return None

def workload_history(data,results,events,observed):
    """Compact pregame supplement: exact ESPN game/team IDs and archived finals only."""
    cutoff=timestamp(observed)
    if cutoff is None: return {}
    today=dt.datetime.fromtimestamp(cutoff,ZoneInfo("America/Los_Angeles")).date().isoformat()
    eligible={}
    for e in events:
        start=timestamp(e.get("scheduledStart"))
        if e.get("sport") not in ("ncaab","ncaa-basketball") or e.get("completed") is not False or start is None or not cutoff<start<cutoff+7*86400: continue
        for t in e.get("teams",[]):
            k=ident(t.get("sourceTeamId"))
            if k.isdigit(): eligible[k]=min(start,eligible.get(k,start))
    targets=set(sorted(eligible,key=lambda k:(eligible[k],k))[:100])
    valid={}; conflict=set()
    for r in results:
        gid=str(r.get("id","")).removeprefix("ncaab:")
        start=r.get("start"); final=timestamp(r.get("observedAt")); ids=r.get("ids")
        if r.get("sport")!="ncaab" or r.get("id")!="ncaab:"+gid or not gid.isdigit() or not isinstance(start,(int,float)) or not math.isfinite(start) or not 0<start/1000<cutoff-2*86400 or final is None or not start/1000<final<=cutoff or not isinstance(ids,list) or len(ids)!=2 or len(set(ids))!=2 or not all(isinstance(x,str) and x.isdigit() for x in ids) or str(r.get("outcome")) not in ("0","1") or not str(r.get("source","")).startswith("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?"): continue
        if gid in valid and (valid[gid]["start"]!=start or valid[gid]["ids"]!=ids or valid[gid]["outcome"]!=r["outcome"]): conflict.add(gid)
        else: valid[gid]=r
    for gid in conflict: valid.pop(gid,None)
    by=defaultdict(dict); rejected=defaultdict(set)
    for x in data:
        gid,team,pid=[ident(x.get(k)) for k in ("game_id","team_id","athlete_id")]
        r=valid.get(gid)
        if not r or team not in targets or team not in r["ids"] or not pid.isdigit(): continue
        kick=dt.datetime.fromtimestamp(r["start"]/1000,UTC)
        date=str(x.get("game_date") or "")[:10]
        if date>=today or date not in (kick.date().isoformat(),kick.astimezone(ZoneInfo("America/Los_Angeles")).date().isoformat()): continue
        minutes=num(x.get("minutes"))
        if minutes is None or not 0<minutes<=80: continue
        metrics={"minutes":minutes}
        for key,col in (("fga","field_goals_attempted"),("fta","free_throws_attempted")):
            n=num(x.get(col))
            if n is not None and 0<=n<=80 and n.is_integer(): metrics[key]=n
        name=next((str(x[k]).strip()[:100] for k in ("athlete_display_name","athlete_full_name","athlete_short_name") if x.get(k) and str(x[k]).strip()),pid)
        p={"id":pid,"name":name,"starter":None,"metrics":metrics}
        k=(team,gid); old=by[k].get(pid)
        if old and old!=p: rejected[k].add(pid)
        else: by[k][pid]=p
    output=defaultdict(list)
    for (team,gid),players in by.items():
        ps=[p for pid,p in players.items() if pid not in rejected[(team,gid)]]
        if not 5<=len(ps)<=20: continue
        r=valid[gid]
        output[team].append({"gameId":gid,"teamId":team,"kickoff":dt.datetime.fromtimestamp(r["start"]/1000,UTC).isoformat(),"finalObservedAt":r["observedAt"],"players":sorted(ps,key=lambda p:p["id"])})
    return {team:sorted(games,key=lambda g:g["kickoff"],reverse=True)[:12] for team,games in sorted(output.items())}

def torvik(text):
    data=list(csv.reader(io.StringIO(text)))
    if not data or len(data[0])<9 or text.lstrip().startswith("<"): raise ValueError("unexpected T-Rank CSV")
    out={}
    for row in data:
        if len(row)<9: continue
        rank,oe,de,p=(num(row[i]) for i in (0,4,6,8))
        if rank is None or oe is None or de is None or p is None or not 0<=p<=1 or not 50<oe<200 or not 50<de<200: continue
        key=name(row[1])
        if not key: continue
        if key in out: raise ValueError("ambiguous Torvik team key")
        out[key]={"team":row[1],"rank":rank,"adjOff":oe,"adjDef":de,"barthag":p}
    if len(out)<100: raise ValueError("insufficient valid D1 ratings")
    return out
def ncaa(text):
    data=json.loads(text)
    if not isinstance(data.get("games"),list): raise ValueError("unexpected NCAA scoreboard schema")
    out=[]
    for entry in data["games"]:
        g=entry.get("game",entry); sides=[g.get("away",{}),g.get("home",{})]
        names=[[str(x) for x in a.get("names",{}).values() if isinstance(x,str) and x] for a in sides]
        if not all(names) or not g.get("gameID"): continue
        out.append({"id":str(g["gameID"]),"away":names[0],"home":names[1],"state":str(g.get("gameState","")),"scores":[num(x.get("score")) for x in sides]})
    if data["games"] and not out: raise ValueError("no valid NCAA game identities")
    return out
def main():
    day=dt.datetime.now(ZoneInfo("America/Los_Angeles")).date()
    season=day.year+(day.month>=7)
    previous=day-dt.timedelta(days=1)
    output={"schemaVersion":1,"generatedAt":now(),"season":season,"pacificDate":str(day),"providers":{},"teams":{},"players":{},"torvik":{},"ncaaScoreboards":{},"productionWeightsChanged":False,"note":"ESPN-derived SDV evidence is not independent ESPN confirmation; historical starts are not confirmed future lineups. Current Torvik ratings must never be used for backdated forecasts. NCAA identities are source-native."}
    def collect(key,url,parser,target):
        t=now()
        try:
            value=parser(fetch(url));target(value)
            output["providers"][key]={"status":"verified-payload" if value else "empty","source":url,"observedAt":t,"records":len(value)}
        except Exception as e:
            output["providers"][key]={"status":"unavailable","source":url,"observedAt":t,"error":str(e)[:250]}
    collect("sportsdataverse-team",BASE+f"espn_mens_college_basketball_team_boxscores/team_box_{season}.csv",lambda s:team_summary(rows(s),str(day)),lambda v:output.update(teams=v))
    player_url=BASE+f"espn_mens_college_basketball_player_boxscores/player_box_{season}.csv"
    def parse_players(text):
        data=rows(text)
        summary=player_summary(data,str(day))
        observed=now()
        bridge=workload_history(data,read_json(ROOT/"research-ledger/stabilization/results/ncaab.json",[]),read_json(ROOT/"research-ledger/unified-events.json",{}).get("events",[]),observed)
        dest=OUT.with_name("workload-history.json")
        dest.parent.mkdir(parents=True,exist_ok=True)
        tmp=dest.with_suffix(".tmp")
        tmp.write_text(json.dumps({"version":"ncaab-sdv-workload-v1","generatedAt":observed,"source":player_url,"productionChanged":False,"teams":bridge},separators=(",",":"),allow_nan=False)+"\n")
        tmp.replace(dest)
        print(json.dumps({"workloadTeams":len(bridge),"teamGameSamples":sum(map(len,bridge.values()))}))
        return summary
    collect("sportsdataverse-player",player_url,parse_players,lambda v:output.update(players=v))
    collect("bart-torvik",f"https://barttorvik.com/{season}_team_results.csv",torvik,lambda v:output.update(torvik=v))
    for d in (previous,day,day+dt.timedelta(days=1)):
        collect("ncaa-"+str(d),f"https://ncaa-api.henrygd.me/scoreboard/basketball-men/d1/{d:%Y/%m/%d}/all-conf",ncaa,lambda v:output["ncaaScoreboards"].update({str(d):v}))
    OUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(output,separators=(",",":"),allow_nan=False)+"\n")
    tmp.replace(OUT)
    print(json.dumps(output["providers"]))
if __name__=="__main__": main()
