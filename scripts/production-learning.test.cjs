const test=require('node:test'),assert=require('node:assert/strict'),M=require('../ai-core/production-learning.js'),L=require('./production-learning.cjs');
const now=Date.parse('2026-12-05T18:00Z'),x={as:100,aa:90,hs:91,ha:100,venueA:0,venueH:0,restA:0,strengthA:0,strengthH:0,scale:12},g={id:'g',date:'2026-12-05T20:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'b',displayName:'B'}}]},base=M.predict(x),p={...base,winner:'A',reason:'baseline'};
test('exact production score and default unchanged when policy missing',()=>{assert.equal(base.awayScore,100);assert.equal(base.homeScore,91);const r=M.apply('nba',g,p,x,null,now);assert.equal(r.winner,p.winner);assert.equal(r.rankScore,p.rankScore);assert.equal(r.productionLearning.chosen,'baseline');assert.equal(M.apply('nfl',g,p,x,null,now),p)});
test('mismatched baseline and poststart cannot become learning traces',()=>{assert.equal(M.apply('nba',g,{...p,winner:'B'},x,null,now).productionLearning,undefined);assert.equal(M.apply('nba',g,p,x,null,Date.parse(g.date)),p)});
const DAY=86400000,rows=Array.from({length:150},(_,i)=>({id:String(i),kickoff:now-(200-i)*DAY,captured:now-(200-i)*DAY-3600000,observed:now-(200-i)*DAY+3600000,baselineHit:i%4!==0,candidateHit:true,changed:i%4===0,activationId:null}));
test('100/50 genuinely prospective and first holdout frozen; insufficient data stays hold',()=>{assert.equal(L.nextState('nba',null,rows.slice(0,149),now).state,'hold');const v=L.validate(rows);assert.equal(v.train,100);assert.equal(v.holdout,50);assert.ok(v.eligible);assert.deepEqual(L.validate([...rows,{...rows.at(-1),id:'extra',kickoff:now-DAY,captured:now-DAY-3600000,observed:now-DAY+3600000}]).holdoutIds,v.holdoutIds)});
test('activation requires exact validated policy, fresh manifest and bounded weight',()=>{const a=L.nextState('nba',null,rows,now),config={schemaVersion:1,adapter:M.VERSION,generatedAt:new Date(now).toISOString(),scopes:{nba:a}};assert.equal(a.state,'active');assert.ok(M.activation(config,'nba',now));assert.equal(M.activation(config,'nba',now+49*3600000),null);assert.equal(M.activation({...config,scopes:{nba:{...a,multiplier:1.1}}},'nba',now),null);assert.equal(M.apply('nba',g,p,x,config,now).productionLearning.chosen,'candidate')});
test('live rollback latches and does not automatically repromote',()=>{const a=L.nextState('nba',null,rows,now),after=Array.from({length:50},(_,i)=>({id:'post'+i,kickoff:now+(i+1)*DAY,captured:now+(i+1)*DAY-3600000,observed:now+(i+1)*DAY+3600000,baselineHit:true,candidateHit:i>=3,activationId:a.activationId})),next=L.nextState('nba',a,[...rows,...after],now+51*DAY);assert.equal(next.state,'rolled_back');assert.equal(L.nextState('nba',next,rows,now+52*DAY).state,'rolled_back')});
test('settlement joins exact production inputs, rejects fake score or wrong identity',()=>{const out=M.apply('nba',g,p,x,null,now),record={id:'p',scope:'nba',kind:'matchup',gameId:'g',kickoff:g.date,capturedAt:new Date(now).toISOString(),modelVersion:M.BASE_VERSION,winnerId:'a',sides:[{id:'a',side:'away'},{id:'b',side:'home'}],productionLearning:out.productionLearning,rankScore:out.rankScore,projected:{a:out.awayScore,b:out.homeScore}},r={id:'p',status:'hit',actualWinnerId:'a',actual:{a:100,b:91},source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',observedAt:'2026-12-05T23:00Z'},later=now+6*3600000;assert.ok(L.grade(record,r,later));assert.equal(L.grade({...record,projected:{a:99,b:91}},r,later),null);assert.equal(L.grade(record,{...r,id:'wrong'},later),null)});

test('shared publisher preserves all six legacy report outputs and reads each archive file once',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),A=require('./pick-audit.cjs'),P=require('./publish-production-learning.cjs');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cp-policy-')),auditRoot=path.join(tmp,'audit'),dir=path.join(tmp,'stabilization');
 try{
  for(const s of ['nba','nfl','ncaa','soccer-eng.1','tennis','ufc']){
   A.write(path.join(auditRoot,'predictions',s,'a.json'),[{id:s+'-p',scope:s,capturedAt:'2026-12-01T00:00Z',kind:'matchup'}]);
   A.write(path.join(auditRoot,'results',s,'a.json'),{id:s+'-p'});
  }
  A.write(path.join(dir,'nfl-weeks.json'),[]);A.write(path.join(dir,'selection-captures','empty.json'),[]);
  const scan=p=>fs.existsSync(p)?fs.readdirSync(p,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(p,x.name)):x.name.endsWith('.json')?A.read(path.join(p,x.name),[]):[]):[];
  const all=k=>scan(path.join(auditRoot,k)),only=(k,ss)=>ss.flatMap(s=>scan(path.join(auditRoot,k,s))),soccer=require('../ai-core/soccer-production-learning.js').leagues.map(k=>'soccer-'+k);
  const expected={
   production:L.evaluate(all('predictions').filter(Boolean),all('results').filter(Boolean),null,now),
   nfl:require('./nfl-production-learning.cjs').report(all('predictions'),all('results'),[],null,now),
   ncaa:require('./ncaa-production-learning.cjs').report(only('predictions',['ncaa']),only('results',['ncaa']),null,now),
   soccer:require('./soccer-production-learning.cjs').report(only('predictions',soccer),only('results',soccer),null,now),
   individual:require('./individual-production-learning.cjs').report(only('predictions',['tennis','ufc']),only('results',['tennis','ufc']),null,now),
   selection:require('./selection-learning.cjs').report([],all('predictions').filter(Boolean),all('results').filter(Boolean),now,null)
  };
  // New independent context reports must retain parity with direct standalone evaluation.
  expected.soccer.context=require('../ai-core/soccer-context.js').report(only('predictions',soccer),only('results',soccer),null,now);
  expected.individual.ufcFactors=require('../ai-core/ufc-factor-learning.js').report(only('predictions',['tennis','ufc']),only('results',['tennis','ufc']),null,now);
  const reads=new Map(),opts={auditRoot,dir,clock:()=>now,log:()=>{},read:(p,d)=>{reads.set(p,(reads.get(p)||0)+1);return A.read(p,d)}};
  const actual=P.publish(P.scopes,opts);assert.deepEqual(actual,expected);
  for(const [p,n] of reads)if(p.startsWith(auditRoot+path.sep))assert.equal(n,1,p);
  assert.equal([...reads.keys()].filter(p=>p.startsWith(auditRoot+path.sep)).length,12);
  for(const [s,file] of Object.entries({production:'production-policy.json',nfl:'nfl-policy.json',ncaa:'ncaa-policy.json',soccer:'soccer-policy.json',individual:'individual-policy.json',selection:'selection-report.json'}))assert.deepEqual(A.read(path.join(dir,file),null),expected[s]);
  assert.deepEqual(Object.keys(P.publish(['ncaa'],opts)),['ncaa']);assert.throws(()=>P.publish(['unknown'],opts));
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
