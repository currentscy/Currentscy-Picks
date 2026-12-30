'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../dashboard/soccer-schedules.js'),R=require('../dashboard/soccer-competition-registry.js');
const now=Date.parse('2026-12-20T09:16:00Z');
const date='2026-12-20T13:00Z';
const fixture={id:'1',league:'bel.1',date,game:{date,id:'1',statusState:'pre',competitors:['home','away'].map(homeAway=>({homeAway,team:{id:homeAway,displayName:homeAway}}))}};
const league={id:'bel.1',label:'Belgium',series:[],games:[fixture]};
const data={schemaVersion:1,day:'20261219',observedAt:'2026-12-19T22:55Z',competitions:[league]};
test('midnight Pacific retains future verified games under 24 hours without replaying stale scores',()=>{
 const earlier='2026-12-20T07:20Z';
 const input={...data,competitions:[{...league,games:[fixture,{...fixture,date:earlier,game:{...fixture.game,date:earlier,statusState:'in'}}]}]};
 const pool=S.pool(input,now,R);
 assert.equal(pool.carried,true);assert.deepEqual(pool.rows,[fixture]);
 assert.deepEqual(R.visibleLeagueIds(pool.rows,now),['bel.1']);
 assert.equal(S.pool(data,Date.parse(data.observedAt)+86400000,R),null);
 for(const patch of [{day:'20261220'},{observedAt:new Date(now+1).toISOString()},{competitions:[league,league]},{competitions:[]}]){
  assert.equal(S.pool({...data,...patch},now,R),null);
 }
 assert.equal(S.pool({...data,competitions:[{...league,games:[{...fixture,game:{...fixture.game,competitors:[]}}]}]},now,R).rows.length,0);
});
test('OpenFootball fills missing competitions with schedule-only fixtures, without guessed kickoff times or IDs',async()=>{
 const match={date:'2026-12-21',time:'14:00',team1:'Home',team2:'Away'};
 const sample={name:'Netherlands Eredivisie 2026/27',matches:[match,match,{...match,time:null},{...match,team1:'Different',score:{ft:[1,0]}},{...match,status:'postponed'},{...match,date:'2026-12-29'},{...match,date:'2026-12-19'}]};
 const requests=[];
 const rows=await S.backup(new Set(['eng.1','eng.2','esp.1','ger.1','ita.1','fra.1','por.1']),now,async url=>{requests.push(url);return Response.json(sample)});
 assert.deepEqual(requests,['https://raw.githubusercontent.com/openfootball/football.json/master/2026-27/nl.1.json']);
 assert.deepEqual(rows,[{league:'ned.1',label:'Eredivisie',home:'Home',away:'Away',date:'2026-12-21T13:00:00.000Z',scheduleOnly:true}]);
 assert.deepEqual(S.fixtures('eng.1',sample,now),[]);
 assert.deepEqual(S.fixtures('ned.1',{...sample,matches:[match,{...match,time:'15:00'}]},now),[]);
 assert.deepEqual(await S.backup(new Set(),now,async()=>{throw Error('offline')}),[]);
});
test('summer clock and DST gaps are validated against the competition time zone',()=>{
 const read=(date,time)=>S.fixtures('eng.1',{name:'English Premier League 2026/27',matches:[{team1:'A',team2:'B',time,date}]},Date.parse(date+'T00:00Z')-3600000);
 assert.equal(read('2026-08-10','13:00')[0].date,'2026-08-10T12:00:00.000Z');
 assert.deepEqual(read('2026-10-25','01:30'),[]);
 assert.deepEqual(read('2027-03-28','01:30'),[]);
});
