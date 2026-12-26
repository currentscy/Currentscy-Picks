"""Transient, display-only sportsbook summaries for the existing Pages release.

Only bounded pregame individual-match summaries leave the private runner.
No raw provider history, exchange quotes, provider event IDs or credentials
are stored or published. Do not import into predictions or learning.
"""
import argparse
import datetime as dt
import gzip
import json
import math
import os
from pathlib import Path
import time
import subprocess
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

from nfl_propline import NoRedirect, LIMIT, START, PREGAME_WINDOW, stamp, Invalid, current, upcoming, write, BASE

# Explicitly documented splits sports; PropLine calls tennis "tennis" for all tours.
SPECS = {
    "nfl": ("football_nfl", "splits"), "nba": ("basketball_nba", "splits"),
    "ncaa": ("football_ncaaf", "splits"), "ncaab": ("basketball_ncaab", "splits"),
    "nhl": ("hockey_nhl", "splits"), "mlb": ("baseball_mlb", "splits"),
    "ufc": ("mma_ufc", "splits"), "soccer:eng.1": ("soccer_epl", "splits"),
    "soccer:uefa.champions": ("soccer_uefa_champions_league", "splits"),
    "soccer:uefa.europa": ("soccer_uefa_europa_league", "splits"),
    "soccer:usa.1": ("soccer_mls", "splits"),
    "tennis": ("tennis", "odds"),
    "soccer:esp.1": ("soccer_la_liga", "odds"), "soccer:ita.1": ("soccer_serie_a", "odds"),
    "soccer:ger.1": ("soccer_bundesliga", "odds"), "soccer:fra.1": ("soccer_ligue_1", "odds"),
    "soccer:mex.1": ("soccer_liga_mx", "odds"),
}
ROOT = BASE.parents[2]
HOST = "https://api.prop-line.com/v1/sports/"
FRESH = 7200
MAX_GAMES = 32  # only near-term display cards, not a historical feed
SIDES = ("away", "home", "draw", "over", "under")


def norm(value):
    return "".join(c for c in unicodedata.normalize("NFKD", str(value or "")).casefold() if c.isalnum())


# Only paired, sport-specific club labels. Never guess from a substring or
# accept a shared city. IDs, event, side and exact start still take precedence.
def _club_labels(rows, cities=False):
    labels = {}
    for row in rows.splitlines():
        codes, city, name = row.split("|")
        key = norm(city+name)
        names = [key, *(norm(code+name) for code in codes.split())]
        if cities and norm(city) not in {"newyork", "losangeles"}:
            names.append(norm(city))
        for label in names:
            if labels.setdefault(label,key) != key:
                raise ValueError("Ambiguous club label")
    return labels


CLUBS = {
    "basketball_nba": _club_labels("""ATL|Atlanta|Hawks
BOS|Boston|Celtics
BKN BRK|Brooklyn|Nets
CHA|Charlotte|Hornets
CHI|Chicago|Bulls
CLE|Cleveland|Cavaliers
DAL|Dallas|Mavericks
DEN|Denver|Nuggets
DET|Detroit|Pistons
GS GSW|Golden State|Warriors
HOU|Houston|Rockets
IND|Indiana|Pacers
LA LAC|Los Angeles|Clippers
LA LAL|Los Angeles|Lakers
MEM|Memphis|Grizzlies
MIA|Miami|Heat
MIL|Milwaukee|Bucks
MIN|Minnesota|Timberwolves
NO NOP|New Orleans|Pelicans
NY NYK|New York|Knicks
OKC|Oklahoma City|Thunder
ORL|Orlando|Magic
PHI|Philadelphia|76ers
PHX PHO|Phoenix|Suns
POR|Portland|Trail Blazers
SAC|Sacramento|Kings
SA SAS|San Antonio|Spurs
TOR|Toronto|Raptors
UT UTA|Utah|Jazz
WAS WSH|Washington|Wizards"""),
    "hockey_nhl": _club_labels("""ANA|Anaheim|Ducks
BOS|Boston|Bruins
BUF|Buffalo|Sabres
CGY|Calgary|Flames
CAR|Carolina|Hurricanes
CHI|Chicago|Blackhawks
COL|Colorado|Avalanche
CBJ|Columbus|Blue Jackets
DAL|Dallas|Stars
DET|Detroit|Red Wings
EDM|Edmonton|Oilers
FLA|Florida|Panthers
LA LAK|Los Angeles|Kings
MIN|Minnesota|Wild
MTL|Montreal|Canadiens
NSH|Nashville|Predators
NJ NJD|New Jersey|Devils
NY NYI|New York|Islanders
NY NYR|New York|Rangers
OTT|Ottawa|Senators
PHI|Philadelphia|Flyers
PIT|Pittsburgh|Penguins
SJ SJS|San Jose|Sharks
SEA|Seattle|Kraken
STL|St. Louis|Blues
TB TBL|Tampa Bay|Lightning
TOR|Toronto|Maple Leafs
UTA|Utah|Mammoth
VAN|Vancouver|Canucks
VGK|Vegas|Golden Knights
WSH WAS|Washington|Capitals
WPG|Winnipeg|Jets""", cities=True)
}


def club(sport, name):
    key = norm(name)
    return CLUBS.get(sport, {}).get(key, key)


def valtime(s):
    try:
        return stamp(s)
    except (Invalid, ValueError, TypeError, OverflowError):
        return None


def pct(x):
    return type(x) in (int,float) and math.isfinite(x) and 0 <= x <= 100


def line(x):
    return type(x) in (int,float) and math.isfinite(x) and abs(x) <= 500 and x*4 % 1 == 0


def implied(price):
    if type(price) not in (int,float) or not math.isfinite(price) or not 100 <= abs(price) <= 100000:
        return None
    return -price/(-price+100) if price < 0 else 100/(price+100)


def favorite(prices):
    if len(prices) < 2 or any(v is None for v in prices.values()):
        return None
    order = sorted(prices, key=prices.get, reverse=True)
    return order[0] if prices[order[0]] > prices[order[1]] else None


def provider_identity(row, now):
    # A future schedule alone cannot establish that the market is still pregame.
    if any(row.get(flag) for flag in ("live", "is_live", "started", "completed", "cancelled", "canceled", "postponed")):
        return None
    if row.get("status") is not None and norm(row["status"]) not in ("scheduled", "pre", "pregame", "notstarted", "upcoming"):
        return None
    if row.get("home_team_id") and row.get("home_team_id") == row.get("away_team_id"):
        return None
    start = valtime(row.get("commence_time"))
    home, away = row.get("home_team"), row.get("away_team")
    if not (start is not None and now < start <= now+PREGAME_WINDOW and
            all(isinstance(n,str) and 1 <= len(n) <= 120 and norm(n) for n in (home,away)) and norm(home)!=norm(away)):
        return None
    # Keep only externally namespaced team/athlete IDs (never provider event IDs).
    def safeid(v):
        if isinstance(v,str) and v.startswith("espn") and ":" in v and v.rsplit(":",1)[1].isdigit():
            return v
        return None
    return {"start":int(start),"names":{"away":away,"home":home},
            "ids":{"away":safeid(row.get("away_team_id")),"home":safeid(row.get("home_team_id"))}}


def split_market(rows, kind, source, now, start, soccer=False):
    if not isinstance(rows,list) or not all(isinstance(x,dict) for x in rows):
        return None
    by = {x.get("side"):x for x in rows}
    expected = {"over","under"} if kind=="total" else ({"away","home","draw"} if soccer and kind=="moneyline" else {"away","home"})
    if set(by)!=expected or len(rows)!=len(expected):
        return None
    out, prices = [], {}
    for k in SIDES:
        if k not in by: continue
        x=by[k]
        at=valtime(x.get("last_change_at"))
        if at is None or not START<=at<=now or at>=start:
            return None
        if k in ("away","home"):
            teamid=source.get(k+"_team_id")
            if teamid and x.get("team_id") != teamid:
                return None
        m,t=x.get("handle_pct"),x.get("bets_pct")
        if not pct(m) or not pct(t): return None
        pt=x.get("point") if kind!="moneyline" else None
        if kind!="moneyline" and not line(pt): return None
        out.append({"side":k,"money":m,"tickets":t,"line":pt})
        prices[k]=implied(x.get("price"))
    tolerance=1 if len(out)==3 else 0
    if any(abs(sum(r[field] for r in out)-100)>tolerance for field in ("money","tickets")):
        return None
    if kind=="spread":
        if out[0]["line"] != -out[1]["line"]: return None
        fav=next((x["side"] for x in out if x["line"]<0),None)
    elif kind=="total":
        if out[0]["line"]!=out[1]["line"] or out[0]["line"]<=0: return None
        fav=None
    else:
        fav=favorite(prices)
    result={"favorite":fav,"sides":out}
    if all(p is not None for p in prices.values()):
        result["weights"]=prices
    return result


def fresh(at, now):
    return at is not None and 0<=now-at<FRESH


def splits(doc, league, now):
    if not isinstance(doc,dict) or doc.get("sport")!=league or doc.get("source")!="draftkings" or not isinstance(doc.get("games"),list) or doc.get("count")!=len(doc["games"]) or doc.get("truncated") is True:
        raise Invalid()
    asof=valtime(doc.get("source_updated_at"))
    # An empty slate is not a verified reading. It can have no source timestamp.
    if not doc["games"]:
        return []
    if not fresh(asof,now): raise Invalid()
    result=[]
    for r in doc["games"]:
        if not isinstance(r,dict): continue
        g=provider_identity(r,now)
        if g is None or not isinstance(r.get("markets"),dict) or not r.get("event_id"): continue
        offers={}
        for kind in ("moneyline","spread","total"):
            sample=split_market(r["markets"].get(kind),kind,r,now,g["start"],league.startswith("soccer_"))
            if sample: offers[kind]=sample
        if offers:
            # A side can change after the provider's envelope timestamp.
            # All accepted changes have already passed the pregame time gates.
            latest=max(valtime(x["last_change_at"]) for k in offers for x in r["markets"][k])
            result.append({**g,"asOf":int(max(asof,latest)),"capturedAt":int(now),"offers":offers})
    return dedupe(result)


def dedupe(rows):
    keys={}
    for r in rows:
        key=(r["start"],norm(r["names"]["away"]),norm(r["names"]["home"]))
        keys.setdefault(key,[]).append(r)
    return sorted((xs[0] for xs in keys.values() if len(xs)==1),key=lambda r:r["start"])[:MAX_GAMES]


def odds(doc, league, now):
    """For odds-only leagues: known DraftKings line/favorite, never fabricated splits."""
    if not isinstance(doc,list): raise Invalid()
    results=[]
    for r in doc:
        if not isinstance(r,dict) or r.get("sport_key")!=league or r.get("live") is True or r.get("is_outright") is True: continue
        g=provider_identity(r,now)
        if g is None: continue
        books=[b for b in r.get("bookmakers",[]) if isinstance(b,dict) and b.get("key")=="draftkings"]
        if len(books)!=1: continue
        b=books[0]
        if not isinstance(b.get("markets"),list): continue
        offers={}
        for kind,token in (("moneyline","h2h"),("spread","spreads"),("total","totals")):
            candidates=[m for m in b["markets"] if isinstance(m,dict) and m.get("key")==token and m.get("period") is None and m.get("team") is None]
            if len(candidates)!=1: continue
            m=candidates[0]; at=valtime(m.get("last_update") or b.get("last_update") or r.get("last_update"))
            if not fresh(at,now) or at>=g["start"]: continue
            if not isinstance(m.get("outcomes"),list): continue
            by={}; prices={}
            for o in m["outcomes"]:
                if not isinstance(o,dict): continue
                name=norm(o.get("name"))
                side=next((k for k,n in g["names"].items() if norm(n)==name),None)
                if kind=="total": side=name if name in ("over","under") else None
                elif kind=="moneyline" and league.startswith("soccer_") and name=="draw": side="draw"
                if side is None or side in by: by={};break
                pt=o.get("point") if kind!="moneyline" else None
                if kind!="moneyline" and not line(pt): by={};break
                prices[side]=implied(o.get("price"));by[side]={"side":side,"money":None,"tickets":None,"line":pt}
            expected={"over","under"} if kind=="total" else ({"away","home","draw"} if league.startswith("soccer_") and kind=="moneyline" else {"away","home"})
            if set(by)!=expected or any(v is None for v in prices.values()): continue
            if kind=="spread" and by["away"]["line"]!=-by["home"]["line"]: continue
            if kind=="total" and (by["over"]["line"]!=by["under"]["line"] or by["over"]["line"]<=0): continue
            fav=favorite(prices) if kind=="moneyline" else next((k for k in by if by[k]["line"]<0),None) if kind=="spread" else None
            offers[kind]={"favorite":fav,"sides":[by[k] for k in SIDES if k in by],"asOf":int(at)}
        if offers: results.append({**g,"asOf":min(o["asOf"] for o in offers.values()),"offers":offers})
    return dedupe(results)


# These price checks use game lines only. Each external book can supply one
# independent direction. DraftKings can fill its own missing price, never vote.
REFERENCE_BOOKS = ("pinnacle", "fanduel", "betmgm")
PRICE_BOOKS = ("draftkings",) + REFERENCE_BOOKS
INJURIES = {"nfl","nba","ncaa","ncaab","nhl","mlb","soccer:eng.1","soccer:uefa.champions"}
LINEUPS = {"nfl","nba","nhl","soccer:eng.1","soccer:uefa.champions"}
MAX_EXTRA = 14
PRICE_AGE = 900


def checked_price(m, names, kind, now, soccer, book, sport=None):
    """Reject relists, copy books, spreads with alternates and partial boards."""
    at=valtime(m.get("last_update"))
    if at is None or not 0<=now-at<=PRICE_AGE or not isinstance(m.get("outcomes"),list):
        return None
    keys=("over","under") if kind=="total" else (("away","home","draw") if kind=="moneyline" and soccer else ("away","home"))
    prices,points={},{}
    observed=at
    for item in m["outcomes"]:
        if not isinstance(item,dict):return None
        if item.get("line_type") in ("alternate","milestone") or item.get("is_alternate"):continue
        if item.get("line_type") not in (None,"main") or item.get("suspended") or item.get("is_suspended") or item.get("suspended_at"):
            return None
        seen=valtime(item.get("last_seen_at"))
        if seen is None or not at<=seen<=now:
            return None
        if item.get("last_change_at") is not None:
            changed=valtime(item.get("last_change_at"))
            if changed is None or changed>seen:return None
        if book=="pinnacle":
            published=valtime(item.get("book_updated_at"))
            if published is None or not 0<=now-published<=PRICE_AGE:return None
            observed=min(observed,published)
        label=norm(item.get("name"))
        side=next((k for k in keys if club(sport,label)==club(sport,names.get(k,k))),None)
        price=implied(item.get("price"))
        if not side or side in prices or price is None:return None
        prices[side]=price
        pt=item.get("point") if kind!="moneyline" else None
        if kind!="moneyline" and not line(pt):return None
        points[side]=pt
    if set(prices)!=set(keys) or not .95<=sum(prices.values())<=1.3:return None
    if kind=="spread" and points["away"]!=-points["home"]:return None
    if kind=="total" and (points["over"]!=points["under"] or points["over"]<=0):return None
    return {"at":int(observed),"point":points[keys[0]],"weights":prices}


def unique_event(rows,event,field):
    if not isinstance(rows,list) or not event:return None
    matches=[x for x in rows if isinstance(x,dict) and str(x.get(field))==str(event)]
    return matches[0] if len(matches)==1 else None


def price_check(doc, sport, g, event, now, diagnostics=None):
    def reject(reason):
        if diagnostics is not None:
            diagnostics[reason]=diagnostics.get(reason,0)+1
        return {}
    row=unique_event(doc,event,"id")
    if not row or row.get("sport_key")!=sport or row.get("is_outright") or not isinstance(row.get("bookmakers"),list):return reject("event")
    identity=provider_identity(row,now)
    if not identity or g["start"]<=now:return reject("inactive")
    # The same provider event can use advertised start versus tipoff/puck drop.
    # Both timestamps must still be pregame. No price survives the earlier start.
    tolerance=900 if sport in CLUBS else 0
    if abs(identity["start"]-g["start"])>tolerance:return reject("start")
    if sport in CLUBS:
        for sides in (g["names"],identity["names"]):
            pair=[club(sport,sides[k]) for k in ("away","home")]
            if pair[0]==pair[1] or any(v in ("ny","newyork","la","losangeles") for v in pair):return reject("identity")
    for k in ("away","home"):
        a,b=g["ids"][k],identity["ids"][k]
        if a and b:
            if a!=b:return reject("identity")
        elif club(sport,g["names"][k])!=club(sport,identity["names"][k]):return reject("identity")
    out={}
    for key in PRICE_BOOKS:
        book=unique_event(row["bookmakers"],key,"key")
        if not book or book.get("same_prices_as") or book.get("same_prices_match") or not isinstance(book.get("markets"),list):continue
        for kind,code in (("moneyline","h2h"),("spread","spreads"),("total","totals")):
            if kind not in g["offers"]:continue
            candidates=[m for m in book["markets"] if isinstance(m,dict) and m.get("key")==code and
                        m.get("period") is None and m.get("team") is None and not m.get("is_alternate") and
                        m.get("line_type") in (None,"main") and not m.get("suspended_at") and
                        not m.get("suspended") and not m.get("same_prices_as")]
            if len(candidates)!=1:continue
            p=checked_price(candidates[0],identity["names"],kind,now,sport.startswith("soccer_"),key,sport)
            if not p or abs(p["at"]-g["asOf"])>PRICE_AGE:continue
            out.setdefault(kind,{})[key]=p
    return out or reject("no-fresh-line")


def checked_rows(doc,sport,field):
    if not isinstance(doc,dict) or doc.get("sport")!=sport or doc.get("truncated"):return None
    rows=doc.get(field)
    if not isinstance(rows,list) or doc.get("count")!=len(rows) or not rows or not all(isinstance(x,dict) for x in rows):return None
    return rows


def injury_check(doc,sport,g,now):
    # Use a dated status change, not "last fetched", to identify new information.
    players=checked_rows(doc,sport,"players")
    if not players:return None
    events=[];teams={club(sport,n) for n in g["names"].values()}
    found=set()
    for row in players:
        name=club(sport,row.get("team"))
        if name not in teams:continue
        found.add(name)
        since=valtime(row.get("status_since"))
        updated=valtime(row.get("source_updated_at"))
        if since is None or not 0<since<=now or (updated is not None and updated>now):return None
        if not row.get("status_code"):return None
        events.append(since)
        if row.get("official_status") and row.get("official_status")!=row.get("status"):
            official=valtime(row.get("official_report_at"))
            if official is not None and 0<official<=now:events.append(official)
    if not events:return None
    return {"complete":found==teams,"at":int(max(events))}


def lineup_check(doc,sport,g,event,now):
    row=unique_event(checked_rows(doc,sport,"games"),event,"event_id")
    if not row or not isinstance(row.get("teams"),list) or len(row["teams"])!=2:return None
    events=[];seen=set();confirmed=set()
    for t in row["teams"]:
        if not isinstance(t,dict) or type(t.get("home")) is not bool:return None
        k="home" if t["home"] else "away"
        if k in seen or club(sport,t.get("team"))!=club(sport,g["names"][k]) or not isinstance(t.get("players"),list):return None
        seen.add(k)
        for player in t["players"]:
            if not isinstance(player,dict):return None
            if player.get("status")!="confirmed" or player.get("role") not in ("starter","inactive","scratched","scratch","starting_goalie"):continue
            at=valtime(player.get("since"))
            if at is None or not 0<at<=now:return None
            events.append(at)
            confirmed.add(k)
    return {"complete":len(confirmed)==2,"at":int(max(events))} if events else None


def enrich(feed,result,events,clock=time.time):
    """Optional data runs after every existing call. Never displace the core feed."""
    active=[(sc,v["games"]) for sc,v in result["leagues"].items() if v["type"]=="splits" and v["games"]]
    active.sort(key=lambda pair:pair[1][0]["start"])
    deadline=time.monotonic()+40
    used=0
    matched_names={}
    for action in ("prices","injuries","lineups"):
        for sc,games in active:
            now=clock()
            if action=="injuries" and sc not in INJURIES:continue
            if action=="lineups" and (sc not in LINEUPS or games[0]["start"]-now>21600):continue
            # Hold enough requests for the remaining hourly base refreshes plus
            # the existing NFL history collector. Missing quota disables extras.
            reserve=100+len(SPECS)*math.ceil((86400-now%86400)/3600)
            if used>=MAX_EXTRA or feed.stopped or feed.remaining is None or feed.remaining<=reserve or time.monotonic()>=deadline:return
            sport=SPECS[sc][0]
            used+=1
            try:
                data=feed.get(sport,action)
            except urllib.error.HTTPError as e:
                if e.code in (401,429):feed.stopped=True
                print("Market context",sc,action,"HTTP",e.code)
                continue
            except Exception:
                print("Market context",sc,action,"unavailable")
                continue
            now=clock()
            result["generatedAt"]=max(result["generatedAt"],int(now))
            matched=0
            diagnostics={}
            for g in games:
                if now>=g["start"] or now-g["asOf"]>=FRESH:continue
                key=(sc,fixture_key(g))
                event=events.get(key)
                try:
                    if action=="prices":
                        extra=price_check(data,sport,g,event,now,diagnostics)
                        # Only adopt canonical team labels after the event, both
                        # teams and pregame times have matched the split report.
                        if extra:
                            verified=provider_identity(unique_event(data,event,"id"),now)
                            matched_names[key]=verified["names"]
                            if verified["start"]<g["start"]:
                                g["start"]=verified["start"]
                                newkey=(sc,fixture_key(g))
                                matched_names[newkey]=verified["names"]
                                events[newkey]=event
                    else:
                        context={**g,"names":matched_names.get(key,g["names"])}
                        if action=="injuries":extra=injury_check(data,sport,context,now)
                        else:extra=lineup_check(data,sport,context,event,now)
                except (TypeError,ValueError,OverflowError,KeyError,AttributeError):
                    continue
                if not extra:continue
                g[action]=extra
                g["capturedAt"]=int(now)
                matched+=1
            print("Market context",sc,action,matched,"of",len(games))
            if diagnostics:print("Rejected price checks",sc,diagnostics)


def fixture_key(g):
    return (g["start"],norm(g["names"]["away"]),norm(g["names"]["home"]))


class Feed:
    def __init__(self,key):
        self.key=key;self.next_at=0;self.requests=0;self.stopped=False;self.remaining=None
        self.opener=urllib.request.build_opener(NoRedirect())
    def get(self, league, action):
        extra=action in ("prices","injuries","lineups") and (league,"splits") in SPECS.values()
        if (not extra and (league,action) not in SPECS.values()) or self.stopped or self.requests>=len(SPECS)+MAX_EXTRA:
            raise Invalid()
        time.sleep(max(0,self.next_at-time.monotonic()))
        self.next_at=time.monotonic()+1.05;self.requests+=1
        query=urllib.parse.urlencode({"markets":"h2h,spreads,totals","bookmakers":"draftkings","includePregameOnly":"true"}) if action=="odds" else ""
        if action=="prices":
            query=urllib.parse.urlencode({"markets":"h2h,spreads,totals","bookmakers":",".join(PRICE_BOOKS),"max_age":PRICE_AGE})
        endpoint="odds" if action=="prices" else action
        self.remaining=None  # Never spend more on the basis of a failed request.
        req=urllib.request.Request(HOST+league+"/"+endpoint+("?" + query if query else ""),headers={"X-API-Key":self.key,"Accept":"application/json","Accept-Encoding":"gzip"})
        with self.opener.open(req,timeout=8) as r:
            if r.status!=200 or r.headers.get_content_type()!="application/json": raise Invalid()
            remaining=r.headers.get("X-Daily-Remaining")
            self.remaining=int(remaining) if remaining and remaining.isdigit() else None
            if self.remaining is not None and self.remaining<75: self.stopped=True
            stream=gzip.GzipFile(fileobj=r) if r.headers.get("Content-Encoding")=="gzip" else r
            limit=12_000_000 if action=="prices" else LIMIT
            raw=stream.read(limit+1)
            if len(raw)>limit: raise Invalid()
            return json.loads(raw)


def generate(feed, now):
    events={}
    result={"version":1,"generatedAt":int(now),"leagues":{}}
    legacy={"version":1,"status":"inactive" if feed is None else "unavailable","games":{}}
    for scope,(league,action) in SPECS.items():
        status="inactive" if feed is None else "unavailable"
        games=[]
        if feed is not None and not getattr(feed,"stopped",False):
            try:
                raw=feed.get(league,action)
                sample_now=time.time() if isinstance(feed,Feed) else now
                result["generatedAt"]=max(result["generatedAt"],int(sample_now))
                games=splits(raw,league,sample_now) if action=="splits" else odds(raw,league,sample_now)
                status="connected" if games else "empty"
                if action=="splits" and games:
                    for row in raw["games"]:
                        g=provider_identity(row,sample_now) if isinstance(row,dict) else None
                        if g:
                            key=(scope,fixture_key(g))
                            events[key]=row.get("event_id") if key not in events else None
                if scope=="nfl":
                    try:
                        fixtures=upcoming(json.loads(BASE.with_name("schedule.json").read_text()),sample_now)
                        legacy=current(lambda _:raw,fixtures,sample_now)
                    except Exception:
                        # Generic display is independent of legacy fixture validation.
                        pass
            except urllib.error.HTTPError as e:
                status="unavailable"
                print("Money flow",scope,"HTTP",e.code)
                if e.code in (401,403,429):
                    # Authorization errors can be sport-specific; stop only on rate limit.
                    if e.code in (401,429): feed.stopped=True
            except Exception:
                print("Money flow",scope,"response or transport unavailable")
        result["leagues"][scope]={"status":status,"type":"odds-only" if action=="odds" else "splits","games":games}
        print("Money flow",scope,status,len(games))
    if isinstance(feed,Feed):enrich(feed,result,events)
    return result,legacy


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--site",type=Path,required=True)
    site=parser.parse_args().site.resolve()
    if site.name!="_site" or not site.is_dir() or site==ROOT: raise SystemExit("Expected generated site")
    key=os.environ.get("PROPLINE_API_KEY","").strip()
    feed=Feed(key) if key else None
    result,legacy=generate(feed,time.time())
    # The release child sees neither the API key nor the Actions environment.
    subprocess.run(["node", str(Path(__file__).with_name("market-release.cjs")), str(site)],
                   input=json.dumps(result, allow_nan=False), text=True, check=True,
                   timeout=45, env={"PATH":os.environ["PATH"]})
    write(site/"research-ledger"/"nfl"/"money-now.json",legacy)
    print("Money flow requests:",feed.requests if feed else 0)

if __name__=="__main__": main()
