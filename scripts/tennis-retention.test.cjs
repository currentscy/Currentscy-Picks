const test=require('node:test'),assert=require('node:assert/strict'),R=require('./tennis-retention.cjs');
const now=Date.parse('2026-12-14T00:00:00Z'),row=(id,completed,stamp=now-1)=>({id,stamp,completed,ids:['101','102'],names:['Alpha Player','Beta Player'],winner:completed?0:null,stats:[{aces:8},{aces:5}]});
test('keep only prediction proofs and future fixtures, strip all raw stats',()=>{const a=Array.from({length:1000},(_,i)=>row('match'+i,true));a.push(row('saved',true),row('future',false,now+86400000),row('expired',false));const v=R.compact(a,['saved'],now);assert.deepEqual(v.map(x=>x.id),['future','saved']);assert.ok(v.every(x=>JSON.stringify(x.stats)==='[{},{}]'))});
test('caps apply separately',()=>{const a=Array.from({length:400},(_,i)=>row('f'+i,false,now+1000+i));const b=Array.from({length:400},(_,i)=>row('p'+i,true,now-1000-i));assert.equal(R.compact([...a,...b],b.map(x=>x.id),now).length,256)});
test('settled forecast proof requires matching identity and pregame capture',()=>{const f={forecastId:'x',matchId:'m',asOf:new Date(now-2000).toISOString(),target:{stamp:now-1000,ids:['101','102'],names:['Alpha Player','Beta Player']}},o={forecastId:'x',matchId:'m',stamp:now-1000,observedAt:new Date(now).toISOString(),ids:['102','101'],actualWinner:'101',exceptional:false};assert.equal(R.outcomeRows([o],[f],now)[0].winner,1);assert.equal(R.outcomeRows([{...o,stamp:now}],[f],now).length,0)});

test('only unchanged descriptive summaries skip writes with a bounded freshness heartbeat',()=>{
 const a={observedAt:new Date(now).toISOString(),rows:[],linked:5},b={...a,observedAt:new Date(now+3600000).toISOString()};
 assert.equal(R.unchangedSummary('supplement-atp.json',a,b),true);assert.equal(R.unchangedSummary('working-evidence-summary.json',a,b),true);assert.equal(R.unchangedSummary('supplement-wta.json',a,{...b,linked:6}),false);
 assert.equal(R.unchangedSummary('supplement-atp.json',a,{...b,observedAt:new Date(now+6*3600000).toISOString()}),false);
 for(const p of ['health.json','forecasts.json','outcomes.json','market-comparison.json','daily-top-v3.json','evaluation.json'])assert.equal(R.unchangedSummary(p,a,b),false);
});

test('publisher suppresses unchanged descriptive snapshots but preserves evidence and policy cleanup',()=>{
 const {spawnSync}=require('node:child_process');
 const code=`import importlib.util,json
s=importlib.util.spec_from_file_location("publisher","scripts/publish-research-ledger.py")
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
a={"observedAt":"2026-12-15T00:00:00Z","retention":"summary-only","rows":[],"linked":5}
b={**a,"observedAt":"2026-12-15T01:00:00Z"}
enc=lambda x:json.dumps(x).encode()
p="tennis/supplement-atp.json"
assert m.reconcile(p,enc(b),enc(a))[1]=="unchanged-tennis-summary"
assert m.reconcile(p,enc({**b,"linked":6}),enc(a))[1]!="unchanged-tennis-summary"
assert m.reconcile(p,enc({**b,"observedAt":"2026-12-15T06:00:00Z"}),enc(a))[1]!="unchanged-tennis-summary"
assert m.reconcile("tennis/health.json",enc(b),enc(a))[1]!="unchanged-tennis-summary"
assert m.reconcile(p,enc(b),enc({**a,"rows":[{"id":"legacy"}]}))[1]!="unchanged-tennis-summary"
`;
 const q=spawnSync('python3',['-B','-c',code],{encoding:'utf8'});assert.equal(q.status,0,q.stderr||String(q.error||''));
});
test('workflow skips complete test-only push but fails open on incomplete or production changes',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
 const yaml=fs.readFileSync('.github/workflows/tennis-research.yml','utf8'),script=yaml.split("python - <<'PY' >> \"$GITHUB_OUTPUT\"\n")[1]?.split('\n          PY')[0]?.split('\n').map(s=>s.slice(10)).join('\n');
 assert.ok(script);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tennis-scope-')),event=path.join(dir,'event.json');
 const run=(kind,payload)=>{fs.writeFileSync(event,JSON.stringify(payload));const q=spawnSync('python3',['-B','-c',script],{encoding:'utf8',env:{...process.env,GITHUB_EVENT_PATH:event,GITHUB_EVENT_NAME:kind}});assert.equal(q.status,0,q.stderr);return q.stdout};
 try{
  const testCommit={added:[],modified:['ai-core/tennis.test.cjs'],removed:[]};
  assert.match(run('push',{size:1,commits:[testCommit]}),/collect=false\nrun_tests=true/);
  assert.match(run('push',{size:2,commits:[testCommit]}),/collect=true/);
  assert.match(run('push',{size:1,commits:[{...testCommit,modified:['ai-core/tennis.js']}]}),/collect=true/);
  assert.match(run('workflow_dispatch',{}),/collect=true/);
  const slots=['0 7 * * *','0 8 * * *'].map(schedule=>run('schedule',{schedule}));assert.equal(slots.filter(x=>x.includes('collect=true')).length,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
