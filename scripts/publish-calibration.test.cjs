const test=require('node:test'),assert=require('node:assert/strict'),P=require('./publish-calibration.cjs'),C=require('../ai-core/probability-calibration.js');
const now=Date.parse('2026-12-06T00:00Z'),kick='2026-12-05T18:00Z',before='2026-12-05T10:00Z',p={id:'p',scope:'nba',kind:'matchup',gameId:'1',kickoff:kick,capturedAt:before,modelVersion:'v1',rankScore:.7,winnerId:'a',winner:'A',sides:[{id:'a',side:'away'},{id:'b',side:'home'}]},r={id:'p',status:'hit',actualWinnerId:'a',actual:{a:100,b:90},source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261205',observedAt:'2026-12-05T22:00Z'};
test('exact route, source final and archived winner consistency',()=>{const x=P.prediction(p,now);assert.equal(P.settle(x,r,now).y,1);assert.equal(P.settle(x,{...r,actual:{a:90,b:100}},now),null);assert.equal(P.settle(x,{...r,source:'https://example.com/'},now),null);assert.equal(P.prediction({...p,capturedAt:kick},now),null)});
test('first immutable decision per physical game and separate model/kind groups',()=>{assert.equal(P.unique([p,{...p,id:'p2',capturedAt:'2026-12-05T11:00Z'}],now).length,1);assert.equal(P.unique([p,{...p,id:'p2',kind:'top'}],now).length,2);assert.equal(P.unique([p,{...p,id:'p2',modelVersion:'v2'}],now).length,2);assert.equal(P.unique([p,{...p,id:'p2',winnerId:'b'}],now).length,0)});
test('soccer legacy final not calibration qualified; draw is a real outcome',()=>{const x=P.prediction({...p,scope:'soccer:eng.1',winnerId:'draw'},now),s={...r,source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20261205',actualWinnerId:null,actualOutcome:'draw',actual:{a:1,b:1}};assert.equal(P.settle(x,s,now).regulationVerified,false);assert.equal(P.settle(x,{...s,regulationVerified:true},now).y,1)});
test('forward comparison requires frozen on-time capture matching exact forecast and parameters',()=>{const x=P.prediction(p,now),policy={id:'f',state:'prospective',frozenAt:'2026-12-05T09:00Z',params:{intercept:-2,slope:4,reference:.5}},at=Date.parse('2026-12-05T11:00Z'),c=P.proof(x,policy,at);assert.ok(c);assert.equal(P.matches(x,policy,c),true);assert.equal(P.matches(x,policy,{...c,probability:.99}),false);assert.equal(P.proof(x,policy,now),null)});
test('no unvalidated promotion even when rank looks high',()=>{const v=P.evaluate([p],[r],null,[],now);assert.equal(v.groups[P.group(p)].state,'hold');assert.equal(v.rows.length,1);assert.equal(v.groups[P.group(p)].rankReliability[0].n,1)});

test('recovered soccer regulation proof requires exact source identity, period, score and later observation',()=>{const sp={...p,scope:'soccer:eng.1',eventId:'1'},x=P.prediction(sp,now),s={...r,source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20261205',actual:{a:2,b:1}},data={events:[{id:'1',date:kick,competitions:[{id:'1',date:kick,status:{period:2,type:{completed:true,name:'STATUS_FULL_TIME'}},competitors:sp.sides.map(y=>({team:{id:y.id},homeAway:y.side,score:String(s.actual[y.id])}))}]}]};const q=P.regulationProof(x,s,data,now);assert.ok(q);assert.equal(P.settle(x,s,now,q).regulationVerified,true);assert.equal(P.settle(x,s,now,q).observed,now);assert.equal(P.settle(x,s,now,{...q,actual:{a:3,b:1}}).regulationVerified,false);data.events[0].competitions[0].status.period=3;assert.equal(P.regulationProof(x,s,data,now),null)});

test('scheduled reuse requires exact matching evidence, valid manifests, and bounded age',()=>{
 const digest='a'.repeat(64),at=new Date(now-30000).toISOString(),report={schemaVersion:1,version:C.VERSION,generatedAt:at,evidenceDigest:digest,policyStates:{hold:1,active:0,prospective:0},regulationRecovery:{pending:0,failed:0}},manifest={schemaVersion:1,version:C.VERSION,generatedAt:at,groups:{x:{state:'hold'}}};
 assert.equal(P.canReuse(report,manifest,digest,now),true);
 assert.equal(P.canReuse(report,manifest,'b'.repeat(64),now),false);
 assert.equal(P.canReuse(report,manifest,digest,now+3600000),false);
 assert.equal(P.canReuse(report,manifest,digest,now-60000),false);
 assert.equal(P.canReuse(report,{...manifest,generatedAt:new Date(now).toISOString()},digest,now),false);
 assert.equal(P.canReuse({...report,policyStates:{active:0,prospective:1}},manifest,digest,now),false);
 assert.equal(P.canReuse(report,{...manifest,groups:{x:{state:'active'}}},digest,now),false);
 assert.equal(P.canReuse({...report,regulationRecovery:{pending:1,failed:0}},manifest,digest,now),false);
 assert.equal(P.canReuse({...report,regulationRecovery:{pending:1,failed:0}},manifest,digest,now,{workload:true}),true);
 assert.equal(P.canReuse({...report,regulationRecovery:{pending:1,failed:1}},manifest,digest,now,{workload:true}),false);
});
test('evidence fingerprint detects changed, added, removed, and code files',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cp-calibration-'));
 try{const ledger=path.join(tmp,'ledger'),src=path.join(tmp,'src'),pred=path.join(ledger,'pick-audit/predictions'),code=path.join(src,'scripts');fs.mkdirSync(pred,{recursive:true});fs.mkdirSync(code,{recursive:true});const p=path.join(pred,'p.json'),s=path.join(code,'model.cjs');fs.writeFileSync(p,'{}');fs.writeFileSync(s,'one');const a=P.evidenceDigest(ledger,src);assert.equal(a,P.evidenceDigest(ledger,src));fs.writeFileSync(p,'{"x":1}');assert.notEqual(a,P.evidenceDigest(ledger,src));fs.writeFileSync(p,'{}');assert.equal(a,P.evidenceDigest(ledger,src));const q=path.join(pred,'q.json');fs.writeFileSync(q,'{}');assert.notEqual(a,P.evidenceDigest(ledger,src));fs.unlinkSync(q);assert.equal(a,P.evidenceDigest(ledger,src));fs.writeFileSync(s,'two');assert.notEqual(a,P.evidenceDigest(ledger,src))}finally{fs.rmSync(tmp,{recursive:true,force:true})}
});

test('exchange-ranked predictions and quoted player boards cannot train calibration',()=>{
 const altered={...p,marketComparison:{home:.6}};
 const checked=P.evaluate([altered],[r],null,[],now);
 assert.equal(checked.audit['nba|matchup'].n,1);
 assert.equal(checked.groups[P.group(p)].eligibleSettled,0);
 assert.equal(checked.independent.has(p.id),false);
 assert.deepEqual(P.playerRows([{sport:'nba',sportsOnly:true,quotesAvailable:true,legs:[]}],[],now),{});
});
test('after rollback a new ID requires fresh pregame evidence and a paired forward win',()=>{
 const {nextPolicy}=require('./refit-calibration.cjs'),key='ncaab',iso=t=>new Date(t).toISOString();
 const make=(i,base)=>({kickoff:base+i*1000+100,captured:base+i*1000,observed:base+i*1000+200,
   game:String(base+i),id:String(base+i),x:i%10<5 ? .02+.01*(i%5) : .94+.01*(i%5),y:Number(i%10>=5)});
 const historical=Array.from({length:300},(_,i)=>make(i,now-1000000));
 const previous={id:'first',key,version:C.VERSION,state:'rolled_back',frozenAt:iso(now-2000000),
   rolledBackAt:iso(now-2000),params:{reference:.5,slope:0,intercept:-1},usedGames:[]};
 assert.equal(nextPolicy(key,historical.slice(0,120),previous,now,[]),previous);
 const frozen=nextPolicy(key,historical,previous,now,[]);
 assert.equal(frozen.state,'prospective');assert.notEqual(frozen.id,previous.id);
 assert.deepEqual(frozen.refit.previous,previous);
 const future=Array.from({length:50},(_,i)=>make(i,now+1000));
 assert.equal(nextPolicy(key,historical,frozen,now+60000,[...historical,...future.slice(0,49)]).state,'prospective');
 const pass=nextPolicy(key,historical,frozen,now+60000,future);
 assert.equal(pass.state,'active');assert.equal(pass.incumbent.n,50);
 const tie=structuredClone(frozen);tie.refit.previous.params=tie.params;
 const hold=nextPolicy(key,historical,tie,now+60000,future);
 assert.equal(hold.state,'rejected');assert.equal(hold.activatedAt,undefined);
 assert.equal(previous.state,'rolled_back');
});
