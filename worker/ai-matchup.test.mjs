import test from 'node:test';
import assert from 'node:assert/strict';
import {withAIMatchup,AI_REVISION} from './ai-matchup.js';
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
