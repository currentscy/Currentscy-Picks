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
function chosen(g,p,sp){
 if(!p||p.eligible===false)return null;const sides=g?.competitors||[];
 if(sides.length!==2||!sides.some(c=>c.homeAway==='away')||!sides.some(c=>c.homeAway==='home'))return null;
 if(sp==='soccer'&&(String(p.winnerId||'').toLowerCase()==='draw'||/^draw(?: most likely| \/ tied projection)?$/i.test(p.winner||'')))return 'draw';
 const matches=sides.filter(c=>p.winnerId!=null?String(c.team?.id)===String(p.winnerId):c.team?.displayName===p.winner);
 return matches.length===1&&['away','home'].includes(matches[0].homeAway)?matches[0].homeAway:null
}
function disagreement(g,p,sp,quote){
 if(!quote)return null;const side=chosen(g,p,sp);
 return {...quote,chosen:side,disagreement:quote.source==='Kalshi'&&!!side&&!!quote.favorite&&side!==quote.favorite}
}
const keysFor=sp=>sp==='soccer'?['away','home','draw']:['away','home'];
function fromQuotes(g,p,sp,market,now=Date.now(),archived=false,live=false){
 const kick=ts(g?.date),at=ts(market?.observedAt),keys=keysFor(sp),ticker=market?.eventTicker;
 if(!finite(kick)||!finite(at)||(live?(archived||at<kick||now<kick):at>=kick)||at>now||(!archived&&((!live&&now>=kick)||now-at>90000||g.completed))||(archived&&sp!=='tennis'&&(now>=kick?kick:now)-at>86400000)||!/^KX[A-Z0-9]+(?:-[A-Z0-9]+)+$/i.test(ticker||'')||!/^Kalshi(?: |$)/i.test(market?.source||''))return null;
 const values={},quotes={};for(const k of keys){const q=market.quotes?.[k];if(!q||typeof q.ticker!=='string'||!q.ticker.startsWith(ticker+'-')||![q.bid,q.ask].every(finite)||q.bid<0||q.ask>1||q.ask<q.bid||q.ask-q.bid>.120000001)return null;quotes[k]={ticker:q.ticker,bid:q.bid,ask:q.ask};values[k]=(q.bid+q.ask)/2}
 const total=Object.values(values).reduce((a,b)=>a+b,0);
 if(total<.85||total>1.15||new Set(Object.values(quotes).map(q=>q.ticker)).size!==keys.length)return null;
 return disagreement(g,p,sp,{values,quotes,favorite:favorite(values),source:'Kalshi',eventTicker:ticker,observedAt:at,archived,live,priceType:'midpoint'});
}
function archivedKalshi(g,p,sp,now=Date.now()){
 const m=p?.marketComparison,at=ts(m?.observedAt),kick=ts(g?.date),keys=keysFor(sp);
 if(!/^KX[A-Z0-9]+(?:-[A-Z0-9]+)+$/i.test(m?.eventTicker||'')||!finite(at)||!finite(kick)||at>=kick||at>now||kick-at>86400000)return null;
 let values;
 if(keys.every(k=>finite(m.market?.[k])&&m.market[k]>0&&m.market[k]<1))values=Object.fromEntries(keys.map(k=>[k,m.market[k]]));
 else if(sp==='nfl'&&['away','home'].includes(m.side)&&finite(m.market)&&m.market>0&&m.market<1)values={[m.side]:m.market,[m.side==='away'?'home':'away']:1-m.market};
 else return null;
 const sum=Object.values(values).reduce((a,b)=>a+b,0);if(Math.abs(sum-1)>.02)return null;
 const fav=favorite(values);if(m.marketFavorite&&m.marketFavorite!==fav)return null;
 return disagreement(g,p,sp,{values,favorite:fav,source:'Kalshi',eventTicker:m.eventTicker,observedAt:at,archived:true,priceType:'normalized'});
}
function savedTennis(p,m,now=Date.now()){
 const t=p?.target,ids=t?.ids,names=t?.names,at=ts(m?.observedAt),saved=ts(m?.savedAt),asOf=ts(p?.asOf);
 if(!t||!finite(t.stamp)||!m||![at,saved,asOf].every(finite)||asOf>=t.stamp||asOf>now||saved>=t.stamp||saved>now||saved<at||saved-at>6*3600000||m.quoteTiming!==(at<=asOf?'at-or-before-forecast':'later-pregame')||![0,1].includes(p.winner)||m.modelWinner!==p.winner||m.matchId!==p.matchId||m.forecastId!==p.forecastId||m.asOf!==p.asOf||m.stamp!==t.stamp||!Array.isArray(ids)||ids.length!==2||!Array.isArray(names)||names.length!==2||m.ids?.length!==2||m.names?.length!==2||!ids.every((id,i)=>String(id)===String(m.ids[i])&&names[i]===m.names[i])||m.quotes?.length!==2)return null;
 const g={date:new Date(t.stamp).toISOString(),competitors:ids.map((id,i)=>({homeAway:i?'home':'away',team:{id,displayName:names[i]}}))};
 const match=fromQuotes(g,{winnerId:ids[p.winner]},'tennis',{eventTicker:m.eventTicker,source:'Kalshi',observedAt:m.observedAt,quotes:{away:m.quotes[0],home:m.quotes[1]}},now,true);
 return match?{...match,quoteTiming:m.quoteTiming}:null;
}
// Decode only complete, timestamped series. Reuse the same sport-specific
// identity matchers and quote checks as the direct feed before display.
function snapshotCatalogs(snapshot,series,now){
 const end=ts(snapshot?.generatedAt);
 if(snapshot?.schemaVersion!==1||!finite(end)||end>now||now-end>6*3600000||!series?.length)return null;
 const catalogs=[];
 for(const id of new Set(series)){
  const s=snapshot.series?.[id],at=ts(s?.observedAt);
  if(!/^KX[A-Z0-9]+$/.test(id)||!finite(at)||at>end||now-at>6*3600000||!Array.isArray(s.events))return null;
  const events=[];
  for(const e of s.events){
   const when=ts(e?.quoteObservedAt);
   if(typeof e?.event_ticker!=='string'||!e.event_ticker.startsWith(id+'-')||!finite(when)||when>at||at-when>90000||
      !Array.isArray(e.markets)||![2,3].includes(e.markets.length)||e.markets.some(q=>!q||typeof q.ticker!=='string'||!q.ticker.startsWith(e.event_ticker+'-')))return null;
   events.push({...e,series_ticker:id,markets:e.markets.map(q=>({...q,event_ticker:e.event_ticker,status:'active'}))});
  }
  catalogs.push({observedAt:s.observedAt,finishedAt:at,events});
 }
 return catalogs;
}
// Supplemental tennis events may have two valid asks before an independent
// player history is available. This is market information only.
function tennisListing(x,now=Date.now()){
 const m=x?.winnerMarket,n=x?.playerNames;
 const series={ATP:'KXATPMATCH',WTA:'KXWTAMATCH','ATP Challenger':'KXATPCHALLENGERMATCH','WTA Challenger':'KXWTACHALLENGERMATCH',ITF:'KXITFMATCH'}[x?.tour];
 if(!series||x.modelEligible!==false||typeof x.id!=='string'||!x.id.startsWith(series+'-')||
   !Array.isArray(x.milestoneIds)||!x.milestoneIds.some(id=>typeof id==='string'&&id.trim())||
   m?.eventTicker!==x.id||m.source!=='Kalshi public markets'||!(ts(x.start)>now)||now-ts(m.observedAt)>7200000||
   !Array.isArray(n)||n.length!==2||new Set(n).size!==2||!Array.isArray(m.quotes)||m.quotes.length!==2||
   !n.every((name,i)=>typeof name==='string'&&name.trim().split(/\s+/).length>=2&&name===m.quotes[i]?.name&&m.quotes[i].ask>0&&m.quotes[i].ask<1))return null;
 return fromQuotes({date:x.start},null,'tennis',{...m,quotes:{away:m.quotes[0],home:m.quotes[1]}},now,true);
}
function playerSnapshot(body,q,day,now=Date.now()){
 const at=ts(body?.fetchedAt);
 if(!body?.ok||body.date!==day||!Array.isArray(body.markets)||!finite(at)||at>now||now-at>300000||
    !q?.eventTicker||typeof q.ticker!=='string'||!q.ticker.startsWith(q.eventTicker+'-')||!['YES','NO'].includes(q.side)||
    !finite(ts(q.checkedAt))||ts(q.checkedAt)>at||!(ts(q.closeTime)>now))return null;
 const matches=body.markets.filter(m=>m?.ticker===q.ticker);
 const m=matches[0];
 if(matches.length!==1||m.event_ticker!==q.eventTicker||!['active','open'].includes(m.status)||ts(m.updated_time)>at)return null;
 const raw=m[q.side.toLowerCase()+'_ask_dollars'],ask=Number(raw);
 if((typeof raw!=='number'&&typeof raw!=='string')||!finite(ask)||ask<=0||ask>=1)return null;
 return {ask,at,snapshot:true};
}
function describe(d,name=k=>k){
 if(!d)return null;
 const kalshi=d.source==='Kalshi',star=kalshi&&d.disagreement;
 const source=d.closing?'reported closing odds':d.archived?'saved pregame':'current market';
 const cents=v=>Number((v*100).toFixed(2))+'¢';
 const rates=Object.keys(d.values).map(k=>name(k)+' '+(kalshi&&d.priceType==='midpoint'?cents(d.values[k])+' midpoint'+(d.quotes?.[k]?' (bid '+cents(d.quotes[k].bid)+' / ask '+cents(d.quotes[k].ask)+')':''):Math.round(d.values[k]*100)+'%')).join(' · ');
 const side=d.chosen,ask=d.quotes?.[side]?.ask;
 const cost=finite(ask)&&ask>0&&ask<1?name(side)+' YES ask '+cents(ask)+' · profit if correct '+cents(1-ask)+' per contract before fees · ':'';
 return {star,title:(star?'★ Model–Kalshi disagreement · ':'')+d.source+' · '+source,rates,info:cost+(d.chosen?'Model: '+name(d.chosen)+' · ':'Model pick unavailable · ')+(d.favorite?'Market favorite: '+name(d.favorite)+' · ':'No clear market favorite · ')+(kalshi?(d.priceType==='normalized'?'Normalized saved midpoint estimates (not contract prices)':'Verified contract bid/ask; midpoint is not model probability'):'Normalized sportsbook implied probabilities (not Kalshi)')+' · checked '+new Date(d.observedAt).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT'};
}
const api={tennisListing,snapshotCatalogs,playerSnapshot,american,favorite,sportsbook,chosen,disagreement,archivedKalshi,fromQuotes,savedTennis,describe};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMarketFavorite=api;
})(typeof window!=='undefined'?window:globalThis);
