/* Read-only contract identity and settlement audit. No user accounts, combo pricing or orders. */
const SERIES={...require('../dashboard/nfl-market-compare.js').SERIES,...require('../dashboard/basketball-picks.js').SERIES};
const finite=Number.isFinite,ts=Date.parse,BASE='https://external-api.kalshi.com/trade-api/v2/markets/';
const compact=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const words=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function threshold(s){const text=String(s||'');const plus=[...text.matchAll(/(?:^|[^0-9.])(\d{1,4})\s*\+/g)],over=[...text.matchAll(/\bover\s+(\d{1,4})(?:\.(\d+))?(?![\d.])/gi)];if(plus.length+over.length!==1)return null;if(plus.length)return +plus[0][1];return Math.floor(Number(over[0][1]+(over[0][2]?'.'+over[0][2]:'')))+1}
function number(x){return typeof x==='number'&&finite(x)?x:typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x.trim())?Number(x):null}
function price(x){const n=number(x);return n!==null&&n>=0&&n<=1?n:null}
function validate(p,seed,m,fixture,series,dateToken,now=Date.now()){
 if(!m||!seed||String(m.ticker)!==seed.ticker||!['open','active'].includes(m.status)||m.market_type&&m.market_type!=='binary'||m.is_provisional===true||m.mve_collection_ticker||!series||SERIES[p.metric]!==series||!fixture||!['over','under'].includes(p.direction))return null;
 const a=String(fixture.awayAbbr||'').toUpperCase(),h=String(fixture.homeAbbr||'').toUpperCase(),event=String(m.event_ticker||''),prefix=series+'-'+dateToken;
 if(!a||!h||a===h||![prefix+a+h,prefix+h+a].includes(event)||!String(m.ticker).startsWith(event+'-'))return null;
 const desc=String(m.yes_sub_title||m.subtitle||''),name=words(p.name),label=words(desc),line=p.threshold??p.line;
 if(!name.includes(' ')||!(' '+label+' ').includes(' '+name+' ')||threshold(desc)!==line||!Number.isInteger(line)||line<1)return null;
 if(m.strike_type&&['less','less_or_equal','between'].includes(m.strike_type))return null;
 const floor=number(m.floor_strike);if(floor!==null&&['greater','greater_or_equal'].includes(m.strike_type)){const strike=m.strike_type==='greater'?Math.floor(floor)+1:Math.ceil(floor);if(strike!==line)return null}
 if(finite(ts(m.updated_time))&&ts(m.updated_time)>now)return null;
 if(!finite(ts(m.close_time))||ts(m.close_time)<=now||finite(ts(m.open_time))&&ts(m.open_time)>now||now>=ts(fixture.date))return null;
 const side=p.direction==='under'?'NO':'YES',yes=price(m.yes_ask_dollars),no=price(m.no_ask_dollars),bid=price(m[side.toLowerCase()+'_bid_dollars']),ask=side==='YES'?yes:no,size=number(m[side.toLowerCase()+'_ask_size_fp']);
 if(ask===null||ask<=0||ask>=1||size!==null&&size<=0||bid!==null&&bid>ask)return null;
 return {ticker:m.ticker,eventTicker:event,side,ask,bid,askSize:size,updated:m.updated_time||null,checkedAt:new Date(now).toISOString(),closeTime:m.close_time,subtitle:desc,rulesPrimary:String(m.rules_primary||'').slice(0,1800),rulesSecondary:String(m.rules_secondary||'').slice(0,1800),strikeType:m.strike_type||null,source:'Kalshi public market endpoint',midpoint:bid!==null&&bid>0?(bid+ask)/2:null,comboVerified:false}
}
function settlement(p,m,now=Date.now()){
 if(!m||m.ticker!==p.quote?.ticker||!['finalized','settled'].includes(m.status)||!finite(ts(m.settlement_ts))||ts(m.settlement_ts)>now||finite(ts(p.quote.checkedAt))&&ts(m.settlement_ts)<ts(p.quote.checkedAt))return null;
 const result=String(m.result||'').toLowerCase(),value=price(m.settlement_value_dollars);
 if(!['yes','no'].includes(result))return {status:'nonbinary_or_void',result:result||null,settlementValue:value,settledAt:m.settlement_ts};
 if(value!==null&&value!==Number(result==='yes'))return {status:'nonbinary_or_void',result,settlementValue:value,settledAt:m.settlement_ts};
 return {status:result===String(p.quote.side).toLowerCase()?'hit':'miss',result,settlementValue:value,settledAt:m.settlement_ts}
}
function metrics(rows){const seen=new Set(),out={settled:0,hits:0,nonbinary:0,comparable:0,disagreements:0,midpointN:0,midpointBrier:null,askN:0,askSquaredError:null};let mid=0,ask=0;
 for(const r of [...rows].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){const key=r.ticker+'|'+r.side;if(seen.has(key))continue;seen.add(key);if(!['hit','miss'].includes(r.status)){out.nonbinary++;continue}const y=Number(r.status==='hit');out.settled++;out.hits+=y;if(['hit','miss'].includes(r.statStatus)){out.comparable++;out.disagreements+=Number(r.statStatus!==r.status)}if(finite(r.midpoint)){out.midpointN++;mid+=(r.midpoint-y)**2}if(finite(r.ask)){out.askN++;ask+=(r.ask-y)**2}}
 out.midpointBrier=out.midpointN?mid/out.midpointN:null;out.askSquaredError=out.askN?ask/out.askN:null;return out
}
module.exports={BASE,validate,settlement,metrics,threshold};
