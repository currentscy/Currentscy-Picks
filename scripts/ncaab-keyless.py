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
    collect("sportsdataverse-player",BASE+f"espn_mens_college_basketball_player_boxscores/player_box_{season}.csv",lambda s:player_summary(rows(s),str(day)),lambda v:output.update(players=v))
    collect("bart-torvik",f"https://barttorvik.com/{season}_team_results.csv",torvik,lambda v:output.update(torvik=v))
    for d in (previous,day,day+dt.timedelta(days=1)):
        collect("ncaa-"+str(d),f"https://ncaa-api.henrygd.me/scoreboard/basketball-men/d1/{d:%Y/%m/%d}/all-conf",ncaa,lambda v:output["ncaaScoreboards"].update({str(d):v}))
    OUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(output,separators=(",",":"),allow_nan=False)+"\n")
    tmp.replace(OUT)
    print(json.dumps(output["providers"]))
if __name__=="__main__": main()
