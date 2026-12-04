/**
 * READ ONLY: Checks whether the pre-existing Cloudflare AI Gateway token can
 * authenticate to the Cloudflare account API and inspect the existing Worker.
 * Never logs or writes token, account IDs, gateway URLs or Cloudflare response bodies.
 */
const token=process.env.CLOUDFLARE_AI_GATEWAY_TOKEN||'';
const gateway=process.env.CLOUDFLARE_AI_GATEWAY_URL||'';
const report={gatewayCredentialPresent:!!token,gatewayURLPresent:!!gateway};
function safeStatus(value){return Number.isInteger(value)?value:null}
async function http(url){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),9500);
 try{
  const res=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:abort.signal});
  const status=res.status;
  let data=null;try{data=await res.json()}catch{}
  return {status,data};
 }catch{return {status:null,data:null}}
 finally{clearTimeout(timer)}
}
if(token&&gateway){
 const verify=await http('https://api.cloudflare.com/client/v4/user/tokens/verify');
 report.apiTokenVerificationStatus=safeStatus(verify.status);
 report.apiTokenActive=verify.status===200&&verify.data?.result?.status==='active';
 let accountId=null;
 try{
  const url=new URL(gateway);
  if(url.hostname==='gateway.ai.cloudflare.com'){
   const parts=url.pathname.split('/').filter(Boolean);
   const ix=parts.indexOf('v1');
   if(ix>=0&&/^[0-9a-f]{32}$/i.test(parts[ix+1]||''))accountId=parts[ix+1];
  }
 }catch{}
 report.accountIdEmbeddedInGatewayURL=!!accountId;
 if(!accountId&&report.apiTokenActive){
  const accounts=await http('https://api.cloudflare.com/client/v4/accounts?per_page=50');
  report.accountsReadStatus=safeStatus(accounts.status);
  if(accounts.status===200&&accounts.data?.result?.length===1){
   accountId=accounts.data.result[0].id;
   report.oneReadableAccount=true;
  }
 }
 if(accountId&&report.apiTokenActive){
  const root='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(accountId)+'/workers/scripts/currentscy-picks-api';
  const worker=await http(root),bindings=await http(root+'/settings');
  report.existingWorkerReadStatus=safeStatus(worker.status);
  report.existingWorkerSettingsReadStatus=safeStatus(bindings.status);
  report.workerManagementReadVerified=worker.status===200&&bindings.status===200;
 }
 report.reusableAsWorkerDeploymentToken=report.workerManagementReadVerified===true?'possible-but-write-permission-not-proven':'not-verified';
}
console.log('Cloudflare gateway token permission audit (metadata only):');
console.log(JSON.stringify(report,null,2));
