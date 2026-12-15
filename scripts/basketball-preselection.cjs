'use strict';
// Capture existing verified evidence BEFORE the headless forecast run. No network or scoring changes.
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),T=require('../ai-core/tactical-intelligence.js'),D=require('./basketball-defense.cjs'),S=require('./basketball-shooting.cjs'),C=require('./basketball-coaching.cjs'),L=require('./basketball-lineups.cjs'),I=require('./basketball-lineup-context.cjs'),X=require('./basketball-cross-engine.cjs'),R=require('./ncaab-rotation-evidence.cjs'),O=require('./basketball-official-availability.cjs'),N=require('./ncaab-availability.cjs');
const VERSION='basketball-preselection-v1',ts=Date.parse,finite=Number.isFinite,root=path.join(__dirname,'../research-ledger'),scopes=['nba','ncaab'];
function fixture(scope,game){
 if(!scopes.includes(scope)||!game?.id||!finite(ts(game.date))||game.completed===true||/final|cancel|postpon|abandon|suspend|in.progress/i.test(String(game.status||'')))return null;
 const g={scope,gameId:String(game.id),eventId:String(game.sourceEventId||game.id),kickoff:new Date(ts(game.date)).toISOString(),sides:(game.competitors||[]).map(c=>({id:String(c.team?.id||''),name:c.team?.displayName||'',side:c.homeAway}))};
 return T.sides(g)&&g.sides.every(x=>x.name)?g:null
}
function build(g,data,now){
 if(!scopes.includes(g.scope)||!finite(now)||now>=ts(g.kickoff))return null;
 const p=T.build(g,null,data.history||[],null,null,now);if(!p)return null;
 const pair=T.sides(g),old=(data.previous||[]).filter(x=>T.valid(x,g,now)).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt))[0],at=ts(old?.personnel?.observedAt),near=ts(g.kickoff)-now<=90*60000;
 // Preserve original personnel observation time, never refresh a source timestamp by reusing it.
 if(old?.personnel?.version==='basketball-personnel-v1'&&finite(at)&&at<=ts(old.capturedAt)&&at<=now&&now-at<=(near?30:120)*60000&&['away','home'].every(side=>old.personnel.sides?.[side]?.teamId===pair[side].id)){
  p.personnel=old.personnel;
  if(Object.values(p.personnel.sides).every(x=>x.injuryReportPresent===true))p.missing=p.missing.filter(k=>k!=='Complete injury reports');
  if(Object.values(p.personnel.sides).every(x=>x.starterStatus==='source_reported_five'&&x.reportedStarters?.length===5))p.missing=p.missing.filter(k=>k!=='Complete source-reported starting personnel');
 }
 if(g.scope==='nba'){p.officialAvailability=O.build(g,data.official,now);p.nbaLineups=L.build(g,data.lineups||[],now)}
 else{p.rotationEvidence=R.build(g,data.rotations,now);p.collegeAvailability=N.build(g,data.college,now)}
 p.basketballDefense=D.build(g,data.history||[],data.defense||[],p.rotationEvidence,now);
 p.basketballShooting=S.build(g,data.shooting||[],now);
 p.basketballCoaching=C.build(g,data.coaching||[],now);
 p.basketballLineupContext=I.build(g,p,now);
 p.basketballCrossEngine=X.capture(g,p,now);
 p.basketballPreselection={version:VERSION,stage:'before_headless_forecast',productionChanged:false,personnelObservedAt:p.personnel?.observedAt||null,policies:(p.basketballCrossEngine?.variants||[]).map(x=>x.policy)};
 return p
}
function capture(scope,games,{clock=Date.now,ledger=root}={}){
 if(!scopes.includes(scope))return {};
 const dir=path.join(ledger,'tactical-intelligence'),read=(f,d)=>A.read(path.join(dir,f),d),hist=(suffix)=>read('history/'+scope+suffix+'.json',[]);
 const data={history:hist(''),defense:hist('-basketball-defense'),shooting:hist('-basketball-shooting'),coaching:hist('-basketball-coaching'),lineups:scope==='nba'?read('history/nba-five-player-lineups.json',[]):[],official:scope==='nba'?read('nba-official-availability.json',null):null,rotations:scope==='ncaab'?A.read(path.join(ledger,'ncaab/rotations.json'),null):null,college:scope==='ncaab'?read('ncaab-league-availability.json',null):null};
 const refs={};
 for(const game of games){const g=fixture(scope,game);if(!g)continue;const file=path.join(dir,'fixtures',A.scopePath(scope),T.safeId(g.gameId)+'.json'),old=A.read(file,[]),p=build(g,{...data,previous:old},clock());if(!p)continue;
  if(!old.some(x=>x.id===p.id))A.write(file,[...old,p]);else continue;
  refs[g.gameId]={version:VERSION,packetId:p.id,scope,gameId:g.gameId,kickoff:g.kickoff,capturedAt:p.capturedAt,policies:p.basketballPreselection.policies,productionChanged:false};
 }
 return refs
}
function link(scope,game,ref,at){
 const g=fixture(scope,game),observed=ts(ref?.capturedAt);
 if(!g||ref?.version!==VERSION||ref.productionChanged!==false||ref.scope!==scope||ref.gameId!==g.gameId||ts(ref.kickoff)!==ts(g.kickoff)||!finite(observed)||!finite(at)||observed>at||at>=ts(g.kickoff)||at-observed>120*60000||ref.packetId!==[T.VERSION,scope,g.gameId,g.kickoff,ref.capturedAt].join('|')||!Array.isArray(ref.policies))return null;
 return {version:VERSION,packetId:ref.packetId,scope,gameId:g.gameId,kickoff:g.kickoff,capturedAt:ref.capturedAt,policies:ref.policies,productionChanged:false}
}
module.exports={VERSION,fixture,build,capture,link};
