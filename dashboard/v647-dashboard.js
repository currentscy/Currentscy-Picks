/* Phase 6: small sports-only presentation layer. One cached report, loaded
 * on demand. No market fetches, probability synthesis, or score changes. */
(function(root){'use strict';
const finite=Number.isFinite,pct=x=>finite(x)?(100*x).toFixed(1)+'%':'Unavailable',pts=x=>finite(x)?(x>=0?'+':'')+(100*x).toFixed(1)+' pts':'Unavailable',esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const interval=x=>x&&[x.lower,x.upper].every(v=>finite(v)&&v>=0&&v<=1)&&x.lower<=x.upper?(x.lower===x.upper?pct(x.lower):(x.estimate!==null&&finite(x.estimate)?pct(x.estimate)+' estimate · ':'')+pct(x.lower)+'–'+pct(x.upper)+' dependence bounds'):'Unavailable';
function card(d){
 if(d?.policy!=='sharp-money-v2')return '';
 const label=d.status==='research-ready'?'Statistical research · model checks passed':d.status==='ordinary-research'?'Conservative research only · not statistically qualified':'Watchlist only · insufficient verified evidence';
 const s=d.elite?.stars,star=d.status==='research-ready'&&[1,2,3].includes(s)&&['validated model evidence','validated joint model evidence'].includes(d.elite.status)?'<strong style="color:#e5ae42" aria-label="'+s+' validated evidence stars">'+('★'.repeat(s))+'</strong> ':'';
 const m=d.jointModel;
 return '<p class="cp-brief">'+star+esc(label)+' · '+esc(d.legCount)+' target'+(d.legCount===1?'':'s')+'</p>'+(m?'<div class="cp-metrics"><div class="cp-metric"><small>Baseline model</small><b>'+esc(interval(m.baseline))+'</b></div><div class="cp-metric"><small>Enhanced model</small><b>'+esc(interval(m.enhanced))+'</b></div><div class="cp-metric"><small>Adverse scenario lower bound</small><b>'+esc(pct(m.stress?.lower))+'</b></div></div><p class="muted">Modeled difference '+esc(pts(m.edge?.estimate))+' · conservative difference '+esc(pts(m.edge?.conservative))+' · '+esc(m.method==='single'?'single statistical target':m.method==='paired-empirical-ipf'?'paired historical model, '+m.sample+' matched games':'unknown dependence; no combined point estimate')+'. Bounds reflect dependence given estimated marginals, not confidence intervals. Not verified market price, expected return or guaranteed outcome.</p>':'');
}
let cache=null,inflight=null,loaded=0;
async function load(){
 if(cache&&Date.now()-loaded<300000)return cache;
 if(!inflight)inflight=(async()=>{try{const r=await root.fetch('./research-ledger/matchup-decisions/v647-performance.json');if(!r.ok)throw Error('report unavailable');const d=await r.json();if(d?.version!=='v647-performance-v1'||!finite(Date.parse(d.generatedAt))||Date.parse(d.generatedAt)>Date.now())throw Error('invalid report');cache=d;loaded=Date.now();return d;}finally{inflight=null}})();
 return inflight;
}
function performance(d,sport){
 const s=d?.sports?.[sport],paired=d?.paired?.[sport];if(!paired&&!Object.keys(d?.milestoneScores||{}).some(k=>k.startsWith(sport+"|"))&&(!s||!Number.isInteger(s.n)||s.n<1))return '<p class="muted">No verified observations for this new report. Existing sport research remains available.</p>';
 const row=(label,v)=>'<div class="cp-metric"><small>'+esc(label)+'</small><b>'+esc(v)+'</b></div>';
 const group=(title,rows)=>rows.length?'<h4>'+esc(title)+'</h4>'+rows.map(([k,x])=>'<p class="cp-brief">'+esc(k.split('|').slice(1).join(' · '))+': '+esc(x.hits)+'/'+esc(x.n)+' correct ('+esc(pct(x.accuracy))+')'+(x.estimatedN?' · paired estimates '+esc(x.estimatedN):'')+'</p>').join(''):'';
 const entries=k=>Object.entries(d[k]||{}).filter(([key,x])=>key.startsWith(sport+'|')&&Number.isInteger(x?.n)&&x.n>0);
 const lines=entries('milestoneScores').filter(([,x])=>finite(x.enhancedBrier)&&finite(x.baselineBrier)).sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}));
 const detail=lines.length?'<details class="cp-fold"><summary>Milestones against final results</summary><p>Each line uses the original pregame estimate. Several lines can describe the same player and game.</p>'+lines.map(([k,x])=>{
  const [,metric,direction,line,method,origin]=k.split('|');
  return '<p>'+esc([metric,direction==='under'?'Under '+line:line+'+',origin,method].join(' · '))+'</p><p>'+esc(x.hits)+'/'+esc(x.n)+' reached the target · '+esc(x.games)+' games · Brier '+x.enhancedBrier.toFixed(3)+' (baseline '+x.baselineBrier.toFixed(3)+')</p>'+
   (finite(x.meanForecast)&&finite(x.observedRate)&&Array.isArray(x.observedInterval)&&x.observedInterval.length===2&&x.observedInterval.every(finite)?'<p>Mean pregame estimate '+pct(x.meanForecast)+' · observed '+pct(x.observedRate)+' (95% interval '+pct(x.observedInterval[0])+'–'+pct(x.observedInterval[1])+')'+(finite(x.ece)?' · descriptive calibration error '+pct(x.ece):'')+'. Small or correlated samples do not establish calibration.</p>':'');
 }).join('')+'</details>':'';
 const stale=Date.now()-Date.parse(d.generatedAt)>72*3600000;
 const compare=(title,x)=>{
  if(!x?.n||![x.baselineBrier,x.enhancedBrier].every(finite))return '<p class="muted">'+title+' · awaiting paired outcomes.</p>';
  return '<h4>'+title+'</h4><div class="cp-metrics">'+row('Paired model estimates',x.n)+row('Games',x.games)+row('Baseline Brier',x.baselineBrier.toFixed(4))+row('Enhanced Brier',x.enhancedBrier.toFixed(4))+'</div>';
 };
 return '<p class="muted">'+(stale?'Stale report · ':'')+'Compiled '+esc(new Date(d.generatedAt).toLocaleString())+' · each pair compares two estimates of the same outcome. Lower Brier scores indicate less error. Observations within a game may be related.</p>'+
  compare('V6.4.7 player forecasts',paired?.standard)+compare('Higher milestones',paired?.higher)+detail+
  (s?.n?'<h4>Historical results across versions</h4><div class="cp-metrics">'+row('Settled observations',s.n)+row('Observed frequency',pct(s.accuracy))+'</div>':'')+group('By statistical category and direction',entries('categories').slice(0,20))+group('Frozen classification performance',entries('stars'))+group('Complete card outcomes',entries('cards'))+group('By capture version',entries('versions'))+'<p class="muted">Different historical cohorts are not a matched version comparison. No profitability estimates. Adaptive changes require chronological holdout evidence.</p>';
}
function mount(container,sport){
 if(!container?.querySelector||container.querySelector('[data-v647-performance]'))return;
 const el=root.document.createElement('details');el.className='panel cp-fold';el.dataset.v647Performance='1';
 el.innerHTML='<summary>Independent statistical performance</summary><div class="muted">Open to load verified outcomes.</div>';
 let request=false;el.addEventListener('toggle',async()=>{if(!el.open||request)return;request=true;const body=el.lastElementChild;body.textContent='Loading verified performance…';try{body.innerHTML=performance(await load(),sport)}catch{body.textContent='Performance report unavailable. Existing research remains available.'}finally{request=false}});
 container.appendChild(el);
}
const api={card,performance,mount};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyV647Dashboard=api;
})(typeof window!=='undefined'?window:globalThis);
