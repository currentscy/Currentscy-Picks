/**
 * Currentscy Picks production Worker release checks.
 * Only reads Cloudflare metadata and makes a minimal AI smoke test.
 * NEVER emits API tokens or provider secrets.
 */
const phase=process.argv[2];
if(!['pre','post'].includes(phase))throw Error('Use pre or post');
const account=process.env.CLOUDFLARE_ACCOUNT_ID||'';
const token=process.env.CLOUDFLARE_API_TOKEN||'';
const host='https://currentscy-picks-api.johnnybawmie.workers.dev';
const workerName='currentscy-picks-api';
const origin='https://currentscy.github.io';
import {AI_REVISION as expectedRevision} from '../worker/ai-matchup.js';
function fail(message){console.error('RELEASE BLOCKED: '+message);process.exit(2)}
if(!account||!token)fail('Cloudflare account ID or deploy token is not in GitHub Actions secrets');
async function request(url,headers={},method='GET',body){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
 try{
  const response=await fetch(url,{headers:{Accept:'application/json',...headers},
   method,body:body?JSON.stringify(body):undefined,signal:controller.signal});
  let data;try{data=await response.json()}catch{data={}}
  return {status:response.status,data};
 }finally{clearTimeout(timeout)}
}
if(phase==='pre'){
 const root='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(account)+
  '/workers/scripts/'+workerName;
 const auth={Authorization:'Bearer '+token};
 const worker=await request(root,auth);
 if(worker.status!==200)fail('Read access to current Worker code is required before replacing it (HTTP '+worker.status+')');
 const settings=await request(root+'/settings',auth);
 if(settings.status!==200)fail('Read access to existing Worker bindings is required (HTTP '+settings.status+')');
 const bindings=settings.data?.result?.bindings;
 if(!Array.isArray(bindings))fail('Cloudflare did not return Worker binding metadata');
 const d1=bindings.find(x=>x.name==='PREDICTIONS_DB'&&x.type==='d1');
 if(!d1)fail('Production PREDICTIONS_DB binding not verified; refusing to replace Worker');
 // Resource bindings omitted from wrangler.toml would be lost on deployment.
 const extras=bindings.filter(x=>!['secret_text','plain_text','d1'].includes(x.type));
 if(extras.length)fail('Existing nonsecret Worker resource bindings require review: '+
  extras.map(x=>String(x.type)).join(', '));
 const otherD1=bindings.filter(x=>x.type==='d1'&&x.name!=='PREDICTIONS_DB');
 if(otherD1.length)fail('Additional D1 bindings require config reconciliation');
 const health=await request(host+'/?endpoint=/health',{Origin:origin});
 if(health.status!==200||health.data?.ok!==true)fail('Existing sports health endpoint is not healthy');
 const ai=await request(host+'/ai-health',{Origin:origin});
 if(ai.status!==200||ai.data?.ok!==true)fail('Existing AI health endpoint is not healthy');
 console.log(JSON.stringify({
  audit:'pre',worker:workerName,existingRoutesHealthy:true,
  priorRevision:ai.data?.revision||'legacy',d1Preserved:true,
  additionalResourceBindings:extras.length,authorizationVerified:true
 }));
}else{
 const health=await request(host+'/?endpoint=/health',{Origin:origin});
 if(health.status!==200||health.data?.ok!==true)fail('Sports API health failed after deployment');
 const ai=await request(host+'/ai-health',{Origin:origin});
 if(ai.status!==200||ai.data?.revision!==expectedRevision)
  fail('New AI code is not active in production: revision mismatch');
 if(!ai.data?.providers?.groq||!ai.data?.providers?.gemini)
  fail('Both provider secrets have not become Worker bindings');
 const kickoff=new Date(Date.now()+2*86400000).toISOString();
 const evidence={
  sport:'nfl',gameId:'401999999',kickoff,
  teams:{away:{id:'1',name:'Audit Away Team'},home:{id:'2',name:'Audit Home Team'}},
  forecast:{awayScore:24,homeScore:17},
  comparison:{awayScored:27,homeScored:20,awayAllowed:18,homeAllowed:23},
  defensive:{away:21,home:16},periods:[],tdCandidates:[],availability:[]
 };
 const audit=await request(host+'/ai-matchup',{Origin:origin,'Content-Type':'application/json'},
  'POST',evidence);
 if(audit.status!==200||audit.data?.ok!==true||!audit.data?.provider)
  fail('Worker deployed but live model inference did not return valid structured output (HTTP '+audit.status+')');
 const model=audit.data?.analysis||{};
 if(!['baseline','defensive','uncertain'].includes(model.scenario))
  fail('The live AI analysis schema is not valid');
 console.log(JSON.stringify({
  audit:'post',worker:workerName,revision:ai.data.revision,
  existingSportsHealthOK:true,groqBinding:true,geminiBinding:true,
  inferenceProvider:audit.data.provider,structuredAnalysisOK:true,
  note:'Smoke test used synthetic labeled audit evidence; not a real game prediction'
 }));
}
