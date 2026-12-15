/* V4.8.15 — Public consumers use the already validated production forecast.
 * The caller's sport engine owns activation and evidence gating. This boundary
 * must never select a nested research baseline or promote a challenger.
 */
(function(root){'use strict';
function forBoard(sport,forecasts){
 return Object.fromEntries(Object.entries(forecasts||{}).filter(([,p])=>p&&typeof p==='object'&&(sport!=='ufc'||p.eligible===true)));
}
function frozen(entry,g,now=Date.now()){
 const k=Date.parse(g?.date),at=Date.parse(entry?.capturedAt),eg=entry?.game;
 if(!entry?.forecast||!eg||String(entry.id??eg.id)!==String(g?.id)||String(eg.id)!==String(g?.id)||!Number.isFinite(k)||Date.parse(entry.date??eg.date)!==k||Date.parse(eg.date)!==k||!Number.isFinite(at)||at>=k||at>now||/cancel|postpon|abandon|suspend/i.test(g.status||''))return null;
 const ids=x=>['away','home'].map(s=>String(x?.competitors?.find(c=>c.homeAway===s)?.team?.id??''));
 const a=ids(g),b=ids(eg);
 if(!a[0]||!a[1]||a[0]===a[1]||a.some((x,i)=>x!==b[i]))return null;
 return {...entry.forecast,capturedAt:entry.capturedAt};
}
const api={forBoard,frozen};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyProductionForecast=api;
})(typeof window!=='undefined'?window:globalThis);
