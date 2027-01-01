/* Currentscy Picks — NBA / NCAA basketball evidence-based player selection.
 * Pure model: no fabricated lines, prices, matchup assignments or calibrated probabilities.
 * Notes: ESPN team history identifies past opponents, not individual defender coverage.
 * The offline quote matcher is never used in player selection.
 */
(function(root){
'use strict';
const I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('../ai-core/player-intelligence-v647.js'):null);
const SERIES={pts:'KXNBAPTS',reb:'KXNBAREB',ast:'KXNBAAST',threes:'KXNBA3PT',pra:'KXNBAPRA'};
const LABELS={pts:'points',reb:'rebounds',ast:'assists',threes:'threes',pra:'pts + reb + ast'};
const NBA_SCRIPT_LINES={pts:[1,2,3,4,40,45,50,55,60],reb:[1,14,16,18,20,22],ast:[1,14,16,18,20],threes:[6,7,8,9,10,12],pra:[5,45,50,55,60,65,70,75]};
const LINES={
 nba:{pts:[5,10,15,20,25,30,35],reb:[2,4,6,8,10,12],ast:[2,4,6,8,10,12],threes:[1,2,3,4,5],pra:[10,15,20,25,30,35,40]},
 ncaab:{pts:[5,10,15,20,25,30],reb:[2,4,6,8,10],ast:[2,4,6,8,10],threes:[1,2,3,4],pra:[10,15,20,25,30]}
};
function clean(s){return String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function compact(s){return clean(s).replace(/\s/g,'')}
function numeric(raw){
 if(typeof raw!=='string'&&typeof raw!=='number')return null;
 const str=String(raw).trim().replace(/,/g,'');
 if(!/^-?\d+(?:\.\d+)?$/.test(str))return null;
 const n=Number(str);return Number.isFinite(n)?n:null;
}
function timeMinutes(value){
 const str=String(value??'');
 if(/^\d{1,2}:\d\d$/.test(str)){const [m,s]=str.split(':').map(Number);return s<60?m+s/60:null}
 return numeric(value);
}
function parseBox(payload,teamId){
 const sides=(payload?.boxscore?.players||[]).filter(x=>String(x.team?.id)===String(teamId)),side=sides.length===1?sides[0]:null;
 if(!side)return [];
 const athletes=new Map(),otherIds=new Set((payload?.boxscore?.players||[]).filter(x=>String(x.team?.id)!==String(teamId)).flatMap(x=>(x.statistics||[]).flatMap(g=>(g.athletes||[]).filter(r=>r.didNotPlay!==true&&r.dnp!==true&&r.inactive!==true).map(r=>String(r.athlete?.id||'')))));
 for(const group of side.statistics||[]){
  const cols=group.labels||group.keys||[],keys=group.keys||[];
  for(const entry of group.athletes||[]){
   const person=entry.athlete||{};
   if(!person.id||!person.displayName||!Array.isArray(entry.stats))continue;
   if(entry.didNotPlay===true||entry.dnp===true||entry.inactive===true||otherIds.has(String(person.id)))continue;
   const id=String(person.id);
   const p=athletes.get(id)||{id,name:person.displayName,
    position:person.position?.abbreviation||'',stats:{},conflicts:new Set()};
   if(clean(p.name)!==clean(person.displayName))p.identityConflict=true;
   if(p.position&&person.position?.abbreviation&&p.position!==person.position.abbreviation)p.positionConflict=true;
   const set=(key,value)=>{if(p.conflicts.has(key))return;if(Object.hasOwn(p.stats,key)&&p.stats[key]!==value){p.conflicts.add(key);delete p.stats[key]}else p.stats[key]=value};
   const starter=typeof entry.starter==='boolean'?entry.starter:/^starters?$/i.test(group.name||group.displayName||'')?true:/^bench$/i.test(group.name||group.displayName||'')?false:null;if(starter!==null){if(p.stats.started!==undefined&&p.stats.started!==starter){delete p.stats.started;p.starterConflict=true}else if(!p.starterConflict)p.stats.started=starter}
   entry.stats.forEach((value,i)=>{
    const k=compact(keys[i]||cols[i]||''),alt=compact(cols[i]||'');
    const keysFor=[k,alt];
    const has=(...words)=>words.some(x=>keysFor.includes(x));
    const n=numeric(value);
    if(has('min','minutes','minutesplayed')){const m=timeMinutes(value);if(m!==null)set('minutes',m)}
    if(has('pts','points','pointsscored')&&n!==null)set('pts',n);
    if(has('reb','treb','rebs','rebounds','totalrebounds')&&n!==null)set('reb',n);
    if(has('ast','assists')&&n!==null)set('ast',n);
    for(const [labels,key] of [[['fg','fgmfga','fieldgoalsmadefieldgoalsattempted','fieldgoals'],'fga'],[['ft','ftmfta','freethrows'],'fta'],[['3pt','3pm3pa','threepointfieldgoals','threepointfieldgoalsmade'],'threeAtt']]){if(has(...labels)){const pair=/^(\d+)\s*[-/]\s*(\d+)$/.exec(String(value));if(pair)set(key,Number(pair[2]))}}
    if(has('fga','fieldgoalsattempted')&&n!==null)set('fga',n);
    if(has('fta','freethrowsattempted')&&n!==null)set('fta',n);
    if(has('3pa','threepointfieldgoalsattempted')&&n!==null)set('threeAtt',n);
    if(has('to','tov','turnovers')&&Number.isSafeInteger(n)&&n>=0)set('turnovers',n);
    if(has('stl','steals')&&n!==null)set('stl',n);
    if(has('blk','blocks')&&n!==null)set('blk',n);
    if(has('3pt','3pm','3p','3ptfg','threepointfieldgoals','threepointfieldgoalsmade')){
     const str=String(value);
     const made=/^(\d+)\s*-\s*\d+$/.exec(str);
     if(made)set('threes',Number(made[1]));
     else if(n!==null)set('threes',n);
    }
   });
   athletes.set(id,p);
  }
 }
 return [...athletes.values()].filter(p=>!p.identityConflict).map(({conflicts,positionConflict,starterConflict,identityConflict,...p})=>({...p,position:positionConflict?'':p.position})).filter(p=>Number.isFinite(p.stats.pts)||Number.isFinite(p.stats.minutes));
}
function parseInjuries(payload,teamId){
 const groups=Array.isArray(payload?.injuries)?payload.injuries:[];
 const sides=groups.filter(x=>String(x.team?.id)===String(teamId)&&Array.isArray(x.injuries));
 return sides.flatMap(x=>x.injuries).map(p=>({
  id:String(p.athlete?.id||''),
  name:p.athlete?.displayName||'',
  status:String(typeof p.status==='object'?(p.status.description||p.status.name||p.status.displayName||p.status.type?.description||''):(p.status||p.type?.description||p.details?.detail||''))
 })).filter(p=>p.name);
}
function unavailable(s){return /\b(out|inactive|injured reserve|ir|suspended|ruled out|will not play|doubtful)\b/i.test(String(s||''))}
function questionable(s){return /\b(questionable|game.time.decision|game time decision)\b/i.test(String(s||''))}
function wilson(hits,n){const stats=typeof module!=='undefined'&&module.exports?require('../ai-core/evidence.js'):root.CurrentscyEvidence;return stats.wilson(hits,n);}
function ptDay(value){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',
  year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
 const get=x=>parts.find(p=>p.type===x)?.value||'';
 return get('year')+get('month')+get('day');
}
function marketDate(value){
 const date=ptDay(value);
 return date.slice(2,4)+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][Number(date.slice(4,6))-1]+date.slice(6,8);
}
function bestMarket(candidate,markets){
 if(candidate.sport!=='nba')return null;
 const series=SERIES[candidate.metric];
 if(!series||!Array.isArray(markets))return null;
 const when=marketDate(candidate.date);
 const a=compact(candidate.awayAbbr),h=compact(candidate.homeAbbr);
 if(!a||!h||a.length>4||h.length>4)return null;
 const exactFixture=new Set([a+h,h+a]);
 const athlete=compact(candidate.name);
 const eligible=markets.filter(m=>{
  if(m.status!=='active'&&m.status!=='open')return false;
  if(!String(m.ticker||'').startsWith(series+'-'+when))return false;
  const event=String(m.event_ticker||m.ticker||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(![...exactFixture].some(ab=>event.includes((when+ab).toLowerCase())))return false;
  // The full player identity is checked in the market's subtitle; a surname-only
  // ticker is never sufficient to match two athletes with the same surname.
  const subtitle=compact(m.yes_sub_title||m.subtitle||'');
  if(!athlete||!subtitle.includes(athlete))return false;
  const descr=String(m.yes_sub_title||m.subtitle||'');
  if(!new RegExp('(?:^|[^0-9])'+candidate.line+'\\s*\\+').test(descr))return false;
  return true;
 });
 if(eligible.length!==1)return null;
 const market=eligible[0];
 const yes=Number(market.yes_ask_dollars),no=Number(market.no_ask_dollars);
 const ask=candidate.direction==='over'?yes:no;
 if(!(ask>0&&ask<1))return null;
 return {ticker:String(market.ticker),side:candidate.direction==='over'?'YES':'NO',
  ask,updatedAt:market.updated_time||null,series,
  historicalGap:candidate.rate-ask}; // empirical gap, NOT proven expected value
}
// Only pre-capture history; identical observations count once, conflicting
// records are quarantined. The date/opponent fallback supports legacy logs
// without event IDs, but never fabricates additional appearances.
function historicalGames(team,fixture,now){
 return I?.cleanTeamGames(team,fixture,now,{requireLegacyOpponent:true})||[];
}
// Returning regulars are identified from complete, exact rotation boxes plus
// checked current personnel. A missing/incomplete box never proves absence.
// Only players with measured workload contrasts are conditioned; no minutes
// or shot attempts are redistributed by assumption.
function returningRotation(games,reports,playerId,minGames){
 const complete=games.slice(0,12).filter(g=>{
  const ps=g.players||[],ms=ps.map(p=>p.stats?.minutes),total=ms.reduce((a,b)=>a+b,0);
  return g.gameId&&ps.length>=8&&new Set(ps.map(p=>String(p.id))).size===ps.length&&ms.every(x=>Number.isFinite(x)&&x>=0)&&total>=238&&Math.abs(total-240-25*Math.round((total-240)/25))<=2;
 });
 const ids=new Set(complete.flatMap(g=>g.players.filter(p=>p.stats.minutes>=20).map(p=>String(p.id))));
 const athlete=(g,id)=>g.players.find(p=>String(p.id)===id&&p.stats.minutes>0);
 const mean=(rows,k)=>{const v=rows.map(x=>x.stats[k]).filter(Number.isFinite);return v.length===rows.length&&v.length?v.reduce((a,b)=>a+b,0)/v.length:null};
 const returns=[];
 for(const id of ids){
  if(id===String(playerId))continue;
  const present=complete.filter(g=>athlete(g,id)),absent=complete.filter(g=>!athlete(g,id));
  if(present.length<3||absent.length<3||mean(present.map(g=>athlete(g,id)),'minutes')<20)continue;
  const status=reports.filter(r=>String(r.id||'')===id).map(r=>String(r.status||'').trim());
  if(status.some(unavailable))continue;
  const explicit=status.length>0&&status.every(x=>/^(available|active|cleared|full participant)$/i.test(x));
  const recentlyReturned=complete.length>0&&complete[0]===games[0]&&!!athlete(complete[0],id)&&complete.slice(1,5).filter(g=>!athlete(g,id)).length>=2;
  const uncertain=status.some(x=>questionable(x)||/limited|minute restriction|did not practice|probable/i.test(x));
  if(!explicit&&!recentlyReturned&&!uncertain)continue;
  const withRows=present.map(g=>athlete(g,String(playerId))).filter(Boolean),withoutRows=absent.map(g=>athlete(g,String(playerId))).filter(Boolean);
  if(withRows.length<2||withoutRows.length<3)continue;
  const contrasts=['minutes','fga','threeAtt','fta'].flatMap(k=>{const w=mean(withRows,k),wo=mean(withoutRows,k);return w!==null&&wo!==null&&Math.abs(w-wo)>=(k==='minutes'?4:k==='fga'?3:2)?[{metric:k,with:w,without:wo}]:[]});
  if(contrasts.length)returns.push({id,uncertain,contrasts,withGameIds:present.map(g=>String(g.gameId))});
 }
 if(!returns.length)return null;
 const idsMatched=complete.filter(g=>returns.every(r=>r.withGameIds.includes(String(g.gameId)))&&athlete(g,String(playerId))).map(g=>String(g.gameId));
 return {blocked:returns.some(r=>r.uncertain)||idsMatched.length<minGames,ids:idsMatched,returnedIds:returns.map(r=>r.id),contrasts:returns.map(({id,contrasts})=>({id,contrasts})),scope:'Observed complete rotations with returned regular teammates; no inferred workload redistribution'};
}
function select({sport,fixtures,teams,injuries={},max=10,now=Date.now(),matchupOnly=false,scriptLadder=false,injuryChecked={}}){
 // NCAA player analysis is box-score-only: no Kalshi over/under recommendations.
 if(sport==='ncaab')return {picks:[],qualified:0,mode:'college-player-statistics-only'};
 if(!LINES[sport])return {picks:[],qualified:0};
 const positional=root.CurrentscyMatchupHistory||(typeof require==='function'?require('./matchup-history.js'):null);
 const pool=[],minGames=sport==='nba'?(matchupOnly?7:8):7;
 for(const fixture of fixtures||[]){
  if(!Number.isFinite(Date.parse(fixture.date))||Date.parse(fixture.date)<=now)continue;
  if(matchupOnly&&injuryChecked[fixture.id]!==true)continue;
  const history=new Map([...teams].map(([id,t])=>[String(id),historicalGames(t,fixture,now)])),baselineByMetric=new Map();
  for(const side of [{id:fixture.awayId,opponentId:fixture.homeId},{id:fixture.homeId,opponentId:fixture.awayId}]){
   const team=teams.get(String(side.id));
   if(!team?.games?.length)continue;
   const map=new Map();
   for(const game of (history.get(String(side.id))||[]).slice(0,12)){
    for(const a of game.players||[]){
     if(!a.id||!a.name)continue;
     let p=map.get(a.id);
     if(!p){p={id:a.id,name:a.name,position:a.position,logs:[]};map.set(a.id,p)}
     p.logs.push({date:game.date,gameId:game.gameId,opponentId:String(game.opponentId||''),...a.stats});
    }
   }
   // Confirm only exact, team-scoped absences of previously regular teammates.
   // Do not allocate their opportunities without observed replacement evidence.
   const reportsForTeam=(injuries[String(fixture.id)]||[]).filter(x=>x.id&&String(x.teamId||'')===String(side.id));
   const missingRegulars=injuryChecked[fixture.id]===true?[...map.values()].filter(a=>{
    const reports=reportsForTeam.filter(x=>String(x.id)===String(a.id));
    const minutes=a.logs.slice(0,10).map(x=>x.minutes).filter(Number.isFinite);
    return reports.length&&reports.every(r=>/^(?:out|inactive|suspended|ruled out|not active)$/i.test(String(r.status||'').trim()))&&minutes.length>=8&&minutes.reduce((x,y)=>x+y,0)/minutes.length>=20;
   }).map(a=>String(a.id)):[];
   for(const p of map.values()){
    const rotation=sport==='nba'&&injuryChecked[fixture.id]===true?returningRotation(history.get(String(side.id))||[],reportsForTeam,p.id,8):null;
    if(rotation?.blocked)continue;
    const logs=p.logs.filter(x=>(!rotation||rotation.ids.includes(String(x.gameId)))&&Number.isFinite(x.pts)&&(!Number.isFinite(x.minutes)||x.minutes>0)).slice(0,10);
    if(logs.length<(rotation?Math.max(8,minGames):minGames))continue;
    if(now-Date.parse(logs[0].date)>35*86400000)continue;
    const reports=(injuries[String(fixture.id)]||[]).filter(x=>String(x.teamId||side.id)===String(side.id)),
      exact=reports.filter(x=>x.id&&String(x.id)===String(p.id)),
      matches=exact.length?exact:reports.filter(x=>!x.id&&clean(x.name)===clean(p.name)),
      reported=matches[0];
    if(matches.some(x=>unavailable(x.status))||matches.length>1&&matches.some(x=>x.status!==reported.status))continue;
    const flagged=reported&&questionable(reported.status);
    if(matchupOnly&&(flagged||/limited|did not practice|game.time.decision/i.test(reported?.status||'')))continue;
    const minutes=logs.map(l=>l.minutes).filter(Number.isFinite);
    const observedReplacements=missingRegulars.flatMap(id=>{
     const withTeammate=[],withoutTeammate=[];
     for(const g of (history.get(String(side.id))||[]).slice(0,12)){
      const players=g.players||[],minutes=players.map(x=>x.stats?.minutes),total=minutes.reduce((a,b)=>a+b,0),athlete=players.filter(x=>String(x.id)===String(p.id)),mate=players.filter(x=>String(x.id)===id);
      // Only complete rotation boxes: 240 regulation player-minutes plus 25 per OT.
      if(!g.gameId||new Set(players.map(x=>String(x.id))).size!==players.length||players.length<8||minutes.some(x=>!Number.isFinite(x)||x<0)||total<238||Math.abs((total-240)-25*Math.round((total-240)/25))>2||athlete.length!==1||athlete[0].stats.minutes<=0||mate.length>1)continue;
      (mate[0]?.stats.minutes>0?withTeammate:withoutTeammate).push({gameId:g.gameId,minutes:athlete[0].stats.minutes});
     }
     if(withTeammate.length<3||withoutTeammate.length<3)return [];
     const avg=x=>x.reduce((n,r)=>n+r.minutes,0)/x.length;
     return [{absentId:id,withMinutes:avg(withTeammate),withoutMinutes:avg(withoutTeammate),withGames:withTeammate.map(x=>x.gameId),withoutGames:withoutTeammate.map(x=>x.gameId),scope:'Complete rotation boxes; participation difference, not inferred cause or guaranteed replacement volume'}]
    });
    const roleBase=I?.roleProfile({sport,playerId:p.id,teamId:side.id,gameId:fixture.id,kickoff:fixture.date,now,position:p.position,metric:'minutes',rows:logs,secondary:['fga','threeAtt','fta'],personnel:missingRegulars.length||rotation?{changed:true,absentIds:missingRegulars,replacements:observedReplacements,...(rotation?{returningRotation:rotation}:{}),scope:'verified personnel changes; only observed historical participation contrasts, no guaranteed redistribution'}:null})||{policy:'matched-workload-role-v1',metric:'minutes',trend:'insufficient evidence',stable:false};
    const benchOnly=minutes.length>=5&&minutes.reduce((a,b)=>a+b,0)/minutes.length<(sport==='nba'?14:12);
    if(benchOnly&&!(matchupOnly&&sport==='nba'&&scriptLadder&&roleBase.stable))continue;
    for(const metric of Object.keys(LINES[sport])){
     // Shot-attempt changes are relevant to scoring, not necessarily rebounds.
     const opportunity=metric==='threes'?'threeAtt':metric==='pts'||metric==='pra'?'fga':null,trend=opportunity?roleBase.trends?.[opportunity]:null;
     const roleEvidence={...roleBase,stable:roleBase.trend==='stable'&&!roleBase.lineup?.changed&&!roleBase.personnel?.changed&&(!trend||trend.stable),changed:['expanding','declining'].includes(roleBase.trend)||!!roleBase.lineup?.changed||!!roleBase.personnel?.changed||['expanding','declining'].includes(trend?.trend)};
     const values=logs.map(g=>metric==='pra'?
       (Number.isFinite(g.pts)&&Number.isFinite(g.reb)&&Number.isFinite(g.ast)?g.pts+g.reb+g.ast:null):g[metric])
       .filter(Number.isFinite);
     if(values.length<(rotation?Math.max(8,minGames):minGames))continue;
     const avg=values.reduce((a,b)=>a+b,0)/values.length;
     const last5=values.slice(0,5);
     const margin=Number.isFinite(fixture.awayScore)&&Number.isFinite(fixture.homeScore)?(String(side.id)===String(fixture.homeId)?fixture.homeScore-fixture.awayScore:fixture.awayScore-fixture.homeScore):null;
     const tactical=roleEvidence.stable&&!flagged?positional?.basketballTactical(fixture,side,p,metric,history,now,injuries[String(fixture.id)]||[],injuryChecked[fixture.id]===true,sport):null;
     const applied=positional?.basketballAdjustments(tactical,{sport,gameId:fixture.id,date:fixture.date,playerId:p.id,teamId:side.id,opponentId:side.opponentId,metric,position:p.position,roleEvidence},now,margin);
     const binding={sport,gameId:fixture.id,date:fixture.date,playerId:p.id,teamId:side.id,opponentId:side.opponentId,metric,position:p.position,roleEvidence};
     const scenario=roleEvidence.stable&&!flagged?positional?.scenarioProfile(sport,fixture,side,p,metric,history,now,{verified:injuryChecked[fixture.id]===true,reports:(injuries[String(fixture.id)]||[]).filter(x=>!x.teamId||String(x.teamId)===String(side.id))}):null,scenarioEffect=positional?.scenarioAdjustments(scenario,binding,now);
     const bounds=LINES[sport][metric],baseLines=matchupOnly?Array.from({length:bounds[bounds.length-1]-bounds[0]+1},(_,i)=>bounds[0]+i):bounds,wide=matchupOnly&&sport==='nba'&&scriptLadder===true,lines=wide?[...new Set([...baseLines,...(NBA_SCRIPT_LINES[metric]||[])])]:baseLines;
     for(const line of lines){
      for(const direction of ['over','under']){
       const successes=values.filter(v=>direction==='over'?v>=line:v<line).length;
       const recentHit=last5.filter(v=>direction==='over'?v>=line:v<line).length;
       if(successes/values.length<(matchupOnly?.7:.8)||recentHit<(matchupOnly?3:4))continue;
       // Avoid trivial lines far from the observed production distribution.
       const oldRange=baseLines.includes(line)&&(direction==='over'?line>=Math.max(1,avg*(matchupOnly?.65:.76))&&line<=avg*1.12:line<=avg*(matchupOnly?1.4:1.27)+2&&line>=avg*.72);
       if(!oldRange&&!wide)continue;
       if(wide&&(!Number.isFinite(avg)||avg<=0||(direction==='over'?line>avg*1.12:line<avg*.72)))continue;
       const matches=logs.filter(l=>String(l.opponentId)===String(side.opponentId));
       const h2h=matches.length?matches.filter(l=>{
        const v=metric==='pra'?l.pts+l.reb+l.ast:l[metric];
        return Number.isFinite(v)&&(direction==='over'?v>=line:v<line)
       }).length:null;
       const strong=wilson(successes,values.length);
       const recent=recentHit/last5.length;
       // Small opponent team-defense adjustment only, NOT direct defender tracking.
       const allowed=Number(fixture.comparison?.[side.id===fixture.awayId?'homeAllowed':'awayAllowed']);
       const leagueBaseline=sport==='nba'?112:72;
       const defenseFactor=Number.isFinite(allowed)&&allowed>0
        ?Math.max(-.06,Math.min(.06,(allowed/leagueBaseline-1)*.16)):0;
       const tacticalFactor=(applied?.opponent??defenseFactor)+(scenarioEffect?.script??applied?.script??0)+(scenarioEffect?.secondary??0);
       const adjusted=(direction==='over'?1:-1)*tacticalFactor;
       const minutesMean=minutes.length>=5?minutes.reduce((a,b)=>a+b,0)/minutes.length:null;
       const usage=minutesMean===null?-.02:Math.min(.04,Math.max(-.04,(minutesMean-(sport==='nba'?26:26))*.004));
       const score=.65*strong+.22*recent+.10*(Math.min(1.4,avg/Math.max(1,line))/1.4)
        +adjusted+usage-(flagged?.18:0)+(!applied?.used.includes('player versus opponent per opportunity')&&matches.length>=2&&h2h===matches.length?.025:0)+(I?.roleImpact(roleEvidence,direction,opportunity)?.adjustment||0);
       const group=matchupOnly?positional?.position(p.position):null,opRows=group?(history.get(String(side.opponentId))||[]).filter(g=>Number.isFinite(g.allowed?.[group+':'+metric])).slice(0,10):[],opAllowed=opRows.length>=5?opRows.reduce((sum,g)=>sum+g.allowed[group+':'+metric],0)/opRows.length:null;
       const groupKey=group?group+':'+metric:null,baselineRows=groupKey?(baselineByMetric.has(groupKey)?baselineByMetric.get(groupKey):baselineByMetric.set(groupKey,[...history.values()].flatMap(t=>t.filter(g=>Number.isFinite(g.allowed?.[groupKey])).slice(0,10))).get(groupKey)):[],opBaseline=baselineRows.length>=5?baselineRows.reduce((sum,g)=>sum+g.allowed[groupKey],0)/baselineRows.length:null;
       const candidate={...(wide&&(!oldRange||benchOnly)?{scriptOnly:true}:{}),sport,gameId:String(fixture.id),date:fixture.date,
        teamId:String(side.id),opponentId:String(side.opponentId),
        team:team.name,opponent:teams.get(String(side.opponentId))?.name||'Opponent',
        awayAbbr:fixture.awayAbbr,homeAbbr:fixture.homeAbbr,
        playerId:p.id,name:p.name,position:p.position,...(roleEvidence?{roleEvidence}:{}),metric,direction,line,
        label:(direction==='over'?line+'+':'Under '+line)+' '+LABELS[metric],
        mean:avg,sample:values.length,hit:successes,rate:successes/values.length,
        recentHit,recentSample:last5.length,lowerBound:strong,
        h2hGames:matches.length,h2hHits:h2h,minutes:minutesMean,
        score,...(scenarioEffect?{tacticalScenario:scenario}:{}),...(applied?{basketballTactical:tactical}:{}),...(matchupOnly?{matchupOnly:true,modelEstimate:(successes+1)/(values.length+2),modelCalibrated:false,opponentPosition:group,opponentAllowed:opAllowed,opponentGames:opRows.length,matchupInputs:{values,datedValues:logs.map(g=>({gameId:g.gameId,date:g.date,workload:g.minutes,value:metric==='pra'?(Number.isFinite(g.pts)&&Number.isFinite(g.reb)&&Number.isFinite(g.ast)?g.pts+g.reb+g.ast:null):g[metric]})).filter(r=>r.gameId&&Number.isFinite(r.value)).map(r=>({gameId:String(r.gameId),date:r.date,value:r.value,workload:r.workload})),workloads:minutes,opponentAllowed:opAllowed,opponentBaseline:opBaseline,opponentGames:opRows.length,roleChanged:roleEvidence.changed===true,margin,available:true}}:{}),questionable:!!flagged,availability:reported?.status||'Not confirmed',
        matchup:'Team defense and previous player-versus-opponent games; individual defender assignment unavailable'};
       candidate.market=null;
       if(!matchupOnly&&I){const x=I.analyze({sport,metric,line,direction,gameId:fixture.id,playerId:p.id,teamId:side.id,kickoff:fixture.date,now,rows:logs.map(g=>({gameId:g.gameId,date:g.date,workload:g.minutes,value:metric==='pra'&&['pts','reb','ast'].every(k=>Number.isFinite(g[k]))?g.pts+g.reb+g.ast:g[metric]})),availabilityVerified:injuryChecked[fixture.id]===true&&!flagged,roleStable:roleEvidence?.stable===true,contextMultiplier:scenarioEffect?1+(applied?.opponent??0)+(scenarioEffect.script??applied?.script??0)+(scenarioEffect.secondary??0):applied?1+(applied.opponent??0)+applied.script:null,scenarioMix:scenarioEffect?.mix,tacticalContext:!!scenarioEffect});if(x)candidate.intelligence=x;}
       pool.push(candidate);
      }
     }
    }
   }
  }
 }
 pool.sort((a,b)=>b.score-a.score||b.rate-a.rate||b.sample-a.sample);
 const selected=[],seenPlayers=new Set(),perGame=new Map(),perTeam=new Map(),gameCap=matchupOnly?4:Math.max(4,Math.ceil(max/Math.max(1,fixtures.length))),teamCap=matchupOnly?3:Math.max(3,Math.ceil(max/Math.max(1,fixtures.length*2)));
 for(const c of pool){
  if(c.scriptOnly)continue;
  const key=c.gameId+':'+c.playerId;
  if(seenPlayers.has(key)||(perGame.get(c.gameId)||0)>=gameCap||(perTeam.get(c.teamId)||0)>=teamCap)continue;
  selected.push(c);seenPlayers.add(key);
  perGame.set(c.gameId,(perGame.get(c.gameId)||0)+1);
  perTeam.set(c.teamId,(perTeam.get(c.teamId)||0)+1);
  if(selected.length>=Math.min(10,Math.max(1,max)))break;
 }
 return {picks:selected,pool,qualified:pool.length,eligibleTeams:teams.size,
  mode:'historical-hit-rate-and-matchup-ranking;not-calibrated'};
}
const api={SERIES,LABELS,LINES,numeric,parseBox,parseInjuries,unavailable,questionable,
 wilson,ptDay,marketDate,bestMarket,historicalGames,select};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.BasketballPicks=api;
})(typeof window!=='undefined'?window:globalThis);
