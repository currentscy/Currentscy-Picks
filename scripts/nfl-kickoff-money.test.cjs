const test=require('node:test'), assert=require('node:assert/strict');
const M=require('../dashboard/nfl-kickoff-money.js'), K=require('../dashboard/nfl-kickoff.js');
const {sportsOnly}=require('../dashboard/market-access.js');
const fs=require('node:fs'), path=require('node:path');
const at=1796692500;
const g1=['10',2026,at,'DAL','SEA',22,26,3,0,1,0,0,7,7];
const g2=['11',2026,at+86400,'SEA','DAL',10,7,-3,0,1,0,0,7,7];
const g3=['12',2026,at+172800,'CLE','SEA',24,21,4,0,1,0,0,7,7];
const rows=K.decode({version:1,games:[g1,g2,g3],picks:{'10':1,'11':-1,'12':1}});
const data={version:1,results:{
  '10':{game:g1.slice(2,8),spread:[3,-1,1,1,1,1],moneyline:[-2,3,-1,null,null,1]},
  '11':{game:g2.slice(2,8),spread:[4,2,1,-1,-1,0]},
  '12':{game:g3.slice(2,8),spread:[-2,-4,0,null,null,-1]}}};

test('only exact results enter the filtered team, money and ticket comparisons',()=>{
  const map=M.inputs(sportsOnly(data),rows);
  assert.equal(map.size,3);
  const s=M.compare(rows,map,'spread',60);
  assert.deepEqual([s.n,s.forMoney.won,s.forMoney.n,s.againstMoney.n,s.againstMoney.tied],[3,1,1,1,1]);
  assert.equal(s.conflict.won,1);
  assert.equal(s.majority.won,2);
  assert.equal(s.agree.won,1);
  assert.equal(s.disagree.n,2);
  assert.equal(s.gained.tied,1);
  assert.equal(M.compare(rows,map,'moneyline',60).n,1);
  const away=M.compare(rows,map,'spread',70,'DAL');
  assert.deepEqual([away.n,away.forMoney.tied,away.againstMoney.lost],[2,1,1]);
  assert.equal(M.compare(rows,map,'spread',90).majority.n,0);
  assert.equal(M.compare(rows,map,'moneyline',51,'DAL').forMoney.lost,1);
  assert.equal(M.compare(rows,map,'spread',70).forBets.n,0);
  assert.equal(M.compare(rows,map,'spread',70).reverse.n,0);
  const match=K.groups(rows,{window:'Monday night',team:'SEA'}).selected;
  assert.equal(M.compare(match,map,'spread',70,'SEA').n,1);
});

test('missing, malformed, regraded and mismatched data stay unavailable',()=>{
  for (const sample of [null,{}, {version:1,results:{'10':{...data.results[10],game:g2.slice(2,8)}}},
    {version:1,results:{'10':{game:g1.slice(2,8),spread:[6,1,1,1,1,1],moneyline:[1,1,1,1,null,-1]}}}])
    assert.equal(M.inputs(sample,rows).size,0);
  assert.deepEqual([0,10,20,30,40,49,50,51,60,70,80,90,100].map(M.band),[-5,-5,-4,-3,-2,-1,0,1,2,3,4,5,5]);
});

test('individual percentages require both team identities and a fresh pregame snapshot',()=>{
  const game=rows[0], live={version:1,status:'connected',games:{'10':{game:g1.slice(2,5),asOf:at-7300,spread:[61,42,1]}}};
  assert.equal(M.live(live,game,'spread',at-7200).money,61);
  for(const t of [at-8000,at-100,at,at+100]) assert.equal(M.live(live,game,'spread',t),null);
  assert.equal(M.live(live,{...game,home:'BAL'},'spread',at-7200),null);
  assert.equal(M.live(live,game,'moneyline',at-7200),null);
  assert.equal(M.identity({id:'11',date:'wrong'}),null);
});

test('personal entries are opt-in, separated by bet type, timestamped and frozen at kickoff',()=>{
  const g=rows[0], current=Date.now, prev=Object.getOwnPropertyDescriptor(global,'localStorage');
  let t=at-50, store={};
  try{
    Date.now=()=>1000*t;
    Object.defineProperty(global,'localStorage',{configurable:true,value:{
      getItem:k=>store[k],setItem:(k,v)=>{store[k]=v}
    }});
    assert.equal(M.save(g,'spread',{money:72,tickets:44,line:3}),true);
    t++;
    assert.equal(M.save(g,'spread',{money:102,tickets:44,line:3}),false);
    assert.equal(M.save(g,'moneyline',{money:60,tickets:49,line:null}),true);
    assert.equal(M.save(g,'spread',{money:70,tickets:45,line:3.5}),true);
    assert.equal(M.notes(M.read(),rows,t).size,0);
    t=at;
    assert.equal(M.save(g,'spread',{money:11,tickets:1,line:1}),false);
    assert.equal(M.save(g,'spread',null),false);
    const settled=M.notes(M.read(),rows,at+1);
    assert.deepEqual(settled.get('10').spread,[3,-1,1,-1,1,1]);
    assert.deepEqual(settled.get('10').moneyline,[2,-1,1,null,null,1]);
    assert.equal(M.notes(M.read(),[{...g,start:at+1}],at+60).size,0);
  }finally{
    Date.now=current;
    if(prev)Object.defineProperty(global,'localStorage',prev);else delete global.localStorage;
  }
});

test('neither model nor archive reads local notes or provider data, and no key reaches the page',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  for(const f of ['scripts/daily-winners.cjs','dashboard/nfl-winner-evidence.js','dashboard/matchup-parlays.js','scripts/nfl-kickoff-picks.cjs'])
    assert.doesNotMatch(read(f),/CurrentscyNFLMoney|money-now|money-trends|nfl-kickoff-money|nfl_propline/);
  for(const f of ['index.html','dashboard/nfl-kickoff-ui.js','dashboard/nfl-kickoff-money.js'])
    assert.doesNotMatch(read(f),/PROPLINE_API_KEY|api\.prop-line\.com|handle_pct|dk_event_id/);
  assert.doesNotMatch(read('dashboard/nfl-kickoff-money.js'),/fetch\(|sendBeacon|XMLHttpRequest/);
  const live=JSON.parse(read('research-ledger/nfl/money-now.json'));
  assert.deepEqual(live,{version:1,status:'inactive',games:{}});
});

test('automatic provider health distinguishes inactive, idle, stale deploy and unavailable',()=>{
  const summary={version:1,coverage:{attempted:1},checked:'2026-12-07',generatedAt:new Date((at-60)*1000).toISOString()};
  assert.match(M.feedStatus({status:'inactive'},null,at),/inactive/);
  assert.match(M.feedStatus({status:'inactive'},summary,at),/Historical provider check succeeded/);
  assert.match(M.feedStatus({status:'idle'},summary,at,at+100),/No eligible/);
  assert.match(M.feedStatus({status:'connected'},summary,at,at+260000),/72 hours/);
  assert.match(M.feedStatus({status:'unavailable'},summary,at),/temporarily unavailable/);
  assert.match(M.feedStatus({status:'inactive'},summary,at+172801),/inactive/);
});
