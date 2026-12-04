"""Collect source-native ESPN game events, preserving provenance and missing coverage.
No scoreboard totals are converted into fictional plays.
"""
import datetime as dt,json,urllib.request,os,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/'research-ledger'/'event-intelligence'
FEEDS={'nfl':('football','nfl'),'ncaa':('football','college-football'),'nba':('basketball','nba'),'ncaab':('basketball','mens-college-basketball'),'soccer':('soccer','eng.1'),'mlb':('baseball','mlb'),'nhl':('hockey','nhl'),'tennis-atp':('tennis','atp'),'tennis-wta':('tennis','wta'),'ufc':('mma','ufc')}
from stage1_collect import SPORTS
FEEDS.update({k:v for k,v in SPORTS.items() if k.startswith('soccer-')})
FEEDS.pop('soccer',None)
def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'CurrentscyPicks/4.1.2'}),timeout=20) as f:return json.load(f)
def extract(payload):
    result={}
    for key in ('plays','drives','scoringPlays','playByPlay','commentary','gameInfo','boxscore','header','winprobability'):
        value=payload.get(key)
        if isinstance(value,(list,dict)) and value:result[key]=value
    return result
def atomic(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(data,separators=(',',':')));tmp.replace(path)
def collect(fetcher=fetch,now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    health={}
    for sport,(category,league) in FEEDS.items():
        base=f'https://site.api.espn.com/apis/site/v2/sports/{category}/{league}'
        status={'games':0,'eventPayloads':0,'errors':[],'completeCoverage':False}
        health[sport]=status
        seen=set()
        for offset in range(-7,1):
            day=(now+dt.timedelta(days=offset)).strftime('%Y%m%d')
            try:board=fetcher(f'{base}/scoreboard?dates={day}&limit=300')
            except Exception as e:status['errors'].append({'day':day,'error':str(e)});continue
            for game in board.get('events',[]):
                gid=str(game.get('id',''))
                if not gid.isdigit() or gid in seen:continue
                typ=game.get('status',{}).get('type',{})
                if typ.get('state') not in ('in','post'):continue
                seen.add(gid)
                status['games']+=1
                url=f'{base}/summary?event={gid}'
                try:
                    payload=extract(fetcher(url))
                    if not payload:raise ValueError('No supported summary fields')
                    has_events=any(payload.get(k) for k in ('plays','drives','scoringPlays','playByPlay','commentary'))
                    if has_events:status['eventPayloads']+=1
                    record={'sport':sport,'gameId':gid,'sourceUrl':url,'observedAt':now.isoformat(),'eventFieldsPresent':has_events,'simulationReady':False,'payload':payload}
                    digest=hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()
                    path=ROOT/'snapshots'/sport/gid/(digest+'.json')
                    if not path.exists():atomic(path,record)
                except Exception as e:status['errors'].append({'gameId':gid,'error':str(e)})
    atomic(ROOT/'coverage.json',{'observedAt':now.isoformat(),'sports':health,'note':'Summary field presence is not verified event completeness; tennis/UFC may lack point/round events. Soccer uses all leagues configured in Stage 1.'})
    return health
if __name__=='__main__':print(json.dumps(collect()))
