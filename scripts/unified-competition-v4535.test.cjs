'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{predict,evaluate}=require('./unified-competition-v4535.cjs');
const p={"id":"p1","scope":"nba","kind":"matchup","gameId":"g","modelVersion":"m","kickoff":"2026-12-09T00:00:00Z","capturedAt":"2026-12-08T00:00:00Z","sides":[{"id":"a"},{"id":"b"}],"winnerId":"a","factors":[{"label":"Recent scoring advantage","favors":"a","strength":2},{"label":"Recent scoring advantage","favors":"a","strength":2},{"label":"Confirmed lineup availability","favors":"b","strength":1.8},{"label":"Kalshi market favorite","favors":"a","strength":100}]},r={"id":"p1","status":"miss","actualWinnerId":"b","observedAt":"2026-12-09T03:00:00Z"},at=Date.parse(p.capturedAt),after=Date.parse('2026-12-10T00:00:00Z');
test('independent bounded factor families, dedup, market exclusion and changed pick',()=>{const c=predict(p,at);assert.equal(c.groups.offense[0],2);assert.equal(Object.keys(c.groups).length,2);assert.equal(c.candidates[1].pick,'b');assert.equal(predict(p,after),null)});
test('paired results dedup, reject late captures and conflicting or pregame outcomes',()=>{const c=predict(p,at),key='nba|matchup|m|matchup-personnel-v1';assert.equal(evaluate([c,c],[p],[r],after).groups[key].paired.candidateHits,1);assert.equal(evaluate([c],[p],[{...r,observedAt:p.capturedAt}],after).groups[key].paired.n,0);assert.equal(evaluate([{...c,baseline:'b'}],[p],[r],after).invalidCaptures,1);assert.equal(evaluate([c],[p],[r,{...r,status:'hit'}],after).conflictingResults,1);assert.equal(evaluate([c],[p],[r],after).groups[key].productionEligible,false)});

test('recovered V102 exact enumeration matches the original uniform draw formula',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),M=require('./unified-competition-v4535.cjs');
 const a=[{scored:10,allowed:30},{scored:40,allowed:12},{scored:30,allowed:21}],h=[{scored:12,allowed:19},{scored:50,allowed:7},{scored:10,allowed:8}];
 // Feed every pair exactly once into the old actual function.
 let i=0;const sequence=a.flatMap((_,j)=>h.flatMap((_,k)=>[(j+.5)/a.length,(k+.5)/h.length]));
 const math=Object.create(Math);math.random=()=>sequence[i++];const ctx={window:{},Math:math,v62AnalyzeTeamSport:()=>{},v62TeamHistory:()=>{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../v102-ncaa-simulation.js'),'utf8'),ctx);
 const old=ctx.window.CurrentscyNCAASimulationV102.trials({scores:a},{scores:h},9),recovered=M.recoveredBootstrap(a,h);
 for(const k of ['awayWinShare','homeWinShare','tieShare','awayScore','homeScore'])assert.equal(recovered[k],old[k]);
 assert.equal(M.recoveredBootstrap(a.slice(0,2),h),null);
});
test('legacy replay has a strict 48-hour historical embargo and excludes invalid sources',()=>{
 const M=require('./unified-competition-v4535.cjs'),day=86400000,begin=Date.parse('2026-09-01T00:00Z');
 const row=(i,away='a',home='h')=>({sport:'ncaa-football',eventKey:'g'+i,completed:true,scheduledStart:new Date(begin+i*3*day).toISOString(),observedAt:new Date(begin+i*3*day+3600000).toISOString(),sourceUrl:'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=20260901',teams:[{sourceTeamId:away,homeAway:'away',score:'30',winner:true},{sourceTeamId:home,homeAway:'home',score:'10',winner:false}]});
 const rows=Array.from({length:8},(_,i)=>row(i)),r=M.legacyReplay([...rows,{...row(9),sourceUrl:'https://example.test'}],begin+40*day);
 assert.equal(r.games,8);assert.equal(r.eligible,5);assert.equal(r.paired.n,5);assert.equal(r.paired.baselineHits,5);assert.equal(r.paired.candidateHits,5);assert.equal(r.productionEligible,false);
 assert.equal(M.legacyReplay(rows,begin+7*day).eligible,0);
});
