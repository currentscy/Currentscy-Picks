#!/usr/bin/env python3
"""Read-only historical source inventory; not a semantic or deployment review.

Two machine passes: enumerate every unique historical source path/blob and
independently read/hash every unique blob. Never delete or promote anything.
Run in a full clone with every remote head available, not a shallow checkout.
"""
import hashlib
import json
import re
from pathlib import Path
import subprocess
import sys

SOURCE_SUFFIXES = {".js", ".cjs", ".mjs", ".jsx", ".ts", ".tsx", ".py", ".html",
                   ".css", ".sql", ".yaml", ".yml", ".toml", ".sh", ".md",
                   ".json", ".ipynb", ".r", ".go", ".rs", ".java", ".rb"}
EXCLUDED_ROOTS = {"research-ledger", "node_modules", ".git"}

def git(*args, check=True):
    p = subprocess.run(["git", *args], capture_output=True, check=check)
    return p.stdout

def source_path(p):
    name = Path(p)
    return bool(name.parts and name.parts[0] not in EXCLUDED_ROOTS
                and (name.suffix.lower() in SOURCE_SUFFIXES or
                     name.name in {"Dockerfile", "Makefile", "README", "LICENSE", ".gitignore"}))

def enumerate_history(refs):
    raw = git("log", *refs, "--full-history", "--root", "-m", "--no-renames", "--format=",
              "--raw", "-z", "--no-abbrev", "--diff-filter=ACMT", "--", ".",
              ":(exclude)research-ledger/**", ":(exclude)node_modules/**")
    fields = raw.split(b"\0")
    entries = {}
    for i in range(0, len(fields)-1, 2):
        h = fields[i].strip().split()
        if len(h) != 5 or not h[0].startswith(b":"):
            raise RuntimeError("Unexpected Git raw record")
        p = fields[i+1].decode("utf-8", "surrogateescape")
        if not source_path(p) or h[1] not in (b"100644", b"100755", b"120000"):
            continue
        sha = h[3].decode("ascii")
        entries.setdefault(p, set()).add(sha)
    return entries

SPORT_MARKER = re.compile(rb"(?i)(?:soccer|hockey|\bnhl\b|strikerapi|shootout|premier.league|uefa\.|eng\.1|esp\.1|ita\.1|ger\.1|fra\.1|usa\.1|mex\.1|power.play|faceoff)")
 
def sport_line_fingerprints(data):
    # Content fingerprints only; never emit source text. Matching lines
    # are a triage index, not a semantic code review.
    return {hashlib.sha256(line.strip()).hexdigest() for line in data.splitlines()
            if SPORT_MARKER.search(line)}

def inspect_blobs(blobs):
    results = {}
    sport_lines = {}
    algorithm = git("rev-parse", "--show-object-format").decode().strip()
    # Read full bytes, not only names, sizes, or selected lines. Validate each
    # object against Git's own content ID. This does not imply code understanding.
    with subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE) as proc:
        for sha in sorted(blobs):
            proc.stdin.write((sha+"\n").encode())
            proc.stdin.flush()
            header = proc.stdout.readline().decode().strip().split()
            if len(header) != 3 or header[0] != sha or header[1] != "blob":
                raise RuntimeError("Missing or non-blob historical object: "+sha)
            size = int(header[2])
            data = proc.stdout.read(size)
            if len(data) != size or proc.stdout.read(1) != b"\n":
                raise RuntimeError("Truncated historical blob: "+sha)
            check = hashlib.new(algorithm, ("blob "+str(size)+"\0").encode()+data).hexdigest()
            if check != sha:
                raise RuntimeError("Historical blob hash mismatch: "+sha)
            sport_lines[sha] = sport_line_fingerprints(data)
            results[sha] = {"bytes": size, "lines": data.count(b"\n") + int(bool(data) and not data.endswith(b"\n")),
                            "sha256": hashlib.sha256(data).hexdigest()}
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError("git cat-file failed")
    return results, sport_lines

def main():
    if git("rev-parse", "--is-shallow-repository").strip() != b"false":
        raise RuntimeError("Full Git history required")
    # Pin the advertised heads before fetching. A normal fast-forward during
    # ledger publication must not invalidate a complete historical snapshot.
    refs = {}
    for line in git("ls-remote", "--heads", "origin").decode().splitlines():
        sha, name = line.split()
        refs[name.replace("refs/heads/", "refs/remotes/origin/", 1)] = sha
    if "refs/remotes/origin/main" not in refs:
        raise RuntimeError("Remote main missing")
    git("fetch", "--no-tags", "origin", "+refs/heads/*:refs/remotes/origin/*")
    for name, sha in refs.items():
        fetched = git("rev-parse", "--verify", name).decode().strip()
        if subprocess.run(["git", "merge-base", "--is-ancestor", sha, fetched],
                          capture_output=True).returncode != 0:
            raise RuntimeError("Advertised head missing or rewritten: " + name)
    # Enumerate the exact advertised snapshot, not moving remote-tracking refs.
    main_sha = refs["refs/remotes/origin/main"]
    branches = []
    for name, sha in sorted(refs.items()):
        counts = git("rev-list", "--left-right", "--count", main_sha+"..."+sha).decode().split()
        branches.append({"branch": name.removeprefix("refs/remotes/origin/"), "head": sha,
                         "mainOnlyCommits": int(counts[0]), "branchOnlyCommits": int(counts[1]),
                         "ancestryContainedInMain": int(counts[1]) == 0,
                         "retirementApproved": False})
    entries = enumerate_history(sorted(set(refs.values())))
    blobs, sport_lines = inspect_blobs(set().union(*entries.values()) if entries else set())
    # Compare historical marker-bearing lines against the exact main tree.
    # Shared files without sport markers can still affect these sports.
    current = {}
    for record in git("ls-tree", "-r", "-z", main_sha).split(b"\0"):
        if not record:
            continue
        meta, filename = record.split(b"\t", 1)
        mode, kind, sha = meta.decode("ascii").split()
        if kind == "blob":
            current[filename.decode("utf-8", "surrogateescape")] = sha
    screening = {}
    for path, versions in sorted(entries.items()):
        baseline = sport_lines.get(current.get(path), set())
        matches = {sha: {"matchedLineFingerprints": len(sport_lines[sha]),
                         "notInMainPath": len(sport_lines[sha] - baseline)}
                   for sha in sorted(versions) if sport_lines[sha]}
        if matches:
            screening[path] = {"currentBlob": current.get(path), "versions": matches}
    screening_report = {"matchedPaths": len(screening),
                        "matchedPathBlobPairs": sum(len(v["versions"]) for v in screening.values()),
                        "historicalOnlyLineCandidates": sum(r["notInMainPath"] for v in screening.values() for r in v["versions"].values()),
                        "method": "literal marker screening plus stripped-line SHA-256 comparison, not semantic equivalence",
                        "paths": screening}
    report = {"scope": "all advertised remote branch heads pinned before fetch; source-like files outside generated ledger",
              "main": main_sha, "branches": branches,
              "historicalPaths": len(entries), "uniqueBlobs": len(blobs),
              "pathBlobPairs": sum(map(len, entries.values())),
              "machinePasses": ["history enumeration", "full-byte read and Git hash verification"],
              "semanticReviewComplete": False, "productionParityVerified": False,
              "sourceVersions": {p: sorted(s) for p, s in sorted(entries.items())},
              "blobChecks": blobs, "soccerNhlScreening": screening_report}
    output = Path(sys.argv[1])
    output.write_text(json.dumps(report, separators=(",", ":"), ensure_ascii=True)+"\n")
    print(json.dumps({k: report[k] for k in ("historicalPaths","uniqueBlobs","pathBlobPairs","semanticReviewComplete")}))
    print(json.dumps({k: screening_report[k] for k in ("matchedPaths","matchedPathBlobPairs","historicalOnlyLineCandidates")}))

if __name__ == "__main__":
    main()
