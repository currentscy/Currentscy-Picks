#!/usr/bin/env python3
"""Stage 5: distinct pregame states and verified final-score evidence.

No forecasts are generated. This captures the evidence needed to evaluate
real model exports in later runs, without touching live website predictions.
"""
import datetime as dt
import hashlib
import json
import os
import re
import tempfile
import zipfile
from functools import lru_cache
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

def state_digest_for(payload):
    # Keep the original evidence timestamp in the immutable object, but do
    # not treat polling time or team ordering as a change in observed game state.
    state={k:v for k,v in payload.items() if k!="sourceObservedAt"}
    state["teams"]=sorted(state["teams"],key=lambda t:(str(t.get("homeAway")),str(t.get("sourceTeamId"))))
    return payload_digest(state)

PACK_NAME = "verified-snapshots.zip"


@lru_cache(maxsize=1)
def _pack(path, modified, size):
    # Reuse the central directory when a collection checks older team states.
    return zipfile.ZipFile(path, "r")


def read_snapshot(digest, archive=None):
    """Resolve a logical manifest path in the loose batch or the verified ZIP."""
    archive = ARCHIVE if archive is None else archive
    if not isinstance(digest, str) or not re.fullmatch("[a-f0-9]{64}", digest):
        raise ValueError("Invalid snapshot ID")
    name = digest + ".json"
    loose = archive / name
    if loose.is_file():
        raw = loose.read_bytes()
    else:
        path = archive / PACK_NAME
        info = path.stat()
        raw = _pack(path, info.st_mtime_ns, info.st_size).read("snapshots/" + name)
    data = json.loads(raw)
    if payload_digest(data) != digest:
        raise ValueError("Snapshot digest mismatch")
    return data


def load_legacy_payload(entry):
    try:
        return read_snapshot(entry.get("digest"))
    except (OSError, ValueError, TypeError, KeyError, zipfile.BadZipFile):
        return None


def compact(archive=ARCHIVE, index=INDEX, minimum=500):
    """Only run on a clean checkout. Commit the entire verified change atomically."""
    loose = sorted(archive.glob("*.json"))
    if len(loose) < minimum:
        return {"packed": 0, "loose": len(loose)}
    dest = archive / PACK_NAME
    if archive.is_symlink() or dest.is_symlink() or any(p.is_symlink() for p in loose):
        raise ValueError("Unexpected snapshot link")
    entries = json.loads(index.read_text())["entries"]
    indexed = {e["path"] for e in entries}
    if not indexed or any(e["path"] != "snapshots/"+e["digest"]+".json" for e in entries):
        raise ValueError("Invalid manifest paths")
    checks = {}
    size = 0
    def accept(out, name, data):
        nonlocal size
        if not re.fullmatch(r"snapshots/[a-f0-9]{64}\.json", name):
            raise ValueError("Unexpected snapshot path")
        if payload_digest(json.loads(data)) != Path(name).stem:
            raise ValueError("Snapshot payload mismatch: "+name)
        signature = hashlib.sha256(data).digest()
        if name in checks:
            if checks[name] != signature:
                raise ValueError("Conflicting snapshot bytes")
            return
        checks[name] = signature
        size += len(data)
        # Stable metadata and order avoid rewriting the previous payloads on append.
        out.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)
    with tempfile.TemporaryDirectory(dir=archive) as tmp:
        target = Path(tmp)/PACK_NAME
        with zipfile.ZipFile(target, "x") as out:
            if dest.exists():
                with zipfile.ZipFile(dest) as old:
                    for member in old.infolist():
                        if member.filename in checks:
                            raise ValueError("Duplicate archived member")
                        accept(out, member.filename, old.read(member))
            for p in loose:
                accept(out, "snapshots/"+p.name, p.read_bytes())
        if not indexed.issubset(checks):
            raise ValueError("Missing manifest evidence")
        if target.stat().st_size >= 90_000_000:
            raise ValueError("Split the pack before approaching the Git file limit")
        with zipfile.ZipFile(target) as check:
            if check.namelist() != list(checks):
                raise ValueError("Archive inventory mismatch")
            for name, signature in checks.items():
                if hashlib.sha256(check.read(name)).digest() != signature:
                    raise ValueError("Archive read-back failed")
        _pack.cache_clear()
        os.replace(target, dest)
    for p in loose:
        if hashlib.sha256(p.read_bytes()).digest() != checks["snapshots/"+p.name]:
            raise ValueError("Source changed while packing")
        p.unlink()
    for e in entries:
        if not isinstance(read_snapshot(e["digest"],archive),dict):
            raise ValueError("Reader verification failed")
    return {"packed": len(loose), "verifiedMembers": len(checks),
            "manifestEntries": len(entries), "originalBytes": size, "archiveBytes": dest.stat().st_size}


def snapshot(stage1,existing=None,now=None,legacy_loader=None):
    now=now or dt.datetime.now(UTC)
    existing=existing or {"schemaVersion":5,"entries":[]}
    entries=list(existing.get("entries") or [])
    known={x.get("digest") for x in entries}
    prior_states={}
    for entry in entries:
        prior_states.setdefault((entry.get("gameKey"),entry.get("phase")),[]).append(entry)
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
        if payload["sport"]:
            key=(payload["gameKey"],phase)
            if key not in checked_states:
                states=set()
                for entry in prior_states.get(key,[]):
                    state=entry.get("stateDigest")
                    if state:
                        states.add(state)
                    elif legacy_loader is not None:
                        old=legacy_loader(entry)
                        if (isinstance(old,dict) and old.get("sport")==payload["sport"] and
                            old.get("gameKey")==key[0] and old.get("phase")==key[1] and
                            isinstance(old.get("teams"),list)):
                            states.add(state_digest_for(old))
                checked_states[key]=states
            state_digest=state_digest_for(payload)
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
