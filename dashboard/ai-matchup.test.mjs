import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {withAIMatchup,_aiMatchupTesting} from '../worker/ai-matchup.js';
const require=createRequire(import.meta.url);
const UI=require('./ai-matchup-ui.js');
const body={
 sport:'nfl',gameId:'401888888',kickoff:new Date(Date.now()+2*86400000).toISOString(),
 teams:{away:{id:'1',name:'Away NFL Team'},home:{id:'2',name:'Home NFL Team'}},
 forecast:{awayScore:23,homeScore:17},
 comparison:{awayScored:27.6,homeScored:23.4,awayAllowed:18.7,homeAllowed:20.1,awayRest:6,homeRest:5},
 defensive:{away:20,home:14},
 periods:[
 {quarter:1,away:7,home:3},{quarter:2,away:3,home:7},
 {quarter:3,away:10,home:0},{quarter:4,away:3,home:7}
 ],
 tdCandidates:[{name:'Offensive Runner',team:'Away NFL Team',hits:7,sample:10}],
 availability:[{name:'Receiver',team:'Home NFL Team',status:'Questionable'}]
};
const ORIGIN='https://currentscy.github.io';
const worker=withAIMatchup({fetch:async()=>new Response('original route',{status:200})});
const request=(path,init={})=>new Request('https://worker.example'+path,init);
test('five question descriptions are deterministic and honest when live AI is unavailable',()=>{
 const e={...body};
 const output=UI.fiveWs(e);
 for(const k of ['who','what','where','when','why'])assert.ok(output[k].length>0,k);
 assert.match(output.when,/period-specific scoring estimates/);
 assert.match(output.where,/allowing 20\.1/);
 assert.equal(UI.periodLeans(e).length,4);
 assert.deepEqual(UI.periodLeans(e).map(x=>[x.label,x.away,x.home]),[
  ['End Q1',7,3],['Halftime',10,10],['End Q3',20,10],['Final',23,17]
 ]);
 assert.equal(UI.periodLeans({...e,periods:[]}).length,0);
 assert.match(UI.fiveWs({...e,periods:[]}).when,/cannot be ranked/);
});
test('browser evidence uses actual matchup, game forecast and observed TDs',()=>{
 const g={id:'401888888',date:body.kickoff,competitors:[
  {homeAway:'away',team:{id:'1',displayName:'Away NFL Team'}},
  {homeAway:'home',team:{id:'2',displayName:'Home NFL Team'}}
 ]};
 const model={awayScore:23,homeScore:17,comparison:body.comparison,nflScenario:{
  defenseAlternative:{away:20,home:14}},
  periodModel:{basis:'verified-event-simulation',
    periodAway:body.periods.map(x=>x.away),
    periodHome:body.periods.map(x=>x.home)}};
 const e=UI.buildEvidence('nfl',g,model,{injuries:[
  {team:'Home NFL Team',players:[{name:'Receiver',status:'Questionable'}]}]},[
  {name:'Offensive Runner',team:'Away NFL Team',hits:7,starts:10}
 ]);
 assert.equal(e.tdCandidates[0].hits,7);
 assert.equal(e.availability[0].status,'Questionable');
 assert.deepEqual(e.periods,body.periods);
 assert.equal(UI.buildEvidence('ncaa',g,model,{},[]).sport,'ncaa');
 assert.equal(UI.buildEvidence('ufc',g,model,{},[]),null);
});
test('strict server evidence input refuses invented periods and oversize/restricted fields',()=>{
 const clean=_aiMatchupTesting.safeEvidence(body);
 assert.equal(clean.periods.length,4);
 assert.equal(clean.defensive.away,20);
 assert.equal(clean.tdCandidates.length,1);
 const wrongPeriod={...body,periods:[{quarter:1,away:100,home:300}]};
 assert.equal(_aiMatchupTesting.safeEvidence(wrongPeriod).periods,null);
 assert.equal(_aiMatchupTesting.safeEvidence({...body,gameId:'../evil'}),null);
 assert.equal(_aiMatchupTesting.safeEvidence({...body,sport:'ncaab'}).sport,'ncaab');
 assert.equal(_aiMatchupTesting.safeEvidence({...body,sport:'ufc'}),null);
 assert.equal(_aiMatchupTesting.safeEvidence({...body,forecast:{awayScore:250,homeScore:0}}),null);
});
test('provider output schema rejects unsupported scenario and missing 5W',()=>{
 const good={who:'Who',what:'What',where:'Where',when:'When',why:'Why',
  risks:'Risk',missing:'Missing',scenario:'defensive'};
 assert.deepEqual(_aiMatchupTesting.parseAnswer(JSON.stringify(good)),good);
 assert.equal(_aiMatchupTesting.parseAnswer(JSON.stringify({...good,scenario:'99% chance'})),null);
 assert.equal(_aiMatchupTesting.parseAnswer(JSON.stringify({...good,where:undefined})),null);
});
test('AI status truthfully reports no server key and does not pretend successful analysis',async()=>{
 const health=await worker.fetch(request('/ai-health'),{},{});
 assert.equal(health.status,200);
 assert.equal((await health.json()).configured,false);
 const response=await worker.fetch(request('/ai-matchup',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify(body)}),{},{});
 assert.equal(response.status,503);
 assert.equal((await response.json()).code,'not_configured');
});
test('untrusted origin cannot submit prompts and non-AI Worker routes still work',async()=>{
 const noOrigin=await worker.fetch(request('/ai-matchup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),{GROQ_API_KEY:'secret'},{});
 assert.equal(noOrigin.status,403);
 const other=await worker.fetch(request('/health'),{},{});
 assert.equal(await other.text(),'original route');
});
test('real configured provider mocked: records structured 5Ws, never computes probabilities',async()=>{
 const prior=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>{
  assert.match(String(url),/groq\.com/);
  const sent=JSON.parse(opts.body);
  assert.match(sent.messages[0].content,/WHO might win/);
  assert.equal(sent.temperature,.15);
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({
   who:'Away NFL Team leads',what:'Defensive scoring case',
   where:'Away attack vs home defense',
   when:'Third quarter allocation leads; not a probability',
   why:'Recent opponent points allowed',
   risks:'Turnovers',missing:'Direct defender data',scenario:'defensive'
  })}}]}),{status:200});
 };
 try{
  const res=await worker.fetch(request('/ai-matchup',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify(body)}),
   {GROQ_API_KEY:'fake-server-secret'},{});
  assert.equal(res.status,200);
  const result=await res.json();
  assert.equal(result.provider,'Groq');
  assert.equal(result.analysis.scenario,'defensive');
  assert.equal(result.computedProbability,false);
  assert.equal(result.analysis.probability,undefined);
  assert.doesNotMatch(JSON.stringify(result),/fake-server-secret/);
 }finally{globalThis.fetch=prior}
});
test('website Prediction screen actually mounts 5W evidence critique and calls AI client',()=>{
 const html=fs.readFileSync('./index.html','utf8');
 const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
 assert.match(html,/src="\.\/dashboard\/ai-matchup-ui\.js(?:\?v=\d+)?"/);
 assert.match(inline,/aiFirstPanel\(sp,g,p,e\)/);
 assert.match(inline,/aiMatchupPanel\(sp,g,p,e\)/);
 assert.match(html,/src="\.\/ai-core\/tactics\.js"/);
 assert.match(inline,/if\(state\.page==='game'\)\{[^\n]*startResearchBridge\(\);startCurrentGameAI\(\);/);
 assert.match(inline,/CurrentscyAI\.request\(/);
 assert.match(inline,/AI scenario assessment/);
 assert.match(inline,/Why this prediction\?/);
});
