/* V4.0.9 soccer game-state intelligence. Actual reported events trigger
 * separate timestamped forecasts; original pregame baseline remains frozen.
 * No named-player injury risk or impact is invented.
 */
(function(root){
'use strict';
const PATH='./research-ledger/live/';
const LEAGUES={'eng.1':'soccer-england','esp.1':'soccer-spain',
 'ita.1':'soccer-italy','ger.1':'soccer-germany','fra.1':'soccer-france',
 'uefa.champions':'soccer-ucl','uefa.europa':'soccer-uel',
 'usa.1':'soccer-mls','mex.1':'soccer-mexico'};
const POLL=120000;
let dataset=null,checked=0,pending=null;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>Number.isFinite(v)?(100*v).toFixed(1)+'%':'—';
function identity(game,league){
 return (LEAGUES[league]||'')+':'+String(game?.id||'');
}
function validated(f,key){
 if(!f||f.gameKey!==key||!/^v409-conditional-score-time-poisson$/.test(f.model||''))return false;
 const p=f.outcomeModel||{},score=f.observedScore||{};
 if(!Number.isFinite(Date.parse(f.predictedAt))||!Number.isInteger(f.matchMinute)||f.matchMinute<1||f.matchMinute>89)return false;
 if(!(['away','home'].every(side=>Number.isInteger(score[side])&&score[side]>=0)))return false;
 if(!['away','home','draw'].every(x=>Number.isFinite(p[x])&&p[x]>=0&&p[x]<=1))return false;
 if(Math.abs(p.away+p.home+p.draw-1)>.002)return false;
 return f.calibrated===false&&f.injuryRiskEstimated===false&&f.playerContributionVerified===false;
}
function current(game,league,all=dataset){
 if(!all||!LEAGUES[league])return null;
 const key=identity(game,league);
 const observed=all.latest?.games?.[key]||null;
 const raw=(Array.isArray(all.forecasts)?all.forecasts:[])
  .filter(x=>validated(x,key)).sort((a,b)=>Date.parse(b.predictedAt)-Date.parse(a.predictedAt));
 return {match:observed,forecast:raw[0]||null,risk:all.risk?.[league]||null,key};
}
function timeline(match){
 const events=(match?.events||[]).filter(e=>e.kind==='red-card'||e.kind==='substitution').slice(-5);
 if(!events.length)return '';
 const teams=match.teams||{};
 const team=id=>Object.values(teams).find(x=>String(x.id)===String(id))?.name||'Unknown team';
 return '<div class="soccer-live-events">'+events.map(e=>{
  const kind=e.kind==='red-card'?'Red card':'Substitution';
  const injury=e.reason==='injury-explicit-in-source'?' · injury reported explicitly':' · reason not confirmed';
  const detail=e.player?' · '+e.player:' · player identity unconfirmed';
  return '<div class="soccer-event"><strong>'+esc(e.minute)+'\u2032 '+esc(kind)+'</strong>'+
   '<span>'+esc(team(e.teamId))+esc(detail)+(e.kind==='substitution'?esc(injury):'')+'</span></div>';
 }).join('')+'</div>';
}
function render(game,league,all=dataset){
 const item=current(game,league,all);
 if(!item)return '';
 const {match,forecast,risk}=item;
 if(!match&&!forecast)return '';
 const age=match?Date.now()-Date.parse(match.observedAt):Infinity;
 const fresh=Number.isFinite(age)&&age>=0&&age<30*60000;
 const events=match?.eventCoverage==='reported'?timeline(match):'';
 const riskHTML=risk?.available?
  '<p class="soccer-risk">Historical red-card occurrence: <strong>'+fmt(risk.fraction)+'</strong>'+
  ' of '+esc(risk.completedSample)+' completed '+esc(league)+' matches with event coverage'+
  ' (95% sampling interval '+fmt(risk.interval95?.[0])+'–'+fmt(risk.interval95?.[1])+').'+
  ' Not an individual player probability.</p>':
  '<p class="soccer-risk">Pregame red-card frequency: '+esc(risk?.completedSample??0)+
  ' recorded matches with event timelines; a reliable occurrence estimate is not yet available.</p>';
 const p=forecast?.outcomeModel, f=forecast;
 const forecastRecent=f&&Number.isFinite(Date.parse(f.predictedAt))&&Date.now()-Date.parse(f.predictedAt)<30*60000;
 const candidate=forecastRecent&&f&&p?
  '<div class="soccer-live-forecast"><h4>New prediction after observed match events</h4>'+
  '<div class="soccer-outcome"><span>Away '+fmt(p.away)+'</span><span>Draw '+fmt(p.draw)+'</span><span>Home '+fmt(p.home)+'</span></div>'+
  '<p>At '+esc(f.matchMinute)+'\u2032: away '+esc(f.observedScore.away)+'–'+esc(f.observedScore.home)+
  ' home · model score '+esc(p.mostLikelyScore?.away)+'–'+esc(p.mostLikelyScore?.home)+
  ' · expected remaining goals '+esc(f.remainingExpectedGoals?.away)+'–'+esc(f.remainingExpectedGoals?.home)+'</p>'+
  (Array.isArray(f.triggerEvents)&&f.triggerEvents.some(x=>x.kind==='red-card')?
    (f.redCardAdjustment?.available?
     '<p>Red-card adjustment learned from '+esc(f.redCardAdjustment.sample)+' earlier card matches; not calibrated.</p>':
     '<p>Red card confirmed; numerical card impact is not yet supported by enough comparable historical evidence. The score/time update does not model a card disadvantage.</p>'):'')+
  '<small>Recorded '+esc(f.predictedAt)+' · uncalibrated model · original pregame prediction unchanged.</small></div>':'';
 const status=match?'Last confirmed snapshot '+esc(match.observedAt)+
  (fresh?' · recent':' · old snapshot; not a live feed'):'No recent match-state capture';
 if(!fresh&&!candidate)return '';
 const warning=match&&match.eventCoverage!=='reported'?
  '<p>Detailed events unavailable from the source; substitution and red-card status cannot be confirmed.</p>':'';
 return '<section class="soccer-learning-card" aria-label="Soccer event-sensitive game forecast">'+
  '<h3>Live events & updated match forecast</h3>'+
  '<small class="soccer-source">'+status+'</small>'+
  (fresh?events:match?'<p>Previously archived events are not treated as current.</p>':'')+
  warning+(candidate||'')+
  '<details><summary class="soccer-source">Event data notes</summary>'+riskHTML+'<small>An unexpected injury is not predicted. Only explicitly reported injuries are labeled. Model estimates are uncalibrated.</small></details></section>';
}
async function load(callback,force=false){
 if(pending)return pending;
 if(!force&&dataset&&Date.now()-checked<POLL)return dataset;
 const read=name=>fetch(PATH+name,{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);
 pending=Promise.all([
  read('soccer-latest.json'),read('soccer-forecasts.json'),
  read('soccer-event-odds.json'),read('soccer-games.json')
 ]).then(([latest,forecasts,risk,games])=>{
  // Historical player evidence is independent of optional live forecasts and odds.
  const liveReady=!!latest?.games&&Array.isArray(forecasts)&&!!risk;
  const historyReady=Array.isArray(games);
  if(!liveReady&&!historyReady)return dataset;
  const next={latest:liveReady?latest:(dataset?.latest||{games:{}}),
   forecasts:liveReady?forecasts:(dataset?.forecasts||[]),
   risk:liveReady?risk:(dataset?.risk||{}),
   games:historyReady?games:(dataset?.games||null)};
  const changed=JSON.stringify(next)!==JSON.stringify(dataset);
  dataset=next;checked=Date.now();
  if(changed&&typeof callback==='function')callback();
  return dataset;
 }).catch(()=>dataset).finally(()=>{pending=null});
 return pending;
}
function players(game,league,all=dataset){
 const R=root.CurrentscySoccerResearch;if(!R)return '';
 return R.renderPlayers(R.fixtureRows(league,game,all?.games||[]),league,game);
}
function trends(game,league,all=dataset){
 const R=root.CurrentscySoccerResearch;if(!R)return '';
 return R.renderTrends(R.fixtureRows(league,game,all?.games||[]),league,game);
}
function loadFixture(game,league,callback){
 const R=root.CurrentscySoccerResearch;if(!game||!R)return;
 R.loadFixture(league,game,dataset?.games||[],callback);
}
const api={LEAGUES,identity,current,validated,timeline,render,load,players,trends,loadFixture};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.SoccerLiveLearning=api;
})(typeof window!=='undefined'?window:globalThis);
