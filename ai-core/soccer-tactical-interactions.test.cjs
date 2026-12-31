const test=require('node:test'),assert=require('node:assert/strict'),T=require('./soccer-tactical-interactions.js'),C=require('./soccer-recovery-core.js');
const kick='2026-12-11T20:00Z',row=(i,coach='c',formation='4-3-3',oppFormation='4-4-2',possession=60)=>({gameId:String(i),date:'2026-12-0'+i+'T20:00Z',own:{coach:{id:coach},formation,starters:[{id:'p'}]},opponent:{formation:oppFormation},stats:{xg:i,sot:3,possession},against:{xg:1,sot:2,possession:100-possession}});
test('coach changes exclude prior-manager history, not just shrink it',()=>{const rows=[row(1),row(2),row(3),row(4,'new'),row(5,'new'),row(6,'new')],p=T.profile(rows,{coach:{id:'new'},formation:'4-3-3',starters:[{id:'p',position:'F'}]},kick);assert.equal(p.n,3);assert.equal(p.baseline.xg.for,5);assert.equal(p.usage.p.starts,3);assert.equal(p.scope,'same-coach-and-formation');assert.equal(T.profile(rows,{coach:{id:'unknown'}},kick).n,0)});
test('tactical splits require matched opponent formation and observed samples',()=>{const a=T.profile([row(1),row(2),row(3),row(4,'c','4-3-3','3-5-2')],{coach:{id:'c'},formation:'4-3-3'},kick),h=T.profile([row(1),row(2),row(3)],{coach:{id:'c'},formation:'4-4-2'},kick);const r=T.matchup(a,h).find(z=>z.side==='away'&&z.condition==='formation:4-4-2'&&z.metric==='xg');assert.ok(r);assert.equal(r.n,3);assert.equal(r.attackRelative,-.5);assert.ok(!a.splits['formation:3-5-2']);assert.ok(!a.baseline.ppda)});
test('no future history or invented player usage',()=>{const r=T.profile([row(1),row(2),{...row(3),date:kick}],{coach:{id:'c'},formation:'4-3-3',starters:[{id:'p'}]},kick);assert.equal(r.n,2);assert.equal(r.baseline.xg,undefined);assert.equal(r.usage.p,undefined)});
test('recovery core rejects missing history and excludes same-day results',()=>{assert.equal(C.inputs(new Map(),'a','h',kick),null);const records=new Map([['a',[{date:kick,opponentId:'h',venue:'away',scored:100,allowed:0}]]]);assert.equal(C.inputs(records,'a','h',kick),null)});

test('period scores must reconcile to the final regulation score',()=>{const c=(id,x,y,total)=>({team:{id},score:String(total),linescores:[{value:x},{value:y}]}),q={header:{competitions:[{competitors:[c('a',1,0,1),c('h',0,2,2)]}]}};assert.equal(T.scoreState(q,'a').state,'leading');assert.equal(T.scoreState(q,'a').secondAgainst,2);q.header.competitions[0].competitors[1].score='3';assert.equal(T.scoreState(q,'a'),null)});
test('conditional state model normalizes probabilities and changes response when trailing history changes',()=>{const r=(n,f,a,sf,sa)=>({n,firstFor:f,firstAgainst:a,secondFor:sf,secondAgainst:sa}),p=(trailing)=>({coach:{id:'c'},gameStates:{all:r(9,6,6,trailing+3,6),leading:r(3,4,0,1,2),level:r(3,1,1,2,2),trailing:r(3,1,5,trailing,2)}}),base={awayXg:1.2,homeXg:1.5},q=T.simulate({away:p(1),home:p(1)},base),z=T.simulate({away:p(8),home:p(1)},base);assert.ok(Math.abs(q.home+q.away+q.draw-1)<1e-9);assert.ok(z.scenarios.trailing.secondHalfAway>q.scenarios.trailing.secondHalfAway);assert.equal(T.simulate({away:{},home:p(1)},base),null)});

test('tactical and player profiles reject duplicates, conflicting events and future evidence',()=>{
 const player={id:'p',minutes:90,shots:2,tackles:1,interceptions:1,clearances:1},rows=[1,2,3].map(i=>({...row(i),players:[player,player]})),cut=Date.parse('2026-12-04T00:00Z');
 const duplicate={...rows[0]},future={...row(4),players:[player]};
 assert.equal(T.playerProfiles([...rows,duplicate,future],cut).p.attackN,3);
 assert.equal(T.profile([...rows,duplicate,future],{coach:{id:'c'}},kick,cut).n,3);
 const conflict={...rows[0],stats:{...rows[0].stats,xg:99}};
 assert.equal(T.playerProfiles([...rows,conflict],cut).p,undefined);
 assert.equal(T.profile([...rows,conflict],{coach:{id:'c'}},kick,cut).n,2);
 assert.equal(T.playerProfiles([{...rows[0],players:[player,{...player,shots:9}]},...rows.slice(1)],cut).p,undefined);
});

test('same-league conditional comparison uses disjoint opponent cohorts and preserves neutral missing evidence',()=>{
 const cut=Date.parse(kick),current={coach:{id:'c'},formation:'4-3-3'},opp={formation:'4-4-2'};
 const rows=Array.from({length:6},(_,i)=>row(i+1,'c','4-3-3',i<3?'4-4-2':'3-5-2'));
 const a=T.conditionalSide(rows,current,opp,cut);
 assert.equal(a.condition,'formation:4-4-2');assert.equal(a.matched.n,3);assert.equal(a.other.n,3);assert.equal(a.matched.for,2);assert.equal(a.other.for,5);
 assert.equal(T.conditionalSide(rows.slice(0,5),current,opp,cut),null);
 assert.equal(T.conditionalSide([...rows.slice(0,5),rows[0]],current,opp,cut),null);
 const h={...a,matched:{n:3,for:4,against:1},other:{n:3,for:1,against:1}},trace={version:'same-league-conditional-xg-v1',league:'eng.2',away:a,home:h},base={away:.4,home:.35,draw:.25},q=T.conditionalProbability(trace,base,'eng.2');
 assert.ok(q.home>base.home);assert.ok(q.away<base.away);assert.ok(Math.abs(q.home+q.away+q.draw-1)<1e-9);
 assert.equal(T.conditionalProbability(trace,base,'eng.1'),null);
 assert.equal(T.conditionalProbability({...trace,away:null},base,'eng.2'),null);
 assert.deepEqual(base,{away:.4,home:.35,draw:.25});
 const R=require('./soccer-accuracy-recovery.js');
 assert.deepEqual(R.candidates({league:'eng.2',prob:base,tacticalTrace:{leagueConditional:trace}},null).sameLeagueConditionalXg,q);
});

test('coaching continuity uses only the recent reported spell and verified complete XIs',()=>{
 const xi=(offset=0)=>Array.from({length:11},(_,i)=>({id:String(i+offset),position:'F'})),current={coach:{id:'c'},formation:'4-3-3',starters:xi()},cut=Date.parse(kick);
 const rs=Array.from({length:6},(_,i)=>({...row(i+1),own:{...row(i+1).own,starters:xi(i<3?0:20)}}));
 const a=T.coachingSide(rs,current,cut);
 assert.equal(a.observedSpellGames,6);assert.equal(a.comparableXI,6);assert.equal(a.meanOverlap,5.5);assert.equal(a.continuity.matched.n,3);assert.equal(a.continuity.other.n,3);
 const changed=[...rs,{...row(7,'different'),own:{coach:{id:'different'},formation:'4-3-3',starters:xi()}},{...row(8),own:{...current}}];
 const b=T.coachingSide(changed,current,cut);assert.equal(b.observedSpellGames,1);assert.equal(b.boundary,'different-reported-coach');assert.equal(b.continuity,null);
 const unknown=T.coachingSide([...rs,{...row(7),own:{formation:'4-3-3',starters:xi()}}],current,cut);assert.equal(unknown.observedSpellGames,0);assert.equal(unknown.boundary,'unknown-coach');
 assert.equal(T.coachingSide(rs,{...current,starters:xi().slice(0,10)},cut).continuity,null);
 assert.equal(T.personnelKey(current),T.personnelKey({...current,starters:[...current.starters].reverse()}));
 assert.notEqual(T.personnelKey(current),T.personnelKey({...current,starters:xi(1)}));
 const trace={version:'coach-lineup-continuity-v1',league:'eng.2',away:a,home:{...a,continuity:{matched:{n:3,for:4,against:1},other:{n:3,for:1,against:1}}}},base={away:.4,home:.35,draw:.25},q=T.coachingProbability(trace,base,'eng.2');
 assert.ok(q.home>base.home);assert.ok(Math.abs(q.home+q.away+q.draw-1)<1e-9);
 assert.equal(T.coachingProbability(trace,base,'eng.1'),null);
 assert.deepEqual(require('./soccer-accuracy-recovery.js').candidates({league:'eng.2',prob:base,tacticalTrace:{coachingContext:trace}},null).coachLineupContinuity,q);
});

test('shot counter-cohorts exclude unknown opponent formation/possession instead of silently counting as nonmatching',()=>{
 const rows=[...Array.from({length:3},(_,i)=>row(i+1,'c','4-3-3','4-4-2',60)),...Array.from({length:3},(_,i)=>({...row(i+4,'c','4-3-3','3-5-2',40),stats:{xg:1,sot:6,possession:40},against:{xg:1,sot:2,possession:60}})),{...row(7,'c','4-3-3',null),against:{sot:7},stats:{sot:30}}];
 const p=T.profile(rows,{coach:{id:'c'},formation:'4-3-3'},kick);assert.equal(p.baseline.sot.n,7);assert.equal(p.shotCounter['formation:4-4-2'].matched.n,3);assert.equal(p.shotCounter['formation:4-4-2'].other.n,3);assert.equal(p.shotCounter['formation:4-4-2'].other.for,6);
});

test('unverified coach identity can support only explicit team-state context and requires reconciled halves',()=>{
 const r=(n,f,a,sf,sa)=>({n,firstFor:f,firstAgainst:a,secondFor:sf,secondAgainst:sa}),p=(trailing)=>({scope:'team-history-coach-unknown',gameStates:{all:r(9,6,6,trailing+3,6),leading:r(3,4,0,1,2),level:r(3,1,1,2,2),trailing:r(3,1,5,trailing,2)}}),base={awayXg:1.2,homeXg:1.5};
 const q=T.simulate({away:p(1),home:p(1)},base,{allowTeamContext:true}),z=T.simulate({away:p(8),home:p(1)},base,{allowTeamContext:true});
 assert.ok(q&&z);assert.equal(q.coachVerified,false);assert.ok(z.scenarios.trailing.secondHalfAway>q.scenarios.trailing.secondHalfAway);assert.equal(T.simulate({away:p(1),home:p(1)},base),null);
 const bad=p(1);bad.gameStates.all.secondFor+=1;assert.equal(T.simulate({away:bad,home:p(1)},base,{allowTeamContext:true}),null);
});
