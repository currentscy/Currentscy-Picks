#!/usr/bin/env python3
"""Stage 5: append-only pregame snapshot capture and verified final-score evidence.

No forecasts are generated. This captures the evidence needed to evaluate
real model exports in later runs, without touching live website predictions.
"""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
STAGE1=ROOT/"research-ledger"/"stage1"/"latest.json"
ARCHIVE=ROOT/"research-ledger"/"stage5"/"snapshots"
INDEX=ROOT/"research-ledger"/"stage5"/"manifest.json"
UTC=dt.timezone.utc

def instant(value):
    try:
        v=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
        return v.astimezone(UTC) if v.tzinfo else None
    except (AttributeError,ValueError):return None

def payload_digest(payload):
    return hashlib.sha256(json.dumps(payload,sort_keys=True,separators=(",",":")).encode()).hexdigest()

def nfl_state_digest(payload):
    # Keep the original evidence timestamp in the immutable object, but do
    # not treat polling time or team ordering as a change in NFL game state.
    state={k:v for k,v in payload.items() if k!="sourceObservedAt"}
    state["teams"]=sorted(state["teams"],key=lambda t:(str(t.get("homeAway")),str(t.get("sourceTeamId"))))
    return payload_digest(state)

def load_legacy_payload(entry):
    digest=entry.get("digest")
    if not isinstance(digest,str) or len(digest)!=64 or any(c not in "0123456789abcdef" for c in digest):
        return None
    try:
        payload=json.loads((ARCHIVE/(digest+".json")).read_text())
        return payload if payload_digest(payload)==digest else None
    except (OSError,ValueError,TypeError):
        return None

def snapshot(stage1,existing=None,now=None,legacy_loader=None):
    now=now or dt.datetime.now(UTC)
    existing=existing or {"schemaVersion":5,"entries":[]}
    entries=list(existing.get("entries") or [])
    known={x.get("digest") for x in entries}
    nfl_states={}
    for entry in entries:
        if str(entry.get("gameKey", "")).startswith("nfl:"):
            nfl_states.setdefault((entry.get("gameKey"),entry.get("phase")),[]).append(entry)
    checked_states={}
    records=[]
    for e in stage1.get("events") or []:
        start=instant(e.get("scheduledStart"))
        observed=instant(e.get("observedAt"))
        if not start or not observed or observed>now or not e.get("eventKey") or not e.get("sourceUrl","").startswith("https://"):
            continue
        # A source timestamp after kickoff cannot establish pregame knowledge.
        phase="pregame" if observed<start else "postgame"
        if phase=="postgame" and e.get("completed") is not True:
            continue
        teams=e.get("teams") or []
        if len(teams)!=2 or not all(t.get("sourceTeamId") for t in teams):
            continue
        if phase=="postgame" and not all(t.get("score") is not None for t in teams):
            continue
        payload={"schemaVersion":5,"gameKey":e["eventKey"],"sport":e.get("sport"),
                 "phase":phase,"scheduledStart":e["scheduledStart"],
                 "sourceObservedAt":e["observedAt"],"sourceUrl":e["sourceUrl"],
                 "teams":[{"sourceTeamId":t.get("sourceTeamId"),"homeAway":t.get("homeAway"),
                           "score":t.get("score") if phase=="postgame" else None} for t in teams],
                 "completed":phase=="postgame"}
        digest=payload_digest(payload)
        if digest in known:continue
        state_digest=None
        if payload["sport"]=="nfl":
            key=(payload["gameKey"],phase)
            if key not in checked_states:
                states=set()
                for entry in nfl_states.get(key,[]):
                    state=entry.get("stateDigest")
                    if state:
                        states.add(state)
                    elif legacy_loader is not None:
                        old=legacy_loader(entry)
                        if (isinstance(old,dict) and old.get("sport")=="nfl" and
                            old.get("gameKey")==key[0] and old.get("phase")==key[1] and
                            isinstance(old.get("teams"),list)):
                            states.add(nfl_state_digest(old))
                checked_states[key]=states
            state_digest=nfl_state_digest(payload)
            if state_digest in checked_states[key]:continue
            checked_states[key].add(state_digest)
        records.append((digest,payload))
        entry={"digest":digest,"gameKey":e["eventKey"],"phase":phase,
               "sourceObservedAt":e["observedAt"],"path":f"snapshots/{digest}.json"}
        if state_digest is not None:entry["stateDigest"]=state_digest
        entries.append(entry)
        known.add(digest)
    return {"schemaVersion":5,"entries":entries},records

def main():
    if not STAGE1.exists():raise SystemExit("No Stage 1 source snapshot")
    source=json.loads(STAGE1.read_text())
    old=json.loads(INDEX.read_text()) if INDEX.exists() else None
    manifest,records=snapshot(source,old,legacy_loader=load_legacy_payload)
    ARCHIVE.mkdir(parents=True,exist_ok=True)
    for digest,payload in records:
        dest=ARCHIVE/(digest+".json")
        # Exclusive create: existing evidence cannot be silently overwritten.
        try:
            with dest.open("x") as f:json.dump(payload,f,indent=2);f.write("\n")
        except FileExistsError:
            if json.loads(dest.read_text())!=payload:raise RuntimeError("Snapshot hash collision or corruption")
    INDEX.parent.mkdir(parents=True,exist_ok=True)
    temp=INDEX.with_suffix(".json.tmp")
    temp.write_text(json.dumps(manifest,indent=2)+"\n")
    os.replace(temp,INDEX)
    print(json.dumps({"newSnapshots":len(records),"totalSnapshots":len(manifest["entries"]),
                      "modelPredictionsCaptured":0,"liveModelChanged":False}))

if __name__=="__main__":main()
