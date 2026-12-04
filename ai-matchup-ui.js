/* Currentscy Picks — evidence-only 5W reasoning and AI audit client.
 * No API secrets, unverified odds or made-up touchdown/quarter probabilities.
 */
(function(root){
'use strict';
const ENDPOINT='https://currentscy-picks-api.johnnybawmie.workers.dev/ai-matchup';
const cache=new Map();
function finite(x){return typeof x==='number'&&Number.isFinite(x)}
function teamName(t){return t?.team?.displayName||t?.team?.name||''}
function buildEvidence(sport,game,prediction,gameEvidence,tdHistory){
 if(!['nfl','nba'].includes(sport)||!game||!prediction||!finite(prediction.awayScore)||!finite(prediction.homeScore))return null;
 const cs=game.competitors||[];
 const away=cs.find(c=>c.homeAway==='away'),home=cs.find(c=>c.homeAway==='home');
 if(!away?.team?.id||!home?.team?.id||!/^\d{5,13}$/.test(String(game.id)))return null;
 const c=prediction.comparison||{},model=prediction.nflScenario||{};
 const comparison={};
 for(const k of ['awayScored','homeScored','awayAllowed','homeAllowed','awayRest','homeRest'])
  if(finite(c[k]))comparison[k]=c[k];
 const availability=(gameEvidence?.injuries||[]).flatMap(t=>
  (t.players||[]).filter(p=>/out|inactive|questionable|doubtful|injured reserve/i.test(String(p.status||'')))
   .map(p=>({team:t.team,name:p.name,status:p.status}))).slice(0,9);
 const candidates=sport==='nfl'&&Array.isArray(tdHistory)?tdHistory.slice(0,5).map(x=>({
  name:x.name,team:x.team,hits:x.hits,sample:x.starts
 })):[];
 return {sport,gameId:String(game.id),kickoff:game.date,
  teams:{away:{id:String(away.team.id),name:teamName(away)},
         home:{id:String(home.team.id),name:teamName(home)}},
  forecast:{awayScore:prediction.awayScore,homeScore:prediction.homeScore},
  comparison,defensive:model.defenseAlternative?
   {away:model.defenseAlternative.away,home:model.defenseAlternative.home}:null,
  periods:Array.isArray(model.quarterRows)?model.quarterRows.map(q=>({quarter:q.quarter,away:q.away,home:q.home})):[],
  tdCandidates:candidates,availability};
}
function periodLeans(e){
 if(e?.sport!=='nfl'||!Array.isArray(e.periods)||e.periods.length!==4)return [];
 const a=e.teams.away.name,h=e.teams.home.name;
 function result(label,rows){
  const away=rows.reduce((n,q)=>n+q.away,0),home=rows.reduce((n,q)=>n+q.home,0);
  return {label,away,home,lean:away===home?'Even':away>home?a:h};
 }
 const q=e.periods;
 return [
  result('1st quarter',[q[0]]),result('2nd quarter',[q[1]]),
  result('3rd quarter',[q[2]]),result('4th quarter',[q[3]]),
  result('1st half',q.slice(0,2)),result('2nd half',q.slice(2))
 ];
}
function fiveWs(e){
 if(!e)return null;
 const a=e.teams.away.name,h=e.teams.home.name,m=e.forecast,c=e.comparison||{};
 const lead=m.awayScore===m.homeScore?'No clear winner':m.awayScore>m.homeScore?a:h;
 const why=Number.isFinite(c.awayScored)&&Number.isFinite(c.homeAllowed)&&
  Number.isFinite(c.homeScored)&&Number.isFinite(c.awayAllowed)
  ?a+' scores '+c.awayScored.toFixed(1)+' PPG versus '+h+' allowing '+c.homeAllowed.toFixed(1)+
   '; '+h+' scores '+c.homeScored.toFixed(1)+' versus '+a+' allowing '+c.awayAllowed.toFixed(1)+'.'
  :'Recent verified offense-versus-defense averages are unavailable.';
 const defense=e.defensive?
  ' Defensive case: '+a+' '+e.defensive.away+', '+h+' '+e.defensive.home+'.':'';
 const leans=periodLeans(e);
 const timing=leans.length?leans.filter(x=>['1st quarter','3rd quarter','2nd half'].includes(x.label))
  .map(x=>x.label+' '+x.lean+' ('+x.away+'–'+x.home+')').join(' · ')+
   '. These are historical-share allocations, not period-win probabilities.':
  'No verified quarter/half sample yet: period winners cannot be ranked.';
 return {who:lead,
  what:a+' '+m.awayScore+' – '+h+' '+m.homeScore+' is the statistical baseline.',
  where:why,
  when:timing,
  why:'Recent offense versus opposing defense, venue and rest are the active numerical inputs.'+defense,
  limitations:'Individual defender assignments and first-touchdown scoring order are not independently verified.'};
}
function key(e){return e.sport+':'+e.gameId+':'+JSON.stringify(e.forecast)+':'+JSON.stringify(e.comparison)+':'+JSON.stringify(e.defensive)+':'+JSON.stringify(e.periods)+':'+JSON.stringify(e.availability)+':'+JSON.stringify(e.tdCandidates)}
function state(e){return e?cache.get(key(e))||{status:'idle'}:{status:'no-evidence'}}
function request(e,callback){
 if(!e)return;
 const k=key(e),old=cache.get(k);
 if(old&&(old.status==='loading'||Date.now()-old.timestamp<15*60*1000))return;
 const item={status:'loading',timestamp:Date.now()};
 cache.set(k,item);
 fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(e),signal:AbortSignal.timeout(14000)})
  .then(async r=>{
   const data=await r.json().catch(()=>null);
   if(!r.ok||!data?.ok)throw Error(data?.code||'unavailable');
   if(!data.analysis||!data.provider||data.evidence?.gameId!==e.gameId)
    throw Error('invalid_response');
   item.status='ready';item.result=data;item.timestamp=Date.now();
  }).catch(error=>{
   item.status=error.message==='not_configured'?'not_configured':'unavailable';
   item.error=String(error.message||'unavailable').slice(0,75);
   item.timestamp=Date.now();
  }).finally(()=>{if(typeof callback==='function')callback()});
}
const api={buildEvidence,periodLeans,fiveWs,state,request,key};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyAI=api;
})(typeof window!=='undefined'?window:globalThis);
