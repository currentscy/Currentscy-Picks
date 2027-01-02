/* Compact connection and final-result evidence in the existing Model Accuracy tab. */
(function(root){'use strict';
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const soccer={'eng.1':'england','esp.1':'spain','ita.1':'italy','ger.1':'germany','fra.1':'france','usa.1':'mls','mex.1':'mexico','uefa.champions':'ucl','uefa.europa':'uel'},labels={'schedule-and-detail-verified':'Schedule + details verified','schedule-verified-detail-unverified':'Schedule verified; details unverified','historical-route-verified-current-unconfirmed':'Historical fixture verified; current unconfirmed','reachable-empty-schedule':'Reachable; no events returned','verified-payload':'Payload verified','authenticated-payload':'Authenticated payload','disabled':'Disabled','partial-payload':'Partial data','inference-verified':'Direct inference verified','archive-available':'Archive available','archive-stale-or-unverified':'Archive freshness unverified','not-configured':'Not configured','not-configured-in-actions':'Credentials unavailable to workflow','stale-payload':'Stale response'};
const names={'nhl-native':'Official NHL','mlb-native':'Official MLB','highlightly':'Highlightly','sportstats':'SportStatsAPI','sportscore':'SportScore','sportsgameodds':'SportsGameOdds · NBA final scores only','balldontlie':'BALLDONTLIE · NBA fixtures and finals','live-tennis':'Live Tennis','cito':'Cito','boxing':'Boxing','boxing-rapidapi':'Boxing RapidAPI','bigballs':'BigBalls','statyx':'Statyx','propline':'Propline (display only)','cfbd-production':'CFBD production evidence','ai-gateway':'Cloudflare AI Gateway','sportsdb-nba':'TheSportsDB · NBA team names only','nfl':'NFL','nba':'NBA','ncaa':'NCAA Football','ncaab':'NCAA Basketball','nhl':'NHL','mlb':'MLB','ufc':'UFC','tennis-atp':'ATP','tennis-wta':'WTA','worker':'Sports Worker','worker-ai':'Worker AI','cfbd':'CollegeFootballData','fpl':'Fantasy Premier League','sportsdb':'TheSportsDB','api-football':'API-Football','striker':'StrikerAPI','ufc-independent':'Independent UFC Worker','kalshi-direct':'Kalshi direct','nfl-player-markets':'NFL Kalshi gateway','basketball-markets':'NBA Kalshi gateway','nfl-personnel':'NFL personnel','direct-groq':'Groq direct','direct-gemini':'Gemini direct','archived-ai-reviews':'Archived AI reviews'};
const label=k=>names[k]||k.replace(/^soccer-/,'').replace(/^./,x=>x.toUpperCase()),state=x=>labels[x]||String(x||'unverified').replaceAll('-',' ');
function render(report,sport,global,league,now=Date.now()){
 if(report?.version!=='provider-verification-v452')return '<details class="accuracy-group"><summary>Sports &amp; API verification</summary><p>Connection audit unavailable.</p></details>';
 const t=Date.parse(report.generatedAt),fresh=Number.isFinite(t)&&t<=now&&now-t<6*3600000,keys=sport==='soccer'?(global?Object.keys(report.scopes||{}).filter(k=>k.startsWith('soccer-')):['soccer-'+soccer[league]]):sport==='tennis'?['tennis-atp','tennis-wta']:[sport];
 const relevant=['worker','worker-ai','ai-gateway','direct-groq','direct-gemini','archived-ai-reviews',...(sport==='nfl'?['nfl-personnel','bigballs','statyx','propline','api-football']:sport==='nba'?['balldontlie','sportsdb-nba','sportsgameodds','propline']:sport==='nhl'?['nhl-native']:sport==='mlb'?['mlb-native']:sport==='ncaa'?['cfbd','cfbd-production','propline']:sport==='soccer'?['fpl','sportsdb','api-football','striker','highlightly','sportstats','sportscore']:sport==='ufc'?['ufc-independent','cito']:sport==='tennis'?['live-tennis','cito']:sport==='boxing'?['boxing','boxing-rapidapi']:['propline'])];
 const row=(k,v)=>{
  const finals=Array.isArray(v.finalEvidence)?v.finalEvidence:null;
  const times=[...(finals||[]).map(x=>x.observedAt),v.checkedAt,v.observedAt].filter(x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=now).sort((a,b)=>Date.parse(a)-Date.parse(b));
  const finalSources=['balldontlie','nhl-native','mlb-native','highlightly','sportstats','sportscore','sportsgameodds','api-football'];
  const evidence=finalSources.includes(k)?(finals?finals.length+' exact matched finals':'Final-result count not supplied'):'';
  const scope=v.scope?label(v.scope):'';
  const quota=v.remaining??v.quota?.remaining;
  const details=[v.coverage,scope?'Sample scope: '+scope:'',evidence,v.historicalSample?'Archived sample (not current fixtures)':'',v.reusedFromPriorReport?'Reused prior observation':'',Number.isInteger(v.requests)?v.requests+' source requests':'',times.length?'Observed '+times[0]+(times[times.length-1]!==times[0]?' to '+times[times.length-1]:''):'',v.providerDataTimestampVerified&&v.sourceTimestamp?'Verified provider data timestamp: '+v.sourceTimestamp:''].filter(Boolean);
  return '<p class="accuracy-small"><b>'+esc(label(k))+'</b> · '+esc(state(v.state))+(v.records!=null?' · '+esc(v.records)+' records':'')+(v.httpStatus!=null?' · HTTP '+esc(v.httpStatus):'')+(quota!=null?' · '+esc(quota)+' quota remaining':'')+(v.sourceFreshness?' · '+esc(v.sourceFreshness):'')+(details.length?'<br>'+details.map(esc).join(' · '):'')+'</p>';
 };
 const e=report.requestEfficiency;
 const reuse=e?[['Historical checks',e.historicalDiagnosticsReused],['Native final-slate checks',e.nativeFinalDiagnosticsReused],['Limited-provider final slates',e.finalProviderSlatesReused],['Archived native samples',e.nativeHistoricalSampleReused],['Candidate checks',e.candidateDiagnosticsReused],['Provider cooldown suppressions',e.providerCooldownSuppressed]].filter(([,n])=>Number.isInteger(n)).map(([name,n])=>name+': '+n):[];
 const disabled=['kalshi-direct','nfl-player-markets','basketball-markets'].every(k=>report.providers?.[k]?.state==='disabled');
 return '<details class="accuracy-group"><summary>Sports &amp; API verification <small>'+esc(fresh?'Recent audit':'Audit stale or time unverified')+'</small></summary><p class="accuracy-small">'+(disabled?'Kalshi feeds disabled. ':'')+'Authorized market observations are separate from independent forecasts and AI reviews.</p><p class="accuracy-small">Report generated '+esc(report.generatedAt)+' · '+esc(report.summary?.competitionFeeds)+' competition feeds audited. Reachability does not prove complete or current underlying data.</p>'+(e?'<p class="accuracy-small">Latest collection: '+esc(e.network)+' network requests; '+esc(e.reused)+' reused within collection; '+esc(e.suppressed)+' suppressed by limits.</p>':'')+(reuse.length?'<p class="accuracy-small">Prior-report diagnostic reuse and cooldowns: '+reuse.map(esc).join(' · ')+'.</p>':'')+keys.map(k=>{const x=report.scopes?.[k];return x?'<div>'+row(k,x)+'<p class="accuracy-small">Current fixture count: '+esc(x.currentFixtures)+' · detail: '+esc(state(x.detail?.state))+' · historical check: '+esc(state(x.history?.state))+' · fallback: '+esc(state(x.fallback?.state))+'</p></div>':''}).join('')+'<p><b>Provider responses</b></p>'+relevant.filter(k=>report.providers?.[k]).map(k=>row(k,report.providers[k])).join('')+(sport==='soccer'||sport==='ufc'?Object.entries(report.freeAlternatives||{}).filter(([k])=>sport==='ufc'?k==='fight-canon-release':k!=='fight-canon-release').map(([k,v])=>row(k,v)+'<p class="accuracy-small">Research candidate only</p>').join(''):'')+'<p class="accuracy-small">Observation times mean when evidence was retrieved, not necessarily when the provider updated it. Provider timestamps are not inferred from retrieval times. No model weights changed.</p></details>'
}
function enginePanel(report,sport,now=Date.now()){
 const summary=report?.engines,record=summary?.sports?.[sport];
 if(!record||summary.version!=='v5.1')return '';
 const t=Date.parse(report.generatedAt),fresh=t<=now&&now-t<86400000;
 const header='<details class="accuracy-group"><summary>v5.1 · Engine comparisons <small>'+esc(fresh?'Pregame records':'Historical snapshot')+'</small></summary>';
 const total=record.graded?record.hits+' of '+record.graded+' correct':'No verified results yet';
 const byName={'family-capped-v1':'Balanced factors','matchup-personnel-v1':'Matchup and personnel','defense-opponent-v1':'Defense and opponent'};
 const rows=(record.challengers||[]).slice().sort((a,b)=>Number(b.name.startsWith('AI '))-Number(a.name.startsWith('AI '))||b.paired.n-a.paired.n);
 const cards=rows.map(c=>{
  const x=c.paired,label=byName[c.name]||c.name;
  const state=c.state==='independent-review-required'?'Awaiting independent review':c.state==='retain-current'?'Current model retained':'More results needed';
  return '<p class="accuracy-small"><b>'+esc(label)+'</b> · '+esc(c.scope)+' · '+esc(c.modelVersion)+'<br>Same '+esc(x.n)+' games · Current '+esc(x.baselineHits)+' correct · Alternative '+esc(x.candidateHits)+' correct<br>'+esc(state)+' · '+esc(c.holdout.n)+'/50 later games</p>';
 });
 return header+'<p class="accuracy-small">First saved matchup picks · '+esc(total)+' · Updated '+esc(new Date(t).toLocaleString('en-US',{timeZone:'America/Los_Angeles'}))+' PT</p>'+
  '<p class="accuracy-small">Each alternative needs 150 graded games, then 50 new games and a gain of at least 2 percentage points in both groups before independent review. AI selects a score scenario. No automatic switches.</p>'+
  (!rows.some(x=>x.name.startsWith('AI '))?'<p class="accuracy-small">No matching pregame AI scenarios with a confirmed result.</p>':'')+
  cards.slice(0,4).join('')+(cards.length>4?'<details><summary>All remaining comparisons ('+(cards.length-4)+')</summary>'+cards.slice(4).join('')+'</details>':'')+'</details>';
}
let data=null,scorecard=null,last=0,busy=false;
function page(s,g,l,onReady){
 if(!busy&&Date.now()-last>120000){
  busy=true;last=Date.now();
  queueMicrotask(async()=>{
   const get=async file=>{
    if(typeof root.latestLedgerJSON==='function')return root.latestLedgerJSON('research-ledger/'+file,v=>Number.isFinite(Date.parse(v?.generatedAt)));
    const r=await fetch('./research-ledger/'+file,{cache:'no-store',signal:AbortSignal.timeout(7000)});
    if(!r.ok)throw Error('Unavailable');return r.json();
   };
   try{
    const [p,c]=await Promise.allSettled([get('provider-verification/report.json'),get('validation/phase5-production.json')]);
    if(p.status==='fulfilled'&&p.value)data=p.value;
    if(c.status==='fulfilled'&&c.value)scorecard=c.value;
   }finally{busy=false;if(typeof onReady==='function')onReady()}
  });
 }
 return enginePanel(scorecard,s)+render(data,s,g,l);
}
const api={render,page,enginePanel};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyProviderVerification=api;
})(typeof window!=='undefined'?window:globalThis);
