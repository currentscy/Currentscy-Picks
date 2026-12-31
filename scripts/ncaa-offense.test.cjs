const test=require('node:test'),assert=require('node:assert/strict'),O=require('../ai-core/ncaa-offense.js'),L=require('../ai-core/ncaa-production-learning.js'),D=require('../ai-core/ncaa-daily.js'),U=require('../dashboard/upset-picks.js'),A=require('./pick-audit.cjs');
const now=Date.parse('2026-12-10T18:00Z'),game=(id,a,h,date)=>({id,date,competitors:[{homeAway:'away',team:{id:a,displayName:a},score:'20'},{homeAway:'home',team:{id:h,displayName:h},score:'14'}]});
const g=game('future','a','h','2026-12-10T23:00Z'),summary=(g,av,hv)=>({header:{competitions:[{id:g.id,date:g.date,status:{type:{completed:true}},competitors:g.competitors}]},boxscore:{teams:g.competitors.map((c,i)=>({team:c.team,statistics:['yardsPerPlay','yardsPerPass','yardsPerRushAttempt'].map(name=>({name,displayValue:String(i?hv:av)}))}))}});
const history=Array.from({length:5},(_,i)=>['a','h'].map(team=>{const x=game(team+i,team,'op'+team+i,new Date(now-(i+2)*86400000).toISOString());return O.historical(x,summary(x,team==='a'?8:3,team==='a'?3:8),now-1000)})).flat();
const p={awayScore:24,homeScore:20,rankScore:.65,winProbability:.65,winner:'a',historySample:5,reason:'original',method:'original',ncaaDailyBaseline:{awayScore:24,homeScore:20}};
test('shared NCAA final summary verifies identity and score, missing rows remain missing',()=>{const x=game('old','a','h','2026-12-01T18:00Z'),s=summary(x,6,4);assert.ok(O.historical(x,s,now));assert.equal(O.historical(x,{...s,header:{competitions:[{...s.header.competitions[0],id:'wrong'}]}},now),null);assert.equal(O.historical(x,{...s,header:{competitions:[{...s.header.competitions[0],competitors:[{...x.competitors[0],score:'21'},x.competitors[1]]}]}},now),null);assert.equal(O.profile(g,[],now).eligible,false)});
test('phase1 activates a conservative single budget and preserves common outcome in all selectors',()=>{const q=O.profile(g,history,now);assert.equal(q.metrics.length,3);assert.ok(q.adjustment>0&&q.adjustment<=.75);assert.ok(q.adjustment<.75);const out=O.apply(g,p,history,12,now);assert.equal(out.modelVersion,O.VERSION);assert.ok(out.ncaaOffense.active);assert.ok(out.rankScore>p.rankScore);assert.equal(L.dailyForecasts({g:out}).g,out);assert.equal(D.build([g],{future:out},now).entries[0].forecast.rankScore,out.rankScore);const u=U.candidate(g,out,{source:'Kalshi public markets',observedAt:new Date(now).toISOString(),normalized:{away:.3,home:.7}},'ncaa',now);assert.ok(u);assert.equal(u.modelEstimate,out.winProbability);assert.equal(A.makeRecord('ncaa',g,out,now).ncaaOffense.policy,O.VERSION)});
test('no duplicate games, future observations, stale seasons, missing evidence or cross-sport inputs can inflate effect',()=>{const q=O.profile(g,history,now);assert.equal(O.profile(g,[...history,...history],now).adjustment,q.adjustment);assert.equal(O.profile(g,history.map(x=>({...x,observedAt:g.date})),now).eligible,false);assert.equal(O.profile(g,history.map(x=>({...x,scope:'nfl'})),now).eligible,false);assert.equal(O.profile(g,history.map(x=>({...x,kickoff:'2025-12-01T18:00Z'})),now).eligible,false);assert.equal(O.apply(g,p,[],12,now).rankScore,p.rankScore);assert.equal(O.apply(g,p,history,12,Date.parse(g.date)),p);});

function qbSummary(g,av,hv,ids=['qbA','qbB']){const s=summary(g,6,6);s.boxscore.players=g.competitors.map((c,i)=>({team:c.team,statistics:[{name:'passing',keys:['completions/passingAttempts','passingYards','passingTouchdowns','interceptions','sacks'],athletes:[{athlete:{id:ids[i],displayName:ids[i],position:{abbreviation:'QB'}},stats:[(i?hv:av)+'/30','240','2',i?'2':'0','1']}]}]}));return s}
test('phase2 extracts labeled quarterback evidence, rejects ambiguous and missing passing rows',()=>{const x=game('old','a','h','2026-12-01T18:00Z'),s=qbSummary(x,24,16),a=O.historical(x,s,now);assert.equal(a.quarterbacks.a.primary.att,30);assert.equal(a.quarterbacks.a.primary.int,0);assert.equal(a.quarterbacks.a.primary.cmp,24);assert.equal(a.quarterbacks.a.teamSacks,null);s.boxscore.players[0].statistics[0].athletes.push(s.boxscore.players[0].statistics[0].athletes[0]);assert.equal(O.historical(x,s,now).quarterbacks.a,null);});
test('phase2 same-passer trend integrates a residual on common team forecast; changed QB abstains',()=>{const rows=Array.from({length:5},(_,i)=>['a','h'].map(team=>{const x=game(team+i,team,'op'+team+i,new Date(now-(i+2)*86400000).toISOString()),s=qbSummary(x,team==='a'?(i<2?25:15):(i<2?15:25),18,[team+'qb','oppqb']);return O.historical(x,s,now-1000)})).flat(),q=O.profile(g,rows,now),out=O.apply(g,p,rows,12,now);assert.ok(q.quarterback.eligible);assert.ok(q.quarterback.adjustment>0&&q.quarterback.adjustment<=.25);assert.equal(out.modelVersion,O.QB_VERSION);assert.ok(out.ncaaOffense.quarterback.active);assert.equal(L.dailyForecasts({g:out}).g,out);assert.equal(A.makeRecord('ncaa',g,out,now).ncaaOffense.quarterback.policy,O.QB_VERSION);const changed=rows.map(x=>x.id==='a0'?{...x,quarterbacks:{...x.quarterbacks,a:{...x.quarterbacks.a,primary:{...x.quarterbacks.a.primary,id:'new'}}}}:x);const partial=O.profile(g,changed,now).quarterback;assert.equal(partial.away.eligible,false);assert.equal(partial.coverage,'one_side');assert.ok(Math.abs(partial.adjustment)<=.125);assert.equal(O.profile(g,[...rows,...rows],now).quarterback.adjustment,q.quarterback.adjustment);});

function rbSummary(g,ry,oy,role='RB'){const s=qbSummary(g,20,20,['qbA','qbB']);for(let i=0;i<2;i++){const v=s.boxscore.players[i],qb=i?'qbB':'qbA',rb=String(v.team.id)+'rb';v.statistics.push({name:'rushing',keys:['rushingAttempts','rushingYards','rushingTouchdowns'],athletes:[{athlete:{id:rb,displayName:rb,position:{abbreviation:role}},stats:['20',String(ry),'1']},{athlete:{id:qb,position:{abbreviation:'QB'}},stats:['10',String(oy),'0']}]},{name:'receiving',keys:['receptions','receivingYards','targets'],athletes:[{athlete:{id:rb},stats:['3','24','4']}]});}return s}
test('phase3 parses explicit RB and receiving usage, excludes passer and permits negative rushing yards',()=>{const x=game('old','a','h','2026-12-01T18:00Z'),s=rbSummary(x,80,-10),r=O.historical(x,s,now).runners.a;assert.equal(r.total,30);assert.equal(r.yards,70);assert.equal(r.backs.length,1);assert.equal(r.backs[0].role,'position_verified');assert.equal(r.backs[0].receiving.targets,4);assert.equal(O.historical(x,rbSummary(x,80,10,'WR'),now).runners.a.backs.length,0);});
test('phase3 residual changes shared forecast, excludes team trend, records leave-one-out, and tolerates one supported side',()=>{const rows=Array.from({length:5},(_,i)=>{const x=game('a'+i,'a','op'+i,new Date(now-(i+2)*86400000).toISOString());return O.historical(x,rbSummary(x,i<2?120:60,i<2?0:60),now-1000)}),q=O.profile(g,rows,now),out=O.apply(g,p,rows,12,now);assert.equal(q.runningBack.coverage,'one_side');assert.ok(q.runningBack.adjustment>0&&q.runningBack.adjustment<=.125);assert.equal(out.modelVersion,O.RB_VERSION);assert.ok(out.ncaaOffense.runningBack.active);assert.ok(out.ncaaOffense.runningBack.combinedExpected[0]>out.ncaaOffense.runningBack.withoutExpected[0]);assert.equal(L.dailyForecasts({g:out}).g,out);assert.equal(A.makeRecord('ncaa',g,out,now).ncaaOffense.runningBack.policy,O.RB_VERSION);assert.equal(O.profile(g,[...rows,...rows],now).runningBack.adjustment,q.runningBack.adjustment);assert.equal(O.profile(g,rows.slice(0,2),now).runningBack.eligible,false);});

test('SDV verified game joins enter one shared efficiency budget; future, mismatched, stale data neutral',()=>{const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map((id,i)=>[id,{n:50,epa:id==='a'?20:id==='h'?-20:i?0:5,success:id==='a'?35:id==='h'?15:25,players:{}}]))}]))};const q=O.profile(g,history,now,null,snap);assert.ok(q.sportsdataverse.eligible);assert.ok(Math.abs(q.sportsdataverse.adjustment)<=.3);const out=O.apply(g,p,history,12,now,null,snap);assert.ok(out.ncaaOffense.sportsdataverse.active);assert.equal(out.modelVersion,O.SDV_VERSION);assert.equal(O.profile(g,history,now,null,{...snap,generatedAt:g.date}).sportsdataverse.eligible,false);assert.equal(O.profile(g,history,now,null,{...snap,games:{}}).sportsdataverse.eligible,false);});

test('official NCAA role corroboration uses matching ESPN event, teams, final scores and exact player stat line',()=>{const x=game('old','a','h','2026-12-01T18:00Z'),s=rbSummary(x,80,10,''),official={version:'ncaa-official-stats-v1',season:2026,generatedAt:new Date(now-500).toISOString(),credit:'test',games:{old:{contestId:'c',date:'2026-12-01',sides:{away:{ncaaTeamId:'x',name:'a',score:20,runners:[{nameKey:'arb',position:'RB',carries:20,yards:80}]},home:{ncaaTeamId:'y',name:'h',score:14,runners:[]}}}}};const o=O.historical(x,s,now,official);assert.equal(o.official.verifiedRoles,1);assert.equal(o.runners.a.backs[0].role,'position_verified');const wrong=JSON.parse(JSON.stringify(official));wrong.games.old.sides.away.score=21;assert.equal(O.historical(x,s,now,wrong).official,null);assert.equal(O.historical(x,s,now,wrong).runners.a.backs[0].role,'non_passer_rushing_role_proxy');});

test('unmapped official contest requires unique exact two-sided scores and school names',()=>{const x=game('old','a','h','2026-12-01T18:00Z'),v={contestId:'c',date:'2026-12-01',espnGameId:null,sides:{away:{ncaaTeamId:'a1',name:'a',score:20},home:{ncaaTeamId:null,name:'h',score:14}}},snap={version:'ncaa-official-stats-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:{'ncaa:c':v}};assert.equal(O.officialEvidence(x,snap,now),v);assert.equal(O.officialEvidence(x,{...snap,games:{'ncaa:c':v,'ncaa:d':{...v,contestId:'d'}}},now),null);});

test('CFBD derived matchup evidence uses matching pregame history, fixed efficiency budget and neutral stale data',()=>{const snapshot={version:'ncaa-cfbd-v1',season:2026,generatedAt:new Date(now-500).toISOString(),fixtures:{future:{awayId:'a',homeId:'h',kickoff:g.date,sample:[5,5],historyIds:[history.filter(x=>x.ids.includes('a')).map(x=>x.id),history.filter(x=>x.ids.includes('h')).map(x=>x.id)],edge:-.8}}};const q=O.profile(g,history,now,null,null,snapshot);assert.ok(q.cfbd.eligible);assert.ok(q.cfbd.active);assert.ok(Math.abs(q.cfbd.adjustment)<=.15);const out=O.apply(g,p,history,12,now,null,null,snapshot);assert.equal(out.modelVersion,O.CFBD_VERSION);assert.equal(O.profile(g,history,now,null,null,{...snapshot,generatedAt:g.date}).cfbd.eligible,false);});


test('expanded situational evidence influences canonical forecast without additive duplicate budgets',()=>{
 const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map(id=>[id,{n:60,epa:0,success:30,passN:30,passEpa:id==='a'?18:id==='h'?-18:0,rushN:30,rushEpa:id==='a'?-18:id==='h'?18:0,sacks:id==='a'?1:id==='h'?8:3,rushYardsN:30,explosiveRush:id==='a'?8:id==='h'?2:5,thirdN:12,thirdSuccess:id==='a'?10:id==='h'?2:6,players:{}}]))}]))};
 const q=O.profile(g,history,now,null,snap),s=q.sportsdataverse;assert.ok(s.eligible);assert.equal(s.components.length,5);assert.ok(s.components.find(x=>x.key==='sacks').edge>0);assert.ok(s.components.find(x=>x.key==='thirdPositiveEPA').edge>0);assert.ok(s.components.reduce((n,x)=>n+x.share,0)<=.30);assert.ok(Math.abs(O.apply(g,p,history,12,now,null,snap).ncaaOffense.combinedAdjustment)<=O.MAX_DELTA);
 const bad=JSON.parse(JSON.stringify(snap));for(const v of Object.values(bad.games))for(const t of Object.values(v.teams)){t.sacks=99;delete t.thirdN;}const b=O.profile(g,history,now,null,bad).sportsdataverse;assert.ok(!b.components.some(x=>['sacks','thirdPositiveEPA'].includes(x.key)));
});
test('official third down only contributes on paired recent verified samples',()=>{
 const rows=history.map(x=>({...x,official:{contestId:x.id,verifiedRoles:0,observedAt:new Date(now-500).toISOString(),thirdDown:Object.fromEntries(x.ids.map(id=>[id,[id==='a'?10:id==='h'?2:6,12]]))}}));
 const q=O.profile(g,rows,now);assert.equal(q.officialStats.thirdDown.eligible,true);assert.equal(q.officialStats.thirdDownWeight,.05);assert.ok(q.officialStats.thirdDown.edge>0);assert.notEqual(q.adjustment,O.profile(g,history,now).adjustment);
 const stale=rows.map(x=>({...x,official:{...x.official,observedAt:new Date(now-8*86400000).toISOString()}}));assert.equal(O.profile(g,stale,now).officialStats.thirdDownWeight,0);
});
test('target attribution contributes only for continuous adequately sampled recipients',()=>{
 const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map(id=>[id,{n:60,epa:0,success:30,passN:30,passEpa:0,players:{[id+'target']:{targetN:18,epaTarget:id==='a'&&Number(x.id.slice(1))<2?12:id==='h'&&Number(x.id.slice(1))<2?-12:0}}}]))}]))};
 const s=O.profile(g,history,now,null,snap).sportsdataverse;assert.ok(s.components.find(x=>x.key==='targetResidual').edge>0);
 for(const v of Object.values(snap.games))for(const t of Object.values(v.teams))for(const z of Object.values(t.players))z.targetN=1;
 assert.ok(!O.profile(g,history,now,null,snap).sportsdataverse.components.some(x=>x.key==='targetResidual'));
});

test('production scoring applies fourfold provisional gain to fractional expected scores and recomputes rank',()=>{
 const q=O.profile(g,history,now),out=O.apply(g,p,history,12,now),d=Math.max(-O.MAX_DELTA,Math.min(O.MAX_DELTA,q.adjustment*O.GAIN));
 assert.equal(out.ncaaOffense.scoringRevision,O.SCORING_REVISION);
 assert.ok(Math.abs(out.expectedAwayScore-(p.awayScore+d))<1e-9);
 assert.ok(Math.abs(out.expectedHomeScore-(p.homeScore-d))<1e-9);
 assert.ok(out.rankScore>p.rankScore);
 assert.equal(out.expectedMargin,out.expectedAwayScore-out.expectedHomeScore);
 assert.equal(O.apply(g,p,[],12,now).rankScore,p.rankScore);
 assert.equal(L.dailyForecasts({g:out}).g,out);
});


test('phase5 distinguishes verified WR and TE, replaces generic target vote and grades exact marginal forecast',()=>{
 const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map(id=>[id,{n:60,epa:0,success:30,passN:30,passEpa:0,players:{[id+'wr']:{position:'WR',targetN:12,epaTarget:id==='a'&&Number(x.id.slice(1))<2?12:0},[id+'te']:{position:'TE',targetN:8,epaTarget:id==='a'&&Number(x.id.slice(1))<2?8:0}}}]))}]))};
 const q=O.profile(g,history,now,null,snap),s=q.sportsdataverse;
 assert.ok(s.components.some(x=>x.key==='wideReceiver'));assert.ok(s.components.some(x=>x.key==='tightEnd'));
 assert.ok(!s.components.some(x=>x.key==='targetResidual'));
 const out=O.apply(g,p,history,12,now,null,snap);
 for(const role of ['wideReceiver','tightEnd']){const t=out.ncaaOffense[role];assert.ok(t.active);assert.ok(Math.abs(t.combinedExpected[0]-t.withoutExpected[0]-t.appliedAdjustment)<1e-9);}
 for(const v of Object.values(snap.games))for(const t of Object.values(v.teams))for(const z of Object.values(t.players))delete z.position;
 assert.ok(!O.profile(g,history,now,null,snap).sportsdataverse.components.some(x=>['wideReceiver','tightEnd'].includes(x.key)));
});
test('phase5 explicit ESPN receiver role conflicts fail closed',()=>{
 const s={boxscore:{players:[{team:{id:'a'},statistics:[{name:'receiving',athletes:[{athlete:{id:'x',position:{abbreviation:'WR'}}},{athlete:{id:'y',position:{abbreviation:'TE'}}}]}]}]},rosters:[{team:{id:'a'},roster:[{athlete:{id:'x'},position:{abbreviation:'TE'}}]}]};
 assert.deepEqual(O.receivingRoles(s,'a'),{x:'CONFLICT',y:'TE'});
});


test('phase6 paired line signals use one budget, exact marginal score, neutral missing short yardage',()=>{
 const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map(id=>[id,{n:60,epa:0,success:30,passN:30,passEpa:0,rushN:30,rushEpa:0,sacks:id==='a'?1:id==='h'?5:3,rushYardsN:30,stuffedRush:id==='a'?2:id==='h'?10:6,shortRushN:4,shortRushSuccess:id==='a'?4:id==='h'?1:2,players:{}}]))}]))};
 const out=O.apply(g,p,history,12,now,null,snap),l=out.ncaaOffense.offensiveLine;
 assert.ok(l.active);assert.equal(l.terms.length,3);assert.ok(l.terms.every(v=>v.edge>0));
 assert.ok(Math.abs(l.combinedExpected[0]-l.withoutExpected[0]-l.appliedAdjustment)<1e-9);
 assert.ok(out.ncaaOffense.sportsdataverse.components.reduce((n,x)=>n+x.share,0)<=.35+1e-9);
 for(const v of Object.values(snap.games))for(const t of Object.values(v.teams))delete t.shortRushSuccess;
 assert.ok(!O.profile(g,history,now,null,snap).sportsdataverse.lineTerms.some(x=>x.key==='shortRush'));
});


test('phase7 observed context mix selects one condition and changes canonical score without double counting',()=>{
 const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map(id=>{const passN=40,on=id==='a'&&Number(x.id.slice(1))<2?25:15,off=passN-on,ctx={passingDown:{n:on+5,passN:on,passEpa:on*.7},standardDown:{n:off+5,passN:off,passEpa:off*.1}};return [id,{n:60,epa:0,success:30,passN,passEpa:on*.7+off*.1,players:{},passContexts:{...ctx,redZone:ctx.passingDown,openField:ctx.standardDown}}]}))}]))};
 const out=O.apply(g,p,history,12,now,null,snap),t=out.ncaaOffense.passingContext;
 assert.ok(t.active);assert.equal(t.condition.key,'downDistance');assert.equal(out.ncaaOffense.sportsdataverse.components.filter(x=>x.key==='passingContext').length,1);
 assert.ok(Math.abs(t.combinedExpected[0]-t.withoutExpected[0]-t.appliedAdjustment)<1e-9);
 for(const v of Object.values(snap.games))for(const t of Object.values(v.teams)){delete t.passContexts.standardDown;delete t.passContexts.openField;}
 assert.ok(!O.profile(g,history,now,null,snap).sportsdataverse.passingContext);
});


test('phase8 selects pregame score state, measures matched response and preserves exact marginal forecast',()=>{
 const cell=(passN,rushN,pe,re)=>({n:passN+rushN,passN,rushN,passEpa:passN*pe,rushEpa:rushN*re,epa:passN*pe+rushN*re});
 const games={};
 for(const x of history){const teams={};for(const id of x.ids){const positive=id==='a',negative=id==='h';teams[id]={n:100,epa:0,success:50,passN:50,passEpa:0,players:{},scoreStates:{earlyClose:cell(10,10,.5,.1),earlyLead:cell(14,6,.5,.1),earlyTrail:cell(6,14,.5,.1),thirdClose:cell(10,10,positive?.8:negative?-.4:.1,.1)}};}
 games[x.id]={kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams};}
 const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games};
 const out=O.apply(g,p,history,12,now,null,snap),t=out.ncaaOffense.offensiveSituation;
 assert.ok(t.active);assert.equal(t.scenario.kind,'matchedHalftimeResponse');assert.equal(t.scenario.baselineMargin,4);
 assert.ok(Math.abs(t.combinedExpected[0]-t.withoutExpected[0]-t.appliedAdjustment)<1e-9);
 const lead=O.apply(g,{...p,awayScore:35},history,12,now,null,snap).ncaaOffense.offensiveSituation;
 assert.equal(lead.scenario.awayState,'earlyLead');assert.equal(lead.scenario.homeState,'earlyTrail');
 assert.equal(O.profile(g,history,now,null,snap).sportsdataverse.offensiveSituation,null);
 for(const v of Object.values(games))for(const t of Object.values(v.teams))delete t.scoreStates.thirdClose;
 assert.equal(O.profile(g,history,now,null,snap,null,4).sportsdataverse.offensiveSituation,null);
});


test('phase10 verified settlement produces a real non-neutral team weight on a later canonical fixture and archived application',()=>{
 const F=require('./ncaa-qb-feedback.cjs'),kickoff='2026-12-06T18:00:00Z',capturedAt='2026-12-06T16:00:00Z',observedAt='2026-12-06T23:00:00Z',old={id:'prior-phase10',scope:'ncaa',kind:'tactical_trial',gameId:'prior-game',eventId:'prior-game',kickoff,capturedAt,winnerId:'b',sides:[{id:'c',side:'away'},{id:'b',side:'home'}],projected:{c:20,b:24},ncaaOffense:{active:true,gameId:'prior-game',awayId:'c',homeId:'b',kickoff,capturedAt,scoringRevision:'ncaa-active-scoring-v4',baseline:{away:21,home:23},combined:{away:20,home:24,expected:[20,24]},teamEfficiency:{policy:'ncaa-offense-phase1-team-v1',active:true,withoutExpected:[21,23],combinedExpected:[20,24]}}};
 const result={id:old.id,status:'hit',actualWinnerId:'b',actualOutcome:'b',actual:{c:20,b:24},observedAt,source:'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard',provenance:{version:'ncaa-settlement-v1',completed:true,status:'STATUS_FINAL',eventId:old.eventId,competitionId:old.eventId,kickoff,awayId:'c',homeId:'b',predictionHash:F.predictionHash(old)}};
 const feed=F.compute([old],[result],now-500),base=O.apply(g,p,history,12,now),out=O.apply(g,p,history,12,now,feed);
 assert.ok(feed.teamEfficiency.weight>1);assert.ok(out.ncaaOffense.weightTrace.used.teamEfficiency.scoreChanged);assert.notEqual(out.expectedAwayScore,base.expectedAwayScore);
 assert.deepEqual(out.ncaaOffense.weightTrace.used.teamEfficiency.withoutWeightExpected,[base.expectedAwayScore,base.expectedHomeScore]);
 const rec=A.ncaaTacticalCaptures({[g.id]:out},[g],now)[0],neutral=A.ncaaTacticalCaptures({[g.id]:base},[g],now)[0];
 assert.ok(rec);assert.notEqual(rec.id,neutral.id);
 const proof=F.usageReport([old,rec],[result],now);assert.equal(proof.fields.teamEfficiency.verifiedApplications,1);assert.equal(proof.verifiedApplications,1);
 assert.equal(F.usageReport([old,rec],[],now).verifiedApplications,0);
 assert.equal(O.apply(g,p,history,12,now,{...feed,provenanceVersion:'bad'}).expectedAwayScore,base.expectedAwayScore);
 assert.equal(O.apply(g,p,history,12,now,{...feed,teamEfficiency:{...feed.teamEfficiency,weight:1.2}}).expectedAwayScore,base.expectedAwayScore);
 assert.equal(O.apply(g,p,history,12,now,{...feed,generatedAt:new Date(now+1).toISOString()}).expectedAwayScore,base.expectedAwayScore);
 assert.equal(F.usageReport([old,{...rec,ncaaOffense:{...rec.ncaaOffense,weightTrace:{...rec.ncaaOffense.weightTrace,used:{teamEfficiency:{...rec.ncaaOffense.weightTrace.used.teamEfficiency,sourcePredictionHash:'bad'}}}}}],[result],now).verifiedApplications,0);
});


test('paired NCAA native trace captures disjoint team and source residuals with exact cap',()=>{const snap={version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map((id,i)=>[id,{n:50,epa:id==='a'?20:id==='h'?-20:i?0:5,success:id==='a'?35:id==='h'?15:25,players:{}}]))}]))};const out=O.apply(g,p,history,12,now,null,snap),q=out.ncaaOffense;assert.equal(q.jointRemovalPolicy,'ncaa-disjoint-marginal-replay-v1');const row=q.jointRemovals.find(x=>x.factors.includes('teamEfficiency')&&x.factors.includes('sportsdataverse'));assert.ok(row);const d=Math.max(-O.MAX_DELTA,Math.min(O.MAX_DELTA,(q.nominalAdjustment-q.teamEfficiency.adjustment-q.sportsdataverse.adjustment)*O.GAIN));assert.ok(row.withoutExpected.every((v,i)=>Math.abs(v-[p.awayScore+d,p.homeScore-d][i])<1e-9));assert.deepEqual(A.makeRecord('ncaa',g,out,now).ncaaOffense.jointRemovals,q.jointRemovals);assert.ok(q.jointRemovals.every(x=>!x.factors.includes('wideReceiver')&&!x.factors.includes('offensiveLine')));});

test('verified FBS defensive context is fixture-bound, sample-gated and score-neutral across canonical forecast and archive',()=>{
 const at=new Date(now-1000).toISOString(),sourceAt=new Date(now-2000).toISOString(),team=id=>({teamId:id,games:10,fbsGames:9,latestGameAt:'2026-12-05T20:00:00Z',allowed:{epaPerPlay:{value:.12,sample:650,games:10},sackRate:{value:.08,sample:250,games:10},redZoneEpa:{value:-.15,sample:65,games:8},explosivePassRate20Plus:{value:.09,sample:20,games:5}},adjusted:{overall:{epaPreventedAboveMean:.15,sample:600},passing:{epaPreventedAboveMean:.20,sample:300}},scheduleStrength:.08,scheduleStrengthSample:9});
 const v={policy:'ncaa-fbs-defensive-context-v1',gameId:g.id,kickoff:g.date,awayId:'a',homeId:'h',observedAt:at,teamProfileAt:sourceAt,adjustedProfileAt:sourceAt,away:team('a'),home:team('h'),scoringEffect:false};
 const snapshot={version:'ncaa-fbs-prospective-v1',season:2026,generatedAt:at,researchQualified:false,defenseFixtures:{[g.id]:v}};
 const d=O.defensiveContext(g,snapshot,now);assert.ok(d);assert.equal(d.away.scheduleStrength,.08);assert.equal(d.away.adjusted.passing.epaPreventedAboveMean,.20);assert.equal(d.away.allowed.explosivePassRate20Plus,undefined);
 const base=O.apply(g,p,history,12,now),out=O.apply(g,p,history,12,now,null,null,null,snapshot);
 for(const k of ['awayScore','homeScore','rankScore','winnerId','expectedAwayScore','expectedHomeScore'])assert.equal(out[k],base[k]);
 assert.deepEqual(out.ncaaOffense.defensiveContext,d);
 assert.deepEqual(A.makeRecord('ncaa',g,out,now).ncaaOffense.defensiveContext,d);
 assert.deepEqual(A.ncaaTacticalCaptures({[g.id]:out},[g],now)[0].ncaaOffense.defensiveContext,d);
 for(const bad of [{...v,awayId:'h'},{...v,kickoff:'2026-12-11T23:00:00Z'},{...v,scoringEffect:true},{...v,adjustedProfileAt:new Date(now+1).toISOString()},{...v,away:{...v.away,games:2}},{...v,away:{...v.away,latestGameAt:at}}])assert.equal(O.defensiveContext(g,{...snapshot,defenseFixtures:{[g.id]:bad}},now),null);
 assert.equal(O.defensiveContext(g,snapshot,Date.parse(g.date)),null);
 assert.equal(O.defensiveContext(g,{...snapshot,generatedAt:'2026-12-07T00:00:00Z'},now),null);
});

test('NCAA neutral offense play mix weights opposing pass and rush defense in the existing fixed budget',()=>{
 const build=swap=>({version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-500).toISOString(),games:Object.fromEntries(history.map(x=>[x.id,{kickoff:x.kickoff,awayId:x.ids[0],homeId:x.ids[1],scores:[x.scores[x.ids[0]],x.scores[x.ids[1]]],teams:Object.fromEntries(x.ids.map(id=>{
  const neutral=id==='a'?(swap?6:24):id==='h'?(swap?24:6):15;
  return [id,{n:100,epa:0,success:50,passN:50,rushN:50,passEpa:id==='a'?20:id==='h'?0:-5,rushEpa:id==='a'?-20:id==='h'?0:5,players:{},scoreStates:{earlyClose:{n:30,passN:neutral,rushN:30-neutral}}}];
 }))}]))});
 const a=O.profile(g,history,now,null,build(false)).sportsdataverse,b=O.profile(g,history,now,null,build(true)).sportsdataverse;
 assert.ok(a.passRushStyle.away.share>a.passRushStyle.home.share);
 assert.ok(a.adjustment>b.adjustment);assert.equal(a.components.filter(x=>['passEPA','rushEPA'].includes(x.key)).reduce((n,x)=>n+x.share,0),.16);
 const invalid=build(false);invalid.games.a0.teams.a.scoreStates.earlyClose.passN=100;
 assert.equal(O.profile(g,history,now,null,invalid).sportsdataverse.passRushStyle,null);
});
