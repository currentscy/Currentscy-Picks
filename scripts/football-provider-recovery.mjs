// One-shot recovery: use existing repository secrets without printing values or changing other bindings.
import {collectNFLProviders} from '../worker/nfl-multi-provider.mjs';
const env=process.env,token=env.NFL_DIAGNOSTIC_TOKEN,worker='https://currentscy-picks-api.johnnybawmie.workers.dev/internal/nfl-multi-provider-diagnostic';
async function probe(){
 if(!token)return {state:'missing-github-diagnostic-token'};
 try{const r=await fetch(worker,{method:'POST',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(65000)});if(!r.ok)return {state:'http-error',status:r.status};const j=await r.json();return j.revision==='nfl-multi-provider-v1'?{state:'authenticated',report:j}:{state:'unexpected-revision'};}catch{return {state:'network-error'}}
}
function summarize(j){if(!j)return null;const allowed=new Set(['verified','unverified','missing-secret','authorization-blocked','scope-or-plan-restricted','rate-limited','provider-error','network-or-timeout','invalid-json','invalid-schema','invalid-status-schema','plan-restricted','upstream-http-error','empty','payload-received','nonempty-payload','quota-exhausted','season-not-confirmed','no-matching-games']);const state=x=>allowed.has(x)?x:'unknown';return {season:Number.isInteger(j.season)?j.season:null,providers:Object.fromEntries(['apiSports','bigBalls','statyx'].map(k=>{const p=j.providers?.[k]||{};return [k,{authorization:state(p.authorization),subscription:k==='apiSports'&&p.subscription?{plan:['FREE','PRO','ULTRA','MEGA','CUSTOM','other'].includes(p.subscription.plan)?p.subscription.plan:null,active:typeof p.subscription.active==='boolean'?p.subscription.active:null}:null,checks:Object.fromEntries(Object.entries(p.checks||{}).filter(([k])=>/^[a-zA-Z]+$/.test(k)).map(([k,v])=>[k,{state:state(v.state),httpStatus:Number.isInteger(v.httpStatus)?v.httpStatus:null,records:Number.isInteger(v.records)?v.records:null}]))}]}))};}
let first=await probe(),repair='not-required';
console.log(JSON.stringify({initialWorker:{state:first.state,status:first.status??null},githubSecretsConfigured:Object.fromEntries(['NFL_DIAGNOSTIC_TOKEN','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID','API_FOOTBALL_KEY','BIGBALLS_API_KEY','STATYX_API_KEY'].map(k=>[k,!!env[k]]))}));
if(first.status===401){
 repair='missing-cloudflare-management-credentials';
 if(token&&env.CLOUDFLARE_API_TOKEN&&/^[0-9a-f]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID||'')){
  const u='https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/workers/scripts/currentscy-picks-api/secrets';
  try{
   const r=await fetch(u,{method:'PUT',headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({name:'NFL_DIAGNOSTIC_TOKEN',type:'secret_text',text:token}),redirect:'error',signal:AbortSignal.timeout(20000)});
   const j=await r.json().catch(()=>null);repair=r.ok&&j?.success===true?'dedicated-secret-updated':'cloudflare-secret-update-http-'+r.status;
  }catch{repair='cloudflare-secret-update-unavailable'}
 }
 if(repair==='dedicated-secret-updated')first=await probe();
}
console.log(JSON.stringify({repair,worker:{state:first.state,status:first.status??null,capabilities:summarize(first.report)}}));
if(env.API_FOOTBALL_KEY||env.BIGBALLS_API_KEY||env.STATYX_API_KEY){
 const direct=await collectNFLProviders(env);console.log(JSON.stringify({directGitHub:summarize(direct)}));
}else console.log(JSON.stringify({directGitHub:'no-provider-keys-in-github'}));
if(first.state!=='authenticated')process.exitCode=1;
