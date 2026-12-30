'use strict';
const fs=require('node:fs'),path=require('node:path'),ts=Date.parse,finite=Number.isFinite,version='football-hybrid-v4.7';
const E=require('../dashboard/nfl-winner-evidence.js');
function valid(g,r,now=Date.now()){
 return !!E.providerQuality(g,{providerEvidence:r},now);
}
async function collect(fixtures,{token=process.env.NFL_DIAGNOSTIC_TOKEN,fetcher=fetch,now=Date.now()}={}){
 if(!token||!fixtures.length)return {state:token?'no-fixtures':'missing-secret',games:{}};
 try{const r=await fetcher('https://currentscy-picks-api.johnnybawmie.workers.dev/internal/football-v47-evidence',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fixtures:fixtures.slice(0,16)}),redirect:'error',signal:AbortSignal.timeout(45000)});if(!r.ok)return {state:'http-'+r.status,games:{}};
 const j=await r.json(),at=ts(j.generatedAt),end=Date.now();if(j.version!==version||!finite(at)||at<now-600000||at>end+5000)return {state:'invalid-revision-or-time',games:{}};
 const games={};for(const f of fixtures){const x=j.games?.[f.gameId],g={id:f.gameId,date:f.kickoff,competitors:[{homeAway:'away',team:{id:f.awayId}},{homeAway:'home',team:{id:f.homeId}}]},z={...x,version};if(valid(g,z,end))games[f.gameId]=z;}
 const checks=Object.fromEntries(['games','rosters','depth','injuries','directory'].filter(k=>j.checks?.[k]).map(k=>[k,{state:['received','missing-secret','restricted','rate-limited','unauthorized','unavailable','invalid-schema','skipped'].includes(j.checks[k].state)?j.checks[k].state:'unknown',records:Number.isInteger(j.checks[k].records)?j.checks[k].records:null,pages:Number.isInteger(j.checks[k].pages)?j.checks[k].pages:null,complete:j.checks[k].complete===true}]));
 const schema=Object.fromEntries(['directoryIdentity','directoryPositionValid','gameSeason','gameIdentity','rosterIdentity','depthIdentity','depthFresh','depthRankValid','depthRankNumericString','depthPlayerIdValid','depthPositionValid','depthFilterVerified','depthPositionField','depthPositionAbbrField','depthPositionCodeField','depthPositionNameField','depthSlotField','depthChartPositionField','depthGroupField','depthPosField','injuryPlayerIdValid','injuryFresh','injuryRiskStatus','injuryIdentity','historyInputs','playerInputs'].filter(k=>Number.isInteger(j.schema?.[k])&&j.schema[k]>=0&&j.schema[k]<=10000).map(k=>[k,j.schema[k]]));
 return {state:'received',generatedAt:j.generatedAt,collectionRevision:j.collectionRevision==='identity-v5'?'identity-v5':null,schema,checks,games};
 }catch{return {state:'unavailable',games:{}}}
}
function load(g,now=Date.now()){const dir=path.join(__dirname,'../research-ledger/nfl-winner-evidence');let names;try{names=fs.readdirSync(dir).filter(n=>n.endsWith('.json')).sort().reverse().slice(0,3)}catch{return null}for(const name of names){try{const r=JSON.parse(fs.readFileSync(path.join(dir,name),'utf8')).games?.[g.id]?.providerEvidence;if(valid(g,r,now))return r;}catch{continue}}return null;}
module.exports={version,valid,collect,load};
