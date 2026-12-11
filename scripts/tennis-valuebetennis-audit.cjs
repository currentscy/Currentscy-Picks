/* Source-only chronological benchmark, separate from live forecasts and identity joins.
   Valuebetennis, Tennis results and odds since 2021,
   https://www.valuebetennis.com/en/donnees.htm (CC BY 4.0).
   No odds used; no retrospective forecast promoted to live production. */
'use strict';
const DAY=86400000,SOURCE='https://www.valuebetennis.com/en/donnees.htm';
function report(rows,now=Date.now()){
 const unique=new Map(),bad=new Set(),date=s=>Date.parse(String(s||'').replace(' ','T').replace(/(?<!Z|[+-]\d\d:\d\d)$/,'Z'));
 for(const r of rows||[]){
  const tour=String(r.genre||'').toLowerCase(),ids=[r.joueur1_id,r.joueur2_id].map(x=>String(x||'')),w=ids.indexOf(String(r.vainqueur_id||'')),t=date(r.date),id=String(r.match_id||''),score=String(r.score||'');
  if(!['atp','wta'].includes(tour)||!id||!ids.every(Boolean)||ids[0]===ids[1]||w<0||!Number.isFinite(t)||t>=now-2*DAY||!/^\d/.test(score.trim())||/ret|walkover|w\/o|abandon|default/i.test(score))continue;
  const k=String(r.surface||'').toLowerCase(),surface=/clay|terre/.test(k)?'Clay':/grass|gazon/.test(k)?'Grass':/hard|dur/.test(k)?'Hard':/carpet|moquette/.test(k)?'Carpet':null;
  const x={tour,ids,w,t,surface,tier:String(r.categorie||'Unknown'),score};const old=unique.get(id);if(old&&JSON.stringify(old)!==JSON.stringify(x))bad.add(id);else unique.set(id,x)
 }
 const data=[...unique].filter(([k])=>!bad.has(k)).map(([,v])=>v).sort((a,b)=>a.t-b.t),coverage={},benchmark={},ratings=new Map(),surfaceRatings=new Map();
 const prob=(a,b)=>1/(1+10**((b-a)/400)),lookup=(m,k)=>m.get(k)||{rating:1500,n:0},update=(m,a,b,w)=>{const x=lookup(m,a),y=lookup(m,b),d=24*(Number(w===0)-prob(x.rating,y.rating));m.set(a,{rating:x.rating+d,n:x.n+1});m.set(b,{rating:y.rating-d,n:y.n+1})},loss=(p,w)=>(p-Number(w===0))**2;
 let settled=0;
 for(const r of data){
  const year=new Date(r.t).getUTCFullYear(),k=year+'|'+r.tour,c=coverage[k]??={rows:0,first:new Date(r.t).toISOString(),last:null,tiers:{},surfaces:{}};
  c.rows++;c.last=new Date(r.t).toISOString();c.tiers[r.tier]=(c.tiers[r.tier]||0)+1;c.surfaces[r.surface||'Unknown']=(c.surfaces[r.surface||'Unknown']||0)+1;
  // Date-only embargo: all earlier results are at least 48h old before use.
  while(settled<data.length&&data[settled].t<r.t-2*DAY){const x=data[settled++],ids=x.ids.map(i=>x.tour+':'+i);update(ratings,...ids,x.w);if(x.surface)update(surfaceRatings,...ids.map(i=>i+':'+x.surface),x.w)}
  if(year<2024||!r.surface)continue;
  const ids=r.ids.map(i=>r.tour+':'+i),a=ids.map(i=>lookup(ratings,i)),b=ids.map(i=>lookup(surfaceRatings,i+':'+r.surface));if([...a,...b].some(x=>x.n<10))continue;
  const p=prob(a[0].rating,a[1].rating),q=(p+prob(b[0].rating,b[1].rating))/2,z=benchmark[k]??={n:0,overallHits:0,surfaceBlendHits:0,overallBrier:0,surfaceBlendBrier:0};z.n++;z.overallHits+=Number((p>=.5?0:1)===r.w);z.surfaceBlendHits+=Number((q>=.5?0:1)===r.w);z.overallBrier+=loss(p,r.w);z.surfaceBlendBrier+=loss(q,r.w)
 }
 for(const z of Object.values(benchmark)){z.overallBrier/=z.n;z.surfaceBlendBrier/=z.n}
 return {schemaVersion:1,source:SOURCE,license:'CC BY 4.0',observedAt:new Date(now).toISOString(),sourceRows:rows.length,usableRows:data.length,conflictingIds:bad.size,coverage,benchmark,method:'Native source IDs; fixed Elo vs 50/50 overall and surface Elo; 48h embargo; 2021–2023 warmup, 2024 onward chronological evaluation; matched sample; no odds; not the live model',productionChanged:false}
}
// Research refreshes are deliberately infrequent; the regular forecast collector
// uses only recent source files. The output of research is an aggregate, never raw matches.
function researchPlan(prior,now=Date.now()){
 const year=new Date(now).getUTCFullYear(),at=Date.parse(prior?.observedAt);
 const usable=prior?.schemaVersion===1&&prior.source===SOURCE&&Number.isFinite(prior.usableRows)&&prior.usableRows>0&&Object.keys(prior.benchmark||{}).length>0&&Number.isFinite(at)&&at<=now&&now-at<30*DAY;
 const liveYears=[year,year-1,year-2].filter(y=>y>=2021);
 return {fullResearch:!usable,liveYears,years:usable?liveYears:Array.from({length:Math.max(0,year-2021+1)},(_,i)=>year-i)};
}
function findings(audit){
 const groups={};for(const [key,x] of Object.entries(audit?.benchmark||{})){const tour=key.split('|')[1];if(!['atp','wta'].includes(tour)||!Number.isFinite(x.n)||x.n<=0||![x.overallHits,x.surfaceBlendHits,x.overallBrier,x.surfaceBlendBrier].every(Number.isFinite))continue;
 const z=groups[tour]??={n:0,overallHits:0,surfaceBlendHits:0,overallBrier:0,surfaceBlendBrier:0,seasons:0,allSeasonsImprove:true};z.n+=x.n;z.overallHits+=x.overallHits;z.surfaceBlendHits+=x.surfaceBlendHits;z.overallBrier+=x.n*x.overallBrier;z.surfaceBlendBrier+=x.n*x.surfaceBlendBrier;z.seasons++;z.allSeasonsImprove&&=x.surfaceBlendBrier<x.overallBrier&&x.surfaceBlendHits>=x.overallHits;}
 for(const z of Object.values(groups)){z.overallBrier/=z.n;z.surfaceBlendBrier/=z.n;z.decision=z.seasons>=2&&z.allSeasonsImprove?'candidate-for-live-model-validation':'retain-reference-no-promotion';}
 return {schemaVersion:1,observedAt:audit?.observedAt,source:SOURCE,license:'CC BY 4.0',usableRows:audit?.usableRows,tours:groups,method:'Source-only matched chronological benchmark; not proof of live-model improvement',productionChanged:false};
}
module.exports={report,researchPlan,findings};
