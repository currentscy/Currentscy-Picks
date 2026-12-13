const {test}=require('node:test'),assert=require('node:assert/strict');
const form=require('./soccer-research.js');
const kickoff='2026-12-06T18:00:00Z';
const match=(i,events,away=1,home=1)=>({
 gameKey:'soccer-england:'+i,league:'eng.1',complete:true,
 eventCoverage:'reported',scheduledStart:new Date(Date.parse('2026-09-01T12:00:00Z')+i*86400000).toISOString(),
 teams:{away:{id:'1',name:'Team A',score:away},home:{id:'2',name:'Team B',score:home}},
 events});
const goal=(team,minute,scorer,passer='')=>({kind:'goal',teamId:String(team),minute,player:scorer,
 text:'Goal! '+scorer+'.'+(passer?' Assisted by '+passer+' with a cross.':'')});
const six=Array.from({length:6},(_,i)=>match(i+1,[
 goal(1,35,'Striker Alpha','Playmaker Beta'),goal(2,75,'Forward Gamma')
]));
const fixture={id:'99',date:kickoff,competitors:[
 {homeAway:'away',team:{id:'1',displayName:'Team A'}},
 {homeAway:'home',team:{id:'2',displayName:'Team B'}}]};
test('reconciles source goal events against true full-time scoreboard',()=>{
 const broken=match(100,[goal(1,32,'Unknown')],4,0);
 const games=form.historic([...six,broken],'eng.1',kickoff);
 assert.equal(games.length,6);
 assert.ok(games.every(g=>g.gameKey!==broken.gameKey));
});
test('halftime lead lost and other-team comeback are observed, not narrated causes',()=>{
 const collapse=match(80,[
 goal(1,7,'Striker Alpha'),goal(1,15,'Striker Alpha'),
 goal(2,59,'Forward Gamma'),goal(2,70,'Forward Gamma'),goal(2,81,'Forward Gamma')
 ],2,3);
 const a=form.teamTrend([...six,collapse],'eng.1',kickoff,'1');
 const b=form.teamTrend([...six,collapse],'eng.1',kickoff,'2');
 assert.equal(a.halftimeLeads,7);
 assert.equal(a.leadsLost,1);
 assert.equal(b.comebacks,1);
 assert.equal(b.halftimeDeficits,7);
 assert.equal(a.qualified,true);
 assert.match(form.renderTrends([...six,collapse],'eng.1',fixture),/Halftime leads surrendered 1\/7/);
});
test('clearly separates team games from individual player appearances',()=>{
 const p=form.playerWatchlist(six,'eng.1',kickoff,'1','2');
 assert.equal(p.candidates.length,3);
 assert.equal(p.candidates[0].teamMatchesWithOutcome,6);
 assert.equal(p.candidates[0].observedTeamMatches,6);
 assert.equal(p.startersConfirmed,false);
 assert.equal(p.validatedAsPlayerAppearances,false);
 const rendered=form.renderPlayers(six,'eng.1',fixture);
 assert.match(rendered,/Goal \+ assist research/);
 assert.match(rendered,/6\/6 observed TEAM games/);
 assert.match(rendered,/NOT three verified betting selections/);
});
test('source explicitly credited assist is counted, unsupported assist is not invented',()=>{
 assert.equal(form.assistName(goal(1,10,'A','Arda Güler')),'Arda Güler');
 assert.equal(form.assistName(goal(1,10,'A','Yan Diomande')),'Yan Diomande');
 assert.equal(form.assistName(goal(1,10,'A')),null);
 assert.equal(form.assistName({kind:'substitution',text:'Assisted by X'}),null);
});
test('future games, incomplete provider timelines and repeated games cannot leak into learning',()=>{
 const future={...six[0],gameKey:'soccer-england:future',scheduledStart:'2026-12-08T12:00:00Z'};
 const duplicate={...six[0]};
 const incorrect={...six[1],gameKey:'soccer-england:wrong',events:[]};
 const p=form.playerWatchlist([...six,future,duplicate,incorrect],'eng.1',kickoff,'1','2');
 assert.equal(p.teams[0].completedTeamMatches,6);
});
test('fewer than five reconciled matches prevents unreliable three-player shortlist',()=>{
 const sample=six.slice(0,3);
 assert.equal(form.playerWatchlist(sample,'eng.1',kickoff,'1','2').candidates.length,0);
 assert.match(form.renderTrends(sample,'eng.1',fixture),/Not enough reconciled goal timelines/);
});
test('team labels and source player names are escaped',()=>{
 const bad=six.map(x=>({...x,events:x.events.map(e=>e.kind==='goal'&&e.teamId==='1'?
   {...e,player:'<img src=x onerror=alert(1)>'}:e)}));
 const html=form.renderPlayers(bad,'eng.1',fixture);
 assert.doesNotMatch(html,/<img /);
 assert.match(html,/&lt;img/);
});

test('history recovery continues past raw scoreboard counts until timelines reconcile',async()=>{
 const cutoff=Date.now()-86400000;
 const fixture={id:'target',date:new Date(cutoff).toISOString(),competitors:[{team:{id:'1'}},{team:{id:'2'}}]};
 const events=Array.from({length:22},(_,i)=>({id:String(i),date:new Date(cutoff-(i+1)*4*86400000).toISOString(),status:{type:{completed:true}},competitions:[{competitors:[{homeAway:'home',team:{id:'1'},score:i<12?'1':'0'},{homeAway:'away',team:{id:'2'},score:'0'}]}]}));
 const requested=[];
 const result=await form.fetchMatchHistory('eng.1',fixture,[],async url=>({ok:true,json:async()=>{
  const day=url.match(/dates=(\d+)/)?.[1];
  if(day)return {events:events.filter(e=>e.date.slice(0,10).replace(/-/g,'')===day)};
  requested.push(url);return {keyEvents:[]};
 }}));
 assert.equal(result.length,10);
 assert.equal(new Set(requested).size,22);
 assert.equal(requested.length,22);
 assert.ok(result.every(x=>Number(x.eventId)>=12));
 assert.equal(form.teamTrend(result,'eng.1',fixture.date,'1').games,10);
});
