const test=require('node:test'),assert=require('node:assert/strict'),M=require('./ufc.js');
const now=Date.parse('2026-12-05'),profile=(id,n,net=2,day='2026-10-01')=>({fighterId:id,name:id,sampleBouts:n,sampleMinutes:n*10,lastFightDate:day,metrics:{strikesLandedPerMinute:4+net,strikesAbsorbedPerMinute:4,takedownsPer15:2,takedownDefense:.6,submissionsPer15:1}});
test('one bout cannot enter Top 5',()=>assert.equal(M.project(profile('a',1),profile('b',20,-2),now),null));
test('small samples and stale evidence reduce ranking',()=>{const a=M.project(profile('a',10),profile('b',10,-2),now),b=M.project(profile('a',3),profile('b',10,-2),now),c=M.project(profile('a',10,2,'2025-01-01'),profile('b',10,-2),now);assert.ok(a.eligible);assert.equal(b.eligible,false);assert.ok(a.rankScore>b.rankScore);assert.ok(a.rankScore>c.rankScore);assert.equal(a.calibrated,false)});
test('striking advantage can be offset by wrestling',()=>{const a=profile('a',10,1),b=profile('b',10,0);a.metrics.takedownDefense=0;a.metrics.takedownsPer15=0;b.metrics.takedownsPer15=8;assert.equal(M.project(a,b,now).winner,'b')});
test('unobserved factors stay out of coverage',()=>{const p=M.project(profile('a',10),profile('b',10,-2),now);assert.equal(p.coverage,45);assert.equal(p.factors.some(x=>x.label==='Reach and stance'),false)});
test('replay blocks same-day results and no fabricated outcomes',()=>{const r=M.backtest([]);assert.equal(r.holdout.n,0);assert.equal(r.calibrated,false)});
test('history extracts verified results and excludes future',()=>{const h=[{date:'2026-01-01',won:true,method:'ko',stats:{seconds:300,sl:20,al:10,sa:40,aa:20,tl:1,ta:2,ol:0,oa:1,sub:0,head:10,body:5,leg:5},opponentElo:1500,ownElo:1500,opponentPrior:4},{date:'2027-01-01',won:false}];const s=M.summarize(h,now);assert.equal(s.recent.n,1);assert.equal(s.metrics.strikesLandedPerMinute,4);assert.equal(s.finish.w,1)});

test('Phase 11 native striking omission changes score but not default model',()=>{const a=profile('a',10),b=profile('b',10,-2),base=M.project(a,b,now),q=M.project(a,b,now,{researchOmit:'Striking'});assert.ok(base.eligible);assert.notEqual(q.rankScore,base.rankScore);assert.equal(q.coverage,base.coverage);assert.deepEqual(M.project(a,b,now),base)});

test('paired UFC omission supports both factors, rejects all omitted and leaves default unchanged',()=>{const a=profile('a',10),b=profile('b',10,-2),base=M.project(a,b,now),keys=base.factors.map(f=>f.label);assert.ok(keys.length>=2);assert.equal(M.project(a,b,now,{researchOmit:keys}),null);assert.deepEqual(M.project(a,b,now,{researchOmit:[keys[0]]}),M.project(a,b,now,{researchOmit:keys[0]}));assert.deepEqual(M.project(a,b,now),base);});
test('missing or contradictory UFC counts cannot dilute measured rate or create fictitious zero',()=>{
 const a={date:'2026-01-01',boutKey:'a',won:true,stats:{seconds:300,sl:20,sa:40,al:8,aa:10}};
 const b={date:'2026-02-01',boutKey:'b',won:false,stats:{seconds:600,al:12,aa:10}};
 const q=M.summarize([a,b],now);
 assert.equal(q.metrics.strikesLandedPerMinute,4);
 assert.equal(q.metrics.strikingAccuracy,.5);
 assert.ok(Math.abs(q.metrics.strikingDefense-.2)<1e-9);
 assert.equal(q.metrics.takedownsPer15,undefined);
 assert.equal(M.summarize([a,{...a,won:false},b],now).recent.n,1);
 assert.equal(M.project({...profile('a',10),observedAt:'2027-01-01'},profile('b',10),now),null);
});

test('sport-specific late response modifies only the existing factor, conditional on opponent early pace',()=>{
 const at=Date.parse('2027-01-01'),hist=(fighterId,prefix,against,late)=>({fighterId,name:fighterId,history:Array.from({length:8},(_,i)=>({boutKey:prefix+i,date:'2026-11-'+String(i+1).padStart(2,'0'),won:i%2===0,stats:{seconds:900,sl:60,al:30,sa:90,aa:60,tl:2,ta:4,ol:1,oa:4,sub:1,earlySeconds:300,earlySl:20,earlyAl:against,lateSeconds:300,lateSl:late,lateAl:10}}))});
 const a=hist('ufcstats:a','a',18,28),b=hist('ufcstats:b','b',19,12);
 const old=M.project(a,b,Date.parse('2026-12-30')),next=M.project(a,b,at);
 assert.ok(next.counterResponse.sides.every(s=>s.matched===8));assert.ok(next.counterResponse.weight<.3);
 assert.equal(next.coverage,old.coverage);
 assert.equal(next.factors.find(x=>x.label==='Late-round performance').weight,old.factors.find(x=>x.label==='Late-round performance').weight);
 const mismatch=hist('ufcstats:b','c',45,12);
 assert.equal(M.counterResponse(a,mismatch,at),null);
 assert.equal(M.counterResponse(a,b,Date.parse('2026-12-30')),null);
 const duplicates={...b,history:b.history.map((r,i)=>({...r,boutKey:'a'+i}))};
 assert.equal(M.counterResponse(a,duplicates,at),null);
});
