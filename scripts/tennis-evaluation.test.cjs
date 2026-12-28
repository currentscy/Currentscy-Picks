'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../ai-core/tennis-evaluation.js'),AI=require('./tennis-ai-review.cjs'),C=require('./tennis-cycle.cjs'),L=require('./live-tennis-evidence.cjs'),H=require('./tennis-discovery-history.cjs');
const hour=3600000,now=Date.parse('2026-12-21T05:55Z'),iso=t=>new Date(t).toISOString(),stamp=now-6*hour,id='tennis/wta:187618',ids=['3705','3182'],names=['Joanna Garland','Ekaterina Alexandrova'];
const p={matchId:id,forecastId:id+'|v',target:{id,ids,names,stamp:stamp-hour/2},asOf:iso(stamp-5*hour),winner:0,coverage:60,features:[{label:'Court surface',value:.25,weight:20},{label:'Official ranking',value:-.5,weight:5},{label:'Opponent-adjusted form',value:.22,weight:20}]};
const o={matchId:id,forecastId:p.forecastId,ids,stamp,observedAt:iso(stamp+hour*2),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/wta/scoreboard',actualWinner:'3182'};
const g={id,date:iso(stamp),completed:true,status:'Final',competitors:ids.map((id,i)=>({team:{id,displayName:names[i]},winner:i===1}))};
const future={id:'live-tennis:42',sourceMatchId:'42',source:'Live Tennis',providerTour:'itf',providerGender:'women',providerPlayerIds:['13','14'],playerNames:['Alpha Player','Beta Player'],tour:'ITF',providerStart:iso(now+hour),start:iso(now+hour),observedAt:iso(now-3000),modelEligible:false};
const dom=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
test('the completed list recovers the immutable Garland miss after a 30-minute delay',()=>{
 const s={window:{CurrentscyTennisEvaluation:E},isCompletedGame:x=>x.completed};
 vm.createContext(s);vm.runInContext(dom.slice(dom.indexOf('function completedGrade('),dom.indexOf('function paintGradeCards(')),s);
 const grade=s.completedGrade('tennis',g,'tennis',[],[p],null,now,[o]);
 assert.equal(grade.status,'miss');assert.equal(grade.pick,names[0]);assert.equal(grade.sharedSettled,true);
 assert.equal(s.completedGradeReceipt(grade,[],now).sharedSettled,true);
 assert.equal(E.receipt({...g,competitors:g.competitors.slice().reverse()},[p],[o],now).status,'miss');
 assert.equal(E.receipt(g,[p],[{...o,actualWinner:ids[0]}],now).status,'unverified');
 assert.equal(E.receipt(g,[p],[o,{...o,actualWinner:ids[0]}],now).status,'unverified');
});
test('reschedule reconciliation requires matching result time, tour, identity and pre-both-starts capture',()=>{
 for(const alt of [{...o,ids:['3705','wrong']},{...o,stamp:stamp-1000},{...o,observedAt:iso(now+1)},{...o,source:o.source.replace('wta','atp')},{...o,forecastId:'other'}])assert.equal(E.receipt(g,[p],[alt],now),null);
 for(const q of [{...p,asOf:iso(stamp-30)},{...p,competitionShadow:true},{...p,shadowOnly:true},{...p,target:{...p.target,stamp:stamp-4*24*hour}}])assert.equal(E.receipt(g,[q],[o],now),null);
 assert.equal(E.receipt(g,[p],[],now),null);
});
test('past listings cannot generate a pre-match forecast and retain the last pre-match evaluation',()=>{
 const tracked={fixtures:{'42':{id:'42',ids:future.providerPlayerIds,names:future.playerNames,gender:'wta',tour:'itf',stamp:now+hour,firstSeen:future.observedAt}}};
 const feed={observedAt:future.observedAt,matches:[future]},fixtures=C.listings(feed,tracked,now);
 const report=C.report({fixtures,now,tracked,lower:{coverage:[{matchId:future.id,stamp:now+hour,state:'awaiting-independent-identity-anchors',linkedPlayers:1,anchorProgress:[{distinctOpponents:2},{distinctOpponents:1}]}]}});
 assert.equal(report.entries[0].linkedPlayers,1);assert.equal(report.entries[0].anchors[1],1);
 const past=C.listings(null,tracked,now+2*hour);assert.equal(past.length,1);assert.equal(past.filter(x=>Date.parse(x.start)>now+2*hour).length,0);
 assert.equal(C.report({fixtures:past,now:now+2*hour,tracked,prior:report}).entries[0].state,report.entries[0].state);
 assert.equal(C.report({fixtures:past,now:now+2*hour,tracked}).entries[0].state,'closed');
 assert.equal(C.listings({...feed,observedAt:iso(now-7*hour)},tracked,now).length,0);
 assert.equal(C.listings({...feed,matches:[{...future,source:'other'}]},tracked,now).length,0);
});
test('available full-name player history is descriptive only, even with an unmatched opponent',()=>{
 const rows=[1,2].map(i=>({genre:'wta',match_id:String(i),date:'2026-12-0'+i+' 12:00:00',joueur1:'Alpha Player',joueur1_id:'1',joueur2:'Third Player',joueur2_id:'8',vainqueur_id:'1',score:'6-3 6-2'}));
 const profile=H.historical(rows,[future],now).profiles[future.id];assert.equal(profile.players[0].historyCount,2);assert.equal(profile.players[1].historyCount,null);assert.equal(profile.modelEligible,false);
 assert.equal(H.historical(rows,[{...future,providerGender:'men'}],now).matched,0);
});
test('Live Tennis scheduling reuses healthy recent data and keeps detail calls six hours apart',()=>{
 const prev={observedAt:iso(now-20*60000),schemaValid:true,lastDetailAt:iso(now-5*hour)};
 assert.equal(L.planCycle(prev,now).skip,true);assert.equal(L.planCycle(prev,now+hour/2).detail,false);assert.equal(L.planCycle(prev,now+hour).detail,true);
});
test('sensitivity and blind AI review use only derived facts, keep both verdicts, and never overwrite the forecast',async()=>{
 const before=JSON.stringify(p),session={calls:{},cooldowns:{},budget:2},seen=[];
 const args={forecasts:[p],outcomes:[o],clock:()=>now,session,env:{GROQ_API_KEY:'test',GEMINI_API_KEY:'test'},request:async(url,opt,provider)=>{
  seen.push(provider);assert.doesNotMatch(opt.body,/Garland|Alexandrova|actualWinner|187618|3705|3182/);
  const content=JSON.stringify({reviews:[{id:0,check:'serve'}]});
  return provider==='Gemini'?{candidates:[{content:{parts:[{text:content}]}}]}:{choices:[{message:{content}}]};
 }};
 const result=await AI.review(args);assert.equal(result.rows.length,2);assert.deepEqual(seen,['Gemini','Groq']);assert.ok(result.rows.every(r=>r.phase==='retrospective'));assert.equal(JSON.stringify(p),before);
 await AI.review({...args,prior:result});assert.equal(seen.length,2);
 assert.equal(E.risk(p).rankOpposes,true);assert.equal(E.risk(p).serve,false);
 assert.equal(AI.parse({reviews:[{id:0,check:'invented'}]},[AI.facts(p)]),null);
 assert.equal(AI.parse({reviews:[{id:0,check:'surface'}]},[AI.facts(p)]),null);
});
test('cooldowns, malformed replies, unqualified and late records never become AI picks',async()=>{
 const args={forecasts:[p,{...p,winner:null},{...p,asOf:iso(now)}],outcomes:[o],clock:()=>now,session:{calls:{},cooldowns:{Gemini:now+hour},budget:1},env:{GROQ_API_KEY:'test',GEMINI_API_KEY:'test'},request:async()=>({choices:[]})};
 const result=await AI.review(args);assert.equal(result.eligible,1);assert.equal(result.providers.Gemini,'cooldown');assert.equal(result.providers.Groq,'invalid');assert.equal(result.rows.length,0);
 const blocked=await AI.review({...args,session:{calls:{Groq:1},cooldowns:{},budget:1}});assert.equal(blocked.providers.Groq,'budget');
});
test('ITF detail displays proof counts and explains a withheld evaluation',()=>{
 const box={window:{CurrentscyTennisEvaluation:E},state:{},esc:String,fixture:future};
 vm.createContext(box);vm.runInContext(dom.slice(dom.indexOf('const tennisDiscoveryState='),dom.indexOf('function tennisSportPage(')),box);
 const result=vm.runInContext("tennisDiscoveryState.selected=fixture;tennisDiscoveryState.cycle={entries:[{matchId:fixture.id,stamp:Date.parse(fixture.start),ids:fixture.providerPlayerIds,names:fixture.playerNames,state:'awaiting-independent-identity-anchors',linkedPlayers:1,anchors:[2,0]}]};tennisDiscoveryGamePage()",box);
 assert.match(result,/Player identities verified 1\/2/);assert.match(result,/Alpha Player · 2 verified opponents/);assert.match(result,/Beta Player · 0 verified opponents/);
});

test('ITF verified form renders ten-game order only with the matching fixture identity',()=>{
 const box={window:{CurrentscyTennisEvaluation:E},state:{},esc:String,fixture:{...future,providerStart:iso(Date.now()+hour),start:iso(Date.now()+hour)}};
 vm.createContext(box);vm.runInContext(dom.slice(dom.indexOf('const tennisDiscoveryState='),dom.indexOf('function tennisSportPage(')),box);
 const markup=vm.runInContext(`(()=>{const p={available:15,measured:3,windows:{10:{observed:10,wins:7,sequence:'WWWLWWLWLW'}},sameSurface:{wins:5,observed:8}};const c={linkedPlayers:2,ids:fixture.providerPlayerIds,stamp:Date.parse(fixture.providerStart),checkedAt:new Date(Date.now()-1000).toISOString(),profiles:[p,p]};return [tennisVerifiedITFForm(fixture,c),tennisVerifiedITFForm(fixture,{...c,ids:['wrong','14']}),tennisVerifiedITFForm(fixture,{...c,linkedPlayers:1})]})()`,box);
 assert.match(markup[0],/Verified ITF form · Last 10/);assert.match(markup[0],/7\/10/);assert.equal(markup[1],'');assert.equal(markup[2],'');
});
