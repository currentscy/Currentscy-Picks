#!/usr/bin/env python3
"""Read-only NCAA men's basketball entitlement probe. Never publish keys or payloads."""
import datetime as dt
import json
import os
import urllib.request
import urllib.error
from pathlib import Path
from urllib.parse import urlencode, quote

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER = urllib.request.build_opener(NoRedirect())
REPORT = {"version": 1, "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "providers": {}}

def count_records(data, collection=None):
    if collection:
        if not isinstance(data, dict) or not isinstance(data.get(collection), list):
            return None
        data = data[collection]
    if isinstance(data, list) and all(isinstance(x, dict) for x in data):
        return len(data)
    return None

def probe(url, key, header, collection=None, bearer=False):
    if not key:
        return {"status": "secret_missing"}, None
    try:
        req = urllib.request.Request(url, headers={
            header: ("Bearer " if bearer else "") + key,
            "Accept": "application/json", "User-Agent": "Currentscy-Picks-Entitlement-Check/1.0"
        })
        with OPENER.open(req, timeout=20) as response:
            code = response.status
            raw = response.read(12_000_001)
        if len(raw) > 12_000_000:
            return {"status": "response_too_large", "http": code}, None
        data = json.loads(raw)
        count = count_records(data, collection)
        if count is None:
            return {"status": "unexpected_schema", "http": code}, None
        return {"status": "verified_payload" if count else "authorized_empty", "http": code, "records": count}, data
    except urllib.error.HTTPError as exc:
        return {"status": {401:"unauthorized",403:"forbidden",404:"not_found",429:"rate_limited",400:"bad_request"}.get(exc.code,"http_error"),"http":exc.code}, None
    except (TimeoutError, urllib.error.URLError):
        return {"status":"network_error"}, None
    except (ValueError, UnicodeError):
        return {"status":"invalid_response"}, None

def run():
    today = dt.datetime.now(dt.timezone.utc).date()
    season = today.year + (today.month >= 7)
    yesterday = today - dt.timedelta(days=1)
    # First use the existing CFBD key, then a dedicated CBBD key only if configured.
    cbbd = os.environ.get("CFBD_API_KEY") or os.environ.get("CBBD_API_KEY")
    cbbd_name = "CFBD_API_KEY" if os.environ.get("CFBD_API_KEY") else "CBBD_API_KEY"
    p = {"credential":cbbd_name,"configured":bool(cbbd),"checks":{}}
    REPORT["providers"]["CollegeBasketballData"]=p
    base = "https://api.collegebasketballdata.com"
    q = urlencode({"season":season,"team":"Duke"})
    p["checks"]["games"], games = probe(base+"/games?"+q,cbbd,"Authorization",bearer=True)
    if games:
        finals=[g for g in games if g.get("status")=="final" and g.get("id") is not None]
        finals.sort(key=lambda g:str(g.get("startDate","")), reverse=True)
        for path,label in [("/games/teams","team_box"),("/games/players","player_box")]:
            p["checks"][label],_=probe(base+path+"?"+q,cbbd,"Authorization",bearer=True)
        if finals:
            game_id=quote(str(finals[0]["id"]),safe="")
            for path,label in [("/plays/game/","play_by_play"),("/substitutions/game/","substitutions"),("/lineups/game/","lineups")]:
                p["checks"][label],_=probe(base+path+game_id,cbbd,"Authorization",bearer=True)
        else:
            for label in ("play_by_play","substitutions","lineups"):
                p["checks"][label]={"status":"no_completed_sample"}
    # Sportradar trial and production access are separate entitlement checks.
    sr=os.environ.get("SPORTRADAR_API_KEY")
    p={"credential":"SPORTRADAR_API_KEY","configured":bool(sr),"checks":{}}
    REPORT["providers"]["Sportradar"]=p
    for tier in ("trial","production"):
        url=f"https://api.sportradar.com/ncaamb/{tier}/v8/en/games/{yesterday:%Y/%m/%d}/schedule.json"
        result,data=probe(url,sr,"x-api-key","games")
        p["checks"][tier+"_schedule"]=result
        if data is not None:
            completed=[g for g in data.get("games",[]) if g.get("id") and g.get("status") in ("closed","complete")]
            if completed:
                # The daily schedule alone is not evidence of detailed stats entitlement.
                gid=quote(str(completed[0]["id"]),safe="")
                # Summary responses have a game id and teams rather than a record array.
                # Validate object structure in a separate bounded request.
                url=f"https://api.sportradar.com/ncaamb/{tier}/v8/en/games/{gid}/summary.json"
                p["checks"][tier+"_summary"]=object_probe(url,sr,"x-api-key")
            else: p["checks"][tier+"_summary"]={"status":"no_completed_sample"}
        if not sr: break
    sdio=os.environ.get("SPORTSDATAIO_API_KEY") or os.environ.get("SPORTSDATA_API_KEY")
    p={"credential":"SPORTSDATAIO_API_KEY" if os.environ.get("SPORTSDATAIO_API_KEY") else "SPORTSDATA_API_KEY","configured":bool(sdio),"checks":{}}
    REPORT["providers"]["SportsDataIO"]=p
    base="https://api.sportsdata.io/v3/cbb"
    for label,path in [("players","/scores/json/Players"),("injuries","/scores/json/InjuredPlayers"),("team_game_stats",f"/scores/json/TeamGameStatsByDate/{yesterday}"),("player_game_stats",f"/stats/json/PlayerGameStatsByDate/{yesterday}")]:
        p["checks"][label],_=probe(base+path,sdio,"Ocp-Apim-Subscription-Key")
    synergy=os.environ.get("SYNERGY_API_KEY") or sr
    p={"credential":"SYNERGY_API_KEY" if os.environ.get("SYNERGY_API_KEY") else "SPORTRADAR_API_KEY","configured":bool(synergy),"checks":{}}
    REPORT["providers"]["Synergy"]=p
    # This metadata probe establishes access only, not current-season play-type coverage.
    p["checks"]["seasons"]=object_probe("https://api.sportradar.com/synergy/basketball/ncaamb/seasons",synergy,"x-api-key",synergy=True)
    out=Path("research-ledger/ncaab/provider-entitlement-audit.json")
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(REPORT,indent=2)+"\n")
    print(json.dumps(REPORT,indent=2))

def object_probe(url,key,header,synergy=False):
    if not key:return {"status":"secret_missing"}
    try:
        req=urllib.request.Request(url,headers={header:key,"Accept":"application/json","User-Agent":"Currentscy-Picks-Entitlement-Check/1.0"})
        with OPENER.open(req,timeout=20) as response:
            code=response.status
            raw=response.read(12_000_001)
        if len(raw)>12_000_000:return {"status":"response_too_large","http":code}
        d=json.loads(raw)
        if synergy:
            for collection in (None,"seasons","data","items","results"):
                n=count_records(d,collection)
                if n is not None:return {"status":"verified_payload" if n else "authorized_empty","http":code,"records":n}
            return {"status":"unexpected_schema","http":code}
        if isinstance(d,dict) and isinstance(d.get("home"),dict) and isinstance(d.get("away"),dict):
            return {"status":"verified_payload","http":code,"records":2}
        return {"status":"unexpected_schema","http":code}
    except urllib.error.HTTPError as exc:
        return {"status":{401:"unauthorized",403:"forbidden",404:"not_found",429:"rate_limited",400:"bad_request"}.get(exc.code,"http_error"),"http":exc.code}
    except (TimeoutError,urllib.error.URLError):return {"status":"network_error"}
    except (ValueError,UnicodeError):return {"status":"invalid_response"}

if __name__=="__main__":run()
