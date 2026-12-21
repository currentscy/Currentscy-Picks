"""Build a read-only NFL history artifact. This job never edits the pick ledger."""
import argparse
import csv
import datetime as dt
import io
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import urllib.request
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv"
BASE = ROOT / "research-ledger/nfl/kickoff-history.json"
TEAMS = set("ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH".split())
POST = {"WC", "DIV", "CON", "SB"}
# Some neutral-site games use the nominal home stadium in the feed.
# The NFL's 2025 international schedule identifies these seven by matchup.
OVERSEAS_2025 = set("2025_01_KC_LAC 2025_04_MIN_PIT 2025_05_MIN_CLE 2025_06_DEN_NYJ 2025_07_LA_JAX 2025_10_ATL_IND 2025_11_WAS_MIA".split())
VENUES = ("LON", "GER", "MEX", "FRA", "SAO", "MEL", "RIO", "PAR", "MAD", "MUN")
COLUMNS = "id season kickoff away home awayScore homeScore spread postseason division neutral international awayRest homeRest".split()


def team(code):
    return {"LA": "LAR", "WAS": "WSH"}.get(code, code)


def normalize(row, now):
    kind, year = row["game_type"], int(row["season"])
    if year < 2021 or kind not in POST | {"REG"} or not row["away_score"] or not row["home_score"]:
        return None
    kickoff = dt.datetime.strptime(row["gameday"]+" "+row["gametime"], "%Y-%m-%d %H:%M").replace(tzinfo=ET)
    # Wait until the next ET day and at least six hours. Do not ingest a partial scoreboard.
    if kickoff.date() >= now.astimezone(ET).date() or (now.timestamp()-kickoff.timestamp()) < 21600:
        return None
    a, h = int(row["away_score"]), int(row["home_score"])
    if not row["result"] or not row["total"] or row["overtime"] not in ("0", "1"):
        return None
    away, home = team(row["away_team"]), team(row["home_team"])
    spread = float(row["spread_line"]) if row["spread_line"] else None
    if (not row["espn"].isdigit() or away == home or {away, home} - TEAMS or
            min(a, h) < 0 or max(a, h) > 150 or a+h == 0 or h-a != int(row["result"]) or
            a+h != int(row["total"]) or row["location"] not in ("Neutral", "Home") or
            row["div_game"] not in ("0", "1") or year != kickoff.year - (kickoff.month <= 2) or
            (spread is not None and (not math.isfinite(spread) or abs(spread) > 60 or spread*2 % 1))):
        raise ValueError("Invalid NFL result or spread")
    abroad = row["game_id"] in OVERSEAS_2025 or row["stadium_id"].startswith(VENUES) or row["stadium"].startswith("Tottenham")
    rest = [int(row[k]) if row[k] else None for k in ("away_rest", "home_rest")]
    return [row["espn"], year, int(kickoff.timestamp()), away, home, a, h, spread, int(kind in POST),
            int(row["div_game"]), int(row["location"] == "Neutral"), int(abroad), *rest]


def extract(text, now):
    unique, fixtures = {}, {}
    for raw in csv.DictReader(io.StringIO(text)):
        g = normalize(raw, now)
        if g is None:
            continue
        token = (g[1], raw["week"], g[3], g[4])
        if g != unique.setdefault(g[0], g) or g[0] != fixtures.setdefault(token, g[0]):
            raise ValueError("Conflicting game identity")
    games = sorted(unique.values(), key=lambda g: (g[2], g[0]))
    for year in range(2021, 2026):
        saved = [r for r in games if r[1] == year]
        if len(saved) != (284 if year == 2022 else 285) or sum(g[8] for g in saved) != 13:
            raise ValueError("Incomplete historical season")
    return games


def refresh(base, now):
    try:
        with urllib.request.urlopen(SOURCE, timeout=15) as response:
            text = response.read(5_000_001)
        if len(text) > 5_000_000:
            raise ValueError("Oversized schedule")
        games = extract(text.decode("utf-8-sig"), now)
        lookup = {g[0]: g for g in games}
        for old in base:
            new = lookup.get(old[0])
            if not new or old[1:7] != new[1:7] or (old[7] is not None and new[7] is None):
                raise ValueError("Coverage loss or changed final")
        return games, False
    except (OSError, ValueError, KeyError, csv.Error) as err:
        print(f"NFL refresh unavailable ({type(err).__name__}), using checked history.", file=sys.stderr)
        return base, True


def verified_picks(games, picks):
    verified, seen = {}, set()
    index = {g[0]: g for g in games}
    for p in picks:
        gid = p["id"]
        if gid in seen:
            verified.pop(gid, None)
            continue
        seen.add(gid)
        g = index.get(gid)
        if g and p["start"] == 1000*g[2] and p["pick"] in (-1, 1) and g[3:7] == [
                p["away"], p["home"], p["awayScore"], p["homeScore"]]:
            verified[gid] = p["pick"]
    return verified


def build(games, picks, fallback=False, splits=None):
    if not games:
        raise ValueError("Missing completed games")
    return dict(version=1, source="nflverse / Lee Sharpe", license="CC BY 4.0",
                url=SOURCE, columns=COLUMNS, games=games, fallback=fallback,
                picks=verified_picks(games, picks), splits=splits)


def due(last, now):
    # Use the current settlement job. No extra cron or client polling.
    local = now.astimezone(ET)
    if local.month in range(3, 9) or local.hour < 5:
        return False
    return not last or dt.datetime.fromisoformat(last).astimezone(ET).date() < local.date()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    parser.add_argument("--update", action="store_true")
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--csv", type=Path)
    parser.add_argument("--splits", type=Path)
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    fallback = False
    if args.update:
        if args.splits or args.output or args.csv:
            parser.error("The scheduled update accepts only public NFL history")
        args.output = BASE
    elif not args.output or args.output.resolve() == BASE.resolve():
        parser.error("Choose a separate output file for offline analysis")
    if args.splits and args.output.resolve().is_relative_to(ROOT):
        parser.error("Keep private analysis outside the repository")
    old = json.loads(BASE.read_text()) if BASE.exists() else {}
    if args.csv:
        games = extract(args.csv.read_text(encoding="utf-8-sig"), now)
    else:
        games = old["games"]
        if args.refresh or args.update and due(old.get("checkedAt"), now):
            games, fallback = refresh(games, now)
    raw = subprocess.check_output(["node", str(ROOT / "scripts/nfl-kickoff-picks.cjs")], timeout=40)
    splits = None
    if args.splits:
        from nfl_betting_splits import approved_splits
        splits = approved_splits(args.splits, games, now, os.environ)
    payload = build(games, json.loads(raw), fallback, splits)
    payload["checkedAt"] = now.isoformat() if args.csv or args.refresh or (args.update and due(old.get("checkedAt"),now)) else old.get("checkedAt")
    if args.update:
        if payload["checkedAt"] == old.get("checkedAt"):
            payload["fallback"] = old.get("fallback", False)
        if all(old.get(k) == v for k,v in payload.items()):
            print("NFL history unchanged")
            return
    payload["generatedAt"] = now.isoformat()
    encoded = json.dumps(payload, separators=(",", ":"), allow_nan=False) + "\n"
    tmp = args.output.with_suffix(".tmp")
    tmp.write_text(encoded, encoding="utf-8")
    os.replace(tmp, args.output)
    print(json.dumps(dict(nflFinals=len(games), lastGame=dt.datetime.fromtimestamp(games[-1][2], ET).date().isoformat(),
                          verifiedPicks=len(payload["picks"]), fallback=fallback, splitGames=len(splits or {}))))


if __name__ == "__main__":
    main()
