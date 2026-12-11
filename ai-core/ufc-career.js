(function(root){'use strict';
const VERSION='4.2.1-career-2',DAY=86400000,finite=Number.isFinite,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function assess(a,b,now=Date.now(),opts={}){
 if(!a||!b||a.fighterId&&a.fighterId===b.fighterId)return null;
 const n=Math.min(a.sample||0,b.sample||0),ufc=Math.min(a.ufcBouts??0,b.ufcBouts??0);
 if(n<5||ufc>=5)return null;
 const da=(now-Date.parse(a.lastFightDate))/DAY,db=(now-Date.parse(b.lastFightDate))/DAY;
 if(!finite(da)||!finite(db)||Math.min(da,db)<0||Math.max(da,db)>730)return null;
 const f=[],add=(label,w,value)=>{if(finite(value))f.push({label,w,value:clamp(value,-1,1)})};
 if(finite(a.rating)&&finite(b.rating)&&Math.min(a.ratingBouts||0,b.ratingBouts||0)>=5)add('Cross-promotion Elo',40,Math.tanh((a.rating-b.rating)/250));
 if(a.recent?.n>=3&&b.recent?.n>=3)add('Recent MMA form',20,(a.recent.wins+1)/(a.recent.n+2)-(b.recent.wins+1)/(b.recent.n+2));
 if(a.opponentQuality?.n>=3&&b.opponentQuality?.n>=3)add('Opponent strength',15,Math.tanh((a.opponentQuality.value-b.opponentQuality.value)/300));
 if(a.methods&&b.methods)add('Finish differential',10,((a.methods.koWins+a.methods.submissionWins-a.methods.finishLosses)/(a.sample+4)-(b.methods.koWins+b.methods.submissionWins-b.methods.finishLosses)/(b.sample+4))/2);
 if(finite(a.ufcBouts)&&finite(b.ufcBouts))add('UFC experience',10,Math.tanh((a.ufcBouts-b.ufcBouts)/8));
 add('Inactivity',5,Math.tanh((Math.max(0,db-180)-Math.max(0,da-180))/365));
 const coverage=f.reduce((s,x)=>s+x.w,0);if(coverage<70||!f.some(x=>x.label==='Cross-promotion Elo'))return null;
 const small=(label,value)=>{if(finite(value))f.push({label,w:Math.min(.5,coverage*.028/3),value:clamp(value,-1,1),provisional:true})};
 const validReach=x=>finite(x.bio?.reachIn)&&x.bio.reachIn>=55&&x.bio.reachIn<=90&&finite(Date.parse(x.bioObservedAt||x.observedAt))&&Date.parse(x.bioObservedAt||x.observedAt)<=now;
 if(validReach(a)&&validReach(b))small('Reach advantage',Math.tanh((a.bio.reachIn-b.bio.reachIn)/12));
 const dec=x=>{const w=x.methods?.decisionWins,l=x.methods?.decisionLosses;return finite(w)&&finite(l)&&w>=0&&l>=0&&w+l>=5?(w+2)/(w+l+4):null},ad=dec(a),bd=dec(b);
 if(finite(ad)&&finite(bd))small('Decision performance',ad-bd);
 const activity=x=>Array.isArray(x.recentBouts)&&x.recentBouts.length>=5&&x.recentBouts.every(y=>finite(Date.parse(y.date))&&Date.parse(y.date)<now)?x.recentBouts.filter(y=>Date.parse(y.date)>=now-365*DAY).length:null,aa=activity(a),ba=activity(b);
 if(finite(aa)&&finite(ba))small('Recent activity',Math.tanh((aa-ba)/4));
 const weight=x=>(Array.isArray(opts.researchOmit)?opts.researchOmit.includes(x.label):opts.researchOmit===x.label)?0:x.provisional?clamp(opts.weights?.[x.label]??x.w,x.w*.95,x.w*1.05):opts.weights?.[x.label]??x.w,den=f.reduce((s,x)=>s+weight(x),0);if(!finite(den)||den<=0)return null;const edge=f.reduce((s,x)=>s+x.value*weight(x),0)/den;if(Math.abs(edge)<.08)return {version:VERSION,reason:'Career matchup too close to support a winner',edge:Math.abs(edge),coverage,factors:f.map(x=>({label:x.label,weight:x.w,value:x.value,...(x.provisional?{provisional:true}:{})})),eligible:false,careerOnly:true,calibrated:false,closeMatch:true};
 const side=edge>0?0:1,sign=side===0?1:-1,rankScore=Math.abs(edge)*n/(n+8)*coverage/100*.55*Math.exp(-Math.max(0,Math.max(da,db)-180)/730);
 const advantages=f.filter(x=>x.value*sign>0).sort((x,y)=>Math.abs(y.w*y.value)-Math.abs(x.w*x.value));
 const risks=f.filter(x=>x.value*sign<0).sort((x,y)=>Math.abs(y.w*y.value)-Math.abs(x.w*x.value));
 return {version:VERSION,side,winner:(side===0?a:b).name||'',rankScore,coverage,factors:f.map(x=>({label:x.label,weight:x.w,value:x.value,...(x.provisional?{provisional:true}:{})})),eligible:false,careerOnly:true,reason:advantages.slice(0,2).map(x=>x.label).join(' + ')+' advantage',risk:risks[0]?.label||'Cross-promotion transfer',calibrated:false};
}
function project(a,b,now=Date.now(),opts={}){const x=assess(a,b,now,opts);return x?.closeMatch?null:x}
function backtest(rows){
 const sorted=rows.slice().sort((a,b)=>a.date.localeCompare(b.date)),split=Math.floor(sorted.length*.7),date=sorted[split]?.date,hold=sorted.filter(x=>date&&x.date>=date),counts={n:0,correct:0,eligible:0,eloCorrect:0};
 for(const x of hold){const p=project(x.fighters[0],x.fighters[1],Date.parse(x.date));if(!p)continue;counts.n++;counts.correct+=Number(p.side===x.winner);const elo=x.fighters[0].rating>=x.fighters[1].rating?0:1;counts.eloCorrect+=Number(elo===x.winner)}
 return {model:VERSION,method:'Chronological UFC newcomer replay, prior professional results only; no same-day outcomes or current bios',targetCount:sorted.length,holdoutTargets:hold.length,holdout:counts,calibrated:false,productionEligible:false};
}
const api={VERSION,project,assess,backtest};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyUFCCareer=api;
})(typeof window!=='undefined'?window:globalThis);
