#!/usr/bin/env python3
"""V3.7.6 bounded, auditable NFL 2026 season scoreboard backfill.

Restores missing completed-game data to unified-events.json using public ESPN
date-scoped scoreboards. Only final numeric scores are accepted. Never claims
independent provider, injury, personnel or play-level validation.
"""
from concurrent.futures import ThreadPoolExecutor,as_completed
import datetime as dt
import json
import os
from pathlib import Path
import urllib.error
import urllib.request
from stage1_collect import normalize_event

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"research-ledger/unified-events.json"
STATUS=ROOT/"research-ledger/nfl-backfill-status.json"
UTC=dt.timezone.utc
YEAR=2026
START=dt.date(YEAR,9,1)
END=dt.date(YEAR,12,31)
MAX_REQUESTS=125

def get(url):
 req=urllib.request.Request(url,headers={"User-Agent":"CurrentscyPicksSeasonAudit/1.0","Accept":"application/json"})
 with urllib.request.urlopen(req,timeout=15) as r:return json.load(r)
def valid(row):
 if row.get("sport")!="nfl" or not row.get("completed"):return False
 if not row.get("eventKey") or len(row.get("teams") or [])!=2:return False
 teams=row["teams"]
 return (all(t.get("sourceTeamId") and t.get("score") is not None and
             str(t["score"]).isdigit() for t in teams) and
         len({str(t.get("sourceTeamId")) for t in teams})==2)
def fetch_day(day,fetch=get,seen_at=None):
 stamp=(seen_at or dt.datetime.now(UTC)).isoformat()
 date=day.strftime("%Y%m%d")
 url=f"https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates={date}&limit=300"
 data=fetch(url)
 rows=[]
 for event in data.get("events") or []:
  if not event.get("id"):continue
  year=event.get("season") or {}
  if year.get("type") not in (2,"2") or year.get("year") not in (YEAR,str(YEAR)):continue
  row=normalize_event(event,"nfl",stamp,url)
  if valid(row):rows.append(row)
 return rows
def join(old,new):
 previous={x["eventKey"]:x for x in old if isinstance(x,dict) and x.get("eventKey")}
 added,changed=0,0
 for row in new:
  if not valid(row):continue
  prior=previous.get(row["eventKey"])
  if prior and prior.get("completed"):
   # Completed scores are immutable unless the provider reports a different
   # numeric final. Never silently revise already archived final history.
   priorScore={t["sourceTeamId"]:str(t["score"]) for t in prior.get("teams",[]) if t.get("sourceTeamId")}
   newScore={t["sourceTeamId"]:str(t["score"]) for t in row["teams"]}
   if priorScore==newScore:continue
   # Keep first observed final score and report a provider conflict to review.
   changed+=1
   continue
  if prior:
   previous[row["eventKey"]]={**row,
    "firstObservedAt":prior.get("firstObservedAt") or prior.get("observedAt") or row["observedAt"],
    "lastObservedAt":row["observedAt"],
    "observationCount":int(prior.get("observationCount") or 1)+1}
  else:
   previous[row["eventKey"]]={**row,"firstObservedAt":row["observedAt"],
    "lastObservedAt":row["observedAt"],"observationCount":1}
   added+=1
 return sorted(previous.values(),key=lambda x:x["eventKey"]),added,changed

def planned_days(now,before):
 # This historical repair has a fixed calendar scope, not a current-year
 # dependency. After rollover, recheck the final date at most once, then
 # reuse the completed receipt. The normal live collectors own new games.
 today=min(now.date(),END)
 if today<START:return today,[]
 first=START
 if before.get("year")==YEAR and before.get("complete") is True:
  try:
   through=dt.date.fromisoformat(before["throughDate"])
   captured=dt.datetime.fromisoformat(before["collectedAt"])
   if START<=through<=today:
    if through==today and (now.date()<=END or captured.date()>END):
     return today,[]
    # Revisit the prior last date: it may have still had games in progress.
    first=through
  except (TypeError,ValueError,KeyError):pass
 return today,[first+dt.timedelta(days=i) for i in range((today-first).days+1)]

def main(now=None,fetch=get):
 now=now or dt.datetime.now(UTC)
 before=json.loads(STATUS.read_text()) if STATUS.exists() else {}
 today,days=planned_days(now,before)
 if not days:
  print(json.dumps({"status":"already-covered","throughDate":today.isoformat()}));return
 if len(days)>MAX_REQUESTS:raise RuntimeError("Backfill exceeded date cap")
 collected,failed=[],[]
 with ThreadPoolExecutor(max_workers=6) as pool:
  futures={pool.submit(fetch_day,day,fetch,now):day for day in days}
  for future in as_completed(futures):
   day=futures[future]
   try:collected.extend(future.result())
   except (urllib.error.URLError,TimeoutError,OSError,ValueError,KeyError,TypeError) as e:
    failed.append({"date":day.isoformat(),"error":type(e).__name__})
 current=json.loads(OUT.read_text()) if OUT.exists() else {"events":[]}
 # A successful incremental refresh can legitimately contain no finals.
 # Only reuse a previously complete, substantial archive; no fake receipts.
 prior_finals=sum(valid(e) for e in current.get("events",[]) if isinstance(e,dict))
 if not collected and not (not failed and before.get("complete") is True and before.get("year")==YEAR and prior_finals>=39):
  raise RuntimeError("No completed regular-season NFL games collected; keep prior ledger intact")
 events,added,conflicts=join(current.get("events",[]),collected)
 timestamp=now.isoformat()
 result={**current,"schemaVersion":1,"updatedAt":timestamp,"events":events}
 output={"schemaVersion":1,"version":"V3.7.6",
  "collectedAt":timestamp,"year":YEAR,"startDate":START.isoformat(),
  "throughDate":today.isoformat(),"dateRequests":len(days),
  "failedDateRequests":len(failed),"failedDates":failed[:40],
  "fetchedFinalRecords":len(collected),"newCompletedGamesAdded":added,
  "existingFinalScoreConflicts":conflicts,
  "nflFinalsInLedger":sum(e.get("sport")=="nfl" and e.get("completed") for e in events),
  "complete":len(failed)==0,
  "sources":"ESPN public scoreboard (single provider, not independently verified)",
  "injuriesVerified":False,"lineupsVerified":False}
 for path,data in [(OUT,result),(STATUS,output)]:
  path.parent.mkdir(parents=True,exist_ok=True)
  temp=path.with_suffix(".tmp")
  temp.write_text(json.dumps(data,indent=2,ensure_ascii=False)+"\n")
  os.replace(temp,path)
 print(json.dumps({k:output[k] for k in ("version","dateRequests","failedDateRequests",
  "fetchedFinalRecords","newCompletedGamesAdded","existingFinalScoreConflicts",
  "nflFinalsInLedger","complete")}))
 if len(failed)>len(days)*0.3:raise RuntimeError("More than 30% of NFL backfill source dates failed")

if __name__=="__main__":main()
