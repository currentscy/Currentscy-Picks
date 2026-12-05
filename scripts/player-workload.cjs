const finite=Number.isFinite;
const metrics={passYds:'passAtt',passCmp:'passAtt',rushYds:'rushAtt',recYds:'targets',receptions:'targets',pts:'minutes',reb:'minutes',ast:'minutes',threes:'minutes',pra:'minutes'};
const metric=p=>metrics[p.metric]||null;
function value(s,k){return k==='pra'&&['pts','reb','ast'].every(x=>finite(s?.[x]))?s.pts+s.reb+s.ast:s?.[k]}
function expected(p,team){const key=metric(p),rows=(team?.games||[]).filter(g=>Date.parse(g.date)<Date.parse(p.date)).slice().sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,12).flatMap(g=>{const s=g.players?.find(x=>String(x.id)===String(p.playerId))?.stats;return finite(value(s,p.metric))&&finite(s?.[key])?[s]:[]}).slice(0,10);if(!key||rows.length<5)return null;
 const production=rows.reduce((a,s)=>a+value(s,p.metric),0)/rows.length,work=rows.reduce((a,s)=>a+s[key],0)/rows.length,extras={};
 for(const k of ['passAtt','passCmp','rushAtt','targets','receptions','minutes','fga','fta','threeAtt']){const x=rows.map(s=>s[k]).filter(finite);if(x.length>=5)extras[k]={mean:x.reduce((a,b)=>a+b,0)/x.length,n:x.length}}
 return {metric:key,expected:work,production,efficiency:work>0?production/work:null,n:rows.length,extras,source:'Pregame ESPN historical mean, not guaranteed workload'}}
function compare(p,s){const k=metric(p),actual=s?.[k],prod=value(s,p.metric),pre=p.workloadExpectation,out={metric:k,actual:finite(actual)?actual:null,expected:pre?.metric===k&&finite(pre.expected)?pre.expected:null,production:finite(prod)?prod:null,expectedProduction:pre?.production??null,actualEfficiency:finite(actual)&&actual>0&&finite(prod)?prod/actual:null,expectedEfficiency:pre?.efficiency??null,extras:{},cause:'not established'};
 for(const [key,x] of Object.entries(pre?.extras||{}))if(finite(s?.[key]))out.extras[key]={actual:s[key],expected:x.mean,n:x.n};
 if(out.expected>0&&finite(out.actual))out.workloadChange=out.actual/out.expected-1;
 if(out.expectedEfficiency>0&&finite(out.actualEfficiency))out.efficiencyChange=out.actualEfficiency/out.expectedEfficiency-1;
 if(finite(out.workloadChange)&&finite(out.efficiencyChange)){const sign=p.direction==='under'?-1:1,w=sign*out.workloadChange,e=sign*out.efficiencyChange;out.pattern=w<-.2&&e>=-.1?'opportunity shortfall':e<-.2&&w>=-.1?'efficiency shortfall':w<-.2&&e<-.2?'both adverse':w>.2&&e>=-.1?'opportunity advantage':e>.2&&w>=-.1?'efficiency advantage':'mixed or modest changes'}return out}
module.exports={metric,expected,compare};