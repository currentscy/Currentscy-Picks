'use strict';
const fs=require('node:fs'), path=require('node:path');
const periods=['7','30','90','lifetime'];
const database='19d5acc0-5b00-4597-b15b-ded3ac8f09bc';
function statement(snapshot){
  if(snapshot?.version!==1||!Number.isFinite(Date.parse(snapshot.asOf))||
     new Date(snapshot.asOf).toISOString()!==snapshot.asOf)throw Error('Invalid performance snapshot');
  const params=[];
  for(const k of periods){
    const w=snapshot.windows[k];
    if(!['picks','confidence','tickets','props','players'].every(f=>Array.isArray(w?.[f])))
      throw Error('Incomplete reporting window');
    const body=JSON.stringify({data:w,integrity:snapshot.integrity});
    if(Buffer.byteLength(body)>=1800000)throw Error('Aggregate exceeds snapshot budget');
    params.push(k,snapshot.asOf,body);
  }
  // One atomic upsert. Replays and delayed publications cannot double count
  // or replace a later result. Analogous results keep their original as-of.
  return {sql:'INSERT INTO performance_summary_v1(period,as_of,summary) VALUES '+periods.map(()=>'(?,?,?)').join(',')+
    ' ON CONFLICT(period) DO UPDATE SET as_of=excluded.as_of,summary=excluded.summary'+
    ' WHERE excluded.as_of>performance_summary_v1.as_of AND excluded.summary<>performance_summary_v1.summary',params};
}
async function publish(){
  const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.PERFORMANCE_D1_TOKEN;
  const file=path.join(process.env.RUNNER_TEMP,'picks-performance.json');
  if(!fs.existsSync(file)){console.log('No fresh snapshot for this job');return;}
  if(!account||!token){console.log('Private snapshot publication inactive. No D1 mutation attempted.');return;}
  if(!/^[a-f0-9]{32}$/i.test(account)||process.env.GITHUB_REPOSITORY!=='currentscy/Currentscy-Picks'||
      process.env.GITHUB_REF!=='refs/heads/main')throw Error('Unexpected publication target');
  const payload=statement(JSON.parse(fs.readFileSync(file,'utf8')));
  const result=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+database+'/query',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload)});
  const body=result.ok?await result.json():null;
  if(body?.success!==true||body.result?.[0]?.success!==true)throw Error('D1 did not confirm summary publication, HTTP '+result.status);
  console.log('Verified performance publication, changed windows:',body.result[0].meta.changes);
}
module.exports={statement};
if(require.main===module)publish().catch(()=>{console.error('Private performance publication failed. Check D1 configuration.');process.exitCode=1});
