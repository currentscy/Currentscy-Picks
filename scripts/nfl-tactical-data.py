"""V4.2.17: source-attributed NFL tactical history, shadow evidence only.
Input: confirmed completed ESPN historical fixtures, grouped by upcoming match.
Output: per-fixture paired sample metrics, with no inferred missing values.
nflverse PBP / PFR via nflverse CC BY 4.0; FTN via nflverse CC BY-SA 4.0.
"""
import csv, gzip, io, json, math, sys, urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from statistics import mean

BASE="https://github.com/nflverse/nflverse-data/releases/download/"
ALIASES={"LAR":"LA","WSH":"WAS","JAC":"JAX","OAK":"LV","SD":"LAC","STL":"LA"}
def team(x):
    x=str(x or "").upper()
    return ALIASES.get(x,x)
def number(x):
    try:
        n=float(x)
        return n if math.isfinite(n) else None
    except (ValueError,TypeError):
        return None
def bit(x):
    if str(x).lower() in ("true","1","1.0"): return 1
    if str(x).lower() in ("false","0","0.0"): return 0
    return None
def read(url):
    req=urllib.request.Request(url,headers={"User-Agent":"Currentscy-Picks-tactical-coverage/4.2.17"})
    with urllib.request.urlopen(req,timeout=45) as r:
        raw=r.read(100_000_001)
    if len(raw)>100_000_000: raise ValueError("source exceeds size bound")
    if url.endswith(".gz"): raw=gzip.decompress(raw)
    return csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
NGS_RAW="https://raw.githubusercontent.com/sportsdataverse/nfl-ngs-raw/main/ngs/"
def read_json(url):
    req=urllib.request.Request(url,headers={"User-Agent":"Currentscy-Picks-tactical-research"})
    with urllib.request.urlopen(req,timeout=15) as response:
        data=response.read(4_000_001)
    if len(data)>4_000_000:raise ValueError("JSON source too large")
    return json.loads(data)
def normalize_ngs_week(payload,teams,season,week,stat='rushing'):
    if not isinstance(payload,dict) or payload.get('season')!=season or payload.get('seasonType')!='REG' or payload.get('week')!=week:return []
    mapping=defaultdict(set)
    for t in teams:
        if t.get('season')==season and t.get('teamId') and t.get('abbr'):mapping[str(t['teamId'])].add(team(t['abbr']))
    rows=[]
    fields={'rushAttempts':'rush_attempts','rushYards':'rush_yards','expectedRushYards':'expected_rush_yards','rushYardsOverExpected':'rush_yards_over_expected','percentAttemptsGteEightDefenders':'percent_attempts_gte_eight_defenders','avgTimeToLos':'avg_time_to_los'}
    if stat=='receiving':fields={'targets':'targets','receptions':'receptions','yards':'yards','avgCushion':'avg_cushion','avgSeparation':'avg_separation','avgIntendedAirYards':'avg_intended_air_yards','avgYAC':'avg_yac','avgExpectedYAC':'avg_expected_yac','avgYACAboveExpectation':'avg_yac_above_expectation'}
    elif stat!='rushing':return []
    for x in payload.get('stats',[]):
        p=x.get('player') or {};tid=str(x.get('teamId') or '')
        if p.get('season')!=season or p.get('seasonType')!='REG' or p.get('week')!=week or str(p.get('currentTeamId'))!=tid or len(mapping[tid])!=1 or not p.get('gsisId'):continue
        r={'season':season,'season_type':'REG','week':week,'team_abbr':next(iter(mapping[tid])),'player_gsis_id':p['gsisId'],'ngs_source':'NFL NGS via SportsDataverse (CC BY 4.0 for SportsDataverse data)'}
        r.update({dest:number(x.get(src)) for src,dest in fields.items()})
        if (r.get('rush_attempts' if stat=='rushing' else 'targets') or 0)>0:rows.append(r)
    return rows
def ngs_archive(season,weeks,fetch=read_json,stat='rushing'):
    teams=fetch(NGS_RAW+f'teams/json/{season}.json')
    if not isinstance(teams,list):raise ValueError("invalid team directory")
    rows=[];missing=[]
    for week in sorted(set(weeks)):
        if not 1<=week<=18:continue
        try:
            data=normalize_ngs_week(fetch(NGS_RAW+f'statboard/{stat}/{season}/REG_{week}.json'),teams,season,week,stat)
            if data:rows.extend(data)
            else:missing.append(week)
        except Exception:missing.append(week)
    return rows,missing
def recover_ngs_weeks(primary,season,weeks,stat='rushing',archive=ngs_archive):
    """Recover missing weekly cohorts without combining duplicate player-week data."""
    requested={w for w in weeks if isinstance(w,int) and 1<=w<=18}
    volume='rush_attempts' if stat=='rushing' else 'targets'
    def key(r):
        w=number(r.get('week'))
        if number(r.get('season'))!=season or r.get('season_type')!='REG' or w not in requested or not r.get('player_gsis_id') or not team(r.get('team_abbr')) or (number(r.get(volume)) or 0)<=0:return None
        return (int(w),str(r['player_gsis_id']))
    def unique(rows):
        out={};conflicts=set()
        for r in rows:
            k=key(r)
            if k is None:continue
            if k in out and out[k]!=r:conflicts.add(k)
            else:out[k]=r
        return {k:v for k,v in out.items() if k not in conflicts}
    original=unique(primary)
    missing=requested-{k[0] for k in original}
    recovered={}
    if missing:
        try:
            rows,_=archive(season,missing,stat=stat)
            recovered={k:v for k,v in unique(rows).items() if k[0] in missing}
        except Exception:pass
    combined={**original,**recovered}
    return list(combined.values()),{'primaryWeeks':sorted({k[0] for k in original}),'recoveredWeeks':sorted({k[0] for k in recovered}),'missingWeeks':sorted(requested-{k[0] for k in combined}),'primaryRows':len(original),'recoveredRows':len(recovered)}
def capture_metrics(rows, ftn):
    samples=defaultdict(list)
    def add(k,v):
        if v is not None and math.isfinite(v):samples[k].append(v)
    for r in rows:
        if r.get("play_type") not in ("pass","run") or bit(r.get("no_play"))==1:continue
        if bit(r.get("qb_kneel"))==1 or bit(r.get("qb_spike"))==1:continue
        epa=number(r.get("epa"))
        add("epaPlay",epa)
        add("successRate",int(epa>0) if epa is not None else None)
        drop=bit(r.get("qb_dropback"))
        if drop==1:
            add("epaDropback",epa)
            add("qbHitRate",bit(r.get("qb_hit")))
            add("cpoe",number(r.get("cpoe")))
            add("airYards",number(r.get("air_yards")))
        if r.get("play_type")=="run" and drop!=1:add("epaRush",epa)
        yards=number(r.get("yards_gained"))
        if yards is not None:add("explosiveRate",int(yards>=(20 if drop==1 else 10)))
        down=number(r.get("down"));wp=number(r.get("wp"))
        if down in (1,2) and wp is not None and .2<=wp<=.8 and drop is not None:add("neutralPassRate",drop)
        if down==4:
            add("fourthDownConversion",bit(r.get("first_down")))
        if number(r.get("qtr")) in (3,4):add("secondHalfEpa",epa)
        x=ftn.get((r.get("game_id"),str(number(r.get("play_id")))))
        if x:
            add("motionRate",bit(x.get("is_motion")))
            add("rpoRate",bit(x.get("is_rpo")))
            if drop==1:
                add("playActionRate",bit(x.get("is_play_action")))
                add("blitzRate",int(number(x.get("n_blitzers"))>0) if number(x.get("n_blitzers")) is not None else None)
                add("passRushers",number(x.get("n_pass_rushers")))
    return {k:{"value":mean(v),"plays":len(v)} for k,v in samples.items() if len(v)>=8 or k=="fourthDownConversion" and len(v)>=1}
def resolve(fixtures,pbp,ftn,pfr):
    games=defaultdict(list)
    for r in pbp:
        if r.get("game_id") and r.get("game_date"):games[r["game_id"]].append(r)
    index=defaultdict(list)
    for gid,rows in games.items():
        r=rows[0]
        index[(r["game_date"],team(r.get("away_team")),team(r.get("home_team")))].append(gid)
    chart={}
    for r in ftn:
        key=(r.get("nflverse_game_id"),str(number(r.get("nflverse_play_id"))))
        if key in chart:chart[key]=None
        else:chart[key]=r
    pressures=defaultdict(list)
    for r in pfr:
        if r.get("game_id") and r.get("team"):
            pressures[(r["game_id"],team(r["team"]))].append(r)
    pergame={}
    for fixture in fixtures:
        for side in ("away","home"):
            for g in fixture["history"][side]:
                if g["id"] in pergame:continue
                ids=index.get((g["day"],team(g["away"]),team(g["home"])),[])
                if len(ids)!=1:continue
                gid=ids[0];rows=games[gid]
                # Require both independent final scores to agree, not merely teams/date.
                ha=[number(x.get("total_home_score")) for x in rows]
                aa=[number(x.get("total_away_score")) for x in rows]
                ha=[x for x in ha if x is not None];aa=[x for x in aa if x is not None]
                if not ha or not aa or max(ha)!=g["homeScore"] or max(aa)!=g["awayScore"]:continue
                metrics={}
                for abbr in (team(g["away"]),team(g["home"])):
                    own=[x for x in rows if team(x.get("posteam"))==abbr]
                    # Dedupe play IDs; conflicting duplicate rows are excluded.
                    unique={}
                    for r in own:
                        k=r.get("play_id")
                        if not k:continue
                        if k in unique:unique[k]=None
                        else:unique[k]=r
                    own=[r for r in unique.values() if r is not None]
                    result=capture_metrics(own,chart)
                    prs=pressures.get((gid,abbr),[])
                    valid=[number(r.get("times_pressured_pct")) for r in prs]
                    # A single reported passer is safe; multi-QB weighted denominator not supplied.
                    if len(prs)==1 and valid[0] is not None and 0<=valid[0]<=100:
                        result["pressureRate"]={"value":valid[0],"plays":None}
                    metrics[abbr]=result
                pergame[g["id"]]={"sourceGameId":gid,"teams":metrics}
    output={}
    for fixture in fixtures:
        out={}
        for side in ("away","home"):
            abbr=team(fixture[side]);pairs=[]
            for g in fixture["history"][side]:
                match=pergame.get(g["id"])
                if not match:continue
                own=match["teams"].get(abbr,{});op=team(g["home"] if team(g["away"])==abbr else g["away"])
                other=match["teams"].get(op,{})
                pairs.append((match["sourceGameId"],own,other))
            keys=set(k for _,a,b in pairs for k in a if k in b)
            metrics={}
            for k in keys:
                available=[(gid,a[k],b[k]) for gid,a,b in pairs if k in a and k in b]
                if len(available)<3:continue
                metrics[k]={"for":mean(a["value"] for _,a,b in available),"against":mean(b["value"] for _,a,b in available),"n":len(available),"gameIds":[gid for gid,a,b in available],"playsFor":sum(a["plays"] or 0 for _,a,b in available),"playsAgainst":sum(b["plays"] or 0 for _,a,b in available)}
            out[side]=metrics
        output[fixture["id"]]=out
    return output
def main():
    payload=json.load(sys.stdin);season=int(payload["season"]);sources={}
    def get(name,path,required=False):
        url=BASE+path
        try:
            rows=list(read(url));sources[name]={"url":url,"rows":len(rows),"state":"available" if rows else "empty"}
            return rows
        except Exception as e:
            sources[name]={"url":url,"state":"unavailable","reason":str(e)[:160]}
            if required:print("PBP unavailable: "+str(e),file=sys.stderr)
            return []
    pbp=get("nflverse",f"pbp/play_by_play_{season}.csv.gz",True)
    ftn=get("FTN via nflverse",f"ftn_charting/ftn_charting_{season}.csv")
    pfr=get("PFR via nflverse",f"pfr_advstats/advstats_week_pass_{season}.csv")
    result=resolve(payload["fixtures"],pbp,ftn,pfr)
    import importlib.util, pathlib
    spec=importlib.util.spec_from_file_location('player_tactics',pathlib.Path(__file__).with_name('player-tactics.py'));mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    players=get('Player ID registry','players/players.csv')
    defenders=get('PFR defensive charting',f'pfr_advstats/advstats_week_def_{season}.csv')
    part=get('Current participation',f'pbp_participation/pbp_participation_{season}.csv')
    prior=get('Prior participation',f'pbp_participation/pbp_participation_{season-1}.csv')
    prior_pbp=get('Prior PBP',f'pbp/play_by_play_{season-1}.csv.gz')
    prior_ftn=get('Prior FTN charting',f'ftn_charting/ftn_charting_{season-1}.csv') if prior else []
    snaps=get('PFR snap counts',f'snap_counts/snap_counts_{season}.csv')
    rushing=get('PFR advanced rushing',f'pfr_advstats/advstats_week_rush_{season}.csv')
    # The documented combined CSV can be absent; try the season-specific
    # naming used by the upstream NGS data releases, then fail closed.
    ngs=get('NFL NGS rushing','nextgen_stats/ngs_rushing.csv')
    if not ngs:ngs=get('NFL NGS rushing seasonal',f'nextgen_stats/ngs_{season}_rushing.csv')
    days={g['day'] for f in payload['fixtures'] for side in ('away','home') for g in f['history'][side]}
    weeks={int(w) for r in pbp if r.get('game_date') in days and r.get('season_type')=='REG' and (w:=number(r.get('week'))) is not None and w.is_integer() and 1<=w<=18}
    ngs,recovery=recover_ngs_weeks(ngs,season,weeks)
    sources['NFL NGS via SportsDataverse']={'url':NGS_RAW,'state':'available' if recovery['recoveredRows'] else 'not_needed' if not recovery['missingWeeks'] else 'unavailable','rows':recovery['recoveredRows'],**recovery,'attribution':'Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; NFL NGS source rights retained'}
    receiving,recovery=recover_ngs_weeks([],season,weeks,stat='receiving')
    sources['NFL NGS receiving via SportsDataverse']={'url':NGS_RAW,'state':'available' if receiving else 'unavailable','rows':len(receiving),**recovery,'attribution':'Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; NFL NGS source rights retained'}
    # Optional authorized, dated team-level export; no scraping past access controls.
    import os
    scheme_export=None
    export_path=os.environ.get('NFL_RUN_SCHEME_EXPORT')
    if export_path:
        try:
            with open(export_path,encoding='utf-8') as file:
                scheme_export=json.load(file)
            if not isinstance(scheme_export,dict) or not isinstance(scheme_export.get('rows'),list):raise ValueError('invalid snapshot shape')
            sources['NFL Trends / ESPN scheme snapshot']={'state':'provided','rows':len(scheme_export['rows']),'scope':'subject to team, date and permission checks'}
        except Exception as e:
            scheme_export=None
            sources['NFL Trends / ESPN scheme snapshot']={'state':'unavailable','reason':str(e)[:120]}
    else:sources['NFL Trends / ESPN scheme snapshot']={'state':'unavailable','reason':'No authorized dated export configured'}
    full_routes=None
    route_path=os.environ.get('NFL_FULL_ROUTE_EXPORT')
    route_url=os.environ.get('NFL_FULL_ROUTE_URL')
    if route_path or route_url:
        try:
            if route_path:
                with open(route_path,'rb') as f:raw=f.read(20_000_001)
            else:
                from urllib.parse import urlparse
                u=urlparse(route_url)
                if u.scheme!='https' or not u.hostname or u.username or u.password:raise ValueError('invalid secure endpoint')
                class NoRedirect(urllib.request.HTTPRedirectHandler):
                    def redirect_request(self,*args,**kwargs):return None
                token=os.environ.get('NFL_FULL_ROUTE_TOKEN')
                if not token:raise ValueError('missing token')
                req=urllib.request.Request(route_url,headers={'Accept':'application/json','Authorization':'Bearer '+token})
                with urllib.request.build_opener(NoRedirect()).open(req,timeout=30) as f:raw=f.read(20_000_001)
            if len(raw)>20_000_000:raise ValueError('export too large')
            full_routes=json.loads(raw)
            valid=mod.authorized_route_index(full_routes,season,datetime.now(timezone.utc).timestamp())
            sources['Authorized full-route charting']={'state':'provided' if valid else 'invalid_or_empty','validatedPlays':len(valid)}
            blocks=mod.authorized_block_index(full_routes,season,datetime.now(timezone.utc).timestamp())
            sources['Authorized individual blocking']={'state':'provided' if blocks else 'invalid_or_empty','validatedPlays':len(blocks)}
            if not valid and not blocks:full_routes=None
        except Exception:
            full_routes=None
            sources['Authorized full-route charting']={'state':'unavailable','reason':'Authorized export could not be retrieved or validated'}
    else:sources['Authorized full-route charting']={'state':'not_configured','reason':'No licensed export or endpoint configured'}
    if 'Authorized individual blocking' not in sources:sources['Authorized individual blocking']={'state':'unavailable' if route_path or route_url else 'not_configured','reason':'No validated licensed blocking export'}
    tactical=mod.collect(payload['fixtures'],pbp,ftn,players,defenders,part,prior_pbp,prior,season,snaps,rushing,ngs,scheme_export,receiving,prior_ftn,full_routes)
    json.dump({"observedAt":datetime.now(timezone.utc).isoformat(),"sources":sources,"games":result,"playerTactics":tactical,"license":"nflverse CC BY 4.0; FTN via nflverse CC BY-SA 4.0; derived FTN metrics CC BY-SA 4.0; SportsDataverse CC BY 4.0 for its data; NFL NGS source rights retained"},sys.stdout,allow_nan=False)
if __name__=="__main__":main()
