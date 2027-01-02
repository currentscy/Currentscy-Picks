const test=require('node:test'),assert=require('node:assert/strict'),P=require('../dashboard/matchup-parlays.js'),N=require('../dashboard/nfl-player-picks.js');
const base={gameId:'g',playerId:'p',teamId:'a',metric:'recYds',threshold:50,hit:9,sample:10,recentHit:5,recentSample:5,score:.8,role:'WR1',position:'WR',matchupInputs:{values:[70,70,70,70,70,70,70,70,70,30],workloads:Array(10).fill(8),opponentAllowed:150,opponentBaseline:140,opponentGames:10,margin:0,available:true}};
const q=p=>({ticker:p.playerId+':'+p.metric+':'+(p.threshold||p.line),side:'YES',ask:p.ask??.6});
test('preserve role-specific thresholds',()=>{assert.equal(N.RULES.WR1[0][1],50);assert.equal(N.RULES.WR2[0][1],30);assert.equal(N.RULES.WR1[1][1],5);assert.equal(N.RULES.WR2[1][1],3)});
test('up to ten same-game legs, allow distinct metrics from same WR1 and exclude questionable or unmatched',()=>{const pool=[base,{...base,metric:'receptions',threshold:5},{...base,threshold:60},{...base,playerId:'other',gameId:'other'},{...base,playerId:'inj',questionableThisWeek:true},...Array.from({length:12},(_,i)=>({...base,playerId:'p'+i,score:.75-i*.01}))];const r=P.rank({sport:'nfl',gameId:'g',candidates:pool,quoteFor:q});assert.equal(r.legs.length,10);assert.equal(r.legs.filter(p=>p.playerId==='p').length,2);assert.ok(r.legs.every(p=>p.gameId==='g'&&p.playerId!=='inj'));assert.equal(P.rank({sport:'nfl',gameId:'g',candidates:pool,quoteFor:()=>null}).legs.length,10)});
test('market gaps and quotes cannot change the ranking',()=>{const pool=[{...base,playerId:'1',ask:.9},{...base,playerId:'2',ask:.2,matchupInputs:{...base.matchupInputs,values:[70,70,70,70,70,70,70,70,30,30]}}];for(const sort of ['value','probability','combined'])assert.equal(P.rank({sport:'nfl',gameId:'g',candidates:pool,quoteFor:q,sort}).legs[0].playerId,'1');assert.equal(P.rank({sport:'nfl',gameId:'g',candidates:pool,quoteFor:()=>null}).legs[0].playerId,'1')});
test('NBA PRA and constituent cannot duplicate exposure',()=>{const pool=['pra','pts','reb'].map(metric=>({...base,threshold:undefined,metric,line:20,score:metric==='pra'?.95:.8,matchupInputs:{...base.matchupInputs,values:metric==='pra'?Array(10).fill(70):[70,70,70,70,70,70,70,70,5,5]}}));assert.equal(P.rank({sport:'nba',gameId:'g',candidates:pool,quoteFor:q}).legs.length,1);assert.equal(P.rank({sport:'nba',gameId:'g',candidates:[{...pool[0],threshold:50}],quoteFor:q}).legs.length,0)});

test('matchup only allows 70 percent and distinct metrics, not duplicates or questionable players',()=>{const pool=[{...base,hit:7,recentHit:3},{...base,metric:'receptions',threshold:4,hit:7,recentHit:3},{...base,metric:'receptions',threshold:3,hit:8,recentHit:4},{...base,playerId:'bad',hit:6},{...base,playerId:'injured',questionable:true}];const r=P.rank({sport:'nfl',gameId:'g',candidates:pool,quoteFor:q});assert.equal(r.legs.length,2);assert.ok(r.legs.every(x=>x.samePlayer));assert.equal(r.legs.filter(x=>x.metric==='receptions').length,1)});

test('shared history rejects wrong fixture, stale capture and post-kickoff rows',()=>{const H=require('../dashboard/matchup-history.js'),now=Date.parse('2026-12-05T18:00Z'),g={id:'g',date:'2026-12-06T21:00Z',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},teams=['a','b'].map(id=>({id,games:Array.from({length:7},(_,i)=>({gameId:String(i),date:new Date(now-(i+1)*86400000).toISOString(),players:[{id:'p'}],allowed:{}}))})),data={schemaVersion:1,sport:'nfl',gameId:'g',kickoff:g.date,awayId:'a',homeId:'b',generatedAt:new Date(now).toISOString(),teams};assert.ok(H.valid(data,'nfl',g,now));assert.equal(H.valid({...data,awayId:'b'},'nfl',g,now),false);assert.equal(H.valid(data,'nfl',g,now+9*3600000),false);assert.equal(H.valid({...data,teams:[teams[0],{...teams[1],games:teams[1].games.map(x=>({...x,date:g.date}))}]},'nfl',g,now),false)});
test('matchup detail identifies observed opponent group, not an individual grade',()=>{const p={position:'WR',opponent:'Detroit',metric:'recYds',opponentAllowed:145,opponentGames:8,receivingRole:{label:'WR usage 2',targetsPerGame:6.2,share:.35,games:8}};assert.equal(P.roleLabel(p),'WR usage 2');assert.match(P.summary(p).join(' '),/145\.0 receiving yds\/game to WRs as a group/);assert.match(P.summary(p).join(' '),/35% of tracked WR targets/);assert.equal(P.summary({position:'WR',opponentAllowed:100,opponentGames:2}).length,0)});

test('unknown nonzero position production suppresses incomplete positional totals',()=>{const H=require('../dashboard/matchup-history.js');const a=H.allowed([{pos:'WR',stats:{recYds:50,receptions:5}},{pos:'',stats:{recYds:35,receptions:0}},{pos:'RB',stats:{rushYds:70}}],'nfl');assert.equal(a['WR:recYds'],undefined);assert.equal(a['WR:receptions'],5);assert.equal(a['RB:rushYds'],70);assert.equal(H.allowed([{pos:'WR',stats:{recYds:50}},{pos:'TE',stats:{recYds:35}}],'nfl')['WR:recYds'],50);assert.equal(P.roleLabel({position:'WR',depthRole:'WR1'}),'WR · depth 1')});

test('under requires real NO quote and context; missing positional evidence fails closed',()=>{const p={...base,direction:'under',threshold:80,hit:10,recentHit:5,matchupInputs:{...base.matchupInputs,values:Array(10).fill(60),opponentAllowed:110,opponentBaseline:150}};assert.ok(P.evaluate(p,'nfl'));assert.equal(P.evaluate({...p,matchupInputs:{...p.matchupInputs,opponentGames:2}},'nfl'),null);assert.equal(P.rank({sport:'nfl',gameId:'g',candidates:[p],quoteFor:q}).legs[0].quote,null);assert.equal(P.rank({sport:'nfl',gameId:'g',candidates:[p],quoteFor:()=>({ticker:'under',ask:.7,side:'NO'})}).legs[0].quote.side,'NO')});
test('game-script direction distinguishes trailing and leading running backs',()=>{const p={...base,position:'RB',metric:'rushYds',threshold:50,matchupInputs:{...base.matchupInputs,values:Array(10).fill(60),opponentAllowed:140,opponentBaseline:140,margin:14}};assert.ok(P.evaluate(p,'nfl').projectedMean>P.evaluate({...p,matchupInputs:{...p.matchupInputs,margin:-14}},'nfl').projectedMean)});
test('NFL exact complement uses NO ask, never 1 minus YES ask',()=>{const M=require('../dashboard/nfl-market-compare.js'),fixture={date:'2026-12-06T18:00Z',awayAbbr:'DET',homeAbbr:'ATL'},p={name:'Jared Goff',date:fixture.date,metric:'passYds',threshold:250,direction:'under',hit:8,sample:10},market={ticker:'KXNFLPASSYDS-26DEC06DETATL-GOFF-250',event_ticker:'KXNFLPASSYDS-26DEC06DETATL',yes_sub_title:'Jared Goff 250+ passing yards',status:'open',yes_ask_dollars:'.42',no_ask_dollars:'.61'};assert.equal(M.matchPlayerStat(p,fixture,[market]).ask,.61);assert.equal(M.matchPlayerStat(p,fixture,[market]).side,'NO');assert.equal(M.matchPlayerStat(p,fixture,[{...market,no_ask_dollars:null}]),null)});

test('correlation aligns exact historical game IDs, not calendar days; constant outcomes undefined',()=>{const a={...base,name:'A',line:50,direction:'over',matchupInputs:{...base.matchupInputs,datedValues:Array.from({length:8},(_,i)=>({gameId:String(i),value:i<4?60:30}))}},b={...a,name:'B',playerId:'b',direction:'under'};const d=P.dependencies([a,b])[0];assert.equal(d.n,8);assert.equal(d.phi,-1);assert.equal(d.jointHistorical,0);assert.equal(P.dependencies([a,{...b,matchupInputs:{datedValues:b.matchupInputs.datedValues.map(x=>({...x,gameId:'other'+x.gameId}))}}])[0].phi,null);assert.equal(P.dependencies([a,{...b,matchupInputs:{datedValues:b.matchupInputs.datedValues.map(x=>({...x,value:0}))}}])[0].phi,null)});
test('new tactical evidence is separate from existing matchup grade',()=>{const e={own:{coach:'Coach',coachGames:4,playerSplits:{p:{'target:short':{n:15,games:3,yardsPerOpportunity:8}}}},opponent:{coverage:{season:2025,currentSeason:false,chartedDropbacks:50,shells:{COVER_3:50}},defenders:[]}};const p={...base,tacticalEvidence:e};assert.equal(P.evaluate(p,'nfl').score,P.evaluate(base,'nfl').score);const r=P.rank({sport:'nfl',gameId:'g',candidates:[p],quoteFor:q}).legs[0];assert.match(P.summary(r).join(' '),/prior season/);assert.match(P.summary(r).join(' '),/target · short/);assert.equal(r.tactical.assignmentStatus,'unverified')});

test('v5.1 reference cards suppress archived quotes and never invent live stats or probability',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/\btype\s*=\s*["']application\/json/.test(m[1]))new vm.Script(m[2]);
 const code=html.slice(html.indexOf('function playerPortrait('),html.indexOf('function matchupParlaysPanel('));
 const ctx={window:{CurrentscyMatchupBoard:require('../dashboard/matchup-board.js')},esc:v=>String(v??'').replaceAll('<','&lt;'),liveLegActual:()=>null,liveKalshiQuote:()=>null,Date};vm.createContext(ctx);vm.runInContext(code,ctx);
 const p={key:'p',playerId:'12',teamId:'1',name:'Example Player',role:'WR1',label:'5+ receptions',metric:'receptions',line:5,direction:'over',confidence:.89,hit:9,sample:10,quote:{ask:.78,side:'YES'},reason:['Opponent sample']},g={competitors:[{team:{id:'1',abbreviation:'SEA'}}]};
 let card=ctx.premiumParlayLeg(p,0,null,null,'nfl',g,true);assert.doesNotMatch(card,/78¢|Kalshi/);assert.match(card,/Matchup score/);assert.match(card,/History/);assert.match(card,/Awaiting live data/);assert.doesNotMatch(card,/role="progressbar"/);assert.doesNotMatch(card,/89%/);assert.match(card,/headshots\/nfl\/players\/full\/12\.png/);assert.match(card,/Detailed tactical analysis/);
 ctx.liveLegActual=()=>3;card=ctx.premiumParlayLeg(p,0,null,{observation:{observedAt:new Date().toISOString(),final:false}},'nfl',g,true);assert.match(card,/3 \/ 5 receptions/);assert.match(card,/width:60%/);
 ctx.liveLegActual=()=>6;card=ctx.premiumParlayLeg(p,0,null,{observation:{observedAt:new Date().toISOString(),final:false}},'nfl',g,true);assert.match(card,/Target reached · awaiting final results/);assert.match(card,/cp-track hit/);assert.doesNotMatch(card,/HIT · Correct/);
 card=ctx.premiumParlayLeg(p,0,{actual:6,status:'hit'},{observation:{final:true}},'nfl',g,true);assert.match(card,/Correct/);assert.match(card,/width:100%/);
 card=ctx.premiumParlayLeg({...p,direction:'under'},0,{actual:6,status:'miss'},{observation:{final:true}},'nfl',g,true);assert.match(card,/Incorrect/);assert.doesNotMatch(card,/role="progressbar"/);
 card=ctx.premiumParlayLeg(p,0,null,null,'nfl',g,false);assert.match(card,/Pregame selection/);assert.doesNotMatch(card,/78¢|Kalshi/);
});

test('NFL threshold-only and NBA line-only histories share the same correlation semantics',()=>{
 const datedValues=Array.from({length:8},(_,i)=>({gameId:String(i+1),value:i<4?60:30}));
 const a={playerId:'a',threshold:50,direction:'over',matchupInputs:{datedValues}},b={playerId:'b',line:50,direction:'under',matchupInputs:{datedValues}};
 const d=P.dependencies([a,b])[0];assert.equal(d.n,8);assert.equal(d.phi,-1);assert.equal(d.jointHistorical,0);assert.equal(P.jointHistory([a,b]).hits,0);
 assert.equal(P.dependencies([a,{...b,line:undefined}])[0].n,0);
 assert.equal(P.dependencies([a,{...b,threshold:40}])[0].n,0);
 assert.equal(P.dependencies([a,{...b,direction:'invalid'}])[0].n,0);
});


test('individual defender coverage affects live ranking bidirectionally',()=>{
 const candidate=(rate)=>({...base,defenderMatchup:{status:'projected_not_confirmed',alignment:'LWR',candidates:[{id:'d',profile:{games:5,targets:40,yardsPerTarget:rate,completionRate:.5,sampleAdequate:true}}]},tacticalEvidence:{own:{playerSplits:{p:{'target:all':{yardsPerOpportunity:8,completionRate:.7,n:40,games:5}}}},opponent:{}}});
 const strong=P.rank({sport:'nfl',gameId:'g',candidates:[candidate(4)]}).legs[0],weak=P.rank({sport:'nfl',gameId:'g',candidates:[candidate(12)]}).legs[0],original=P.rank({sport:'nfl',gameId:'g',candidates:[base]}).legs[0];
 assert.ok(strong.confidence<original.confidence);assert.ok(weak.confidence>original.confidence);assert.ok(strong.context.projectedMean<original.context.projectedMean);
 assert.ok(strong.coverageTrial.trialMean<strong.coverageTrial.baselineMean);assert.ok(weak.coverageTrial.trialMean>weak.coverageTrial.baselineMean);assert.equal(strong.coverageTrial.active,true);
 const missing=candidate(4);missing.defenderMatchup.candidates.push({id:'unknown',profile:null});
 assert.equal(P.coverageTrial(missing,'nfl',original.context).status,'unavailable');
 const unknown=candidate(4);unknown.defenderMatchup.alignment='unknown';assert.equal(P.coverageTrial(unknown,'nfl',original.context).status,'unavailable');
 assert.equal(P.coverageTrial(candidate(4),'nba',original.context),null);
});


test('compact QB target mix affects live ranking and requires real evidence',()=>{
 const q={qbId:'qb',condition:'blitz',baselineShare:.2,matchupShare:.3,qbSample:100,opponentSample:80,targets:20,observedRate:.3,opponentRate:.6,highRelease:null,lowRelease:null,highTimingN:0,lowTimingN:0};
 const baseline=P.rank({sport:'nfl',gameId:'g',candidates:[base]}).legs[0];
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[{...base,qbMatchupSignal:q}]}).legs[0];
 assert.ok(a.confidence>baseline.confidence);assert.ok(a.context.projectedMean>baseline.context.projectedMean);assert.ok(a.qbTrial.trialMean>a.qbTrial.baselineMean);assert.equal(a.qbTrial.active,true);assert.equal(a.qbTrial.highRelease,null);
 const b=P.qbTrial({...base,qbMatchupSignal:{...q,matchupShare:.1}},'nfl',baseline.context);assert.ok(b.trialMean<b.baselineMean);
 assert.equal(P.qbTrial({...base,qbMatchupSignal:{...q,targets:1}},'nfl',baseline.context),null);
 assert.equal(P.qbTrial({...base,qbMatchupSignal:q},'nba',baseline.context),null);
});


test('Phase 3 pass protection adjustment is bounded',()=>{
 const p={...base,position:'QB',metric:'passYds',pocketMatchupSignal:{condition:'pressure',qbRate:.25,opponentRate:.5,qbSample:100,opponentSample:100,highSample:25,lowSample:75,baselinePerOpportunity:8,matchupPerOpportunity:5,offenseSackRate:.05,defenseSackRate:.1,highRelease:null,lowRelease:2.5,highTimingN:0,lowTimingN:30}};
 const baseline=P.rank({sport:'nfl',gameId:'g',candidates:[{...p,pocketMatchupSignal:null}]}).legs[0];
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[p]}).legs[0];
 assert.ok(a.confidence<baseline.confidence);assert.ok(a.context.projectedMean<baseline.context.projectedMean);assert.ok(a.pocketTrial.trialMean<a.pocketTrial.baselineMean);assert.equal(a.pocketTrial.active,true);assert.equal(a.pocketTrial.highRelease,null);
 assert.equal(P.pocketTrial({...p,pocketMatchupSignal:{...p.pocketMatchupSignal,highSample:5}},'nfl',baseline.context),null);
 assert.equal(P.pocketTrial(p,'nba',baseline.context),null);
});


test('Phase 4 run defense adjustment requires matched evidence',()=>{
 const p={...base,position:'RB',metric:'rushYds',runMatchupSignal:{condition:'box',baselineYpc:4,matchupYpc:3,runnerMatchedN:80,defenseMatchedN:100,minCellN:20,runnerHeavyRate:.5,defenseHeavyRate:.75,defenseStuffRate:.2,defenseExplosiveRate:.1}};
 const baseline=P.rank({sport:'nfl',gameId:'g',candidates:[{...p,runMatchupSignal:null}]}).legs[0];
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[p]}).legs[0];
 assert.ok(a.confidence<baseline.confidence);assert.ok(a.context.projectedMean<baseline.context.projectedMean);assert.ok(a.runTrial.trialMean<a.runTrial.baselineMean);assert.equal(a.runTrial.active,true);
 assert.equal(P.runTrial({...p,runMatchupSignal:{...p.runMatchupSignal,minCellN:3}},'nfl',baseline.context),null);
 assert.equal(P.runTrial(p,'nba',baseline.context),null);
 assert.equal(P.runTrial({...p,position:'QB'},'nfl',baseline.context),null);
});


test('Phase 5 charted scheme mix adjusts projections and validates sample and normalization',()=>{
 const p={...base,position:'WR',metric:'recYds',schemeMatchupSignal:{qbId:'q',condition:'shell',baseline:4,matchup:2.5,offenseN:80,defenseN:100,minCellN:20,mix:{COVER_1:{offense:.5,defense:.75},COVER_3:{offense:.5,defense:.25}}}};
 const baseline=P.rank({sport:'nfl',gameId:'g',candidates:[{...p,schemeMatchupSignal:null}]}).legs[0];
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[p]}).legs[0];
 assert.ok(a.confidence<baseline.confidence);assert.ok(a.context.projectedMean<baseline.context.projectedMean);assert.ok(a.schemeTrial.trialMean<a.schemeTrial.baselineMean);assert.equal(a.schemeTrial.active,true);
 assert.equal(P.schemeTrial({...p,schemeMatchupSignal:{...p.schemeMatchupSignal,minCellN:3}},'nfl',baseline.context),null);
 assert.equal(P.schemeTrial({...p,schemeMatchupSignal:{...p.schemeMatchupSignal,mix:{COVER_1:{offense:.5,defense:.75}}}},'nfl',baseline.context),null);
 assert.equal(P.schemeTrial(p,'nba',baseline.context),null);
});


test('target area fallback is a bounded active adjustment',()=>{
 const p={...base,position:'WR',metric:'recYds',targetAreaSignal:{qbId:'q',condition:'depth',baseline:10,matchup:7,receiverMatchedN:60,defenseMatchedN:80,minCellN:15}};
 const baseline=P.rank({sport:'nfl',gameId:'g',candidates:[{...p,targetAreaSignal:null}]}).legs[0];
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[p]}).legs[0];
 assert.ok(a.confidence<baseline.confidence);assert.ok(a.context.projectedMean<baseline.context.projectedMean);assert.ok(a.targetAreaTrial.trialMean<a.targetAreaTrial.baselineMean);
 assert.equal(a.targetAreaTrial.active,true);
 assert.equal(P.targetAreaTrial(p,'nba',baseline.context),null);
 assert.equal(P.targetAreaTrial({...p,targetAreaSignal:{...p.targetAreaSignal,minCellN:2}},'nfl',baseline.context),null);
});


test('Phase 6 personnel trial is independent and requires sufficient observed team outcomes',()=>{
 const p={...base,position:'WR',metric:'recYds',defensivePersonnel:{contrast:{defenderId:'1',defenderName:'Corner',baseline:6,lowShare:8,highShare:4,lowN:60,highN:60,lowGames:3,highGames:3}}};
 const baseline=P.rank({sport:'nfl',gameId:'g',candidates:[{...p,defensivePersonnel:null}]}).legs[0];
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[p]}).legs[0];
 assert.ok(a.confidence>baseline.confidence);assert.ok(a.context.projectedMean>baseline.context.projectedMean);assert.ok(a.personnelTrial.trialMean>a.personnelTrial.baselineMean);assert.equal(a.personnelTrial.active,true);
 assert.equal(P.personnelTrial(p,'nba',baseline.context),null);
 assert.equal(P.personnelTrial({...p,defensivePersonnel:{contrast:{...p.defensivePersonnel.contrast,lowGames:1}}},'nfl',baseline.context),null);
});


test('Phase 7 situational defense remains independent with matched samples',()=>{
 const q={condition:'down',baseline:8,matchup:6,playerN:40,defenseN:80,minCellN:10,cells:{earlyDown:{playerN:30,defenseN:40,defenseRate:4},thirdLong:{playerN:10,defenseN:40,defenseRate:12}}};
 const p={...base,position:'WR',metric:'recYds',situationSignal:q};
 const baseline=P.rank({sport:'nfl',gameId:'g',candidates:[{...p,situationSignal:null}]}).legs[0];
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[p]}).legs[0];
 assert.ok(a.confidence<baseline.confidence);assert.ok(a.context.projectedMean<baseline.context.projectedMean);assert.ok(a.situationTrial.trialMean<a.situationTrial.baselineMean);assert.equal(a.situationTrial.active,true);
 assert.equal(P.situationTrial(p,'nba',baseline.context),null);
 assert.equal(P.situationTrial({...p,situationSignal:{...q,playerN:41}},'nfl',baseline.context),null);
});

 test('correlated tactical signals share a bounded budget and expose marginal contributions',()=>{
 const p={...base,coachingSignal:{defense:{halftime:{recYds:{before:10,after:5,games:30,matchedN:300}}}},targetAreaSignal:{qbId:'q',condition:'depth',baseline:10,matchup:4,receiverMatchedN:100,defenseMatchedN:100,minCellN:30},tacticalWeights:{coachingTrial:1.75,targetAreaTrial:1.75}};
 const a=P.rank({sport:'nfl',gameId:'g',candidates:[p]}).legs[0];assert.ok(Math.abs(a.context.tacticalAdjustment)<=.08);assert.ok(a.coachingTrial.combinedMean<a.coachingTrial.withoutMean);assert.ok(a.targetAreaTrial.combinedMean<a.targetAreaTrial.withoutMean);assert.ok(Math.abs(a.context.projectedMean-a.coachingTrial.combinedMean)<1e-9);
 });


test('Phase 9 prepares settled NFL feedback before forecast generation without touching NBA or duplicate results',async()=>{
 const {prepareNflFeedback}=require('./matchup-board.cjs'),now=Date.parse('2026-12-10T12:00:00Z'),old='2026-12-09T12:00:00Z',future='2026-12-11T12:00:00Z';
 const board=(id,sport='nfl',kickoff=old)=>({id,sport,kickoff,gameId:id,legs:[{key:'leg'}]});
 const rows={predictions:[board('priced'),board('priced'),board('already'),board('nba','nba'),board('future','nfl',future),board('unverified')],results:[{id:'already',legs:[{key:'leg',status:'hit',actual:1,marketSettlement:false,observedAt:'2026-12-09T16:00:00Z'}]}],'research-predictions':[board('research')],'research-results':[],'factor-predictions':[board('factor'),board('factor'),board('factor-future','nfl',future)],'factor-results':[]};
 const fetched=[],order=[];
 const n=await prepareNflFeedback(now,{scanRows:k=>rows[k],fetchSummary:async b=>{fetched.push(b.id);return b.id==='unverified'?null:{id:b.id}},gradeBoard:(b,s)=>s?{id:b.id}:null,saveResult:(k,b,r)=>{rows[k].push(r);order.push(b.id)},refresh:()=>{assert.ok(rows.results.some(r=>r.id==='priced'));assert.ok(rows['research-results'].some(r=>r.id==='research'));assert.ok(rows['factor-results'].some(r=>r.id==='factor'));order.push('refresh')}});
 assert.equal(n,3);assert.deepEqual(fetched,['priced','unverified','research','factor']);assert.deepEqual(order,['priced','research','factor','refresh']);
});

test('cross-side overlap retains a bounded residual and preserves contradictory evidence',()=>{assert.ok(Math.abs(P.sharedResidual(.05,.05)-.01)<1e-9);assert.ok(Math.abs(P.sharedResidual(-.05,-.05)+.01)<1e-9);assert.equal(P.sharedResidual(.05,-.05),-.05);assert.equal(P.sharedResidual(0,.05),.05);});

test('matchup and universal player picks share one priced presentation and no model-only tier duplicate',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const start=html.indexOf('function matchupParlaysPanel('),end=html.indexOf('function researchParlayPanel(',start);
 const ctx={matchupParlayBoards:new Map(),parlayKey:()=> 'fixture',queueMicrotask:()=>{},loadMatchupParlays:()=>{},playerCatalogPanel:()=>'<section data-ranked-catalog>priced tiers</section>',fullRosterCoveragePanel:()=>'<details>roster</details>'};
 vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);const output=ctx.matchupParlaysPanel({id:'nba'},{},{});assert.equal((output.match(/data-ranked-catalog/g)||[]).length,1);assert.doesNotMatch(output,/Model-only research|Archived research/);
 assert.match(html,/universalLeaguePlayerPicks\('nfl',games\)/);assert.match(html,/universalLeaguePlayerPicks\('nba',games\)/);assert.doesNotMatch(html,/leaguePicksHTML\('nfl',nflPlayerBoardHTML\(\)\)|leaguePicksHTML\('nba',basketballBoardHTML\(sp\)\)/);
});

test('NFL league slate keeps remaining games through Monday, excludes completed and next-week games',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),start=html.indexOf('function nflWeeklySlate()'),end=html.indexOf('// Display the verified NFL schedule week',start),now=Date.parse('2027-01-01T19:00Z');
 class FixedDate extends Date{static now(){return now}}
 const fixtures=[{date:'2027-01-01T01:15Z',week:17,completed:true},...Array.from({length:2},(_,i)=>({date:'2027-01-02T21:30Z',week:17,id:'sat'+i})),...Array.from({length:12},(_,i)=>({date:'2027-01-03T21:30Z',week:17,id:'sun'+i})),{date:'2027-01-05T01:15Z',week:17,id:'mon'},{date:'2027-01-10T21:30Z',week:18,id:'next'}];
 const ctx={Date:FixedDate,scheduleCache:{nfl:fixtures},isCompletedGame:g=>g.completed===true,pacificDay:d=>new Date(d).toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'})};
 vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);assert.equal(ctx.nflWeeklySlate().length,15);assert.equal(ctx.nflWeeklySlate().at(-1).id,'mon');ctx.scheduleCache.nfl=fixtures.map(({week,...g})=>g);assert.equal(ctx.nflWeeklySlate().length,15);
});

test('league transport retains every independently scored in-band side instead of a shortlist',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),start=html.indexOf('function leagueBand('),end=html.indexOf('function universalLeaguePlayerPicks',start);
 const ctx={};vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
 const item=(line,p,mask)=>[line,0,p,0,...mask].map(n=>n.toString(36)).join('.');
 const board={scriptTiers:{tiers:[{legs:[]},{legs:[]},{legs:[]}],displayLadder:[['First Player','1','receptions',Array.from({length:50},(_,i)=>item(i+1,9510,[1,1,1])).join('~')],['Second Player','2','receptions',item(4,8750,[1,0,0])+'~'+item(5,7990,[0,0,1])+'~'+item(6,9200,[0,0,1])]]}};
 const result=ctx.leagueCompactGroups(board,new Set(),'nfl');assert.equal(result[0][3].split('~').length,50);assert.equal(result[1][3].split('~').length,2);assert.equal(ctx.leagueCompactGroups(board,new Set(['First Player']),'nfl').length,1);
});

 test('saved player board survives stale and changed score but never an unrelated or post-kickoff fixture',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),P=require('../ai-core/production-forecast.js'),html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const start=html.indexOf('function latestIndependentPlayerBoard'),end=html.indexOf('function playerCatalogPanel',start),g={id:'123',date:'2027-01-02T21:30Z',competitors:[{homeAway:'away',team:{id:'28'}},{homeAway:'home',team:{id:'30'}}]},now=Date.parse('2027-01-02T07:00Z'),script=P.scoreScript('nfl',g,{awayScore:19,homeScore:25});
 const record={sport:'nfl',gameId:'123',awayId:'28',homeId:'30',kickoff:g.date,capturedAt:'2027-01-02T03:12Z',personnelVerified:true,scriptContext:script,scriptTiers:{tiers:[{legs:[{}]}]}};
 const ctx={window:{CurrentscyProductionForecast:P,CurrentscySharpMoneyV2:{validScriptTiers:()=>true}},Date};vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
 assert.equal(ctx.latestIndependentPlayerBoard('nfl',g,{recorded:record},now),record);assert.equal(ctx.latestIndependentPlayerBoard('nfl',{...g,id:'124'},{recorded:record},now),null);assert.equal(ctx.latestIndependentPlayerBoard('nfl',g,{recorded:{...record,capturedAt:g.date}},now),null);assert.equal(ctx.latestIndependentPlayerBoard('nfl',g,{recorded:{...record,awayId:'29'}},now),null);
 });

test('a conflicting player team cannot evade fixture identity quarantine through a different metric',()=>{
 const a={...base,name:'Player Name'},b={...base,name:'Player Name',teamId:'h',metric:'receptions',threshold:5},good={...base,playerId:'safe',name:'Same Name'};for(const candidates of [[a,b,good],[b,a,good]]){
  const r=P.rank({sport:'nfl',gameId:'g',candidates});assert.equal(r.selectionAudit.identityRejected,2);assert.ok(r.legs.some(x=>x.playerId==='safe'));assert.ok(r.legs.every(x=>x.playerId!=='p'));
 }
});
