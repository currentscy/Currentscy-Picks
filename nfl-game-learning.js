/* V4.0.7: strictly sourced NFL halftime reforecast and next-game trend display.
 * No live LLM claims or fabricated probabilities. Reads immutable research
 * ledger snapshots produced on main by a 15-minute GitHub workflow.
 */
(function(root){
'use strict';
const BASE='./research-ledger/live/';
const POLL_MS=5*60000;
let data=null,last=0,pending=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function validateForecast(f,game){
 if(!f||f.gameKey!=='nfl:'+String(game?.id)||!['halftime','q3','live-q3','live-q4'].includes(f.checkpoint))return false;
 const time=Date.parse(f.predictedAt),start=Date.parse(game.date);
 if(!Number.isFinite(time)||!Number.isFinite(start)||time<start||
  !f.atCheckpoint||!f.revisedFinal||!f.remainingProjection)return false;
 return ['away','home'].every(k=>Number.isInteger(f.atCheckpoint[k])&&f.atCheckpoint[k]>=0&&
  Number.isInteger(f.revisedFinal[k])&&f.revisedFinal[k]>=f.atCheckpoint[k]&&
  Number.isInteger(f.remainingProjection[k])&&
  f.revisedFinal[k]===f.atCheckpoint[k]+f.remainingProjection[k]);
}
function find(game,store=data){
 if(!store)return null;
 const forecasts=(Array.isArray(store.forecasts)?store.forecasts:[])
  .filter(x=>validateForecast(x,game)).sort((a,b)=>Date.parse(b.predictedAt)-Date.parse(a.predictedAt));
 const pairs=game?.competitors||[];
 const away=pairs.find(x=>x.homeAway==='away'),home=pairs.find(x=>x.homeAway==='home');
 const stats=store.tendencies?.teams||{},a=stats[String(away?.team?.id||'')],
  h=stats[String(home?.team?.id||'')];
 const summary=store.summary?.games?.[String(game.id)]||null;
 return {forecast:forecasts[0]||null,away:a||null,home:h||null,summary};
}
function trend(name,t){
 if(!t||t.recentN<3)return '';
 const a=t.halftimeLeadsLost,b=t.halftimeLeadGames;
 const c=t.q3LeadsLost,d=t.q3LeadGames;
 const e=t.halftimeComebacks,f=t.halftimeDeficitGames;
 const samples=t.recentN;
 return '<div class="tendency-team"><strong>'+esc(name)+'</strong>'+
  '<span>Last '+esc(samples)+' completed games · second-half margin '+
  esc(t.recentSecondHalfMargin===null?'—':(t.recentSecondHalfMargin>0?'+':'')+t.recentSecondHalfMargin)+
  ' · Q4 margin '+esc(t.recentFourthQuarterMargin===null?'—':(t.recentFourthQuarterMargin>0?'+':'')+t.recentFourthQuarterMargin)+'</span>'+
  '<small>Halftime leads lost '+esc(a)+'/'+esc(b)+
  ' · Q3 leads lost '+esc(c)+'/'+esc(d)+
  ' · Comebacks from halftime deficits '+esc(e)+'/'+esc(f)+
  (Number.isInteger(t.overtimeGames)?' · Overtime games '+esc(t.overtimeGames)+(Number.isInteger(t.overtimeLosses)?' (losses '+esc(t.overtimeLosses)+')':''):'')+'</small></div>';
}
function render(game,store=data){
 const item=find(game,store);
 if(!item||(!item.forecast&&!item.away&&!item.home&&!item.summary))return '';
 const pairs=game?.competitors||[];
 const away=pairs.find(x=>x.homeAway==='away'),home=pairs.find(x=>x.homeAway==='home');
 const a=away?.team?.abbreviation||'Away',h=home?.team?.abbreviation||'Home';
 const f=item.forecast;
 const halftime=f?'<div class="tendency-live"><strong>'+
  (f.checkpoint==='halftime'?'New prediction after actual halftime':f.checkpoint==='q3'?'New prediction after actual third quarter':f.checkpoint==='live-q3'?'Live third-quarter update':'Live fourth-quarter update')+
  '</strong><div class="tendency-score">Observed checkpoint: '+esc(a)+' '+esc(f.atCheckpoint.away)+
  ' · '+esc(h)+' '+esc(f.atCheckpoint.home)+'</div>'+
  '<div class="tendency-score">Revised final estimate: '+esc(a)+' '+esc(f.revisedFinal.away)+
  ' · '+esc(h)+' '+esc(f.revisedFinal.home)+'</div>'+
  '<small>Captured '+esc(f.predictedAt)+' · earlier pregame forecast unchanged</small></div>':'';
 const history=trend(away?.team?.displayName||a,item.away)+trend(home?.team?.displayName||h,item.home);
 const count=item.summary?'<small>'+esc(item.summary.recordings)+' distinct scoreboard observations saved for this game · latest '+esc(item.summary.lastObservedAt)+'</small>':'';
 return '<section class="tendency-card" aria-label="NFL game-state learning">'+
  '<h3>Late-game tendencies & updated forecast</h3>'+halftime+history+count+
  '<p class="tendency-note">Historical fourth-quarter scoring excludes overtime; final-result lead losses include overtime where applicable. These are measured outcomes, not proof of coaching, cardio or scheme causes. Halftime forecasts use only the actual observed score and games completed before kickoff. Single-source ESPN; no calibrated betting edge claimed.</p></section>';
}
async function load(onUpdate,force=false){
 if(pending)return pending;
 if(!force&&data&&Date.now()-last<POLL_MS)return data;
 pending=Promise.all([
  fetch(BASE+'nfl-tendencies.json',{cache:'no-store'}),
  fetch(BASE+'nfl-forecasts.json',{cache:'no-store'}),
  fetch(BASE+'nfl-snapshot-summary.json',{cache:'no-store'})
 ]).then(async responses=>{
  if(responses.some(x=>!x.ok))return data;
  const [tendencies,forecasts,summary]=await Promise.all(responses.map(x=>x.json()));
  if(!tendencies||!Array.isArray(forecasts)||!summary)return data;
  const previous=JSON.stringify(data);
  data={tendencies,forecasts,summary};last=Date.now();
  if(previous!==JSON.stringify(data)&&typeof onUpdate==='function')onUpdate();
  return data;
 }).catch(()=>data).finally(()=>{pending=null});
 return pending;
}
const api={load,render,find,validateForecast,trend};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.NFLGameLearning=api;
})(typeof window!=='undefined'?window:globalThis);
