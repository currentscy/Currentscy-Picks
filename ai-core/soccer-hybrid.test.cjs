const test=require('node:test'),assert=require('node:assert/strict'),H=require('./soccer-hybrid.js'),C=require('./soccer-context.js');
const x={away:[1.3,1,1,.92,1,1,1,1,1],home:[1.3,1,1,1.08,1,1,1,1,1],layerAway:0,layerHome:0,restVerified:false,domesticAway:0,domesticHome:0,leagueEdge:0},base=C.predict(x),now=Date.parse('2026-12-11T08:30Z');
const lineup=(named)=>({players:[...named,...Array.from({length:11-named.length},(_,i)=>({id:named[0].id+'-other-'+i,name:'Other',position:'unknown'}))]});
test('striker encounters both center-backs, shares sum to one, unknown roles are not invented',()=>{const a=lineup([{id:'s',name:'Striker',position:'ST'}]),h=lineup([{id:'c1',name:'CB1',position:'CB'},{id:'c2',name:'CB2',position:'RCB'}]),m=H.players({away:a,home:h},{});assert.equal(m.length,1);assert.equal(m[0].opponents.length,2);assert.equal(m[0].opponents.reduce((s,x)=>s+x.share,0),1);assert.equal(m[0].edge,null);assert.equal(m[0].evidence,'role-only')});
test('no missing data bias; reported player evidence enables a bounded blend',()=>{const q=H.blend(base,C,x,null,null,null,now,'eng.1');assert.equal(q.home,base.home);assert.equal(q.hybrid.parts.length,0);const a=lineup([{id:'s',name:'Striker',position:'ST'}]),h=lineup([{id:'c1',name:'CB1',position:'CB'},{id:'c2',name:'CB2',position:'RCB'}]),ev={lineups:{away:a,home:h},playerProfiles:{away:{s:{n:3,attackN:3,attack:.9}},home:{c1:{n:3,defenseN:3,defense:.3},c2:{n:3,defenseN:3,defense:.2}}}};const z=H.blend(base,C,x,null,ev,null,now,'eng.1');assert.ok(z.hybrid.parts.some(p=>p.name==='players'));assert.ok(z.away>base.away);assert.ok(z.hybrid.baselineWeight>=.75);assert.ok(Math.abs(z.home+z.away+z.draw-1)<1e-9);assert.equal(z.side,z.awayScore===z.homeScore?'draw':z.awayScore>z.homeScore?'away':'home');assert.equal(H.blend(base,C,x,null,ev,null,now,'eng.1',{players:0}).hybrid.parts.length,0)});
test('live and archived quotes cannot change the blend or its learned components',()=>{
 const expected=H.blend(base,C,x,null,null,null,now,'eng.1');
 for(const age of [0,60000,3600000]){
  const ev={market:{observedAt:new Date(now-age).toISOString(),normalized:{home:.01,away:.98,draw:.01}}};
  assert.deepEqual(H.blend(base,C,x,null,ev,null,now,'eng.1',{market:1.25}),expected);
 }
 assert.equal(Object.hasOwn(H.nominal,'market'),false);
});
test('OpenFootball prior is only admitted with chronological validation',()=>{const p={schemaVersion:1,generatedAt:new Date(now).toISOString(),leagues:{'eng.1':{validated:true,n:380,drawRate:.3}}};assert.ok(H.blend(base,C,x,null,null,p,now,'eng.1').hybrid.parts.some(p=>p.name==='history'));p.leagues['eng.1'].validated=false;assert.equal(H.blend(base,C,x,null,null,p,now,'eng.1').hybrid.parts.length,0)});

test('role activity requires distinct XI and metric-specific samples, not overall appearances',()=>{
 const a=lineup([{id:'s',name:'Striker',position:'ST'}]),h=lineup([{id:'c1',name:'CB1',position:'CB'}]),profiles={away:{s:{n:5,attackN:2,attack:.9}},home:{c1:{n:5,defenseN:5,defense:.2}}};
 assert.equal(H.players({away:a,home:h},profiles)[0].edge,null);
 profiles.away.s.attackN=3;assert.ok(H.players({away:a,home:h},profiles)[0].edge>0);
 profiles.away.s.attackN=6;assert.equal(H.players({away:a,home:h},profiles)[0].edge,null);
 const bad={...h,players:[...h.players.slice(0,10),h.players[0]]};assert.equal(H.players({away:a,home:bad},profiles).length,0);
});

test('specific provider positions survive generic abbreviations without guessing or resolving contradictions',()=>{
 const a=lineup([{id:'s',name:'Striker',position:'F',positionName:'Center Forward'}]),h=lineup([{id:'c',name:'Defender',position:'D',positionName:'Centre Back'}]);
 assert.equal(H.players({away:a,home:h},{}).length,1);
 a.players[0].position='CM';assert.deepEqual(H.players({away:a,home:h},{}),[]);
 a.players[0].position='F';a.players[0].positionName='Forward';assert.deepEqual(H.players({away:a,home:h},{}),[]);
});
test('a shared player identity across opponents cannot influence the production blend',()=>{
 const a=lineup([{id:'same',name:'Striker',position:'ST'}]),h=lineup([{id:'same',name:'Defender',position:'CB'}]);
 const profiles={away:{same:{n:3,attackN:3,attack:.9}},home:{same:{n:3,defenseN:3,defense:.2}}};
 const ev={lineups:{away:a,home:h},playerProfiles:profiles};
 assert.deepEqual(H.players(ev.lineups,profiles),[]);
 assert.equal(H.blend(base,C,x,null,ev,null,now,'eng.1').hybrid.parts.length,0);
});
