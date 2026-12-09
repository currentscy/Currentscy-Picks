/* Read-only sportsbook comparison. Never substitutes odds for a Kalshi quote. */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse;
function american(x){if(typeof x==='string'&&!/^[+-]?\d+$/.test(x.trim()))return null;if(typeof x!=='string'&&typeof x!=='number')return null;const n=Number(x);return finite(n)&&Math.abs(n)>=100&&Math.abs(n)<=100000?(n<0?-n/(-n+100):100/(n+100)):null}
function favorite(values){if(!values||!Object.values(values).every(v=>finite(v)&&v>0&&v<1))return null;const keys=Object.keys(values).sort((a,b)=>values[b]-values[a]);return keys.length>=2&&Math.round(values[keys[0]]*100)>Math.round(values[keys[1]]*100)?keys[0]:null}
function moneyline(row,side,closing){
 const team=row[side+'TeamOdds'],point=row.moneyLine?.[side];
 const raw=closing?(point?.close?.american??team?.close?.moneyLine?.american??team?.close?.moneyLine):(point?.current?.american??point?.american??team?.moneyLine??(side==='draw'?row.drawMoneyLine:undefined));
 return american(raw);
}
function sportsbook(g,sp,now=Date.now()){
 const odds=g?.sportsbookOdds,at=ts(g?.sportsbookObservedAt),kick=ts(g?.date),closing=now>=kick;
 if(!Array.isArray(odds)||!finite(kick)||!finite(at)||at>now||(!closing&&(at>=kick||now-at>180000)))return null;
 const keys=sp==='soccer'?['away','home','draw']:['away','home'];
 const quotes=odds.flatMap(row=>{
  const source=String(row?.provider?.name||'').trim();if(!source)return [];
  const values=Object.fromEntries(keys.map(k=>[k,moneyline(row,k,closing)]));if(!Object.values(values).every(v=>finite(v)&&v>0))return [];
  const sum=Object.values(values).reduce((a,b)=>a+b,0);if(sum<.95||sum>1.4)return [];
  const normalized=Object.fromEntries(keys.map(k=>[k,values[k]/sum]));return [{values:normalized,favorite:favorite(normalized),source,observedAt:at,closing}];
 });
 const first=quotes[0];if(!first||!first.favorite||quotes.some(x=>x.favorite!==first.favorite))return null;
 return first;
}
function chosen(g,p,sp){if(!p)return null;const sides=g?.competitors||[];if(sp==='soccer'&&(p.winnerId==='draw'||/^draw/i.test(p.winner||'')))return 'draw';const matches=sides.filter(c=>p.winnerId!=null?String(c.team?.id)===String(p.winnerId):c.team?.displayName===p.winner);return matches.length===1&&['away','home'].includes(matches[0].homeAway)?matches[0].homeAway:null}
function disagreement(g,p,sp,quote){const side=chosen(g,p,sp);return quote?.favorite?{...quote,chosen:side,disagreement:!!side&&side!==quote.favorite}:null}
function archivedKalshi(g,p,sp,now=Date.now()){const m=p?.marketComparison,at=ts(m?.observedAt),kick=ts(g?.date),keys=sp==='soccer'?['away','home','draw']:['away','home'];if(!m?.eventTicker||!finite(at)||at>=kick||at>now||kick-at>86400000||!keys.every(k=>finite(m.market?.[k])&&m.market[k]>0&&m.market[k]<1))return null;const values=Object.fromEntries(keys.map(k=>[k,m.market[k]])),sum=Object.values(values).reduce((a,b)=>a+b,0);if(sum<.85||sum>1.15)return null;return disagreement(g,p,sp,{values,favorite:favorite(values),source:'Kalshi',observedAt:at,archived:true})}
const api={american,favorite,sportsbook,chosen,disagreement,archivedKalshi};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMarketFavorite=api;
})(typeof window!=='undefined'?window:globalThis);
