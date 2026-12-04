const test=require('node:test');
const assert=require('node:assert/strict');
const {RULES,parseBox,depthRoles,candidates,wilson}=require('./nfl-player-picks.js');
const TODAY=new Date('2026-12-04T20:00:00Z').getTime();
const event={id:'match',date:new Date(TODAY+2*86400000).toISOString(),awayId:'A',homeId:'B'};
function gameRows(players){return Array.from({length:10},(_,i)=>({date:new Date(TODAY-(i+1)*86400000).toISOString(),players,allowed:{'WR:recYds':180,'RB:rushYds':85,'QB:passYds':220}}))}
function board(a,b,personnel={match:{teams:[{id:'A',reported:true,players:[]},{id:'B',reported:true,players:[]}]}}){
 return candidates({now:TODAY,fixtures:[event],teams:new Map([['A',a],['B',b]]),personnel});
}
function team(id,players,depth=[]){return {id,name:'Team '+id,games:gameRows(players),depth}}
const empty=team('B',[{id:'b0',name:'Backup B',pos:'QB',stats:{passYds:20,passCmp:5}}]);
test('position floors match user requirements',()=>{
 assert.deepEqual(RULES.QB.map(x=>x[1]),[200,16,20]);
 assert.deepEqual(RULES.RB.map(x=>x[1]),[71,3,20]);
 assert.deepEqual(RULES.WR1.map(x=>x[1]),[50,5,15]);
 assert.deepEqual(RULES.WR2.map(x=>x[1]),[30,3,10]);
 assert.deepEqual(RULES.WR3.map(x=>x[1]),[20,2,10]);
 assert.deepEqual(RULES.TE1.map(x=>x[1]),[50,5,15]);
 assert.deepEqual(RULES.TE2.map(x=>x[1]),[30,3,10]);
});
test('ESPN player boxscore supports combined pass completions/attempts and yards',()=>{
 const data={boxscore:{players:[{team:{id:'A'},statistics:[
  {name:'passing',labels:['C/ATT','YDS'],athletes:[{athlete:{id:'q',displayName:'Q',position:{abbreviation:'QB'}},stats:['22/32','245']}]},
  {name:'receiving',labels:['REC','YDS','TGTS'],athletes:[{athlete:{id:'w',displayName:'W',position:{abbreviation:'WR'}},stats:['5','76','9']}]}
 ]}]}};
 const p=parseBox(data)[0].players;
 assert.equal(p.find(x=>x.id==='q').stats.passCmp,22);
 assert.equal(p.find(x=>x.id==='q').stats.passAtt,32);
 assert.equal(p.find(x=>x.id==='q').stats.passYds,245);
 assert.equal(p.find(x=>x.id==='w').stats.targets,9);
});
test('WR2 is evaluated against 30+ not WR1 50+',()=>{
 const a=team('A',[{id:'w',name:'WR Two',pos:'WR',stats:{recYds:35,receptions:4,targets:7}}],[{id:'w',pos:'WR',rank:2}]);
 const result=board(a,empty);
 assert.equal(result.picks[0].role,'WR2');
 assert.ok(result.picks.some(p=>p.label==='30+ receiving yards'));
});
test('unknown WR role uses strict WR1 thresholds',()=>{
 const a=team('A',[{id:'w',name:'WR Unknown',pos:'WR',stats:{recYds:35,receptions:4}}]);
 assert.equal(board(a,empty).picks.length,0);
});
test('questionable/out/doubtful players excluded; no postkickoff picks',()=>{
 const a=team('A',[{id:'w',name:'WR One',pos:'WR',stats:{recYds:70,receptions:8}}],[{id:'w',pos:'WR',rank:1}]);
 const blocked={match:{teams:[{id:'A',reported:true,players:[{name:'WR One',status:'Questionable'}]},{id:'B',reported:true,players:[]}]}};
 assert.equal(board(a,empty,blocked).picks.length,0);
 assert.equal(candidates({now:TODAY,fixtures:[{...event,date:new Date(TODAY-1).toISOString()}],teams:new Map([['A',a],['B',empty]])}).picks.length,0);
});
test('reject insufficient sample and preserve one player/team',()=>{
 const a=team('A',[{id:'q',name:'QB One',pos:'QB',stats:{passYds:250,passCmp:20,passAtt:33}},{id:'w',name:'WR One',pos:'WR',stats:{recYds:80,receptions:6}}],[{id:'q',pos:'QB',rank:1},{id:'w',pos:'WR',rank:1}]);
 assert.equal(board(a,empty).picks.length,1);
 a.games=a.games.slice(0,5);assert.equal(board(a,empty).picks.length,0);
});
test('Wilson conservative hit bound below observed rate',()=>{
 assert.ok(wilson(8,10)<.8);
 assert.ok(wilson(10,10)<1);
});
