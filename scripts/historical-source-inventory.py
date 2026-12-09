#!/usr/bin/env python3
"""Read-only historical source inventory; not a semantic or deployment review.

Two machine passes: enumerate every unique historical source path/blob and
independently read/hash every unique blob. Never delete or promote anything.
Run in a full clone with every remote head available, not a shallow checkout.
"""
import hashlib
import json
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

def inspect_blobs(blobs):
    results = {}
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
            results[sha] = {"bytes": size, "lines": data.count(b"\n") + int(bool(data) and not data.endswith(b"\n")),
                            "sha256": hashlib.sha256(data).hexdigest()}
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError("git cat-file failed")
    return results

def main():
    if git("rev-parse", "--is-shallow-repository").strip() != b"false":
        raise RuntimeError("Full Git history required")
    refs = {}
    for line in git("for-each-ref", "--format=%(refname) %(objectname)", "refs/remotes/origin").decode().splitlines():
        name, sha = line.split(" ", 1)
        if name != "refs/remotes/origin/HEAD":
            refs[name] = sha
    if "refs/remotes/origin/main" not in refs:
        raise RuntimeError("Remote main missing")
    remote = {}
    for line in git("ls-remote", "--heads", "origin").decode().splitlines():
        sha, name = line.split()
        remote[name.replace("refs/heads/", "refs/remotes/origin/", 1)] = sha
    if refs != remote:
        raise RuntimeError("Remote heads changed or are missing; rerun after fetching all heads")
    main_sha = refs["refs/remotes/origin/main"]
    branches = []
    for name, sha in sorted(refs.items()):
        counts = git("rev-list", "--left-right", "--count", main_sha+"..."+sha).decode().split()
        branches.append({"branch": name.removeprefix("refs/remotes/origin/"), "head": sha,
                         "mainOnlyCommits": int(counts[0]), "branchOnlyCommits": int(counts[1]),
                         "ancestryContainedInMain": int(counts[1]) == 0,
                         "retirementApproved": False})
    entries = enumerate_history(sorted(set(refs.values())))
    blobs = inspect_blobs(set().union(*entries.values()) if entries else set())
    report = {"scope": "all remote branch heads; source-like files outside generated ledger",
              "main": main_sha, "branches": branches,
              "historicalPaths": len(entries), "uniqueBlobs": len(blobs),
              "pathBlobPairs": sum(map(len, entries.values())),
              "machinePasses": ["history enumeration", "full-byte read and Git hash verification"],
              "semanticReviewComplete": False, "productionParityVerified": False,
              "sourceVersions": {p: sorted(s) for p, s in sorted(entries.items())},
              "blobChecks": blobs}
    output = Path(sys.argv[1])
    output.write_text(json.dumps(report, separators=(",", ":"), ensure_ascii=True)+"\n")
    print(json.dumps({k: report[k] for k in ("historicalPaths","uniqueBlobs","pathBlobPairs","semanticReviewComplete")}))

if __name__ == "__main__":
    main()
