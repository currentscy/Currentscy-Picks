import test from 'node:test';
import assert from 'node:assert/strict';
import {matchProbabilities,forecastSoccer,createPregameSnapshots} from './autoforecast.js';
const now=new Date('2026-12-04T15:00:00Z'),DAY=86400000;
const event=(id,date,h,a,hs,as,completed=true)=>({id:String(id),date:new Date(date).toISOString(),status:{type:{completed}},competitions:[{competitors:[{homeAway:'home',team:{id:String(h)},score:String(hs)},{homeAway:'away',team:{id:String(a)},score:String(as)}]}]});
const history=Array.from({length:40},(_,i)=>event(i,now.getTime()-(i+1)*DAY,i%2?1:2,i%2?3:4,2,1));
const future=event('999',now.getTime()+DAY,1,2,0,0,false);
test('Poisson normalized and symmetric',()=>{const p=matchProbabilities(1.4,1.4);assert.ok(Math.abs(p.homeWin+p.awayWin+p.draw-1)<1e-10);assert.ok(Math.abs(p.homeWin-p.awayWin)<1e-10)});
test('insufficient history and started games never forecast',()=>{assert.equal(forecastSoccer([],future,now),null);assert.equal(forecastSoccer(history,event('1',now.getTime()-DAY,1,2,0,0,false),now),null)});
test('forecasts have valid normalized probabilities',()=>{const p=forecastSoccer(history,future,now);assert.ok(p);assert.ok(p.homeXg>0&&p.awayXg>0);assert.ok(Math.abs(p.homeWin+p.awayWin+p.draw-1)<1e-10)});
test('single-day ESPN requests, immutable snapshots and no range parameters',async()=>{
 const seen=new Set(),urls=[];
 const db={prepare(){return {bind(id){return {async run(){if(seen.has(id))return {meta:{changes:0}};seen.add(id);return {meta:{changes:1}}}}}}}};
 const fetcher=async url=>{urls.push(url);const date=url.match(/dates=(\\d{8})/)?.[1];assert.match(url,/dates=\\d{8}&limit=500/);return {ok:true,json:async()=>({events:date>='20261204'?[future]:history})}};
 const args={fetcher,now,leagues:['soccer/esp.1']};
 assert.equal((await createPregameSnapshots({PREDICTIONS_DB:db},args)).created,1);
 assert.equal((await createPregameSnapshots({PREDICTIONS_DB:db},args)).created,0);
 assert.ok(urls.length>=64);
});
test('ESPN 400 errors identify league and date',async()=>{
 const db={prepare(){throw Error('should not write')}};
 const fetcher=async()=>({ok:false,status:400});
 const r=await createPregameSnapshots({PREDICTIONS_DB:db},{fetcher,now,leagues:['soccer/eng.1']});
 assert.equal(r.failedLeagues.length,1);
 assert.match(r.failedLeagues[0].error,/soccer\\/eng\\.1 dates=\\d{8} HTTP 400/);
});
