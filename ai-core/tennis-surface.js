/* Sample-dependent surface intelligence. Research challenger, not calibrated live probability. */
(function(root){'use strict';
const VERSION='tennis-surface-v1',DAY=86400000,finite=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const M=typeof module!=='undefined'&&module.exports?require('./tennis.js'):root.CurrentscyTennis;
const probability=(a,b)=>1/(1+10**((b-a)/400));
function court(x){
 const s=String(typeof x==='object'?x?.name||x?.description||'':x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/clay|terre/.test(s))return 'Clay';if(/grass|gazon|herbe/.test(s))return 'Grass';if(/hard|dur/.test(s))return /indoor|interieur/.test(s)?'Indoor hard':'Hard';if(/carpet|moquette/.test(s))return 'Carpet';return null;
}
const getCourt=m=>m?.surfaceInferred?null:court(m?.surfaceDetail||m?.surface);
function tier(x){const s=String(x||'').toLowerCase();return /grand slam|major/.test(s)?'major':/challenger|wta 125/.test(s)?'challenger':/\bitf\b|\b[wm](15|25|35|50|60|75|80|100)\b|futures/.test(s)?'itf':/main tour|atp (250|500|1000)|wta (250|500|1000)|masters/.test(s)?'main':null}
const lookup=(m,k)=>m.get(k)||{r:1500,n:0};
function update(m,a,b,w,k){
 const x=lookup(m,a),y=lookup(m,b),d=k*(Number(w===0)-probability(x.r,y.r));m.set(a,{r:x.r+d,n:x.n+1});m.set(b,{r:y.r-d,n:y.n+1});
}
function clean(rows,cutoff){
 const seen=new Map(),bad=new Set();
 for(const m of rows||[]){if(!m?.id||!finite(m.stamp)||m.stamp>=cutoff||m.completed!==true||m.exceptional||![0,1].includes(m.winner)||!Array.isArray(m.ids)||m.ids.length!==2||!m.ids.every(x=>typeof x==='string'&&x.length)||m.ids[0]===m.ids[1]||m.names&&!M.confirmedPair(m.ids,m.names))continue;
 const old=seen.get(m.id);if(old&&(old.stamp!==m.stamp||old.ids.slice().sort().join('|')!==m.ids.slice().sort().join('|')||old.ids[old.winner]!==m.ids[m.winner]||getCourt(old)!==getCourt(m)))bad.add(m.id);else if(!old)seen.set(m.id,m)}
 return [...seen.values()].filter(r=>!bad.has(r.id)).sort((a,b)=>a.stamp-b.stamp||a.id.localeCompare(b.id));
}
function state(){return {overall:new Map(),surfaces:new Map(),logs:new Map()}}
function rating(s,id,c){const a=lookup(s.overall,id),b=c?lookup(s.surfaces,id+'|'+c):{r:1500,n:0};const weight=Math.min(.65,b.n/(b.n+24));return {overall:a.r,overallN:a.n,surface:b.n?b.r:null,surfaceN:b.n,weight,blended:a.r+weight*(b.r-a.r)}}
function ingest(s,m,keepLogs=true){
 const c=getCourt(m),[a,b]=m.ids,pre=m.ids.map(id=>rating(s,id,c)),q=probability(pre[0].blended,pre[1].blended),p=probability(pre[0].overall,pre[1].overall);
 if(keepLogs)for(let i=0;i<2;i++){const id=m.ids[i],logs=s.logs.get(id)||[];logs.push({stamp:m.stamp,c,tier:tier(m.tier),won:Number(m.winner===i),expected:i?1-q:q,globalExpected:i?1-p:p,opp:pre[1-i].blended});if(logs.length>100)logs.shift();s.logs.set(id,logs)}
 update(s.overall,a,b,m.winner,24);if(c)update(s.surfaces,a+'|'+c,b+'|'+c,m.winner,24);
}
function summary(s,id,c,opp,cutoff,targetTier){
 const r=rating(s,id,c),rows=(s.logs.get(id)||[]).filter(x=>x.stamp<cutoff&&x.stamp>=cutoff-365*DAY),same=rows.filter(x=>x.c===c).slice(-20),recent=rows.slice(-20),comparable=same.filter(x=>Math.abs(x.opp-opp)<=100),tierRows=targetTier?same.filter(x=>x.tier===targetTier):[];
 const residual=arr=>{let sum=0,w=0;for(const x of arr){const z=Math.exp(-Math.log(2)*(cutoff-x.stamp)/(90*DAY));sum+=z*(x.won-x.expected);w+=z}return {n:arr.length,value:w?sum/(w+4):null}};
 return {...r,adjusted:residual(recent),surfaceAdjusted:residual(same),comparable:residual(comparable),tierAdjusted:residual(tierRows)};
}
function inspect(target,rows,now,embargo=2*DAY){
 const c=getCourt(target),cutoff=Math.min(target.stamp,now)-embargo;if(!c||!finite(cutoff)||!M.confirmedPair(target.ids,target.names))return null;
 const s=state();for(const m of clean(rows,cutoff))ingest(s,m);
 const pre=target.ids.map(id=>rating(s,id,c)),t=tier(target.tier),players=target.ids.map((id,i)=>summary(s,id,c,pre[1-i].blended,cutoff,t));
 return {version:VERSION,surface:c,tier:t,cutoff:new Date(cutoff).toISOString(),players,eligible:players.every(p=>p.overallN>=10&&p.surfaceN>=5),globalProbability:probability(pre[0].overall,pre[1].overall),surfaceBlendProbability:probability(pre[0].blended,pre[1].blended),calibrated:false};
}
function challenge(target,rows,now,baseline=null,embargo=2*DAY){
 const b=baseline||M.build(target,rows,now,null,embargo);
 if(![0,1].includes(b.winner)||!b.features?.some(f=>f.label==='Court surface')||!finite(b.score))return null;
 const evidence=inspect(target,rows,now,embargo);if(!evidence?.eligible)return null;
 const [a,z]=evidence.players,delta=(x,y)=>finite(x.value)&&finite(y.value)?x.value-y.value:0;
 // Replace correlated features rather than add duplicate weight. Existing weights stay fixed.
 const features=b.features.map(f=>{
  if(f.label==='Court surface')return {...f,value:clamp((a.blended-z.blended-(a.overall-z.overall))/180+delta(a.surfaceAdjusted,z.surfaceAdjusted),-1,1)};
  if(f.label==='Opponent-adjusted form'&&a.adjusted.n>=5&&z.adjusted.n>=5)return {...f,value:clamp(delta(a.adjusted,z.adjusted),-1,1)};
  if(f.label==='Comparable opponent strength'&&a.comparable.n>=5&&z.comparable.n>=5)return {...f,value:clamp(delta(a.comparable,z.comparable),-1,1)};
  return {...f};
 });
 // Tournament-tier residual is measured separately; it must prove incremental value before use.
 const score=M.featureScore(features),winner=finite(score)&&Math.abs(score)>=.08?score>0?0:1:null;
 return {version:VERSION,matchId:target.id,stamp:target.stamp,ids:target.ids,names:target.names,asOf:new Date(now).toISOString(),baselineVersion:b.version,baselineWinner:b.winner,baselineScore:b.score,winner,score,evidence,features,shadowOnly:true,calibrated:false};
}
function benchmark(rows,now){
 const data=clean(rows,now-2*DAY),s=state(),groups={},all={n:0,globalHits:0,blendHits:0,globalBrier:0,blendBrier:0};let pos=0;
 const grade=(g,p,q,w)=>{g.n++;g.globalHits+=p===.5?.5:Number((p>.5?0:1)===w);g.blendHits+=q===.5?.5:Number((q>.5?0:1)===w);g.globalBrier+=(p-Number(w===0))**2;g.blendBrier+=(q-Number(w===0))**2};
 for(const r of data){while(pos<data.length&&data[pos].stamp<r.stamp-2*DAY)ingest(s,data[pos++],false);const c=getCourt(r);if(!c||r.stamp<now-365*DAY)continue;const [a,b]=r.ids.map(id=>rating(s,id,c));if([a,b].some(x=>x.overallN<10||x.surfaceN<5))continue;const p=probability(a.overall,b.overall),q=probability(a.blended,b.blended);grade(all,p,q,r.winner);
 const keys=['surface:'+c,'tier:'+(tier(r.tier)||'unknown'),'surface-tier:'+c+'|'+(tier(r.tier)||'unknown')];for(const k of keys)grade(groups[k]??={n:0,globalHits:0,blendHits:0,globalBrier:0,blendBrier:0},p,q,r.winner);
 }
 for(const g of [all,...Object.values(groups)]){g.globalBrier=g.n?g.globalBrier/g.n:null;g.blendBrier=g.n?g.blendBrier/g.n:null}
 return {all,groups,method:'Fixed predeclared sample-shrunk Elo; chronological source replay; 48h embargo; latest 365 days; equal coverage; ties half-credit',promotion:false};
}
function evaluate(captures,results){
 const finals=new Map(),bad=new Set();for(const r of results||[]){if(!r?.completed||r.exceptional||![0,1].includes(r.winner)||!r.id||!r.ids?.[r.winner])continue;const old=finals.get(r.id);if(old&&old.ids[old.winner]!==r.ids[r.winner])bad.add(r.id);else finals.set(r.id,r)}
 const total={settled:0,paired:0,baselineHits:0,candidateHits:0,abstentions:0,baselineLoss:0,candidateLoss:0},groups={},seen=new Set();
 for(const p of captures||[]){const r=finals.get(p.matchId);if(!r||bad.has(p.matchId)||seen.has(p.matchId)||!finite(Date.parse(p.asOf))||Date.parse(p.asOf)>=r.stamp||p.stamp!==r.stamp||p.ids?.length!==2||r.ids?.length!==2||!p.ids.every(x=>r.ids.includes(x))||![0,1].includes(p.baselineWinner))continue;seen.add(p.matchId);const actual=p.ids.indexOf(r.ids[r.winner]);if(actual<0)continue;
 const g=groups[p.evidence.surface]??={settled:0,paired:0,baselineHits:0,candidateHits:0,abstentions:0,baselineLoss:0,candidateLoss:0};for(const z of [total,g]){z.settled++;if(![0,1].includes(p.winner)){z.abstentions++;continue}z.paired++;z.baselineHits+=Number(p.baselineWinner===actual);z.candidateHits+=Number(p.winner===actual);const sign=actual===0?1:-1;z.baselineLoss+=(1-sign*p.baselineScore)**2;z.candidateLoss+=(1-sign*p.score)**2}}
 return {total,groups,promotion:false,method:'Matched frozen pregame signed-margin loss (not Brier); abstentions explicit'};
}
const api={VERSION,court,tier,getCourt,clean,state,rating,ingest,inspect,challenge,benchmark,evaluate};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTennisSurface=api;
})(typeof window!=='undefined'?window:globalThis);
