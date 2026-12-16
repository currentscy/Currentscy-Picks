/* Read-only exact NFL Kalshi market matching for Currentscy Picks.
 * We do not claim a historical hit rate is a calibrated probability.
 */
(function(root){
'use strict';
const SERIES={passCmp:'KXNFLPASSCOMP',passYds:'KXNFLPASSYDS',rushYds:'KXNFLRSHYDS',
 recYds:'KXNFLRECYDS',receptions:'KXNFLREC'};
const KNOWN_TD={anytime:'KXNFLTD',first:'KXNFLFIRSTTD'};
const TZ='America/Los_Angeles';
function pacificDay(d){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:TZ,
 year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(d));
 const x=t=>parts.find(p=>p.type===t)?.value||'';
 return x('year')+x('month')+x('day');
}
function dateToken(value){
 if(!Number.isFinite(Date.parse(value)))return '';
 const d=pacificDay(value);
 return d.slice(2,4)+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][Number(d.slice(4,6))-1]+d.slice(6,8);
}
function normalize(x){return String(x||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'')}
function marketText(m){return String(m.yes_sub_title||m.subtitle||m.title||'')}
function validFixture(m,p,series){
 const a=normalize(p.awayAbbr),h=normalize(p.homeAbbr);
 if(!a||!h||a.length>4||h.length>4||a===h)return false;
 const date=dateToken(p.date);
 const event=normalize(m.event_ticker||m.ticker);
 return String(m.ticker||'').startsWith(series+'-'+date)&&
  (event.includes(normalize(date+a+h))||event.includes(normalize(date+h+a)));
}
function hasFullPlayer(m,p){
 const words=x=>String(x||'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 const full=words(p.name),label=words(marketText(m));
 return full.includes(' ')&&(' '+label+' ').includes(' '+full+' ');
}
function numericStrike(label){
 const txt=String(label||'').toLowerCase();
 const plus=[...txt.matchAll(/(?:^|[^0-9.])(\d{1,4})\s*\+/g)],over=[...txt.matchAll(/\bover\s+(\d{1,4})(?:\.(\d+))?(?![\d.])/g)];
 if(plus.length+over.length!==1)return null;
 return plus.length?Number(plus[0][1]):Math.floor(Number(over[0][1]+(over[0][2]?'.'+over[0][2]:'')))+1;
}
function marketPrice(m,side='yes'){
 if(m.status!=='open'&&m.status!=='active')return null;
 const raw=side==='yes'?m.yes_ask_dollars:m.no_ask_dollars;
 if(typeof raw!=='number'&&(typeof raw!=='string'||!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw.trim())))return null;
 const x=Number(raw);
 return Number.isFinite(x)&&x>0&&x<1?x:null;
}
function availableLines(p,fixture,markets){
 const series=SERIES[p.metric];if(!series||!fixture||!Array.isArray(markets))return [];
 const f={date:fixture.date,awayAbbr:fixture.awayAbbr,homeAbbr:fixture.homeAbbr,name:p.name};
 return [...new Set(markets.filter(m=>validFixture(m,f,series)&&hasFullPlayer(m,f)&&(marketPrice(m)!==null||marketPrice(m,'no')!==null)).map(m=>numericStrike(marketText(m))).filter(x=>Number.isInteger(x)&&x>0))].sort((a,b)=>a-b);
}
// Snapshot status is metric-specific: a partial response in another series
// cannot turn a verified empty series into a false outage (or vice versa).
function snapshotState(snapshot,day,now=Date.now()){
 if(!snapshot)return 'not_checked';
 if(snapshot.status==='loading')return 'loading';
 if(snapshot.status==='unavailable'||snapshot.ok===false)return 'source_unavailable';
 if(snapshot.date!==day||!Array.isArray(snapshot.markets))return 'invalid_snapshot';
 const fetched=Date.parse(snapshot.fetchedAt);
 if(!Number.isFinite(fetched)||fetched>now+30000||now-fetched>5*60000)return 'stale_snapshot';
 return 'ready';
}
function inspectPlayerStat(p,fixture,snapshot,now=Date.now()){
 const series=SERIES[p.metric],line=p.threshold??p.line;
 const direction=p.direction??'over';
 if(!series)return {state:'unsupported_metric',quote:null};
 if(!fixture||!Number.isFinite(Date.parse(fixture.date))||!normalize(fixture.awayAbbr)||!normalize(fixture.homeAbbr)||!Number.isInteger(line)||line<1||!['over','under'].includes(direction))return {state:'invalid_selection',quote:null};
 if(p.date&&Date.parse(p.date)!==Date.parse(fixture.date))return {state:'invalid_selection',quote:null};
 const state=snapshotState(snapshot,pacificDay(fixture.date),now);
 if(state!=='ready')return {state,quote:null};
 const f={date:fixture.date,awayAbbr:fixture.awayAbbr,homeAbbr:fixture.homeAbbr,name:p.name};
 const matches=snapshot.markets.filter(m=>validFixture(m,f,series)&&hasFullPlayer(m,f)&&numericStrike(marketText(m))===line);
 const issues=Array.isArray(snapshot.issues)?snapshot.issues:[];
 const incomplete=snapshot.partial&&(issues.length===0||issues.some(x=>String(x).startsWith(series+':')));
 if(matches.length>1)return {state:'ambiguous_market',quote:null};
 if(matches.length===0)return {state:incomplete?'incomplete_series':'no_exact_market',quote:null};
 const m=matches[0],side=direction==='under'?'no':'yes',ask=marketPrice(m,side);
 if(!['open','active'].includes(m.status))return {state:'market_not_open',quote:null};
 if(ask===null)return {state:'no_side_quote',quote:null};
 const rate=Number.isInteger(p.hit)&&Number.isInteger(p.sample)&&p.sample>0&&p.hit>=0&&p.hit<=p.sample?p.hit/p.sample:null;
 return {state:'snapshot_quote',quote:{ticker:m.ticker,ask,side:side.toUpperCase(),source:'Kalshi',updated:m.updated_time||null,historicalDifference:rate===null?null:rate-ask}};
}
function matchPlayerStat(p,fixture,markets){
 if(!fixture||!Array.isArray(markets)||!Number.isFinite(Date.parse(fixture.date)))return null;
 const now=Date.now();
 return inspectPlayerStat(p,fixture,{date:pacificDay(fixture.date),markets,fetchedAt:new Date(now).toISOString()},now).quote;
}
function matchTD(p,fixture,markets,kind='anytime'){
 const series=KNOWN_TD[kind];
 if(!series||!Array.isArray(markets)||!fixture)return null;
 const f={date:fixture.date,awayAbbr:fixture.awayAbbr,homeAbbr:fixture.homeAbbr,name:p.name};
 const match=markets.filter(m=>{
  if(!validFixture(m,f,series)||!hasFullPlayer(m,f))return false;
  const title=marketText(m).toLowerCase();
  if(kind==='first')return /\b(?:1st|first)\s+touchdown\b/.test(title);
  return /\b(?:1\+|any|anytime)\s+touchdown(?:s)?\b/.test(title);
 });
 if(match.length!==1)return null;
 const ask=marketPrice(match[0],'yes');
 return ask===null?null:{ticker:match[0].ticker,ask,side:'YES',source:'Kalshi',
  updated:match[0].updated_time||null};
}
const api={SERIES,KNOWN_TD,pacificDay,dateToken,matchPlayerStat,matchTD,numericStrike,availableLines,snapshotState,inspectPlayerStat};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.NFLMarketCompare=api;
})(typeof window!=='undefined'?window:globalThis);
