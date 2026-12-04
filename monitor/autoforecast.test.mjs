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
test('first forecast immutable, subsequent runs do not replace',async()=>{
 const seen=new Set(),db={prepare(){return {bind(id){return {async run(){if(seen.has(id))return {meta:{changes:0}};seen.add(id);return {meta:{changes:1}}}}}}}};
 const fetcher=async url=>({ok:true,json:async()=>({events:url.includes('20261204-20261207')?[future]:history})});
 const args={fetcher,now,leagues:['soccer/esp.1']};
 assert.equal((await createPregameSnapshots({PREDICTIONS_DB:db},args)).created,1);
 assert.equal((await createPregameSnapshots({PREDICTIONS_DB:db},args)).created,0);
});
