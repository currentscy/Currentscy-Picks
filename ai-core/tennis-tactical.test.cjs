const test=require('node:test'),assert=require('node:assert/strict'),T=require('./tennis-tactical.js'),M=require('./tennis.js');
const DAY=86400000,now=Date.parse('2026-12-14T18:00Z'),target={id:'tennis/atp:target',ids:['a','b'],names:['Alpha Player','Beta Player'],stamp:now+DAY,tier:'ATP Challenger',surface:'Hard',bestOf:3};
const rows=Array.from({length:24},(_,i)=>({id:'tennis/atp:'+i,stamp:now-(100-i*3)*DAY,ids:['a','b'],names:target.names,winner:i<10?1:0,completed:true,exceptional:false,surface:'Hard',tier:i<6?'ITF M25':'ATP Challenger',bestOf:3,sets:i<10?[[4,3],[6,6]]:[[6,6],[4,3]],stats:[{servePoints:.64,returnPoints:.40},{servePoints:.60,returnPoints:.36}]}));
test('opponent context is chronological, shrunk and tier specific',()=>{
 const idx=T.index(rows,now),q=T.opponentContext(target,idx,now),a=q.players[0];
 assert.equal(q.tier,'challenger');assert.equal(idx.players.get('a')[0].expected,null);assert.ok(a.adjusted.n>=5);assert.ok(a.sameTier.n>=5);assert.ok(a.comparableStyle.n>=5);assert.ok(a.adjusted.value>0);assert.ok(Math.abs(a.adjusted.value)<1);
 const future={...rows[0],id:'future',stamp:now-DAY,winner:1};assert.deepEqual(T.opponentContext(target,T.index([...rows,future],now),now),q);
 assert.equal(T.opponentContext(target,idx,now-3*DAY),null);
 const noStats=T.opponentContext(target,T.index(rows.map(m=>({...m,stats:[{},{}]})),now),now);assert.equal(noStats.players[0].opponentStyle,null);assert.equal(noStats.players[0].comparableStyle.value,null);
});
test('challenger replaces existing weights without modifying baseline or forcing sparse picks',()=>{
 const features=[{label:'Historical strength',weight:10,value:.5},{label:'Court surface',weight:20,value:.5},{label:'Opponent-adjusted form',weight:20,value:.2},{label:'Comparable opponent strength',weight:15,value:.2}],base={target,matchId:target.id,version:M.VERSION,forecastId:target.id+'|'+M.VERSION,asOf:new Date(now).toISOString(),winner:0,score:M.featureScore(features),coverage:65,summaries:[{n:24},{n:24}],features,sets:[0,0,null],setScores:[null,null,null]};
 const idx=T.index(rows,now),q=T.challenge(base,idx,now);assert.ok(q.model);assert.equal(q.model.coverage,base.coverage);assert.deepEqual(q.model.features.map(f=>f.weight),features.map(f=>f.weight));assert.equal(base.features[2].value,.2);assert.equal(T.challenge({...base,winner:null},idx,now).model,null);assert.equal(T.challenge(base,T.index(rows.slice(0,2),now),now).model,null);
});

test('measured comparable serving and returning rates use chronological opponent profiles and suppress sparse evidence',()=>{
 const q=T.inspect(target,T.index(rows,now),now),a=q.players[0];
 assert.ok(a.comparableRates.servePoints.n>=5);assert.ok(a.comparableRates.returnPoints.n>=5);
 assert.ok(Math.abs(a.comparableRates.servePoints.value-.64)<1e-9);
 assert.ok(Math.abs(a.comparableRates.returnPoints.value-.40)<1e-9);
 assert.equal(a.comparableRates.servePoints.scope,'matching recorded court');
 assert.ok(q.matchups.some(x=>x.label==='Serve vs return points'&&x.sameScope));
 const sparse=T.inspect(target,T.index(rows.slice(0,4),now),now);
 assert.equal(sparse.players[0].comparableRates.servePoints.value,null);
 const future={...rows[0],id:'future',stamp:now-DAY,stats:[{servePoints:.1,returnPoints:.1},{servePoints:.9,returnPoints:.9}]};
 assert.deepEqual(T.inspect(target,T.index([...rows,future],now),now),q);
 const html=M.tacticalPanel({target,tactical:q});assert.match(html,/Measured performance against similar opponents/);assert.match(html,/64.0%/);
});

test('same-court counter style changes a bounded winner-model factor, not weights or market data',()=>{
 const S=require('./tennis-surface.js'),Comp=require('./tennis-model-competition.js'),ratings=S.state();
 for(const id of target.ids){ratings.overall.set(id,{r:1500,n:25});ratings.surfaces.set(id+'|Hard',{r:1500,n:15});}
 const synthetic=(id,reverse=false)=>Array.from({length:14},(_,i)=>{
  const similar=i<7,positive=(id==='a')!==reverse,high=similar===positive;
  return {stamp:now-(65-i*3)*DAY,opponent:'opp-'+id+'-'+(similar?'s':'r')+'-'+i%4,court:'Hard',tier:'challenger',opponentRating:1500,opponentCourtStyle:{n:9,serve:similar?.63:.76,ret:similar?.37:.50},expected:.5,won:i%2===0,stats:{servePoints:high?.72:.58,returnPoints:high?.44:.30}};
 });
 const style=(id,court)=>court==='Hard'||!court?{n:12,serve:.63,ret:.37}:null;
 const idx={cutoff:now-2*DAY,ratings,players:new Map(target.ids.map(id=>[id,synthetic(id)])),style};
 const features=[{label:'Historical strength',weight:10,value:.5},{label:'Court surface',weight:20,value:.5},{label:'Serve and return',weight:25,value:.2}],base={target,matchId:target.id,version:M.VERSION,forecastId:target.id+'|'+M.VERSION,asOf:new Date(now).toISOString(),winner:0,score:M.featureScore(features),coverage:55,summaries:[{n:25},{n:25}],features,sets:[0,0,null],setScores:[null,null,null]};
 const q=T.challenge(base,idx,now),p=q.model;
 assert.ok(p);assert.match(p.version,/opponent-context-v2$/);
 assert.deepEqual(q.evidence.matchedCounter,['servePoints','returnPoints']);
 const a=q.evidence.players[0].counterStyle.servePoints,b=q.evidence.players[1].counterStyle.servePoints;
 assert.equal(a.similar.n,7);assert.equal(a.reference.n,7);assert.ok(a.value>0&&b.value<0);
 assert.ok(p.score>base.score);
 assert.deepEqual(p.features.map(f=>f.weight),base.features.map(f=>f.weight));assert.equal(p.coverage,55);
 assert.ok(p.features[2].value-base.features[2].value<=.12+1e-9);assert.equal(base.features[2].value,.2);
 const flipped=T.challenge(base,{...idx,players:new Map(target.ids.map(id=>[id,synthetic(id,true)]))},now).model;
 assert.ok(flipped.score<base.score);
 const selected=Comp.select(base,{opponentContext:{model:p,signature:p.version}},null,now);
 assert.equal(selected.modelCompetition.chosen,'baseline');assert.equal(selected.modelCompetition.picks.opponentContext,p.winner);
 assert.equal(selected.score,base.score);
 const future={...idx,cutoff:now-DAY};assert.equal(T.challenge(base,future,now).model,null);
 const repeated={...idx,players:new Map(target.ids.map(id=>[id,synthetic(id).map(r=>({...r,opponent:'same-player'}))]))};
 assert.deepEqual(T.opponentContext(target,repeated,now).matchedCounter,[]);assert.equal(T.challenge(base,repeated,now).model,null);
 const incompatible={...idx,players:new Map(target.ids.map(id=>[id,synthetic(id).map(r=>({...r,court:'Grass'}))]))};
 assert.deepEqual(T.opponentContext(target,incompatible,now).matchedCounter,[]);
 assert.equal(T.challenge({...base,target:{...target,surfaceInferred:true}},idx,now).model,null);
 const panel=M.tacticalPanel({target,tactical:{...T.inspect(target,idx,now),players:target.ids.map(id=>({id}))}});
 assert.match(panel,/Same-court counter-style response/);
});

test('verified first-set response is a bounded comparable-opponent adjustment without point statistics',()=>{
 const S=require('./tennis-surface.js'),ratings=S.state();
 for(const id of target.ids){ratings.overall.set(id,{r:1500,n:25});ratings.surfaces.set(id+'|Hard',{r:1500,n:15});}
 const synthetic=(id,reverse=false)=>Array.from({length:16},(_,i)=>{
   const wonFirst=i<8,positive=(id==='a')!==reverse,won=positive?i%4!==0:i%4===0;
   return {stamp:now-(65-i*3)*DAY,opponent:'peer-'+id+'-'+i%4,opponentRating:1500,expected:.5,won,court:'Hard',tier:'challenger',format:'standard|3',sets:[{won:wonFirst},{won:!wonFirst},{won}],stats:{}};
 });
 const features=[{label:'Historical strength',weight:10,value:.85},{label:'Court surface',weight:20,value:.85},{label:'Comparable opponent strength',weight:15,value:0},{label:'Opponent-adjusted form',weight:20,value:0}],base={target,matchId:target.id,version:M.VERSION,forecastId:target.id+'|'+M.VERSION,asOf:new Date(now).toISOString(),winner:0,score:M.featureScore(features),coverage:65,summaries:[{n:25},{n:25}],features,sets:[0,0,null],setScores:[null,null,null]};
 const idx={cutoff:now-2*DAY,ratings,players:new Map(target.ids.map(id=>[id,synthetic(id)])),style:()=>null};
 const q=T.challenge(base,idx,now);
 assert.deepEqual(q.evidence.matchedCounter,[]);assert.deepEqual(q.evidence.matchedState,['wonFirst','lostFirst']);
 assert.match(q.model.version,/opponent-context-v2$/);
 const a=q.evidence.players[0].firstSetResponse,b=q.evidence.players[1].firstSetResponse;
 assert.equal(a.lostFirst.n,8);assert.equal(a.lostFirst.w,6);assert.equal(b.lostFirst.w,2);
 const mismatched={...idx,players:new Map(target.ids.map(id=>[id,synthetic(id).map(r=>({...r,format:'standard|5'}))]))};
 const prior=T.challenge(base,mismatched,now);
 assert.deepEqual(prior.evidence.matchedState,[]);assert.ok(prior.model);assert.match(prior.model.version,/opponent-context-v1$/);
 assert.notEqual(q.model.features[2].value,prior.model.features[2].value);
 assert.ok(Math.abs(q.model.features[2].value-prior.model.features[2].value)<=.03+1e-9);
 assert.deepEqual(q.model.features.map(f=>f.weight),base.features.map(f=>f.weight));
 const flipped=T.challenge(base,{...idx,players:new Map(target.ids.map(id=>[id,synthetic(id,true)]))},now);
 assert.ok(flipped.model.features[2].value<q.model.features[2].value);
 const futureRows={...idx,players:new Map(target.ids.map(id=>[id,synthetic(id).map(r=>({...r,stamp:now-DAY}))]))};
 assert.deepEqual(T.opponentContext(target,futureRows,now).matchedState,[]);
 const invalidFormat={...base,target:{...target,bestOf:null}};
 assert.deepEqual(T.opponentContext(invalidFormat.target,idx,now).matchedState,[]);
 const panel=M.tacticalPanel({target,tactical:{...T.inspect(target,idx,now),players:target.ids.map(id=>({id}))}});
 assert.match(panel,/First-set response vs comparable opponents/);
});
test('index excludes invalid, future and conflicting observed set paths from response evidence',()=>{
 const valid={...rows[0],id:'tennis/atp:valid',stamp:now-45*DAY,winner:0,sets:[[3,6,6],[6,4,2]]};
 const contradictory={...valid,sets:[[6,6],[4,4]]};
 const invalid={...valid,id:'tennis/atp:invalid',sets:[[3,6],[6,4]],winner:0};
 const future={...valid,id:'tennis/atp:future',stamp:now-DAY};
 const reversed={...valid,ids:[...valid.ids].reverse(),names:[...valid.names].reverse(),sets:[...valid.sets].reverse(),winner:1};
 const a=T.index([valid,reversed],now).players.get('a');
 assert.equal(a.length,1);assert.equal(a[0].sets[0].won,false);assert.equal(a[0].sets.length,3);
 const b=T.index([valid,contradictory,invalid,future],now).players.get('a');
 assert.equal(b.length,2);assert.ok(b.every(r=>r.sets===null));
});
