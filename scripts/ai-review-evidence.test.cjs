const {test}=require('node:test'),assert=require('node:assert/strict'),E=require('./ai-review-evidence.cjs');
const base=(i=1)=>({gameKey:'nba:'+i,gameId:String(i),sport:'nba',kickoff:'2027-01-02T18:00:00Z',reviewedAt:'2027-01-01T00:00:00Z',provider:'Groq',status:'reviewed',analysis:{scenario:'defensive',who:'private full narrative'},evidence:{gameKey:'nba:'+i,gameId:String(i),sport:'nba',kickoff:'2027-01-02T18:00:00Z',away:{id:'1',name:'A'},home:{id:'2',name:'B'},projection:{awayScore:110,homeScore:112,defensive:{away:108,home:110}},market:{quote:40}}});
test('compact validation survives the narrative 100-row limit without retaining market or raw text',()=>{
 const all=Array.from({length:250},(_,i)=>base(i)),first=E.merge([],all.slice(0,200));
 const full=E.reviewRows({evaluationEvidence:first,reviews:all.slice(150)});
 assert.equal(full.length,250);assert.deepEqual(E.merge(full,full),full);
 assert.doesNotMatch(JSON.stringify(full),/private full narrative|market|quote/);
});
test('rejects failed/late/foreign fixture evidence and preserves latest genuine pregame review',()=>{
 const r=base(),later={...r,reviewedAt:'2027-01-02T00:00:00Z'};
 assert.equal(E.merge([r],[later,{...r,status:'ai-unavailable'},{...r,reviewedAt:r.kickoff},{...r,evidence:{...r.evidence,gameId:'wrong'}}])[0].reviewedAt,later.reviewedAt);
 assert.equal(E.merge([r],[{...r,provider:'Gemini'}]).length,2);
 assert.equal(E.merge([r],[{...r,analysis:{scenario:'baseline'}}]).length,2);
});
test('later games are not permanently excluded by a five-per-sport limit',()=>{
 const all=Array.from({length:12},(_,i)=>({evidence:{sport:'nba',gameKey:'nba:'+i,kickoff:'2027-01-02T18:00:00Z'}}));
 const staged=E.reviewPool([...all,{evidence:{sport:'nhl',gameKey:'nhl:1',kickoff:'2027-01-02T18:00:00Z'}}],all.slice(0,5).map((_,i)=>base(i)));
 assert.equal(staged.length,13);assert.equal(staged[0].evidence.gameKey,'nba:5');assert.equal(staged[1].evidence.gameKey,'nhl:1');
});
