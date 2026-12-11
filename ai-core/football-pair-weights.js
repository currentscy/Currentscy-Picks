/* Shared bounded football pair weighting. Neutral until genuine prior evidence exists. */
(function(root){
'use strict';
const VERSION='football-pair-weight-v1',finite=Number.isFinite,ts=Date.parse,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const key=(a,b)=>[a,b].sort().join('|');
function weight(games,signal){return 1+.10*clamp(signal,-1,1)*games/(games+12);}
function choose(policy,scope,terms,now,kickoff){
 const at=ts(policy?.generatedAt),kick=typeof kickoff==='number'?kickoff:ts(kickoff);
 if(policy?.version!==VERSION||policy.scope!==scope||!finite(at)||at>now||now-at>7*86400000||!finite(kick)||now>=kick)return null;
 const found=[];
 for(const [k,r] of Object.entries(policy.pairs||{})){
  const names=k.split('|');if(names.length!==2||names[0]===names[1]||key(...names)!==k||!names.every(n=>Object.prototype.hasOwnProperty.call(terms,n)&&finite(terms[n])&&Math.abs(terms[n])>1e-9))continue;
  const [a,b]=names.map(n=>terms[n]),observed=ts(r.latestResultAt);
  if(Math.sign(a)!==Math.sign(b)||!Number.isInteger(r.games)||r.games<1||r.games>60||!finite(r.signal)||Math.abs(r.signal)>1||!finite(observed)||observed>at||!finite(r.weight)||Math.abs(r.weight-weight(r.games,r.signal))>1e-10||Math.abs(r.weight-1)<1e-9)continue;
  found.push({key:k,factors:names,weight:r.weight,games:r.games,signal:r.signal,latestResultAt:r.latestResultAt,generatedAt:policy.generatedAt});
 }
 return found.sort((a,b)=>Math.abs(b.weight-1)-Math.abs(a.weight-1)||b.games-a.games||a.key.localeCompare(b.key))[0]||null;
}
// One pair only. Adjust the weaker same-direction term, not two overlapping full votes.
function extra(selected,terms,excluded=[]){
 if(!selected||selected.factors.some(k=>excluded.includes(k)))return 0;
 const [a,b]=selected.factors.map(k=>terms[k]);if(!finite(a)||!finite(b)||Math.sign(a)!==Math.sign(b))return 0;
 return Math.sign(a)*Math.min(Math.abs(a),Math.abs(b))*(selected.weight-1);
}
const api={VERSION,key,weight,choose,extra};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyFootballPairWeights=api;
})(typeof window!=='undefined'?window:globalThis);
