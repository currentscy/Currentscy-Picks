#!/usr/bin/env python3
"""V4.0.9 soccer event-state capture and evidence-gated live reforecast.
Never infer injuries from ordinary substitutions or assume player importance.
Only completed pre-kickoff fixtures train baseline/red-card adjustments.
"""
from __future__ import annotations
import datetime as dt
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib,json,math,re,urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]/"research-ledger"
OUT=ROOT/"live"
UTC=dt.timezone.utc
LEAGUES={"soccer-england":"eng.1","soccer-spain":"esp.1","soccer-italy":"ita.1",
 "soccer-germany":"ger.1","soccer-france":"fra.1","soccer-ucl":"uefa.champions",
 "soccer-uel":"uefa.europa","soccer-mls":"usa.1","soccer-mexico":"mex.1"}
SOURCE="ESPN public soccer match summary (single-source, incomplete coverage)"
def utcnow():return dt.datetime.now(UTC)
def stamp(t):return t.astimezone(UTC).isoformat().replace("+00:00","Z")
def parse_date(s):
 try:
  v=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
  return v.astimezone(UTC) if v.tzinfo else None
 except (TypeError,AttributeError,ValueError):return None
def read(path,default):
 try:return json.loads((ROOT/path).read_text())
 except (OSError,ValueError):return default
def write(path,data):
 p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
 # Match the canonical ledger publisher for immutable soccer archives.
 compact=path in {"live/soccer-snapshots.json","live/soccer-forecasts.json",
                  "live/soccer-games.json","live/soccer-outcomes.json"}
 b=(json.dumps(data,separators=(",",":"),sort_keys=True,ensure_ascii=False) if compact
    else json.dumps(data,indent=2,sort_keys=True,ensure_ascii=False))+"\n"
 if p.exists() and p.read_text()==b:return False
 t=p.with_suffix(".tmp");t.write_text(b);t.replace(p);return True
def fetch(url):
 req=urllib.request.Request(url,headers={"User-Agent":"CurrentscySoccerLiveResearch/1.0","Accept":"application/json"})
 with urllib.request.urlopen(req,timeout=12) as r:
  if r.status!=200:raise ValueError("source unavailable")
  return json.load(r)
def summary_url(league,event_id):
 if league not in LEAGUES.values() or not str(event_id).isdigit():raise ValueError("bad soccer locator")
 return f"https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/summary?event={event_id}"
def scoreboard_url(league,day):
 return f"https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard?dates={day.strftime('%Y%m%d')}&limit=150"
def minute(raw):
 if type(raw) in (int,float):
  return int(raw) if 0<=raw<=130 else None
 if isinstance(raw,dict):return minute(raw.get("displayValue") or raw.get("value"))
 if not isinstance(raw,str):return None
 v=re.match(r"^\s*(\d{1,3})(?:\+(\d{1,2}))?(?:['’:]\d*)?\s*$",raw)
 if not v:return None
 m=int(v[1])+int(v[2] or 0)
 return m if 0<=m<=130 else None
def event_kind(raw):
 typ=raw.get("type") or {}
 value=((typ.get("type") or typ.get("text") or typ.get("displayName") or "") if isinstance(typ,dict) else str(typ)).lower().replace("_"," ").replace("-"," ")
 if re.search(r"(red card|redcard|second yellow|yellow red|second booking|2nd yellow|sending off)",value):return "red-card"
 if re.search(r"(substitution|substitute|subbed|player change)",value):return "substitution"
 if re.search(r"(own goal|goal|scored goal|penalty goal)",value) and not re.search(r"(miss|save|disallow|cancel)",value):return "goal"
 return None
def athlete(part):
 v=part.get("athlete") or {} if isinstance(part,dict) else {}
 if not isinstance(v,dict):return {}
 return {"id":str(v.get("id") or ""),"name":str(v.get("displayName") or v.get("fullName") or "").strip()[:90]}
def normalize_event(raw,teams):
 kind=event_kind(raw)
 if not kind:return None
 team_id=str((raw.get("team") or {}).get("id") or "")
 if team_id not in {v["id"] for v in teams.values()}:return None
 m=minute((raw.get("clock") or {}).get("displayValue") if isinstance(raw.get("clock"),dict) else raw.get("clock"))
 if m is None:return None
 parts=raw.get("participants") or []
 if not isinstance(parts,list):parts=[]
 out={"kind":kind,"teamId":team_id,"minute":m,"sourceEventId":str(raw.get("id") or ""),
  "text":str(raw.get("text") or raw.get("shortText") or "")[:230],
  "player":None,"playerId":None,"reason":"unspecified"}
 if kind=="substitution":
  # Athlete order is NOT a reliable direction signal; only explicit
  # substitution-role properties identify who LEFT the pitch.
  for p in parts:
   if not isinstance(p,dict):continue
   direction=str(p.get("type") or p.get("role") or p.get("substitution") or "").lower()
   if direction in ("off","out","subbed out","substituted out","player out","substitution off"):
    who=athlete(p)
    if who["name"]:out["player"]=who["name"];out["playerId"]=who["id"] or None;break
  # Many ESPN substitutions omit participant on/off labels. A textual
  # statement "Player In replaces Player Out" explicitly identifies the
  # outgoing player; unknown order elsewhere is never guessed.
  if not out["player"]:
   narrative=out["text"]
   explicit=re.search(r"\breplaces\s+([^,;!?]{3,90})[.]?$",narrative,re.I)
   if explicit:
    player=explicit.group(1).strip().rstrip(". ").strip()
    if len(player)>3:out["player"]=player
  words=out["text"].lower()
  if re.search(r"\binjur(?:ed|y|ies)\b|\bconcussion\b|\bmedical\s+injury\b",words):
   out["reason"]="injury-explicit-in-source"
 elif kind=="red-card":
  if parts:
   who=athlete(parts[0]);out["player"]=who.get("name") or None;out["playerId"]=who.get("id") or None
 elif kind=="goal":
  if parts:
   who=athlete(parts[0]);out["player"]=who.get("name") or None
 key=out["sourceEventId"] or hashlib.sha256(json.dumps(
  {k:out[k] for k in ("kind","teamId","minute","text")},sort_keys=True).encode()).hexdigest()[:18]
 out["eventId"]=key
 return out
def normalize_match(event,league,summary=None,observed=None):
 if league not in LEAGUES.values() or not event.get("id") or not parse_date(event.get("date")):return None
 comp=(event.get("competitions") or [{}])[0]
 teams={}
 for c in comp.get("competitors") or []:
  ha=c.get("homeAway");t=c.get("team") or {}
  if ha not in ("home","away") or not t.get("id"):return None
  try:score=int(c.get("score"))
  except (TypeError,ValueError):return None
  if not 0<=score<=35:return None
  teams[ha]={"id":str(t["id"]),"name":str(t.get("displayName") or "")[:100],"score":score}
 if set(teams)!={"home","away"} or teams["home"]["id"]==teams["away"]["id"]:return None
 st=event.get("status") or {};ty=st.get("type") or {}
 is_final=ty.get("completed") is True
 live=ty.get("state")=="in" or (str(ty.get("name") or "").upper() in ("STATUS_IN_PROGRESS","STATUS_HALFTIME"))
 m=minute(st.get("displayClock"))
 if m is None and str(ty.get("name") or "")=="STATUS_HALFTIME":m=45
 if m is None and is_final:m=90
 observed=observed or stamp(utcnow())
 events=[]
 if isinstance(summary,dict) and isinstance(summary.get("keyEvents"),list):
  seen=set()
  for item in summary["keyEvents"]:
   if not isinstance(item,dict):continue
   e=normalize_event(item,teams)
   if e and e["eventId"] not in seen:events.append(e);seen.add(e["eventId"])
 # Never allow a summary captured slightly later than the scoreboard to
 # leak events that have not yet happened at the observed scoreboard minute.
 if live and m is not None:events=[e for e in events if e["minute"]<=m]
 events.sort(key=lambda x:(x["minute"],x["eventId"]))
 key=next((k for k,v in LEAGUES.items() if v==league),None)
 return {"gameKey":key+":"+str(event["id"]),"eventId":str(event["id"]),"league":league,
  "scheduledStart":event["date"],"status":str(ty.get("name") or ""), "live":live,
  "complete":is_final,"minute":m,"teams":teams,"events":events,
  "eventCoverage":"reported" if isinstance(summary,dict) and isinstance(summary.get("keyEvents"),list) else "unavailable",
  "observedAt":observed,"source":SOURCE,"sourceUrl":summary_url(league,event["id"])}
def from_legacy(events):
 """Score-only historical baselines, not fabricated play-event histories."""
 out=[]
 for row in events:
  code=LEAGUES.get(row.get("sport"))
  teams=row.get("teams") or []
  if not code or not row.get("completed") or len(teams)!=2:continue
  pair={}
  for x in teams:
   side=x.get("homeAway")
   try:score=int(x.get("score"))
   except (TypeError,ValueError):break
   if side not in ("home","away") or not x.get("sourceTeamId") or not 0<=score<=35:break
   pair[side]={"id":str(x["sourceTeamId"]),"name":str(x.get("name") or ""),"score":score}
  if set(pair)!={"home","away"} or not parse_date(row.get("scheduledStart")):continue
  out.append({"gameKey":row.get("eventKey"),"league":code,"complete":True,
   "scheduledStart":row["scheduledStart"],"teams":pair,"eventCoverage":"unavailable","events":[]})
 return out
def archived_as_scoreboard(row):
 """Fetch source details for a *real* previously archived ESPN final;
 never create a historical in-play observation or pretend a backfilled forecast."""
 if not row.get("complete") or not row.get("gameKey"):return None
 event_id=str(row["gameKey"]).split(":")[-1]
 if not event_id.isdigit() or not parse_date(row.get("scheduledStart")):return None
 comps=[]
 for side in ("away","home"):
  t=(row.get("teams") or {}).get(side)
  if not t or not t.get("id") or not isinstance(t.get("score"),int):return None
  comps.append({"homeAway":side,"team":{"id":str(t["id"]),"displayName":t.get("name") or ""},
   "score":str(t["score"])})
 return {"id":event_id,"date":row["scheduledStart"],
  "status":{"type":{"state":"post","name":"STATUS_FINAL","completed":True}},
  "competitions":[{"competitors":comps}]}
def empirical_red_rate(games,league,start):
 asof=parse_date(start)
 rows=[g for g in games if g.get("league")==league and g.get("complete") and
  g.get("eventCoverage")=="reported" and parse_date(g.get("scheduledStart")) and
  parse_date(g["scheduledStart"])<asof]
 n=len(rows);reds=sum(any(e["kind"]=="red-card" for e in x.get("events",[])) for x in rows)
 if n<40:return {"available":False,"completedSample":n,"redGames":reds,"reason":"Less than 40 completed matches with event-level coverage"}
 # Wilson interval, descriptive occurrence fraction, not player-specific or calibrated bookmaker probability.
 p=reds/n;z=1.96;den=1+z*z/n
 center=(p+z*z/(2*n))/den
 extent=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den
 return {"available":True,"completedSample":n,"redGames":reds,"fraction":round(p,4),
  "interval95":[round(max(0,center-extent),4),round(min(1,center+extent),4)],
  "scope":"observed red cards per completed match, not a named player's future red card odds"}
def baseline(games,game):
 # Same game can appear in both the historical scoreboard archive and the
 # new detailed-event ledger. It must not count twice in team scoring rates.
 unique={}
 for row in games:
  key=row.get("gameKey")
  if not key:continue
  prev=unique.get(key)
  if prev is None or (row.get("eventCoverage")=="reported" and prev.get("eventCoverage")!="reported"):
   unique[key]=row
 games=list(unique.values())
 kick=parse_date(game["scheduledStart"]);pairs=game["teams"]
 by_team={}
 for side in ("away","home"):
  team=pairs[side]["id"];opp=pairs["home" if side=="away" else "away"]["id"]
  own=[];allowed=[]
  for g in games:
   if not g.get("complete") or g["league"]!=game["league"]:continue
   d=parse_date(g["scheduledStart"])
   if not d or d>=kick:continue
   for ha in ("away","home"):
    if g["teams"][ha]["id"]==team:own.append((d,g["teams"][ha]["score"]))
    if g["teams"][ha]["id"]==opp:
     allowed.append((d,g["teams"]["away" if ha=="home" else "home"]["score"]))
  own.sort(reverse=True);allowed.sort(reverse=True)
  if len(own)<5 or len(allowed)<5:return None
  by_team[side]=(sum(x[1] for x in own[:8])/min(8,len(own))+
   sum(x[1] for x in allowed[:8])/min(8,len(allowed)))/2
 return by_team
def observed_red_adjustment(games,league,kickoff):
 # Only quantified from historical goal events after red-card minute;
 # unsupported sample sizes force NO numeric red-card coefficient.
 cut=parse_date(kickoff);exposure=0.0;goal_red=0;goal_other=0;red_games=0
 ordinary_goals=0;ordinary_minutes=0
 for g in games:
  if g.get("league")!=league or not g.get("complete") or g.get("eventCoverage")!="reported":continue
  at=parse_date(g.get("scheduledStart"))
  if not at or at>=cut:continue
  ev=g.get("events",[])
  goals=[e for e in ev if e["kind"]=="goal"]
  reds=[e for e in ev if e["kind"]=="red-card" and e["minute"]<89]
  if not reds:
   ordinary_goals+=len(goals);ordinary_minutes+=90*2
   continue
  if len(reds)!=1:continue
  card=reds[0];m=card["minute"];duration=90-m
  red_games+=1;exposure+=duration
  goal_red+=sum(1 for e in goals if e["minute"]>m and e["teamId"]==card["teamId"])
  goal_other+=sum(1 for e in goals if e["minute"]>m and e["teamId"]!=card["teamId"])
 if red_games<20 or exposure<350 or ordinary_minutes<1800:
  return {"available":False,"sample":red_games,"reason":"Insufficient historical red-card goal-minute exposure"}
 ordinary_rate=ordinary_goals/ordinary_minutes
 if ordinary_rate<=0:return {"available":False,"sample":red_games,"reason":"No reliable goal-event baseline"}
 for_rates=(goal_red/exposure,goal_other/exposure)
 return {"available":True,"sample":red_games,"minutes":round(exposure),
  "redTeamMultiplier":round(max(.2,min(3.0,for_rates[0]/ordinary_rate)),3),
  "otherTeamMultiplier":round(max(.2,min(3.0,for_rates[1]/ordinary_rate)),3),
  "note":"Derived from historical red-card games' remaining-period goal rates; single-source, uncalibrated"}
def poisson(rate,max_n=12):
 values=[math.exp(-rate)]
 for i in range(1,max_n+1):values.append(values[-1]*rate/i)
 return values
def outcome(away,home,ar,hr):
 a=poisson(ar);h=poisson(hr);pa=ph=draw=0;best=(-1,None)
 for i,v in enumerate(a):
  for j,w in enumerate(h):
   mass=v*w
   x,y=away+i,home+j
   if x>y:pa+=mass
   elif y>x:ph+=mass
   else:draw+=mass
   if mass>best[0]:best=(mass,(x,y))
 total=pa+ph+draw
 return {"away":round(pa/total,4),"home":round(ph/total,4),"draw":round(draw/total,4),
  "mostLikelyScore":{"away":best[1][0],"home":best[1][1]}}
def snapshot(game):
 state={k:game[k] for k in ("gameKey","league","minute","status","live","complete","teams","events","eventCoverage")}
 digest=hashlib.sha256(json.dumps(state,sort_keys=True).encode()).hexdigest()
 return {"snapshotId":digest,"observedAt":game["observedAt"],"sourceUrl":game["sourceUrl"],"state":state}
def reforecast(game,history,observed):
 if game["complete"] or not game["live"] or game["minute"] is None or not 1<=game["minute"]<90:return None
 if game["eventCoverage"]!="reported":return None # cannot rule out unreported reds
 base=baseline(history,game)
 if not base:return None
 applicable=[e for e in game["events"] if e["kind"] in ("red-card","substitution")]
 elapsed=game["minute"]
 # At least a confirmed event OR an observed halftime checkpoint.
 if not applicable and elapsed!=45:return None
 minutes_left=90-elapsed
 remaining={key:max(0,value*minutes_left/90) for key,value in base.items()}
 red_events=[e for e in applicable if e["kind"]=="red-card"]
 red_coeff=observed_red_adjustment(history,game["league"],game["scheduledStart"]) if red_events else {"available":False}
 if red_events and red_coeff["available"] and len(red_events)==1:
  side=next((k for k,v in game["teams"].items() if v["id"]==red_events[0]["teamId"]),None)
  if side:
   other="home" if side=="away" else "away"
   # Historic coefficient is conditional and only affects time AFTER card.
   remaining[side]*=red_coeff["redTeamMultiplier"]
   remaining[other]*=red_coeff["otherTeamMultiplier"]
 probs=outcome(game["teams"]["away"]["score"],game["teams"]["home"]["score"],remaining["away"],remaining["home"])
 snap=snapshot(game)
 return {"forecastId":game["gameKey"]+":"+snap["snapshotId"][:24],
  "gameKey":game["gameKey"],"predictedAt":observed,"matchMinute":elapsed,
  "observedScore":{"away":game["teams"]["away"]["score"],"home":game["teams"]["home"]["score"]},
  "remainingExpectedGoals":{"away":round(remaining["away"],3),"home":round(remaining["home"],3)},
  "outcomeModel":probs,"triggerEvents":applicable[-8:],"redCardAdjustment":red_coeff,
  "playerContributionVerified":False,
  "injuryRiskEstimated":False,
  "model":"v409-conditional-score-time-poisson",
  "calibrated":False,"source":SOURCE,
  "sourceUrl":game["sourceUrl"],"sourceSnapshotId":snap["snapshotId"],
  "limitations":"Single source. No causal player-impact coefficient without verified player-level contribution and replacement data. Injuries are not inferred from substitutions; not a validated wagering edge."}
def append_unique(old,incoming,key):
 out=list(old);seen={x.get(key) for x in out if isinstance(x,dict)}
 for value in incoming:
  if value.get(key) not in seen:out.append(value);seen.add(value.get(key))
 return out
def settle_forecasts(forecasts,completed):
 """Score only genuine stored LIVE forecasts against later confirmed finals.
 No historical forecasts are reconstructed. Re-training remains gated.
 """
 finals={x["gameKey"]:x for x in completed if x.get("complete") and
  (x.get("teams") or {}).get("away") and (x.get("teams") or {}).get("home")}
 results=[]
 for f in forecasts:
  if not isinstance(f,dict) or f.get("model")!="v409-conditional-score-time-poisson":continue
  g=finals.get(f.get("gameKey"))
  if not g:continue
  predicted=parse_date(f.get("predictedAt"))
  final_seen=parse_date(g.get("observedAt"))
  start=parse_date(g.get("scheduledStart"))
  # Archive only a genuinely in-match forecast. Never grade a postgame
  # reconstruction even when the source final is published much later.
  if not predicted or not final_seen or not start or not start<=predicted<start+dt.timedelta(hours=4) or predicted>=final_seen:continue
  actual={side:g["teams"][side]["score"] for side in ("away","home")}
  label="away" if actual["away"]>actual["home"] else "home" if actual["home"]>actual["away"] else "draw"
  prob=(f.get("outcomeModel") or {})
  if any(type(prob.get(k)) not in (int,float) or not 0<=prob[k]<=1 for k in ("away","home","draw")):continue
  brier=sum((prob[k]-(1 if label==k else 0))**2 for k in ("away","draw","home"))
  predscore=prob.get("mostLikelyScore") or {}
  if any(type(predscore.get(k)) is not int for k in ("away","home")):continue
  mae=(abs(actual["away"]-predscore["away"])+abs(actual["home"]-predscore["home"]))/2
  results.append({"forecastId":f["forecastId"],"gameKey":f["gameKey"],
   "predictedAt":f["predictedAt"],"sourceSnapshotId":f["sourceSnapshotId"],
   "actualFinal":actual,"actualResult":label,"brier3":round(brier,5),"scoreMAE":round(mae,3),
   "outcomeSource":SOURCE,"independentlyVerified":False})
 return results
def evaluation(outcomes):
 n=len(outcomes)
 return {"version":"V4.0.9","n":n,
  "threeClassBrier":round(sum(x["brier3"] for x in outcomes)/n,5) if n else None,
  "scoreMAE":round(sum(x["scoreMAE"] for x in outcomes)/n,4) if n else None,
  "productionCalibrationActivated":False,"automaticModelPromotion":False,
  "limitations":"Only actual archived live forecasts are scored. Single-provider finals; no out-of-sample or market-edge validation."}
def run(now=None,provider=fetch):
 now=now or utcnow();when=stamp(now)
 # Finals source from persistent archive; never train on today's active match.
 raw_history=read("unified-events.json",{}).get("events",[])
 legacy=from_legacy(raw_history)
 history=read("live/soccer-games.json",[])
 by_key={x["gameKey"]:x for x in history if isinstance(x,dict) and x.get("gameKey")}
 checks=[];observed=[]
 dates=[now.date()+dt.timedelta(days=i) for i in (-2,-1,0,1)]
 # Extend live collection only for verified competitions with nearby fixtures.
 registry=read("soccer-registry/latest.json",{})
 registry_observed=parse_date(registry.get("observedAt"))
 if registry_observed and 0 <= (now-registry_observed).total_seconds() < 86400:
  for row in registry.get("competitions",[]):
   code=row.get("id","")
   if not re.fullmatch(r"[a-z0-9]+(?:\.[a-z0-9]+)+",code):continue
   if any((kick:=parse_date(g.get("date"))) and abs((kick-now).total_seconds())<=30*3600 for g in row.get("games",[])):
    if code not in LEAGUES.values():LEAGUES["soccer-"+code]=code
 requests=[(key,code,day) for key,code in LEAGUES.items() for day in dates]
 with ThreadPoolExecutor(max_workers=6) as pool:
  futures={pool.submit(provider,scoreboard_url(code,day)):(key,code,day) for key,code,day in requests}
  for fut in as_completed(futures):
   key,code,day=futures[fut]
   try:
    data=fut.result();events=data.get("events") or []
    checks.append({"league":code,"date":day.isoformat(),"success":True,"games":len(events)})
    for event in events:
     if not event.get("id"):continue
     ty=(event.get("status") or {}).get("type") or {}
     if ty.get("state")=="in" or ty.get("completed") is True:
      observed.append((key,code,event))
   except (OSError,ValueError,TypeError,TimeoutError):
    checks.append({"league":code,"date":day.isoformat(),"success":False})
 if not any(x["success"] for x in checks):raise RuntimeError("No soccer scoreboards available")
 # Fetch summaries for every live game + a bounded rolling sample of
 # recent finals, which grows the historical red-card evidence over time.
 live=[x for x in observed if ((x[2].get("status") or {}).get("type") or {}).get("state")=="in"]
 finals=[x for x in observed if ((x[2].get("status") or {}).get("type") or {}).get("completed") is True]
 live_keys={x[0]+":"+str(x[2]["id"]) for x in live}
 unseen=[x for x in finals if x[0]+":"+str(x[2]["id"]) not in by_key]
 # Gradually fill detailed histories from REAL persisted scoreboards.
 # Never synthesize live minute snapshots or after-the-fact 'winning' bets.
 historical_missing=[]
 for legacy_game in sorted(legacy,key=lambda g:g["scheduledStart"],reverse=True):
  if legacy_game["gameKey"] in by_key:continue
  e=archived_as_scoreboard(legacy_game)
  if e and parse_date(legacy_game["scheduledStart"])<now:
   historical_missing.append((legacy_game["gameKey"].split(":")[0],legacy_game["league"],e))
 selection=live[:35]+unseen[:12]+historical_missing[:24]
 normalized=[];failures=0
 with ThreadPoolExecutor(max_workers=6) as pool:
  futures={pool.submit(provider,summary_url(code,e["id"])):(key,code,e) for key,code,e in selection}
  for fut in as_completed(futures):
   key,code,e=futures[fut]
   try:
    detail=fut.result()
    row=normalize_match(e,code,detail,when)
    if row:normalized.append(row)
   except (OSError,ValueError,TypeError,TimeoutError):failures+=1
 for g in normalized:
  previous=by_key.get(g["gameKey"])
  if g["complete"]:
   if not previous or not previous["complete"]:by_key[g["gameKey"]]=g
  # Keep completed event evidence rather than recasting it as a live prediction.
 archived=sorted(by_key.values(),key=lambda g:g["scheduledStart"])
 prior_snap=read("live/soccer-snapshots.json",[])
 prior_f=read("live/soccer-forecasts.json",[])
 snaps=append_unique(prior_snap,[snapshot(g) for g in normalized],"snapshotId")
 results=[]
 for g in normalized:
  f=reforecast(g,archived+legacy,when)
  if f:results.append(f)
 forecasts=append_unique(prior_f,results,"forecastId")
 recorded_outcomes=append_unique(read("live/soccer-outcomes.json",[]),
  settle_forecasts(forecasts,archived),"forecastId")
 learning_report=evaluation(recorded_outcomes)
 odds={code:empirical_red_rate(archived,code,when) for code in LEAGUES.values()}
 # Small rolling current-state index; full distinct snapshots stay immutable.
 latest={}
 for g in normalized:
  existing=latest.get(g["gameKey"])
  if not existing or existing["observedAt"]<=g["observedAt"]:latest[g["gameKey"]]=g
 status={"version":"V4.0.9","observedAt":when,"source":SOURCE,
  "scoreboards":len(checks),"scoreboardsFailed":sum(not c["success"] for c in checks),
  "liveGamesSeen":len(live),"liveSummariesReceived":sum(x["live"] for x in normalized),
  "summaryRequestsFailed":failures,"historicalSummaryBackfillRequests":min(24,len(historical_missing)),
  "completedSummariesStored":len(archived),
  "distinctGameStates":len(snaps),"realSavedReforecasts":len(forecasts),
  "gradedRealLiveReforecasts":len(recorded_outcomes),
  "preMatchInjuryOdds":"not estimated: no verified injury exposure denominator",
  "outcomeProbabilitiesCalibrated":False}
 for path,value in [("live/soccer-games.json",archived),("live/soccer-snapshots.json",snaps),
  ("live/soccer-forecasts.json",forecasts),("live/soccer-outcomes.json",recorded_outcomes),
  ("live/soccer-learning-report.json",learning_report),
  ("live/soccer-latest.json",{"generatedAt":when,"games":latest}),("live/soccer-event-odds.json",odds),
  ("live/soccer-live-status.json",status)]:
  write(path,value)
 print(json.dumps(status))
if __name__=="__main__":run()
