/* Opponent-specific serve/return challenger; match averages, not point-weighted rates. */
'use strict';
const M=require('./tennis.js'),S=require('./tennis-surface.js'),VERSION='tennis-serve-return-v1',DAY=86400000;
const finite=Number.isFinite,valid=x=>finite(x)&&x>=0&&x<=1,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const KEYS=['firstIn','firstServe','secondServe','servePoints','returnPoints','firstReturn','secondReturn','hold','return','breakSave','breakConvert'];
const PAIRS=[['servePoints','returnPoints'],['firstServe','firstReturn'],['secondServe','secondReturn'],['hold','return'],['breakSave','breakConvert']];
function observed(m){
 const p=[0,1].map(i=>Object.fromEntries(KEYS.filter(k=>valid(m.stats?.[i]?.[k])).map(k=>[k,m.stats[i][k]]))),bad=new Set();
 for(let i=0;i<2;i++){const x=p[i];if(valid(x.firstIn)&&valid(x.firstServe)&&valid(x.secondServe)){const v=x.firstIn*x.firstServe+(1-x.firstIn)*x.secondServe;if(!valid(x.servePoints))x.servePoints=v;else if(Math.abs(x.servePoints-v)>.035){delete x.servePoints;bad.add(i+'|servePoints')}}}
 for(const [a,b] of PAIRS)for(let i=0;i<2;i++){const x=p[i],y=p[1-i];if(bad.has(i+'|'+a)){delete y[b];continue}if(valid(x[a])&&valid(y[b])&&Math.abs(x[a]+y[b]-1)>.035){delete x[a];delete y[b];continue}if(valid(x[a])&&!valid(y[b]))y[b]=1-x[a];else if(!valid(x[a])&&valid(y[b]))x[a]=1-y[b]}
 return p;
}
const add=(m,k,v)=>{const x=m.get(k)||{n:0,sum:0};x.n++;x.sum+=v;m.set(k,x)};
const avg=(m,k,min)=>{const x=m.get(k);return x&&x.n>=min?x.sum/x.n:null};
function clean(rows,cutoff){const bad=new Set(),seen=new Map();for(const r of rows||[]){if(!r?.id)continue;const p=seen.get(r.id);if(p&&JSON.stringify(observed(p))!==JSON.stringify(observed(r)))bad.add(r.id);else seen.set(r.id,r)}return S.clean(rows,cutoff).filter(r=>!bad.has(r.id)&&r.stamp>=cutoff-365*DAY)}
function profiles(target,rows,now,embargo=2*DAY){
 const cutoff=Math.min(target.stamp,now)-embargo,court=S.getCourt(target);if(!finite(cutoff)||!M.confirmedPair(target.ids,target.names))return null;
 const prior=new Map(),population=new Map(),logs=[[],[]],data=clean(rows,cutoff),complement=new Map(PAIRS.flatMap(([a,b])=>[[a,b],[b,a]]));let cursor=0;
 function learn(m){const v=observed(m),c=S.getCourt(m);for(let i=0;i<2;i++)for(const k of KEYS)if(valid(v[i][k])){add(prior,m.ids[i]+'|'+k,v[i][k]);add(population,k,v[i][k]);if(c){add(prior,m.ids[i]+'|'+c+'|'+k,v[i][k]);add(population,c+'|'+k,v[i][k])}}}
 for(const m of data){while(cursor<data.length&&data[cursor].stamp<m.stamp-2*DAY)learn(data[cursor++]);const v=observed(m),c=S.getCourt(m);
  for(let i=0;i<2;i++){const t=target.ids.indexOf(m.ids[i]);if(t<0)continue;const metrics={};for(const k of KEYS){if(!valid(v[i][k]))continue;const opp=m.ids[1-i],other=complement.get(k),pool=(c?avg(population,c+'|'+other,30):null)??avg(population,other,30),base=other?((c?avg(prior,opp+'|'+c+'|'+other,5):null)??avg(prior,opp+'|'+other,5)):null;metrics[k]={raw:v[i][k],adjusted:valid(pool)&&valid(base)?clamp(v[i][k]+.5*(base-pool),0,1):null}}logs[t].push({stamp:m.stamp,c,metrics})}
 }
 const summarize=(list,k,surface)=>{let raw=0,w=0,n=0,adjusted=0,aw=0,an=0;for(const r of list){if(surface&&r.c!==surface)continue;const x=r.metrics[k];if(!x)continue;const z=Math.exp(-Math.log(2)*(cutoff-r.stamp)/(90*DAY));raw+=z*x.raw;w+=z;n++;if(valid(x.adjusted)){adjusted+=z*x.adjusted;aw+=z;an++}}return {n,raw:w?raw/w:null,adjusted:aw?adjusted/aw:null,adjustedN:an,effectiveWeight:w}};
 const players=logs.map(list=>Object.fromEntries(KEYS.map(k=>{const all=summarize(list,k,null),same=court?summarize(list,k,court):{n:0,raw:null,adjusted:null,adjustedN:0,effectiveWeight:0},adjusted=all.adjustedN>=5,base=adjusted?all.adjusted:all.raw,s=adjusted?(same.adjustedN>=3?same.adjusted:null):same.raw,weight=valid(s)&&same.n>=3?Math.min(.65,same.effectiveWeight/(same.effectiveWeight+8)):0;return [k,{all,same,weight,value:valid(base)?base+(valid(s)?weight*(s-base):0):null}]})));
 return {surface:court||'Unknown',cutoff:new Date(cutoff).toISOString(),historyCount:data.length,players};
}
function challenge(target,rows,now,baseline=null,embargo=2*DAY){
 const b=baseline||M.build(target,rows,now,null,embargo);
 if(![0,1].includes(b.winner)||!finite(b.score))return null;
 const evidence=profiles(target,rows,now,embargo);if(!evidence)return null;
 const [a,z]=evidence.players,eligible=k=>[a,z].every(p=>p[k].all.n>=5&&valid(p[k].value));
 const family=(s,r)=>eligible(s)&&eligible(r)?(a[s].value-z[s].value+a[r].value-z[r].value)/2:null;
 const first=family('firstServe','firstReturn'),second=family('secondServe','secondReturn'),points=family('servePoints','returnPoints'),games=family('hold','return'),breaks=family('breakSave','breakConvert');
 const point=finite(points)?points:finite(first)&&finite(second)?(first+second)/2:null;
 if(!finite(point)||!finite(games)&&!finite(breaks)&&!(finite(first)&&finite(second)))return null;
 const families=[{name:'point efficiency',value:point,weight:.65},{name:'service/return games',value:games,weight:.25},{name:'break-point pressure',value:breaks,weight:.10}].filter(x=>finite(x.value)),w=families.reduce((n,x)=>n+x.weight,0),value=clamp(3*families.reduce((n,x)=>n+x.weight*x.value,0)/w,-1,1);
 const features=b.features.map(f=>({...f})),i=features.findIndex(f=>f.label==='Serve and return'),replacement={label:'Serve and return',weight:25,value,reason:'Opponent-specific pre-match serve and return match averages; same-court shrinkage; correlated metrics grouped'};
 if(i>=0)features[i]={...replacement,weight:features[i].weight};else features.push(replacement);
 const score=M.featureScore(features),winner=finite(score)&&Math.abs(score)>=.08?score>0?0:1:null;
 return {version:VERSION,matchId:target.id,stamp:target.stamp,ids:target.ids,names:target.names,asOf:new Date(now).toISOString(),baselineVersion:b.version,baselineWinner:b.winner,baselineScore:b.score,winner,score,evidence,features,families,baselineServePresent:i>=0,shadowOnly:true,calibrated:false};
}
function audit(rows,now){
 const counts=Object.fromEntries(KEYS.map(k=>[k,{matches:0,bothPlayers:0}])),data=clean(rows,now-2*DAY),players=new Map();
 for(const m of data){const v=observed(m);for(const k of KEYS){const n=v.filter(x=>valid(x[k])).length;counts[k].matches+=Number(n>0);counts[k].bothPlayers+=Number(n===2)}for(let i=0;i<2;i++){if(!players.has(m.ids[i]))players.set(m.ids[i],0);if(valid(v[i].servePoints)&&valid(v[i].returnPoints))players.set(m.ids[i],players.get(m.ids[i])+1)}}
 return {completed:data.length,metrics:counts,players:players.size,playersWithFivePointSamples:[...players.values()].filter(n=>n>=5).length};
}
module.exports={VERSION,KEYS,observed,profiles,challenge,audit,evaluate:S.evaluate};
