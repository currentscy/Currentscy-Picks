/* Read-only exact NFL Kalshi market matching for Currentscy Picks.
 * We do not claim a historical hit rate is a calibrated probability.
 */
(function(root){
'use strict';
const SERIES={passYds:'KXNFLPASSYDS',rushYds:'KXNFLRSHYDS',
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
 const full=normalize(p.name);
 return full.length>=7&&normalize(marketText(m)).includes(full);
}
function numericStrike(label){
 const txt=String(label||'').toLowerCase();
 let match=/(?:^|[^0-9])(\d{1,4})\s*\+/.exec(txt);
 if(match)return Number(match[1]);
 match=/\bover\s+(\d{1,4})(?:\.(\d))?/.exec(txt);
 if(match){
  const val=Number(match[1])+Number('0.'+(match[2]||'0'));
  return Math.floor(val)+1;
 }
 return null;
}
function marketPrice(m,side='yes'){
 if(m.status!=='open'&&m.status!=='active')return null;
 const x=Number(side==='yes'?m.yes_ask_dollars:m.no_ask_dollars);
 return Number.isFinite(x)&&x>0&&x<1?x:null;
}
function availableLines(p,fixture,markets){
 const series=SERIES[p.metric];if(!series||!fixture||!Array.isArray(markets))return [];
 const f={date:fixture.date,awayAbbr:fixture.awayAbbr,homeAbbr:fixture.homeAbbr,name:p.name};
 return [...new Set(markets.filter(m=>validFixture(m,f,series)&&hasFullPlayer(m,f)&&(marketPrice(m)!==null||marketPrice(m,'no')!==null)).map(m=>numericStrike(marketText(m))).filter(x=>Number.isInteger(x)&&x>0))].sort((a,b)=>a-b);
}
function matchPlayerStat(p,fixture,markets){
 const series=SERIES[p.metric];
 if(!series||!Array.isArray(markets)||!fixture)return null;
 const f={date:p.date,awayAbbr:fixture.awayAbbr,homeAbbr:fixture.homeAbbr,name:p.name};
 const match=markets.filter(m=>validFixture(m,f,series)&&hasFullPlayer(m,f)&&numericStrike(marketText(m))===p.threshold);
 if(match.length!==1)return null;
 const side=p.direction==='under'?'no':'yes',ask=marketPrice(match[0],side);
 if(ask===null)return null;
 return {ticker:match[0].ticker,ask,side:side.toUpperCase(),source:'Kalshi',
  updated:match[0].updated_time||null,
  // DO NOT relabel this as an edge; a hit rate and market quote are not directly comparable.
  historicalDifference:p.hit/p.sample-ask};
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
const api={SERIES,KNOWN_TD,pacificDay,dateToken,matchPlayerStat,matchTD,numericStrike,availableLines};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.NFLMarketCompare=api;
})(typeof window!=='undefined'?window:globalThis);
