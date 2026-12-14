/* Default-on bounded draw-risk adjustment, conditional on existing model evidence. */
(function(root){'use strict';
const VERSION='soccer-draw-risk-v1',MODEL='soccer-v4.6.14-draw-v1',K=['home','away','draw'],finite=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const valid=p=>p&&K.every(k=>finite(p[k])&&p[k]>=0&&p[k]<=1)&&Math.abs(K.reduce((s,k)=>s+p[k],0)-1)<1e-6;
const pick=p=>K.reduce((a,b)=>p[b]>p[a]?b:a);
const probs=p=>Object.fromEntries(K.map(k=>[k,p[k]]));
function adjust(p,a,h,prior,league,now){
 if(!valid(p)||![a,h].every(x=>finite(x)&&x>0&&x<=4.8))return null;
 const total=a+h,gap=Math.abs(a-h),balance=Math.exp(-gap),low=clamp((3.5-total)/2,0,1);
 const d=prior?.leagues?.[league],at=Date.parse(prior?.generatedAt),usable=prior?.schemaVersion===1&&finite(at)&&at<=now&&now-at<45*864e5&&d?.validated===true&&d.n>=150&&finite(d.drawRate)&&d.drawRate>=.1&&d.drawRate<=.45;
 const leagueFactor=usable?clamp(1+(d.drawRate-.27)*d.n/(d.n+300),.9,1.1):1;
 const multiplier=clamp((1.2+.3*balance+.1*low)*leagueFactor,1.05,1.6),den=1+p.draw*(multiplier-1);
 return {p:{home:p.home/den,away:p.away/den,draw:p.draw*multiplier/den},multiplier,total,gap,leagueFactor,priorDrawRate:usable?d.drawRate:null,priorN:usable?d.n:null};
}
function apply(base,prior,league,now,policy){
 if(!valid(base))return base;
 const q=adjust(base,base.awayXg,base.homeXg,prior,league,now);if(!q)return base;
 const policyAt=Date.parse(policy?.generatedAt),profile=policy?.version===VERSION&&finite(policyAt)&&policyAt<=now?policy.leagues?.[league]:null,active=profile?.state!=='baseline',p=active?q.p:probs(base),side=pick(p);
 let a=base.awayScore,h=base.homeScore;if(side!==base.side){if(side==='draw')a=h=base.awayXg*base.homeXg>1?1:0;else if(side==='home'){a=Math.floor(base.awayXg);h=Math.max(a+1,Math.floor(base.homeXg))}else{h=Math.floor(base.homeXg);a=Math.max(h+1,Math.floor(base.awayXg))}}
 const trace={version:VERSION,baseline:probs(base),candidate:q.p,baselineSide:pick(base),candidateSide:pick(q.p),active,multiplier:q.multiplier,total:q.total,gap:q.gap,leagueFactor:q.leagueFactor,priorDrawRate:q.priorDrawRate,priorN:q.priorN,awayXg:base.awayXg,homeXg:base.homeXg,observedAt:new Date(now).toISOString(),calibrated:false};
 return {...base,...p,side,awayScore:a,homeScore:h,rankScore:p[side],sensitivityFloor:Math.min(base.sensitivityFloor??0,p[side]),drawRisk:trace};
}
const api={VERSION,MODEL,valid,pick,adjust,apply};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerDrawRisk=api;
})(typeof window!=='undefined'?window:globalThis);
