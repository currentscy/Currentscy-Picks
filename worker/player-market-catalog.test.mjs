import test from 'node:test';
import assert from 'node:assert/strict';
import {closingRows,playerMarketCatalog,compareOpenTier} from './player-market-catalog.mjs';
const kick=Date.parse('2027-01-01T01:15Z'),series='KXNFLREC',id=series+'-26DEC31BALCIN',market={ticker:id+'-P1',event_ticker:id,market_type:'binary',yes_sub_title:'Jane Example: 4+',open_time:'2026-12-30T00:00Z',close_time:'2027-01-01T04:00Z',yes_ask_dollars:'0.99',status:'finalized'},event={event_ticker:id,series_ticker:series};
const bar=(ts,ask,bid)=>({end_period_ts:ts,yes_ask:{close_dollars:ask},yes_bid:{close_dollars:bid}}),before=kick/1000-60;
const data={market_tickers:[market.ticker],market_candlesticks:[[bar(before-60,'0.40','0.39'),bar(before,'0.44','0.42'),bar(kick/1000,'0.98','0.97'),bar(kick/1000+60,'0.99','0.98')]],adjusted_end_ts:kick/1000-1};
test('closing snapshot excludes kickoff, live, settlement and mismatched contract data',()=>{
 const rows=closingRows(event,[market],data,series,kick);
 assert.deepEqual(rows,[{ticker:market.ticker,label:market.yes_sub_title,yes:44,no:58,asOf:new Date(before*1000).toISOString()}]);
 assert.deepEqual(closingRows(event,[{...market,event_ticker:'WRONG'}],data,series,kick),[]);
 assert.deepEqual(closingRows(event,[{...market,open_time:new Date(kick).toISOString()}],data,series,kick),[]);
 assert.deepEqual(closingRows(event,[market],{...data,adjusted_end_ts:before},series,kick),[]);
});
test('closed matchup uses exact historical quotes, persists compact rows and does not present unlisted players',async()=>{
 const rows=new Map(),saved=[],db={prepare(sql){return {bind(...args){return {first:async()=>rows.has(args[0])?{rows_json:rows.get(args[0])}:null,run:async()=>{rows.set(args[0],args[3]);saved.push(args)}}},run:async()=>{}}}},seen=[];
 const fetcher=async url=>{seen.push(url);const p=new URL(url).pathname;if(p.endsWith('/'+id))return Response.json({event,markets:[market]});if(p.endsWith('/'+id+'/candlesticks'))return Response.json(data);return new Response('',{status:404})};
 const targets=[{id:'conservative',primary:[['Jane Example','receptions',4,'under'],['Absent Player','receptions',4,'over']],alternatives:[]},{id:'moderate',primary:[],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.95,0],['456',.99,0]],[],[]];
 const url='https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:new Date(kick).toISOString(),targets:JSON.stringify(targets),presentation:JSON.stringify(presentation)});
 const options={db,cache:null,clock:()=>kick+3600000,fetcher};const r=await playerMarketCatalog(new Request(url),null,options),html=await r.text();
 assert.match(html,/closing snapshot/);assert.match(html,/58¢/);assert.match(html,/4:14 PM PT|5:14 PM PT/);assert.doesNotMatch(html,/Absent Player|99¢/);assert.equal(saved.length,1);assert.ok(!saved[0][3].includes('market_candlesticks'));assert.equal(r.headers.get('access-control-allow-origin'),null);
 const count=seen.filter(x=>x.includes(id+'/candlesticks')).length;await playerMarketCatalog(new Request(url),null,options);assert.equal(seen.filter(x=>x.includes(id+'/candlesticks')).length,count);
 const blocked=await playerMarketCatalog(new Request(url+'&excluded='+encodeURIComponent(JSON.stringify(['Jane Example']))),null,options);assert.doesNotMatch((await blocked.text()).split('Full historical read-only catalog')[0],/Jane Example/);
});

test('finalized exact market results tint both sides without changing the historical quote',async()=>{
 const options={cache:null,clock:()=>kick+4*3600000};
 const targets=[{id:'conservative',primary:[['Jane Example','receptions',4,'under']],alternatives:[]},{id:'moderate',primary:[['Jane Example','receptions',4,'over']],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.95,0]],[['123',.88,0]],[]];
 const url='https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:new Date(kick).toISOString(),targets:JSON.stringify(targets),presentation:JSON.stringify(presentation)});
 const settled={...market,result:'no',settlement_ts:new Date(kick+3*3600000).toISOString()};
 const fetcherFor=m=>async url=>{const p=new URL(url).pathname;if(p.endsWith('/'+id))return Response.json({event,markets:[m]});if(p.endsWith('/'+id+'/candlesticks'))return Response.json(data);return new Response('',{status:404})};
 const html=await (await playerMarketCatalog(new Request(url),null,{...options,fetcher:fetcherFor(settled)})).text();
 assert.match(html,/<tr class="outcome-hit">.*Under 4 receptions.*✓ HIT.*58¢/);
 assert.match(html,/<tr class="outcome-miss">.*4\+ receptions.*✕ MISS.*44¢/);
 assert.match(html,/95%/);
 const pending=await (await playerMarketCatalog(new Request(url),null,{...options,fetcher:fetcherFor({...settled,status:'determined'})})).text();
 assert.match(pending,/Result pending/);assert.doesNotMatch(pending,/<tr class="outcome-(hit|miss)">/);
 const wrongTime=await (await playerMarketCatalog(new Request(url),null,{...options,fetcher:fetcherFor({...settled,settlement_ts:new Date(kick-1).toISOString()})})).text();
 assert.doesNotMatch(wrongTime,/<tr class="outcome-(hit|miss)">/);
});

test('open catalog compares stronger alternate players and both directions even when primary markets exist',()=>{
 const t={id:'conservative',primary:[['Star Receiver','recYds',150,'under'],['Star Passer','passCmp',35,'under']],alternatives:[
 ['Star Receiver','recYds',20,'over',[0]],['Secondary Receiver','receptions',4,'under',[0,1]],['Unknown Person','receptions',1,'over',[0,1]]]};
 const meta=[['1',.88,0],['2',.81,0],['1',.96,0],['3',.97,0],['4',.99,0]];
 const bySeries=new Map([
 ['KXNFLRECYDS',{partial:false,rows:[{label:'Star Receiver: 150+',yes:5,no:95},{label:'Star Receiver: 20+',yes:91,no:10}]}],
 ['KXNFLPASSCOMP',{partial:false,rows:[{label:'Star Passer: 35+',yes:14,no:86}]}],
 ['KXNFLREC',{partial:false,rows:[{label:'Secondary Receiver: 4+',yes:10,no:91}]}]
 ]);
 const r=compareOpenTier(t,meta,'nfl',bySeries);
 assert.equal(r.compared,4);
 assert.deepEqual(r.selected.map(p=>p.x),[['Secondary Receiver','receptions',4,'under'],['Star Receiver','recYds',20,'over']]);
 assert.deepEqual(r.selected.map(p=>p.meta[1]),[.97,.96]);assert.equal(r.positives.length,2);
 const excluded=compareOpenTier(t,meta,'nfl',bySeries,x=>x[0]!=='Secondary Receiver');
 assert.ok(!excluded.selected.some(p=>p.x[0]==='Secondary Receiver'||p.x[0]==='Unknown Person'));
 assert.deepEqual(meta,[['1',.88,0],['2',.81,0],['1',.96,0],['3',.97,0],['4',.99,0]]);
});

test('league-wide board renders exactly one three-tier set with exact same-side prices and no unrelated fixtures',async()=>{
 const f1=['BAL','CIN','2027-01-01T01:15:00Z'],f2=['NYJ','BUF','2027-01-01T02:15:00Z'],s='KXNFLREC',e1=s+'-26DEC31BALCIN',e2=s+'-26DEC31NYJBUF';
 const mk=(event,name,yes,no)=>({ticker:event+'-'+name.replaceAll(' ',''),event_ticker:event,market_type:'binary',yes_sub_title:name+': 4+',open_time:'2026-12-30T00:00Z',close_time:'2027-01-01T04:00Z',yes_ask_dollars:yes,no_ask_dollars:no,status:'open'});
 const fetched=[],fetcher=async url=>{fetched.push(url);return Response.json({events:[{event_ticker:e1,series_ticker:s,markets:[mk(e1,'Jane Example','0.44','0.58')]},{event_ticker:e2,series_ticker:s,markets:[mk(e2,'Second Example','0.65','0.38')]}]})};
 const tiers=[[[0,'Jane Example','receptions',4,'under','123',.96,0],[1,'Second Example','receptions',4,'over','456',.95,0],[0,'Second Example','receptions',4,'over','456',.98,0]],[],[]];
 const u='https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nfl',slate:JSON.stringify({fixtures:[f1,f2],tiers})});
 const html=await (await playerMarketCatalog(new Request(u),null,{cache:null,clock:()=>kick-3600000,fetcher})).text();
 assert.equal((html.match(/class="ranked-card"/g)||[]).length,3);assert.equal((html.match(/<h2>Conservative/g)||[]).length,1);assert.match(html,/Jane Example.*58¢/);assert.match(html,/Second Example.*65¢/);assert.equal((html.match(/class="name">Second Example/g)||[]).length,1);assert.equal(fetched.length,1);
});
test('unpriced or empty catalog never produces duplicate or unpriced player rows',async()=>{
 const targets=[{id:'conservative',primary:[['Jane Example','receptions',4,'under']],alternatives:[]},{id:'moderate',primary:[],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.95,0]],[],[]];
 const u='https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:new Date(kick).toISOString(),targets:JSON.stringify(targets),presentation:JSON.stringify(presentation)});
 const html=await (await playerMarketCatalog(new Request(u),null,{cache:null,clock:()=>kick-3600000,fetcher:async()=>Response.json({events:[]})})).text();
 assert.equal((html.match(/class="ranked-card"/g)||[]).length,3);assert.doesNotMatch(html,/class="name">Jane Example|Other catalog-confirmed estimates/);
});

test('NBA ESPN abbreviations reconcile to exact catalog fixture aliases for matchup and league',async()=>{
 const now=Date.parse('2027-01-01T18:30Z'),kickoff='2027-01-02T02:30Z',s='KXNBAPTS',e=s+'-27JAN01BOSUTA',m={ticker:e+'-PLAYER',event_ticker:e,market_type:'binary',yes_sub_title:'Example Player: 10+',open_time:'2026-12-30T00:00Z',close_time:kickoff,yes_ask_dollars:'0.74',no_ask_dollars:'0.27',status:'active'};
 const opts={cache:null,clock:()=>now,fetcher:async url=>Response.json({events:new URL(url).searchParams.get('series_ticker')===s?[{event_ticker:e,series_ticker:s,markets:[m]}]:[]})};
 const targets=[{id:'conservative',primary:[['Example Player','pts',10,'over']],alternatives:[]},{id:'moderate',primary:[],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.95,0]],[],[]];
 for(const args of [{sport:'nba',away:'BOS',home:'UTAH',kickoff,targets:JSON.stringify(targets),presentation:JSON.stringify(presentation)},{sport:'nba',slate:JSON.stringify({fixtures:[['BOS','UTAH',kickoff]],tiers:[[[0,'Example Player','pts',10,'over','123',.95,0]],[],[]]})}]){
  const r=await playerMarketCatalog(new Request('https://example.org/player-market-catalog?'+new URLSearchParams(args)),null,opts),html=await r.text();assert.equal(r.status,200);assert.match(html,/class="name">Example Player/);assert.match(html,/74¢/);assert.equal((html.match(/class="ranked-card"/g)||[]).length,3);
 }
});

test('gzip league ladder widens exact catalog coverage without adding a second tier set',async()=>{
 const {gzipSync}=await import('node:zlib'),now=Date.parse('2027-01-01T18:30Z'),kickoff='2027-01-02T02:30Z',s='KXNBAPTS',e=s+'-27JAN01BOSUTA',m={ticker:e+'-PLAYER',event_ticker:e,market_type:'binary',yes_sub_title:'Example Player: 10+',open_time:'2026-12-30T00:00Z',close_time:kickoff,yes_ask_dollars:'0.74',no_ask_dollars:'0.27',status:'active'};
 const payload={fixtures:[['BOS','UTAH',kickoff]],tiers:[[[0,'Example Player','pts',1,'over','123',.99,0]],[],[]],groups:[[['Example Player','123','pts',[10,0,9700,0,1,0,0].map(n=>n.toString(36)).join('.')]]]};
 const r=await playerMarketCatalog(new Request('https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nba',slate:'z.'+gzipSync(JSON.stringify(payload)).toString('base64url')})),null,{cache:null,clock:()=>now,fetcher:async()=>Response.json({events:[{event_ticker:e,series_ticker:s,markets:[m]}]})});
 const html=await r.text();assert.equal(r.status,200);assert.equal((html.match(/class="ranked-card"/g)||[]).length,3);assert.match(html,/class="name">Example Player/);assert.match(html,/10\+ points/);assert.match(html,/74¢/);assert.doesNotMatch(html,/class="threshold">1\+ points/);
});


test('NFL Washington and Jacksonville aliases reconcile exact catalog fixture in both views',async()=>{
 const now=Date.parse('2027-01-01T18:30Z'),kickoff='2027-01-02T21:30Z',s='KXNFLREC',e=s+'-27JAN02WASJAC',m={ticker:e+'-PLAYER',event_ticker:e,market_type:'binary',yes_sub_title:'Example Player: 4+',open_time:'2026-12-30T00:00Z',close_time:kickoff,yes_ask_dollars:'0.74',no_ask_dollars:'0.27',status:'active'};
 const opts={cache:null,clock:()=>now,fetcher:async url=>Response.json({events:new URL(url).searchParams.get('series_ticker')===s?[{event_ticker:e,series_ticker:s,markets:[m]}]:[]})};
 const targets=[{id:'conservative',primary:[['Example Player','receptions',4,'over']],alternatives:[]},{id:'moderate',primary:[],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.95,0]],[],[]];
 for(const args of [{sport:'nfl',away:'WSH',home:'JAX',kickoff,targets:JSON.stringify(targets),presentation:JSON.stringify(presentation)},{sport:'nfl',slate:JSON.stringify({fixtures:[['WSH','JAX',kickoff]],tiers:[[[0,'Example Player','receptions',4,'over','123',.95,0]],[],[]]})}]){
  const r=await playerMarketCatalog(new Request('https://example.org/player-market-catalog?'+new URLSearchParams(args)),null,opts),html=await r.text();assert.equal(r.status,200);assert.match(html,/class="name">Example Player/);assert.match(html,/74¢/);assert.equal((html.match(/class="ranked-card"/g)||[]).length,3);
 }
});


test('remaining verified NBA NY, NO and GS scoreboard aliases resolve exact future fixtures',async()=>{
 const now=Date.parse('2027-01-01T18:30Z'),kickoff='2027-01-02T22:00Z',s='KXNBAPTS';
 for(const [a,h,t] of [['NY','DEN','NYKDEN'],['MIA','NO','MIANOP'],['BKN','GS','BKNGSW']]){
  const e=s+'-27JAN02'+t,m={ticker:e+'-PLAYER',event_ticker:e,market_type:'binary',yes_sub_title:'Example Player: 10+',open_time:'2026-12-30T00:00Z',close_time:kickoff,yes_ask_dollars:'0.74',no_ask_dollars:'0.27',status:'active'};
  const r=await playerMarketCatalog(new Request('https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nba',away:a,home:h,kickoff})),null,{cache:null,clock:()=>now,fetcher:async url=>Response.json({events:new URL(url).searchParams.get('series_ticker')===s?[{event_ticker:e,series_ticker:s,markets:[m]}]:[]})});
  assert.equal(r.status,200);assert.match(await r.text(),/Example Player: 10\+.*74¢/);
 }
});


test('verified Premier League club-code aliases are scoped to EPL player catalog',async()=>{
 const now=Date.parse('2027-01-01T18:30Z'),kickoff='2027-01-02T20:00Z',series='KXEPLGOAL';
 for(const [a,h,pair] of [['MAN','BHA','BRIMUN'],['COV','LIV','LFCCOV'],['NEW','CHE','CFCNEW'],['TOT','MNC','MCITOT']]){
  const e=series+'-27JAN02'+pair,m={ticker:e+'-PLAYER',event_ticker:e,market_type:'binary',yes_sub_title:'Example Player: 1+',open_time:'2026-12-30T00:00Z',close_time:kickoff,yes_ask_dollars:'0.74',no_ask_dollars:'0.27',status:'active'};
  const r=await playerMarketCatalog(new Request('https://example.org/player-market-catalog?'+new URLSearchParams({sport:'soccer:eng.1',away:a,home:h,kickoff})),null,{cache:null,clock:()=>now,fetcher:async url=>Response.json({events:new URL(url).searchParams.get('series_ticker')===series?[{event_ticker:e,series_ticker:series,markets:[m]}]:[]})});
  assert.equal(r.status,200);assert.match(await r.text(),/Example Player: 1[+].*74¢/);
 }
});

test('league scans referenced full weekly fixtures and rejects negative, zero, off-tier and duplicate player metrics',async()=>{
 const now=Date.parse('2027-01-01T18:30Z'),kickoff='2027-01-03T21:00Z',s='KXNFLREC',names=['First Player','Second Player','Third Player','Fourth Player','Fifth Player'],prices=[.97,.95,.72,.65,.70],prob=[.96,.95,.97,.84,.79];
 const refs=[['101','board101','2027-01-01T17:00Z','predictions','1','2',[]],['102','board102','2027-01-01T17:00Z','predictions','3','4',[]]],fixtures=[['BAL','CIN',kickoff],['NYJ','BUF',kickoff]];
 const records=refs.map((r,i)=>[{id:r[1],sport:'nfl',gameId:r[0],kickoff,capturedAt:r[2],awayId:r[4],homeId:r[5],scriptTiers:{gameId:r[0],kickoff,tiers:[{legs:[]},{legs:[]},{legs:[]}],displayLadder:names.map((name,j)=>[name,String(j+10),'receptions',[4,0,Math.round(prob[j]*10000),0,1,1,1].map(n=>n.toString(36)).join('.')])}}]);
 const ev=fixtures.map((f,i)=>{const e=s+'-27JAN03'+f[0]+f[1];return {event_ticker:e,series_ticker:s,markets:names.map((name,j)=>({ticker:e+'-'+j,event_ticker:e,market_type:'binary',yes_sub_title:name+': 4+',open_time:'2026-12-30T00:00Z',close_time:kickoff,yes_ask_dollars:String(prices[j]),no_ask_dollars:'0.40',status:'active'}))}});
 const seen=[];const fetcher=async u=>{seen.push(u);if(u.includes('raw.githubusercontent.com'))return Response.json(records[u.includes('/101.json')?0:1]);return Response.json({events:ev})};
 const u='https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nfl',slate:JSON.stringify({fixtures,tiers:[[],[],[]],refs})});
 const html=await (await playerMarketCatalog(new Request(u),null,{cache:null,clock:()=>now,fetcher})).text();
 assert.equal(seen.filter(x=>x.includes('raw.githubusercontent.com')).length,2);assert.match(html,/Third Player/);assert.match(html,/Fourth Player/);assert.doesNotMatch(html,/First Player|Second Player|Fifth Player/);assert.equal((html.match(/class="name">Third Player/g)||[]).length,1);assert.equal((html.match(/class="ranked-card"/g)||[]).length,3);
});

test('authorized matchup ground-truth coverage counts exact observations before display filtering and deduplicates threshold rows',async()=>{
 const targets=[{id:'conservative',primary:[['First Player','receptions',4,'over'],['Second Player','receptions',3,'under']],alternatives:[]},{id:'moderate',primary:[['First Player','receptions',4,'over']],alternatives:[]},{id:'aggressive',primary:[['Third Player','receptions',5,'over']],alternatives:[]}],presentation=[[['11',.96,0],['22',.85,0]],[['11',.96,0]],[['33',.81,0]]];
 const bySeries=new Map([['KXNFLREC',{rows:[{label:'First Player: 4+',yes:98,no:null},{label:'Second Player: 3+',yes:null,no:80}],partial:false}]]);bySeries.source='Authorized market';
 const url='https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:new Date(kick).toISOString(),targets:JSON.stringify(targets),presentation:JSON.stringify(presentation)});
 const r=await playerMarketCatalog(new Request(url),null,{cache:null,clock:()=>kick-3600000,authorizedLoader:async()=>[bySeries]});
 const html=await r.text();assert.equal(r.status,200);assert.match(html,/3 athletes · 3 distinct forecast thresholds · 2 exact sides with an observed market quote/);assert.match(html,/1\/5 rows displayed/);assert.doesNotMatch(html,/class="name">First Player|class="name">Third Player/);
});

test('authorized independent thresholds allow repeated player/stat, rank model probability first, and report shortfalls',async()=>{
 const targets=[{id:'conservative',primary:[['First Player','receptions',2,'over'],['First Player','receptions',3,'over']],alternatives:[]},{id:'moderate',primary:[['First Player','receptions',4,'over']],alternatives:[]},{id:'aggressive',primary:[['First Player','receptions',6,'under']],alternatives:[]}],presentation=[[['11',.97,0],['11',.99,0]],[['11',.91,0]],[['11',.79,0]]];
 const groups=[['First Player','11','receptions',[5,1,8300,0,0,0,0].map(n=>n.toString(36)).join('.')]];
 const bySeries=new Map([['KXNFLREC',{rows:[{label:'First Player: 2+',yes:92,no:null},{label:'First Player: 3+',yes:98,no:null},{label:'First Player: 4+',yes:80,no:null},{label:'First Player: 5+',yes:null,no:70},{label:'First Player: 6+',yes:null,no:65}],partial:false}]]);bySeries.source='Authorized market';
 const url='https://example.org/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:new Date(kick).toISOString(),targets:JSON.stringify(targets),presentation:JSON.stringify(presentation),ladder:JSON.stringify(groups)});
 const html=await (await playerMarketCatalog(new Request(url),null,{cache:null,clock:()=>kick-3600000,authorizedLoader:async()=>[bySeries]})).text();
 assert.match(html,/2\/10 rows displayed/);assert.match(html,/1\/5 rows displayed/);assert.match(html,/1\/3 rows displayed/);
 assert.ok(html.indexOf('3+ receptions')<html.indexOf('2+ receptions'));assert.match(html,/Under 5 receptions/);assert.match(html,/below target \(1\)/);assert.match(html,/Under 6 receptions/);
});
