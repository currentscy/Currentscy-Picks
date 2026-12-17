/* V3.7.6 — Connect archived Github Actions research/AI reviews to live game pages.
 * Evidence source: same-origin, source-attributed JSON in this GitHub Pages repo.
 * Models never treat source-attributed ESPN as independently confirmed.
 */
(function(root){
'use strict';
const BASE='./research-ledger/';
const state={loadedAt:0,status:'idle',payload:null,pending:null};
const MIN=60000;
const normalize=s=>s==='ncaa-football'?'ncaa':s==='ncaa-basketball'?'ncaab':String(s).startsWith('soccer-')?'soccer':s;
function strictDate(x){const ms=Date.parse(x);return Number.isFinite(ms)?ms:null}
function validReview(review,game,sport,now=Date.now()){
 if(!review||review.status!=='reviewed'||!review.analysis||
  !['Gemini','Groq'].includes(review.provider)||normalize(review.sport)!==sport||
  String(review.gameId)!==String(game?.id))return false;
 const source=review.evidence;
 const date=strictDate(source?.kickoff),actual=strictDate(game.date);
 if(date===null||date!==actual||review.kickoff&&strictDate(review.kickoff)!==date||
    review.gameKey!==review.sport+':'+review.gameId||source.gameKey&&source.gameKey!==review.gameKey||
    source.gameId!=null&&String(source.gameId)!==String(game.id)||source.sport&&source.sport!==review.sport||
    source.marketComparison||source.market||source.quote)return false;
 const away=game.competitors?.find(x=>x.homeAway==='away');
 const home=game.competitors?.find(x=>x.homeAway==='home');
 if(!away?.team?.id||!home?.team?.id||String(away.team.id)===String(home.team.id)||
  String(source.away?.id)!==String(away?.team?.id)||
  String(source.home?.id)!==String(home?.team?.id))return false;
 // Never allow a late AI review to impersonate a pregame report.
 const saved=strictDate(review.reviewedAt);
 if(saved===null||saved>now||saved>=date||saved<date-5*86400000)return false;
 if(review.analysis?.scenario&&!['baseline','defensive','uncertain'].includes(review.analysis.scenario))return false;
 return ['who','what','where','when','why','risks','missing']
  .every(k=>typeof review.analysis[k]==='string'&&review.analysis[k].trim().length>0);
}
function viewFor(snapshot,game,sport,now=Date.now()){
 if(!['nfl','nba','ncaa','ncaab','nhl','mlb','soccer'].includes(sport)||!game)return null;
 const reviews=(snapshot?.reviews?.reviews||[]).filter(x=>validReview(x,game,sport,now));
 const latest=reviews.sort((a,b)=>Date.parse(b.reviewedAt)-Date.parse(a.reviewedAt))[0];
 if(!latest)return null;
 const conflict=reviews.some(x=>Date.parse(x.reviewedAt)===Date.parse(latest.reviewedAt)&&
  (x.provider!==latest.provider||JSON.stringify(x.analysis)!==JSON.stringify(latest.analysis)));
 return conflict?null:latest;
}
function evidenceStatus(snapshot,game,sport){
 const review=viewFor(snapshot,game,sport),quality=snapshot?.quality||{};
 const integration=snapshot?.integration||{};
 const counts=integration.metrics||{};
 return {review,provider:review?.provider||null,
  independentlyVerified:quality.independentProviderAuthenticationVerified===true,
  injuriesVerified:quality.injuryVerificationReady===true,
  lineupsVerified:quality.lineupVerificationReady===true,
  archivedForecasts:Number.isInteger(counts.savedForecasts)?counts.savedForecasts:null,
  scoredForecasts:Number.isInteger(counts.scoredForecasts)?counts.scoredForecasts:null,
  integrationAt:integration.generatedAt||null,
  sourceSummary:review?.evidence?.quality?.source||'ESPN scoreboards; independent verification pending',
  sourceURL:review?.evidence?.quality?.sourceURL||null,
  modelCandidateReady:quality.readyForStage3ModelTraining===true};
}
async function fetchJSON(path){
 // GitHub Actions research commits are written to main, while Pages
 // deployments may lag or be cancelled by another source commit.
 // Read the newest PUBLIC main-branch research first; fall back to Pages.
 const sources=[
  'https://raw.githubusercontent.com/currentscy/Currentscy-Picks/main/research-ledger/'+path,
  BASE+path
 ];
 for(const url of sources){
  const c=new AbortController(),timeout=setTimeout(()=>c.abort(),9000);
  try{
   const r=await fetch(url,{cache:'no-store',signal:c.signal,headers:{Accept:'application/json'}});
   if(!r.ok)continue;
   const value=await r.json();
   if(value&&typeof value==='object')return value;
  }catch{}finally{clearTimeout(timeout)}
 }
 throw Error('Research source temporarily unavailable');
}
function load(onChange){
 if(state.pending)return state.pending;
 if(state.loadedAt&&Date.now()-state.loadedAt<10*MIN){
  return Promise.resolve(state);
 }
 state.status='loading';
 state.pending=Promise.allSettled([
  fetchJSON('ai/game-reviews.json'),
  fetchJSON('stage2/quality.json'),
  fetchJSON('integration-health.json')
 ]).then(results=>{
  const [review,quality,integration]=results;
  state.payload={
   reviews:review.status==='fulfilled'&&review.value?.schemaVersion===1?review.value:null,
   quality:quality.status==='fulfilled'?quality.value:null,
   integration:integration.status==='fulfilled'?integration.value:null
  };
  state.status=state.payload.reviews?'ready':'partial';
  state.loadedAt=Date.now();
  return state;
 }).catch(()=>{state.status='unavailable';state.loadedAt=Date.now();return state})
  .finally(()=>{
   state.pending=null;
   if(typeof onChange==='function')onChange();
  });
 return state.pending;
}
function current(game,sport){return {...evidenceStatus(state.payload,game,sport),status:state.status}}
const api={load,current,viewFor,evidenceStatus,validReview,getStatus:()=>state.status};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyResearch=api;
})(typeof window!=='undefined'?window:globalThis);
