/* V4.6.13 historical recovery candidates: same inputs at replay and at kickoff. */
(function(root){'use strict';
const VERSION='soccer-recovery-core-v1',DAY=86400000,K=['home','away','draw'],cap=(x,l,h)=>Math.max(l,Math.min(h,x));
const choices=Object.freeze(['elo25','elo50','elo75','elo100','poisson50','poisson100','hybrid']);
function historical(records,cutoff){
 const cut=Date.parse(cutoff),games=new Map();
 for(const [id,rows] of records)for(const r of rows){const t=Date.parse(r.date);if(!Number.isFinite(t)||t>=cut||t<cut-120*DAY||!Number.isInteger(r.scored)||!Number.isInteger(r.allowed)||r.scored<0||r.allowed<0||!r.opponentId||!['home','away'].includes(r.venue))continue;const h=r.venue==='home'?String(id):String(r.opponentId),a=r.venue==='away'?String(id):String(r.opponentId),hs=r.venue==='home'?r.scored:r.allowed,as=r.venue==='away'?r.scored:r.allowed,key=r.gameId?String(r.gameId):[r.date,h,a].join('|'),g={t,h,a,hs,as};if(!games.has(key))games.set(key,g);else {const p=games.get(key);if(p&&(p.h!==h||p.a!==a||p.hs!==hs||p.as!==as))games.set(key,null)}}
 const rs=[...games.values()].filter(Boolean).sort((a,b)=>a.t-b.t||a.h.localeCompare(b.h)),ratings=new Map(),counts=new Map();let home=0,away=0,draws=0;
 for(const g of rs){const hr=ratings.get(g.h)||1500,ar=ratings.get(g.a)||1500,e=1/(1+10**((ar-hr-65)/400)),actual=g.hs===g.as?.5:g.hs>g.as?1:0,k=22*Math.min(2,1+Math.log1p(Math.abs(g.hs-g.as))*.35),d=k*(actual-e);ratings.set(g.h,hr+d);ratings.set(g.a,ar-d);counts.set(g.h,(counts.get(g.h)||0)+1);counts.set(g.a,(counts.get(g.a)||0)+1);home+=g.hs;away+=g.as;draws+=+(actual===.5)}
 return {ratings,counts,n:rs.length,homeMean:(home+15*1.5)/(rs.length+15),awayMean:(away+15*1.15)/(rs.length+15),drawRate:(draws+25*.26)/(rs.length+25)};
}
function inputs(records,awayId,homeId,kickoff){const r=historical(records,kickoff),a=String(awayId),h=String(homeId);if(r.n<30||(r.counts.get(a)||0)<5||(r.counts.get(h)||0)<5)return null;return {ratingDiff:(r.ratings.get(h)||1500)-(r.ratings.get(a)||1500),homeMean:r.homeMean,awayMean:r.awayMean,drawRate:r.drawRate,n:r.n}}
function predict(x,aux,baseline,context,name){
 if(!choices.includes(name)||!aux||!baseline||!context||![aux.ratingDiff,aux.homeMean,aux.awayMean,aux.drawRate].every(Number.isFinite))return null;
 const e=1/(1+10**(-(aux.ratingDiff+65)/400)),draw=cap(aux.drawRate*(.7+.6*4*e*(1-e)),.13,.39),elo={home:(1-draw)*e,away:(1-draw)*(1-e),draw};
 const attack=t=>cap(1+.85*(t[1]-1),.4,2.4),def=t=>cap(1+.8*(t[2]-1),.55,1.8);
 const ag=cap(aux.awayMean*attack(x.away)*def(x.away)*cap(x.away[4]*x.away[5],.8,1.2)+x.layerAway,.15,4.8),hg=cap(aux.homeMean*attack(x.home)*def(x.home)*cap(x.home[4]*x.home[5],.8,1.2)+x.layerHome,.15,4.8),pois=context.distribution(ag,hg);
 const mix=(p,q,w)=>Object.fromEntries(K.map(k=>[k,p[k]*(1-w)+q[k]*w]));
 return name==='hybrid'?mix(mix(baseline,pois,.5),elo,.5):name.startsWith('elo')?mix(baseline,elo,Number(name.slice(3))/100):mix(baseline,pois,Number(name.slice(7))/100);
}
const api={VERSION,choices,inputs,predict};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerRecoveryCore=api;
})(typeof window!=='undefined'?window:globalThis);
