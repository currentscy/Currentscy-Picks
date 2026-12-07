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
