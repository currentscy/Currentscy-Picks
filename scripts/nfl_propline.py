"""NFL split reporting. Only during a main-branch job with a private PropLine key.
Keep raw provider responses and IDs out of the site, logs, and repository.
"""
import argparse
import datetime as dt
import gzip
import json
import math
import os
from pathlib import Path
import re
import time
import urllib.parse
import urllib.error
import urllib.request

from nfl_kickoff_history import BASE, ET

LEAGUE = "football_nfl"
HOST = "https://api.prop-line.com/v1/sports/football_nfl/"
START = 1795737600  # 2026-11-27 00:00 UTC. The first day can have partial coverage.
KINDS = ("spread", "moneyline")
CODES = "ATL BUF CHI CIN CLE DAL DEN DET GB TEN IND KC LV LAR MIA MIN NE NO NYG NYJ PHI ARI PIT LAC SF SEA TB WSH CAR JAX - - BAL HOU".split()
IDS = {name: f"espn.nfl:{i}" for i, name in enumerate(CODES, 1) if name != "-"}
TRENDS = BASE.with_name("money-trends.json")
LIMIT = 4_000_000
PREGAME_WINDOW = 72 * 3600  # three days; no extra per-game requests


class Invalid(Exception):
    pass


def check(condition):
    if not condition:
        raise Invalid("Invalid or unmatched NFL observation")


def stamp(value):
    check(isinstance(value, str) and "T" in value)
    try:
        at = dt.datetime.fromisoformat(value)
    except ValueError:
        raise Invalid() from None
    check(at.tzinfo is not None)
    return at.timestamp()


def day(epoch):
    return dt.datetime.fromtimestamp(epoch, dt.timezone.utc).date()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Feed:
    def __init__(self, key, limit):
        self.key, self.left, self.requests = key, limit, 0
        self.opener = urllib.request.build_opener(NoRedirect())
        self.next_at = 0

    def __call__(self, action, **params):
        check(self.key and action in ("scores", "splits", "splits/history") and self.left > 0)
        time.sleep(max(0, self.next_at - time.monotonic()))
        self.left -= 1
        self.requests += 1
        self.next_at = time.monotonic() + 1.05
        request = urllib.request.Request(HOST + action + "?" + urllib.parse.urlencode(params),
            headers={"X-API-Key": self.key, "Accept-Encoding": "gzip", "Accept":"application/json"})
        with self.opener.open(request, timeout=10) as response:
            check(response.status == 200 and response.headers.get_content_type() == "application/json")
            if int(response.headers.get("X-Daily-Remaining", "1000")) < 25:
                self.left = 0
            stream = gzip.GzipFile(fileobj=response) if response.headers.get("Content-Encoding") == "gzip" else response
            raw = stream.read(LIMIT+1)
            check(len(raw) <= LIMIT)
            return json.loads(raw)


def envelope(obj, field):
    check(isinstance(obj, dict) and obj.get("source") == "draftkings" and obj.get("sport") == LEAGUE)
    rows = obj.get(field)
    check(isinstance(rows, list) and type(obj.get("count")) is int and obj["count"] == len(rows))
    check(all(isinstance(x, dict) for x in rows))
    return rows


def key_for(event):
    return (stamp(event.get("commence_time")), event.get("away_team_id"), event.get("home_team_id"))


def pct(x):
    return type(x) in (int, float) and 0 <= x <= 100 and x == int(x)


def pair(sides, kind, fixture):
    check(isinstance(sides, list) and len(sides) == 2 and all(isinstance(s, dict) for s in sides))
    side = {s.get("side"): s for s in sides}
    check(set(side) == {"home", "away"})
    h, a = side["home"], side["away"]
    check((a.get("team_id"), h.get("team_id")) == (IDS[fixture[3]], IDS[fixture[4]]))
    for k in ("handle_pct", "bets_pct"):
        check(pct(h.get(k)) and pct(a.get(k)) and a[k] + h[k] == 100)
    line = None
    if kind == "spread":
        check(all(type(s.get("point")) in (int, float) and abs(s["point"]) <= 60 and
                  s["point"]*2 % 1 == 0 for s in sides) and h["point"] == -a["point"])
        line = -h["point"]  # positive if the home team gives points
    return int(h["handle_pct"]), int(h["bets_pct"]), line


def changes(data, fixture, event, end):
    """Only complete, simultaneous pairs. Never forward-fill one side of a change."""
    rows = envelope(data, "changes")
    check(data.get("truncated") is False)
    buckets, result, books = {}, {}, set()
    for row in rows:
        check(str(row.get("event_id")) == event)
        books.add(str(row.get("dk_event_id")))
        kind = row.get("market")
        if kind not in KINDS:
            continue
        at = stamp(row.get("changed_at"))
        updated = stamp(row["source_updated_at"]) if row.get("source_updated_at") else at
        if max(at, updated) >= min(end, fixture[2]) or min(at, updated) < START:
            continue
        bucket = buckets.setdefault((kind, at), {})
        token = row.get("side")
        if bucket.setdefault(token, row) != row:
            bucket["conflict"] = None
    check(len(books) <= 1 and all(re.fullmatch(r"[0-9]+", b) for b in books))
    for (kind, at), by_side in sorted(buckets.items()):
        try:
            check(set(by_side) == {"home", "away"})
            sample = pair(list(by_side.values()), kind, fixture)
        except Invalid:
            continue
        result.setdefault(kind, []).append((at, sample))
    return result


def sign(x):
    return (x > 0) - (x < 0)


def band(x):
    return sign(x-50)*(1 + sum(max(x,100-x) >= n for n in (60,70,80,90)))


def classify(pairs, fixture):
    """Publish only directional bands and results, never an archive of split percentages."""
    out = {}
    for kind, samples in pairs.items():
        first, last = samples[0][1], samples[-1][1]
        money, tickets, line = last
        if kind == "spread" and (not line or not fixture[7] or sign(line) != sign(fixture[7])):
            continue
        delta = sign(money-first[0]) if len(samples) > 1 else None
        line_move = sign(line-first[2]) if kind == "spread" and len(samples) > 1 else None
        grade = sign(fixture[6]-fixture[5]-(line or 0))
        # Home-side money band, ticket band, 10+ point gap direction, money movement,
        # spread movement, and outcome of the actual last sampled line.
        out[kind] = [band(money), band(tickets), sign(money-tickets) if abs(money-tickets) >= 10 else 0,
                     delta, line_move, grade]
    return out


def scores(feed, games):
    by_key = {(g[2], IDS[g[3]], IDS[g[4]]):g for g in games}
    start, end = min(day(g[2]) for g in games), max(day(g[2]) for g in games)
    matched, seen = {}, set()
    while start <= end:
        last = min(end, start+dt.timedelta(days=30))
        rows = feed("scores", date_from=str(start), date_to=str(last))
        check(isinstance(rows, list))
        for r in rows:
            if not isinstance(r,dict) or r.get("sport_key") != LEAGUE or r.get("status") != "final":
                continue
            try:
                g = by_key.get(key_for(r))
            except Invalid:
                continue
            if not g:
                continue
            event = str(r.get("id"))
            check(event.isdigit() and g[0] not in matched and event not in seen)
            seen.add(event)
            matched[g[0]] = event if (g[5],g[6]) == (r.get("away_score"),r.get("home_score")) else None
        start = last + dt.timedelta(days=1)
    return matched


def historical(feed, games, old, now):
    local = dt.datetime.fromtimestamp(now, ET)
    check(old["version"] == 1 and isinstance(old["results"], dict))
    if old.get("checked") == str(local.date()) or local.hour < 5 or 3 <= local.month <= 8:
        return old
    valid = {g[0]:g for g in games if START <= g[2] < now-21600 and g[7]}
    # Pin each derived result to an exact game and final. Never silently reattach a changed fixture.
    results = {gid:v for gid,v in old["results"].items() if gid in valid and v["game"] == valid[gid][2:8]}
    pending = [g for g in reversed(list(valid.values())) if
               any(k not in results.get(g[0],{}) for k in KINDS)]
    # Prioritize recent games, rotate through missing games even when older coverage is sparse.
    cursor = old.get("cursor", 0)
    recent, remaining = pending[:24], pending[24:]
    off = cursor % max(1,len(remaining))
    batch = recent + (remaining[off:] + remaining[:off])[:36]
    if not batch and results == old["results"]:
        return old
    events = scores(feed, batch) if batch else {}
    complete = 0
    for g in batch:
        event = events.get(g[0])
        if not event:
            continue
        try:
            pairs = changes(feed("splits/history",event_id=event),g,event,now)
            summary = classify(pairs,g)
        except Invalid:
            if getattr(feed, "left", 1) == 0:
                raise
            continue
        if summary:
            complete += 1
            row = results.setdefault(g[0], {"game":g[2:8]})
            for k,v in summary.items():
                row.setdefault(k,v)
    return {"version":1, "checked":str(local.date()), "generatedAt":dt.datetime.fromtimestamp(now,dt.timezone.utc).isoformat(),
            "cursor":(off+36) % max(1,len(remaining)), "results":results,
            "coverage":{"eligible":len(valid),"attempted":len(batch),
                        "matchedFinals":sum(bool(v) for v in events.values()),
                        "gamesWithNewObservations":complete}}


def upcoming(source, now):
    fixtures = {}
    for r in source["games"]:
        if r.get("statusState") != "pre" or r.get("completed") is not False:
            continue
        kickoff = stamp(r["date"])
        if not now < kickoff <= now+PREGAME_WINDOW:
            continue
        teams = {s["homeAway"]:s["team"] for s in r["competitors"]}
        away, home = (teams[t]["abbreviation"] for t in ("away","home"))
        k = (kickoff, IDS[away], IDS[home])
        check(r["id"].isdigit() and k not in fixtures and away != home and
              all("espn.nfl:"+str(t["id"]) == IDS[t["abbreviation"]] for t in teams.values()))
        fixtures[k] = [r["id"], None, int(kickoff), away, home]
    return fixtures


def current(feed, fixtures, now):
    games = {}
    if not fixtures:
        return {"version":1,"status":"idle","games":games}
    data = feed("splits")
    rows = envelope(data,"games")
    at = stamp(data.get("source_updated_at"))
    check(now - 7200 <= at <= now)
    seen = set()
    for row in rows:
        try:
            g = fixtures.get(key_for(row))
        except Invalid:
            continue
        if not g:
            continue
        check(g[0] not in seen)
        seen.add(g[0])
        if not isinstance(row.get("markets"),dict):
            continue
        output = {}
        for kind in KINDS:
            sides = row["markets"].get(kind)
            try:
                m,t,line = pair(sides,kind,g)
                check(all(START <= stamp(s.get("last_change_at")) <= now < g[2] for s in sides))
            except Invalid:
                continue
            # Only the latest individual display, no book IDs, pricing, odds, or timeline.
            output[kind] = [m,t,sign(line) if line is not None else None]
        if output:
            games[g[0]] = {"game":g[2:5], "asOf":int(at), **output}
    return {"version":1,"status":"connected","games":games}


def write(path, doc):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc,separators=(",",":"),allow_nan=False)+"\n")
    os.replace(tmp,path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--display",type=Path)
    path = parser.parse_args().display
    key = os.environ.get("PROPLINE_API_KEY","").strip()
    if not key:
        print("NFL splits inactive. No PropLine key configured.")
        return
    now = time.time()
    try:
        if path:
            check(path.name == "money-now.json" and "_site" in path.resolve().parts)
            fixtures = upcoming(json.loads(BASE.with_name("schedule.json").read_text()), now)
            feed = Feed(key,1)
            data = current(feed, fixtures, now)
            write(path,data)
            print("NFL pregame display:",data["status"],len(data["games"]), "eligible games:",len(fixtures), "requests:",feed.requests)
        else:
            old = json.loads(TRENDS.read_text())
            feed = Feed(key,75)
            data = historical(feed,json.loads(BASE.read_text())["games"],old,now)
            if data != old:
                write(TRENDS,data)
            print("NFL trend games:",len(data["results"]), "requests:",feed.requests)
            if data.get("coverage"):
                print("NFL backfill counts:", json.dumps(data["coverage"],separators=(",",":")))
    except Exception as error:
        # Never log an exception body, request URL, response, or header.
        if path and path.name == "money-now.json" and "_site" in path.resolve().parts:
            write(path,{"version":1,"status":"unavailable","games":{}})
        # Only a bounded diagnostic classification is safe, never the exception text.
        if isinstance(error, urllib.error.HTTPError):
            reason = "HTTP " + str(error.code) if 100 <= error.code <= 599 else "HTTP error"
        elif isinstance(error, Invalid):
            reason = "response validation failed"
        elif isinstance(error, (OSError, TimeoutError)):
            reason = "transport or local input unavailable"
        else:
            reason = "unexpected response or local input"
        print("::warning::NFL money comparison unavailable ("+reason+"). Previous verified results retained.")
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
