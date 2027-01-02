const test=require('node:test'),assert=require('node:assert/strict'),B=require('../ai-core/boxing.js'),C=require('./boxing-research.cjs'),fs=require('node:fs'),DAY=86400000,now=Date.parse('2026-12-28T12:00Z'),day=t=>new Date(t).toISOString().slice(0,10);
const p={id:'fx_test',date:day(now+2*DAY),start_time_utc:'18:00',a:{id:'fi_aa',name:'Alpha Boxer',best_price:999,win_chance:.999},b:{id:'fi_bb',name:'Beta Boxer'},rounds_scheduled:10};
const fighter=(id,name,winner=null)=>({fighter_id:id,full_name:name,winner});
const r={id:'rapid-match',date:p.date+'T18:00:00',status:'NOT_STARTED',fighters:{fighter_1:fighter('rb','Beta Boxer'),fighter_2:fighter('ra','Alpha Boxer')},scheduled_rounds:10,division:{name:'Lightweight'}};
const rawHistory=Array.from({length:10},(_,i)=>({id:'h'+i,date:day(now-(i+3)*DAY),status:'FINISHED',fighters:{fighter_1:fighter(i<5?'ra':'rb',i<5?'Alpha Boxer':'Beta Boxer',i<5),fighter_2:fighter('op'+i,'Other Boxer',i>=5)},results:{outcome:'KO',round:'4'},scheduled_rounds:10}));
const fixture=()=>B.fixtures([B.primary(p,now)],[B.rapid(r,now)],now)[0];
test('only exact uniquely cross-source confirmed fixture qualifies; market fields discarded and orientation matches',()=>{
 const f=fixture();assert.deepEqual(f.rapidIds,['ra','rb']);assert.equal(f.verified,true);
 assert.doesNotMatch(JSON.stringify(f),/best_price|win_chance|999/);
 assert.equal(B.fixtures([B.primary(p,now)],[B.rapid({...r,scheduled_rounds:8},now)],now).length,0);
 assert.equal(B.fixtures([B.primary(p,now)],[B.rapid(r,now),B.rapid({...r,id:'other'},now)],now).length,0);
 assert.equal(B.fixtures([B.primary({...p,start_time_utc:null},now)],[B.rapid(r,now)],now).length,0);
 assert.equal(B.primary({...p,kind:'exhibition'},now),null);
});
test('chronological exact-ID histories alone influence lean; insufficient data abstains and no probabilities are invented',()=>{
 const f=fixture(),rows=rawHistory.map(x=>B.rapid(x,now,true)),model=B.projection(f,rows,now);
 assert.equal(model.winner,0);assert.equal(model.calibrated,false);assert.equal(model.profiles[0].form.windows[5].w,5);
 assert.equal(model.methods.n,10);assert.equal(B.projection(f,rows.slice(0,5),now).winner,null);
 assert.equal(B.projection({...f,verified:false},rows,now),null);
 assert.equal(B.projection(f,rows.map(v=>({...v,day:p.date})),now).winner,null);
});
test('settlement demands both independent final results on exact IDs, day and winner; frozen forecasts unchanged',()=>{
 const f=fixture(),m=B.projection(f,rawHistory.map(x=>B.rapid(x,now,true)),now),after=f.start+3*DAY;
 const rr=B.rapid({...r,status:'FINISHED',fighters:{fighter_1:fighter('rb','Beta Boxer',false),fighter_2:fighter('ra','Alpha Boxer',true)},results:{outcome:'KO',round:5}},after,true);
 const pp=B.primary({...p,id:'bt_final',kind:'professional',status:'completed',outcome:'win',winner:{id:'fi_aa'}},after,true);
 assert.equal(B.settle([m],[pp],[rr],after)[0].status,'hit');
 assert.equal(B.settle([m],[{...pp,winner:1}],[rr],after).length,0);
 assert.equal(B.settle([m],[pp],[{...rr,day:day(after)}],after).length,0);
 assert.equal(B.settle([m],[],[rr],after).length,0);
});
test('collector stays within two primary and three Rapid calls per day, does not repeat same-day or exceed monthly allowance',async()=>{
 const calls=[],fake=async(url,opts)=>{calls.push(url);assert.equal(opts.redirect,'error');return {ok:true,status:200,json:async()=>({data:url.includes('fights/upcoming')?[p]:url.includes('schedule')?[r]:url.includes('fighter_id')?rawHistory:[]})}};
 const d=await C.collect({},now,{primary:'test',rapid:'test'},fake);assert.equal(d.fixtures.length,1);assert.equal(d.forecasts.length,1);assert.equal(calls.length,5);
 assert.equal(d.usage.rapid,3);assert.doesNotMatch(JSON.stringify(d),/best_price|win_chance|Authorization|RapidAPI-Key/);
 assert.equal(await C.collect(d,now,{primary:'test',rapid:'test'},fake),d);assert.equal(calls.length,5);
 const cap=await C.collect({usage:{month:'2026-12',rapid:75}},now,{primary:'test',rapid:'test'},fake);assert.equal(cap.status.rapidSchedule.status,'monthly-budget');assert.equal(calls.length,9);assert.equal(calls.filter(u=>u.includes('/bouts?fighter=')).length,2);
});
test('boxing is connected to actual page, shared collector and asset verification',()=>{
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/ai-core\/boxing\.js/);assert.match(html,/if\(id==='boxing'\)/);assert.match(html,/research-ledger\/boxing\/latest\.json/);assert.match(fs.readFileSync('.github/workflows/ufc-fighter-refresh.yml','utf8'),/node scripts\/boxing-research\.cjs/);assert.match(fs.readFileSync('scripts/phase5-live-site-check.cjs','utf8'),/ai-core\/boxing\.js/);
});
test('RapidAPI permission refusal is not polled every day; primary evidence continues and explicit retry is allowed',async()=>{
 const calls=[],fake=async(url)=>{calls.push(url);const restricted=url.includes('rapidapi');return {status:restricted?403:200,ok:!restricted,json:async()=>({data:[]})}};
 const first=await C.collect({},now,{primary:'test',rapid:'test'},fake);
 assert.equal(first.status.rapidSchedule.status,403);assert.equal(first.usage.rapid,1);
 const next=await C.collect(first,now+DAY,{primary:'test',rapid:'test'},fake);
 assert.equal(next.status.rapidSchedule.status,'permission-cooldown');assert.equal(next.status.rapidSchedule.lastHttpStatus,403);assert.equal(next.usage.rapid,1);assert.equal(calls.length,5);
 const retry=await C.collect(next,now+2*DAY,{primary:'test',rapid:'test',retryRapid:true},fake);
 assert.equal(retry.status.rapidSchedule.status,403);assert.equal(calls.length,8);
});

test('seven-day RapidAPI schedule preserves separate thirty-day primary feed and cached histories through a denial',async()=>{
 const calls=[],history=rawHistory.map(x=>B.rapid(x,now,true));
 const d=await C.collect({history},now,{primary:'test',rapid:'test'},async url=>{
  calls.push(url);return url.includes('rapidapi')?{status:403,ok:false}:{status:200,ok:true,json:async()=>({data:[]})};
 });
 assert.match(calls[0],/upcoming\?days=30&/);assert.match(calls[2],/schedule\?days=7&/);
 assert.equal(d.status.rapidSchedule.requestedDays,7);assert.deepEqual(d.history,history);
 assert.equal(d.fixtures.length,0);assert.equal(d.forecasts.length,0);
});
test('a pre-fight history lookup does not delay a pending result by a week',async()=>{
 const f=fixture(),forecast=B.projection(f,rawHistory.map(x=>B.rapid(x,now,true)),now),calls=[];
 const q=await C.collect({forecasts:[forecast],queried:{ra:new Date(now).toISOString(),rb:new Date(now).toISOString()}},f.start+DAY,{primary:'test',rapid:'test'},async url=>{
  calls.push(url);return {status:200,ok:true,json:async()=>({data:[]})};
 });
 assert.equal(calls.filter(u=>u.includes('fighter_id')).length,1);
 assert.deepEqual(q.forecasts,[forecast]);assert.equal(q.settlements.length,0);
});

test('verified amateur and Olympic results are level weighted without inventing opponent records or scores',()=>{
 const row=(i,kind,event,winner,fighter='fi_aa')=>({id:'bt_h'+i,date:day(now-(i+2)*DAY),kind,event,stage:'Final',a:{id:fighter,name:fighter==='fi_aa'?'Alpha Boxer':'Beta Boxer'},b:{id:'fi_op'+i,name:'Other Boxer'},status:'completed',outcome:'win',winner:{id:winner?fighter:'fi_op'+i},method:'PTS',result_check:{level:'confirmed'},best_price:99});
 const local=B.primaryHistory(row(1,'amateur','National Championships',true),now),world=B.primaryHistory(row(2,'amateur','World Amateur Championships',true),now),olympic=B.primaryHistory(row(3,'olympic','Olympic Games',true),now);
 assert.equal(local.level,'national-amateur');assert.equal(world.level,'world-amateur');assert.equal(olympic.level,'olympic');assert.doesNotMatch(JSON.stringify(world),/best_price/);
 assert.equal(B.primaryHistory({...row(4,'amateur','World Amateur Championships',true),result_check:{level:'single'}},now),null);
 assert.equal(B.primaryHistory({...row(4,'amateur','World Amateur Championships',true),method:'WO'},now),null);
 const h=[...Array.from({length:6},(_,i)=>row(i+10,'olympic','Olympic Games',true)),...Array.from({length:6},(_,i)=>row(i+30,'amateur','World Amateur Championships',false,'fi_bb'))].map(x=>B.primaryHistory(x,now)),f=B.primary(p,now),q=B.primaryProjection(f,h,now);
 assert.equal(q.winner,0);assert.equal(q.researchOnly,true);assert.equal(q.calibrated,false);assert.equal(q.profiles[0].professional,0);assert.equal(q.profiles[0].olympic,6);assert.equal(q.profiles[0].opposition.known,0);assert.equal(q.profiles[0].opposition.unknown,6);
 assert.equal(B.primaryProjection(f,h.slice(0,6),now).winner,null);
 const pro=Array.from({length:5},(_,i)=>B.primaryHistory(row(i+50,'professional','',true),now));assert.equal(B.weightedProfile([...h,...pro],'fi_aa',Date.parse(f.day+'T00:00Z'),now).amateur,0);assert.equal(B.weightedProfile([...h,...pro],'fi_aa',Date.parse(f.day+'T00:00Z'),now).olympic,0);
 const sample=[local,world,olympic],cut=Date.parse(f.day+'T00:00Z');assert.ok(B.weightedProfile([world],'fi_aa',cut,now).weight>B.weightedProfile([local],'fi_aa',cut,now).weight);
});
test('same-day primary-only fallback queries exact fighter history once and stops at provider refusal',async()=>{
 const calls=[],prior={usage:{day:day(now)},primarySchedule:[B.primary(p,now)],status:{}};
 const fake=async(url)=>{calls.push(url);return {status:403,ok:false}};
 const q=await C.collect(prior,now,{primary:'test'},fake);assert.equal(q.status.primaryHistory.status,403);assert.equal(calls.length,1);assert.match(calls[0],/\/bouts\?fighter=fi_aa/);
 assert.equal(await C.collect(q,now,{primary:'test'},fake),q);assert.equal(calls.length,1);
 assert.equal(q.primarySchedule.length,1);assert.equal(q.primaryAnalysis[0].winner,null);
});
test('boxing provider-listed bouts are visible from More and fight navigation',()=>{
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/sport-boxing/);assert.match(html,/Provider-listed schedule/);assert.match(html,/route:'boxingFight'/);assert.match(html,/nav\.outerHTML=sportNavigation\(state.sport\)/);assert.match(html,/return sportNavigation\('boxing'\)/);assert.match(html,/openBoxingFight\(target.dataset.boxingFight\)/);assert.match(html,/state.page==='boxing'\?boxingPage\(\):boxingFightPage\(\)/);
});
test('home groups Boxing exclusively in More, preserving the college and boxing links',()=>{
 const html=fs.readFileSync('index.html','utf8'),vm=require('node:vm');
 const home=html.slice(html.indexOf('function home(){'),html.indexOf("// Today's Top Picks"));
 const more=html.slice(html.indexOf('function morePage(){'),html.indexOf('function matchupTeams('));
 const ctx={sports:['nfl','nba','nhl','mlb','soccer','tennis','ufc','ncaa','ncaab'].map(id=>({id,name:id,color:'#000'})),leagueMark:()=>''};
 vm.createContext(ctx);vm.runInContext(home+'\n'+more,ctx);
 const listed=markup=>[...markup.matchAll(/data-sport="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(listed(ctx.home()),['nfl','nba','nhl','mlb','soccer','tennis','ufc']);
 assert.match(ctx.home(),/data-more/);assert.match(ctx.home(),/NCAA, CFB, CBB, Boxing/);
 assert.deepEqual(listed(ctx.morePage()),['ncaa','ncaab','boxing']);
 assert.match(ctx.morePage(),/Professional Boxing/);
});
test('shared sport navigation retains active major sports first, then NCAA and all remaining sports',()=>{
 const html=fs.readFileSync('index.html','utf8'),vm=require('node:vm'),src=html.slice(html.indexOf('function sportNavigation('),html.indexOf('function localDay('));
 const sports=['nfl','nba','soccer','tennis','nhl','mlb','ufc','ncaa','ncaab'].map(id=>({id,name:id}));
 const ctx={pacificDay:()=> '20261231',sports,navAvailability:{day:'20261231',ids:['nfl','nba','soccer']},scheduleCache:{},boxingState:{data:null},leagueMark:()=>'',esc:String};vm.createContext(ctx);vm.runInContext(src,ctx);
 const nav=ctx.sportNavigation('boxing',now);
 assert.deepEqual([...nav.matchAll(/data-sport="([^"]+)"/g)].map(x=>x[1]),['nfl','nba','soccer','ncaa','ncaab','tennis','nhl','mlb','ufc','boxing']);
 assert.match(nav,/data-sport="boxing" class="active" aria-current="page"/);
});

test('boxing method matchup compares format-matched attack and susceptibility without counting a shared fight twice',()=>{
 const rows=(n,prefix,method,won)=>Array.from({length:n},(_,i)=>({id:prefix+i,method,won,endRound:4}));
 const a={comparable:[...rows(5,'a','stoppage',true),...rows(2,'d','decision',false)]};
 const b={comparable:[...rows(5,'b','stoppage',false),...rows(2,'e','decision',true)]};
 const q=B.methodMatchup([a,b]);assert.ok(q.edge>0&&q.weight<.2);
 assert.equal(B.methodMatchup([a,{comparable:a.comparable}]),null);
 const swapped=B.methodMatchup([b,a]);assert.ok(Math.abs(q.edge+swapped.edge)<1e-10);
 const model=B.projection(fixture(),rawHistory.map(x=>B.rapid(x,now,true)),now);assert.ok(model.methodMatchup.edge>0);assert.equal(model.calibrated,false);
});
