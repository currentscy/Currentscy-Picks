import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker/index.js';
import summary from '../scripts/performance-snapshot.cjs';
import writer from '../scripts/store-performance.cjs';
const token='r'.repeat(48), write='w'.repeat(48), url='https://example.org/api/v1/performance/summary';
const req=(query='',auth=token,method='GET')=>new Request(url+query,{method,headers:{Authorization:'Bearer '+auth}});
const now=Date.parse('2026-12-24T09:00Z'),day=86400000,iso=t=>new Date(t).toISOString();
const p={id:'one',game:'game-one',scope:'nba',kind:'top',winnerId:'x',key:'v1',captured:now-2*day,kickoff:now-day,x:.91,raw:null};
const hit={...p,regulationVerified:true,observed:now-100,y:1};
const args={evaluation:{uniquePreds:[p],rows:[hit]},results:[],captures:[],boards:[],grades:[],now};
test('first pregame decision only, separate windows, late or unconfirmed outcomes excluded',()=>{
 const other={...p,id:'two',game:'game-two',captured:now-10*day,kickoff:now-9*day};
 const evaluation={uniquePreds:[p,{...p,id:'new',captured:p.captured+1},other],rows:[hit,{...other,y:0,observed:now-10,regulationVerified:true}]};
 const out=summary.aggregate({...args,evaluation});
 assert.equal(out.integrity.repeated,1);
 assert.equal(out.windows[7].picks[0].n,1);assert.equal(out.windows[30].picks[0].rate,.5);
 assert.equal(out.windows[90].confidence.length,0);
 assert.equal(out.windows.lifetime.roi,null);
 const invalid=summary.aggregate({...args,evaluation:{uniquePreds:[p],rows:[{...hit,regulationVerified:false}]}});
 assert.equal(invalid.windows[7].picks[0].unresolved,1);
 assert.equal(invalid.windows[7].picks[0].rate,null);
 const conflict=summary.aggregate({...args,evaluation:{uniquePreds:[p],rows:[hit,{...hit,y:0}]}});
 assert.equal(conflict.windows[7].picks[0].n,0);
});
test('confidence uses exact pregame records and ignores shadow confidence',()=>{
 const c={predictionId:p.id,policyId:'v',activationId:'v',key:p.key,game:p.game,winnerId:p.winnerId,
  originalCapturedAt:iso(p.captured),capturedAt:iso(p.captured+1),kickoff:iso(p.kickoff),rankScore:p.x,probability:.62,mode:'active-display'};
 const bins=x=>summary.aggregate({...args,captures:[x]}).windows[7].confidence;
 assert.equal(bins(c)[0].brier,.1444);assert.equal(bins(c)[0].predicted,.62);
 for(const patch of [{mode:'shadow'},{capturedAt:c.kickoff},{winnerId:'wrong'},{game:'bad'}])
  assert.equal(bins({...c,...patch}).length,0);
});
test('read scope isolated before any lookup or response cache access',async()=>{
 let calls=0;
 const env={PERFORMANCE_READ_TOKEN:token,PREDICTIONS_WRITE_TOKEN:write,PREDICTIONS_DB:{prepare(){calls++;throw Error('internal');}}};
 for(const auth of ['',write,'a'.repeat(48)])assert.equal((await worker.fetch(req('',auth),env)).status,401);
 assert.equal((await worker.fetch(req(),{...env,PERFORMANCE_READ_TOKEN:write})).status,401);
 for(const query of ['?window=20','?window=7&window=7','?token=secret'])assert.equal((await worker.fetch(req(query),env)).status,400);
 assert.equal((await worker.fetch(req('',token,'POST'),env)).status,405);
 assert.equal(calls,0);
 const failed=await worker.fetch(req(),env);assert.equal(failed.status,503);assert.doesNotMatch(await failed.text(),/internal/);
 assert.equal((await worker.fetch(req(),env)).status,503);assert.equal(calls,1);
});
test('SQLite snapshot is idempotent, rejects older versions and only exposes aggregate fields',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('performance.sql',import.meta.url),'utf8'));
 const put=s=>{const {sql,params}=writer.statement(s);return db.prepare(sql).run(...params).changes};
 const sample=summary.aggregate(args);
 sample.windows[30].picks[0].privateField='sensitive';
 assert.equal(put(sample),4);assert.equal(put(sample),0);
 const earlier=summary.aggregate({...args,now:now-10});assert.equal(put(earlier),0);
 let reads=0;
 const env={PERFORMANCE_READ_TOKEN:token,PREDICTIONS_DB:{prepare(sql){
   reads++;assert.match(sql,/^SELECT as_of,summary FROM performance_summary_v1 WHERE period=\? LIMIT 1$/);
   return {bind:k=>({first:async()=>db.prepare(sql).get(k)})};
 }}};
 const res=await worker.fetch(req(),env);assert.equal(res.status,200);
 assert.equal(res.headers.get('Cache-Control'),'private, no-store');
 const body=await res.json();assert.equal(body.picks[0].hits,1);
 assert.doesNotMatch(JSON.stringify(body),/sensitive|game-one|winnerId|privateField/);
 assert.equal((await worker.fetch(req(),env)).status,200);
 assert.equal((await worker.fetch(req('','a'.repeat(48)),env)).status,401);assert.equal(reads,1);
 for(let i=0;i<58;i++)await worker.fetch(req(),env);
 assert.equal((await worker.fetch(req(),env)).status,429);assert.equal(reads,1);
 db.close();
});
test('market endpoints remain disabled at the production entry point',async()=>{
 for(const p of ['/api/kalshi/markets','/basketball-markets','/nfl-player-markets'])
  assert.equal((await worker.fetch(new Request('https://example.org'+p),{})).status,410);
});
