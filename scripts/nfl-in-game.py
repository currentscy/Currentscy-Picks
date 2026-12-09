#!/usr/bin/env python3
"""V4.0.8 NFL replay, overtime-aware tendencies and real halftime/Q3 forecasts.
Single-source ESPN data. Never reconstruct a historical 'live' prediction after
the fact. Archive forecast-bearing game states and verified finals; protect first forecasts.
"""
import concurrent.futures as cf
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import urllib.request

ROOT=Path(__file__).resolve().parents[1]/"research-ledger"/"live"
UTC=dt.timezone.utc
SOURCE="ESPN unofficial scoreboard (single source)"
START=dt.date(2026,9,1)
def now_utc():return dt.datetime.now(UTC)
def iso(x):return x.astimezone(UTC).isoformat().replace("+00:00","Z")
def dateof(s):
 try:return dt.datetime.fromisoformat(s.replace("Z","+00:00")).astimezone(UTC)
 except (TypeError,ValueError,AttributeError):return None
def identity(record):
 return record.get("gameKey")
def url(date):
 return "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates="+date.strftime("%Y%m%d")+"&limit=300"
def fetch(endpoint):
 with urllib.request.urlopen(urllib.request.Request(endpoint,headers={"User-Agent":"CurrentscyPicksNFLReplay/1.0","Accept":"application/json"}),timeout=14) as resp:return json.load(resp)
def scores(event):
 cs=(event.get("competitions") or [{}])[0].get("competitors") or []
 if len(cs)!=2:return None
 teams={}
 for c in cs:
  if c.get("homeAway") not in ("home","away") or not c.get("team",{}).get("id"):return None
  try:
   v=int(c.get("score"))
   if v<0 or v>200:return None
  except (ValueError,TypeError):return None
  lines=c.get("linescores") or []
  q=[]
  for x in lines:
   try:
    score=int(x.get("value",x.get("score")))
    if score<0 or score>75:return None
    q.append(score)
   except (ValueError,TypeError,AttributeError):return None
  teams[c["homeAway"]]={"teamId":str(c["team"]["id"]),"name":c["team"].get("displayName") or "",
   "score":v,"periods":q}
 if set(teams)!=set(("home","away")) or teams["home"]["teamId"]==teams["away"]["teamId"]:return None
 return teams
def normalize(event,observed):
 if not event.get("id") or not dateof(event.get("date")):return None
 teams=scores(event)
 if not teams:return None
 status=event.get("status") or {};typ=status.get("type") or {}
 raw=str(typ.get("name") or "")
 complete=typ.get("completed") is True and "FINAL" in raw.upper()
 # NFL 2026: no game states from before 2026 season are fabricated.
 game={"gameKey":"nfl:"+str(event["id"]),"gameId":str(event["id"]),
  "scheduledStart":event.get("date"),"observedAt":observed,"status":raw,
  "period":status.get("period"),"clock":status.get("displayClock"),
  "complete":complete,"teams":teams,"source":SOURCE,
  "sourceUrl":url(dateof(event["date"]).date())}
 return game
def valid_final(game):
 if not game.get("complete"):return False
 teams=game["teams"]
 try:
  ap,hp=teams["away"]["periods"],teams["home"]["periods"]
  # An NFL overtime final can have period 5 (or more). Excluding it hides
  # actual lead losses and comebacks from the situational-learning archive.
  return (4<=len(ap)<=8 and len(ap)==len(hp) and
   all(isinstance(v,int) and 0<=v<=75 for v in ap+hp) and
   sum(ap)==teams["away"]["score"] and sum(hp)==teams["home"]["score"])
 except (KeyError,TypeError):return False
def game_metrics(game):
 if not valid_final(game):return []
 a,h=game["teams"]["away"],game["teams"]["home"]
 rows=[]
 for own,opp in ((a,h),(h,a)):
  os,ds=own["periods"],opp["periods"]
  q2=sum(os[:2])-sum(ds[:2]);q3=sum(os[:3])-sum(ds[:3])
  final=sum(os)-sum(ds)
  regMargin=sum(os[:4])-sum(ds[:4])
  overtime=len(os)>4
  rows.append({"gameKey":game["gameKey"],"start":game["scheduledStart"],"teamId":own["teamId"],
   "opponentId":opp["teamId"],"team":own["name"],"opponent":opp["name"],
   "halftimeMargin":q2,"endQ3Margin":q3,"regulationMargin":regMargin,"finalMargin":final,
   "half2Differential":sum(os[2:4])-sum(ds[2:4]),"q4Differential":os[3]-ds[3],
   "overtimeDifferential":sum(os[4:])-sum(ds[4:]),
   "overtimeGame":overtime,"lostInOvertime":overtime and regMargin==0 and final<0,
   "leadAtHalfLost":q2>0 and final<0,"leadAfterQ3Lost":q3>0 and final<0,
   "comebackFromHalf":q2<0 and final>0,"comebackFromQ3":q3<0 and final>0,
   "half2For":sum(os[2:4]),"half2Against":sum(ds[2:4]),
   "q4For":os[3],"q4Against":ds[3]})
 return rows
def profiles(games,asof=None):
 rows={}
 for g in games:
  if not valid_final(g):continue
  t=dateof(g["scheduledStart"])
  if asof is not None and (not t or t>=asof):continue
  for r in game_metrics(g):rows.setdefault(r["teamId"],[]).append(r)
 def avg(rs,k):return round(sum(x[k] for x in rs)/len(rs),2) if rs else None
 result={}
 for k,rs in rows.items():
  rs.sort(key=lambda r:r["start"],reverse=True)
  recent=rs[:8]
  ahead=[x for x in recent if x["halftimeMargin"]>0]
  behind=[x for x in recent if x["halftimeMargin"]<0]
  q3ahead=[x for x in recent if x["endQ3Margin"]>0]
  q3behind=[x for x in recent if x["endQ3Margin"]<0]
  result[k]={"teamId":k,"team":recent[0]["team"],"games":len(rs),"recentN":len(recent),
   "recentSecondHalfMargin":avg(recent,"half2Differential"),
   "recentFourthQuarterMargin":avg(recent,"q4Differential"),
   "recentQ4For":avg(recent,"q4For"),"recentQ4Against":avg(recent,"q4Against"),
   "overtimeGames":sum(x["overtimeGame"] for x in recent),
   "overtimeLosses":sum(x["lostInOvertime"] for x in recent),
   "regulationHalftimeLeadsLost":sum(x["halftimeMargin"]>0 and x["regulationMargin"]<0 for x in recent),
   "halftimeLeadGames":len(ahead),"halftimeLeadsLost":sum(x["leadAtHalfLost"] for x in ahead),
   "halftimeDeficitGames":len(behind),"halftimeComebacks":sum(x["comebackFromHalf"] for x in behind),
   "q3LeadGames":len(q3ahead),"q3LeadsLost":sum(x["leadAfterQ3Lost"] for x in q3ahead),
   "q3DeficitGames":len(q3behind),"q3Comebacks":sum(x["comebackFromQ3"] for x in q3behind),
   "examples":[{"gameKey":x["gameKey"],"opponent":x["opponent"],"halftimeMargin":x["halftimeMargin"],
    "endQ3Margin":x["endQ3Margin"],"regulationMargin":x["regulationMargin"],
    "finalMargin":x["finalMargin"],"overtimeGame":x["overtimeGame"]} for x in recent[:6]]}
 return result
def future_segments(games,teamId,opponentId,start,checkpoint,current=None):
 asof=dateof(start)
 if not asof:return None
 # Only finals from BEFORE the game; no retrospective live model fitting.
 historic=sorted((g for g in games if valid_final(g) and dateof(g["scheduledStart"])<asof),
  key=lambda g:g["scheduledStart"])
 n=2 if checkpoint=="halftime" else 3
 out=[]
 for team,opp in ((teamId,opponentId),(opponentId,teamId)):
  own,oppAllowed,ownConditional,allowedConditional=[],[],[],[]
  margin=0
  if current:
   margin=current["away"]-current["home"]
   if team==opponentId:margin=-margin
  def same_situation(v):
   return (v>0)==(margin>0) if margin!=0 and v!=0 else v==0 and margin==0
  for g in historic:
   for side in ("home","away"):
    x=g["teams"][side];y=g["teams"]["home" if side=="away" else "away"]
    pastMargin=sum(x["periods"][:n])-sum(y["periods"][:n])
    if x["teamId"]==team:
     own.append(x["periods"])
     if current is not None and same_situation(pastMargin):
      ownConditional.append(x["periods"])
    if x["teamId"]==opp:
     # Scoring conceded by opponent defense, not its offensive points.
     oppAllowed.append(y["periods"])
     if current is not None and same_situation(-pastMargin):
      allowedConditional.append(y["periods"])
  own=own[-8:];oppAllowed=oppAllowed[-8:]
  if len(own)<5 or len(oppAllowed)<5:return None
  ownConditional=ownConditional[-8:];allowedConditional=allowedConditional[-8:]
  per=[]
  for i in (range(2,4) if checkpoint=="halftime" else [3]):
   baseAttack=sum(x[i] for x in own)/len(own)
   baseDefense=sum(x[i] for x in oppAllowed)/len(oppAllowed)
   # If >=3 comparable previous game states exist, shrink their effect
   # 40% toward the full-history attack and defense expectation.
   if len(ownConditional)>=3:
    attack=.6*baseAttack+.4*sum(x[i] for x in ownConditional)/len(ownConditional)
   else:attack=baseAttack
   if len(allowedConditional)>=3:
    defense=.6*baseDefense+.4*sum(x[i] for x in allowedConditional)/len(allowedConditional)
   else:defense=baseDefense
   per.append((attack+defense)/2)
  out.append(per)
 return out
def snapshot(game,observed):
 # Distinct states only. Repeated no-change polls must not balloon the ledger.
 compact={"gameKey":game["gameKey"],"status":game["status"],
  "period":game["period"],"clock":game["clock"],
  "teams":game["teams"],"complete":game["complete"]}
 digest=hashlib.sha256(json.dumps(compact,sort_keys=True).encode()).hexdigest()
 return {"snapshotId":digest,"observedAt":observed,**compact,"source":SOURCE,"sourceUrl":game["sourceUrl"]}
def merge(old,new,key):
 out=list(old);keys={x[key] for x in old if isinstance(x,dict) and key in x}
 for row in new:
  if row[key] not in keys:out.append(row);keys.add(row[key])
 return out
def checkpoint_forecast(game,games,observed):
 at,start=dateof(observed),dateof(game.get("scheduledStart"))
 if not at or not start or at<start:return None
 status=game["status"]
 period=game.get("period")
 ended=status in ("STATUS_END_PERIOD","STATUS_END_QUARTER")
 if status=="STATUS_HALFTIME":cp="halftime"
 elif ended and period==3:cp="q3"
 elif status=="STATUS_IN_PROGRESS" and period in (3,4):cp="live-q3" if period==3 else "live-q4"
 else:return None
 if game["complete"]:return None
 cs=game["teams"];a,h=cs["away"],cs["home"]
 n=2 if cp=="halftime" else 3 if period==3 else 4
 if not all(len(x["periods"])>=n and sum(x["periods"][:n])==x["score"] for x in (a,h)):return None
 if any(any(v!=0 for v in x["periods"][n:]) for x in (a,h)):return None
 if cp=="halftime":
  hist=future_segments(games,a["teamId"],h["teamId"],game["scheduledStart"],
   "halftime",{"away":a["score"],"home":h["score"]})
 elif cp in ("q3","live-q4"):
  q3score={"away":sum(a["periods"][:3]),"home":sum(h["periods"][:3])}
  hist=future_segments(games,a["teamId"],h["teamId"],game["scheduledStart"],"q3",q3score)
 else:
  halfscore={"away":sum(a["periods"][:2]),"home":sum(h["periods"][:2])}
  hist=future_segments(games,a["teamId"],h["teamId"],game["scheduledStart"],"halftime",halfscore)
 if not hist:return None
 fraction=1.0
 if cp in ("live-q3","live-q4"):
  clock=str(game.get("clock") or "")
  parts=clock.split(":")
  if len(parts)!=2 or not all(x.isdigit() for x in parts):return None
  seconds=int(parts[0])*60+int(parts[1])
  if seconds<=0 or seconds>900:return None
  fraction=seconds/900
 remaining=[]
 for q in hist:
  if cp=="live-q3":
   # Current Q3 score is already observed; only forecast the fraction
   # of Q3 that is left, plus all of Q4.
   remainder=q[0]*fraction+q[1]
  elif cp=="live-q4":remainder=q[0]*fraction
  else:remainder=sum(q)
  remaining.append(max(0,int(round(remainder))))
 remainingAway,remainingHome=remaining
 pa=a["score"]+remainingAway;ph=h["score"]+remainingHome
 key=game["gameKey"]+":"+cp
 if cp.startswith("live-"):
  key+=":"+snapshot(game,observed)["snapshotId"][:16]
 return {"forecastId":key,"gameKey":game["gameKey"],"checkpoint":cp,
  "predictedAt":observed,"sourceStatus":status,"sourceClock":game.get("clock"),
  "scheduledStart":game["scheduledStart"],
  "atCheckpoint":{"away":a["score"],"home":h["score"]},
  "remainingProjection":{"away":remainingAway,"home":remainingHome},
  "revisedFinal":{"away":pa,"home":ph},
  "historicalContext":{k:profiles(games,dateof(game["scheduledStart"])).get(k) for k in (a["teamId"],h["teamId"])},
  "source":SOURCE,"sourceUrl":game["sourceUrl"],"calibrated":False,
  "note":"Live observed-score update. Historical period offense/defense, score state, and remaining quarter clock used. Clock prorating is a model assumption; not a calibrated betting edge."}
def settle(forecasts,games):
 final={g["gameKey"]:g for g in games if valid_final(g)}
 result=[]
 for f in forecasts:
  g=final.get(f["gameKey"])
  if not g:continue
  a=g["teams"]["away"]["score"];h=g["teams"]["home"]["score"]
  p=f["revisedFinal"]
  result.append({"forecastId":f["forecastId"],"gameKey":f["gameKey"],
   "actualFinal":{"away":a,"home":h},
   "absoluteError":{"away":abs(a-p["away"]),"home":abs(h-p["home"])},
   "winnerCorrect":(a>h)==(p["away"]>p["home"]) if a!=h and p["away"]!=p["home"] else None,
   "source":SOURCE})
 return result
def read(path,default):
 try:return json.loads((ROOT/path).read_text())
 except (OSError,ValueError):return default
def write(path,data):
 p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
 body=(json.dumps(data,sort_keys=True,separators=(",",":"),ensure_ascii=False) if path=="nfl-snapshots.json" else json.dumps(data,sort_keys=True,indent=2,ensure_ascii=False))+"\n"
 if p.exists() and p.read_text()==body:return False
 temp=p.with_suffix(".tmp");temp.write_text(body);os.replace(temp,p);return True
def run(now=None,fetcher=fetch):
 now=now or now_utc();observed=iso(now)
 old=read("nfl-games.json",[])
 # First launch backfills completed 2026 games (actual final linescores, NOT fake snapshots).
 audit=read("nfl-overtime-backfill.json",{})
 lastAttempt=dateof(audit.get("attemptedAt")) if audit else None
 needsRescan=not audit.get("completed") and (lastAttempt is None or now-lastAttempt>=dt.timedelta(hours=24))
 if not old or needsRescan:
  # One-time full-season audit rescues OT finals excluded by prior len==4 rule.
  # Retry a failed archive pass at most once daily, not every 15-minute poll.
  days=[START+dt.timedelta(days=i) for i in range(max(0,(now.date()-START).days+1))]
 else:
  # Frequent in-game jobs only need yesterday/today/tomorrow.
  # The hourly reconciliation revisits the last nine days, and the
  # initial full-season pass has already recovered old overtime finals.
  interval=range(-1,2) if os.getenv("CURRENTSCY_LIVE_POLL")=="1" else range(-9,2)
  days=[now.date()+dt.timedelta(days=x) for x in interval]
 days=[day for day in days if day<=now.date()+dt.timedelta(days=1)]
 gathered=[];failed=0
 with cf.ThreadPoolExecutor(max_workers=6) as pool:
  futures=[pool.submit(fetcher,url(day)) for day in days]
  for future in cf.as_completed(futures):
   try:
    raw=future.result()
    for event in raw.get("events") or []:
     row=normalize(event,observed)
     if row:gathered.append(row)
   except (OSError,ValueError,TypeError,TimeoutError):failed+=1
 if not gathered:raise RuntimeError("No NFL event observations; preserving prior history")
 final=dict((g["gameKey"],g) for g in old)
 updates=[]
 for g in gathered:
  prev=final.get(g["gameKey"])
  if valid_final(g):
   if prev and valid_final(prev) and prev["teams"]!=g["teams"]:
    continue  # first final immutable; provider correction requires review
   final.setdefault(g["gameKey"],g)
  if prev is None and not valid_final(g):pass
  elif prev and not valid_final(prev) and valid_final(g):final[g["gameKey"]]=g
  if valid_final(g):updates.append(snapshot(g,observed))
 games=sorted((x for x in final.values() if valid_final(x)),key=lambda x:x["scheduledStart"])
 if needsRescan or not old:
  audit={"attemptedAt":observed,"completed":failed==0,
   "failedDateRequests":failed,"queriedDates":len(days),
   "note":"Only actual recorded finals, never reconstructed pregame or halftime predictions."}
 # The full-season scan status and timestamp describe the original scan,
 # but the counters must describe the current final-game archive.
 audit={**audit,"actualNFLFinals":len(games),
  "overtimeFinalsIncluded":sum(len(g["teams"]["away"]["periods"])>4 for g in games)}
 write("nfl-overtime-backfill.json",audit)
 priorSnaps=read("nfl-snapshots.json",[])
 saved=read("nfl-forecasts.json",[])
 # Keep only states that support a persisted forecast or a verified final.
 # The publisher retains historical forecast-capable and final snapshots.
 # Live score polling itself remains unchanged.
 seen_forecasts={f["forecastId"] for f in saved if isinstance(f,dict) and f.get("forecastId")}
 candidates=[]
 for g in gathered:
  v=checkpoint_forecast(g,games,observed)
  if not v or v["forecastId"] in seen_forecasts:continue
  candidates.append(v);seen_forecasts.add(v["forecastId"])
  updates.append(snapshot(g,observed))
 snaps=merge(priorSnaps,updates,"snapshotId")
 forecasts=merge(saved,candidates,"forecastId")
 outcomes=merge(read("nfl-outcomes.json",[]),settle(forecasts,games),"forecastId")
 teamStats=profiles(games)
 write("nfl-games.json",games)
 write("nfl-snapshots.json",snaps)
 write("nfl-forecasts.json",forecasts)
 write("nfl-outcomes.json",outcomes)
 write("nfl-tendencies.json",{"source":SOURCE,"gamesAnalyzed":len(games),"teams":teamStats,
  "limitations":"Historical results are observations, not saved pregame forecasts. Correlation is not a proven coaching, conditioning or scheme cause."})
 summary={}
 for row in snaps:
  key=row.get("gameKey","").removeprefix("nfl:")
  if not key:continue
  entry=summary.setdefault(key,{"recordings":0,"lastObservedAt":row["observedAt"],
   "statuses":[]})
  entry["recordings"]+=1
  entry["statuses"].append(row["status"])
  if row["observedAt"]>entry["lastObservedAt"]:entry["lastObservedAt"]=row["observedAt"]
 for entry in summary.values():
  entry["statuses"]=list(dict.fromkeys(entry["statuses"]))
 write("nfl-snapshot-summary.json",{"source":SOURCE,"games":summary})
 print(json.dumps({"scannedDays":len(days),"failedDays":failed,"actualNFLFinals":len(games),
  "retainedSnapshots":len(snaps),"newSnapshots":len(snaps)-len(priorSnaps),
  "liveCheckpointForecasts":len(forecasts),"newCheckpointForecasts":len(forecasts)-len(saved),
  "settledCheckpointForecasts":len(outcomes),
  "overtimeFinals":sum(len(g["teams"]["away"]["periods"])>4 for g in games)}))
if __name__=="__main__":run()
