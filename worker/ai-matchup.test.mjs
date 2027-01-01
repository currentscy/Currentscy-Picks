import test from 'node:test';
import assert from 'node:assert/strict';
import {withAIMatchup,AI_REVISION,_aiMatchupTesting} from './ai-matchup.js';
const origin='https://currentscy.github.io';
const text=JSON.stringify({scenario:'baseline',who:'Away',what:'Close game',where:'Offense meets defense',when:'Late',why:'Verified evidence',risks:'Counter pressure',missing:'Assignments unknown'});
function req(){return new Request('https://example.test/ai-matchup',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({sport:'nba',gameId:'401910235',kickoff:new Date(Date.now()+3600000).toISOString(),teams:{away:{id:'24',name:'Away'},home:{id:'27',name:'Home'}},forecast:{awayScore:112,homeScore:104}})})}
const worker=withAIMatchup({fetch:()=>new Response('untouched')});
const groq=()=>new Response(JSON.stringify({choices:[{message:{content:text}}]}));
const gemini=()=>new Response(JSON.stringify({candidates:[{content:{parts:[{text}]}}]}));
test('successful primary inference is used once and fallback is not called',async()=>{
 const original=globalThis.fetch,calls=[];
 try{globalThis.fetch=async u=>{calls.push(u);return groq()};
 const r=await worker.fetch(req(),{GROQ_API_KEY:'test-only-key',GEMINI_API_KEY:'test-only-key'}),j=await r.json();
 assert.equal(r.status,200);assert.equal(j.revision,AI_REVISION);assert.equal(j.provider,'Groq');assert.equal(j.computedProbability,false);
 assert.deepEqual(j.providerAttempts,[{provider:'Groq',state:'success'}]);assert.equal(calls.length,1);
 }finally{globalThis.fetch=original}
});
test('provider errors preserve fallback and expose no raw key, body, URL or exception',async()=>{
 const original=globalThis.fetch;
 try{for(const [status,state] of [[401,'authentication_failed'],[403,'permission_denied'],[429,'rate_limited'],[400,'request_rejected'],[404,'model_unavailable'],[502,'upstream_error']]){
 let calls=0;globalThis.fetch=async()=>++calls===1?new Response('DO-NOT-LEAK', {status}):gemini();
 const r=await worker.fetch(req(),{GROQ_API_KEY:'DO-NOT-LEAK',GEMINI_API_KEY:'DO-NOT-LEAK'}),body=await r.text(),j=JSON.parse(body);
 assert.equal(j.provider,'Gemini');assert.equal(calls,2);assert.equal(j.providerAttempts[0].state,state);assert.equal(j.providerAttempts[1].state,'success');assert.ok(!body.includes('DO-NOT-LEAK'));
 }}finally{globalThis.fetch=original}
});
test('invalid structured reply, absent provider and timeout are distinguishable',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=async u=>{if(String(u).includes('groq'))return new Response('not a json');throw Error('PRIVATE-CREDENTIAL')};
 const r=await worker.fetch(req(),{GROQ_API_KEY:'PRIVATE-CREDENTIAL',GEMINI_API_KEY:'PRIVATE-CREDENTIAL'}),body=await r.text(),j=JSON.parse(body);
 assert.equal(r.status,503);assert.equal(j.code,'inference_failed');assert.deepEqual(j.providerAttempts.map(x=>x.state),['invalid_response','network_or_timeout','not_configured']);assert.ok(!body.includes('PRIVATE-CREDENTIAL'));
 }finally{globalThis.fetch=original}
});

test('GPT-OSS uses documented constrained output schema within existing token budget',()=>{
 const data={sport:'nba'},p=_aiMatchupTesting.groqPayload({},data),s=p.response_format.json_schema;
 assert.equal(p.model,'openai/gpt-oss-20b');assert.equal(p.max_completion_tokens,1000);assert.equal(p.include_reasoning,false);assert.equal(p.reasoning_effort,'low');assert.equal(p.response_format.type,'json_schema');assert.equal(s.strict,true);assert.equal(s.schema.additionalProperties,false);
 assert.deepEqual([...s.schema.required].sort(),Object.keys(s.schema.properties).sort());assert.deepEqual(s.schema.properties.scenario.enum,['baseline','defensive','uncertain']);
 const fallback=_aiMatchupTesting.groqPayload({GROQ_MODEL:'other-supported-model'},data);assert.deepEqual(fallback.response_format,{type:'json_object'});assert.equal(fallback.include_reasoning,undefined);
});
test('AI wrapper preserves unrelated provider routes',async()=>{const r=await worker.fetch(new Request('https://example.test/internal/providers/ufc-history?resource=fights'),{});assert.equal(await r.text(),'untouched')});

function contextFixture(){
 const e={sport:'nba',scope:'nba',gameId:'401910235',kickoff:new Date(Date.now()+3600000).toISOString(),teams:{away:{id:'24',name:'Away'},home:{id:'27',name:'Home'}},forecast:{awayScore:112,homeScore:104}};
 const observedAt=new Date(Date.now()-60000).toISOString();
 const p={schemaVersion:1,version:'tactical-v4.3.0',scope:e.scope,gameId:e.gameId,kickoff:e.kickoff,sides:[{id:'24',side:'away'},{id:'27',side:'home'}],capturedAt:observedAt,productionChanged:false,
 metrics:[{key:'efg',away:.51,home:.55,awayAgainst:.45,homeAgainst:.60,sample:[5,4]},{key:'odds',away:.8,home:.2,awayAgainst:.5,homeAgainst:.5,sample:[5,5]}],
 personnel:{observedAt,sides:{away:{teamId:'24',injuryReportPresent:true,injuries:[{id:'123',name:'Player Example',status:'Out'}]}}},
 basketballLineupContext:{version:'basketball-lineup-context-v1',scope:e.scope,gameId:e.gameId,kickoff:e.kickoff,productionChanged:false,observedAt,sides:{away:{teamId:'24',opponentId:'27',shotMatchups:[{zone:'rim',ownFgPct:.6,opponentAllowedFgPct:.7,ownAttemptShare:.4,ownAttempts:45,opponentAttempts:61,ownGames:5,opponentGames:4}]}}},market:{price:95}};
 return {e,p};
}
test('fixture-matched sports metrics, source personnel and shot zones reach actual AI provider payload',async()=>{
 const {e,p}=contextFixture(),C=globalThis.CurrentscyAIContext;
 e.tacticalContext=C.fromPacket(p,e);
 assert.equal(e.tacticalContext.metrics.length,1);
 assert.equal(e.tacticalContext.metrics[0].homeAgainst,.6);
 assert.equal(e.tacticalContext.personnel.away.injuries[0].status,'out');
 assert.equal(e.tacticalContext.shotZones.away.shotMatchups[0].opponentAllowedFgPct,.7);
 const original=globalThis.fetch;
 try{let sent;globalThis.fetch=async(_,init)=>{sent=JSON.parse(JSON.parse(init.body).messages[1].content);return groq()};
 const r=await worker.fetch(new Request('https://example.test/ai-matchup',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(e)}),{GROQ_API_KEY:'test-only'}),j=await r.json();
 assert.equal(r.status,200);assert.equal(j.evidence.tacticalMetrics,1);assert.equal(j.evidence.hasTacticalPersonnel,true);assert.equal(j.evidence.hasShotZones,true);
 assert.deepEqual(sent.tacticalContext,e.tacticalContext);assert.equal(sent.tacticalContext.market,undefined);assert.equal(sent.forecast.awayScore,112);
 }finally{globalThis.fetch=original}
});
test('wrong teams, scope, fixture, stale or future evidence and duplicate metric keys fail closed',()=>{
 const {e,p}=contextFixture(),C=globalThis.CurrentscyAIContext,c=C.fromPacket(p,e);
 for(const bad of [{...c,awayId:'25'},{...c,scope:'nfl'},{...c,gameId:'401910236'},{...c,capturedAt:e.kickoff},{...c,capturedAt:new Date(Date.now()-73*3600000).toISOString()}])assert.equal(C.validContext(bad,e),null);
 assert.equal(C.validContext({...c,metrics:[...c.metrics,...c.metrics]},e).metrics.length,0);
 assert.equal(C.validContext({...c,personnel:{...c.personnel,away:{...c.personnel.away,teamId:'999'}}},e).personnel,undefined);
 assert.equal(C.signature(c),C.signature({...c,capturedAt:new Date(Date.now()).toISOString()}));
});

test('score-response, historical rotation and independent player projections reach inference, without market inputs',async()=>{
 const {e,p}=contextFixture(),C=globalThis.CurrentscyAIContext,stamp=p.capturedAt,side=(teamId,tag)=>({teamId,windows:{5:{sample:5,events:Array.from({length:5},(_,i)=>String(tag+i)),checkpointCounts:{trailing:2,leading:2,competitive:1},earlyCounts:{trailing:1,leading:1,competitive:3},averageLateSwing:2.5,leadProtection:{n:2,wins:2},deficitRecovery:{n:2,wins:1}}}});
 p.scoreResponse={policy:'observed-team-score-response-v1',scope:e.scope,gameId:e.gameId,kickoff:e.kickoff,sides:{away:side('24',100),home:side('27',200)}};
 const z=p.basketballLineupContext.sides.away,players=Array.from({length:5},(_,i)=>({id:String(i+101),name:'Player '+i}));
 z.lineups=[{players,games:3,seconds:1200,offense:110,defense:105,basis:'per48'}];z.workload=[{name:'Player 0',games:5,meanMinutes:32,meanStints:4},{name:'Unknown',games:5,meanMinutes:32,meanStints:4}];
 e.tacticalContext=C.fromPacket(p,e);
 const script={policy:'shared-game-script-v1',scope:e.scope,gameId:e.gameId,kickoff:e.kickoff,awayId:'24',homeId:'27',fixtureKey:JSON.stringify([e.scope,e.gameId,Date.parse(e.kickoff),'24','27']),score:{away:112,home:104}};
 const b={sportsOnly:true,personnelVerified:true,sport:'nba',gameId:e.gameId,kickoff:e.kickoff,capturedAt:stamp,awayId:'24',homeId:'27',scriptContext:script,scriptPlayerProfiles:{policy:'pregame-player-profile-v1',script,capturedAt:stamp,rows:[{playerId:'101',teamId:'24',name:'Player 0',metric:'pts',sample:10,recentSample:5,mean:17,recent:20,projected:19,scriptMargin:8,price:95}]},legs:[{price:90,playerId:'999'}]};
 e.playerProfiles=C.fromBoard(b,e);
 assert.equal(e.tacticalContext.scoreResponse.sides.away.windows[5].leadProtection.wins,2);assert.equal(e.tacticalContext.shotZones.away.workload.length,1);assert.equal(e.playerProfiles.rows.length,1);
 assert.deepEqual(C.validContext(e.tacticalContext,e),e.tacticalContext);assert.deepEqual(C.validProfiles(e.playerProfiles,e),e.playerProfiles);
 assert.equal(e.playerProfiles.rows[0].price,undefined);assert.equal(C.fromBoard({...b,sportsOnly:false},e),null);assert.equal(C.fromBoard({...b,personnelVerified:false},e),null);assert.equal(C.fromBoard(b,{...e,forecast:{awayScore:111,homeScore:104}}),null);
 const bad=structuredClone(e.tacticalContext);bad.scoreResponse.sides.away.windows[5].events[0]=e.gameId;assert.equal(C.validContext(bad,e).scoreResponse.sides.away,undefined);
 const original=globalThis.fetch;try{let sent;globalThis.fetch=async(_,init)=>{sent=JSON.parse(JSON.parse(init.body).messages[1].content);return groq()};
 const r=await worker.fetch(new Request('https://example.test/ai-matchup',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(e)}),{GROQ_API_KEY:'test-only'}),j=await r.json();
 assert.equal(r.status,200);assert.equal(j.evidence.hasScoreResponse,true);assert.equal(j.evidence.workloadPlayers,1);assert.equal(j.evidence.playerProfileRows,1);assert.deepEqual(sent.playerProfiles,e.playerProfiles);assert.deepEqual(sent.tacticalContext,e.tacticalContext);assert.equal(j.computedProbability,false);
 }finally{globalThis.fetch=original}
});
