"""Offline adapter for an approved production SportsDataIO GameBettingSplit export.
No account or network access. Only derived pregame shares can leave this module.
"""
import datetime as dt
import json
from pathlib import Path
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")


def eastern(value):
    if not isinstance(value, str) or "T" not in value:
        return None
    try:
        date = dt.datetime.fromisoformat(value)
        if date.tzinfo is None:
            date = date.replace(tzinfo=ET)
            if date.utcoffset() != date.replace(fold=1).utcoffset():
                return None
        return date.timestamp()
    except ValueError:
        return None


def summarize(market, kickoff):
    """Pair both sides at exactly the same provider instant, before kickoff."""
    by_time = {}
    for row in market["BettingSplits"]:
        side = row.get("BettingOutcomeType")
        time = eastern(row.get("Created"))
        if (side not in ("Home", "Away") or row.get("BettingMarketID") != market["BettingMarketID"]
                or time is None or time >= kickoff):
            continue
        pair = [row.get("MoneyPercentage"), row.get("BetPercentage")]
        if not all(type(n) is int and 0 <= n <= 100 for n in pair):
            continue
        stored = by_time.setdefault(time, {})
        if stored.setdefault(side, pair) != pair:
            stored["conflict"] = True
    valid = [(t, sides["Home"]) for t, sides in sorted(by_time.items())
             if set(sides) == {"Away", "Home"} and
             all(h+a == 100 for h, a in zip(sides["Home"], sides["Away"]))]
    if not valid:
        return None
    return dict(first=valid[0][1], last=valid[-1][1], observations=len(valid))


def approved_splits(path, games, now, env):
    if env.get("NFL_SPLITS_RIGHTS") != "sportsdataio-production-analysis-and-public-display":
        raise PermissionError("NFL split processing disabled")
    if Path(path).resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Keep provider exports outside the public repository")
    data = json.loads(path.read_text())
    if not isinstance(data, list):
        raise ValueError("Expected an array of GameBettingSplit exports")
    ids = {(g[1], 3 if g[8] else 1, g[2], g[3], g[4]):g[0] for g in games if g[2] < now.timestamp()}
    out, used = {}, set()
    team = lambda v: {"WAS":"WSH", "LA":"LAR", "JAC":"JAX"}.get(v, v)
    for item in data:
        key = (item.get("Season"), item.get("SeasonType"), eastern(item.get("Date")),
               team(item.get("AwayTeam")), team(item.get("HomeTeam")))
        game = ids.get(key)
        if not game:
            continue
        if game in out or not item.get("ScoreId") or item["ScoreId"] in used:
            raise ValueError("Duplicate or ambiguous split game")
        used.add(item["ScoreId"])
        out[game] = {}
        for market in item["BettingMarketSplits"]:
            kind = str(market.get("BettingBetType","")).lower().replace(" ", "")
            if (market.get("BettingPeriodType") != "Full Game" or market.get("PlayerID") is not None or
                    market.get("TeamID") is not None or not market.get("BettingMarketID") or
                    kind not in ("moneyline", "spread", "pointspread")):
                continue
            kind = "spread" if kind == "pointspread" else kind
            result = summarize(market, key[2])
            if result:
                if kind in out[game]:
                    raise ValueError("Ambiguous market")
                out[game][kind] = result
    return {key:row for key,row in out.items() if row}
