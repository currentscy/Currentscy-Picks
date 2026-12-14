"""Source-attributed NFL tactical evidence. No guessed coverage assignments.
Current PBP and FTN charting: CC BY 4.0 / CC BY-SA 4.0 respectively.
Participation: FTN via nflverse, CC BY-SA 4.0.
"""
from collections import defaultdict, Counter
from statistics import mean
import math, re, json
from pathlib import Path
def num(x):
    try:
        v=float(x)
        return v if math.isfinite(v) else None
    except (ValueError,TypeError):return None
def bit(x):
    return 1 if str(x).lower() in ('1','1.0','true') else 0 if str(x).lower() in ('0','0.0','false') else None
def team(x):
    return {'LAR':'LA','WSH':'WAS','JAC':'JAX','OAK':'LV','SD':'LAC','STL':'LA'}.get(str(x or '').upper(),str(x or '').upper())
def present(x):return str(x or '').strip() not in ('','NA','NaN','None','null')
def valid(r):
    return r.get('play_type') in ('pass','run') and bit(r.get('no_play'))!=1 and bit(r.get('play_deleted'))!=1 and bit(r.get('qb_kneel'))!=1 and bit(r.get('qb_spike'))!=1 and bit(r.get('two_point_attempt'))!=1
def join(rows,game,play):
    d={}
    for r in rows:
        p=num(r.get(play));g=r.get(game)
        if not g or p is None:continue
        key=(g,p)
        d[key]=r if key not in d else None
    return d
def profile(rows,chart):
    vals=defaultdict(list)
    def add(k,v):
        if v is not None:vals[k].append(v)
    for r in rows:
        drop=bit(r.get('qb_dropback'));d=num(r.get('down'));margin=num(r.get('score_differential'));wp=num(r.get('wp'))
        add('dropbackRate',drop)
        if d in (1,2):
            if margin is not None and margin>=8:add('leadingEarlyPass',drop)
            elif margin is not None and margin<=-8:add('trailingEarlyPass',drop)
            elif margin is not None:add('closeEarlyPass',drop)
            if wp is not None and .2<=wp<=.8:add('neutralEarlyPass',drop)
        if d==4:add('fourthDownOffensiveSuccess',bit(r.get('first_down')))
        add('shotgunRate',bit(r.get('shotgun')))
        x=chart.get((r.get('game_id'),num(r.get('play_id'))))
        if x:
            for k,c in [('motionRate','is_motion'),('rpoRate','is_rpo'),('noHuddleRate','is_no_huddle')]:add(k,bit(x.get(c)))
            if drop==1:
                for k,c in [('playActionRate','is_play_action'),('screenRate','is_screen_pass')]:add(k,bit(x.get(c)))
                bl=num(x.get('n_blitzers'));add('blitzFacedRate',int(bl>0) if bl is not None else None)
            add('boxDefenders',num(x.get('n_defense_box')))
    return {k:{'value':mean(v),'n':len(v)} for k,v in vals.items() if len(v)>=12}
def game_script_profile(rows):
    """Current-team observed play/opportunity mix, mutually exclusive score states."""
    states={k:{'plays':0,'dropbacks':0,'attempts':0,'designedCarries':0,'games':set()} for k in ('leading','neutral','trailing')}
    games=set();seen=set()
    for r in rows:
        gid=r.get('game_id');pid=num(r.get('play_id'));margin=num(r.get('score_differential'))
        drop=bit(r.get('qb_dropback'));attempt=bit(r.get('pass_attempt'));rush=bit(r.get('rush_attempt'));scramble=bit(r.get('qb_scramble'));sack=bit(r.get('sack'))
        if not valid(r) or not gid or pid is None or margin is None or None in (drop,attempt,rush,scramble,sack) or (gid,pid) in seen:continue
        if attempt and not drop or sack and not drop or scramble and not drop or rush and not scramble and drop:continue
        seen.add((gid,pid));games.add(gid)
        k='leading' if margin>=8 else 'trailing' if margin<=-8 else 'neutral'
        v=states[k];v['plays']+=1;v['dropbacks']+=drop;v['attempts']+=int(attempt==1 and sack==0);v['designedCarries']+=int(rush==1 and scramble==0);v['games'].add(gid)
    n=sum(v['plays'] for v in states.values())
    if len(games)<3 or n<100:return None
    return {'policy':'nfl-observed-game-script-v1','games':len(games),'plays':n,'states':{k:{**v,'games':len(v['games'])} for k,v in states.items()},'scope':'Current-team completed-game valid offensive plays, mutually exclusive score states; not a future score-state probability'}
def identities(players):
    pairs=defaultdict(set);info={}
    for r in players:
        g,e=r.get('gsis_id'),r.get('espn_id')
        if present(g) and present(e) and re.fullmatch(r'\d+(?:\.0)?',str(e)):
            e=str(e).split('.')[0];pairs[g].add(e);info[g]=r.get('display_name') or r.get('full_name') or g
    rev=Counter(e for s in pairs.values() if len(s)==1 for e in s)
    return {g:(next(iter(s)),info[g]) for g,s in pairs.items() if len(s)==1 and rev[next(iter(s))]==1}
def splits(rows,chart,ids):
    buckets=defaultdict(list)
    def add(gid,role,kind,r,y,c=None):
        if gid not in ids:return
        buckets[(ids[gid][0],role,kind)].append((r.get('game_id'),y,num(r.get('epa')),c))
    for r in rows:
        x=chart.get((r.get('game_id'),num(r.get('play_id')))) or {}
        if bit(r.get('pass_attempt'))==1:
            air=num(r.get('air_yards'));types=['all']
            if air is not None:types+=['behindLine' if air<0 else 'short' if air<10 else 'intermediate' if air<20 else 'deep']
            for k,c in [('playAction','is_play_action'),('screen','is_screen_pass'),('motion','is_motion'),('rpo','is_rpo'),('contested','is_contested_ball')]:
                if bit(x.get(c))==1:types.append(k)
            bl=num(x.get('n_blitzers'))
            if bl is not None:types.append('blitz' if bl>0 else 'noBlitz')
            comp=bit(r.get('complete_pass'));y=num(r.get('receiving_yards'))
            if comp==0:y=0
            for kind in types:
                add(r.get('receiver_player_id'),'target',kind,r,y,comp)
                add(r.get('passer_player_id'),'pass',kind,r,y,comp)
        if bit(r.get('rush_attempt'))==1 and bit(r.get('qb_scramble'))!=1:
            types=['all']
            if r.get('run_location') in ('left','middle','right'):types.append(r['run_location'])
            if r.get('run_gap') in ('end','tackle','guard'):types.append('gap_'+r['run_gap'])
            box=num(x.get('n_defense_box'))
            if box is not None:types.append('heavyBox' if box>=8 else 'lightBox')
            if bit(x.get('is_rpo'))==1:types.append('rpo')
            for kind in types:add(r.get('rusher_player_id'),'rush',kind,r,num(r.get('rushing_yards')))
    result=defaultdict(dict)
    for (pid,role,kind),v in buckets.items():
        games=len(set(x[0] for x in v));ys=[x[1] for x in v if x[1] is not None];ep=[x[2] for x in v if x[2] is not None];cs=[x[3] for x in v if x[3] is not None]
        if len(v)<8 or games<2:continue
        result[pid][role+':'+kind]={'n':len(v),'games':games,'yardsPerOpportunity':mean(ys) if len(ys)==len(v) else None,'epaPerOpportunity':mean(ep) if len(ep)>=8 else None,'epaN':len(ep),'completionRate':mean(cs) if len(cs)==len(v) and cs else None}
    return dict(result)
def quarterback_situations(rows,chart,participation,ids,season):
    """Observed passer-to-receiver tendencies, with measured timing kept separate.
    Denominators are explicit; unknown pressure, timing and reads stay unknown.
    """
    buckets=defaultdict(list)
    for r in rows:
        if bit(r.get('pass_attempt'))!=1 or bit(r.get('sack'))==1:continue
        q=r.get('passer_player_id')
        if q not in ids:continue
        key=(r.get('game_id'),num(r.get('play_id')))
        f=chart.get(key) or {};p=participation.get(key) or {}
        rec=r.get('receiver_player_id');receiver=ids.get(rec)
        t=num(p.get('time_to_throw'));t=t if t is not None and 0<t<=15 else None
        pressure=bit(p.get('was_pressure'));blitz=num(f.get('n_blitzers'))
        air=num(r.get('air_yards'));comp=bit(r.get('complete_pass'))
        yards=0 if comp==0 else num(r.get('receiving_yards')) if comp==1 else None
        read=str(f.get('read_thrown') or '').upper()
        if read in ('0.0','1.0','2.0'):read=read[0]
        read=read if read in ('0','1','2','CHK','DES','SD') else None
        down=num(r.get('down'));distance=num(r.get('ydstogo'));field=num(r.get('yardline_100'));margin=num(r.get('score_differential'))
        kinds=['all']
        if pressure is not None:kinds.append('pressured' if pressure else 'cleanPocket')
        if blitz is not None and 0<=blitz<=11 and blitz.is_integer():kinds.append('blitz' if blitz>0 else 'noBlitz')
        shell=str(p.get('defense_man_zone_type') or '').upper()
        if shell in ('MAN','ZONE'):kinds.append(shell.lower())
        if down in (1,2,3,4):kinds.append('down'+str(int(down)))
        if down==3 and distance is not None:kinds.append('thirdLong' if distance>=7 else 'thirdShortMedium')
        if field is not None and 0<field<=20:kinds.append('redZone')
        if margin is not None:kinds.append('leading' if margin>0 else 'trailing' if margin<0 else 'tied')
        for name,fieldname in [('playAction','is_play_action'),('screen','is_screen_pass'),('rpo','is_rpo')]:
            if bit(f.get(fieldname))==1:kinds.append(name)
        if t is not None:kinds.append('quickRelease' if t<=2.5 else 'extendedRelease')
        if pressure is not None and blitz is not None and 0<=blitz<=11 and blitz.is_integer():kinds.append(('pressured' if pressure else 'cleanPocket')+('Blitz' if blitz>0 else 'NoBlitz'))
        if read is not None:kinds.append('read:'+read)
        for kind in kinds:buckets[(ids[q],kind)].append((r.get('game_id'),receiver,t,comp,yards,air,read,bool(rec and present(rec))))
    def stats(v):
        timing=[x[2] for x in v if x[2] is not None];comps=[x[3] for x in v if x[3] is not None];ys=[x[4] for x in v if x[4] is not None];air=[x[5] for x in v if x[5] is not None]
        return {'attempts':len(v),'games':len(set(x[0] for x in v)),'timingN':len(timing),'avgTimeToThrow':mean(timing) if timing else None,'completionN':len(comps),'completionRate':mean(comps) if comps else None,'yardsN':len(ys),'yardsPerAttempt':mean(ys) if ys else None,'airYardsN':len(air),'avgAirYards':mean(air) if air else None}
    out={}
    for (qb,kind),v in sorted(buckets.items()):
        if qb[0] not in out:out[qb[0]]={'name':qb[1],'season':season,'situations':{},'source':'nflverse PBP; FTN charted read/blitz via nflverse; participation timing/pressure when available'}
        a=stats(v);targeted=sum(x[7] for x in v);known=sum(x[1] is not None for x in v);by=defaultdict(list)
        for x in v:
            if x[1] is not None:by[x[1]].append(x)
        a.update({'targetedAttempts':targeted,'identifiedTargets':known,'readN':sum(x[6] is not None for x in v),'sampleAdequate':a['attempts']>=12 and a['games']>=3,'receivers':[{'id':k[0],'name':k[1],**stats(z),'targetShare':len(z)/targeted if targeted else None} for k,z in sorted(by.items(),key=lambda item:(-len(item[1]),item[0]))]})
        out[qb[0]]['situations'][kind]=a
    return out
def pocket_research(rows,chart,participation,ids):
    # Pass attempts and sacks only: exclude scrambles, spikes and nullified plays.
    # Sacks are zero passing production, not zero pressure.
    samples=[]
    for r in rows:
        if not valid(r) or bit(r.get('qb_scramble'))==1:continue
        sack=bit(r.get('sack'));attempt=bit(r.get('pass_attempt'))
        if sack!=1 and attempt!=1:continue
        key=(r.get('game_id'),num(r.get('play_id')))
        p=participation.get(key) or {};f=chart.get(key) or {}
        pressure=bit(p.get('was_pressure'));blitz=num(f.get('n_blitzers'))
        if sack==1:pressure=1
        if blitz is not None and (not 0<=blitz<=11 or not blitz.is_integer()):blitz=None
        comp=0 if sack==1 else bit(r.get('complete_pass'))
        yards=0 if comp==0 else num(r.get('passing_yards')) if comp==1 else None
        if comp==1 and yards is None:yards=num(r.get('receiving_yards'))
        t=num(p.get('time_to_throw'))
        t=t if sack!=1 and t is not None and 0<t<=15 else None
        rush=num(f.get('n_pass_rushers'));rush=rush if rush is not None and 0<=rush<=11 else None
        samples.append({'game':r.get('game_id'),'qb':ids.get(r.get('passer_player_id')),'sack':sack,'pressure':pressure,'blitz':int(blitz>0) if blitz is not None else None,'yards':yards,'completions':comp,'release':t,'rushers':rush})
    def stats(v):
        o={'n':len(v),'games':len(set(x['game'] for x in v))}
        for k in ('sack','pressure','blitz','yards','completions','release','rushers'):
            a=[x[k] for x in v if x[k] is not None]
            o[k+'N']=len(a);o[k]=mean(a) if a else None
        return o
    return samples,stats

def compact_pocket_signals(own,against,stats):
    """One matched pressure/blitz contrast, not additive overlapping effects."""
    defense=stats(against)
    if defense['n']<30 or defense['games']<3:return {}
    qbs=defaultdict(list)
    for x in own:
        if x['qb']:qbs[x['qb'][0]].append(x)
    out={}
    for qb,rows in qbs.items():
        base=stats(rows)
        if base['n']<30 or base['games']<3:continue
        for condition in ('pressure','blitz'):
            if defense[condition+'N']<max(30,.8*defense['n']) or base[condition+'N']<.8*base['n']:continue
            hi=stats([x for x in rows if x[condition]==1]);lo=stats([x for x in rows if x[condition]==0])
            if min(hi['n'],lo['n'])<12 or min(hi['games'],lo['games'])<3:continue
            x=hi['n']/(hi['n']+lo['n']);y=defense[condition]
            metrics={}
            for key,metric in [('yards','passYds'),('completions','passCmp')]:
                if hi[key+'N']!=hi['n'] or lo[key+'N']!=lo['n']:continue
                a=hi[key];b=lo[key];normal=x*a+(1-x)*b;expected=y*a+(1-y)*b
                if normal>0:metrics[metric]={'baselinePerOpportunity':round(normal,5),'matchupPerOpportunity':round(expected,5)}
            if not metrics:continue
            out[qb]={'condition':condition,'qbRate':round(x,5),'opponentRate':round(y,5),'qbSample':hi['n']+lo['n'],'opponentSample':defense[condition+'N'],'highSample':hi['n'],'lowSample':lo['n'],'offenseSackRate':base['sack'] if base['sackN']==base['n'] else None,'defenseSackRate':defense['sack'] if defense['sackN']==defense['n'] else None,'defenseRushers':defense['rushers'] if defense['rushersN']>=30 else None,'highRelease':round(hi['release'],3) if hi['releaseN']>=8 else None,'lowRelease':round(lo['release'],3) if lo['releaseN']>=8 else None,'highTimingN':hi['releaseN'],'lowTimingN':lo['releaseN'],'metrics':metrics}
            break
    return out

def run_research(rows,chart,participation,ids):
    """Designed runs only. Run location is observed direction, not a blocking assignment."""
    samples=[]
    for r in rows:
        if not valid(r) or bit(r.get('rush_attempt'))!=1 or bit(r.get('qb_scramble'))==1:continue
        yards=num(r.get('rushing_yards'))
        if yards is None:continue
        key=(r.get('game_id'),num(r.get('play_id')))
        f=chart.get(key) or {};p=participation.get(key) or {}
        boxes=[v for x in (f.get('n_defense_box'),p.get('defenders_in_box')) if (v:=num(x)) is not None and v.is_integer() and 0<=v<=11]
        box=boxes[0] if boxes and len(set(boxes))==1 else None
        location=r.get('run_location');gap=r.get('run_gap')
        personnel=str(p.get('defense_personnel') or '')
        units=re.findall(r'(\d+)\s*(DL|LB|DB)',personnel.upper())
        counts={k:int(v) for v,k in units}
        front=str(counts['DL'])+'DL-'+str(counts['LB'])+'LB-'+str(counts['DB'])+'DB' if len(units)==3 and len(counts)==3 and sum(counts.values())==11 else None
        samples.append({'game':r.get('game_id'),'runner':ids.get(r.get('rusher_player_id')),'yards':yards,'epa':num(r.get('epa')),'box':('heavy' if box>=8 else 'light') if box is not None else None,'location':location if location in ('left','middle','right') else None,'gap':gap if gap in ('end','tackle','guard') else None,'front':front,'shotgun':bit(r.get('shotgun')),'rpo':bit(f.get('is_rpo')),'tacklers':set(r.get(k) for k in ('solo_tackle_1_player_id','solo_tackle_2_player_id','assist_tackle_1_player_id','assist_tackle_2_player_id','assist_tackle_3_player_id','assist_tackle_4_player_id') if present(r.get(k)))})
    return samples

def run_stats(rows):
    n=len(rows);ep=[r['epa'] for r in rows if r['epa'] is not None]
    return {'n':n,'games':len(set(r['game'] for r in rows)),'ypc':mean([r['yards'] for r in rows]) if n else None,'stuffRate':mean([int(r['yards']<=0) for r in rows]) if n else None,'explosiveRate':mean([int(r['yards']>=10) for r in rows]) if n else None,'epa':mean(ep) if n and len(ep)>=.8*n else None}

def compact_run_signals(own,against):
    """Conditional box mix and direction-specific relative defense vulnerability.
    Keep the two competing research effects separate, never sum them."""
    overall=run_stats(against)
    if overall['n']<40 or overall['games']<3:return {}
    def by(rows,key):
        bins=defaultdict(list)
        for r in rows:
            if r[key] is not None:bins[r[key]].append(r)
        return {k:run_stats(v) for k,v in bins.items()}
    boxes=by(against,'box');lanes=by(against,'location');gaps=by(against,'gap');fronts=by(against,'front')
    runners=defaultdict(list)
    for r in own:
        if r['runner']:runners[r['runner'][0]].append(r)
    out={}
    for pid,rows in runners.items():
        base=run_stats(rows)
        if base['n']<30 or base['games']<3 or base['ypc']<=0:continue
        a=by(rows,'box');b=by(rows,'location')
        signal={'runnerSample':base['n'],'defenseSample':overall['n'],'runnerYpc':base['ypc'],'defenseYpc':overall['ypc'],'defenseStuffRate':overall['stuffRate'],'defenseExplosiveRate':overall['explosiveRate'],'defenseRushEpa':overall['epa'],'runnerStuffRate':base['stuffRate'],'runnerExplosiveRate':base['explosiveRate']}
        # Box reweighting uses observed runner efficiency at each box count.
        if all(k in a and k in boxes for k in ('heavy','light')):
            h,l=a['heavy'],a['light'];dh,dl=boxes['heavy'],boxes['light']
            nr=h['n']+l['n'];nd=dh['n']+dl['n']
            if min(h['n'],l['n'],dh['n'],dl['n'])>=10 and min(h['games'],l['games'],dh['games'],dl['games'])>=3 and nr>=.8*base['n'] and nd>=.8*overall['n']:
                x=h['n']/nr;y=dh['n']/nd;normal=x*h['ypc']+(1-x)*l['ypc'];expected=y*h['ypc']+(1-y)*l['ypc']
                if normal>0:signal.update({'condition':'box','baselineYpc':normal,'matchupYpc':expected,'runnerHeavyRate':x,'defenseHeavyRate':y,'runnerMatchedN':nr,'defenseMatchedN':nd,'minCellN':min(h['n'],l['n'],dh['n'],dl['n'])})
        # A direction contrast is relative to this defense's own observed mix,
        # not a claim that running left is itself a defensive formation.
        keys=set(b)&set(lanes);nr=sum(b[k]['n'] for k in keys);nd=sum(lanes[k]['n'] for k in keys)
        if len(keys)>=2 and nr>=.8*base['n'] and nd>=.8*overall['n'] and all(min(b[k]['n'],lanes[k]['n'])>=10 and min(b[k]['games'],lanes[k]['games'])>=3 for k in keys):
            neutral=sum(lanes[k]['n']*lanes[k]['ypc'] for k in keys)/nd;expected=sum(b[k]['n']*lanes[k]['ypc'] for k in keys)/nr
            if neutral>0:
                signal['directionContrast']={'baselineYpc':neutral,'matchupYpc':expected,'runnerMatchedN':nr,'defenseMatchedN':nd,'minCellN':min(min(b[k]['n'],lanes[k]['n']) for k in keys)}
                if 'condition' not in signal:signal.update({'condition':'direction',**signal['directionContrast']})
        signal['lanes']=[{'direction':k,'runnerN':b[k]['n'] if k in b else 0,**lanes[k]} for k in sorted(lanes) if lanes[k]['n']>=12 and lanes[k]['games']>=3]
        signal['gaps']=[{'gap':k,**v} for k,v in sorted(gaps.items()) if v['n']>=12 and v['games']>=3]
        signal['fronts']=[{'personnel':k,**v} for k,v in sorted(fronts.items()) if v['n']>=12 and v['games']>=3][:6]
        out[pid]=signal
    return out

def run_tackle_events(rows,ids):
    """Observed credited tackle events on designed runs, not missed-tackle rate."""
    out=defaultdict(list)
    for r in rows:
        for pid in r['tacklers']:
            if pid in ids:out[ids[pid][0]].append(r)
    return {pid:{'runTacklePlays':len(v),'nonPositiveRunTacklePlays':sum(r['yards']<=0 for r in v),'runTackleGames':len(set(r['game'] for r in v))} for pid,v in out.items()}

def defensive_exposure(rows,chart,participation):
    """Observed situation frequencies on targeted attempts, not future assignments."""
    eligible=[r for r in rows if bit(r.get('pass_attempt'))==1 and bit(r.get('sack'))!=1 and present(r.get('receiver_player_id'))]
    out={}
    for kind in ('pressure','blitz','man'):
        known=[]
        for r in eligible:
            key=(r.get('game_id'),num(r.get('play_id')))
            p=participation.get(key) or {};f=chart.get(key) or {}
            if kind=='pressure':v=bit(p.get('was_pressure'))
            elif kind=='blitz':
                n=num(f.get('n_blitzers'));v=int(n>0) if n is not None and 0<=n<=11 and n.is_integer() else None
            else:
                shell=str(p.get('defense_man_zone_type') or '').upper();v=int(shell=='MAN') if shell in ('MAN','ZONE') else None
            if v is not None:known.append((r.get('game_id'),v))
        if len(known)>=30 and len(set(x[0] for x in known))>=3 and len(known)>=.8*len(eligible):
            out[kind]={'rate':mean([x[1] for x in known]),'n':len(known),'games':len(set(x[0] for x in known))}
    return out

def compact_qb_signals(situations,exposure):
    """Use the detailed situational table in memory; retain only one compact
    non-overlapping matchup signal per QB/receiver for the separate board runner.
    Pressure, blitz and man/zone overlap, so never sum their effects.
    """
    out={}
    for qb,record in situations.items():
        ss=record['situations'];allrow=ss.get('all',{});total=allrow.get('targetedAttempts',0)
        if total<30:continue
        for kind,high,low in [('pressure','pressured','cleanPocket'),('blitz','blitz','noBlitz'),('man','man','zone')]:
            a=ss.get(high);b=ss.get(low);e=exposure.get(kind)
            if not a or not b or not e:continue
            na=a['targetedAttempts'];nb=b['targetedAttempts']
            if min(na,nb)<12 or min(a['games'],b['games'])<3 or na+nb<.8*total:continue
            if a['identifiedTargets']!=na or b['identifiedTargets']!=nb:continue
            x=na/(na+nb);y=e['rate']
            if not 0<=y<=1:continue
            ar={v['id']:v for v in a['receivers']};br={v['id']:v for v in b['receivers']}
            receivers={}
            # Both condition buckets have complete identified target denominators.
            # A receiver missing from one bucket therefore has zero observed targets
            # there, not missing provider data. Keep the same sample requirements.
            for rid in sorted(ar.keys()|br.keys()):
                h=ar.get(rid);l=br.get(rid)
                nh=h['attempts'] if h else 0;nl=l['attempts'] if l else 0
                if nh+nl<8:continue
                hs=nh/na;ls=nl/nb;base=x*hs+(1-x)*ls;expected=y*hs+(1-y)*ls
                if base<=0:continue
                receivers[rid]={'baselineShare':round(base,5),'matchupShare':round(expected,5),'targets':nh+nl}
            if receivers:
                out[qb]={'condition':kind,'observedRate':round(x,5),'opponentRate':round(y,5),'qbSample':na+nb,'opponentSample':e['n'],'highSample':na,'lowSample':nb,'highRelease':round(a['avgTimeToThrow'],3) if a['timingN']>=8 else None,'lowRelease':round(b['avgTimeToThrow'],3) if b['timingN']>=8 else None,'highTimingN':a['timingN'],'lowTimingN':b['timingN'],'receivers':receivers}
                break
    return out

def coverage(rows,chart,season,source_season):
    # Only known, explicitly charted pass coverage. No inference from blitz, box or formation.
    counts=Counter();games=set()
    for r in rows:
        if bit(r.get('qb_dropback'))!=1:continue
        c=chart.get((r.get('game_id'),num(r.get('play_id'))))
        if not c:continue
        k=str(c.get('defense_coverage_type') or '').upper()
        if k not in ('COVER_0','COVER_1','COVER_2','2_MAN','COVER_3','COVER_4','COVER_6','COVER_9','COMBO','BLOWN'):continue
        counts[k]+=1;games.add(r.get('game_id'))
    return {'season':source_season,'currentSeason':source_season==season,'chartedDropbacks':sum(counts.values()),'games':len(games),'shells':dict(counts)} if sum(counts.values())>=30 and len(games)>=3 else None
def situation_plays(rows,chart,ids):
    """Regulation scrimmage plays, observed pre-snap situation only."""
    out=[]
    for r in rows:
        if not valid(r):continue
        q=num(r.get('qtr'));down=num(r.get('down'));distance=num(r.get('ydstogo'));field=num(r.get('yardline_100'));clock=num(r.get('half_seconds_remaining'));margin=num(r.get('score_differential'))
        if q not in (1,2,3,4):continue
        categories={}
        if down in (1,2,3,4):
            if down in (1,2):categories['down']='earlyDown'
            elif distance is not None and distance>=0:categories['down']=('third' if down==3 else 'fourth')+('Short' if distance<=2 else 'Medium' if distance<=6 else 'Long')
        if field is not None and 0<field<=100:categories['field']='goalLine' if field<=5 else 'redZoneOther' if field<=20 else 'openField'
        if clock is not None and 0<=clock<=1800:categories['clock']='twoMinuteFirstHalf' if q==2 and clock<=120 else 'twoMinuteSecondHalf' if q==4 and clock<=120 else 'lateFourth' if q==4 and clock<=300 else 'otherClock'
        if margin is not None:categories['score']='offenseTrailing' if margin<-8 else 'offenseLeading' if margin>8 else 'oneScoreOrTied'
        sack=bit(r.get('sack'))==1;scramble=bit(r.get('qb_scramble'))==1
        attempt=bit(r.get('pass_attempt'))==1 and not sack and not scramble
        rush=bit(r.get('rush_attempt'))==1 and not scramble and not sack and not attempt
        if not (sack or scramble or attempt or rush):continue
        comp=0 if sack else bit(r.get('complete_pass')) if attempt else None
        y=0 if sack or comp==0 else num(r.get('passing_yards')) if comp==1 else None
        if comp==1 and y is None:y=num(r.get('receiving_yards'))
        target=attempt and present(r.get('receiver_player_id'))
        qb=ids.get(r.get('passer_player_id'));receiver=ids.get(r.get('receiver_player_id'));runner=ids.get(r.get('rusher_player_id'))
        f=chart.get((r.get('game_id'),num(r.get('play_id')))) or {}
        box=num(f.get('n_defense_box'));blitz=num(f.get('n_blitzers'))
        td=bit(r.get('pass_touchdown')) if attempt else bit(r.get('rush_touchdown')) if rush or scramble else 0
        first=bit(r.get('first_down'))
        out.append({'game':r.get('game_id'),'categories':categories,'qb':qb[0] if qb else None,'receiver':receiver[0] if receiver else None,'runner':runner[0] if runner else None,'pass':attempt or sack,'target':target,'rush':rush,'sack':int(sack),'firstDown':1 if td==1 else first,'offensiveTd':td,'epa':num(r.get('epa')),'success':bit(r.get('success')),'passYds':y,'passCmp':comp,'recYds':y if target else None,'receptions':comp if target else None,'rushYds':num(r.get('rushing_yards')) if rush else None,'box':box if box is not None and 0<=box<=11 else None,'blitz':int(blitz>0) if blitz is not None and 0<=blitz<=11 and (attempt or sack) else None})
    return out

def situation_summary(rows):
    """Explicit play-level denominators; red-zone TD/play is not TD/drive."""
    bins=defaultdict(list)
    for x in rows:
        cats=x['categories'];keys=list(cats.values())
        if str(cats.get('down','')).startswith('third'):keys.append('thirdDown')
        if str(cats.get('down','')).startswith('fourth'):keys.append('fourthDown')
        if cats.get('field') in ('goalLine','redZoneOther'):keys.append('redZone')
        if cats.get('clock') in ('lateFourth','twoMinuteSecondHalf'):keys.append('finalFiveMinutes')
        if cats.get('clock')=='twoMinuteSecondHalf' and cats.get('score')=='oneScoreOrTied':keys.append('closeFinalTwoMinutes')
        for k in keys:bins[k].append(x)
    out={}
    for k,v in bins.items():
        games=len({x['game'] for x in v})
        if len(v)<8 or games<3:continue
        cell={'plays':len(v),'games':games}
        for key in ('firstDown','offensiveTd','epa','success','box','blitz','passYds','passCmp','recYds','receptions','rushYds'):
            z=[x[key] for x in v if x[key] is not None]
            if len(z)>=8:cell[key]={'value':mean(z),'n':len(z)}
        passes=[x['sack'] for x in v if x['pass']]
        if len(passes)>=8:cell['sackRate']={'value':mean(passes),'n':len(passes)}
        out[k]=cell
    return out

def red_zone_drive_summary(rows):
    """Count distinct regulation drives reaching the opponent 20 on valid scrimmage plays.
    Only recognized, consistent provider drive results enter the denominator."""
    recognized={'Touchdown','Opp touchdown','Field goal','Missed field goal','Safety','Punt','Turnover','Turnover on downs','End of half'}
    drives=defaultdict(set)
    for r in rows:
        field=num(r.get('yardline_100'));drive=num(r.get('fixed_drive'))
        if not valid(r) or num(r.get('qtr')) not in (1,2,3,4) or field is None or not 0<field<=20 or drive is None or not drive.is_integer() or not present(r.get('posteam')):continue
        key=(r.get('game_id'),team(r.get('posteam')),drive)
        result=r.get('fixed_drive_result')
        if present(result):drives[key].add(result)
        else:drives.setdefault(key,set())
    known=[(k,next(iter(v))) for k,v in drives.items() if len(v)==1 and next(iter(v)) in recognized]
    n=len(known);games=len({k[0] for k,v in known})
    if n<8 or games<3 or n<.8*len(drives):return None
    td=sum(v=='Touchdown' for k,v in known);fg=sum(v=='Field goal' for k,v in known)
    return {'drives':n,'games':games,'observedDrives':len(drives),'touchdowns':td,'fieldGoals':fg,'touchdownRate':td/n,'scoringRate':(td+fg)/n,'scope':'Regulation drives with valid scrimmage snap inside opponent 20 and verified consistent nflfastR fixed drive result; excludes unknown outcomes'}

def situation_signals(own,against):
    """One matched situational partition; observed player exposure, not forecast game state."""
    out={}
    for metric,role,flag in [('passYds','qb','pass'),('passCmp','qb','pass'),('recYds','receiver','target'),('receptions','receiver','target'),('rushYds','runner','rush')]:
        defense=[x for x in against if x[flag] and x[metric] is not None]
        if len(defense)<40 or len({x['game'] for x in defense})<3:continue
        players=defaultdict(list)
        for x in own:
            if x[flag] and x[role] and x[metric] is not None:players[x[role]].append(x)
        for pid,rows in players.items():
            if len(rows)<20 or len({x['game'] for x in rows})<3:continue
            for kind in ('down','field','clock','score'):
                a=defaultdict(list);b=defaultdict(list)
                for x in rows:
                    if kind in x['categories']:a[x['categories'][kind]].append(x)
                for x in defense:
                    if kind in x['categories']:b[x['categories'][kind]].append(x)
                keys=sorted(k for k in set(a)&set(b) if len(a[k])>=5 and len(b[k])>=10 and len({x['game'] for x in a[k]})>=2 and len({x['game'] for x in b[k]})>=3)
                na=sum(len(a[k]) for k in keys);nb=sum(len(b[k]) for k in keys)
                if len(keys)<2 or na<20 or nb<40 or na<.8*len(rows) or nb<.8*len(defense):continue
                cells={k:{'playerN':len(a[k]),'defenseN':len(b[k]),'defenseRate':mean([x[metric] for x in b[k]])} for k in keys}
                base=sum(c['defenseN']*c['defenseRate'] for c in cells.values())/nb;expected=sum(c['playerN']*c['defenseRate'] for c in cells.values())/na
                if base<=0:continue
                out.setdefault(pid,{})[metric]={'condition':kind,'baseline':base,'matchup':expected,'playerN':na,'defenseN':nb,'minCellN':min(min(len(a[k]),len(b[k])) for k in keys),'cells':cells,'scope':'Observed historical player opportunity mix against opponent situational efficiency; not a predicted game state'}
                break
    return out

def target_area_research(rows,chart,ids):
    """Observed targeted passes, not inferred route or safety assignments."""
    out=[]
    for r in rows:
        if not valid(r) or bit(r.get('pass_attempt'))!=1 or bit(r.get('sack'))==1:continue
        if not present(r.get('receiver_player_id')):continue
        air=num(r.get('air_yards'));direction=r.get('pass_location');comp=bit(r.get('complete_pass'))
        if air is None or direction not in ('left','middle','right') or comp not in (0,1):continue
        y=0 if comp==0 else num(r.get('receiving_yards'))
        if y is None:continue
        depth='behind' if air<0 else 'short' if air<10 else 'intermediate' if air<20 else 'deep'
        f=chart.get((r.get('game_id'),num(r.get('play_id')))) or {}
        receiver=ids.get(r.get('receiver_player_id'));qb=ids.get(r.get('passer_player_id'))
        out.append({'game':r.get('game_id'),'receiver':receiver[0] if receiver else None,'qb':qb[0] if qb else None,'depth':depth,'area':depth+':'+direction,'yards':y,'complete':comp,'contested':bit(f.get('is_contested_ball')),'screen':bit(f.get('is_screen_pass'))})
    return out

def target_area_signals(own,against):
    """Relative defensive area vulnerability, holding target volume fixed.
    Compare to the same defense's observed target mix; never stack with scheme trials."""
    def cells(rows,key):
        bins=defaultdict(list)
        for x in rows:bins[x[key]].append(x)
        return bins
    def stat(v):
        c=[x for x in v if x['contested'] is not None]
        return {'n':len(v),'games':len({x['game'] for x in v}),'yardsPerTarget':mean([x['yards'] for x in v]),'completionRate':mean([x['complete'] for x in v]),'contestedN':len(c),'contestedRate':mean([x['contested'] for x in c]) if len(c)>=.8*len(v) else None}
    if len(against)<60 or len({x['game'] for x in against})<3:return {}
    qb_groups=defaultdict(list)
    for x in own:
        if x['qb'] and x['receiver']:qb_groups[(x['qb'],x['receiver'])].append(x)
    out={}
    for (qb,pid),rows in qb_groups.items():
        if len(rows)<20 or len({x['game'] for x in rows})<3:continue
        profile={'receiverN':len(rows),'defenseN':len(against),'receiver':stat(rows),'source':'nflverse PBP and FTN Data via nflverse (CC BY-SA 4.0)','scope':'Observed target depth/location and catch contest; not route, press or safety assignment','metrics':{}}
        for kind in ('area','depth'):
            a=cells(rows,kind);b=cells(against,kind)
            keys=sorted(k for k in set(a)&set(b) if len(a[k])>=5 and len({x['game'] for x in a[k]})>=2 and len(b[k])>=12 and len({x['game'] for x in b[k]})>=3)
            na=sum(len(a[k]) for k in keys);nb=sum(len(b[k]) for k in keys)
            if len(keys)<2 or na<20 or nb<40 or na<.8*len(rows) or nb<.8*len(against):continue
            stats={k:stat(b[k]) for k in keys}
            metrics={}
            for metric,field in [('recYds','yardsPerTarget'),('receptions','completionRate')]:
                base=sum(len(b[k])*stats[k][field] for k in keys)/nb;expected=sum(len(a[k])*stats[k][field] for k in keys)/na
                if base>0:metrics[metric]={'baseline':base,'matchup':expected}
            if metrics:
                profile.update({'condition':kind,'receiverMatchedN':na,'defenseMatchedN':nb,'minCellN':min(min(len(a[k]),len(b[k])) for k in keys),'metrics':metrics,'areas':{k:{'receiverN':len(a[k]),**stats[k]} for k in keys}})
                break
        out.setdefault(qb,{})[pid]=profile
    return out

def scheme_plays(rows,part,ids):
    """Charted current-season coverage only; primary route is not necessarily target route."""
    shells={'COVER_0','COVER_1','COVER_2','2_MAN','COVER_3','COVER_4','COVER_6','COVER_9','COMBO','BLOWN'}
    routes={'CORNER','DEEP OUT','GO','HITCH/CURL','IN/DIG','POST','QUICK OUT','SCREEN','SHALLOW CROSS/DRAG','SLANT','SWING','TEXAS/ANGLE','WHEEL'}
    out=[]
    for r in rows:
        if not valid(r) or bit(r.get('qb_scramble'))==1:continue
        sack=bit(r.get('sack'))==1
        if not sack and bit(r.get('pass_attempt'))!=1:continue
        c=part.get((r.get('game_id'),num(r.get('play_id')))) or {}
        shell=str(c.get('defense_coverage_type') or '').upper();mz=str(c.get('defense_man_zone_type') or '').upper()
        route=str(c.get('route') or '').upper()
        personnel=re.findall(r'(\d+)\s*(DL|LB|DB)',str(c.get('defense_personnel') or '').upper())
        counts={k:int(n) for n,k in personnel};db=counts.get('DB') if len(personnel)==3 and len(counts)==3 and sum(counts.values())==11 else None
        comp=0 if sack else bit(r.get('complete_pass'))
        y=0 if comp==0 else num(r.get('passing_yards')) if comp==1 else None
        if comp==1 and y is None:y=num(r.get('receiving_yards'))
        receiver=ids.get(r.get('receiver_player_id'))
        qb=ids.get(r.get('passer_player_id'))
        out.append({'game':r.get('game_id'),'qb':qb[0] if qb else None,'receiver':receiver[0] if receiver else None,'targeted':present(r.get('receiver_player_id')) and not sack,'shell':shell if shell in shells else None,'manZone':mz.lower() if mz in ('MAN','ZONE') else None,'personnel':('base_or_heavy' if db<=4 else 'nickel' if db==5 else 'dime_or_more') if db is not None else None,'primaryRoute':route if route in routes else None,'yards':y,'complete':comp})
    return out

def scheme_summary(rows):
    out={}
    for key in ('shell','manZone','personnel','primaryRoute'):
        counts=Counter(x[key] for x in rows if x[key] is not None)
        known=sum(counts.values())
        if known>=30 and len({x['game'] for x in rows if x[key] is not None})>=3:
            out[key]={'n':known,'total':len(rows),'counts':dict(sorted(counts.items()))}
    return out

def historical_scheme_context(rows,current_qbs,source_season):
    """Prior-season QB-specific production only, never current scheme exposure."""
    groups=defaultdict(list)
    for r in rows:
        if r['qb'] in current_qbs:groups[r['qb']].append(r)
    out={}
    for pid,v in groups.items():
        if len(v)<40 or len({x['game'] for x in v})<3:continue
        kinds={}
        for key in ('shell','manZone'):
            bins=defaultdict(list)
            for x in v:
                if x[key] is not None:bins[x[key]].append(x)
            cells={}
            for k,rr in sorted(bins.items()):
                if len(rr)<20 or len({x['game'] for x in rr})<3:continue
                ys=[x['yards'] for x in rr if x['yards'] is not None];cs=[x['complete'] for x in rr if x['complete'] is not None]
                if len(ys)!=len(rr) or len(cs)!=len(rr):continue
                cells[k]={'n':len(rr),'games':len({x['game'] for x in rr}),'yardsPerPassOpportunity':mean(ys),'completionsPerPassOpportunity':mean(cs)}
            if cells:kinds[key]=cells
        if kinds:out[pid]={'season':source_season,'currentSeason':False,'source':'FTN participation via nflverse','scope':'Same QB prior-season outcomes; personnel and scheme may have changed; not used for scoring','splits':kinds}
    return out

def scheme_signals(own,opponent):
    """Reweight production per pass opportunity using a single charted contrast.
    Receiver yields include zero for other targets and sacks, avoiding target-share double counting.
    """
    out={};qbs=defaultdict(list)
    for x in own:
        if x['qb']:qbs[x['qb']].append(x)
    for qb,rows in qbs.items():
        if len(rows)<40 or len({x['game'] for x in rows})<3:continue
        for kind in ('shell','manZone','personnel'):
            a=defaultdict(list);b=defaultdict(list)
            for x in rows:
                if x[kind] is not None:a[x[kind]].append(x)
            for x in opponent:
                if x[kind] is not None:b[x[kind]].append(x)
            keys=sorted(set(a)&set(b))
            keys=[k for k in keys if min(len(a[k]),len(b[k]))>=12 and min(len({x['game'] for x in a[k]}),len({x['game'] for x in b[k]}))>=3]
            na=sum(len(a[k]) for k in keys);nb=sum(len(b[k]) for k in keys)
            if len(keys)<2 or na<40 or nb<40 or na<.8*len(rows) or nb<.8*len(opponent):continue
            # Unknown target identity invalidates receiver contrasts, not QB yard totals.
            receivers=Counter(x['receiver'] for x in rows if x['receiver'])
            metrics={}
            for pid,metric,field in [(qb,'passYds','yards'),(qb,'passCmp','complete')]+[(pid,m,f) for pid,n in receivers.items() if n>=12 for m,f in [('recYds','yards'),('receptions','complete')]]:
                isrec=metric in ('recYds','receptions')
                vals={}
                if isrec and any(x['targeted'] and not x['receiver'] or not x['targeted'] and x['complete']!=0 for k in keys for x in a[k]):continue
                for k in keys:
                    v=[0 if isrec and x['receiver']!=pid else x[field] for x in a[k]]
                    if any(x is None for x in v):break
                    vals[k]=mean(v)
                if len(vals)!=len(keys):continue
                base=sum(len(a[k])*vals[k] for k in keys)/na;expected=sum(len(b[k])*vals[k] for k in keys)/nb
                if base>0:metrics.setdefault(pid,{})[metric]={'baseline':base,'matchup':expected}
            if metrics:
                out[qb]={'condition':kind,'offenseN':na,'defenseN':nb,'minCellN':min(min(len(a[k]),len(b[k])) for k in keys),'mix':{k:{'offense':len(a[k])/na,'defense':len(b[k])/nb} for k in keys},'players':metrics}
                break
    return out

def defensive_events(rows,ids,opponent):
    # Observed pass defended/interception events are NOT assigned coverage or targets allowed.
    events=defaultdict(Counter)
    for r in rows:
        if team(r.get('defteam'))!=opponent or bit(r.get('pass_attempt'))!=1:continue
        rec=r.get('receiver_player_id')
        if rec not in ids:continue
        defenders={r.get(k) for k in ('pass_defense_1_player_id','pass_defense_2_player_id','interception_player_id')}
        for d in defenders:
            if d in ids:events[ids[rec][0]][ids[d]]+=1
    return {p:[{'defenderId':d[0],'name':d[1],'events':n} for d,n in c.most_common(8)] for p,c in events.items()}
def defender_profiles(rows,players,game_ids,abbr,season_game_ids=None):
    """PFR charted coverage by exact player/team/game, with explicit sample windows.
    Never manufacture a zero or use a different team as a fallback.
    """
    pfr=defaultdict(set)
    for p in players:
        if present(p.get('pfr_id')) and present(p.get('gsis_id')):pfr[p['pfr_id']].add(p['gsis_id'])
    ids=identities(players)
    recent=sorted(set(game_ids),reverse=True)
    season_ids=set(season_game_ids if season_game_ids is not None else recent)|set(recent)
    groups=defaultdict(set)
    for r in rows:
        gid=r.get('game_id');gs=pfr.get(r.get('pfr_player_id'),set())
        if gid not in season_ids or team(r.get('team'))!=abbr or len(gs)!=1:continue
        gs=next(iter(gs))
        if gs not in ids:continue
        targets=num(r.get('def_targets'));comps=num(r.get('def_completions_allowed'));yards=num(r.get('def_yards_allowed'))
        if targets is None or comps is None or yards is None or not 0<=comps<=targets or targets%1 or comps%1:continue
        if targets==0 and (comps!=0 or yards!=0):continue
        groups[(ids[gs],gid)].add((targets,comps,yards))
    b=defaultdict(dict)
    for (pid,gid),values in groups.items():
        if len(values)==1:b[pid][gid]=next(iter(values))
    def window(games,allowed):
        v=[x for gid,x in games.items() if gid in allowed]
        targets=sum(x[0] for x in v);comps=sum(x[1] for x in v);yards=sum(x[2] for x in v)
        return {'games':len(v),'targets':targets,'completions':comps,'yards':yards,'yardsPerTarget':yards/targets if targets>0 else None,'completionRate':comps/targets if targets>0 else None,'sampleAdequate':len(v)>=3 and targets>=8}
    result=[]
    for p,games in sorted(b.items()):
        windows={'last3':window(games,set(recent[:3])),'last5':window(games,set(recent[:5])),'season':window(games,season_ids)}
        preferred=next((k for k in ('last5','season','last3') if windows[k]['sampleAdequate']),None)
        preferred=preferred or next((k for k in ('season','last5','last3') if windows[k]['targets']>0),None)
        if preferred is None:continue
        v=windows[preferred]
        result.append({'id':p[0],'name':p[1],**v,'profileWindow':preferred,'windows':windows,'source':'PFR defensive charting via nflverse','status':'adequate_sample' if v['sampleAdequate'] else 'limited_sample'})
    return result
def line_presence(rows,participation,ids,side):
    """Historical on-field association only. No individual responsibility inferred."""
    samples=[]
    for r in rows:
        if not valid(r) or bit(r.get('qb_scramble'))==1:continue
        sack=bit(r.get('sack'))
        if sack!=1 and bit(r.get('pass_attempt'))!=1:continue
        p=participation.get((r.get('game_id'),num(r.get('play_id')))) or {}
        names=set(re.findall(r'\d{2}-\d{7}',str(p.get(side+'_players') or '')))
        if len(names)!=11:continue
        pressure=1 if sack==1 else bit(p.get('was_pressure'))
        samples.append((r.get('game_id'),names,sack,pressure))
    if len(samples)<60:return {}
    out={}
    for player in set().union(*(x[1] for x in samples)):
        if player not in ids:continue
        on=[x for x in samples if player in x[1]];off=[x for x in samples if player not in x[1]]
        if min(len(on),len(off))<30 or min(len({x[0] for x in on}),len({x[0] for x in off}))<3:continue
        def rate(v,index):
            known=[x[index] for x in v if x[index] is not None]
            return mean(known) if len(known)>=.8*len(v) else None
        out[ids[player][0]]={'onN':len(on),'offN':len(off),'onSackRate':rate(on,2),'offSackRate':rate(off,2),'onPressureRate':rate(on,3),'offPressureRate':rate(off,3),'scope':'Unadjusted team outcomes with player on/off field; not individual responsibility'}
    return out

def verified_scheme_context(export,abbr,season,kickoff,now):
    """Optional permissioned, compact provider snapshot. No guessed scheme labels."""
    from datetime import datetime
    def stamp(x):
        try:
            t=datetime.fromisoformat(str(x).replace('Z','+00:00'))
            return t.timestamp() if t.tzinfo else None
        except (TypeError,ValueError):return None
    if not isinstance(export,dict) or export.get('schemaVersion')!=1 or export.get('publicationAllowed') is not True:return {}
    k=stamp(kickoff);n=stamp(now)
    if k is None or n is None:return {}
    providers={'NFL Next Gen Trends':('https://www.nfl.com/stats/ngs/trends/teams/',('insideZone','outsideZone','gap','man')),'ESPN Analytics':('https://www.espn.com/nfl/story/',('runBlockWinRate','runStopWinRate'))}
    result={}
    for name,(prefix,fields) in providers.items():
        rows=[r for r in export.get('rows',[]) if isinstance(r,dict) and r.get('provider')==name and r.get('team')==abbr and r.get('season')==season and r.get('seasonType')=='REG' and str(r.get('source','')).startswith(prefix)]
        eligible=[]
        for r in rows:
            t=stamp(r.get('observedAt'));through=stamp(r.get('dataThrough'))
            if t is None or through is None or not through<=t<=n or t>=k or n-t>7*86400 or n-through>21*86400:continue
            v=r.get('metrics')
            if not isinstance(v,dict) or any(type(v.get(f)) not in (int,float) or not 0<=v[f]<=1 for f in fields):continue
            if name=='NFL Next Gen Trends' and sum(v[f] for f in fields)>1.04:continue
            eligible.append((t,{'source':r['source'],'observedAt':r['observedAt'],'dataThrough':r['dataThrough'],'metrics':{f:v[f] for f in fields},'scope':'Team-level provider context; not individual blocking assignment'}))
        if eligible:
            latest=max(x[0] for x in eligible);matches=[v for t,v in eligible if t==latest]
            if all(v==matches[0] for v in matches):result[name]=matches[0]
    return result

def verified_coverage_trends(export,abbr,season,kickoff,now):
    """Accept only dated, authorized current-season team tendencies, never rotations or assignments."""
    from datetime import datetime
    def stamp(v):
        try:
            t=datetime.fromisoformat(str(v).replace('Z','+00:00'))
            return t.timestamp() if t.tzinfo else None
        except (ValueError,TypeError):return None
    if not isinstance(export,dict) or export.get('schemaVersion')!=1 or export.get('publicationAllowed') is not True:return None
    k,n=stamp(kickoff),stamp(now)
    if k is None or n is None:return None
    fields=('manRate','zoneRate','pressRate','singleHighRate','splitSafetyRate','coverZeroRate','baseRate','nickelRate','dimeRate')
    matches=[]
    for r in export.get('rows',[]):
        if not isinstance(r,dict) or r.get('provider')!='NFL Next Gen Trends' or r.get('team')!=abbr or r.get('season')!=season or r.get('seasonType')!='REG' or not str(r.get('source','')).startswith('https://www.nfl.com/stats/ngs/trends/teams/'):continue
        t,d=stamp(r.get('observedAt')),stamp(r.get('dataThrough'))
        if t is None or d is None or not d<=t<=n or t>=k or n-t>7*86400 or n-d>21*86400:continue
        v=r.get('metrics')
        if not isinstance(v,dict):continue
        metrics={f:v[f] for f in fields if f in v and type(v[f]) in (int,float) and 0<=v[f]<=1}
        if len(metrics)!=len(fields) or abs(metrics['manRate']+metrics['zoneRate']-1)>.04 or sum(metrics[f] for f in ('singleHighRate','splitSafetyRate','coverZeroRate'))>1.04 or sum(metrics[f] for f in ('baseRate','nickelRate','dimeRate'))>1.04:continue
        matches.append((t,{'source':r['source'],'observedAt':r['observedAt'],'dataThrough':r['dataThrough'],'metrics':metrics,'scope':'Team coverage tendencies only; no individual assignments or pre-to-post-snap rotations'}))
    if not matches:return None
    latest=max(t for t,v in matches);v=[v for t,v in matches if t==latest]
    return v[0] if all(x==v[0] for x in v) else None

def receiving_tracking_profiles(rows,players,games,abbr,season):
    """Target-weighted spacing and catch-weighted YAC; observed, not assigned coverage."""
    ids=identities(players);weeks=defaultdict(set)
    for g in games:
        parts=g.split('_')
        if len(parts)==4 and parts[0]==str(season):weeks[num(parts[1])].add(g)
    fields=('targets','receptions','yards','avg_cushion','avg_separation','avg_intended_air_yards','avg_yac','avg_expected_yac','avg_yac_above_expectation')
    grouped=defaultdict(set)
    for r in rows:
        if num(r.get('season'))!=season or r.get('season_type')!='REG' or team(r.get('team_abbr'))!=abbr:continue
        player=ids.get(r.get('player_gsis_id'));matched=weeks.get(num(r.get('week')),set())
        if not player or len(matched)!=1:continue
        v=tuple(num(r.get(k)) for k in fields)
        if v[0] is None or v[1] is None or v[0]<=0 or not 0<=v[1]<=v[0] or not v[0].is_integer() or not v[1].is_integer():continue
        grouped[(player[0],next(iter(matched)))].add(v)
    by=defaultdict(list)
    for (pid,g),v in grouped.items():
        if len(v)==1:by[pid].append(next(iter(v)))
    out={}
    for pid,rr in by.items():
        result={}
        for i,key,weight,low,high in [(3,'cushion',0,0,30),(4,'separation',0,0,30),(5,'targetDepth',0,-15,80),(6,'yac',1,-20,100),(7,'expectedYac',1,0,100),(8,'yacAboveExpected',1,-100,100)]:
            eligible=[v for v in rr if v[weight]>0 and v[i] is not None and low<=v[i]<=high]
            n=sum(v[weight] for v in eligible)
            if n>= (20 if weight==0 else 10) and len(eligible)>=3:
                result[key]={'value':sum(v[weight]*v[i] for v in eligible)/n,'n':n,'games':len(eligible),'denominator':'targets' if weight==0 else 'receptions'}
        if result:out[pid]={'metrics':result,'source':'NFL NGS via SportsDataverse (CC BY 4.0 for SportsDataverse data; NFL source rights retained)','scope':'Weekly targeted receiver tracking; no route or individual press assignment; weekly sample threshold may omit low-volume games'}
    return out

def contact_profiles(rushing,defense,ngs,players,games,abbr,season):
    """Match weekly source rows to completed, score-verified team games.
    Never aggregate week zero, ambiguous identities, or unmatched denominators."""
    ids=identities(players);pfr=defaultdict(set)
    for p in players:
        if present(p.get('pfr_id')) and p.get('gsis_id') in ids:pfr[p['pfr_id']].add(ids[p['gsis_id']][0])
    def unique(rows,fields,ng=False):
        grouped=defaultdict(set)
        weeks=defaultdict(set)
        for g in games:
            parts=g.split('_')
            if len(parts)==4 and parts[0]==str(season):weeks[num(parts[1])].add(g)
        for r in rows:
            if ng:
                if num(r.get('season'))!=season or r.get('season_type')!='REG' or team(r.get('team_abbr'))!=abbr:continue
                matches=weeks.get(num(r.get('week')),set());player=ids.get(r.get('player_gsis_id'))
                if len(matches)!=1 or not player:continue
                gid=next(iter(matches));pid=player[0]
            else:
                gid=r.get('game_id');matches=pfr.get(r.get('pfr_player_id'),set())
                if gid not in games or team(r.get('team'))!=abbr or len(matches)!=1:continue
                pid=next(iter(matches))
            grouped[(pid,gid)].add(tuple(num(r.get(k)) for k in fields))
        return {k:next(iter(v)) for k,v in grouped.items() if len(v)==1}
    rr=unique(rushing,('carries','rushing_yards_before_contact','rushing_yards_after_contact','rushing_broken_tackles'))
    dd=unique(defense,('def_tackles_combined','def_missed_tackles'))
    nn=unique(ngs,('rush_attempts','rush_yards','expected_rush_yards','rush_yards_over_expected','percent_attempts_gte_eight_defenders','avg_time_to_los'),True)
    ngs_sources={r.get('ngs_source') or 'NFL NGS via nflverse' for r in ngs}
    ngs_source='; '.join(sorted(ngs_sources))
    out={}
    for pid in sorted({p for p,g in rr}|{p for p,g in dd}|{p for p,g in nn}):
        row={}
        for i,key in [(1,'beforeContactPerCarry'),(2,'afterContactPerCarry'),(3,'brokenTacklesPerCarry')]:
            v=[x for (p,g),x in rr.items() if p==pid and x[0] is not None and x[0]>0 and x[i] is not None and (i!=3 or x[i]>=0)]
            n=sum(x[0] for x in v)
            if n>=20 and len(v)>=3:row[key]={'value':sum(x[i] for x in v)/n,'carries':n,'games':len(v),'source':'PFR'}
        v=[x for (p,g),x in dd.items() if p==pid and all(a is not None and a>=0 for a in x)]
        n=sum(sum(x) for x in v)
        if n>=15 and len(v)>=3:row['missedTackleRate']={'value':sum(x[1] for x in v)/n,'attempts':n,'misses':sum(x[1] for x in v),'games':len(v),'scope':'all charted tackle opportunities, not run-only','source':'PFR'}
        v=[x for (p,g),x in nn.items() if p==pid and x[0] is not None and x[0]>0 and all(a is not None for a in x[1:4]) and abs(x[1]-x[2]-x[3])<=1.1]
        n=sum(x[0] for x in v)
        if n>=20 and len(v)>=3:row['rushYardsOverExpectedPerCarry']={'value':sum(x[3] for x in v)/n,'carries':n,'games':len(v),'source':ngs_source}
        for i,key,upper in [(4,'ngsHeavyBoxRate',100),(5,'timeToLineOfScrimmage',15)]:
            v=[x for (p,g),x in nn.items() if p==pid and x[0] is not None and x[0]>0 and x[i] is not None and 0<=x[i]<=upper]
            n=sum(x[0] for x in v)
            if n>=20 and len(v)>=3:row[key]={'value':sum(x[0]*x[i] for x in v)/n/(100 if i==4 else 1),'carries':n,'games':len(v),'source':ngs_source}
        if row:out[pid]=row
    return out

def offensive_participation(snaps,players,own,part,gids,abbr,positions=('TE',)):
    """Measured snap participation and optional on-field play-type association.
    No route, block or individual assignment is inferred from presence."""
    ids=identities(players);mapping=defaultdict(set)
    for p in players:
        if present(p.get('pfr_id')) and p.get('gsis_id') in ids:mapping[p['pfr_id']].add(ids[p['gsis_id']][0])
    dates={r['game_id']:r.get('game_date') for r in own if r.get('game_id') in gids and present(r.get('game_date'))}
    ordered=sorted(dates,key=lambda g:(dates[g],g),reverse=True)[:5]
    candidates=defaultdict(set)
    for r in snaps:
        gid=r.get('game_id');p=mapping.get(r.get('pfr_player_id'),set())
        if gid not in ordered or team(r.get('team'))!=abbr or str(r.get('position') or '').upper() not in positions or len(p)!=1:continue
        n=num(r.get('offense_snaps'));s=num(r.get('offense_pct'))
        if n is None or s is None or not n.is_integer() or not 0<=n<=150 or not 0<=s<=1 or (n==0)!=(s==0):continue
        candidates[(next(iter(p)),gid)].add((n,s))
    out={}
    for pid in {k[0] for k in candidates}:
        if len(ordered)!=5 or any(len(candidates.get((pid,g),set()))!=1 for g in ordered):continue
        rr=[next(iter(candidates[(pid,g)])) for g in ordered]
        if sum(n for n,s in rr)<30:continue
        out[pid]={'games':5,'recentGames':2,'priorGames':3,'recentShare':mean(s for n,s in rr[:2]),'priorShare':mean(s for n,s in rr[2:]),'baselineShare':mean(s for n,s in rr),'totalSnaps':sum(n for n,s in rr),'source':'PFR snap counts via nflverse','scope':'Offensive snap share; not routes or blocking assignments'}
    buckets=defaultdict(list)
    for r in own:
        if r.get('game_id') not in ordered or not valid(r):continue
        drop=bit(r.get('qb_dropback'))
        kind='dropback' if drop==1 else 'designedRun' if r.get('play_type')=='run' and drop==0 else None
        if not kind:continue
        q=part.get((r.get('game_id'),num(r.get('play_id')))) or {}
        names=set(re.findall(r'\d{2}-\d{7}',str(q.get('offense_players') or '')))
        buckets[kind].append((r['game_id'],names if len(names)==11 else None))
    for gsis,(pid,_) in ids.items():
        if pid not in out:continue
        for kind,plays in buckets.items():
            known=[(g,n) for g,n in plays if n is not None]
            if len(known)<30 or len(known)/len(plays)<.8 or len({g for g,n in known})<3:continue
            present_n=sum(gsis in n for g,n in known)
            out[pid][kind+'Presence']={'onField':present_n,'chartedPlays':len(known),'eligiblePlays':len(plays),'games':len({g for g,n in known}),'rate':present_n/len(known),'source':'nflverse participation','scope':'On-field presence only; not routes, blocks or responsibilities'}
    return out

def historical_te_roles(old_pbp,old_part,ids,season):
    """Prior season observed on-field role, not routes or blocking assignments."""
    totals=defaultdict(lambda: [0,0,0,set()]); players=defaultdict(lambda: [0,0,0,set(), ''])
    for r in old_pbp:
        if str(r.get('season'))!=str(season-1) or r.get('season_type')!='REG' or not valid(r):continue
        ab=team(r.get('posteam'));g=r.get('game_id');day=str(r.get('game_date') or '')
        if not ab or not g or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',day):continue
        drop=bit(r.get('qb_dropback'))
        kind=0 if drop==1 else 1 if drop==0 and r.get('play_type')=='run' else None
        if kind is None:continue
        q=old_part.get((g,num(r.get('play_id')))) or {}
        names=set(re.findall(r'\d{2}-\d{7}',str(q.get('offense_players') or '')))
        t=totals[ab];t[2]+=1
        if len(names)!=11:continue
        t[kind]+=1;t[3].add(g)
        for gsis in names:
            if gsis not in ids:continue
            p=players[(ids[gsis][0],ab)];p[kind]+=1;p[2]+=1;p[3].add(g);p[4]=max(p[4],day)
    out={}
    for (pid,ab),p in players.items():
        d,r,eligible,gg=totals[ab];known=d+r
        if min(d,r)<60 or known/eligible<.8 or len(gg)<5 or len(p[3])<5 or p[2]<60:continue
        v={'team':ab,'season':season-1,'dropbackPresence':p[0]/d,'runPresence':p[1]/r,'overallPresence':p[2]/known,'dropbacks':d,'runs':r,'chartedPlays':known,'eligiblePlays':eligible,'games':len(p[3]),'lastDate':p[4],'scope':'Historical on-field presence; not routes or blocking'}
        if pid not in out or v['lastDate']>out[pid]['lastDate']:out[pid]=v
    return out

def hybrid_te_context(prior,current,abbr,coach,lineage,own_tendencies,old_pbp,old_chart,season):
    """Current data governs; prior role is a small, attenuated supplemental signal."""
    staff=(lineage or {}).get('staff') or {};previous=(lineage or {}).get('offensivePriorRole') or {}
    old=[r for r in old_pbp if str(r.get('season'))==str(season-1) and r.get('season_type')=='REG' and valid(r) and team(r.get('posteam'))==abbr]
    tendencies=profile(old,old_chart);old_coaches=Counter(coach_name(r,abbr) for r in old if present(coach_name(r,abbr)))
    previous_head=old_coaches.most_common(1)[0][0] if old_coaches else None
    head_changed=bool(previous_head and present(coach) and previous_head!=coach)
    # Unknown coordinator continuity is discounted, never assumed stable.
    continuity='changed' if head_changed or previous.get('team') and team(previous['team'])!=abbr else 'verified_same' if previous.get('team')==abbr and previous.get('coach')==staff.get('offense') and previous.get('playCallerVerified') is True and (lineage or {}).get('staffVerified') else 'unknown'
    drift={}
    for k in ('dropbackRate','motionRate','rpoRate','playActionRate','screenRate'):
        a=(own_tendencies or {}).get(k) or {};b=tendencies.get(k) or {}
        if (a.get('n') or 0)>=30 and (b.get('n') or 0)>=30 and a.get('value') is not None and b.get('value') is not None:drift[k]=abs(a['value']-b['value'])
    out={}
    for pid,q in current.items():
        h=prior.get(pid)
        if not h or q.get('dropbackPresence') or q.get('designedRunPresence'):continue
        out[pid]={**h,'currentTeam':abbr,'teamChanged':h['team']!=abbr,'coachingContinuity':continuity,'currentSnapShare':q['recentShare'],'usageDrift':abs(q['recentShare']-h['overallPresence']),'schemeDrift':drift,'source':'Prior nflverse participation and current PFR snaps / FTN charting','currentChartingMetrics':len(drift),'scope':'Supplemental historical on-field role; not measured current routes or blocks'}
    return out

# Primary-route families are not multi-receiver concepts or assigned target routes.
ROUTE_FAMILIES={'GO':'vertical','POST':'vertical','WHEEL':'vertical','CORNER':'outsideBreak','DEEP OUT':'outsideBreak','QUICK OUT':'outsideBreak','IN/DIG':'insideBreak','SLANT':'insideBreak','SHALLOW CROSS/DRAG':'insideBreak','HITCH/CURL':'settle','SCREEN':'screen','SWING':'backfield','TEXAS/ANGLE':'backfield'}
def route_context(r,chart):
    air=num(r.get('air_yards'));side=r.get('pass_location')
    if air is None or side not in ('left','middle','right'):return None
    depth='behind' if air<0 else 'short' if air<10 else 'intermediate' if air<20 else 'deep'
    x=chart.get((r.get('game_id'),num(r.get('play_id')))) or {}
    # Unknown FTN flag stays unknown, not false. Coarse fallback uses only observed depth/area.
    flags=tuple(bit(x.get(k)) for k in ('is_screen_pass','is_motion','is_play_action','is_rpo'))
    return (depth,'middle' if side=='middle' else 'outside',flags)
def route_examples(rows,chart,part,ids):
    out=[];seen=Counter((r.get('game_id'),r.get('play_id')) for r in rows)
    for r in rows:
        g=r.get('game_id');k=r.get('play_id')
        if not g or not k or seen[(g,k)]!=1 or not valid(r) or bit(r.get('pass_attempt'))!=1 or bit(r.get('sack'))==1:continue
        qb=ids.get(r.get('passer_player_id'));rec=ids.get(r.get('receiver_player_id'));ctx=route_context(r,chart);comp=bit(r.get('complete_pass'))
        y=0 if comp==0 else num(r.get('passing_yards')) if comp==1 else None
        ry=0 if comp==0 else num(r.get('receiving_yards')) if comp==1 else None
        if not qb or not ctx or comp is None or y is None:continue
        tag=ROUTE_FAMILIES.get(str((part.get((g,num(k))) or {}).get('route') or '').strip().upper())
        out.append({'game':g,'date':str(r.get('game_date') or ''),'team':team(r.get('posteam')),'coach':coach_name(r,team(r.get('posteam'))),'qb':qb[0],'receiver':rec[0] if rec else None,'ctx':ctx,'family':tag,'passYds':y,'passCmp':comp,'recYds':ry,'receptions':comp})
    return out
def historical_route_library(rows,chart,part,ids,season):
    examples=route_examples([r for r in rows if str(r.get('season'))==str(season-1) and r.get('season_type')=='REG'],chart,part,ids)
    tagged=[r for r in examples if r['family']]
    cells=defaultdict(list);groups=defaultdict(list)
    for r in tagged:
        depth,side,flags=r['ctx']
        for key in ((depth,side,flags),(depth,side)):
            cells[key].append(r)
        groups[(r['team'],r['qb'],r['qb'],'passYds')].append(r)
        groups[(r['team'],r['qb'],r['qb'],'passCmp')].append(r)
        if r['receiver'] and r['recYds'] is not None:
            for m in ('recYds','receptions'):groups[(r['team'],r['qb'],r['receiver'],m)].append(r)
    mix={}
    for key,v in cells.items():
        if len(v)>=40 and len({r['game'] for r in v})>=5:
            counts=Counter(r['family'] for r in v);mix[key]={'n':len(v),'games':len({r['game'] for r in v}),'probabilities':{k:n/len(v) for k,n in counts.items()}}
    return mix,groups
def route_mix_evidence(example,mix,supported=None):
    """Prefer a directly charted tag, then a qualified fine or coarse prior cell.
    A coarse fallback is an estimated distribution, never a measured assignment."""
    depth,side,flags=example['ctx']
    def qualified(probs):
        if not probs:return False
        if any(not isinstance(v,(int,float)) or not math.isfinite(v) or v<0 or v>1 for v in probs.values()):return False
        return abs(sum(probs.values())-1)<1e-8 and (supported is None or sum(v for k,v in probs.items() if k in supported)>=.8)
    if example['family']:
        probs={example['family']:1}
        return (probs,'direct') if qualified(probs) else ({},'unsupported')
    for key,kind in (((depth,side,flags),'fine'),((depth,side),'coarse')):
        cell=mix.get(key) or {};probs=cell.get('probabilities') or {}
        if cell.get('n',0)>=40 and cell.get('games',0)>=5 and qualified(probs):return probs,kind
    return {},'unsupported'

def route_recovery_readiness(rows,chart,part,ids,library):
    """Diagnostic target/pass context, including players without prior same-team pairing."""
    mix,_=library;out=defaultdict(lambda:Counter())
    for r in route_examples(rows,chart,part,ids):
        _,kind=route_mix_evidence(r,mix)
        for pid in {r['qb'],r['receiver']}-{None}:
            out[pid]['eligible']+=1;out[pid][kind]+=1
    return {pid:{'eligible':v['eligible'],'direct':v['direct'],'fine':v['fine'],'coarse':v['coarse'],'unsupported':v['unsupported'],'scope':'Target/pass context only; not routes run or defender assignments'} for pid,v in out.items()}

def hybrid_route_context(rows,chart,part,ids,library,season,abbr,coach,lineage):
    mix,groups=library
    if not mix:return {}
    examples=route_examples(rows,chart,part,ids);dates={r['game']:r['date'] for r in examples if present(r['date'])}
    ordered=sorted(dates,key=lambda g:(dates[g],g),reverse=True)[:5]
    if len(ordered)!=5:return {}
    current=defaultdict(list)
    for r in examples:
        if r['game'] not in ordered:continue
        for pid,m in [(r['qb'],'passYds'),(r['qb'],'passCmp'),(r['receiver'],'recYds'),(r['receiver'],'receptions')]:
            if pid and r[m] is not None:current[(abbr,r['qb'],pid,m)].append(r)
    out=defaultdict(dict);staff=(lineage or {}).get('staff') or {};previous=(lineage or {}).get('offensivePriorRole') or {}
    for key,v in current.items():
        _,qb,pid,metric=key;history=groups.get(key,[])
        if len(history)<40 or len({r['game'] for r in history})<5 or len(v)<25:continue
        bins=defaultdict(list)
        for r in history:bins[r['family']].append(r)
        supported={k:{'mean':mean(r[metric] for r in rr),'n':len(rr),'games':len({r['game'] for r in rr})} for k,rr in bins.items() if len(rr)>=8 and len({r['game'] for r in rr})>=3}
        if len(supported)<2:continue
        def estimate(rr):
            known=[];direct=0;provenance=Counter()
            for r in rr:
                probs,kind=route_mix_evidence(r,mix,supported)
                coverage=sum(p for k,p in probs.items() if k in supported)
                if coverage<.8:continue
                known.append(({k:p/coverage for k,p in probs.items() if k in supported},r['game']))
                provenance[kind]+=1
                if kind=='direct':direct+=1
            if len(known)<10 or len(known)<.8*len(rr):return None
            weights={k:sum(p.get(k,0) for p,g in known)/len(known) for k in supported}
            return {'n':len(known),'eligible':len(rr),'games':len({g for p,g in known}),'direct':direct,'sourceCounts':{k:provenance[k] for k in ('direct','fine','coarse')},'mix':weights,'yield':sum(weights[k]*supported[k]['mean'] for k in weights)}
        recent=estimate([r for r in v if r['game'] in ordered[:2]]);prior=estimate([r for r in v if r['game'] in ordered[2:]])
        if not recent or not prior or recent['games']!=2 or prior['games']!=3:continue
        baseline=(recent['yield']*recent['n']+prior['yield']*prior['n'])/(recent['n']+prior['n'])
        if baseline<=0:continue
        old_coaches=Counter(r['coach'] for r in history if present(r['coach']))
        old_coach=old_coaches.most_common(1)[0][0] if old_coaches else None
        continuity='changed' if old_coach and present(coach) and old_coach!=coach or previous.get('team') and team(previous['team'])!=abbr else 'verified_same' if previous.get('team')==abbr and previous.get('coach')==staff.get('offense') and previous.get('playCallerVerified') is True and (lineage or {}).get('staffVerified') else 'unknown'
        # The current QB and receiver must both be matched to the prior same-team pair.
        # Do not transfer prior-team efficiency after trades or QB changes.
        entry={'season':season-1,'team':abbr,'qbId':qb,'playerId':pid,'metric':metric,'historyN':len(history),'historyGames':len({r['game'] for r in history}),'families':supported,'recent':recent,'prior':prior,'baseline':baseline,'projected':recent['yield'],'coachingContinuity':continuity,'source':'nflverse prior primary-route tags / current PBP and FTN','scope':'Estimated primary-route family mix on observed target/pass context, not named multi-receiver concepts, exact routes or assignments'}
        # Retain the best sampled current passer pairing; board verifies the current starter.
        prev=out[pid].get(metric)
        if not prev or recent['n']+prior['n']>prev['recent']['n']+prev['prior']['n']:out[pid][metric]=entry
    return dict(out)

def authorized_route_index(export,season,now):
    """Accept only a licensed normalized export, not scraped or partial target tags.
    Each play declares a complete eligible-player roster and disposition."""
    from datetime import datetime
    def stamp(x):
        try:
            d=datetime.fromisoformat(str(x).replace('Z','+00:00'))
            return d.timestamp() if d.tzinfo else None
        except (ValueError,TypeError,OverflowError):return None
    if not isinstance(export,dict) or export.get('schemaVersion')!=1 or export.get('season')!=season or not isinstance(export.get('provider'),str) or not export['provider'].strip() or len(export['provider'])>80 or not re.fullmatch(r'[A-Za-z0-9 ._&-]+',export['provider']) or not isinstance(export.get('rights'),dict) or not all(export['rights'].get(k) is True for k in ('automatedAnalysis','predictionLearning','publishAggregates')):return {}
    generated=stamp(export.get('generatedAt'))
    if generated is None or generated>now or now-generated>7*86400 or not isinstance(export.get('plays'),list):return {}
    out={};seen=set()
    for row in export['plays']:
        if not isinstance(row,dict):continue
        g=row.get('gameId');p=num(row.get('playId'))
        if not isinstance(g,str) or p is None or not p.is_integer():continue
        key=(g,p)
        if key in seen:out.pop(key,None);continue
        seen.add(key)
        observed=stamp(row.get('observedAt'));members=row.get('eligible')
        if observed is None or observed>generated or row.get('complete') is not True or not isinstance(members,list) or not 1<=len(members)<=6 or row.get('eligibleCount')!=len(members):continue
        if not all(isinstance(x,dict) and re.fullmatch(r'\d{2}-\d{7}',str(x.get('gsisId') or '')) and x.get('disposition') in ('route','block','other') and (x.get('disposition')!='route' or isinstance(x.get('route'),str) and re.fullmatch(r'[A-Z0-9 /_-]{1,30}',x['route'])) for x in members):continue
        if len({x['gsisId'] for x in members})!=len(members):continue
        concept=row.get('concept')
        if not isinstance(concept,str) or not re.fullmatch(r'[A-Za-z0-9 /_-]{1,40}',concept):continue
        out[key]={'concept':concept,'members':members,'observed':observed,'team':team(row.get('team')),'provider':export['provider']}
    return out

def authorized_block_index(export,season,now):
    """Provider-attested assignments, never inferred from snaps or team outcomes."""
    from datetime import datetime
    def stamp(x):
        try:
            d=datetime.fromisoformat(str(x).replace('Z','+00:00'))
            return d.timestamp() if d.tzinfo else None
        except (ValueError,TypeError,OverflowError):return None
    if not isinstance(export,dict) or export.get('schemaVersion')!=1 or export.get('season')!=season or not isinstance(export.get('provider'),str) or not re.fullmatch(r'[A-Za-z0-9 ._&-]{1,80}',export['provider']) or not isinstance(export.get('rights'),dict) or not all(export['rights'].get(k) is True for k in ('automatedAnalysis','predictionLearning','publishAggregates')):return {}
    generated=stamp(export.get('generatedAt'))
    if generated is None or generated>now or now-generated>7*86400 or not isinstance(export.get('blockingPlays'),list):return {}
    out={};seen=set()
    for row in export['blockingPlays']:
        if not isinstance(row,dict):continue
        g=row.get('gameId');p=num(row.get('playId'))
        if not isinstance(g,str) or p is None or not p.is_integer():continue
        key=(g,p)
        if key in seen:out.pop(key,None);continue
        seen.add(key)
        observed=stamp(row.get('observedAt'));members=row.get('assignments')
        if observed is None or observed>generated or row.get('complete') is not True or row.get('kind') not in ('pass','run') or not isinstance(members,list) or not 1<=len(members)<=16 or row.get('assignmentCount')!=len(members):continue
        if not all(isinstance(x,dict) and all(re.fullmatch(r'\d{2}-\d{7}',str(x.get(k) or '')) for k in ('blockerId','defenderId')) and x['blockerId']!=x['defenderId'] and x.get('outcome') in ('win','loss','neutral') for x in members):continue
        if len({(x['blockerId'],x['defenderId']) for x in members})!=len(members):continue
        offense=team(row.get('offenseTeam'));defense=team(row.get('defenseTeam'))
        if not offense or not defense or offense==defense:continue
        out[key]={'kind':row['kind'],'offense':offense,'defense':defense,'observed':observed,'assignments':members,'provider':export['provider']}
    return out

def authorized_block_evidence(own,against,index,ids,kickoff):
    """Historical provider outcomes with independent PBP/team/play joins; aggregates only."""
    from datetime import datetime
    try:cut=datetime.fromisoformat(str(kickoff).replace('Z','+00:00')).timestamp()
    except (ValueError,TypeError):return {}
    def collect_side(rows):
        buckets=defaultdict(list);by=defaultdict(list);opportunities=Counter();charted=Counter()
        games=sorted({(str(r.get('game_date') or ''),r.get('game_id')) for r in rows if r.get('game_id')},reverse=True)[:5]
        recent={g for _,g in games[:2]};allowed={g for _,g in games}
        for r in rows:
            gid=r.get('game_id');kind='pass' if bit(r.get('qb_dropback'))==1 or bit(r.get('pass_attempt'))==1 or bit(r.get('sack'))==1 else 'run' if bit(r.get('rush_attempt'))==1 and bit(r.get('qb_scramble'))!=1 else None
            if not kind or gid not in allowed or not valid(r):continue
            opportunities[kind]+=1
            q=index.get((gid,num(r.get('play_id'))))
            if not q or q['kind']!=kind or q['observed']>=cut or q['offense']!=team(r.get('posteam')) or q['defense']!=team(r.get('defteam')):continue
            if any(x['blockerId'] not in ids or x['defenderId'] not in ids for x in q['assignments']):continue
            charted[kind]+=1
            for x in q['assignments']:
                if x['outcome']=='neutral':continue
                item=(gid,int(x['outcome']=='win'));buckets[kind].append(item);by[(ids[x['blockerId']][0],kind)].append(item)
        def report(v,kind):
            if len(v)<20 or len({x[0] for x in v})<3 or opportunities[kind]<20 or charted[kind]/opportunities[kind]<.8:return None
            rec=[x for x in v if x[0] in recent];prior=[x for x in v if x[0] not in recent]
            return {'n':len(v),'games':len({x[0] for x in v}),'winRate':mean(x[1] for x in v),'recentN':len(rec),'priorN':len(prior),'recentRate':mean(x[1] for x in rec) if len(rec)>=8 else None,'priorRate':mean(x[1] for x in prior) if len(prior)>=8 else None,'chartedPlays':charted[kind],'eligiblePlays':opportunities[kind],'source':'authorized individual blocking outcomes'}
        team_rows={k:z for k,v in buckets.items() if (z:=report(v,k))}
        players=defaultdict(dict)
        for (pid,k),v in by.items():
            z=report(v,k)
            if z:players[pid][k]=z
        return team_rows,dict(players)
    off,players=collect_side(own);allowed,_=collect_side(against)
    return {'own':off,'against':allowed,'blockers':players,'scope':'Historical provider-charted assignments and outcomes; not a confirmed future block or assignment'} if off or allowed else {}

def authorized_concept_evidence(rows,index,ids,kickoff):
    """Derive aggregate concept effects from full-roster charted plays joined to PBP.
    The provider supplies concept labels; no named concept is inferred from route tags."""
    from datetime import datetime
    try:cut=datetime.fromisoformat(str(kickoff).replace('Z','+00:00')).timestamp()
    except (ValueError,TypeError):return {}
    eligible=[r for r in rows if valid(r) and bit(r.get('pass_attempt'))==1 and bit(r.get('sack'))!=1]
    dates={r.get('game_id'):r.get('game_date') for r in eligible if r.get('game_id') and present(r.get('game_date'))}
    ordered=sorted(dates,key=lambda g:(dates[g],g),reverse=True)[:5]
    if len(ordered)!=5:return {}
    groups=defaultdict(list)
    for r in eligible:
        g=r.get('game_id')
        if g not in ordered:continue
        qb=ids.get(r.get('passer_player_id'));target=r.get('receiver_player_id');rec=ids.get(target)
        if not qb:continue
        q=index.get((g,num(r.get('play_id'))));comp=bit(r.get('complete_pass'))
        y=0 if comp==0 else num(r.get('passing_yards')) if comp==1 else None
        ry=0 if comp==0 else num(r.get('receiving_yards')) if comp==1 else None
        if q and (q['team']!=team(r.get('posteam')) or q['observed']>=cut or not any(x['gsisId']==target and x['disposition']=='route' for x in q['members'])):q=None
        for pid,m,v in ((qb[0],'passYds',y),(qb[0],'passCmp',comp),(rec[0] if rec else None,'recYds',ry),(rec[0] if rec else None,'receptions',comp)):
            if pid and v is not None:groups[(qb[0],pid,m)].append((g,q,v))
    out=defaultdict(dict)
    for (qb,pid,m),v in groups.items():
        known=[x for x in v if x[1]]
        if len(known)<40 or len(known)<.8*len(v):continue
        recent=[x for x in known if x[0] in ordered[:2]];prior=[x for x in known if x[0] in ordered[2:]]
        if min(len(recent),len(prior))<12 or len({x[0] for x in recent})!=2 or len({x[0] for x in prior})!=3:continue
        for concept in sorted({x[1]['concept'] for x in known}):
            on=[x for x in known if x[1]['concept']==concept];off=[x for x in known if x[1]['concept']!=concept]
            if min(len(on),len(off))<12 or min(len({x[0] for x in on}),len({x[0] for x in off}))<2:continue
            baseline=mean(x[2] for x in known)
            if baseline<=0:continue
            rate=len(on)/len(known);new=sum(x[1]['concept']==concept for x in recent)/len(recent)
            a=mean(x[2] for x in on);b=mean(x[2] for x in off)
            profile={'concept':concept,'qbId':qb,'playerId':pid,'metric':m,'provider':known[0][1]['provider'],'knownN':len(known),'eligibleN':len(v),'recentN':len(recent),'priorN':len(prior),'onN':len(on),'offN':len(off),'baselineRate':rate,'recentRate':new,'onMean':a,'offMean':b,'baseline':baseline,'projected':new*a+(1-new)*b,'games':5,'source':'authorized complete-route charting','scope':'Provider-charted concept; aggregate observed production on fixed pass/target opportunities'}
            prev=out[pid].get(m)
            if not prev or abs(new-rate)*min(len(on),len(off))>abs(prev['recentRate']-prev['baselineRate'])*min(prev['onN'],prev['offN']):out[pid][m]=profile
    return dict(out)

def offensive_scheme_evidence(rows,chart,part,ids):
    """Observed own-offense play-type mix and individual production, not defensive exposure.
    Match each player's opportunity to a known scheme flag; do not zero-fill unknown flags.
    Compare recent two team games to the previous three with the same head coach."""
    dates={r.get('game_id'):r.get('game_date') for r in rows if valid(r) and present(r.get('game_date')) and present(r.get('game_id'))}
    ordered=sorted(dates,key=lambda g:(dates[g],g),reverse=True)[:5]
    if len(ordered)!=5:return {}
    recent=set(ordered[:2]);prior=set(ordered[2:]);buckets=defaultdict(list)
    for r in rows:
        g=r.get('game_id')
        if g not in recent|prior or not valid(r) or bit(r.get('qb_scramble'))==1:continue
        x=chart.get((g,num(r.get('play_id')))) or {};p=part.get((g,num(r.get('play_id')))) or {}
        passing=bit(r.get('pass_attempt'))==1 and bit(r.get('sack'))!=1
        rushing=bit(r.get('rush_attempt'))==1 and bit(r.get('qb_dropback'))==0
        flags={'shotgun':bit(r.get('shotgun')),'motion':bit(x.get('is_motion')),'rpo':bit(x.get('is_rpo')),'noHuddle':bit(x.get('is_no_huddle'))}
        if passing:flags.update({'playAction':bit(x.get('is_play_action')),'screen':bit(x.get('is_screen_pass'))})
        personnel=re.findall(r'(\d+)\s*(RB|TE|WR)',str(p.get('offense_personnel') or '').upper())
        counts={k:int(n) for n,k in personnel}
        if len(personnel)==3 and len(counts)==3 and sum(counts.values())==5:
            flags['multipleTE']=int(counts['TE']>=2)
            flags['elevenPersonnel']=int(counts=={'RB':1,'TE':1,'WR':3})
        opportunities=[]
        if passing:
            comp=bit(r.get('complete_pass'));y=0 if comp==0 else num(r.get('passing_yards')) if comp==1 else None
            rec=0 if comp==0 else num(r.get('receiving_yards')) if comp==1 else None
            opportunities=[(r.get('passer_player_id'),'passYds',y),(r.get('passer_player_id'),'passCmp',comp),(r.get('receiver_player_id'),'recYds',rec),(r.get('receiver_player_id'),'receptions',comp)]
        elif rushing:opportunities=[(r.get('rusher_player_id'),'rushYds',num(r.get('rushing_yards')))]
        for gsis,metric,y in opportunities:
            if gsis not in ids or y is None:continue
            for kind,flag in flags.items():
                buckets[(ids[gsis][0],metric,kind)].append((g,flag,y))
    output=defaultdict(dict)
    for (pid,metric,kind),v in buckets.items():
        known=[x for x in v if x[1] in (0,1)]
        if len(known)<40 or len(known)/len(v)<.8:continue
        new=[x for x in known if x[0] in recent];old=[x for x in known if x[0] in prior]
        on=[x for x in known if x[1]==1];off=[x for x in known if x[1]==0]
        if min(len(new),len(old),len(on),len(off))<12 or len({x[0] for x in new})!=2 or len({x[0] for x in old})!=3 or min(len({x[0] for x in on}),len({x[0] for x in off}))<2:continue
        baseline=mean(x[2] for x in known)
        if baseline<=0:continue
        recent_rate=mean(x[1] for x in new);baseline_rate=mean(x[1] for x in known)
        on_rate=mean(x[2] for x in on);off_rate=mean(x[2] for x in off)
        projected=recent_rate*on_rate+(1-recent_rate)*off_rate
        v={'condition':kind,'baseline':baseline,'projected':projected,'baselineRate':baseline_rate,'recentRate':recent_rate,'onMean':on_rate,'offMean':off_rate,'knownN':len(known),'eligibleN':len(v),'recentN':len(new),'priorN':len(old),'onN':len(on),'offN':len(off),'games':5,'recentGames':2,'priorGames':3,'source':'nflverse PBP / FTN weekly charting / optional current participation','scope':'Observed own scheme mix on player opportunities; fixed opportunity count; no causal or route assignment claim'}
        output[pid].setdefault(metric,{})[kind]=v
    return dict(output)

def offensive_line_evidence(snaps,players,own,chart,gids,abbr):
    """Game-level line participation and unit production, never individual grades.
    Keep a compact five-game window, exact IDs, and explicit play denominators."""
    ids=identities(players);mapping=defaultdict(set)
    for p in players:
        if present(p.get('pfr_id')) and p.get('gsis_id') in ids:mapping[p['pfr_id']].add(ids[p['gsis_id']][0])
    by=defaultdict(list)
    for r in own:
        if r.get('game_id') in gids and valid(r):by[r['game_id']].append(r)
    ordered=sorted(by,key=lambda g:(str(by[g][0].get('game_date') or ''),g),reverse=True)[:5]
    if len(ordered)<3:return {}
    cells=defaultdict(set)
    for r in snaps:
        g=r.get('game_id');p=mapping.get(r.get('pfr_player_id'),set())
        if g not in ordered or team(r.get('team'))!=abbr or len(p)!=1 or str(r.get('position') or '').upper() not in ('OL','OT','OG','G','T','C','LT','LG','RG','RT'):continue
        n=num(r.get('offense_snaps'));s=num(r.get('offense_pct'))
        if n is None or s is None or not n.is_integer() or not 0<=n<=150 or not 0<=s<=1 or (n==0)!=(s==0):continue
        cells[(g,next(iter(p)))].add((n,s))
    games=[]
    for g in ordered:
        passes=[];runs=[];rushers=[];blitz=[]
        for r in by[g]:
            if bit(r.get('qb_scramble'))==1:continue
            sack=bit(r.get('sack'));att=bit(r.get('pass_attempt'))
            if sack==1 or att==1:
                if sack==1:passes.append(0)
                elif sack==0:passes.append(1)
                x=chart.get((g,num(r.get('play_id')))) or {};n=num(x.get('n_pass_rushers'));b=num(x.get('n_blitzers'))
                if n is not None and 0<=n<=11:rushers.append(n)
                if b is not None and 0<=b<=11:blitz.append(int(b>0))
            elif bit(r.get('rush_attempt'))==1 and bit(r.get('qb_dropback'))==0:
                y=num(r.get('rushing_yards'))
                if y is not None:runs.append(y)
        row={'gameId':g,'date':by[g][0].get('game_date'),'shares':{pid:next(iter(v))[1] for (gid,pid),v in cells.items() if gid==g and len(v)==1},'passN':len(passes),'nonSackN':sum(passes),'runN':len(runs),'runYards':sum(runs)}
        if len(rushers)>=15:row['passRushers']={'value':mean(rushers),'n':len(rushers)}
        if len(blitz)>=15:row['blitzRate']={'value':mean(blitz),'n':len(blitz)}
        games.append(row)
    return {'games':games,'source':'PFR snap counts, nflverse PBP and FTN weekly charting','scope':'Team outcome association with projected line snap overlap; not simultaneous snaps or individual block assignments'}

def defensive_workload(snaps,players,game_rows,recent_ids,abbr,kickoff):
    """Observed game-level snap workload and team outcome associations.
    Missing player-game rows are unknown, not absences. No individual fatigue diagnosis."""
    from datetime import date
    try: day=date.fromisoformat(str(kickoff)[:10])
    except ValueError:return {}
    ids=identities(players);mapping=defaultdict(set)
    for p in players:
        if present(p.get('pfr_id')) and p.get('gsis_id') in ids:mapping[p['pfr_id']].add(ids[p['gsis_id']][0])
    dates={};outcomes={}
    for gid,plays in game_rows.items():
        if not plays:continue
        try:d=date.fromisoformat(str(plays[0].get('game_date')))
        except ValueError:continue
        if d>=day:continue
        dates[gid]=d
        bins=defaultdict(list)
        for r in plays:
            if team(r.get('defteam'))!=abbr or not valid(r) or bit(r.get('qb_scramble'))==1:continue
            if bit(r.get('sack'))==1:bins['passYds'].append(0);bins['passCmp'].append(0)
            elif bit(r.get('pass_attempt'))==1:
                c=bit(r.get('complete_pass'));y=0 if c==0 else num(r.get('passing_yards')) if c==1 else None
                if y is not None and c is not None:
                    bins['passYds'].append(y);bins['passCmp'].append(c)
                    if present(r.get('receiver_player_id')):
                        bins['recYds'].append(y);bins['receptions'].append(c)
            elif bit(r.get('rush_attempt'))==1:
                y=num(r.get('rushing_yards'))
                if y is not None:bins['rushYds'].append(y)
        outcomes[gid]=dict(bins)
    candidates=defaultdict(set)
    for r in snaps:
        gid=r.get('game_id');p=mapping.get(r.get('pfr_player_id'),set())
        if gid not in dates or team(r.get('team'))!=abbr or len(p)!=1:continue
        n=num(r.get('defense_snaps'));share=num(r.get('defense_pct'))
        if n is None or share is None or not n.is_integer() or not 0<=n<=150 or not 0<=share<=1 or n==0 and share!=0 or n>0 and share==0:continue
        candidates[(next(iter(p)),gid)].add((n,share))
    grouped=defaultdict(list)
    for (pid,gid),v in candidates.items():
        if len(v)==1:grouped[pid].append((gid,*next(iter(v))))
    out={}
    for pid,rows in grouped.items():
        if not any(n>0 for g,n,sh in rows):continue
        rr=sorted([x for x in rows if x[0] in recent_ids],key=lambda x:dates[x[0]],reverse=True)
        known={g for g,n,sh in rows};last14={g for g,d in dates.items() if 0<(day-d).days<=14}
        last2=rr[:2];older=rr[2:5]
        latest_team=max(dates.values());latest_play=max((dates[g] for g,n,sh in rows if n>0),default=None)
        v={'seasonGamesObserved':len(rows),'recentGamesObserved':len(rr),'recentGamesEligible':len(set(recent_ids)&set(dates)),'recentMeanShare':mean([x[2] for x in rr]) if rr else None,'recentMeanSnaps':mean([x[1] for x in rr]) if rr else None,'last2Share':mean([x[2] for x in last2]) if len(last2)==2 else None,'previous3Share':mean([x[2] for x in older]) if len(older)==3 else None,'snapsLast14Days':sum(n for g,n,sh in rows if g in last14) if last14 and last14<=known else None,'knownGamesLast14Days':len(last14&known),'teamGamesLast14Days':len(last14),'daysSinceTeamGame':(day-latest_team).days,'daysSinceLastObservedDefensiveSnap':(day-latest_play).days if latest_play else None,'scope':'Calendar-day rest and observed snaps; unknown rows are not zero; workload is not measured fatigue','source':'PFR snap counts and nflverse PBP'}
        if len(last2)==2 and len(older)==3:v['shareChange']=v['last2Share']-v['previous3Share']
        high=[g for g,n,sh in rows if sh>=.65];low=[g for g,n,sh in rows if sh<=.35]
        if min(len(high),len(low))>=3:
            metrics={}
            for metric in ('passYds','passCmp','recYds','receptions','rushYds'):
                a=[outcomes[g].get(metric,[]) for g in high];b=[outcomes[g].get(metric,[]) for g in low]
                a=[z for z in a if z];b=[z for z in b if z]
                av=[x for z in a for x in z];bv=[x for z in b for x in z]
                if min(len(a),len(b))<3 or min(len(av),len(bv))<40:continue
                baseline=mean(av+bv)
                if baseline>0:metrics[metric]={'baseline':baseline,'lowShare':mean(bv),'highShare':mean(av),'lowN':len(bv),'highN':len(av),'lowGames':len(b),'highGames':len(a)}
            if metrics:v['teamOutcomeContrast']={'metrics':metrics,'highShareMin':.65,'lowShareMax':.35,'scope':'Unadjusted team game outcomes, not player causality; low share may reflect rotation or game script'}
        out[pid]=v
    return out

def front_profiles(defense,snaps,players,recent_ids,season_ids,abbr):
    """Compact individual production and participation, never a pass-rush win rate."""
    ids=identities(players);mapping=defaultdict(set)
    for p in players:
        if present(p.get('pfr_id')) and p.get('gsis_id') in ids:mapping[p['pfr_id']].add(ids[p['gsis_id']][0])
    def keyed(rows,fields):
        out=defaultdict(set)
        for r in rows:
            gid=r.get('game_id');p=mapping.get(r.get('pfr_player_id'),set())
            if gid not in season_ids or team(r.get('team'))!=abbr or len(p)!=1:continue
            values=tuple(num(r.get(k)) for k in fields)
            if any(v is not None and v<0 for v in values):continue
            out[(next(iter(p)),gid)].add(values)
        return {k:next(iter(v)) for k,v in out.items() if len(v)==1}
    rush=keyed(defense,('def_pressures','def_sacks','def_times_hitqb','def_times_hurried'))
    participation=keyed(snaps,('offense_snaps','defense_snaps','offense_pct','defense_pct'))
    result={}
    for pid in sorted(set(k[0] for k in rush)|set(k[0] for k in participation)):
        rr=[v for (p,g),v in rush.items() if p==pid];ss=[v for (p,g),v in participation.items() if p==pid];recent=[v for (p,g),v in participation.items() if p==pid and g in recent_ids]
        row={'rushGames':len(rr),'snapGames':len(ss),'recentSnapGames':len(recent)}
        for i,k in enumerate(('pressures','sacks','qbHits','hurries')):
            v=[x[i] for x in rr if x[i] is not None];row[k]=sum(v) if v else None;row[k+'Games']=len(v)
        for i,k in enumerate(('offenseSnaps','defenseSnaps')):
            v=[x[i] for x in ss if x[i] is not None];row[k]=sum(v) if v else None
        for i,k in [(2,'recentOffenseShare'),(3,'recentDefenseShare')]:
            v=[x[i] for x in recent if x[i] is not None and 0<=x[i]<=1];row[k]=mean(v) if v else None
        # Same player-games for both numerator and denominator; not pass-rush snaps.
        paired=[(v[0],participation[(p,g)][1]) for (p,g),v in rush.items() if p==pid and (p,g) in participation and v[0] is not None and participation[(p,g)][1] is not None and participation[(p,g)][1]>0]
        total=sum(x[1] for x in paired)
        if len(paired)>=3 and total>=100:row['pressuresPer100DefenseSnaps']={'value':100*sum(x[0] for x in paired)/total,'snaps':total,'games':len(paired),'scope':'All defensive snaps, not pass-rush win rate'}
        result[pid]=row
    return result

def coach_name(row,abbr):
    return row.get('home_coach') if team(row.get('home_team'))==abbr else row.get('away_coach')
def portable_staff(abbr,coach,season,oldrows,oldchart):
    data=json.loads(Path(__file__).with_name('coach-lineage.json').read_text())
    entry=next((x for x in data['staff'] if x['team']==abbr and x['head']==coach),None) if data['season']==season else None
    # Head coach history follows the person, never implies coordinator scheme.
    head_rows=[r for r in oldrows if valid(r) and present(coach) and coach_name(r,team(r.get('posteam')))==coach]
    head_games=len(set(r.get('game_id') for r in head_rows))
    out={'headCoach':coach if present(coach) else None,'headCoachPrior':{'season':season-1,'games':head_games,'teams':sorted(set(team(r.get('posteam')) for r in head_rows)),'tendencies':profile(head_rows,{}),'scope':'team offense under head coach, not individual play calling'} if head_games>=3 else None,'staffVerified':bool(entry and entry.get('verification','').startswith('official')),'coveragePrior':None}
    if not entry:return out
    out['staff']={k:entry.get(k) for k in ('head','offense','defense','source','offensivePlayCaller','reportedAsOf','verification')}
    for key in ('priorDefense','headPriorDefense'):
        prior=entry.get(key)
        if not prior or prior['season']!=season-1:continue
        rows=[r for r in oldrows if valid(r) and team(r.get('defteam'))==prior['team']]
        c=coverage(rows,oldchart,season,season-1)
        if c:
            c.update({'coach':prior['coach'],'priorTeam':prior['team'],'priorRole':prior['role'],'source':prior['source'],'scope':'Historical coordinator-unit context; not verified current scheme'})
            if key=='priorDefense' and prior['coach']==entry['defense']:out['coveragePrior']=c
            elif key=='headPriorDefense':out['headCoachDefensivePrior']=c
    if entry.get('priorOffense'):out['offensivePriorRole']=entry['priorOffense']
    return out
def coaching_adjustments(rows,chart,part,abbr,opp,coach,lineage,kickoff):
    """Observed unit response; score/down matched within games, never causal coaching attribution."""
    staff=(lineage or {}).get('staff') or {}
    # A current staff directory cannot identify the staff in historical games.
    reported=staff.get('reportedAsOf')
    if not reported or not kickoff or reported>=str(kickoff)[:10]:staff={}
    grouped=defaultdict(list);game_dates={}
    for r in rows:
        if not valid(r) or team(r.get('defteam'))!=abbr or not present(coach) or coach_name(r,abbr)!=coach:continue
        if not kickoff or not r.get('game_date') or r['game_date']>=str(kickoff)[:10]:continue
        q=num(r.get('qtr'));d=num(r.get('down'));m=num(r.get('score_differential'));dist=num(r.get('ydstogo'))
        if q not in (1,2,3,4) or d not in (1,2,3,4) or m is None or dist is None or dist<0:continue
        if abs(m)>16:continue
        x=chart.get((r.get('game_id'),num(r.get('play_id')))) or {}
        p=part.get((r.get('game_id'),num(r.get('play_id')))) or {}
        drop=bit(r.get('qb_dropback'));attempt=bit(r.get('pass_attempt'))==1 and bit(r.get('sack'))!=1
        rush=bit(r.get('rush_attempt'))==1 and bit(r.get('qb_scramble'))!=1
        comp=bit(r.get('complete_pass')) if attempt else 0 if bit(r.get('sack'))==1 else None
        y=0 if comp==0 else num(r.get('passing_yards')) if comp==1 else None
        target=attempt and present(r.get('receiver_player_id'))
        bl=num(x.get('n_blitzers'));box=num(x.get('n_defense_box'))
        shell=p.get('defense_coverage_type')
        cell=('close' if abs(m)<=8 else 'offenseAhead' if m>8 else 'offenseBehind','early' if d<=2 else 'late','short' if dist<=3 else 'long')
        game_dates[r['game_id']]=r['game_date']
        grouped[r['game_id']].append({'q':q,'cell':cell,'opp':team(r.get('posteam')),'epa':num(r.get('epa')),'success':bit(r.get('success')),'dropback':drop,'blitz':int(bl>0) if drop==1 and bl is not None and 0<=bl<=11 else None,'box':box if box is not None and 0<=box<=11 else None,'shell':shell if drop==1 and present(shell) else None,'passYds':y,'passCmp':comp,'recYds':y if target else None,'receptions':comp if target else None,'rushYds':num(r.get('rushing_yards')) if rush else None})
    fields=('epa','success','dropback','blitz','box','passYds','passCmp','recYds','receptions','rushYds')
    def summarize(plays):
        out={}
        for k in fields:
            v=[p[k] for p in plays if p[k] is not None]
            if len(v)>=12:out[k]={'value':mean(v),'n':len(v)}
        shells=Counter(p['shell'] for p in plays if p['shell'])
        if sum(shells.values())>=12:out['coverageShells']={'counts':dict(shells),'n':sum(shells.values())}
        return out
    def paired(before,after,failed=False):
        pairs=defaultdict(list);shell_changes=[]
        for game,plays in grouped.items():
            a=[p for p in plays if p['q'] in before];b=[p for p in plays if p['q'] in after]
            ep=[p['epa'] for p in a if p['epa'] is not None]
            if len(ep)<10 or len(b)<10 or failed and mean(ep)<=.15:continue
            for k in fields:
                cells=[]
                for c in set(p['cell'] for p in a)&set(p['cell'] for p in b):
                    av=[p[k] for p in a if p['cell']==c and p[k] is not None];bv=[p[k] for p in b if p['cell']==c and p[k] is not None]
                    if len(av)>=3 and len(bv)>=3:cells.append((mean(av),mean(bv),min(len(av),len(bv))))
                n=sum(c[2] for c in cells)
                if n>=5:pairs[k].append((sum(x*w for x,y,w in cells)/n,sum(y*w for x,y,w in cells)/n,n,game_dates[game]))
            sa=Counter(p['shell'] for p in a if p['shell']);sb=Counter(p['shell'] for p in b if p['shell'])
            na=sum(sa.values());nb=sum(sb.values())
            if min(na,nb)>=8:shell_changes.append(sum(abs(sa[k]/na-sb[k]/nb) for k in sa.keys()|sb.keys())/2)
        out={}
        for k,v in pairs.items():
            if len(v)>=3:out[k]={'before':mean(x for x,y,n,d in v),'after':mean(y for x,y,n,d in v),'games':len(v),'matchedN':sum(n for x,y,n,d in v),'gameDates':sorted(d for x,y,n,d in v)}
        if len(shell_changes)>=3:out['coverageMixShift']={'value':mean(shell_changes),'games':len(shell_changes),'scope':'unmatched charted shell distribution change; not a confirmed call change'}
        return out
    allplays=[p for plays in grouped.values() for p in plays]
    by_style=defaultdict(list);style_games=Counter()
    for plays in grouped.values():
        early=[p['dropback'] for p in plays if p['q']<=2 and p['dropback'] is not None]
        if len(early)<15:continue
        style='passHeavy' if mean(early)>=.65 else 'runHeavy' if mean(early)<=.45 else 'balanced'
        by_style[style].extend(plays);style_games[style]+=1
    direct=[p for p in allplays if p['opp']==opp]
    direct_games=sum(any(p['opp']==opp for p in v) for v in grouped.values())
    return {'schemaVersion':1,'games':len(grouped),'headCoach':coach if present(coach) else None,'reportedDefensiveCoordinator':staff.get('defense'),'staffSource':staff.get('source'),'staffReportedAsOf':staff.get('reportedAsOf'),'attribution':'team under latest observed head coach; coordinator tenure and defensive play-caller not independently verified','baseline':summarize(allplays),'halftime':paired((1,2),(3,4)),'earlyFailureResponse':paired((1,),(2,),True),'halftimeFailureResponse':paired((1,2),(3,4),True),'opponentStyles':{k:{'games':style_games[k],'metrics':summarize(v)} for k,v in by_style.items() if style_games[k]>=3},'directOpponent':{'games':direct_games,'metrics':summarize(direct)} if direct_games else None,'scope':'Observed score/down/distance matched unit changes; failures defined by initial offensive EPA/play > 0.15; no causal coach effect or exact game plan claim'}

def prior_scheme_signals(own_rows,defense_rows,oldchart,ids,season,own_side,defense_side,kickoff):
    """Historical prior only: same team/head coach, documented opponent coordinator lineage."""
    own_coach=own_side.get('coach');own_team=own_side.get('team')
    lineage=defense_side.get('coachLineage') or {};prior=lineage.get('coveragePrior') or {};staff=lineage.get('staff') or {}
    if not present(own_coach) or not own_team or not lineage.get('staffVerified') or not prior.get('priorTeam') or not prior.get('coach') or prior.get('coach')!=staff.get('defense') or prior.get('season')!=season-1 or not oldchart:return {}
    bound=str(kickoff or '')[:10]
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',bound):return {}
    def unique(rows):
        counts=Counter((r.get('game_id'),num(r.get('play_id'))) for r in rows)
        return [r for r in rows if r.get('game_id') and num(r.get('play_id')) is not None and counts[(r.get('game_id'),num(r.get('play_id')))]==1 and str(r.get('season'))==str(season-1) and r.get('season_type')=='REG' and re.fullmatch(r'\d{4}-\d{2}-\d{2}',str(r.get('game_date') or '')) and r['game_date']<bound and valid(r)]
    own=unique([r for r in own_rows if team(r.get('posteam'))==own_team and coach_name(r,own_team)==own_coach])
    defense=unique([r for r in defense_rows if team(r.get('defteam'))==prior['priorTeam']])
    signals=scheme_signals(scheme_plays(own,oldchart,ids),scheme_plays(defense,oldchart,ids))
    return {qb:{**q,'sourceSeason':season-1,'currentSeason':False,'source':'historical charted coverage with verified coordinator lineage','offenseHeadCoach':own_coach,'opponentCoordinator':prior['coach'],'opponentPriorTeam':prior['priorTeam']} for qb,q in signals.items()}

def collect(fixtures,pbp,ftn,players,defense,participation,old_pbp,old_part,season,snaps=(),rushing=(),ngs=(),scheme_export=None,receiving=(),prior_ftn=(),full_routes=None):
    ids=identities(players);chart=join(ftn,'nflverse_game_id','nflverse_play_id');part=join(participation,'nflverse_game_id','play_id');oldchart=join(old_part,'nflverse_game_id','play_id')
    raw=defaultdict(list)
    for r in pbp:
        if r.get('game_id'):raw[r['game_id']].append(r)
    index=defaultdict(list);clean={}
    for gid,rows in raw.items():
        r=rows[0]
        index[(r.get('game_date'),team(r.get('away_team')),team(r.get('home_team')))].append(gid)
        c=Counter(r.get('play_id') for r in rows)
        clean[gid]=[r for r in rows if r.get('play_id') and c[r['play_id']]==1 and valid(r)]
    # Past-day regular-season provider games only; same-day games cannot enter the
    # wider window until the next UTC-independent calendar date. Recent verified
    # ESPN-matched games remain eligible immediately.
    from datetime import datetime, timezone
    cutoff=datetime.now(timezone.utc).date().isoformat()
    season_by_team=defaultdict(set)
    for gid,plays in raw.items():
        r=plays[0];day=str(r.get('game_date') or '')
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',day) or day>=cutoff or r.get('season_type') not in ('REG',None,''):continue
        # A final play or end-of-game marker prevents partial-game season inputs.
        if not any((num(x.get('game_seconds_remaining'))==0 and (num(x.get('qtr')) or 0)>=4) or re.search(r'\bEND GAME\b',str(x.get('desc') or ''),re.I) for x in plays):continue
        for ab in (team(r.get('away_team')),team(r.get('home_team'))):
            if ab:season_by_team[ab].add(gid)
    oldby=defaultdict(list);oldoff=defaultdict(list)
    for r in old_pbp:
        if valid(r):
            oldby[team(r.get('defteam'))].append(r);oldoff[team(r.get('posteam'))].append(r)
    prior_scheme=scheme_plays([r for r in old_pbp if str(r.get('season'))==str(season-1) and r.get('season_type')=='REG'],oldchart,ids) if oldchart else []
    historical_roles=historical_te_roles(old_pbp,oldchart,ids,season)
    prior_ftn_chart=join(prior_ftn,'nflverse_game_id','nflverse_play_id')
    route_library=historical_route_library(old_pbp,prior_ftn_chart,oldchart,ids,season)
    route_index=authorized_route_index(full_routes,season,datetime.now(timezone.utc).timestamp())
    block_index=authorized_block_index(full_routes,season,datetime.now(timezone.utc).timestamp())
    result={}
    for f in fixtures:
        out={};qb_work={};defense_work={};pocket_own={};pocket_against={};run_own={};run_against={};scheme_own={};scheme_against={};area_own={};area_against={};situation_own={};situation_against={}
        for side in ('away','home'):
            abbr=team(f[side]);opp=team(f['home' if side=='away' else 'away']);gids=[]
            for g in f['history'][side]:
                matches=index.get((g['day'],team(g['away']),team(g['home'])),[])
                if len(matches)!=1:continue
                gid=matches[0];rows=raw[gid]
                ha=[v for r in rows if (v:=num(r.get('total_home_score'))) is not None];aa=[v for r in rows if (v:=num(r.get('total_away_score'))) is not None]
                if ha and aa and max(ha)==g['homeScore'] and max(aa)==g['awayScore']:gids.append(gid)
            rows=[r for gid in set(gids) for r in clean[gid]]
            own=[r for r in rows if team(r.get('posteam'))==abbr];against=[r for r in rows if team(r.get('defteam'))==abbr]
            coaches=Counter(r.get('home_coach') if team(r.get('home_team'))==abbr else r.get('away_coach') for r in own);coaches.pop(None,None);coaches.pop('',None);coaches.pop('NA',None)
            # Restrict coaching tendency sample to latest observed named head coach when present.
            latest=max(own,key=lambda r:r.get('game_date',''),default={});coach=latest.get('home_coach') if team(latest.get('home_team'))==abbr else latest.get('away_coach')
            own_coach=[r for r in own if (r.get('home_coach') if team(r.get('home_team'))==abbr else r.get('away_coach'))==coach] if present(coach) else own
            coverage_current=coverage(against,part,season,season);lineage=portable_staff(abbr,coach,season,old_pbp,oldchart)
            # Historical replays must never access charting beyond the fixture.
            kickoff_day=str(f.get('kickoff') or '')[:10]
            bound=min(cutoff,kickoff_day) if re.fullmatch(r'\d{4}-\d{2}-\d{2}',kickoff_day) else max((str(raw[gid][0].get('game_date') or '') for gid in gids),default='')
            season_ids={gid for gid in season_by_team[abbr] if str(raw[gid][0].get('game_date') or '')<bound}
            out[side]={'team':abbr,'games':len(set(gids)),'coach':coach if present(coach) else None,'coachGames':len(set(r['game_id'] for r in own_coach)),'offensiveTendencies':profile(own_coach,chart),'defensiveTendencies':profile(against,chart),'playerSplits':splits(own,chart,ids),'observedDefenderEvents':defensive_events(own,ids,opp),'defenders':defender_profiles(defense,players,set(gids),abbr,season_ids),'frontProfiles':front_profiles(defense,snaps,players,set(gids),season_ids|set(gids),abbr),'coverage':coverage_current or lineage['coveragePrior'],'coachLineage':lineage,'assignmentStatus':'unavailable: source has no assigned primary defender per target'}
            coaching_rows=[r for gid in season_ids|set(gids) for r in clean[gid] if team(r.get('defteam'))==abbr]
            out[side]['coachingAdjustments']=coaching_adjustments(coaching_rows,chart,part,abbr,opp,coach,lineage,f.get('kickoff'))
            out[side]['gameScriptProfile']=game_script_profile(own_coach)
            for defender in out[side]['defenders']:
                defender.update({'sourceSeason':season,'currentSeason':True})
            out[side]['schemeContext']=verified_scheme_context(scheme_export,abbr,season,f.get('kickoff'),datetime.now(timezone.utc).isoformat())
            out[side]['coverageTrends']=verified_coverage_trends(scheme_export,abbr,season,f.get('kickoff'),datetime.now(timezone.utc).isoformat())
            out[side]['receivingTracking']=receiving_tracking_profiles(receiving,players,set(gids),abbr,season)
            contact=contact_profiles(rushing,defense,ngs,players,set(gids),abbr,season)
            out[side]['runnerContactProfiles']={pid:{k:v for k,v in row.items() if k!='missedTackleRate'} for pid,row in contact.items() if any(k!='missedTackleRate' for k in row)}
            out[side]['offensiveParticipation']=offensive_participation(snaps,players,own,part,set(gids),abbr)
            # Separate all-skill-position evidence from the existing TE-only scoring path.
            out[side]['skillParticipation']=offensive_participation(snaps,players,own,part,set(gids),abbr,('QB','RB','FB','WR','TE'))
            out[side]['offensiveLine']=offensive_line_evidence(snaps,players,own,chart,set(gids),abbr)
            out[side]['offensiveScheme']=offensive_scheme_evidence(own_coach,chart,part,ids)
            out[side]['hybridRouteFamilies']=hybrid_route_context(own_coach,chart,part,ids,route_library,season,abbr,coach,lineage)
            out[side]['routeRecoveryReadiness']=route_recovery_readiness(own_coach,chart,part,ids,route_library)
            out[side]['authorizedRouteConcepts']=authorized_concept_evidence(own_coach,route_index,ids,f.get('kickoff')) if route_index else {}
            out[side]['authorizedBlocking']=authorized_block_evidence(own,against,block_index,ids,f.get('kickoff')) if block_index else {}
            out[side]['historicalTeParticipation']=hybrid_te_context(historical_roles,out[side]['offensiveParticipation'],abbr,coach,lineage,out[side]['offensiveTendencies'],old_pbp,prior_ftn_chart,season)
            out[side]['defensiveWorkload']=defensive_workload(snaps,players,{gid:clean[gid] for gid in season_ids|set(gids)},set(gids),abbr,f.get('kickoff'))
            profiles=out[side]['frontProfiles']
            for pid,row in contact.items():
                if 'missedTackleRate' in row:profiles.setdefault(pid,{})['missedTackleRate']=row['missedTackleRate']
            for samples,direction in [(own,'offense'),(against,'defense')]:
                for pid,v in line_presence(samples,part,ids,direction).items():
                    if pid in profiles:profiles[pid][direction+'Presence']=v
            qb_work[side]=quarterback_situations(own,chart,part,ids,season)
            defense_work[side]=defensive_exposure(against,chart,part)
            pocket_own[side],pocket_stats=pocket_research(own,chart,part,ids)
            pocket_against[side],_=pocket_research(against,chart,part,ids)
            run_own[side]=run_research(own,chart,part,ids)
            run_against[side]=run_research(against,chart,part,ids)
            scheme_own[side]=scheme_plays(own,part,ids)
            scheme_against[side]=scheme_plays(against,part,ids)
            area_own[side]=target_area_research(own,chart,ids)
            area_against[side]=target_area_research(against,chart,ids)
            situation_own[side]=situation_plays(own,chart,ids)
            situation_against[side]=situation_plays(against,chart,ids)
            out[side]['situationalDefense']=situation_summary(situation_against[side])
            out[side]['redZoneDrives']=red_zone_drive_summary(against)
            out[side]['chartedSchemeSummary']=scheme_summary(scheme_against[side])
            out[side]['priorQbSchemeContext']=historical_scheme_context(prior_scheme,{x['qb'] for x in scheme_own[side] if x['qb']},season-1) if not out[side]['chartedSchemeSummary'] else {}
            for pid,v in run_tackle_events(run_against[side],ids).items():
                profiles.setdefault(pid,{}).update(v)
        for side,other in [('away','home'),('home','away')]:
            out[side]['qbMatchupSignals']=compact_qb_signals(qb_work[side],defense_work[other])
            out[side]['pocketMatchupSignals']=compact_pocket_signals(pocket_own[side],pocket_against[other],pocket_stats)
            out[side]['runMatchupSignals']=compact_run_signals(run_own[side],run_against[other])
            current=scheme_signals(scheme_own[side],scheme_against[other])
            prior_team=(out[other].get('coachLineage',{}).get('coveragePrior') or {}).get('priorTeam')
            historical=prior_scheme_signals(oldoff[out[side]['team']],oldby[prior_team],oldchart,ids,season,out[side],out[other],f.get('kickoff')) if prior_team else {}
            # Current charting wins per QB; never merge past and present cells as one sample.
            out[side]['coverageSchemeSignals']={**historical,**{qb:{**q,'sourceSeason':season,'currentSeason':True,'source':'current-season charted coverage'} for qb,q in current.items()}}
            def known_cells(rows):
                return {kind:sum(x.get(kind) is not None for x in rows) for kind in ('shell','manZone','personnel')}
            opponent_lineage=out[other].get('coachLineage') or {}
            out[side]['coverageSchemeReadiness']={
                'state':'current_charted' if current else 'historical_lineage' if historical else 'insufficient_qualified_evidence',
                'currentPassOpportunities':len(scheme_own[side]),'opponentPassOpportunities':len(scheme_against[other]),
                'currentCharted':known_cells(scheme_own[side]),'opponentCharted':known_cells(scheme_against[other]),
                'currentQbs':len(current),'historicalQbs':len(historical),
                'historicalChartAvailable':bool(oldchart),'opponentStaffVerified':opponent_lineage.get('staffVerified') is True,
                'documentedPriorCoordinatorUnit':bool(prior_team),
                'reason':None if current or historical else 'current matched samples failed coverage/cell gates; historical sample or documented coach continuity insufficient'
            }
            out[side]['targetAreaSignals']=target_area_signals(area_own[side],area_against[other])
            out[side]['situationalMatchupSignals']=situation_signals(situation_own[side],situation_against[other])
        result[f['id']]=out
    return result
