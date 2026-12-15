'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),P=require('./basketball-preselection.cjs'),A=require('./pick-audit.cjs'),T=require('../ai-core/tactical-intelligence.js'),X=require('./basketball-cross-engine.cjs');
const now=Date.parse('2026-12-14T20:00Z'),game={id:'99',date:'2026-12-14T21:00Z',competitors:[{team:{id:'1',displayName:'Away'},homeAway:'away'},{team:{id:'2',displayName:'Home'},homeAway:'home'}]};
test('capture precedes selection, preserves immutable packet, and rejects wrong or stale links',()=>{
 const ledger=fs.mkdtempSync(path.join(os.tmpdir(),'basketball-preselection-'));
 try{
 const refs=P.capture('nba',[game],{ledger,clock:()=>now}),ref=refs['99'];assert.ok(ref);assert.equal(ref.capturedAt,new Date(now).toISOString());
 const rows=JSON.parse(fs.readFileSync(path.join(ledger,'tactical-intelligence/fixtures/nba/99.json')));assert.equal(rows.length,1);assert.equal(rows[0].basketballPreselection.stage,'before_headless_forecast');
 assert.deepEqual(P.capture('nba',[game],{ledger,clock:()=>now}),{});
 assert.equal(P.link('nba',game,ref,now-1),null);assert.equal(P.link('nba',{...game,id:'98'},ref,now),null);
 const p={winner:'Away',rankScore:.7,basketballPreselection:ref},record=A.makeRecord('nba',game,p,now+1000,'top',1);assert.equal(record.basketballPreselection.packetId,ref.packetId);assert.equal(record.rankScore,.7);assert.equal(record.winnerId,'1');
 assert.equal(A.makeRecord('nba',game,p,now-1,'top',1).basketballPreselection,undefined);
 assert.deepEqual(P.capture('nfl',[game],{ledger,clock:()=>now}),{});
 }finally{fs.rmSync(ledger,{recursive:true,force:true})}
});
test('fresh personnel keeps original observation and stale personnel is not refreshed',()=>{
 const g=P.fixture('ncaab',game),old=T.build(g,null,[],null,null,now-20*60000);
 old.personnel={version:'basketball-personnel-v1',status:'source-reported',observedAt:old.capturedAt,sides:{away:{teamId:'1',injuryReportPresent:true},home:{teamId:'2',injuryReportPresent:true}}};
 const p=P.build(g,{previous:[old]},now);assert.equal(p.personnel.observedAt,old.capturedAt);assert.equal(p.missing.includes('Complete injury reports'),false);
 const stale=P.build(g,{previous:[old]},now+15*60000);assert.equal(stale.personnel.status,'unavailable');assert.ok(stale.missing.includes('Complete injury reports'));
 assert.equal(P.build(g,{},Date.parse(g.kickoff)),null)
});
test('explicit linked comparison requires exact packet reference and grades separately',()=>{
 const g=P.fixture('nba',game),p=T.build(g,null,[],null,null,now),base={gameId:g.gameId,kickoff:g.kickoff,scope:g.scope,observedAt:p.capturedAt,productionChanged:false};
 p.basketballDefense={...base,version:'basketball-defense-v1',sides:{away:{teamId:'1',team:{pointsAllowedPer100:{value:100,games:4}}},home:{teamId:'2',team:{pointsAllowedPer100:{value:115,games:4}}}}};
 p.basketballCrossEngine=X.capture(g,p,now);assert.ok(p.basketballCrossEngine);
 p.basketballPreselection={version:P.VERSION,stage:'before_headless_forecast',productionChanged:false,policies:p.basketballCrossEngine.variants.map(v=>v.policy)};
 const ref={version:P.VERSION,packetId:p.id,scope:g.scope,gameId:g.gameId,kickoff:g.kickoff,capturedAt:p.capturedAt,productionChanged:false,policies:p.basketballPreselection.policies};
 const b=A.makeRecord('nba',game,{winner:'Home',rankScore:.7,basketballPreselection:ref},now+1000,'top',1),r={id:b.id,status:'miss',actualWinnerId:'1',source:T.BASE+T.route('nba')+'/summary?event=99',observedAt:'2026-12-15T00:00Z'};
 const group=Object.values(X.report([p],[b],[r],Date.parse(r.observedAt)).groups)[0];assert.equal(group.linkedSelectionTime.captured,1);assert.equal(group.linkedSelectionTime.settled,1);assert.equal(group.linkedSelectionTime.training.candidateHits,1);
 const bad={...b,basketballPreselection:{...ref,packetId:'wrong'}};assert.equal(Object.values(X.report([p],[bad],[r],Date.parse(r.observedAt)).groups)[0].linkedSelectionTime.captured,0);
});
