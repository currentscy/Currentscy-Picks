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
 assert.equal(staged.length,13);assert.equal(staged[0].evidence.gameKey,'nhl:1');assert.equal(staged[1].evidence.gameKey,'nba:5');
});

const work=(i,sport='nba',extra={})=>({hash:'hash'+i,evidence:{sport,gameKey:sport+':'+i,kickoff:'2027-01-02T18:00:00Z',...extra}});
const resp=(p,analysis={scenario:'baseline'})=>({gameKey:p.evidence.gameKey,kickoff:p.evidence.kickoff,hash:p.hash,analysis});
const valid=a=>a?.scenario==='baseline'?a:null;
const before=()=>Date.parse('2027-01-02T12:00:00Z');
test('same league groups retain round-robin fixture cap, unique identities and byte bounds',()=>{
 const rows=[work(1),work(2,'soccer-england'),work(3,'soccer-spain'),work(4),work(5),work(6),work(7)];
 const groups=E.groupReviews(rows,6);
 assert.deepEqual(groups.map(x=>x.map(y=>y.evidence.gameKey)),[['nba:1','nba:4','nba:5','nba:6'],['soccer-england:2'],['soccer-spain:3']]);
 assert.equal(E.groupReviews([work(1),work(1),work(2)],3).flat().length,2);
 assert.equal(E.groupReviews([work(1,'nba',{content:'x'.repeat(9000)}),work(2,'nba',{content:'y'.repeat(9000)})],2).length,2);
});
test('batch responses must have exact identities, reject duplicates and independently sanitize',()=>{
 const rows=[work(1),work(2),work(3),work(4)];
 const values={reviews:[resp(rows[0]),resp(rows[0]),resp(rows[1]),{...resp(rows[2]),hash:'wrong'},resp(rows[3],{scenario:'invalid'}),resp(work(99))]};
 assert.deepEqual([...E.acceptGroup(values,rows,valid).keys()],[E.key(rows[1])]);
 assert.equal(E.acceptGroup({reviews:[]},rows,valid).size,0);
});
test('one successful request provides four independent reviews, then rotates providers',async()=>{
 const rows=[work(1),work(2),work(3),work(4)],session={calls:{},cooldowns:{},budget:4};
 const request=async(provider,pending,s)=>{s.calls[provider]=(s.calls[provider]||0)+1;return{reviews:pending.map(p=>resp(p))}};
 assert.equal((await E.reviewGroup(rows,session,request,valid,before)).size,4);
 assert.deepEqual(session.calls,{Gemini:1});
 assert.equal((await E.reviewGroup(rows,session,request,valid,before)).size,4);
 assert.deepEqual(session.calls,{Gemini:1,Groq:1});
});
test('partial review falls back only for missing evidence and never crosses hard budget or cutoff',async()=>{
 const rows=[work(1),work(2),work(3)],session={calls:{},cooldowns:{},budget:2},calls=[];
 const request=async(provider,pending,s)=>{calls.push([provider,pending.map(E.key)]);s.calls[provider]=(s.calls[provider]||0)+1;return{reviews:(provider==='Gemini'?pending.slice(0,1):pending).map(p=>resp(p))}};
 const accepted=await E.reviewGroup(rows,session,request,valid,before);
 assert.equal(accepted.size,3);assert.deepEqual(calls[1],[ 'Groq', rows.slice(1).map(E.key) ]);
 assert.equal((await E.reviewGroup(rows,session,request,valid,before)).size,0);
 assert.equal(calls.length,2);
 const delayed={calls:{},cooldowns:{Groq:before()+3600000},budget:2};let t=before();
 const changed=await E.reviewGroup(rows,delayed,async(provider,pending,s)=>{s.calls[provider]=1;t=Date.parse(rows[0].evidence.kickoff);return{reviews:rows.map(p=>resp(p))}},valid,()=>t);
 assert.equal(changed.size,0);
});

test('a four-review budget looks beyond four interleaved leagues and batches compatible independent rows',()=>{
 const scopes=['soccer-italy','soccer-england','soccer-france','nba'];
 const pool=Array.from({length:12},(_,i)=>work(i,scopes[i%4]));
 const groups=E.groupReviews(pool,4);
 assert.deepEqual(groups.map(g=>g.map(r=>r.evidence.gameKey)),[['soccer-italy:0','soccer-italy:4'],['soccer-england:1','soccer-england:5']]);
 assert.equal(groups.flat().length,4);
});
test('least recently attempted scope rotates ahead of earlier fixed insertion order',()=>{
 const scopes=['nba','nhl','soccer-england'],pool=scopes.map((s,i)=>work(i,s));
 const prior=[{gameKey:'nba:old',sport:'nba',reviewedAt:'2027-01-02T05:00:00Z'},{gameKey:'nhl:old',sport:'nhl',reviewedAt:'2027-01-02T04:00:00Z'}];
 assert.deepEqual(E.reviewPool(pool,prior).map(r=>r.evidence.sport),['soccer-england','nhl','nba']);
});
