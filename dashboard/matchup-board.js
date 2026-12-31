/* Canonical archived matchup decisions: compact records, not raw player histories. */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse,norm=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
const P=()=>root.CurrentscyProductionForecast||(typeof require==='function'?require('../ai-core/production-forecast.js'):null);
function identity(g){return P().identity(g)}
// Separate descriptive milestones; never part of the conservative card or
// its probability cohort. Old immutable boards without this field remain valid.
function validHigherThresholds(b){
 if(b.higherThresholds===undefined)return true;
 if(!Array.isArray(b.legs))return false;
 const rows=b.higherThresholds,keys=new Set(),groups=new Set(),selected=new Set(b.legs.map(p=>p.key)),metrics=b.sport==='nfl'?['passYds','passCmp','rushYds','recYds','receptions']:['pts','reb','ast','threes','pra'];
 if(!['matchup-conservative-v1','matchup-conservative-v2','sharp-money-v1','sharp-money-v2'].includes(b.dynamicParlay?.policy)||!(b.sportsOnly===true||b.researchOnly===true)||!Array.isArray(rows)||rows.length>5)return false;
 return rows.every(p=>{if(!p)return false;const k=[b.gameId,p.playerId,p.metric,p.line,'over'].join(':'),group=p.playerId+'|'+p.metric,prior=b.legs.find(x=>x.playerId===p.playerId&&x.metric===p.metric&&x.direction==='over');
  if(!p.playerId||![b.awayId,b.homeId].includes(p.teamId)||!metrics.includes(p.metric)||p.direction!=='over'||p.key!==k||keys.has(k)||groups.has(group)||selected.has(k)||!Number.isInteger(p.line)||p.line<1||prior&&p.line<=prior.line||p.quote!==null||!Number.isInteger(p.sample)||p.sample<7||p.sample>10||!Number.isInteger(p.hit)||p.hit/p.sample<.3||p.hit>p.sample||!Number.isInteger(p.recentHit)||p.recentHit<2||p.recentHit>5||p.recentHit>p.hit||p.recentSample!==5||!Number.isInteger(p.adjustedHits)||p.adjustedHits/p.sample<.4||p.adjustedHits>p.sample||!finite(p.projectedMean)||p.projectedMean<.8*p.line||!finite(p.projectionScore)||p.projectionScore<0||p.projectionScore>1)return false;
  keys.add(k);groups.add(group);return true;
 });
}
// In-progress box scores can change. A target being met is not final grading.
function liveTargetStatus({closed,grade,actual,final,fresh,line,direction='over'}){
 if(!closed)return {status:'Pregame',cls:''};
 if(grade==='hit')return {status:'✓ HIT · Correct',cls:'hit'};
 if(grade==='miss')return {status:'✕ MISS · Incorrect',cls:'miss'};
 if(grade==='void')return {status:'Void',cls:'neutral'};
 if(final)return {status:finite(actual)?'Final stat · grade pending':'Final stat unavailable',cls:'neutral'};
 if(!fresh)return {status:'Awaiting live data',cls:'neutral'};
 if(direction==='over'&&finite(actual)&&finite(line)&&actual>=line)return {status:'Target reached · awaiting final results',cls:'hit'};
 if(direction==='under'&&finite(actual)&&finite(line)&&actual>=line)return {status:'Under threshold exceeded · awaiting final',cls:'neutral'};
 return {status:'In progress',cls:''};
}
function strictSelections(b){
 if(!validHigherThresholds(b))return false;
 if(b.scriptTiers!==undefined||b.scriptContext!==undefined){const S=root.CurrentscySharpMoneyV2||(typeof require==='function'?require('../ai-core/sharp-money-v2.js'):null),g={id:b.gameId,date:b.kickoff,competitors:[{homeAway:'away',team:{id:b.awayId}},{homeAway:'home',team:{id:b.homeId}}]};if(!S||b.scriptContext?.fixtureKey!==P().fixtureKey(b.sport,g)||b.scriptContext?.awayId!==b.awayId||b.scriptContext?.homeId!==b.homeId||!S.validScriptTiers(b.scriptTiers,b.scriptContext,ts(b.capturedAt)))return false;}
 if(b.selectionValidation!=='independent-selection-v1')return true; // legacy immutable boards
 const D=root.CurrentscyDynamicParlay||(typeof require==='function'?require('./dynamic-parlay.js'):null);
 if(b.dynamicParlay&&(!D||!D.valid(b.dynamicParlay,b.dynamicParlay.legCount===0&&b.legs.length<=1?[]:b.legs.map(p=>({...p,gameId:b.gameId,date:b.kickoff})))))return false;
 if(b.dynamicParlay?.policy==='sharp-money-v2'&&(b.dynamicParlay.capturedAt!==b.capturedAt||b.dynamicParlay.legCount!==b.legs.length))return false;
 const cap=ts(b.capturedAt),kick=ts(b.kickoff),keys=new Set(),tickers=new Set(),players=new Map(),audit=b.selectionAudit;
 if(!audit||audit.policy!=='independent-selection-v1'||audit.selected!==b.legs.length||b.personnelVerified!==true||!Array.isArray(audit.candidates))return false;
 for(const p of b.legs){
  const k=[b.gameId,p.playerId,p.metric,p.line,p.direction].join(':'),id=String(p.playerId),prior=players.get(id)||[];
  if(p.key!==k||keys.has(k)||!Number.isInteger(p.line)||p.line<1||!['over','under'].includes(p.direction)||!finite(p.confidence)||p.confidence<0||p.confidence>1||p.selectionQuality?.passed!==true||prior.length>=2||prior.some(x=>x===p.metric||x==='pra'&&['pts','reb','ast'].includes(p.metric)||p.metric==='pra'&&['pts','reb','ast'].includes(x))||!audit.candidates.some(x=>x.key===k&&x.status==='selected'&&x.teamId===String(p.teamId)))return false;
  if(b.researchOnly===true||sportsBoard(b)){if(p.quote!==null)return false;}else{
   const q=p.quote,t=ts(q?.checkedAt);
   if(!q?.ticker||tickers.has(q.ticker)||q.source!=='Kalshi public market endpoint'||!finite(t)||t>cap||t>=kick||cap-t>15*60000||!finite(ts(q.closeTime))||ts(q.closeTime)<=cap||q.side!==(p.direction==='under'?'NO':'YES'))return false;
   tickers.add(q.ticker);
  }
  keys.add(k);players.set(id,[...prior,p.metric]);
 }
 return audit.candidates.filter(x=>x.status==='selected').length===b.legs.length;
}
function sportsBoard(b){return b?.sportsOnly===true&&(b.modelVersion==='matchup-v5.1-sports'||b.modelVersion==='matchup-v5.1-sports-conservative-v1'&&b.dynamicParlay?.policy==='matchup-conservative-v1'||
 b.modelVersion==='matchup-v5.2.1-sports-conservative-v2'&&b.dynamicParlay?.policy==='matchup-conservative-v2'||b.modelVersion==='matchup-sharp-money-v1'&&b.dynamicParlay?.policy==='sharp-money-v1'||b.modelVersion==='matchup-sharp-money-v2'&&b.dynamicParlay?.policy==='sharp-money-v2')&&b.selectionValidation==='independent-selection-v1'&&b.personnelVerified===true&&b.quotesAvailable===false&&b.dynamicParlay?.legCount>=0}
function valid(b,sport,g,now=Date.now()){const i=identity(g);return !!i&&b?.schemaVersion===1&&b.researchOnly!==true&&b.sport===sport&&String(b.gameId)===String(g.id)&&b.awayId===i.awayId&&b.homeId===i.homeId&&ts(b.kickoff)===ts(g.date)&&finite(ts(b.capturedAt))&&ts(b.capturedAt)<=now&&ts(b.capturedAt)<ts(g.date)&&now<ts(g.date)&&now-ts(b.capturedAt)<95*60000&&Array.isArray(b.legs)&&b.legs.length<=10&&strictSelections(b)&&b.legs.every(p=>P().playerIdentity(g,p.playerId,p.teamId)&&finite(p.line)&&finite(p.confidence)&&(sportsBoard(b)?p.quote===null:p.quote?.ticker&&p.quote.side===(p.direction==='under'?'NO':'YES')&&finite(p.quote.ask)&&p.quote.ask>0&&p.quote.ask<1))}
function latest(rows,sport,g,now=Date.now()){return (Array.isArray(rows)?rows:[]).filter(x=>valid(x,sport,g,now)).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt))[0]||null}
function injuryStatus(v){if(typeof v==='string')return v;if(!v||typeof v!=='object')return '';return [v.description,v.displayName,v.name,v.abbreviation,typeof v.status==='string'?v.status:null,v.type?.description,v.type?.name].filter(x=>typeof x==='string'&&x.trim()).join(' · ')}
function injuryRows(payload,id,scoped=false){
 const groups=Array.isArray(payload?.injuries)?payload.injuries:Array.isArray(payload?.items)?payload.items:Array.isArray(payload?.teams)?payload.teams:null;if(!groups)return {checked:false,rows:[]};
 const group=groups.find(x=>String(x.team?.id||'')===String(id)&&Array.isArray(x.injuries||x.players||x.items));
 const entries=group?(group.injuries||group.players||group.items):scoped&&groups.every(x=>!Array.isArray(x.injuries)&&!Array.isArray(x.players)&&!Array.isArray(x.items))?groups:null;
 if(!entries)return {checked:false,rows:[]};
 return {checked:true,rows:entries.map(x=>{const a=x.athlete||x.player||x;return {id:String(a.id||''),name:String(a.displayName||a.fullName||x.name||''),status:[x.status,x.type,x.details?.status,x.injury?.status,x.gameStatus,x.details?.gameStatus].map(injuryStatus).filter(Boolean).join(' · ')}}).filter(p=>p.name&&p.status)}
}
function merge(...lists){const rows=[],severity=s=>/\b(out|inactive|injured reserve|ir|pup|suspended|ruled out|will not play)\b/i.test(s)?4:/doubtful/i.test(s)?3:/questionable|game.time.decision|limited|did not practice|not practicing/i.test(s)?2:1;
 for(const p of lists.flat()){if((!p.name&&!p.id)||!p.status)continue;let k=p.id?rows.findIndex(x=>x.id&&String(p.id)===String(x.id)):-1;if(k<0&&p.name){const matches=rows.map((x,i)=>({x,i})).filter(({x})=>x.name&&norm(p.name)===norm(x.name));if(matches.length===1&&(!p.id||!matches[0].x.id))k=matches[0].i;}if(k<0)rows.push({...p});else if(severity(p.status)>=severity(rows[k].status))rows[k]={...rows[k],...p,id:p.id||rows[k].id}}
 return rows}
function official(g,team,now=Date.now()){if(String(g.id)!=='401873098'||ts(g.date)!==ts('2026-12-06T18:00:00Z')||String(team).toUpperCase()!=='ATL'||now<ts('2026-12-04T21:25:00Z')||now>=ts(g.date))return [];
 return [['Jahan Dotson','Out'],['Michael Penix Jr.','Questionable'],['Billy Bowman Jr.','Out']].map(([name,status])=>({name,status,source:'https://www.atlantafalcons.com/news/falcons-injury-report-michael-penix-lions-questionable-back'}))}
function researchStage(kick,now=Date.now()){const left=ts(kick)-now,h=3600000;return !finite(left)||left<=0||left>14*24*h?null:left<=2*h?'pregame':left<=36*h?null:left<=7*24*h?'one-week':'two-week'}
function researchValid(b,sport,g,now=Date.now()){const i=identity(g),cap=ts(b?.capturedAt),kick=ts(g?.date);return !!(i&&b?.schemaVersion===1&&b.researchOnly===true&&b.sport===sport&&['nfl','nba'].includes(sport)&&b.personnelVerified===true&&String(b.gameId)===String(g.id)&&b.awayId===i.awayId&&b.homeId===i.homeId&&ts(b.kickoff)===kick&&finite(cap)&&cap<=now&&researchStage(b.kickoff,cap)===b.researchStage&&b.researchStage&&b.id&&Array.isArray(b.legs)&&b.legs.length>0&&b.legs.length<=10&&strictSelections(b)&&new Set(b.legs.map(p=>p.key)).size===b.legs.length&&b.legs.every(p=>P().playerIdentity(g,p.playerId,p.teamId)&&p.key===[b.gameId,p.playerId,p.metric,p.line,p.direction].join(':')&&finite(p.line)&&finite(p.confidence)&&p.confidence>=0&&p.confidence<=1&&['over','under'].includes(p.direction)&&p.selectionQuality?.passed===true&&p.quote===null))}
function researchCheckpoints(rows,sport,g,now=Date.now()){const seen=new Set();return (Array.isArray(rows)?rows:[]).filter(b=>researchValid(b,sport,g,now)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id)).filter(b=>{if(seen.has(b.researchStage))return false;seen.add(b.researchStage);return true})}
// Select a genuinely archived pregame board without using its outcomes to rank it.
function completedBasketballArchive(g,priced,research,results,researchResults,now=Date.now()){
 const kick=ts(g?.date);if(!finite(kick)||kick>now)return null;
 const market=(Array.isArray(priced)?priced:[]).filter(b=>b.legs?.length&&finite(ts(b.capturedAt))&&valid(b,'nba',g,ts(b.capturedAt))).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt))[0];
 const board=market||researchCheckpoints(research,'nba',g,now).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt))[0];if(!board)return null;
 const pool=market?results:researchResults,source='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event='+g.id;
 const matching=(Array.isArray(pool)?pool:[]).filter(x=>x.id===board.id&&x.sport==='nba'&&String(x.gameId)===String(g.id)&&x.source===source&&finite(ts(x.observedAt))&&ts(x.observedAt)>=kick&&ts(x.observedAt)<=now);
 const result=matching.length===1?matching[0]:null;
 const legs=board.legs.map(p=>{const rows=(result?.legs||[]).filter(x=>x.key===p.key),q=rows[0],actual=q?.actual,ok=rows.length===1&&['hit','miss'].includes(q.status)&&q.marketSettlement===false&&Number.isInteger(actual)&&actual>=0&&finite(ts(q.observedAt))&&ts(q.observedAt)>=kick&&ts(q.observedAt)<=ts(result.observedAt)&&((p.direction==='under'?actual<p.line:actual>=p.line)===(q.status==='hit'));return {pick:p,grade:ok?q:null}});
 return {board,legs};
}
function validDailyBasketballSnapshot(s,day,now=Date.now()){return !!(s&&s.day===day&&finite(s.capturedAt)&&s.capturedAt<=now&&Array.isArray(s.picks)&&s.picks.length>0&&s.picks.length<=10&&s.picks.every(p=>p.gameId&&p.playerId&&finite(ts(p.date))&&ts(p.date)>s.capturedAt));}
const api={identity,validHigherThresholds,liveTargetStatus,strictSelections,valid,latest,injuryRows,merge,official,researchStage,researchValid,researchCheckpoints,completedBasketballArchive,validDailyBasketballSnapshot};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMatchupBoard=api;
})(typeof window!=='undefined'?window:globalThis);
