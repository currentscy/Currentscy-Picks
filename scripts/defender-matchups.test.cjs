const test=require('node:test'),assert=require('node:assert/strict'),F=require('./defender-matchups.cjs'),W=require('./player-workload.cjs');
test('explicit alignment projects opposite corner; inactive defender excluded',()=>{const p={playerId:'r',position:'WR',metric:'recYds'},own={depthVerified:true,defensiveDepth:[{id:'r',slot:'LWR',rank:1}]},opp={reported:true,players:[{id:'1',status:'Out'}],defensiveDepth:[{id:'1',name:'Out',slot:'RCB',rank:1},{id:'2',name:'Backup',slot:'RCB',rank:2},{id:'3',name:'Left',slot:'LCB',rank:1}],starters:[]};const x=F.projected(p,own,opp,null);assert.equal(x.status,'projected_not_confirmed');assert.deepEqual(x.candidates.map(x=>x.id),['2']);assert.equal(x.historical.length,0);assert.equal(F.projected(p,own,{...opp,reported:false},null).status,'unavailable')});
test('depth parser keeps roles and does not relabel generic WR as slot',()=>{const data={positions:[{position:{abbreviation:'RCB'},athletes:[{athlete:{id:'1',displayName:'Corner'},rank:1}]},{position:{abbreviation:'WR'},athletes:[{athlete:{id:'2',displayName:'Receiver'}}]}]};assert.equal(F.depth(data).find(x=>x.id==='1').slot,'RCB');assert.equal(F.depth(data).find(x=>x.id==='2').slot,'WR')});
test('exact adapter rejects duplicates and missing license',()=>{const now=Date.parse('2026-12-05T20:00Z'),x={gameId:'1',playId:'2',receiverId:'3',defenderId:'4',offenseTeamId:'5',defenseTeamId:'6',kickoff:'2026-12-01T20:00Z',observedAt:'2026-12-02T20:00Z',assignmentType:'primary_target_coverage',source:'https://provider.example/chart',complete:true,yards:10},d={schemaVersion:1,provider:'Licensed test',licenseAllowsPublication:true,generatedAt:'2026-12-03T20:00Z',assignments:[x]};assert.equal(F.validateFeed(d,now).length,1);assert.equal(F.validateFeed({...d,licenseAllowsPublication:false},now).length,0);assert.equal(F.validateFeed({...d,assignments:[x,x]},now).length,0);assert.equal(F.aggregate([x])[0].yardsPerTarget,10)});
test('workload separates efficiency from opportunity',()=>{const p={playerId:'r',metric:'rushYds',direction:'over',date:'2026-12-06T18:00Z'},team={games:Array.from({length:7},(_,i)=>({date:new Date(2026,10,i+1).toISOString(),players:[{id:'r',stats:{rushYds:85,rushAtt:18}}]}))};const pre=W.expected(p,team);assert.equal(pre.expected,18);const x=W.compare({...p,workloadExpectation:pre},{rushYds:43,rushAtt:8});assert.equal(x.pattern,'opportunity shortfall');assert.ok(x.actualEfficiency>x.expectedEfficiency);assert.equal(W.compare(p,{rushYds:43}).expected,null);assert.equal(W.metric({metric:'rushYds',position:'QB'}),'rushAtt')});
test('NBA shot attempts parsed separately from makes',()=>{const B=require('../dashboard/basketball-picks.js'),s={boxscore:{players:[{team:{id:'1'},statistics:[{labels:['MIN','FG','3PT','FT','PTS'],athletes:[{athlete:{id:'p',displayName:'P'},stats:['32','6-12','2-5','3-4','17']}]}]}]}};const v=B.parseBox(s,'1')[0].stats;assert.equal(v.fga,12);assert.equal(v.threeAtt,5);assert.equal(v.fta,4)});


test('coverage profiles retain season fallback, sample counts and missing status for any role',()=>{
 const p={playerId:'r',position:'WR',metric:'recYds'},own={depthVerified:true,defensiveDepth:[]},opp={reported:true,players:[],defensiveDepth:[{id:'1',name:'Left',slot:'LCB',rank:1},{id:'2',name:'Right',slot:'RCB',rank:1},{id:'3',name:'Slot',slot:'NB',rank:1}],starters:[]};
 const evidence={opponent:{defenders:[{id:'1',games:8,targets:32,completions:16,yards:160,yardsPerTarget:5,completionRate:.5,profileWindow:'season',sampleAdequate:true,windows:{season:{targets:32}}},{id:'3',games:1,targets:2,completions:1,yards:8,yardsPerTarget:4,profileWindow:'season',sampleAdequate:false}]}};
 const x=F.projected(p,own,opp,evidence),by=Object.fromEntries(x.candidates.map(d=>[d.id,d]));
 assert.equal(by['1'].profile.profileWindow,'season');assert.equal(by['1'].profile.completionRate,.5);assert.equal(by['1'].profileStatus,'adequate_sample');assert.equal(by['2'].profile,null);assert.equal(by['2'].profileStatus,'missing_charted_profile');assert.equal(by['3'].profileStatus,'limited_sample');
});


test('front projections distinguish confirmed replacements from uncertain starters and generic alignment',()=>{
 const own={reported:true,players:[{id:'1',status:'Out'},{id:'3',status:'Questionable'}],defensiveDepth:[{id:'1',name:'Starter',slot:'LT',rank:1},{id:'2',name:'Replacement',slot:'LT',rank:2},{id:'3',name:'Right',slot:'RT',rank:1},{id:'4',name:'Reserve',slot:'RT',rank:2}],starters:[]};
 const opp={reported:true,players:[],defensiveDepth:[{id:'5',name:'Right edge',slot:'RE',rank:1},{id:'6',name:'Left edge',slot:'LE',rank:1}],starters:[]};
 const x=F.frontMatchup(own,opp,{own:{frontProfiles:{'2':{recentSnapGames:3,recentOffenseShare:.8}}},opponent:{frontProfiles:{'5':{pressures:12,pressuresGames:4}}}});
 assert.equal(x.blockers.find(d=>d.id==='2').replacement,true);
 assert.equal(x.blockers.find(d=>d.id==='3').availability,'uncertain');
 assert.equal(x.blockers.some(d=>d.id==='4'),false);
 assert.deepEqual(x.pairs.find(d=>d.slot==='LT').rusherIds,['5']);
 assert.equal(x.rushers.find(d=>d.id==='5').profile.pressures,12);
 assert.equal(x.individualBlockingEfficiency,null);
 assert.equal(x.exactAssignments,false);
 assert.equal(F.frontMatchup({...own,reported:false},opp,null),null);
});
test('front slots preserve explicit offensive and defensive side',()=>{
 const d=F.depth({positions:[{position:{abbreviation:'LT'},athletes:[{athlete:{id:'1',displayName:'LT'}}]},{position:{abbreviation:'RDE'},athletes:[{athlete:{id:'2',displayName:'RDE'}}]}]});
 assert.deepEqual(d.map(x=>x.slot),['LT','RE']);
});


test('Phase 6 personnel distinguishes absence, uncertainty and ambiguous replacements',()=>{
 const now=Date.parse('2026-12-09T20:00Z'),kickoff='2026-12-13T18:00Z',at=new Date(now-60000).toISOString(),p={metric:'recYds',position:'WR'};
 const opp={reported:true,statusFetchedAt:at,players:[{id:'1',status:'Out'},{id:'3',status:'Questionable'}],defensiveDepth:[{id:'1',name:'Starter',slot:'LCB',rank:1},{id:'2',name:'Backup',slot:'LCB',rank:2},{id:'3',name:'Slot',slot:'NB',rank:1},{id:'4',name:'Slot Backup',slot:'NB',rank:2}],starters:[]};
 const w={recentGamesObserved:4,recentGamesEligible:5,recentMeanShare:.8,teamOutcomeContrast:{metrics:{recYds:{baseline:6,lowShare:8,highShare:4,lowN:60,highN:60,lowGames:3,highGames:3}}}};
 const cv=(id,y)=>({id,windows:{season:{sampleAdequate:true,targets:25,games:6,yardsPerTarget:y,completionRate:.6}}});
 const e={observedAt:at,opponent:{defensiveWorkload:{'1':w,'2':{recentGamesObserved:4,recentMeanShare:.35},'3':w},defenders:[cv('1',5),cv('2',8)]}};
 const x=F.personnelImpact(p,opp,e,now,kickoff);
 assert.equal(x.changes.find(c=>c.original.id==='1').replacement.id,'2');
 assert.equal(x.changes.find(c=>c.original.id==='1').coverageDelta.yardsPerTarget,3);
 assert.equal(x.changes.find(c=>c.original.id==='3').confirmedOut,false);
 assert.equal(x.changes.find(c=>c.original.id==='3').replacement,null);
 assert.equal(x.contrast.defenderId,'1');
 assert.equal(F.personnelImpact(p,{...opp,players:[{id:'1',status:'Out'},{id:'1',status:'Available'}]},e,now,kickoff).contrast,null);
 assert.equal(F.personnelImpact(p,{...opp,players:[{id:'different',name:'Starter',status:'Out'}]},e,now,kickoff).contrast,null);
 assert.equal(F.personnelImpact(p,{...opp,players:[{name:'Starter',status:'Out'}]},e,now,kickoff).contrast,null);
 assert.equal(F.personnelImpact(p,{...opp,players:[{id:'1',status:'Out'},{id:'3',status:'Out'}]},e,now,kickoff).contrast,null);
 assert.equal(F.personnelImpact(p,{...opp,players:[{id:'1',status:'Questionable'}]},e,now,kickoff).contrast,null);
 assert.equal(F.personnelImpact(p,{...opp,statusFetchedAt:new Date(now-7200000).toISOString()},e,now,kickoff),null);
 assert.equal(F.personnelImpact(p,{...opp,defensiveDepth:[...opp.defensiveDepth,{id:'5',name:'Other',slot:'LCB',rank:2}]},e,now,kickoff).changes.find(c=>c.original.id==='1').replacement,null);
});

test('uncertain first-string coverage defender is not silently replaced',()=>{
 const p={playerId:'r',position:'WR',metric:'recYds'},own={depthVerified:true,defensiveDepth:[{id:'r',slot:'LWR',rank:1}]},opp={reported:true,players:[{id:'1',status:'Questionable'}],defensiveDepth:[{id:'1',name:'Starter',slot:'RCB',rank:1},{id:'2',name:'Reserve',slot:'RCB',rank:2}],starters:[]};
 const x=F.projected(p,own,opp,null);assert.deepEqual(x.candidates.map(v=>v.id),['1']);assert.equal(x.candidates[0].availability,'uncertain');
});

test('coverage roles preserve CB1 CB2 nickel safety and LB; historical pair must match current teams',()=>{
 const p={playerId:'11',position:'WR',metric:'recYds'},own={id:'1',depthVerified:true,defensiveDepth:[]},opp={id:'2',reported:true,players:[{id:'6',status:'Out'}],defensiveDepth:[{id:'21',name:'CB1',slot:'CB1',rank:1},{id:'22',name:'CB2',slot:'CB2',rank:1},{id:'23',name:'Nickel',slot:'NB',rank:1},{id:'24',name:'Safety',slot:'FS',rank:1},{id:'25',name:'Linebacker',slot:'LB',rank:1},{id:'6',name:'Inactive',slot:'SS',rank:1}],starters:[]};
 const row={receiverId:'11',defenderId:'24',gameId:'100',offenseTeamId:'1',defenseTeamId:'2',yards:7,complete:true,source:'https://provider.example/chart'};
 const e={opponent:{defensiveWorkload:{'24':{recentMeanShare:.9,recentGamesObserved:5}}}};
 const x=F.projected(p,own,opp,e,[row,{...row,gameId:'101',defenseTeamId:'3'}]);
 assert.equal(x.assignmentStatus,'future_assignment_unconfirmed');assert.equal(x.status,'projected_not_confirmed');
 assert.deepEqual(x.coverageRoles.map(d=>d.id),['21','22','23','24','25']);assert.equal(x.coverageRoles.find(d=>d.id==='24').recentSnapShare,.9);assert.equal(x.coverageRoles.find(d=>d.id==='24').primaryCandidate,false);
 assert.equal(x.historical.length,1);assert.equal(x.historical[0].targets,1);assert.equal(x.historical[0].status,'provider_charted_historical');
 assert.deepEqual(F.depth({positions:[{position:{abbreviation:'CB1'},athletes:[{athlete:{id:'21',displayName:'One'},rank:1}]},{position:{abbreviation:'CB2'},athletes:[{athlete:{id:'22',displayName:'Two'},rank:1}]}]}).map(x=>x.slot),['CB1','CB2']);
});
test('line evidence bounds simultaneous participation without calling it measured or individual grade',()=>{
 const now=Date.parse('2026-12-10T18:00Z'),kickoff='2026-12-13T18:00Z',at=new Date(now-60000).toISOString();
 const own={reported:true,statusFetchedAt:at,players:[],starters:[],defensiveDepth:['LT','LG','C','RG','RT'].map((slot,i)=>({id:String(i+1),slot,rank:1,name:slot}))};
 const game={gameId:'a',date:'2026-12-06',shares:{'1':1,'2':.9,'3':.8,'4':.9,'5':1},passN:40,nonSackN:38,runN:20,runYards:100};
 const e={observedAt:at,own:{offensiveLine:{games:[game,{...game,gameId:'b',shares:{'1':1,'2':.9,'3':.8,'4':.9}},{...game,gameId:'future',date:'2026-12-20'}]}}};
 const x=F.offensiveLine(own,e,now,kickoff);assert.equal(x.status,'projected_five');assert.equal(x.unitOverlapBounds.games,1);assert.ok(x.unitOverlapBounds.meanLowerBound<.6&&x.unitOverlapBounds.meanLowerBound>.57);assert.equal(x.unitOverlapBounds.meanUpperBound,.805);assert.equal(x.playerEvidence.find(p=>p.id==='5').observedGames,1);assert.equal(x.playerEvidence[0].individualBlockingGrade,null);assert.equal(x.unitOutcomes.dropbacks,80);assert.equal(x.unitOutcomes.sacks,4);assert.equal(x.unitOutcomes.yardsPerDesignedRun,5);
});
test('coverage HTTPS connector fails closed without credentials and never follows redirects',async()=>{
 const now=Date.parse('2026-12-05T20:00Z'),x={gameId:'1',playId:'2',receiverId:'3',defenderId:'4',offenseTeamId:'5',defenseTeamId:'6',kickoff:'2026-12-01T20:00Z',observedAt:'2026-12-02T20:00Z',assignmentType:'primary_target_coverage',source:'https://provider.example/chart',complete:true,yards:10},d={schemaVersion:1,provider:'Licensed test',licenseAllowsPublication:true,generatedAt:'2026-12-03T20:00Z',assignments:[x]},env={COVERAGE_ASSIGNMENTS_URL:'https://provider.example/export',COVERAGE_ASSIGNMENTS_TOKEN:'test-token'};
 const summary=async()=>({header:{competitions:[{id:'1',date:x.kickoff,status:{type:{completed:true}},competitors:[{team:{id:'5'}},{team:{id:'6'}}]}]},boxscore:{players:[{team:{id:'5'},statistics:[{athletes:[{athlete:{id:'3'}}]}]},{team:{id:'6'},statistics:[{athletes:[{athlete:{id:'4'}}]}]}]}});
 assert.equal((await F.loadExact(now,summary,{env:{},fetchExport:()=>{throw Error('must not fetch')}})).status,'not_configured');
 const ok=await F.loadExact(now,summary,{env,fetchExport:async(url,opts)=>{assert.equal(url,env.COVERAGE_ASSIGNMENTS_URL);assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer test-token');return new Response(JSON.stringify(d))}});
 assert.equal(ok.status,'verified_historical_rows');assert.equal(ok.rows.length,1);assert.equal(JSON.stringify(ok).includes('test-token'),false);
 const denied=await F.loadExact(now,summary,{env:{...env,COVERAGE_ASSIGNMENTS_URL:'http://provider.example'},fetchExport:()=>{throw Error('must not fetch')}});assert.equal(denied.status,'invalid_or_unavailable_export');assert.equal(denied.rows.length,0);
});


test('Phase 2 current-season defender profile takes precedence over prior charted pair; prior stays supplementary',()=>{
 const p={playerId:'3',position:'WR',metric:'recYds',date:'2026-12-13T18:00Z'},own={id:'5',depthVerified:true,defensiveDepth:[{id:'3',slot:'LWR',rank:1}]},opp={id:'6',reported:true,players:[],defensiveDepth:[{id:'4',name:'Corner',slot:'RCB',rank:1}],starters:[]};
 const profile={id:'4',games:5,targets:20,completions:10,yards:100,yardsPerTarget:5,completionRate:.5,profileWindow:'last5',sampleAdequate:true,currentSeason:true,sourceSeason:2026};
 const rows=season=>Array.from({length:9},(_,i)=>({gameId:String(Math.floor(i/3)+100),playId:String(i),receiverId:'3',defenderId:'4',offenseTeamId:'5',defenseTeamId:'6',kickoff:season+'-11-'+String(Math.floor(i/3)+10)+'T18:00Z',observedAt:season+'-11-20T18:00Z',source:'https://provider.example/chart',scoringAuthorized:true,complete:true,yards:10}));
 const x=F.projected(p,own,opp,{opponent:{defenders:[profile]}},rows(2025));
 assert.equal(x.candidates[0].profile.profileWindow,'last5');assert.equal(x.historical[0].targets,9);
 const fallback=F.projected(p,own,opp,{opponent:{defenders:[]}},rows(2025)).candidates[0].profile;
 assert.equal(fallback.currentSeason,false);assert.equal(fallback.gameDates.length,3);
 const current=F.projected(p,own,opp,{opponent:{defenders:[profile]}},rows(2026)).candidates[0].profile;
 assert.equal(current.currentSeason,true);assert.equal(current.profileWindow,'licensed receiver-defender history');
});

test('explicit outside receiver does not imply a single generic corner assignment',()=>{
 const p={playerId:'r',position:'WR',metric:'recYds'};
 const own={depthVerified:true,defensiveDepth:[{id:'r',slot:'LWR',rank:1}]};
 const opp={reported:true,players:[],starters:[],defensiveDepth:[{id:'1',name:'First corner',slot:'CB',rank:1},{id:'2',name:'Second corner',slot:'CB',rank:2},{id:'3',name:'Reserve',slot:'CB',rank:3}]};
 const result=F.projected(p,own,opp,null);
 assert.deepEqual(result.candidates.map(d=>d.id),['1','2']);
 assert.equal(result.assignmentStatus,'future_assignment_unconfirmed');
 assert.equal(result.alignment,'LWR');
});
