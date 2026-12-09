const {test}=require('node:test'),assert=require('node:assert/strict');
const p=require('./period-score.js');
const dates=['2026-11-22T20:00:00Z','2026-11-29T20:00:00Z','2026-12-01T20:00:00Z'];
const game=(q,opp,i=0)=>({date:dates[i],quarters:q,opponentQuarters:opp,
 scored:q.reduce((a,b)=>a+b,0),allowed:opp.reduce((a,b)=>a+b,0)});
const away=dates.map((_,i)=>game([7,3,7,10],[3,7,0,7],i));
const home=dates.map((_,i)=>game([0,10,3,7],[10,0,7,0],i));
const forecast={awayScore:28,homeScore:18}; // independent baseline
const fit=(sport='nfl',a=away,h=home)=>p.predictHistorical(sport,a,h,{kickoff:'2026-12-06T18:00:00Z'});
test('Football historical averages are withheld until event evidence is available',()=>{const model=fit();assert.ok(model);const series=p.build('nfl',{...forecast,periodModel:model});assert.equal(series.kind,'unavailable');assert.equal(series.rows.length,0);assert.match(series.note,/drive-level/);});
test('without completed quarter history it refuses to create fantasy score checkpoints',()=>{
 let result=p.build('nfl',forecast);
 assert.equal(result.kind,'unavailable');
 assert.equal(result.rows.length,0);
 assert.match(result.note,/No proportional estimates substituted/);
 const insufficient=fit('nfl',away.slice(0,2),home);
 assert.equal(insufficient,null);
 assert.equal(p.build('nfl',{...forecast,periodModel:insufficient}).kind,'unavailable');
});
test('outcome histories later than kickoff are excluded, preventing future data leakage',()=>{
 const future=game([45,45,45,45],[0,0,0,0]);
 future.date='2026-12-10T20:00:00Z';
 assert.deepEqual(fit('nfl',[...away,future],home).periodAway,fit().periodAway);
 const noValid=p.predictHistorical('nfl',away,home,{kickoff:'2026-11-01T00:00:00Z'});
 assert.equal(noValid,null);
});
test('valid opponent period-allowed observations and completed total consistency are enforced',()=>{
 const corrupted=game([7,3,7,10],[3,7,0,7]);corrupted.scored=200;
 const broken=fit('nfl',[corrupted,...away.slice(0,2)],home);
 assert.equal(broken,null);
 const tampered=fit('nfl',away,[{...home[0],opponentQuarters:[1,1,1,1]},...home.slice(1)]);
 assert.equal(tampered,null);
});
test('basketball and college football predict quarter-stage scoring with non-proportional estimates',()=>{
 for(const sport of ['nba']){
  const model=fit(sport),result=p.build(sport,{periodModel:model,awayScore:91,homeScore:92});
  assert.equal(result.kind,'period-model');
  assert.deepEqual(result.rows.map(x=>x.label),['End Q1','Halftime','End Q3','Final']);
  assert.deepEqual(result.final,{away:91,home:92});
  assert.equal(p.build('ncaa',{...forecast,periodModel:fit('ncaa')}).kind,'unavailable');
 }
});
test('men’s college basketball and soccer independently estimate half-time and full time if half scores exist',()=>{
 const a=dates.map((_,i)=>game([1,0],[0,1],i));
 const h=dates.map((_,i)=>game([0,1],[1,0],i));
 for(const sport of ['ncaab','soccer']){
  const model=fit(sport,a,h);
  assert.ok(model);
  const r=p.build(sport,{periodModel:model,awayScore:3,homeScore:2});
  assert.deepEqual(r.rows.map(x=>x.label),['Halftime',sport==='soccer'?'Full time':'Final']);
  assert.equal(r.rows[0].periodTotal,r.rows[0].total);
  assert.equal(r.rows[1].periodTotal,r.rows[1].total-r.rows[0].total);
 }
});
test('NHL scores periods and MLB innings are estimated separately from observed segment scores',()=>{
 const a3=dates.map((_,i)=>game([1,0,2],[0,1,1],i));
 const h3=dates.map((_,i)=>game([0,1,1],[1,0,0],i));
 const hockey=p.build('nhl',{periodModel:fit('nhl',a3,h3),awayScore:3,homeScore:2});
 assert.deepEqual(hockey.rows.map(x=>x.label),['End P1','End P2','End P3 / Regulation']);
 const a9=dates.map((_,i)=>game([1,0,0,0,1,0,0,0,1],[0,1,0,0,0,0,0,1,0],i));
 const h9=dates.map((_,i)=>game([0,0,1,0,0,1,0,0,0],[1,0,0,0,1,0,0,0,0],i));
 const model=fit('mlb',a9,h9);
 const baseball=p.build('mlb',{periodModel:model,awayScore:3,homeScore:2});
 assert.deepEqual(baseball.rows.map(x=>x.label),Array.from({length:9},(_,i)=>'After '+(i+1)+' inning'+(i?'s':'')));
 assert.equal(baseball.rows[1].total,baseball.rows[0].total+baseball.rows[1].periodTotal);
 assert.match(baseball.note,/extra innings/);
});
test('sparse MLB runs are cumulatively rounded without inventing one run every inning',()=>{
 const a9=dates.map((_,i)=>game([1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],i));
 const h9=dates.map((_,i)=>game([1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],i));
 const model=fit('mlb',a9,h9);
 assert.equal(model.totalAway,1);
 assert.equal(model.periodAway.reduce((x,y)=>x+y,0),1);
});
test('UFC and tennis never pretend a statistical points score predicts rounds or sets',()=>{
 const mma=p.build('ufc',null,{rounds:5}),tennis=p.build('tennis',null,{bestOf:5});
 assert.equal(mma.kind,'structure-only');assert.equal(tennis.kind,'structure-only');
 assert.ok(mma.rows.every(r=>r.away===null));assert.ok(tennis.rows.every(r=>r.home===null));
});
test('unrecognized sports and incomplete metadata cannot produce manufactured estimates',()=>{
 assert.equal(p.build('unknown',{awayScore:20,homeScore:10}),null);
 assert.equal(p.predictHistorical('ufc',away,home),null);
 assert.equal(p.predictHistorical('nfl',away,home,{kickoff:'not a date'}),null);
 assert.equal(p.build('nba',{periodModel:{model:'fake',periodAway:[3],periodHome:[4]}}).kind,'unavailable');
});

test('NHL retains verified regulation lines from overtime games and rejects corrupt lines',()=>{
 const teams=[{homeAway:'away',score:'3',linescores:[1,0,1,1].map(value=>({value}))},{homeAway:'home',score:'2',linescores:[0,1,1,0].map(value=>({value}))}];
 assert.deepEqual(p.hockeyRegulation(teams),[[1,0,1],[0,1,1]]);
 assert.equal(p.hockeyRegulation([{...teams[0],score:'4'},teams[1]]),null);
 assert.equal(p.hockeyRegulation([{...teams[0],linescores:[{value:1},{value:null},{value:1},{value:1}]},teams[1]]),null);
 const a=dates.map((_,i)=>({...game([1,0,1],[0,1,1],i),scored:3,hockeyRegulationVerified:true,regulationScored:2,regulationAllowed:2}));
 const h=dates.map((_,i)=>({...game([0,1,1],[1,0,1],i),allowed:3,hockeyRegulationVerified:true,regulationScored:2,regulationAllowed:2}));
 const model=fit('nhl',a,h);assert.ok(model);
 const r=p.build('nhl',{periodModel:model,awayScore:5,homeScore:3});
 assert.deepEqual(r.final,{away:2,home:2});assert.equal(r.basis,'independent-regulation-profile');
 assert.equal(p.predictHistorical('nba',a,h,{kickoff:'2026-12-06T18:00:00Z'}),null);
});

test('reused history cohorts preserve the prior per-period calculation across every score sport',()=>{
 const kickoff='2026-12-06T18:00:00Z',cutoff=Date.parse(kickoff);
 for(const sport of ['nfl','ncaa','nba','ncaab','soccer','nhl','mlb']){
  const n=p.config[sport].segments;
  function history(offset){
   return Array.from({length:15},(_,i)=>{
    const q=Array.from({length:n},(_,j)=>(i*3+j+offset)%5);
    const opp=Array.from({length:n},(_,j)=>(i+j*2+offset)%4);
    const r={date:new Date(Date.UTC(2026,10,15+i)).toISOString(),quarters:q,opponentQuarters:opp,
     scored:q.reduce((a,b)=>a+b,0),allowed:opp.reduce((a,b)=>a+b,0)};
    if(i===12)r.scored+=100; // exclude only invalid attack sample
    if(i===13)r.date='2026-12-10T00:00:00Z';
    if(i===14)r.date='invalid';
    if(sport==='nhl'&&i===10){r.hockeyRegulationVerified=true;r.regulationScored=r.scored;r.regulationAllowed=r.allowed;r.scored++;}
    return r;
   }).reverse();
  }
  const a=history(0),h=history(2);
  function prior(rows,field,index){
   const selected=rows.filter(r=>Number.isFinite(Date.parse(r.date))&&Date.parse(r.date)<cutoff&&p.historySegments(r,field,n,sport))
    .sort((x,y)=>Date.parse(y.date)-Date.parse(x.date)).slice(0,10);
   let sum=0,weight=0;
   for(let i=0;i<selected.length;i++){
    const w=selected.length-i;sum+=p.historySegments(selected[i],field,n,sport)[index]*w;weight+=w;
   }
   return {mean:sum/weight,n:selected.length};
  }
  const expectedAway=[],expectedHome=[],samples=[];
  for(let i=0;i<n;i++){
   const aa=prior(a,'quarters',i),hd=prior(h,'opponentQuarters',i);
   const ha=prior(h,'quarters',i),ad=prior(a,'opponentQuarters',i);
   expectedAway.push((aa.mean+hd.mean)/2);expectedHome.push((ha.mean+ad.mean)/2);
   samples.push({awayAttack:aa.n,homeDefense:hd.n,homeAttack:ha.n,awayDefense:ad.n});
  }
  const result=p.predictHistorical(sport,a,h,{kickoff});
  assert.deepEqual(result.expectedAway,expectedAway,sport);
  assert.deepEqual(result.expectedHome,expectedHome,sport);
  assert.deepEqual(result.sample,samples,sport);
 }
});
