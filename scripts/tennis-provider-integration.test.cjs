const test=require('node:test'),assert=require('node:assert/strict'),P=require('./tennis-provider-integration.cjs'),{providers}=require('../ai-core/tennis-provider-registry.js');
const now=Date.parse('2026-12-11T12:00Z'),start=new Date(now+3600000).toISOString(),fixture={id:'tennis/atp:1',stamp:Date.parse(start),names:['Alpha Player','Beta Player'],completed:false},f={id:'KXATPMATCH-X',start,playerNames:['Beta Player','Alpha Player'],tour:'ATP',sourceURL:'https://external-api.kalshi.com/trade-api/v2/events/KXATPMATCH-X'},discovery={observedAt:new Date(now-1000).toISOString(),matches:[f]};
test('registry order and license gate',()=>{assert.deepEqual(providers.map(p=>p.id),['espn','tennisdataset','sackmann','kalshi','api-tennis']);assert.equal(P.sackmann().status,'rights-gated')});
test('ESPN coverage reports actual observed data',()=>{const q=P.espn({atp:{dailyOK:true,successfulRanges:1,rankingCount:150},wta:{dailyOK:true,successfulRanges:1,rankingCount:150}},[fixture],now);assert.equal(q.status,'connected');assert.equal(q.tours.atp.upcoming,1);assert.equal(q.tours.wta.upcoming,0)});
test('sample parsing and research excludes missing Elo, future rows and conflicts',()=>{const rows=P.csv('match_id,tour,match_date,winner_id,loser_id,outcome,surface,winner_elo_pre,loser_elo_pre,winner_surface_elo_pre,loser_surface_elo_pre\n1,ATP,2026-12-01,a,b,COMPLETED,Hard,1600,1500,1550,1500\n2,ATP,2026-12-02,a,b,COMPLETED,Hard,,1500,1550,1500\n3,ATP,2026-12-12,a,b,COMPLETED,Hard,1600,1500,1550,1500\n');const q=P.sampleReport(rows,now);assert.equal(q.usable,2);assert.equal(q.groups.atp.n,1);assert.equal(q.groups.atp.overallHits,1);assert.equal(q.productionChanged,false);assert.equal(q.raw,undefined);assert.equal(P.sampleReport([...rows,{...rows[0],winner_elo_pre:'1400'}],now).conflicts,1)});
test('Kalshi requires fresh exact pair, tour, time and unique fixture',()=>{assert.equal(P.kalshi(discovery,[fixture],now).matched.length,1);assert.equal(P.kalshi(discovery,[fixture,{...fixture,id:'tennis/atp:2'}],now).matched.length,0);assert.equal(P.kalshi({...discovery,matches:[{...f,tour:'WTA'}]},[fixture],now).matched.length,0);assert.equal(P.kalshi(discovery,[fixture],now+7*3600000).matched.length,0);assert.equal(P.kalshi(discovery,[{...fixture,stamp:fixture.stamp+3*3600000}],now).matched.length,0)});


const sourceMatch={event_key:42,event_date:'2026-12-07',event_time:'15:00',event_first_player:'A. Player',event_second_player:'B. Rival',first_player_key:100,second_player_key:101,event_final_result:'2 - 0',event_winner:'First Player',event_status:'Finished',event_type_type:'Atp Singles',scores:[{score_set:'1',score_first:'6',score_second:'4'},{score_set:'2',score_first:'6',score_second:'2'}],statistics:[{player_key:100,stat_period:'match',stat_name:'1st serve points won',stat_won:20,stat_total:30,stat_value:'67%'},{player_key:100,stat_period:'match',stat_name:'break points converted',stat_won:0,stat_total:4,stat_value:'0%'},{player_key:101,stat_period:'match',stat_name:'2nd serve points won',stat_won:0,stat_total:0,stat_value:'0%'},{player_key:101,stat_period:'match',stat_name:'1st serve points won',stat_value:'60%'}]};
const primaryMatch=()=>({id:'tennis/atp:42',ids:['espn-1','espn-2'],names:['Alpha Player','Beta Rival'],stamp:Date.parse('2026-12-07T15:00Z'),winner:0,sets:[[6,6],[4,2]],stats:[{},{}],completed:true});
test('API-Tennis uses only uniquely matched completed-set and player evidence; genuine zero remains zero',()=>{
 const rows=P.apiTennisRows({success:1,result:[sourceMatch]},now);assert.equal(rows.length,1);assert.equal(rows[0].stats[0].breakConvert,0);assert.equal(rows[0].stats[1].secondServe,undefined);
 const primary=primaryMatch(),r=P.applyApiTennis([primary],{rows},now);assert.equal(r.filled,1);assert.equal(primary.stats[0].firstServe,2/3);assert.equal(primary.stats[0].breakConvert,0);assert.equal(primary.stats[1].firstServe,0.6);
 const swapped=primaryMatch();swapped.names.reverse();swapped.ids.reverse();swapped.sets.reverse();swapped.winner=1;P.applyApiTennis([swapped],{rows},now);assert.equal(swapped.stats[1].breakConvert,0);
 const ambiguous=primaryMatch();assert.equal(P.applyApiTennis([ambiguous,{...primaryMatch(),id:'tennis/atp:43'}],{rows},now).filled,0);
 const conflict=primaryMatch();conflict.stats[0].firstServe=.2;assert.equal(P.applyApiTennis([conflict],{rows},now).filled,0);
 assert.equal(P.apiTennisRows({success:1,result:[{...sourceMatch,event_status:'Retired'}]},now).length,0);
});
test('API-Tennis sends one batch and reuses compact evidence without fetching odds',async()=>{
 let n=0;const fetcher=async url=>{n++;const u=new URL(url);assert.equal(u.searchParams.get('method'),'get_fixtures');return {ok:true,status:200,text:async()=>JSON.stringify({success:1,result:[sourceMatch]})}};
 const first=await P.apiTennis('test-only',null,now,fetcher);assert.equal(first.status,'retrieved');assert.equal(first.requests,1);assert.equal(first.rows.length,1);
 const again=await P.apiTennis('test-only',first,now+3600000,fetcher);assert.equal(again.requests,0);assert.equal(n,1);
 assert.equal(JSON.stringify(first).includes('test-only'),false);
});

test('optional API-Tennis failure does not abort tennis coverage, and Worker uses existing credential only when direct key is absent',async()=>{
 const now=Date.parse('2026-12-31T12:00:00Z');
 const failure=await P.apiTennis('test-only',null,now,async()=>new Response('',{status:403}));
 assert.equal(failure.status,'authorization-blocked');assert.equal(failure.rows.length,0);
 const network=await P.apiTennis('test-only',null,now,async()=>{throw Error('network')});
 assert.equal(network.status,'network-unavailable');
 let called=0;
 const proxy=await P.apiTennis(null,null,now,async(url,opts)=>{called++;assert.match(url,/\/internal\/providers\/api-tennis\?/);assert.equal(opts.headers.Authorization,'Bearer test-token');assert.doesNotMatch(url,/APIkey/);return Response.json({ok:true,data:{success:1,result:[]}})},'test-token');
 assert.equal(proxy.status,'retrieved');assert.equal(proxy.source,'worker');assert.equal(called,1);
});

test('HTTP 200 API-Tennis application error is categorized without retaining vendor text',async()=>{
 const now=Date.parse('2026-12-31T12:00:00Z');
 const r=await P.apiTennis('test-only',null,now,async()=>Response.json({success:0,error:'Subscription plan limited; secret-test-text'}));
 assert.equal(r.status,'quota-or-plan-limited');
 assert.doesNotMatch(JSON.stringify(r),/secret-test-text/);
});
