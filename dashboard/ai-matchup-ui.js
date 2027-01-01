/* Currentscy Picks — evidence-only 5W reasoning and AI audit client.
 * No API secrets, unverified odds or made-up touchdown/quarter probabilities.
 */
(function(root){
'use strict';
const ENDPOINT='https://currentscy-picks-api.johnnybawmie.workers.dev/ai-matchup';
const cache=new Map();
function finite(x){return typeof x==='number'&&Number.isFinite(x)}
function teamName(t){return t?.team?.displayName||t?.team?.name||''}
function buildEvidence(sport,game,prediction,gameEvidence,tdHistory,packet=null,league=null,boards=[]){
 if(!['nfl','nba','ncaa','ncaab','nhl','mlb','soccer'].includes(sport)||!game||!prediction||!finite(prediction.awayScore)||!finite(prediction.homeScore))return null;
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
 const evidence={sport,scope:sport==='soccer'?'soccer:'+league:sport,gameId:String(game.id),kickoff:game.date,
  teams:{away:{id:String(away.team.id),name:teamName(away)},
         home:{id:String(home.team.id),name:teamName(home)}},
  forecast:{awayScore:prediction.awayScore,homeScore:prediction.homeScore},
  comparison,defensive:model.defenseAlternative?
   {away:model.defenseAlternative.away,home:model.defenseAlternative.home}:null,
  periods:sport==='nfl'&&prediction.periodModel?.basis==='verified-event-simulation'&&
   Array.isArray(prediction.periodModel.periodAway)&&prediction.periodModel.periodAway.length===4&&
   Array.isArray(prediction.periodModel.periodHome)&&prediction.periodModel.periodHome.length===4?
    prediction.periodModel.periodAway.map((away,i)=>({quarter:i+1,away,home:prediction.periodModel.periodHome[i]})):[],
  tdCandidates:candidates,availability};
 const C=root.CurrentscyAIContext,ctx=C?.fromPacket(packet,evidence,Date.now(),{flow:prediction.scoreResponse,capturedAt:prediction.capturedAt});if(ctx)evidence.tacticalContext=ctx;
 const profiles=(Array.isArray(boards)?boards:[]).filter(Boolean).map(b=>C?.fromBoard(b,evidence)).filter(Boolean).sort((a,b)=>Date.parse(b.capturedAt)-Date.parse(a.capturedAt))[0];if(profiles)evidence.playerProfiles=profiles;
 return evidence;
}
function periodLeans(e){
 if(e?.sport!=='nfl'||!Array.isArray(e.periods)||e.periods.length!==4)return [];
 if(e.periods.some((x,i)=>x.quarter!==i+1||!Number.isInteger(x.away)||
  !Number.isInteger(x.home)||x.away<0||x.home<0))return [];
 const a=e.teams.away.name,h=e.teams.home.name,q=e.periods;
 function result(label,end){
  const rows=q.slice(0,end);
  const away=rows.reduce((n,x)=>n+x.away,0),home=rows.reduce((n,x)=>n+x.home,0);
  return {label,away,home,lean:away===home?'Even':away>home?a:h};
 }
 return [
  result('End Q1',1),result('Halftime',2),
  result('End Q3',3),result('Final',4)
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
 const timing=leans.length?leans.filter(x=>['End Q1','Halftime','End Q3'].includes(x.label))
  .map(x=>x.label+' '+x.lean+' ('+x.away+'–'+x.home+')').join(' · ')+
   '. These are cumulative period-specific scoring estimates from completed games, not calibrated betting probabilities.':
  'No verified quarter/half sample yet: period winners cannot be ranked.';
 return {who:lead,
  what:a+' '+m.awayScore+' – '+h+' '+m.homeScore+' is the statistical baseline.',
  where:why,
  when:timing,
  why:'Recent offense versus opposing defense, venue and rest are the active numerical inputs.'+defense,
  limitations:'Individual defender assignments and first-touchdown scoring order are not independently verified.'};
}
function key(e){return e.sport+':'+e.gameId+':'+JSON.stringify(e.forecast)+':'+JSON.stringify(e.comparison)+':'+JSON.stringify(e.defensive)+':'+JSON.stringify(e.periods)+':'+JSON.stringify(e.availability)+':'+JSON.stringify(e.tdCandidates)+':'+(root.CurrentscyAIContext?.signature(e.tacticalContext)||'')+':'+(root.CurrentscyAIContext?.signature(e.playerProfiles)||'')}
function state(e){return e?cache.get(key(e))||{status:'idle'}:{status:'no-evidence'}}
function request(e,callback){
 if(!e)return;
 const k=key(e),old=cache.get(k);
 if(old&&(old.status==='loading'||Date.now()-old.timestamp<15*60*1000))return;
 const item={status:'loading',timestamp:Date.now()};
 cache.set(k,item);
 fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(e),signal:AbortSignal.timeout(28000)})
  .then(async r=>{
   const data=await r.json().catch(()=>null);
   if(!r.ok||!data?.ok)throw Error(data?.code||'unavailable');
   if(!data.analysis||!data.provider||data.evidence?.gameId!==e.gameId||data.evidence?.sport!==e.sport||Date.parse(data.evidence?.kickoff)!==Date.parse(e.kickoff)||(data.evidence?.teams&&(String(data.evidence.teams.away?.id)!==e.teams.away.id||String(data.evidence.teams.home?.id)!==e.teams.home.id)))
    throw Error('invalid_response');
   if(e.tacticalContext&&(data.evidence?.tacticalMetrics!==e.tacticalContext.metrics.length||!!data.evidence?.hasTacticalPersonnel!==!!e.tacticalContext.personnel||!!data.evidence?.hasShotZones!==!!e.tacticalContext.shotZones||!!data.evidence?.hasSourceLineups!==!!e.tacticalContext.lineups||!!data.evidence?.hasReportedQb!==!!e.tacticalContext.reportedQb||!!data.evidence?.hasScoreResponse!==!!e.tacticalContext.scoreResponse||Number(data.evidence?.workloadPlayers||0)!==['away','home'].reduce((n,k)=>n+(e.tacticalContext.shotZones?.[k]?.workload?.length||0),0)))throw Error('tactical_evidence_unverified');
   if(e.playerProfiles&&data.evidence?.playerProfileRows!==e.playerProfiles.rows.length)throw Error('player_profile_evidence_unverified');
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
