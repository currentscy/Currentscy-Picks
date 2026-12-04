/* V3.7.8 - AI-first tactical decision orchestrator.
 * An LLM critiques observed inputs and selects a descriptive scenario.
 * The core WILL NOT rewrite numeric picks until a separate, audited
 * out-of-sample promotion gate allows candidate model deployment.
 */
(function(root){
'use strict';
const SUPPORTED=new Set(['nfl','nba','ncaa','ncaab','nhl','mlb','soccer','tennis','ufc']);
const normalize=s=>s==='ncaa-football'?'ncaa':s==='ncaa-basketball'?'ncaab':String(s).startsWith('soccer-')?'soccer':s;
const number=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const date=x=>{const n=Date.parse(x);return Number.isFinite(n)?n:null};
const plain=(x,n=220)=>String(x??'').replace(/[<>\u0000-\u001f]/g,' ').slice(0,n).trim();
function validateReview(review,game,sport){
 if(!review||review.status!=='reviewed'||!['Gemini','Groq'].includes(review.provider)||
  !review.analysis||normalize(review.sport)!==sport||
  String(review.gameId)!==String(game?.id))return false;
 const kickoff=date(game.date),archived=date(review.evidence?.kickoff),saved=date(review.reviewedAt);
 if(kickoff===null||archived===null||saved===null||saved>=kickoff||Math.abs(kickoff-archived)>15*60000)return false;
 const away=game.competitors?.find(c=>c.homeAway==='away'),home=game.competitors?.find(c=>c.homeAway==='home');
 if(!away?.team?.id||!home?.team?.id||
  String(review.evidence?.away?.id)!==String(away.team.id)||
  String(review.evidence?.home?.id)!==String(home.team.id))return false;
 const fields=['who','what','where','when','why','risks','missing'];
 return fields.every(k=>typeof review.analysis[k]==='string'&&review.analysis[k].trim().length>0)&&
  ['baseline','defensive','uncertain'].includes(review.analysis.scenario);
}
function comparison(forecast){
 const c=forecast?.comparison||{};
 return ['awayScored','awayAllowed','homeScored','homeAllowed','awayRest','homeRest'].reduce((o,k)=>{
  const n=number(c[k]);if(n!==null&&n>=0)o[k]=n;return o;
 },{});
}
function tacticalCases(sp,p,c,away,home){
 const n=(name,x)=>x===undefined?null:{label:name,points:x};
 const attackA=n('Away attack against home defense',c.awayScored!==undefined&&c.homeAllowed!==undefined?(c.awayScored+c.homeAllowed)/2:undefined);
 const attackH=n('Home attack against away defense',c.homeScored!==undefined&&c.awayAllowed!==undefined?(c.homeScored+c.awayAllowed)/2:undefined);
 let edge=attackA&&attackH?attackH.points-attackA.points:null;
 const factors=[];
 if(attackA)factors.push(away+' scores '+c.awayScored.toFixed(1)+'; '+home+' concedes '+c.homeAllowed.toFixed(1)+' per game');
 if(attackH)factors.push(home+' scores '+c.homeScored.toFixed(1)+'; '+away+' concedes '+c.awayAllowed.toFixed(1)+' per game');
 if(c.awayRest!==undefined&&c.homeRest!==undefined)factors.push('Rest days: '+away+' '+c.awayRest+', '+home+' '+c.homeRest);
 return {attackA,attackH,edge,factors,source:'recent completed game averages; not individual tactical tracking'};
}
function build({sport,game,forecast,review,corroboration,liveAI}={}){
 if(!SUPPORTED.has(sport)||!game)return null;
 const away=game.competitors?.find(x=>x.homeAway==='away'),home=game.competitors?.find(x=>x.homeAway==='home');
 const an=plain(away?.team?.displayName||away?.team?.name||'Away',85);
 const hn=plain(home?.team?.displayName||home?.team?.name||'Home',85);
 const c=comparison(forecast),cases=tacticalCases(sport,forecast,c,an,hn);
 const pregame=date(game.date)!==null&&Date.now()<date(game.date);
 const valid=pregame&&validateReview(review,game,sport);
 const ai=valid?review.analysis:null;
 const aiFromLive=liveAI&&typeof liveAI==='object'&&['baseline','defensive','uncertain'].includes(liveAI.scenario)
  &&['who','what','where','when','why','risks','missing'].every(k=>typeof liveAI[k]==='string'&&liveAI[k].trim())?liveAI:null;
 // Prefer the source-attributed review, then a strictly parsed Worker live review.
 const selected=ai||aiFromLive;
 const provider=ai?review.provider:aiFromLive?'Live AI':null;
 const a=number(forecast?.awayScore),h=number(forecast?.homeScore);
 const modelWinner=a===null||h===null?null:a===h?'Too close to call':a>h?an:hn;
 const evidence=corroboration?.verified||[];
 const verified=Array.isArray(evidence)?evidence.length:0;
 const challenge=selected&&modelWinner&&modelWinner!=='Too close to call'?
   !plain(selected.who,300).toLowerCase().includes(modelWinner.toLowerCase()):false;
 const alt=valid?review.evidence?.projection?.defensive:null;
 const validAlt=alt&&number(alt.away)!==null&&number(alt.home)!==null&&alt.away>=0&&alt.home>=0;
 const activeScenario=selected?.scenario||'uncertain';
 const scenario=activeScenario==='defensive'&&validAlt?
  {label:'AI-selected defensive sensitivity',away:alt.away,home:alt.home,verified:false}:
  a!==null&&h!==null?{label:'Statistical baseline',away:a,home:h,verified:false}:null;
 return {
  sport,gameId:String(game.id),away:an,home:hn,hasAI:!!selected,
  provider,reviewedAt:valid?review.reviewedAt:null,
  headline:selected?plain(selected.who):modelWinner?modelWinner+' statistical lean':'No data-backed lean',
  explanation:selected?plain(selected.why,450):cases.factors.join('. ')||'No evaluated pregame evidence',
  scoreBaseline:a!==null&&h!==null?{away:a,home:h}:null,
  scenario,scenarioLabel:activeScenario,modelWinner,
  keyMatchups:cases.factors,
  sourceClass:verified>0?'corroborated':'single-source-or-unverified',
  corroboratedClaims:verified,
  alert:challenge?'AI reasoning differs from the numerical model; no automatic score adjustment was made.':null,
  limitations: selected?plain(selected.missing,260):'AI review not yet available for this match; verified lineup, player and matchup sources may be unavailable.',
  risks:selected?plain(selected.risks,260):'Injuries, pace and unexpected lineup changes could alter the forecast.',
  aiRole:selected?'AI critiques matchup evidence and chooses a scenario; unvalidated numeric changes are blocked.':
                  'Statistical fallback only; no AI reasoning has been fabricated.',
  productionModelChanged:false
 };
}
const api={build,validateReview,tacticalCases};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyEngine=api;
})(typeof window!=='undefined'?window:globalThis);
