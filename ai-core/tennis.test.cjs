const test=require('node:test'),assert=require('node:assert/strict'),M=require('./tennis.js');
const day=86400000,now=Date.parse('2026-12-04T12:00:00Z');
const t={id:'tennis/wta:target',stamp:now+day,ids:['a','b'],names:['A','B'],surface:'Hard',bestOf:3,ranks:[10,50]};
function rows(){return Array.from({length:12},(_,i)=>[0,1].map(k=>({id:i+':'+k,stamp:now-(30-i)*day+k*1000,ids:[k?'b':'a','op'+i+k],winner:k?1:0,completed:true,exceptional:false,surface:'Hard',bestOf:3,sets:k?[[2,3],[6,6]]:[[6,6],[2,3]],stats:[{},{}]}))).flat()}
test('evidence coverage, no fabricated serve metrics or calibrated odds',()=>{const p=M.build(t,rows(),now);assert.equal(p.winner,0);assert.equal(p.calibrated,false);assert.equal(p.summaries[0].stat.firstServe.value,null);assert.equal(p.summaries[0].form[1].w,10);assert.equal(p.projected,'2–0');assert.match(M.render(p),/Not a probability/);assert.match(M.render(p),/Win probability: unavailable/)});
test('sparse, future and retired matches cannot force a winner',()=>{const p=M.build(t,[...rows().slice(0,2),{...rows()[3],stamp:now+day},{...rows()[4],exceptional:true}],now);assert.equal(p.winner,null);assert.ok(p.sets.every(x=>x===null))});
test('normalize grouped match ID, surface, ranks and explicit rates',()=>{const a={athlete:{id:'a',displayName:'A'},curatedRank:{current:5},winner:true,statistics:[{name:'firstServePointsWon',displayValue:'30/40'}],linescores:[{value:6},{value:6}]};const b={athlete:{id:'b',displayName:'B'},linescores:[{value:2},{value:3}]};const out=M.normalize({events:[{name:'Test',groupings:[{competitions:[{id:'x',date:'2026-12-01',surface:'hard court',status:{type:{completed:true}},competitors:[a,b]}]}]}]},'tennis/wta','source');assert.equal(out[0].stats[0].firstServe,.75);assert.equal(out[0].seeds[0],5);assert.equal(out[0].surface,'Hard');assert.equal(out[0].winner,0)});
test('settlement respects identities, cutoff, and does not grade unplayed sets',()=>{const p=M.build(t,rows(),now),m={...t,ids:['b','a'],winner:1,completed:true,sets:[[2,4],[6,6]]};const r=M.evaluate([p,{...p,asOf:new Date(now+2*day).toISOString()}],[m]);assert.equal(r.overall.n,1);assert.equal(r.overall.correct,1);assert.equal(r.overall.setN,2);assert.equal(r.overall.scoreCorrect,1);assert.equal(r.calibrated,false)});
test('HTML integration and release label',()=>{const s=require('node:fs').readFileSync('index.html','utf8');const release=s.match(/BUILD [Vv](\d+)\.(\d+)(?:\.(\d+))?(?:\.\d+)?(?=<\/div>)/);assert.ok(release,'Valid homepage release label');const [,major,minor,patch='0']=release;assert.ok(+major>4||+major===4&&(+minor>2||+minor===2&&+patch>=5),'Tennis integration release must be V4.2.5 or later');assert.match(s,/ai-core\/tennis\.js/);assert.match(s,/CurrentscyTennis\.render/);assert.doesNotMatch(s,/Recent match form · provisional picks/);});

test('exact set scores require sufficient observed set scores',()=>{const p=M.build(t,rows(),now);assert.equal(p.setScores[0],null);assert.equal(p.setScores[1],null);assert.equal(p.setScores[2],null)});

test('compact view has two cards, collapsed research, no repeated unknown rows',()=>{const p=M.build(t,rows(),now),h=M.render(p),main=h.split('<details')[0];assert.equal((main.match(/<section /g)||[]).length,2);assert.match(h,/<details class="tennis-more prediction-fold" data-pred-fold="tennis-stats"><summary>/);assert.doesNotMatch(main,/First serve points won|1st serve points won|Current ranking|Tactical advantage|Adaptive learning|Not verified/);assert.match(main,/Model edge/);assert.match(main,/Data coverage/);assert.doesNotMatch(main,/Last 10/);assert.match(h,/Last 10/);assert.match(h,/Tour singles rankings/);assert.match(h,/Data gaps/);assert.doesNotMatch(h,/<details[^>]*\bopen\b/);});
test('verified first-serve and deciding-set evidence remains visible when present',()=>{const p=M.build(t,rows(),now);p.summaries[0].stat.firstServe={value:.75,n:5};p.summaries[1].stat.firstServe={value:.60,n:5};p.summaries[0].deciding={w:2,n:3};p.summaries[1].deciding={w:1,n:3};const h=M.render(p),stats=h.slice(h.indexOf('<details class="tennis-more'),h.indexOf('<details class="tennis-technical">'));assert.match(stats,/1st serve points won/);assert.match(stats,/Deciding sets/);});

test('simulation stops at winning set and keeps coherent result',()=>{const s=M.simulate([.4,.3,.2],3,0);assert.equal(s.projected,'2–0');assert.equal(s.sets[2],null);assert.ok(Math.abs(s.distribution.reduce((a,b)=>a+b.relativeMass,0)-1)<1e-9)});
test('backtest and calibration are shadow only',()=>{const b=M.backtest(rows(),20);assert.equal(b.productionEligible,false);assert.equal(M.calibration([],[]).productionEligible,false)});

test('recent matches count in production but are embargoed in replay',()=>{const h=rows();h.push({...h[0],id:'new',stamp:now-day});assert.equal(M.build(t,h,now).historyCount,h.length);assert.equal(M.build(t,h,now,null,2*day).historyCount,h.length-1)});

test('technical notes are separately collapsed beneath actual player stats',()=>{const p=M.build(t,rows(),now),report={backtest:{wta:{holdout:12,baseline:{n:12,correct:7},candidate:{n:12,correct:8}}}},h=M.render(p,report),outer=h.indexOf('<details class="tennis-more prediction-fold"'),inner=h.indexOf('<details class="tennis-technical">');assert.ok(outer>=0&&inner>outer);const visible=h.slice(outer,inner);assert.match(visible,/Days since last recorded match/);assert.doesNotMatch(visible,/Data gaps|Historical samples|Model results|Backtest|Calibration|Win probability/);assert.match(h.slice(inner),/Technical notes &amp; sources/);assert.match(h.slice(inner),/Data gaps/);assert.match(h.slice(inner),/Backtest/);assert.doesNotMatch(h,/<details[^>]*\bopen\b/);});

test('only named distinct tennis players are accepted, including accented names',()=>{assert.ok(M.confirmedPair(['10','20'],['Zhang Shuai','Aliona Falei']));assert.ok(M.confirmedPair(['10','20'],['Ipek Öz','Teodora Kostović']));for(const names of [['TBD','TBD'],['A','T.B.D.'],['A','To Be Determined'],['A','Qualifier 1'],['A','Winner of Match 3'],['A','BYE'],['A',''],['A','A']])assert.equal(M.confirmedPair(['10','20'],names),false,names.join('/'));assert.equal(M.confirmedPair(['10','10'],['A','B']),false)});
test('scoreboard normalization drops unassigned bracket slots even when IDs differ',()=>{const a=(id,name)=>({athlete:{id,displayName:name}}),c=(id,names)=>({id,date:'2026-12-05T15:00:00Z',competitors:names.map((n,i)=>a(String(i+1),n))});const rows=M.normalize({events:[{competitions:[c('real',['Zhang Shuai','Aliona Falei']),c('empty',['TBD','TBD']),c('half',['Clara Burel','TBD'])]}]},'tennis/wta','fixture');assert.equal(rows.length,1);assert.equal(rows[0].id,'tennis/wta:real')});

test('French court names and official dated tournament metadata',()=>{assert.equal(M.surface('Dur intérieur'),'Hard');assert.equal(M.surface('Terre battue'),'Clay');assert.equal(M.surface('Gazon'),'Grass');const m={id:'tennis/wta:limoges',tournament:'Open BLS de Limoges',stamp:Date.parse('2026-12-14T15:00Z')};assert.equal(M.officialMetadata(m).surface,'Hard');assert.equal(M.officialMetadata(m).surfaceInferred,false);assert.equal(M.officialMetadata({...m,stamp:Date.parse('2027-12-14T15:00Z')}).surface,undefined)});
test('supplemental completed scores preserve player identity',()=>{const S=require('./tennis-sources.js');assert.deepEqual(S.completedSets('6-4 4-6 7-6(5)',1),{sets:[[4,6,6],[6,4,7]],bestOf:3});assert.deepEqual(S.completedSets('4-6 2-6',0),{sets:[[6,6],[4,2]],bestOf:3});assert.equal(S.completedSets('6-2 6-3 RET',0),null);assert.equal(S.completedSets('6-4 4-6 10-8',0),null)});

test('authoritative archive survives verified reschedules without changing original winner',()=>{
 const base=M.build(t,rows(),now),later={...base,forecastId:'later',asOf:new Date(now+1000).toISOString(),winner:1},shadow={...base,forecastId:'shadow',asOf:new Date(now-1000).toISOString(),winner:1,competitionShadow:true};
 assert.equal(M.authoritativeForecast([later,shadow,base],{...t,stamp:t.stamp+3600000},now+2000),base);
 assert.equal(M.authoritativeForecast([base],{...t,stamp:t.stamp+4*day},now),null);
 assert.equal(M.authoritativeForecast([base],{...t,stamp:now-1000},now),null);
 assert.equal(M.authoritativeForecast([base],{...t,ids:['b','a']},now),null);
 assert.equal(M.fixtureMatches(base,{...t,stamp:t.stamp+3600000},now,false),false);
 assert.equal(base.target.stamp,t.stamp);
});

test('workload counts observed games and actual recovery, not scheduled gaps or unknown durations',()=>{
 const h={...rows()[0],id:'played',stamp:now-2*day,actualStart:now-2*day+3600000,actualEnd:now-2*day+3*3600000};
 const z={...h,id:'partial',stamp:now-day,actualStart:null,actualEnd:null,completed:true,exceptional:true,status:'retired',sets:[[2],[1]]};
 const w={...h,id:'walkover',stamp:now-day/2,exceptional:true,status:'walkover',sets:[[],[]]};
 const p=M.matchIntelligence(t,[h,h,z,w,{...h,id:'future',stamp:now+1000}],now).players[0];
 assert.equal(p.observedMatches7,2);assert.equal(p.observedGames7,17);assert.equal(p.observedMinutes7,120);assert.equal(p.durationCoverage7,1);assert.equal(p.recoveryHours,null);assert.equal(p.startGapHours,48);assert.equal(p.recentExceptions.length,2);
 const q=M.matchIntelligence(t,[h],now).players[0];assert.equal(q.recoveryHours,69);assert.equal(q.observedMatches7,1);
});
test('explicit schedule and exceptional states do not qualify as new ranked forecasts',()=>{
 assert.equal(M.matchStatus('STATUS_WALKOVER',{}),'walkover');assert.equal(M.matchStatus('STATUS_POSTPONED',{}),'postponed');
 assert.equal(M.build({...t,schedulePending:true},rows(),now).winner,null);
 assert.equal(M.build({...t,exceptional:true},rows(),now).winner,null);
});
test('post-match audit uses archived factors, correct identity order and excludes exceptional results',()=>{
 const p=M.build(t,rows(),now),end=t.stamp+day;
 const o={forecastId:p.forecastId,matchId:p.matchId,stamp:t.stamp,ids:['b','a'],actualWinner:'b',actualSets:[[6,6],[4,3]],source:'https://site.api.espn.com/apis/site/v2/sports/tennis/wta/scoreboard',observedAt:new Date(end).toISOString(),exceptional:false};
 const q=M.postMatchIntelligence(p,o,end);assert.equal(q.status,'miss');assert.equal(q.actualWinner,1);assert.equal(q.firstSetWinner,1);assert.ok(q.contraryFactors.length);
 assert.equal(M.postMatchIntelligence(p,{...o,exceptional:true,status:'withdrawn',actualWinner:null},end).status,'withdrawn');
 assert.equal(M.postMatchIntelligence(p,{...o,ids:['a','c']},end),null);
 assert.match(M.render(p,{matchIntelligence:{settled:{[p.matchId]:q}}}),/Post-match review/);
});

test('replay selects only evaluation targets while retaining linked supplemental history and embargo',()=>{
 const historical=rows().map(m=>({...m,id:'valuebetennis:'+m.id})),target={...t,winner:0,completed:true,exceptional:false,sets:[[6,6],[2,3]]},filter=m=>m.id.startsWith('tennis/wta:');
 const q=M.backtest([...historical,target],240,filter);
 assert.equal(q.targetCount,1);assert.equal(q.historyCount,25);assert.equal(q.eligible,1);assert.equal(q.holdout,1);assert.equal(q.baseline.correct,1);assert.equal(q.breakdown['surface:Hard'].n,1);assert.equal(q.productionEligible,false);
 assert.equal(M.backtest([target],240,filter).eligible,0);
 const duplicate={...historical[0],winner:1};const c=M.backtest([...historical,duplicate,target],240,filter);assert.equal(c.conflictingFixtures,1);assert.equal(c.historyCount,24);
 const recent=historical.map(m=>({...m,stamp:target.stamp-day}));assert.equal(M.backtest([...recent,target],240,filter).eligible,0);
});

test('fixed WTA sample challenger shrinks correlated evidence without mutating baseline or changing coverage',()=>{
 const p=M.build(t,rows(),now),before=JSON.stringify(p),q=M.wtaSampleChallenger(p,now);
 assert.ok(q);assert.equal(q.coverage,p.coverage);assert.equal(q.calibrated,false);assert.equal(q.winner,0);assert.equal(JSON.stringify(p),before);assert.ok(q.version.endsWith(M.WTA_SAMPLE_VERSION));assert.equal(q.projected,null);
 const a=p.features.find(f=>f.label==='Court surface'),b=q.features.find(f=>f.label==='Court surface');assert.ok(Math.abs(b.value)<Math.abs(a.value));
 assert.equal(M.wtaSampleChallenger({...p,target:{...p.target,surfaceInferred:true}},now),null);assert.equal(M.wtaSampleChallenger(p,now+1),null);assert.equal(M.wtaSampleChallenger({...p,target:{...p.target,id:'tennis/atp:target'}},now),null);
 const C=require('./tennis-model-competition.js'),capture=C.select(p,{wtaSample:{model:q,signature:q.version}},null,now);
 assert.equal(capture.winner,p.winner);assert.equal(capture.modelCompetition.chosen,'baseline');assert.equal(capture.modelCompetition.picks.wtaSample,q.winner);
 const o={forecastId:capture.forecastId,matchId:capture.matchId,stamp:t.stamp,ids:t.ids,actualWinner:'a',observedAt:new Date(t.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/wta/scoreboard'},later=t.stamp+7200000;
 const result=C.rows([capture],[o],later);assert.equal(result.length,1);assert.equal(C.report(result,null,later).profiles[capture.modelCompetition.profile].state,'collecting');
 assert.equal(C.rows([capture],[o,{...o,forecastId:'another',actualWinner:'b'}],later).length,0);
 assert.equal(C.rows([{...capture,competitionShadow:true}],[o],later).length,0);
});

test('cycle-local historical context reuse is exactly equivalent to uncached forecasts across cutoffs',()=>{
 const data=[...rows(),{...rows()[0],id:'recent',stamp:now-1000},{...rows()[1],id:'recent',stamp:now+1000},{...rows()[3],id:'boundary',stamp:now-2*day}],cache=M.buildCache(data);
 for(const [at,embargo,target] of [[now,0,t],[now+100,0,{...t,id:'tennis/wta:other',surface:'Clay'}],[now,2*day,t],[now+10,2*day,t],[now+1000,0,t],[now+1001,0,t],[now+1002,0,t],[now,0,t]]){
  assert.deepEqual(M.build(target,data,at,null,embargo,cache),M.build(target,data,at,null,embargo));
 }
 assert.ok(cache.metrics.hits>=3);assert.ok(cache.metrics.misses>=3);
 const other=rows().slice(0,4);assert.deepEqual(M.build(t,other,now,null,0,cache),M.build(t,other,now));
 cache.clear();const old=cache.metrics.misses;assert.deepEqual(M.build(t,data,now,null,0,cache),M.build(t,data,now));assert.equal(cache.metrics.misses,old+1);
});

test('ESPN singles with missing gender require consistent tour, event, match and athlete UIDs',()=>{
 for(const tour of ['atp','wta']){
  const uid=tour==='atp'?'s:850~l:851':'s:850~l:900',slug=tour==='atp'?'mens-singles':'womens-singles';
  const players=['10','30'].map(id=>({id,uid:uid+'~a:'+id,type:'athlete',athlete:{displayName:'Player Name '+id}}));
  const c={id:'222',uid:uid+'~e:7~c:222',date:new Date(now).toISOString(),type:{slug},competitors:players};
  const j={leagues:[{uid,slug:tour}],events:[{id:'7',uid:uid+'~e:7',competitions:[c]}]};
  const check=()=>M.normalize(j,'tennis/'+tour,'test')[0].tourVerified;
  assert.equal(check(),tour);
  c.type.slug='doubles';assert.equal(check(),null);c.type.slug=slug;
  c.uid+='0';assert.equal(check(),null);c.uid=c.uid.slice(0,-1);
  players[0].athlete.gender=tour==='atp'?'female':'male';assert.equal(check(),null);delete players[0].athlete.gender;
  players[1].uid+='x';assert.equal(check(),null);players[1].uid=players[1].uid.slice(0,-1);
  j.leagues[0].slug='other';assert.equal(check(),null);
 }
});
