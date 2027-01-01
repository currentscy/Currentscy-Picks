/* V4.4.9: source-reported roles and paired workload evidence; no winner weight changes. */
(function(root){'use strict';
const T=root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./tactical-intelligence.js'):null),VERSION='workload-v449',REVISION='participation-v2',finite=Number.isFinite,ts=Date.parse,DAY=86400000;
const profiles={
 nfl:{starterCount:22,metrics:{passAtt:['passing','att','attempts','passingAttempts','c/att'],rushAtt:['rushing','att','attempts','rushingAttempts','car'],targets:['receiving','tgts','targets'],snaps:['','snaps','offensiveSnaps','defensiveSnaps']},focus:'QB attempts, carries, targets, reported snaps'},
 ncaa:{starterCount:22,metrics:{passAtt:['passing','att','attempts','passingAttempts','c/att'],rushAtt:['rushing','att','attempts','rushingAttempts','car'],targets:['receiving','tgts','targets'],snaps:['','snaps','offensiveSnaps','defensiveSnaps']},focus:'QB attempts, carries, targets, reported snaps'},
 nba:{starterCount:5,metrics:{minutes:['','min','minutes','minutesPlayed'],fga:['','fga','fieldGoalsAttempted','fg','fgmfga','fieldGoalsMadeFieldGoalsAttempted'],fta:['','fta','freeThrowsAttempted','ft','ftmfta','freeThrowsMadeFreeThrowsAttempted']},focus:'Minutes, rotation, shot and free-throw attempts'},
 ncaab:{starterCount:5,metrics:{minutes:['','min','minutes','minutesPlayed'],fga:['','fga','fieldGoalsAttempted','fg','fgmfga','fieldGoalsMadeFieldGoalsAttempted'],fta:['','fta','freeThrowsAttempted','ft','ftmfta','freeThrowsMadeFreeThrowsAttempted']},focus:'Minutes, rotation, shot and free-throw attempts'},
 soccer:{starterCount:11,metrics:{minutes:['','min','minutes','minutesPlayed'],shots:['','sh','shots','totalShots']},focus:'Starting XI, substitutions, minutes and shots'},
 nhl:{starterCount:6,metrics:{toi:['','toi','timeOnIce','time on ice'],shots:['','s','sog','shots','shotsOnGoal'],saves:['','sv','saves']},focus:'Time on ice, shots, goalie saves and reported starters'},
 mlb:{starterCount:9,metrics:{atBats:['batting','ab','atBats'],pitches:['pitching','pc','pitches','pitchCount','pitchesThrown','pc-st']},focus:'Batting order, at-bats, pitcher usage and reported starters'},
 tennis:{starterCount:null,metrics:{sets:['','sets']},focus:'Recent matches, rest, completed sets, surface'},
 ufc:{starterCount:null,metrics:{seconds:['','seconds']},focus:'Recent bouts, rest, recorded fight duration'}
};
const sport=s=>String(s).split(':')[0],profile=s=>profiles[sport(s)],norm=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]/g,''),id=x=>String(x?.athlete?.id||x?.player?.id||'');
function number(v,metric,label){if(v===null||v===undefined||v===''||typeof v==='boolean')return null;const s=String(v).trim(),clock=s.match(/^(\d+):(\d{2})$/);if(clock&&['minutes','toi'].includes(metric)&&+clock[2]<60)return +clock[1]+ +clock[2]/60;
 const pair=s.match(/^(\d+)[/-](\d+)$/);if(pair&&['passAtt','fga','fta','pitches'].includes(metric)){if(metric==='pitches'&&norm(label)==='pcst')return +pair[1];if(+pair[1]>+pair[2])return null;return +pair[2]}
 return /^\d+(?:\.\d+)?$/.test(s)&&finite(+s)?+s:null}
function values(scope,group,row){const out={},p=profile(scope);if(!p)return out;const category=norm(group.name||group.type||group.displayName),labels=group.keys||group.names||group.labels||[],raw=row.stats||row.statistics||[];
 for(const [metric,[kind,...aliases]] of Object.entries(p.metrics)){if(kind&&!category.includes(norm(kind)))continue;const i=labels.findIndex((k,i)=>aliases.some(a=>[k,group.labels?.[i],group.keys?.[i]].some(v=>norm(v)===norm(a))));let val=null;if(i>=0&&Array.isArray(raw))val=number(raw[i],metric,labels[i]);else if(Array.isArray(raw)&&raw.some(x=>x&&typeof x==='object')){const q=raw.find(x=>aliases.some(a=>[x.name,x.abbreviation,x.label].some(k=>norm(k)===norm(a))));if(q)val=number(q.displayValue??q.value,metric,q.name)}
 if(finite(val)&&val>=0)out[metric]=val}return out}
function players(scope,summary,teamId){const rows=new Map(),conflicts=new Set(),put=(x,stats={},starter=null)=>{const k=id(x);if(!k||x.didNotPlay===true||x.dnp===true||x.active===false||/did not play|dnp|inactive/i.test(String(x.status||'')))return;const old=rows.get(k)||{id:k,name:x.athlete?.displayName||x.player?.displayName||k,starter:null,metrics:{}};if(starter!==null){if(old.starter!==null&&old.starter!==starter)conflicts.add(k+'|starter');else old.starter=starter}for(const [m,v] of Object.entries(stats)){if(finite(old.metrics[m])&&old.metrics[m]!==v)conflicts.add(k+'|'+m);else old.metrics[m]=v}rows.set(k,old)};
 for(const team of summary.boxscore?.players||[])if(String(team.team?.id)===teamId)for(const group of team.statistics||[])for(const x of group.athletes||[])put(x,values(scope,group,x),typeof x.starter==='boolean'?x.starter:null);
 for(const team of summary.rosters||[])if(String(team.team?.id)===teamId)for(const x of team.roster||[]){const stats=values(scope,{name:'',keys:[]},x);if(sport(scope)==='soccer'&&x.starter!==true&&x.subbedIn!==true&&x.substituteIn!==true&&!(stats.minutes>0)&&!(stats.shots>0))continue;put(x,stats,typeof x.starter==='boolean'?x.starter:null)}
 for(const c of conflicts){const [k,m]=c.split('|');if(m==='starter')rows.get(k).starter=null;else delete rows.get(k).metrics[m]}
 return [...rows.values()].filter(x=>{const sp=sport(scope);if(['nba','ncaab'].includes(sp)&&!(x.metrics.minutes>0))return false;if(sp==='soccer'&&x.starter!==true&&!(x.metrics.minutes>0)&&!(x.metrics.shots>0))return false;return Object.keys(x.metrics).length||x.starter===true})}
function historical(g,summary,now){const c=T.identity(g,summary,true),p=profile(g.scope),pair=T.sides(g);if(!c||!p||!pair||ts(g.kickoff)>=now||!finite(now)||p.starterCount===null)return null;
 const sides=Object.fromEntries(['away','home'].map(side=>{const teamId=pair[side].id,list=players(g.scope,summary,teamId);return [side,{teamId,players:list,starters:list.filter(x=>x.starter===true).map(x=>x.id),lineupComplete:list.filter(x=>x.starter===true).length===p.starterCount}]}));
 // A duplicated athlete cannot supply minutes or a confirmed start for either side.
 const overlap=new Set(sides.away.players.filter(a=>sides.home.players.some(h=>h.id===a.id)).map(x=>x.id));
 if(overlap.size)for(const side of Object.values(sides)){
  side.players=side.players.filter(x=>!overlap.has(x.id));
  side.starters=side.starters.filter(id=>!overlap.has(id));side.lineupComplete=false;
 }
 if(Object.values(sides).every(x=>!x.players.length))return null;return {schemaVersion:1,version:VERSION,revision:REVISION,id:g.scope+'|'+g.gameId+'|'+g.kickoff+'|'+REVISION,scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,sides,observedAt:new Date(now).toISOString(),source:T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(g.eventId||g.gameId)}}
function prior(g,history,now){const pair=T.sides(g),cut=Math.min(now,ts(g.kickoff)),seen=new Set(),out={away:[],home:[]};if(!pair||!finite(cut))return out;const rows=(history||[]).filter(x=>x.version===VERSION&&x.revision===REVISION&&x.scope===g.scope&&x.gameId!==g.gameId&&ts(x.kickoff)<ts(x.observedAt)&&ts(x.observedAt)<cut&&x.source===T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(x.gameId)&&!seen.has(x.id)&&(seen.add(x.id),true)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff));
 for(const side of ['away','home'])out[side]=rows.flatMap(x=>Object.values(x.sides||{}).filter(y=>y.teamId===pair[side].id).map(y=>({...y,gameId:x.gameId,kickoff:x.kickoff}))).slice(0,8);return out}
function expectations(g,history,personnel,now,supplement={}){const p=profile(g.scope),pair=T.sides(g),h=prior(g,history,now);for(const side of ['away','home']){const m=new Map(h[side].map(x=>[x.gameId,x]));for(const x of supplement[side]||[]){
 if(!pair||!x?.gameId||String(x.gameId)===String(g.gameId)||String(x.teamId)!==String(pair[side].id)||
    !finite(ts(x.kickoff))||ts(x.kickoff)>=Math.min(now,ts(g.kickoff))||!Array.isArray(x.players))continue;
 const a=m.get(x.gameId);if(a&&ts(a.kickoff)!==ts(x.kickoff))continue;if(!a)m.set(x.gameId,x);else{const players=new Map(a.players.map(p=>[p.id,p]));for(const p of x.players){const old=players.get(p.id);players.set(p.id,old?{...old,metrics:{...p.metrics,...old.metrics}}:p)}m.set(x.gameId,{...a,players:[...players.values()]})}}h[side]=[...m.values()].sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,12)}if(!p||!pair||p.starterCount===null)return [];
 const out=[];for(const side of ['away','home']){const rows=h[side],v=personnel?.sides?.[side]||{},reported=new Set((v.reportedStarters||[]).map(x=>String(x.id))),flags=new Set((v.injuries||[]).filter(x=>/out|inactive|doubtful|questionable|suspend|limited|injured reserve/i.test(x.status)).map(x=>String(x.id)));
 const ids=[...new Set(rows.flatMap(x=>x.players.map(y=>y.id)))];for(const k of ids){if(flags.has(k))continue;const seen=rows.map(x=>x.players.find(y=>y.id===k)).filter(Boolean);if(seen.length<5||(!reported.has(k)&&!rows.slice(0,2).every(x=>x.players.some(y=>y.id===k))))continue;
 for(const m of Object.keys(p.metrics)){const a=seen.map(x=>x.metrics[m]).filter(finite).slice(0,5);if(a.length<5)continue;const base=a.reduce((n,x)=>n+x,0)/5,recent=a.slice(0,3).reduce((n,x)=>n+x,0)/3;if(base<=0)continue;const candidate=Math.max(base*.95,Math.min(base*1.05,.5*base+.5*recent));out.push({teamId:pair[side].id,playerId:k,name:seen[0].name,metric:m,baseline:base,candidate,n:5,last3:recent,role:reported.has(k)?'source-reported starter':'recent participant; upcoming role unconfirmed',recentStarts:seen.slice(0,5).filter(x=>x.starter===true).length})}}
 }return out.sort((a,b)=>a.teamId.localeCompare(b.teamId)||a.playerId.localeCompare(b.playerId)||a.metric.localeCompare(b.metric))}
// Shared role policy: exact same candidate used during learning and deployment.
// Only the independently frozen, forward-qualified policy may change a new
// pregame workload forecast. Older snapshots never acquire a newer policy.
const ROLE_VERSION='role-workload-cohort-v1';
function roleCandidate(p){
 if(p?.n!==5||!finite(p.baseline)||p.baseline<=0||!finite(p.last3)||p.last3<0)return null;
 const earlier=(p.baseline*5-p.last3*3)/2;
 if(!(earlier>0))return null;
 const ratio=p.last3/earlier,trend=ratio>=1.25?'expanding':ratio<=.8?'declining':null;
 if(!trend)return null;
 return {trend,mean:Math.min(p.baseline*1.25,Math.max(p.baseline*.75,p.last3))};
}
function rolePass(m,min){
 return Number.isSafeInteger(m?.games)&&m.games>=min&&Number.isSafeInteger(m.observations)&&m.observations>=Math.max(50,m.games)&&
  [m.baselineError,m.incumbentError,m.candidateError].every(v=>finite(v)&&v>=0)&&m.baselineError>0&&m.incumbentError>0&&
  [m.gainOverBaseline,m.gainOverIncumbent].every(v=>finite(v)&&v>=.05&&v<=1)&&
  Math.abs(m.gainOverBaseline-(m.baselineError-m.candidateError)/m.baselineError)<1e-8&&
  Math.abs(m.gainOverIncumbent-(m.incumbentError-m.candidateError)/m.incumbentError)<1e-8;
}
function roleForecast(scope,p,report,capturedAt,kickoff){
 const at=ts(report?.generatedAt),capture=typeof capturedAt==='number'?capturedAt:ts(capturedAt),kick=ts(kickoff);
 if(!finite(at)||!finite(capture)||!finite(kick)||at>capture||capture>=kick||capture-at>72*3600000||report?.version!==VERSION||report.revision!==REVISION||!profile(scope)?.metrics?.[p?.metric]||
  !p?.playerId||!p.teamId||report.roleCohorts?.version!==ROLE_VERSION||!finite(p.candidate)||p.baseline<=0||Math.abs(p.candidate/p.baseline-1)>.0500001)return null;
 const q=roleCandidate(p);if(!q)return null;
 const key=[scope,p.metric,q.trend].join('|'),v=report.roleCohorts.policies?.[key],frozen=ts(v?.frozenAt),qualified=ts(v?.qualifiedAt);
 if(v?.version!==ROLE_VERSION||v.state!=='advisory-qualified'||!finite(frozen)||!finite(qualified)||frozen>=qualified||qualified>at||
  !rolePass(v.train,30)||!rolePass(v.holdout,20)||!rolePass(v.forward,30))return null;
 return {policy:ROLE_VERSION,scope,metric:p.metric,trend:q.trend,expected:q.mean,qualifiedAt:v.qualifiedAt,reportAt:report.generatedAt};
}
function boundRoleForecast(scope,p,capturedAt){
 const q=roleCandidate(p),v=p?.roleForecast,at=ts(capturedAt),reportAt=ts(v?.reportAt),qualified=ts(v?.qualifiedAt);
 return !!(q&&v?.policy===ROLE_VERSION&&v.scope===scope&&v.metric===p.metric&&v.trend===q.trend&&finite(v.expected)&&Math.abs(v.expected-q.mean)<1e-9&&finite(at)&&finite(reportAt)&&finite(qualified)&&qualified<=reportAt&&reportAt<=at&&at-reportAt<=72*3600000);
}
function individualContext(g,rows,now){const pair=T.sides(g),cut=Math.min(now,ts(g.kickoff));if(!pair||!finite(cut)||!['tennis','ufc'].includes(sport(g.scope)))return null;const out={};for(const side of ['away','home']){const id=pair[side].id,seen=new Set(),list=(rows||[]).filter(x=>x.ids?.includes(id)&&finite(x.start)&&x.start+2*DAY<cut&&finite(ts(x.observedAt))&&ts(x.observedAt)<cut&&!seen.has(x.id)&&(seen.add(x.id),true)).sort((a,b)=>b.start-a.start).slice(0,5);out[side]={recent:list.length,restDays:list.length?(ts(g.kickoff)-list[0].start)/DAY:null,wins:list.filter(x=>x.outcome===String(x.ids.indexOf(id))).length,source:'Identity-matched completed competition archive'}}return out}
function grade(capture,final,now){if(!capture||!final||!finite(now)||!finite(ts(capture.capturedAt))||!finite(ts(final.observedAt))||!final.sides?.away||!final.sides?.home||capture.scope!==final.scope||capture.gameId!==final.gameId||ts(capture.kickoff)!==ts(final.kickoff)||ts(capture.capturedAt)>=ts(capture.kickoff)||ts(final.observedAt)<=ts(final.kickoff)||ts(final.observedAt)>now||!T.sides(capture)||Object.entries(final.sides).some(([side,x])=>T.sides(capture)[side]?.id!==x.teamId))return null;
 const metrics=[];for(const p of capture.expectations||[]){const team=Object.values(final.sides).find(x=>x.teamId===p.teamId),actual=team?.players.find(x=>x.id===p.playerId)?.metrics[p.metric];if(!finite(actual)||!finite(p.baseline)||p.baseline<=0||!finite(p.candidate)||Math.abs(p.candidate/p.baseline-1)>.0500001)continue;metrics.push({playerId:p.playerId,teamId:p.teamId,metric:p.metric,actual,baseline:p.baseline,candidate:p.candidate,baseError:Math.abs(actual-p.baseline)/p.baseline,candidateError:Math.abs(actual-p.candidate)/p.baseline,...(boundRoleForecast(capture.scope,p,capture.capturedAt)?{roleForecastError:Math.abs(actual-p.roleForecast.expected)/p.baseline}: {})})}
 const lineup=[];for(const side of ['away','home']){const a=capture.lineups?.[side],b=final.sides[side];if(a?.complete===true&&b?.lineupComplete===true&&a.ids?.length===profile(capture.scope).starterCount&&new Set(a.ids).size===a.ids.length)lineup.push({side,reported:a.ids.length,matched:a.ids.filter(x=>b.starters.includes(x)).length})}
 return {id:capture.id,scope:capture.scope,gameId:capture.gameId,kickoff:capture.kickoff,capturedAt:capture.capturedAt,observedAt:final.observedAt,metrics,lineup,source:final.source}}
const api={VERSION,REVISION,profiles,profile,number,values,players,historical,prior,expectations,individualContext,grade,ROLE_VERSION,roleCandidate,roleForecast,boundRoleForecast};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyWorkload=api;
})(typeof window!=='undefined'?window:globalThis);
