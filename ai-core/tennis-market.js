/* First verified pregame market snapshot, independent of forecast weights. */
(function(root){'use strict';
const M=typeof module!=='undefined'&&module.exports?require('./tennis.js'):root.CurrentscyTennis,D=typeof module!=='undefined'&&module.exports?require('./tennis-daily.js'):root.CurrentscyTennisDaily,finite=Number.isFinite,ts=Date.parse;
const key=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''),pair=a=>a.map(key).sort().join('|');
const id=p=>[p.matchId,p.forecastId,p.target.stamp,p.asOf].join('|');
function tour(t){const g=t?.providerGender||t?.id?.match(/^tennis\/(atp|wta):/)?.[1];if(!['atp','wta'].includes(g))return null;if(t.providerTour==='itf')return 'ITF';const a=g.toUpperCase();return t.providerTour==='challenger'||/challenger|wta[_ ]?125|\b125\b/i.test(t.tier||'')?a+' Challenger':a}
function eligible(p,now){const t=p?.target,a=ts(p?.asOf);return !!(t&&p.forecastId&&p.matchId===t.id&&tour(t)&&M.confirmedPair(t.ids,t.names)&&t.names.every(n=>String(n).trim().split(/\s+/).length>=2)&&[0,1].includes(p.winner)&&!p.competitionShadow&&!p.shadowOnly&&finite(a)&&a<t.stamp&&a<=now)}
function fixtureMarket(t,f,now){
 const m=f?.winnerMarket,start=ts(f?.start),seen=ts(m?.observedAt),series={ATP:'KXATPMATCH',WTA:'KXWTAMATCH','ATP Challenger':'KXATPCHALLENGERMATCH','WTA Challenger':'KXWTACHALLENGERMATCH',ITF:'KXITFMATCH'}[tour(t)];
 if(!t?.id||!M.confirmedPair(t.ids,t.names)||!finite(t.stamp)||t.stamp<=now||t.completed||t.exceptional||t.schedulePending||!f||f.tour!==tour(t)||!f.id?.startsWith(series+'-')||m?.eventTicker!==f.id||m.source!=='Kalshi public markets'||!finite(start)||Math.abs(start-t.stamp)>2*3600000||!finite(seen)||seen>=Math.min(t.stamp,start)||seen>now||now-seen>6*3600000||f.playerNames?.length!==2||pair(f.playerNames)!==pair(t.names)||m.quotes?.length!==2)return null;
 const q=t.names.map(n=>{const a=m.quotes.filter(v=>key(v.name)===key(n));return a.length===1?a[0]:null});
 if(q.some(v=>!v||typeof v.ticker!=='string'||!v.ticker.startsWith(f.id+'-')||![v.bid,v.ask].every(finite)||v.bid<0||v.ask>1||v.ask<v.bid||v.ask-v.bid>.12)||q[0].ticker===q[1].ticker)return null;
 const mids=q.map(v=>(v.bid+v.ask)/2),sum=mids[0]+mids[1];if(sum<.85||sum>1.15)return null;
 const favorite=Math.round(mids[0]*100)===Math.round(mids[1]*100)?null:mids[0]>mids[1]?0:1;
 return {eventTicker:f.id,marketStart:f.start,observedAt:m.observedAt,quotes:q.map((v,i)=>({ticker:v.ticker,bid:v.bid,ask:v.ask,mid:mids[i]})),normalized:mids.map(v=>v/sum),favorite};
}
function quote(p,f,now){
 if(!eligible(p,now))return null;const t=p.target,m=fixtureMarket(t,f,now);if(!m)return null;
 return {id:id(p),matchId:p.matchId,forecastId:p.forecastId,stamp:t.stamp,ids:t.ids.slice(),names:t.names.slice(),asOf:p.asOf,modelWinner:p.winner,tour:tour(t),...m,savedAt:new Date(now).toISOString(),quoteTiming:ts(m.observedAt)<=ts(p.asOf)?'at-or-before-forecast':'later-pregame',calibrated:false};
}
function marketsForFixtures(targets,discovery,now){
 const at=ts(discovery?.observedAt),out={};if(!finite(at)||at>now||now-at>=6*3600000)return out;
 const unique=new Map();for(const t of targets||[]){if(!t?.id||!t.names?.length||!tour(t)||!finite(t.stamp)||t.stamp<=now||t.completed||t.exceptional||t.schedulePending)continue;const old=unique.get(t.id);if(old&&(old.stamp!==t.stamp||pair(old.names)!==pair(t.names)||old.ids?.join('|')!==t.ids?.join('|')))unique.set(t.id,null);else if(!unique.has(t.id))unique.set(t.id,t)}
 const fixtures=[...unique.values()].filter(Boolean);
 for(const t of fixtures){if(fixtures.some(v=>v.id!==t.id&&tour(v)===tour(t)&&pair(v.names)===pair(t.names)&&Math.abs(v.stamp-t.stamp)<=4*3600000))continue;
 const opts=(discovery.matches||[]).filter(f=>f.playerNames?.length===2&&f.tour===tour(t)&&pair(f.playerNames)===pair(t.names)&&Math.abs(ts(f.start)-t.stamp)<=2*3600000);if(opts.length!==1)continue;
 const q=fixtureMarket(t,opts[0],now);if(q)out[t.id]={source:'Kalshi public markets',eventTicker:q.eventTicker,observedAt:q.observedAt,quotes:{away:q.quotes[0],home:q.quotes[1]},normalized:{away:q.normalized[0],home:q.normalized[1]}};
 }
 return out;
}
function lookup(p,rows){if(!p?.target)return null;const found=(rows||[]).filter(x=>x.id===id(p)&&x.modelWinner===p.winner&&x.ids?.length===2&&p.target.ids.every((v,i)=>v===x.ids[i]));return found.length===1?found[0]:null}
function report(prior,forecasts,discovery,outcomes,lowerResults,now){
 const previous=new Map(),bad=new Set();for(const x of prior?.rows||[]){if(previous.has(x.id)&&JSON.stringify(previous.get(x.id))!==JSON.stringify(x))bad.add(x.id);else previous.set(x.id,x)}
 const models=(forecasts||[]).filter(p=>eligible(p,now)),by=new Map();for(const p of models){const k=id(p),old=by.get(k);if(old&&(old.winner!==p.winner||pair(old.target.names)!==pair(p.target.names)))bad.add(k);else by.set(k,p)}
 const fresh=finite(ts(discovery?.observedAt))&&ts(discovery.observedAt)<=now&&now-ts(discovery.observedAt)<6*3600000;
 let matched=0,ambiguous=0;const marketRows=fresh?discovery.matches||[]:[];
 for(const p of by.values()){const k=id(p);if(bad.has(k)||previous.has(k)||p.target.stamp<=now)continue;
 const peers=models.filter(v=>v.matchId!==p.matchId&&tour(v.target)===tour(p.target)&&pair(v.target.names)===pair(p.target.names)&&Math.abs(v.target.stamp-p.target.stamp)<=4*3600000);if(peers.length){ambiguous++;continue}
 const opts=marketRows.filter(f=>f.playerNames?.length===2&&f.tour===tour(p.target)&&pair(f.playerNames)===pair(p.target.names)&&Math.abs(ts(f.start)-p.target.stamp)<=2*3600000);if(opts.length!==1){if(opts.length>1)ambiguous++;continue}
 const q=quote(p,opts[0],now);if(q){previous.set(k,q);matched++}
 }
 const rows=[...previous.values()].filter(x=>!bad.has(x.id)),groups={},breakdown={},gradedFixtures=new Set();
 const add=(table,k,p,x,actual)=>{const z=table[k]??={n:0,modelHits:0,marketHits:0,disagreements:0,modelDisagreementHits:0,marketBrierSum:0};z.n++;z.modelHits+=+(p.winner===actual);z.marketHits+=+(x.favorite===actual);z.disagreements+=+(p.winner!==x.favorite);z.modelDisagreementHits+=+(p.winner!==x.favorite&&p.winner===actual);z.marketBrierSum+=(x.normalized[0]-Number(actual===0))**2;z.marketBrier=z.marketBrierSum/z.n;};
 for(const x of rows.slice().sort((a,b)=>ts(a.asOf)-ts(b.asOf))){const p=by.get(x.id);if(!p||!lookup(p,rows)||gradedFixtures.has(x.matchId))continue;const lower=p.matchId.startsWith('live-tennis:'),lr=(lowerResults||[]).filter(o=>o.matchId===p.matchId&&o.asOf===p.asOf);const g=lower?(lr.length===1?D.lowerSettlement(p,lr[0],now):null):D.settlement(p,outcomes,now);if(!g||!['hit','miss'].includes(g.status)||![0,1].includes(x.favorite))continue;
 gradedFixtures.add(x.matchId);const actual=g.status==='hit'?p.winner:1-p.winner;add(groups,x.tour,p,x,actual);const timing=x.quoteTiming==='at-or-before-forecast'?'at-or-before-forecast':'later-pregame',surface=p.target.surfaceInferred?'Unknown':p.target.surface||'Unknown';for(const k of [x.tour+'|timing:'+timing,x.tour+'|surface:'+surface,x.tour+'|model:'+p.version+'|timing:'+timing])add(breakdown,k,p,x,actual);
 }
 return {schemaVersion:1,observedAt:new Date(now).toISOString(),rows,groups,breakdown,added:matched,ambiguous,discoveryFresh:fresh,sourceMarkets:marketRows.filter(f=>f.winnerMarket).length,productionChanged:false,note:'First verified pregame quote per immutable forecast. Later-pregame observations are labeled; normalized market midpoint is not a model probability. No odds used in forecast weights.'};
}
const api={quote,lookup,report,tour,marketsForFixtures};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTennisMarket=api;
})(typeof window!=='undefined'?window:globalThis);
