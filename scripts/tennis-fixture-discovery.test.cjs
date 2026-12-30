'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),D=require('./tennis-fixture-discovery.cjs');
const now=Date.parse('2026-12-07T05:00:00Z'),series='KXITFMATCH',ticker=series+'-TEST',event={series_ticker:series,event_ticker:ticker,title:'Player A vs Player B',category:'Sports'},m={id:'m1',category:'Sports',primary_event_tickers:[ticker],start_date:new Date(now+3600000).toISOString()};
test('only match events with unambiguous game-linked milestone dates qualify',()=>{
 const rows=D.normalize({events:[event],milestones:[m]},series,now);
 assert.equal(rows.length,1);assert.equal(rows[0].modelEligible,false);assert.equal(rows[0].tour,'ITF');assert.equal(rows[0].start,m.start_date);
 assert.equal(D.normalize({events:[event],milestones:[]},series,now).length,0);
 assert.equal(D.normalize({events:[event],milestones:[m,{...m,start_date:new Date(now+7200000).toISOString()}]},series,now).length,0);
 assert.equal(D.normalize({events:[{...event,title:'Tournament winner'}],milestones:[m]},series,now).length,0);
 assert.equal(D.normalize({events:[event],milestones:[{...m,primary_event_tickers:['OTHER']}]},series,now).length,0);
});
test('collection paginates, isolates failed providers and never marks coverage complete',async()=>{
 const fetcher=async url=>{const q=new URL(url).searchParams;if(q.get('series_ticker')!==series)return {ok:false,status:404};return {ok:true,json:async()=>({events:[event],milestones:[m],cursor:q.has('cursor')?'':'page2'})}};
 const result=await D.collect(fetcher,now);assert.equal(result.matches.length,1);assert.equal(result.health[series].pages,2);assert.equal(result.health.KXATPMATCH.state,'failed');assert.equal(result.coverageComplete,false);assert.equal(result.productionChanged,false);
});


test('discovery cards open the selected fixture and provide a return route without treating it as a model pick',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const start=html.indexOf('const tennisDiscoveryState='),end=html.indexOf('function tennisSportPage(){',start);
 assert.ok(start>=0&&end>start);
 const box={window:{CurrentscyGameCard:require('../dashboard/game-card.js')},Date,state:{page:'sport',sport:'tennis'},esc:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),render:()=>{},evidenceJSON:()=>Promise.resolve(null),tennisLatestJSON:()=>Promise.resolve(null)};
 vm.createContext(box);vm.runInContext(html.slice(start,end),box);
 const fixture={id:'KXITFMATCH-TEST',title:'Player A vs Player B',tour:'ITF',start:new Date(Date.now()+3600000).toISOString(),modelEligible:false};
 box.fixture=fixture;vm.runInContext('tennisDiscoveryState.data={observedAt:new Date().toISOString(),matches:[fixture]};tennisDiscoveryState.next=Infinity',box);
 const cards=vm.runInContext('tennisDiscoveryPanel([],Date.now())',box);
 assert.match(cards,/data-tennis-discovery="KXITFMATCH-TEST"/);assert.match(cards,/<button/);
 vm.runInContext('openTennisDiscovery(fixture.id)',box);
 assert.equal(box.state.page,'tennis-discovery');assert.equal(box.state.game,fixture.id);
 const details=vm.runInContext('tennisDiscoveryGamePage()',box);assert.match(details,/Player A/);assert.match(details,/Player B/);assert.match(details,/game-layout tennis-game compact-prediction/);assert.match(details,/Player comparison/);assert.match(details,/data-sport="tennis"/);assert.match(details,/No supported pick yet/);
 assert.ok(html.includes("state.page==='tennis-discovery'?tennisDiscoveryGamePage():gamePage()"));assert.ok(html.includes("openTennisDiscovery(b.dataset.tennisDiscovery)"));
});


test('full names must be unique event-specific participant labels',()=>{
 const e={event_ticker:'X',markets:[{event_ticker:'X',yes_sub_title:'Ryo Minakata'},{event_ticker:'X',yes_sub_title:'Daniil Savelev'},{event_ticker:'OTHER',yes_sub_title:'Other Minakata'}]};
 assert.deepEqual(D.fullNames(e,'Minakata vs Savelev'),['Ryo Minakata','Daniil Savelev']);
 assert.equal(D.fullNames({...e,markets:[...e.markets,{event_ticker:'X',yes_sub_title:'Other Minakata'}]},'Minakata vs Savelev'),null);
});
test('supplemental historical evidence requires unique full names and excludes recent or post-start results',()=>{
 const H=require('./tennis-discovery-history.cjs'),n=Date.parse('2026-12-07T05:00Z'),fixture={id:'f',tour:'ITF',modelEligible:false,start:new Date(n+3600000).toISOString(),playerNames:['Ryo Minakata','Daniil Savelev']};
 const row=(id,day,a='Ryo Minakata',aid='1')=>({match_id:id,date:day+'T10:00:00Z',genre:'atp',joueur1:a,joueur1_id:aid,joueur2:'Daniil Savelev',joueur2_id:'2',vainqueur_id:aid,score:'6-4 6-4',surface:'Hard'});
 const rows=[row('1','2026-12-01'),row('2','2026-12-02'),row('3','2026-12-06')];
 const h=H.historical(rows,[fixture],n);assert.equal(h.matched,1);assert.equal(h.profiles.f.players[0].historyCount,2);assert.equal(h.profiles.f.players[0].last20.w,2);assert.equal(h.profiles.f.modelEligible,false);
 assert.equal(H.historical([...rows,row('4','2026-11-20','Ryo Minakata','9')],[fixture],n).matched,0);
 assert.equal(H.historical(rows,[{...fixture,playerNames:['Minakata','Savelev']}],n).matched,0);
});

test('compact comparison shows recovered results and does not invent missing stats',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');const start=html.indexOf('function tennisDiscoveryHistoryPanel('),end=html.indexOf('function tennisDiscoveryGamePage(',start);
 const box={esc:String};vm.createContext(box);vm.runInContext(html.slice(start,end),box);
 const a={name:'Player A',historyCount:53,last5:[{won:true},{won:false}],last20:{w:13,n:20},surfaces:{Hard:{w:12,n:17}}},b={name:'Player B',historyCount:12,last5:[{won:false}],last20:{w:6,n:12},surfaces:{Hard:{w:5,n:10}}};box.profile={players:[a,b]};const result=vm.runInContext('tennisDiscoveryHistoryPanel(profile)',box);
 assert.match(result,/13\/20/);assert.match(result,/12\/17/);assert.match(result,/5\/10/);assert.match(result,/Tour singles rank/);assert.match(result,/not official player-ID verification/);
});

test('winner quote capture accepts only two active exact full-name pregame contracts',()=>{
 const names=['Alpha Player','Beta Player'],e={...event,title:'Alpha Player vs Beta Player',markets:names.map((name,i)=>({event_ticker:ticker,ticker:ticker+'-'+i,yes_sub_title:name,status:'active',yes_bid_dollars:i?.38:.58,yes_ask_dollars:i?.42:.62}))};
 const start=now+3600000,q=D.normalize({events:[e],milestones:[m]},series,now)[0].winnerMarket;
 assert.equal(q.quotes.length,2);assert.equal(q.quotes[0].mid,.6);assert.equal(q.observedAt,new Date(now).toISOString());
 assert.equal(D.winnerMarket(e,names,start,start),null);
 assert.equal(D.winnerMarket({...e,markets:[e.markets[0],{...e.markets[1],status:'settled'}]},names,start,now),null);
 assert.equal(D.winnerMarket({...e,markets:[{...e.markets[0],yes_bid_dollars:.1},e.markets[1]]},names,start,now),null);
 assert.equal(D.winnerMarket({...e,markets:[{...e.markets[0],yes_sub_title:'Different Player'},e.markets[1]]},names,start,now),null);
});
