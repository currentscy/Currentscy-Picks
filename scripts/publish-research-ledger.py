#!/usr/bin/env python3
"""V3.7.6 conflict-safe publisher for GitHub Actions research ledger.

Never rebase commits that modify research-ledger JSON onto moving main.
Stage only files changed by THIS job, fetch latest main, reapply and reconcile
without deleting immutable forecasts and outcomes. Retry rejected pushes.
Runs only on main. No external Python dependencies.
"""
from __future__ import annotations
import datetime as dt
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

ROOT=Path(__file__).resolve().parents[1]
LEDGER=ROOT/"research-ledger"
IMMUTABLE={
 "tennis/forecasts.json":("forecastId","matchId"),
 "tennis/learning-matchups.json":("matchId",),
 "tennis/outcomes.json":("forecastId","matchId"),
 "stage3/pregame-predictions.json":("predictionId", "gameKey", "market", "modelVersion"),
 "stage3/verified-outcomes.json":("predictionId",),
 "live/nfl-snapshots.json":("snapshotId",),
 "live/nfl-forecasts.json":("forecastId",),
 "live/nfl-outcomes.json":("forecastId",),
 "live/nfl-games.json":("gameKey",),
 "live/soccer-snapshots.json":("snapshotId",),
 "live/soccer-forecasts.json":("forecastId",),
 "live/soccer-games.json":("gameKey",),
 "live/soccer-outcomes.json":("forecastId",),
}
COMPACT_ARCHIVES={"tennis/forecasts.json","tennis/learning-matchups.json","tennis/outcomes.json",
                  "stage3/game-index.json","stage3/pregame-predictions.json","stage3/verified-outcomes.json",
                  "live/nfl-forecasts.json","live/nfl-games.json","live/nfl-outcomes.json",
                  "live/soccer-snapshots.json","live/soccer-forecasts.json",
                  "live/soccer-games.json","live/soccer-outcomes.json"}
TIME_KEYS=("generatedAt","collectedAt","updatedAt","observedAt","asOf","lastRun","timestamp","sourceObservedAt")

def git(*args, check=True):
 p=subprocess.run(["git",*args],cwd=ROOT,encoding="utf-8",capture_output=True)
 if check and p.returncode:
  raise RuntimeError(f"git {args[0]} failed: {p.stderr[-1200:]}")
 return p

def parse_time(value):
 if not isinstance(value,str):return None
 try:
  result=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
  return result.astimezone(dt.timezone.utc) if result.tzinfo else None
 except ValueError:return None

def latest_time(value):
 if not isinstance(value,dict):return None
 candidates=[parse_time(value.get(k)) for k in TIME_KEYS]
 if value.get("schemaVersion") and isinstance(value.get("summary"),dict):
  candidates.append(parse_time(value["summary"].get("updatedAt")))
 return max((v for v in candidates if v is not None),default=None)

def identity(record, fields):
 if not isinstance(record,dict):return None
 # Canonical immutable records: NEVER alter an existing prediction/outcome.
 for key in fields:
  if record.get(key):return (key,str(record[key]))
 return None

def merge_immutable(remote, local, fields):
 if not isinstance(remote,list):return local
 if not isinstance(local,list):return remote
 out=list(remote)
 keys={identity(item,fields) for item in remote}
 for item in local:
  k=identity(item,fields)
  if k and k not in keys:
   out.append(item);keys.add(k)
 return out

def merge_matchup_grades(remote, local):
 # Only an unresolved individual result may gain verified evidence. Never
 # replace a verified leg or change a prediction's identity.
 if not isinstance(remote,list) or not isinstance(local,list):
  return merge_immutable(remote,local,('id',))
 import math
 def resolved(x):
  return isinstance(x,dict) and x.get('status') in ('hit','miss') and x.get('marketSettlement') is False and type(x.get('actual')) in (int,float) and math.isfinite(x['actual']) and parse_time(x.get('observedAt')) is not None
 def legs(old,new):
  out=list(old or []);seen={}
  for x in new or []:
   if isinstance(x,dict) and x.get('key'):seen.setdefault(x['key'],[]).append(x)
  for k,items in seen.items():
   if len(items)!=1:continue
   x=items[0];matches=[i for i,v in enumerate(out) if isinstance(v,dict) and v.get('key')==k]
   if not matches:out.append(x)
   elif len(matches)==1 and not resolved(out[matches[0]]) and resolved(x):out[matches[0]]=x
  return out
 out=list(remote);idx={x.get('id'):i for i,x in enumerate(out) if isinstance(x,dict) and x.get('id')}
 for row in local:
  if not isinstance(row,dict) or not row.get('id'):continue
  k=row['id']
  if k not in idx:idx[k]=len(out);out.append(row);continue
  old=out[idx[k]]
  if any(old.get(a)!=row.get(a) for a in ('sport','gameId','source')):continue
  at=parse_time(row.get('observedAt'));prev=parse_time(old.get('observedAt'))
  if at is None:continue
  merged={**old,'legs':legs(old.get('legs'),row.get('legs'))}
  if isinstance(row.get('higherThresholds'),list):merged['higherThresholds']=legs(old.get('higherThresholds'),row['higherThresholds'])
  if isinstance(row.get('playerIntelligenceResearch'),list):merged['playerIntelligenceResearch']=legs(old.get('playerIntelligenceResearch'),row['playerIntelligenceResearch'])
  s=old.get('selectionShadow') or {};n=row.get('selectionShadow') or {}
  if n.get('policy')=='stress-quality-1.05-v1' and (not s or s.get('policy')==n['policy']):
   merged['selectionShadow']={'policy':n['policy'],'legs':legs(s.get('legs'),n.get('legs')),'baselineLegs':legs(s.get('baselineLegs'),n.get('baselineLegs'))}
  if prev is None or at>prev:merged['observedAt']=row['observedAt']
  out[idx[k]]=merged
 return out

def compact_nfl_snapshots(rows):
 # The NFL live model never creates a forecast before halftime. Remove
 # only recognized scheduled/Q1/Q2 polling states, not unknown or final
 # evidence. Old concurrent writers cannot restore those redundant rows.
 if not isinstance(rows,list):return rows
 def redundant(row):
  return (isinstance(row,dict) and isinstance(row.get("snapshotId"),str)
   and str(row.get("gameKey","")).startswith("nfl:") and row.get("complete") is False
   and ((row.get("status")=="STATUS_SCHEDULED" and row.get("period")==0)
    or (row.get("status")=="STATUS_IN_PROGRESS" and row.get("period") in (1,2))))
 return [row for row in rows if not redundant(row)]

def compact_json_bytes(data):
 # Strip only JSON whitespace outside strings: preserve original number
 # lexemes, key ordering, escape sequences, and every record.
 json.loads(data)
 out=bytearray()
 quoted=False
 escaped=False
 for byte in data:
  if quoted:
   out.append(byte)
   if escaped:escaped=False
   elif byte==92:escaped=True
   elif byte==34:quoted=False
  elif byte==34:
   quoted=True
   out.append(byte)
  elif byte not in (9,10,13,32):out.append(byte)
 return bytes(out)+b"\n"

TENNIS_HISTORY_CACHE={"tennis/history-atp.json","tennis/history-wta.json"}
TENNIS_SUPPLEMENT_CACHE={"tennis/supplement-atp.json","tennis/supplement-wta.json"}
def tennis_retention(relative,incoming,remote):
 # Reject pre-retention writers, even when an old job races with a cleanup.
 def valid(data):
  try:
   v=json.loads(data) if data is not None else {}
   return v if isinstance(v,dict) else {}
  except (ValueError,UnicodeDecodeError):return {}
 ours,theirs=valid(incoming),valid(remote)
 policy="fixture-and-prediction-proofs-only" if relative in TENNIS_HISTORY_CACHE else "summary-only"
 options=[v for v in (ours,theirs) if v.get("retention")==policy]
 v=max(options,key=lambda x:str(x.get('observedAt') or '')) if options else {}
 if relative in TENNIS_SUPPLEMENT_CACHE:
  out={k:v.get(k) for k in ("observedAt","linked","processedRows")}
  out.update(retention=policy,rows=[])
 else:
  rows=[x for x in v.get("rows",[]) if isinstance(x,dict) and isinstance(x.get("id"),str) and type(x.get("stamp")) in (int,float)]
  unique={x["id"]:x for x in rows}
  upcoming=sorted((x for x in unique.values() if x.get("completed") is False and not x.get("exceptional")),key=lambda x:x["stamp"])[:128]
  proofs=sorted((x for x in unique.values() if x.get("completed") is True),key=lambda x:-x["stamp"])[:128]
  out={"observedAt":v.get("observedAt"),"retention":policy,"rows":[{**x,"stats":[{},{}]} for x in upcoming+proofs]}
 return (json.dumps(out,separators=(",",":"),ensure_ascii=False)+"\n").encode(),"tennis-retention"

def reconcile(relative, incoming: bytes, remote: bytes|None):
 # Tennis summaries may be produced by overlapping research jobs. Skip
 # equivalent descriptive payloads before staging, never operational or
 # immutable evidence; keep a bounded six-hour source observation heartbeat.
 if relative in TENNIS_SUPPLEMENT_CACHE or relative=="tennis/working-evidence-summary.json":
  try:
   old=json.loads(remote) if remote is not None else None
   new=json.loads(incoming)
   if isinstance(old,dict) and isinstance(new,dict):
    a,b=parse_time(old.get("observedAt")),parse_time(new.get("observedAt"))
    valid_policy=relative not in TENNIS_SUPPLEMENT_CACHE or old.get("retention")==new.get("retention")=="summary-only" and old.get("rows")==new.get("rows")==[]
    if valid_policy and a and b and 0<=(b-a).total_seconds()<21600 and {k:v for k,v in old.items() if k!="observedAt"}=={k:v for k,v in new.items() if k!="observedAt"}:
     return remote,"unchanged-tennis-summary"
  except (ValueError,UnicodeDecodeError):pass
 if relative in TENNIS_HISTORY_CACHE or relative in TENNIS_SUPPLEMENT_CACHE:return tennis_retention(relative,incoming,remote)
 if relative=="stage3/game-index.json":
  # Both NBA and non-NBA writers keep first-seen fixture metadata.
  # Preserve their disjoint fixtures across concurrent ledger publication.
  try:
   ours=json.loads(incoming)
   theirs=json.loads(remote) if remote is not None else {"schemaVersion":1,"games":[]}
   def valid_index(v):
    return (isinstance(v,dict) and type(v.get("schemaVersion")) is int and v["schemaVersion"]==1
            and isinstance(v.get("games"),list)
            and all(isinstance(g,dict) and isinstance(g.get("gameKey"),str) and g["gameKey"] for g in v["games"]))
   if not valid_index(ours) or not valid_index(theirs):raise ValueError("invalid game index")
  except (ValueError,UnicodeDecodeError):
   return remote if remote is not None else incoming,"game-index-invalid-schema"
  # First-published metadata wins, including unknown fields for future rollout.
  games=merge_immutable(theirs["games"],ours["games"],("gameKey",))
  result={**ours,**theirs,"games":sorted(games,key=lambda g:g["gameKey"])}
  return (json.dumps(result,separators=(",",":"),ensure_ascii=False)+"\n").encode(),"merged-game-index"
 if relative=="live/nfl-snapshots.json":
  # Reconcile first, then apply the narrow, deterministic retention policy.
  # Preserve all existing forecast-capable and final snapshots.
  try:
   ours=json.loads(incoming)
   theirs=json.loads(remote) if remote is not None else []
  except (ValueError,UnicodeDecodeError):
   return remote if remote is not None else incoming,"nfl-snapshot-unparsed"
  if not isinstance(ours,list) or not isinstance(theirs,list):
   return remote if remote is not None else incoming,"nfl-snapshot-invalid-schema"
  rows=compact_nfl_snapshots(merge_immutable(theirs,ours,("snapshotId",)))
  return (json.dumps(rows,sort_keys=True,separators=(",",":"),ensure_ascii=False)+"\n").encode(),"merged-immutable"

 if remote is None or incoming==remote:
  if relative in COMPACT_ARCHIVES:
   try:return compact_json_bytes(incoming),"new" if remote is None else "unchanged"
   except (ValueError,UnicodeDecodeError):pass
  return incoming,"new" if remote is None else "unchanged"
 if not relative.endswith(".json"):return incoming,"replace-non-json"
 try: ours=json.loads(incoming);theirs=json.loads(remote)
 except (ValueError,UnicodeDecodeError):return incoming,"replace-unparsed"
 if relative in ('tennis/surface-shadow.json','tennis/serve-return-shadow.json','tennis/format-shadow.json','tennis/integrated-learning.json') and isinstance(ours,dict) and isinstance(theirs,dict):
  latest=theirs if latest_time(theirs) and (not latest_time(ours) or latest_time(theirs)>latest_time(ours)) else ours
  captures=merge_immutable(theirs.get('captures',[]),ours.get('captures',[]),('matchId',))
  return (json.dumps({**latest,'captures':captures},separators=(',',':'),ensure_ascii=False)+'\n').encode(),'merged-tennis-surface-shadow'
 if relative=='boxing/latest.json' and isinstance(ours,dict) and isinstance(theirs,dict):
  latest=theirs if latest_time(theirs) and (not latest_time(ours) or latest_time(theirs)>latest_time(ours)) else ours
  return (json.dumps({**latest,'forecasts':merge_immutable(theirs.get('forecasts',[]),ours.get('forecasts',[]),('fixtureId',)),'settlements':merge_immutable(theirs.get('settlements',[]),ours.get('settlements',[]),('fixtureId',))},separators=(',',':'),ensure_ascii=False)+'\n').encode(),'merged-boxing-archive'
 if relative=='tennis/lower-tour-shadow.json' and isinstance(ours,dict) and isinstance(theirs,dict):
  latest=theirs if latest_time(theirs) and (not latest_time(ours) or latest_time(theirs)>latest_time(ours)) else ours
  forecasts=merge_immutable(theirs.get('forecasts',[]),ours.get('forecasts',[]),('matchId',))
  return (json.dumps({**latest,'forecasts':forecasts},separators=(',',':'),ensure_ascii=False)+'\n').encode(),'merged-lower-tour-shadow'
 if relative=='stabilization/coverage.json' and isinstance(ours,dict) and isinstance(theirs,dict):
  checks=dict(theirs.get('checks',{}))
  for key,item in ours.get('checks',{}).items():
   if not isinstance(item,dict):continue
   prev=checks.get(key,{})
   old_time=parse_time(prev.get('checkedAt')) if isinstance(prev,dict) else None
   new_time=parse_time(item.get('checkedAt'))
   if new_time and (not old_time or new_time>old_time):checks[key]=item
  latest=ours if not latest_time(theirs) or (latest_time(ours) and latest_time(ours)>=latest_time(theirs)) else theirs
  return (json.dumps({**latest,'checks':checks},separators=(',',':'))+'\n').encode(),'merged-calendar-coverage'
 if relative.startswith('matchup-decisions/soccer-players/predictions/'):return remote,'existing-soccer-player-capture'
 if relative.startswith('matchup-decisions/soccer-players/results/') and isinstance(theirs,dict) and isinstance(ours,dict):
  if theirs.get('id')!=ours.get('id') or theirs.get('capturedAt')!=ours.get('capturedAt'):return remote,'soccer-player-capture-mismatch'
  legs={x['key']:x for x in theirs.get('legs',[]) if isinstance(x,dict) and x.get('key')}
  for x in ours.get('legs',[]):
   if isinstance(x,dict) and x.get('key') and x['key'] not in legs:legs[x['key']]=x
  return (json.dumps({**theirs,'generatedAt':max(theirs.get('generatedAt',''),ours.get('generatedAt','')),'legs':list(legs.values())},separators=(',',':'))+'\n').encode(),'merged-soccer-player-grades'
 if relative.startswith(('daily-player-picks/nba/predictions/','daily-player-picks/nhl/predictions/','daily-player-picks/nhl/matchups/','weekly-player-picks/nfl/predictions/')):return remote,'existing-nba-daily-player-capture'
 if relative.startswith(('daily-player-picks/nba/quotes/','weekly-player-picks/nfl/quotes/')) and isinstance(theirs,dict) and isinstance(ours,dict):
  if theirs.get('capturedAt')!=ours.get('capturedAt'):return remote,'league-quote-capture-mismatch'
  rows={x['key']:x for x in theirs.get('legs',[]) if isinstance(x,dict) and x.get('key')}
  for x in ours.get('legs',[]):
   if isinstance(x,dict) and x.get('key') and x['key'] not in rows:rows[x['key']]=x
  return (json.dumps({**theirs,'generatedAt':max(theirs.get('generatedAt',''),ours.get('generatedAt','')),'legs':list(rows.values())},separators=(',',':'))+'\n').encode(),'merged-league-pregame-quotes'
 if relative.startswith(('daily-player-picks/nba/results/','daily-player-picks/nhl/results/','daily-player-picks/nhl/matchup-results/','weekly-player-picks/nfl/results/')) and isinstance(theirs,dict) and isinstance(ours,dict):
  if theirs.get('gameId')!=ours.get('gameId') or theirs.get('day')!=ours.get('day') or theirs.get('week')!=ours.get('week') or theirs.get('capturedAt')!=ours.get('capturedAt'):return remote,'daily-player-capture-mismatch'
  def resolved_daily(x):
   import math
   return x.get('status') in ('hit','miss') and x.get('marketSettlement') is False and type(x.get('actual')) in (int,float) and math.isfinite(x['actual']) and parse_time(x.get('observedAt')) is not None
  legs={x['key']:x for x in theirs.get('legs',[]) if isinstance(x,dict) and x.get('key')}
  for x in ours.get('legs',[]):
   if isinstance(x,dict) and x.get('key') and (x['key'] not in legs or not resolved_daily(legs[x['key']]) and resolved_daily(x)):legs[x['key']]=x
  return (json.dumps({**theirs,'generatedAt':max(theirs.get('generatedAt',''),ours.get('generatedAt','')),'legs':list(legs.values())},separators=(',',':'))+'\n').encode(),'merged-nba-daily-player-grades'
 if relative.startswith('ncaa/fbs-prospective-captures/'):return remote,'existing-fbs-pregame-capture'
 if relative.startswith('stabilization/selection-captures/'):return remote,'existing-selection-cohort'
 if relative in ('stabilization/prospective/captures.json','stabilization/nfl-weeks.json','unified-competition/captures.json') or relative.startswith('unified-competition/market-captures/'):
  merged=merge_immutable(theirs,ours,('id',))
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-immutable'
 if relative in ('calibration/captures.json','calibration/regulation-proofs.json') or relative.startswith(('tactical-intelligence/fixtures/','tactical-intelligence/history/')):
  merged=merge_immutable(theirs,ours,('id',))
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-immutable'
 if relative.startswith('postgame-diagnosis/records/') or relative=='postgame-diagnosis/contextual-trials.json':
  merged=merge_immutable(theirs,ours,('id',))
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-immutable'
 if relative.startswith(('live-intelligence/history/','live-intelligence/score-captures/')):
  merged=merge_immutable(theirs,ours,('id',))
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-immutable'
 if relative.startswith('upset-revisions/'):
  merged=merge_immutable(theirs,ours,('id',))
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-immutable'
 if relative.startswith(('workload-standard/history/','workload-standard/captures/','workload-standard/results/')):
  merged=merge_immutable(theirs,ours,('id',))
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-immutable'
 if relative.startswith(('matchup-decisions/league-results/','matchup-decisions/results/','matchup-decisions/research-results/','matchup-decisions/factor-results/')):
  merged=merge_matchup_grades(theirs,ours)
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-independent-grades'
 if relative.startswith(('matchup-decisions/league-predictions/','matchup-decisions/predictions/','matchup-decisions/results/','matchup-decisions/reviews/','matchup-decisions/market-results/','matchup-decisions/research-predictions/','matchup-decisions/research-results/','matchup-decisions/factor-predictions/')) or relative.startswith('pick-audit/predictions/') or relative.startswith('pick-audit/results/') or relative.startswith('pick-audit/postgame-reviews/'):
  merged=merge_immutable(theirs,ours,('id',))
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-immutable'
 if relative.startswith('upsets/') and isinstance(theirs,dict) and theirs.get('entries'):return remote,'existing-upset-board'
 if relative.startswith('weekly/nfl/') and isinstance(theirs,dict) and theirs.get('entries'):return remote,'existing-weekly-nfl-board'
 if relative in IMMUTABLE:
  merged=merge_immutable(theirs,ours,IMMUTABLE[relative])
  if relative in COMPACT_ARCHIVES:
   return (json.dumps(merged,separators=(",",":"),ensure_ascii=False)+"\n").encode(),"merged-immutable"
  return (json.dumps(merged,indent=2,ensure_ascii=False)+"\n").encode(),"merged-immutable"
 # Fixture observations are independent of forecasts: retain all identities and earliest sighting.
 if relative.startswith('game-capture/') and relative!='game-capture/coverage.json' and isinstance(ours,dict) and isinstance(theirs,dict) and isinstance(ours.get('fixtures'),list) and isinstance(theirs.get('fixtures'),list) and ours.get('scope')==theirs.get('scope') and ours.get('day')==theirs.get('day'):
  rows={x['id']:x for x in theirs['fixtures'] if isinstance(x,dict) and x.get('id')}
  for item in ours['fixtures']:
   if not isinstance(item,dict) or not item.get('id'):continue
   old=rows.get(item['id'])
   if not old:rows[item['id']]=item;continue
   newer,older=(item,old) if latest_time(item) and (not latest_time(old) or latest_time(item)>=latest_time(old)) else (old,item)
   best=older if older.get('state')=='final-observed' and newer.get('state') not in ('final-observed','exceptional') else newer
   first=min((x for x in (old.get('firstObserved'),item.get('firstObserved')) if x),default=None)
   rows[item['id']]={**best,'firstObserved':first,'reason':newer.get('reason') or older.get('reason')}
  base=ours if latest_time(ours) and (not latest_time(theirs) or latest_time(ours)>=latest_time(theirs)) else theirs
  return (json.dumps({**base,'fixtures':sorted(rows.values(),key=lambda x:(x.get('kickoff',''),x['id']))},separators=(',',':'),ensure_ascii=False)+'\n').encode(),'merged-fixture-observations'
 # Never remove snapshot objects already published under their content hash.
 if relative.startswith("stage5/snapshots/"):return remote,"existing-immutable-snapshot"
 # Keep the first published daily tennis ranking for the Pacific date.
 if relative in ('tennis/daily-top.json','tennis/daily-top-v3.json') and isinstance(ours,dict) and isinstance(theirs,dict) and ours.get('day')==theirs.get('day') and theirs.get('entries'):return remote,'existing-daily-tennis-board'
 if relative.startswith('daily/') and isinstance(ours,dict) and isinstance(theirs,dict) and ours.get('day')==theirs.get('day') and theirs.get('entries'):return remote,'existing-daily-sport-board'
 # Retain the first nonempty NCAA daily board through the same Pacific day.
 if relative=='ncaa/daily-top.json' and isinstance(ours,dict) and isinstance(theirs,dict) and ours.get('day')==theirs.get('day') and theirs.get('days')==1 and (theirs.get('entries') or ours.get('days')!=1):return remote,'existing-daily-ncaa-board'
 if (relative.startswith('soccer-evidence/') or relative.startswith('nfl-winner-evidence/')) and isinstance(ours,dict) and isinstance(theirs,dict) and ours.get('day')==theirs.get('day') and ours.get('weekKey')==theirs.get('weekKey'):
  games=dict(theirs.get('games',{}))
  for key,item in ours.get('games',{}).items():
   prev=games.get(key); current=latest_time(item); earlier=latest_time(prev)
   if current and (not earlier or current>=earlier):games[key]=item
  merged={**(ours if not latest_time(theirs) or (latest_time(ours) and latest_time(ours)>=latest_time(theirs)) else theirs),'games':games}
  return (json.dumps(merged,separators=(',',':'))+'\n').encode(),'merged-soccer-evidence'
 # Report files represent snapshots, not materialized independent evidence.
 # Preserve the freshest actual source observation; do not overwrite it with
 # old results generated in a slower parallel job.
 rt=latest_time(theirs);lt=latest_time(ours)
 if rt and lt and rt>lt:return remote,"kept-newer-remote"
 return incoming,"current-run"

def changed_paths():
 output=git("status","--porcelain","--untracked-files=all","--","research-ledger").stdout
 changed=[]
 for line in output.splitlines():
  if len(line)<4:continue
  raw=line[3:]
  if " -> " in raw:raw=raw.rsplit(" -> ",1)[-1]
  if raw.startswith("research-ledger/") and ".." not in Path(raw).parts:
   changed.append(raw)
 return sorted(set(changed))

def publish(max_retries=12):
 branch=git("branch","--show-current").stdout.strip()
 if branch!="main":raise RuntimeError("Research publisher only runs on main")
 files=changed_paths()
 if not files:
  print(json.dumps({"published":False,"reason":"no-generated-change","branch":branch}))
  return
 with tempfile.TemporaryDirectory(prefix="currentscy-ledger-") as td:
  tmp=Path(td)
  # Store only files actually generated/modified by the running job.
  for name in files:
   source=ROOT/name
   if not source.is_file():continue
   dest=tmp/name
   dest.parent.mkdir(parents=True,exist_ok=True)
   shutil.copyfile(source,dest)
  for attempt in range(1,max_retries+1):
   git("fetch","--no-tags","origin","main")
   git("reset","--hard","origin/main")
   counts={"merged-immutable":0,"kept-newer-remote":0,"current-run":0,"new":0}
   for source in tmp.rglob("*"):
    if not source.is_file():continue
    name=source.relative_to(tmp).as_posix()
    if not name.startswith("research-ledger/"):continue
    target=ROOT/name
    data,reason=reconcile(name[len("research-ledger/"):],source.read_bytes(),
                           target.read_bytes() if target.is_file() else None)
    counts[reason]=counts.get(reason,0)+1
    if not target.is_file() or target.read_bytes()!=data:
     target.parent.mkdir(parents=True,exist_ok=True)
     target.write_bytes(data)
   git("add","-A","--","research-ledger")
   staged=git("diff","--cached","--quiet",check=False)
   if staged.returncode==0:
    print(json.dumps({"published":False,"reason":"already-published-or-stale",
      "attempt":attempt,"changedPaths":len(files),"reconciliation":counts}))
    return
   git("config","user.name","github-actions[bot]")
   git("config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
   git("commit","-m",f"Research ledger: reconcile {len(files)} generated files on main")
   pushed=git("push","origin","HEAD:main",check=False)
   if pushed.returncode==0:
    print(json.dumps({"published":True,"branch":"main","attempt":attempt,
      "generatedPaths":len(files),"reconciliation":counts}))
    return
   if attempt==max_retries:raise RuntimeError(
    f"Research ledger push rejected after {max_retries} reconciliations: {pushed.stderr[-650:]}")
   time.sleep(min(2*attempt,8))

if __name__=="__main__":
 try:publish()
 except Exception as exc:
  print(json.dumps({"published":False,"error":str(exc)[:800]}))
  raise SystemExit(1)
