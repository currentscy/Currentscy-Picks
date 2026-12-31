/* Compact immutable prediction records. No raw box scores, histories or rosters. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const P=require('../ai-core/production-forecast.js');
const root=path.join(__dirname,'../research-ledger/pick-audit');
const finite=Number.isFinite,stamp=x=>typeof x==='number'?x:Date.parse(x);
const iso=x=>new Date(stamp(x)).toISOString();
function read(file,fallback){try{
 const row=JSON.parse(fs.readFileSync(file,'utf8'));
 if(/[/\\](?:nfl-winner-evidence|soccer-evidence|weekly|daily|tactical-intelligence)[/\\]/.test(file))return require('../dashboard/market-access.js').sportsOnly(row);
 return row;
}catch(_){return fallback}}
function write(file,v){fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(v)+'\n');fs.renameSync(temp,file)}
function scopePath(s){if(!/^[a-z0-9]+(?::[a-z0-9]+(?:_[a-z0-9]+)*(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)*)?$/.test(s))throw Error('Invalid scope');return s.replace(':','-')}
function dateKey(value){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)).filter(p=>['year','month','day'].includes(p.type)).sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(p=>p.value).join('')}
function makeRecord(scope,game,p,capturedAt,kind='matchup',rank=null,boardKey=null){
 const kickoff=stamp(game?.date),capture=stamp(capturedAt);if(!finite(kickoff)||!finite(capture)||capture>=kickoff||!game?.id||!p)return null;
 const sides=(game.competitors||[]).map(c=>({id:String(c.team?.id||''),name:c.team?.displayName||'',side:c.homeAway}));
 if(!P.identity(game)||sides.length!==2||sides.some(x=>!x.id||!x.name)||sides[0].id===sides[1].id)return null;
 if(['top','matchup','analysis'].includes(kind)&&(!P.eligible('archive',p)||scope==='ufc'&&p.eligible===false||p.productionFixture&&p.productionFixture!==P.fixtureKey(scope,game)))return null;
 const soccerScope=scope.startsWith('soccer:'),isDraw=soccerScope&&p.winnerId==='draw';
 if(soccerScope&&(!sides.some(x=>x.side==='home')||!sides.some(x=>x.side==='away')))return null;
 const winner=isDraw?{id:'draw',name:'Draw'}:(p.winnerId!=null?sides.find(x=>x.id===String(p.winnerId)&&(!p.winner||x.name===p.winner)):sides.filter(x=>x.name===p.winner).length===1?sides.find(x=>x.name===p.winner):null);if(!winner||!finite(p.rankScore)||p.rankScore<0||p.rankScore>1)return null;
 const factors=(p.factors||p.features||[]).filter(f=>f.label&&finite(f.value)&&finite(f.weight)).map(f=>({label:String(f.label).slice(0,80),direction:f.value>0?0:1,weight:Math.abs(f.value*f.weight)})).filter(f=>f.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,6).map(f=>({label:f.label,favors:sides[f.direction]?.id,strength:+f.weight.toFixed(4)}));
 const away=sides.find(s=>s.side==='away'),home=sides.find(s=>s.side==='home'),cmp=p.comparison||{};
 if(away&&home&&!factors.length){
  const soccer=p.soccerIntelligence;
  const add=(label,d)=>{if(finite(d)&&Math.abs(d)>0.00001)factors.push({label,favors:d>0?home.id:away.id,strength:+Math.abs(d).toFixed(4)})};
  if(scope==='nfl'&&p.nflIntelligence){for(const factor of p.nflIntelligence.factors||[])add(factor.label,factor.edge);}
  if(soccer){add('Projected goal advantage',soccer.homeXg-soccer.awayXg);add('Opponent-adjusted attack',soccer.homeAttack-soccer.awayAttack);add('Opponent-adjusted defense',soccer.awayDefense-soccer.homeDefense);add('Recent scoring advantage',cmp.homeScored-cmp.awayScored);add('Recent defensive advantage',cmp.awayAllowed-cmp.homeAllowed);add('Rest advantage',cmp.homeRest-cmp.awayRest)}
  else {add('Recent scoring advantage',cmp.homeScored-cmp.awayScored);add('Recent defensive advantage',cmp.awayAllowed-cmp.homeAllowed);add('Rest advantage',cmp.homeRest-cmp.awayRest)}
 }
 const native=(scope==='tennis'||scope==='ufc')&&away&&home&&Array.isArray(p.features||p.factors)?{ids:[away.id,home.id],source:scope==='tennis'?'Archived ESPN tennis model inputs':p.careerOnly?'Archived MMA career model inputs':'Archived UFC statistics model inputs',factors:(p.features||p.factors).filter(x=>x.label&&finite(x.value)&&finite(x.weight)).map(x=>({label:x.label,value:x.value,weight:x.weight})),samples:scope==='tennis'?(p.summaries||[]).map(x=>x.n):null}:null;
 if(kind==='analysis'&&!P.currentAnalysis(scope,game,p,capture))return null;
 const scores=[p.soccerIntelligence?.awayXg,p.soccerIntelligence?.homeXg],probs=[p.soccerIntelligence?.awayWin,p.soccerIntelligence?.homeWin,p.soccerIntelligence?.draw];
 const soccerMetrics=soccerScope&&scores.every(x=>finite(x)&&x>=0&&x<=10)&&probs.every(x=>finite(x)&&x>=0&&x<=1)&&Math.abs(probs.reduce((a,b)=>a+b,0)-1)<1e-6?{awayXg:scores[0],homeXg:scores[1],awayWin:probs[0],homeWin:probs[1],draw:probs[2]}:null;
 const comparison=Object.fromEntries(Object.entries(p.comparison||{}).filter(([k,v])=>/^(away|home)(Scored|Allowed|Sample|VenueGames|Rest)$/.test(k)&&finite(v)&&v>=0));
 const flow=p.scoreResponse,scoreResponse=flow?.policy==='observed-team-score-response-v1'&&flow.scope===P.actualScope(scope,game)&&flow.gameId===String(game.id)&&stamp(flow.kickoff)===kickoff&&['away','home'].every(side=>!flow.sides?.[side]||flow.sides[side].teamId===sides.find(s=>s.side===side)?.id)?flow:null;
 const id=crypto.createHash('sha256').update([scope,kind,boardKey||dateKey(kickoff),game.id,kickoff].join('|')).digest('hex').slice(0,32);
 const floor=soccerScope?require('../ai-core/soccer-score-floor.js').saved(game,p,capture):null;
 const fightProgression=scope==='ufc'?require('../ai-core/ufc.js').savedProgression(p.fightProgression,game,p.capturedAt?Math.min(capture,stamp(p.capturedAt)):capture):null;
 const bc=p.basketballCounter,basketballCounter=['nba','ncaab'].includes(scope)&&bc?.policy==='basketball-half-time-counter-v1'&&bc.scope===scope&&bc.gameId===String(game.id)&&stamp(bc.kickoff)===kickoff&&bc.awayId===away?.id&&bc.homeId===home?.id&&finite(stamp(bc.observedAt))&&stamp(bc.observedAt)<=capture&&finite(bc.marginAdjustment)&&Math.abs(bc.marginAdjustment)<=(scope==='nba'?1.5:1)?bc:null;
 const basketballPreselection=['nba','ncaab'].includes(scope)&&p.basketballPreselection?require('./basketball-preselection.cjs').link(scope,game,p.basketballPreselection,capture):null;
 return {id,scope,kind,...(fightProgression?{fightProgression}:{}),...(p.analysisRevision?{analysisRevision:p.analysisRevision}:{}),...(soccerMetrics?{soccerIntelligence:soccerMetrics}:{}),...(scoreResponse?{scoreResponse}:{}),...(basketballCounter?{basketballCounter}:{}),...(Object.keys(comparison).length?{comparison}:{}),productionFixture:P.fixtureKey(scope,game),...(floor?{soccerScoreFloor:floor}:{}),...(basketballPreselection?{basketballPreselection}:{}),boardKey:boardKey||dateKey(kickoff),rank,gameId:String(game.id),eventId:String(game.sourceEventId||game.id),sourcePath:game.sourcePath||null,kickoff:iso(kickoff),capturedAt:iso(capture),modelVersion:String(p.version||p.modelVersion||'website-v4.2.9'),sides,winnerId:winner.id,winner:winner.name,rankScore:p.rankScore,...(p.contextualProduction?.version==='stage2-phase6-v1'&&p.contextualProduction.gameId===String(game.id)&&p.contextualProduction.scope===scope&&p.contextualProduction.modelVersion===String(p.version||p.modelVersion||'website-v4.2.9')&&finite(stamp(p.contextualProduction.appliedAt))&&stamp(p.contextualProduction.appliedAt)<=capture?{contextualProduction:p.contextualProduction}:{}),...(p.contextualApplication?.version==='stage2-phase5-v1'&&p.contextualApplication.productionChanged===false&&p.contextualApplication.gameId===String(game.id)&&p.contextualApplication.scope===scope&&p.contextualApplication.modelVersion===String(p.version||p.modelVersion||'website-v4.2.9')&&finite(stamp(p.contextualApplication.capturedAt))&&stamp(p.contextualApplication.capturedAt)<=capture?{contextualApplication:p.contextualApplication}:{}),...(p.contextualLessons?.version==='stage2-phase4-v1'&&p.contextualLessons.automaticModelChange===false&&p.contextualLessons.gameId===String(game.id)&&p.contextualLessons.scope===scope&&p.contextualLessons.modelVersion===String(p.version||p.modelVersion||'website-v4.2.9')&&finite(stamp(p.contextualLessons.retrievedAt))&&stamp(p.contextualLessons.retrievedAt)<=capture?{contextualLessons:p.contextualLessons}:{}),...(native?{tacticalInputs:native}:{}),...(p.individualLearning?{individualLearning:p.individualLearning}:{}),...(p.ufcFactorLearning?{ufcFactorLearning:p.ufcFactorLearning}:{}),...(p.tennisFactorLearning?{tennisFactorLearning:p.tennisFactorLearning}:{}),...(p.soccerLearning?{soccerLearning:p.soccerLearning}:{}),...(p.soccerBoundedFactors?{soccerBoundedFactors:p.soccerBoundedFactors}:{}),...(p.soccerContextLearning?{soccerContextLearning:p.soccerContextLearning}:{}),...(p.soccerHybrid?{soccerHybrid:p.soccerHybrid}:{}),...(p.soccerDrawRisk?{soccerDrawRisk:p.soccerDrawRisk}:{}),...(p.ncaaLearning?{ncaaLearning:p.ncaaLearning}:{}),...(scope==='ncaa'&&p.ncaaOffense?{ncaaOffense:p.ncaaOffense}:{}),...(scope==='ncaa'&&kind==='matchup'&&p.legacyNcaa?{legacyNcaa:p.legacyNcaa}:{}),...(p.nflLearning?{nflLearning:p.nflLearning}:{}),...(p.scoreIntegrity?{scoreIntegrity:p.scoreIntegrity}:{}),...(p.scoreChallenger?{scoreChallenger:p.scoreChallenger}:{}),...(p.scoreChallenger453?{scoreChallenger453:p.scoreChallenger453}:{}),...(p.scorePilot?{scorePilot:p.scorePilot}:{}),...(p.nflLearningRankPolicy?{nflLearningRankPolicy:p.nflLearningRankPolicy}:{}),...(p.productionLearning?{productionLearning:p.productionLearning}:{}),...(['nhl','mlb'].includes(scope)&&p.periodResponse?.policy==='period-score-state-response-v1'&&p.periodResponse.scope===scope&&p.periodResponse.gameId===String(game.id)&&stamp(p.periodResponse.kickoff)===kickoff&&stamp(p.periodResponse.capturedAt)<=capture&&['away','home'].every(side=>p.periodResponse[side+'Id']===sides.find(s=>s.side===side)?.id)?{periodResponse:p.periodResponse}:{}),...(scope==='nfl'&&p.nflIntelligence?{nflIntelligence:p.nflIntelligence,marketComparison:p.marketComparison||null,nflEvidence:p.nflEvidence||null}:{}),...(soccerScope&&p.soccerIntelligence?{outcomeModel:{away:p.soccerIntelligence.awayWin,home:p.soccerIntelligence.homeWin,draw:p.soccerIntelligence.draw,calibrated:false},marketComparison:p.marketComparison||null,soccerEvidence:p.soccerEvidence||null,tacticalEvidence:(p.soccerIntelligence.layer2Factors||[]).map(f=>({side:f.side,type:f.type,note:f.note,source:f.source})).slice(0,8)}:{}),projected:finite(p.awayScore)&&finite(p.homeScore)&&away&&home?{[away.id]:p.awayScore,[home.id]:p.homeScore}:typeof p.projected==='string'?p.projected:null,reason:String(p.reason||factors.filter(f=>f.favors===winner.id).map(f=>f.label).join(' + ')||'Model ranking; detailed reason not supplied').slice(0,500),risk:String(p.risk||'').slice(0,180),factors};
}
function append(scope,records){const groups=new Map();for(const r of records.filter(Boolean)){const day=dateKey(r.kickoff);if(!groups.has(day))groups.set(day,[]);groups.get(day).push(r)}for(const [day,rows] of groups){const file=path.join(root,'predictions',scopePath(scope),day+'.json'),old=read(file,[]),seen=new Set(old.map(r=>r.id));let changed=false;for(const r of rows)if(!seen.has(r.id)){old.push(r);seen.add(r.id);changed=true}if(changed)write(file,old)}}
function teamBoard(scope,b,forecasts={},games=[],forecastCapturedAt=null){
 const day=typeof b.day==='number'?new Date(b.day).toISOString().slice(0,10).replace(/-/g,''):b.day||b.weekKey,now=b.observedAt;
 const top=(b.entries||[]).map((e,i)=>makeRecord(scope,e.game,e.forecast,e.capturedAt||e.forecast?.capturedAt||now,'top',i+1,day));
 // A newly generated NFL weekly board and its game forecasts share the actual observation time.
 const current=Date.now(),actualCapture=scope==='nfl'&&finite(forecastCapturedAt)&&forecastCapturedAt<=current?forecastCapturedAt:current;const all=games.map(g=>makeRecord(scope,g,forecasts[g.id],actualCapture,'matchup'));
 const existingByDay=new Map();
 const revisions=games.flatMap(g=>{const p=forecasts[g.id];if(!P.currentAnalysis(scope,g,p,actualCapture))return [];
  const key=dateKey(g.date);if(!existingByDay.has(key))existingByDay.set(key,read(path.join(root,'predictions',scopePath(scope),key+'.json'),[]));
  const originals=P.archiveRows(scope,g,[...existingByDay.get(key),...top.filter(Boolean)],actualCapture),original=originals.some(r=>r.analysisRevision!==P.ANALYSIS_REVISION)||scope==='ufc'&&originals.length>0&&originals.every(r=>!r.fightProgression)&&!!require('../ai-core/ufc.js').savedProgression(p.fightProgression,g,actualCapture);
  return original?[makeRecord(scope,g,p,p.capturedAt,'analysis',null,P.ANALYSIS_REVISION+'|'+key+(scope==='ufc'&&p.fightProgression?'|'+p.fightProgression.version:''))]:[];
 });
 append(scope,[...top,...all,...revisions,...(scope==='nfl'?nflTacticalCaptures(forecasts,games,actualCapture):[])]);
 const saved=new Set(all.filter(Boolean).map(r=>r.gameId));require('./game-capture.cjs').save(scope,games,actualCapture,{reason:g=>stamp(g.date)>actualCapture?(saved.has(String(g.id))?'pregame-record-created':'forecast-unavailable-or-ineligible'):null});
 if(scope==='nfl'){
  const C=require('./score-validation-capture.cjs'),groups=new Map();let candidates=0,uncaptured=0,newCaptures=0;
  for(const p of all.filter(Boolean)){const day=dateKey(p.kickoff),file=path.join(root,'..','live-intelligence','score-captures',day+'.json');if(!groups.has(day))groups.set(day,{file,rows:read(file,[]),originals:new Map(read(path.join(root,'predictions','nfl',day+'.json'),[]).map(r=>[r.id,r]))});const group=groups.get(day),captures=C.capture(group.originals.get(p.id),p,actualCapture);if(!captures.length)uncaptured++;for(const x of captures){candidates++;if(!group.rows.some(r=>r.id===x.id)){group.rows.push(x);newCaptures++}}}
  for(const {file,rows} of groups.values())if(rows.length)write(file,rows);
  console.log(JSON.stringify({nflScoreValidation:{forecastFixtures:games.length,archivable:all.filter(Boolean).length,candidates,uncaptured,newCaptures}}));
 }
}
// Versioned tactical capture is separate from first-matchup accuracy and frozen
// top/upset boards; the existing official settlement pipeline grades it.
function nflTacticalCaptures(forecasts,games,now=Date.now()){
 const rows=[];for(const g of games||[]){const p=forecasts?.[g.id],q=p?.scoreIntegrity?.hybrid;
 if(q?.policy!=='nfl-hybrid-team-v1'||q.jointRemovalPolicy!=='nfl-fixed-family-replay-v1'||!Array.isArray(q.jointRemovals)||!q.jointRemovals.length||q.combined?.away!==p.awayScore||q.combined?.home!==p.homeScore||!finite(stamp(g.date))||now>=stamp(g.date))continue;
 // Preserve genuinely changed adaptive evidence in an immutable trial, without hourly duplicates.
 const used=(q.factors||[]).filter(f=>typeof f.family==='string'&&finite(f.weight)&&f.weight!==1&&finite(f.contribution)&&Math.abs(f.contribution)>1e-9&&finite(stamp(f.feedbackResultAt))&&stamp(f.feedbackResultAt)<now&&finite(stamp(q.feedbackGeneratedAt))&&stamp(q.feedbackGeneratedAt)>=stamp(f.feedbackResultAt)&&stamp(q.feedbackGeneratedAt)<=now).map(f=>[f.family,f.weight,f.feedbackGames,f.feedbackResultAt]).sort((a,b)=>a[0].localeCompare(b[0]));
 const feedbackKey=used.length?'feedback-'+crypto.createHash('sha256').update(JSON.stringify(used)).digest('hex').slice(0,16)+'|':'';
 const r=makeRecord('nfl',g,p,now,'tactical_trial',null,q.jointRemovalPolicy+'|'+(q.tripleRemovalPolicy&&q.tripleRemovals?.length?q.tripleRemovalPolicy+'|':'')+feedbackKey+dateKey(g.date));if(r)rows.push(r);
 }return rows;
}
function ncaaTacticalCaptures(forecasts,games,now=Date.now()){
 const rows=[];for(const g of games||[]){const p=forecasts?.[g.id],q=p?.ncaaOffense;if(!q?.active||(!q.scoringRevision&&!q.quarterback?.active&&!q.runningBack?.active&&!q.sportsdataverse?.active&&!q.cfbd?.active)||!['ncaa-offense-phase1-v1','ncaa-offense-phase2-v1','ncaa-offense-phase3-v1','ncaa-sdv-efficiency-v1','ncaa-cfbd-efficiency-v1'].includes(p.modelVersion)||!finite(stamp(q.capturedAt))||stamp(q.capturedAt)>now||stamp(q.capturedAt)>=stamp(g.date))continue;
 // Distinct non-neutral feedback cohorts need a new immutable record even if
 // the scoring formula is unchanged. Stable keys avoid hourly duplicate captures.
 const used=Object.entries(q.weightTrace?.used||{}).filter(([,v])=>v.scoreChanged===true).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,v.weight,v.games,v.sourcePredictionId,v.sourcePredictionHash,v.latestResultAt]);
 const feedbackKey=used.length?'feedback-'+crypto.createHash('sha256').update(JSON.stringify(used)).digest('hex').slice(0,16)+'|':'';
 const r=makeRecord('ncaa',g,p,q.capturedAt,'tactical_trial',null,p.modelVersion+'|'+(q.scoringRevision?q.scoringRevision+'|':'')+(q.jointRemovalPolicy?q.jointRemovalPolicy+'|':'')+(q.tripleRemovalPolicy&&q.tripleRemovals?.length?q.tripleRemovalPolicy+'|':'')+feedbackKey+dateKey(g.date));if(r)rows.push(r);}
 return rows;
}
function tennisRecord(p,rank=null,day=null,boardAt=null){
 const t=p?.target;if(!t||!finite(t.stamp)||![0,1].includes(p.winner)||!Array.isArray(t.ids)||!Array.isArray(t.names)||t.ids.length!==2)return null;
 const g={id:p.matchId,sourceEventId:t.eventId,sourcePath:p.matchId.split(':')[0],date:new Date(t.stamp).toISOString(),competitors:t.ids.map((id,i)=>({homeAway:i?'home':'away',team:{id,displayName:t.names[i]}}))};
 // The Top 10 rank is saved when the board is generated; the underlying model was saved before the match.
 const kind=rank===null?'matchup':'top';if(rank!==null&&(!finite(stamp(boardAt))||stamp(boardAt)>=t.stamp))return null;
 const r=makeRecord('tennis',g,{...p,winner:t.names[p.winner],rankScore:rank===null?Math.abs(p.score):day.rankScore},p.asOf,kind,rank,rank===null?null:day.day);return r?{...r,boardPublishedAt:rank===null?null:iso(boardAt)}:null;
}
function tennisBoard(b,forecasts){const top=(b?.entries||[]).map((e,i)=>tennisRecord(e.model,i+1,{day:b.day,rankScore:e.rankScore},b.observedAt));append('tennis',[...top,...(forecasts||[]).map(p=>tennisRecord(p))])}
module.exports={root,read,write,dateKey,scopePath,makeRecord,append,teamBoard,nflTacticalCaptures,ncaaTacticalCaptures,tennisBoard};
