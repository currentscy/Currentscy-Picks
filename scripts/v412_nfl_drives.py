"""V4.1.2 NFL historical drive archive; preserve source identity and scoring evidence."""
import csv,gzip,io,json,datetime as dt,urllib.request,os
from collections import defaultdict
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'research-ledger'/'event-intelligence'/'nfl-drives.json'
def normalize(rows):
    groups=defaultdict(list)
    for r in rows:
        if r.get('game_id') and r.get('drive') and r.get('play_id'):
            groups[(r['game_id'],r['drive'])].append(r)
    result=[]
    for (game,drive),plays in groups.items():
        plays.sort(key=lambda r:float(r['play_id']))
        teams={r.get('posteam') for r in plays if r.get('posteam')}
        if len(teams)!=1: continue
        team=next(iter(teams))
        events=[]
        for r in plays:
            if r.get('no_play')=='1':continue
            if r.get('touchdown')=='1' or r.get('field_goal_result')=='made' or r.get('safety')=='1' or r.get('extra_point_result') or r.get('two_point_conv_result'):
                events.append({k:r.get(k) for k in ('play_id','qtr','desc','td_team','posteam','defteam','touchdown','field_goal_result','safety','extra_point_result','two_point_conv_result','total_home_score','total_away_score','home_team','away_team','posteam_score','posteam_score_post','defteam_score','defteam_score_post')})
        result.append({'gameId':game,'driveId':drive,'team':team,'date':plays[0].get('game_date'),'period':plays[0].get('qtr'),'result':plays[-1].get('drive_end_transition'),'plays':len(plays),'scoringEvents':events,'scoreEvidence':[ {k:r.get(k) for k in ('play_id','qtr','posteam','defteam','home_team','away_team','total_home_score','total_away_score','posteam_score','posteam_score_post','defteam_score','defteam_score_post','no_play')} for r in plays ]})
    return result
def main():
    seasons=[int(x) for x in os.environ.get('NFL_SEASONS','2024,2025,2026').split(',')]
    allrows=[];sources=[]
    for season in seasons:
        url=f'https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{season}.csv.gz'
        with urllib.request.urlopen(url,timeout=120) as f: raw=f.read()
        reader=csv.DictReader(io.StringIO(gzip.decompress(raw).decode('utf-8-sig')))
        required={'game_id','drive','play_id','posteam','qtr','touchdown','field_goal_result','safety','extra_point_result','two_point_conv_result'}
        if not required.issubset(reader.fieldnames or []):raise ValueError('Missing source fields')
        drives=normalize(reader)
        if len(drives)<100:raise ValueError('Insufficient drive sample')
        allrows.extend(drives);sources.append({'season':season,'url':url,'drives':len(drives)})
    payload={'observedAt':dt.datetime.now(dt.timezone.utc).isoformat(),'sources':sources,'drives':allrows,'simulationReady':False,'note':'Drive grouping requires score attribution and conversion reconciliation before simulation.'}
    OUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUT.with_suffix('.tmp');tmp.write_text(json.dumps(payload,separators=(',',':')));tmp.replace(OUT)
if __name__=='__main__':main()
