/* Currentscy Picks NFL Player Picks — evidence-ranked, never guaranteed.
   Data model deliberately separates observed hit rates from calibrated probabilities. */
(function(root){
'use strict';
const I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('../ai-core/player-intelligence-v647.js'):null);
const RULES={
 QB:[['passYds',200,'200+ passing yards'],['passCmp',16,'16+ completions'],['rushYds',20,'20+ rushing yards']],
 RB:[['rushYds',71,'Over 70 rushing yards'],['receptions',3,'3+ receptions'],['recYds',20,'20+ receiving yards']],
 RB2:[['rushYds',55,'55+ rushing yards'],['receptions',2,'2+ receptions'],['recYds',15,'15+ receiving yards']],
 RB3:[['rushYds',35,'35+ rushing yards'],['receptions',2,'2+ receptions'],['recYds',10,'10+ receiving yards']],
 FB:[['rushYds',15,'15+ rushing yards'],['receptions',2,'2+ receptions'],['recYds',10,'10+ receiving yards']],
 WR1:[['recYds',50,'50+ receiving yards'],['receptions',5,'5+ receptions'],['rushYds',15,'15+ rushing yards']],
 WR2:[['recYds',30,'30+ receiving yards'],['receptions',3,'3+ receptions'],['rushYds',10,'10+ rushing yards']],
 WR3:[['recYds',20,'20+ receiving yards'],['receptions',2,'2+ receptions'],['rushYds',10,'10+ rushing yards']],
 WR4:[['recYds',20,'20+ receiving yards'],['receptions',2,'2+ receptions'],['rushYds',10,'10+ rushing yards']],
 TE1:[['recYds',50,'50+ receiving yards'],['receptions',5,'5+ receptions'],['rushYds',15,'15+ rushing yards']],
 TE2:[['recYds',30,'30+ receiving yards'],['receptions',3,'3+ receptions'],['rushYds',10,'10+ rushing yards']],
 TE3:[['recYds',20,'20+ receiving yards'],['receptions',2,'2+ receptions'],['rushYds',10,'10+ rushing yards']]
};
// Sports-only alternative thresholds for the independent scenario board.
 // Do not change the established role floors or weekly picks.
const SCRIPT_LINES=Object.freeze({passYds:Array.from({length:16},(_,i)=>75+25*i),passCmp:Array.from({length:36},(_,i)=>i+5),rushYds:Array.from({length:40},(_,i)=>(i+1)*5),recYds:Array.from({length:40},(_,i)=>(i+1)*5),receptions:Array.from({length:15},(_,i)=>i+1)});
const abbr=p=>String(p||'').toUpperCase().replace(/[^A-Z]/g,'');
const position=p=>({QUARTERBACK:'QB',RUNNINGBACK:'RB',WIDERECEIVER:'WR',TIGHTEND:'TE',HB:'RB',FB:'FB',FULLBACK:'FB'})[abbr(p)]||abbr(p);
function asNumber(v){if(typeof v!=='string'&&typeof v!=='number')return null;const s=String(v).replace(/,/g,'').trim();if(!/^-?\d+(?:\.\d+)?$/.test(s))return null;const n=Number(s);return Number.isFinite(n)?n:null}
function parseBox(score){
 const result=[],sides=score?.boxscore?.players||[],teamCounts=new Map(),ownership=new Map();
 for(const side of sides){const id=String(side.team?.id||'');if(id)teamCounts.set(id,(teamCounts.get(id)||0)+1);for(const section of side.statistics||[])for(const row of section.athletes||[]){const p=String(row.athlete?.id||'');if(!id||!p||row.didNotPlay===true||row.dnp===true||row.inactive===true)continue;const teams=ownership.get(p)||new Set();teams.add(id);ownership.set(p,teams)}}
 for(const side of score?.boxscore?.players||[]){
  const teamId=String(side.team?.id||'');
  if(!teamId||teamCounts.get(teamId)!==1)continue;
  const people=new Map();
  for(const section of side.statistics||[]){
   const kind=String(section.name||section.displayName||'').toLowerCase();
   const labels=section.keys?.length?section.keys:section.labels||[];
   for(const row of section.athletes||[]){
    const a=row.athlete||{},id=String(a.id||'');
    if(!id||ownership.get(id)?.size!==1||!Array.isArray(row.stats)||row.didNotPlay===true||row.dnp===true||row.inactive===true)continue;
    const p=people.get(id)||{id,name:a.displayName||a.fullName||'',pos:position(a.position?.abbreviation||a.position?.name),stats:{},conflicts:new Set()};
    const incomingName=a.displayName||a.fullName||'',incomingPos=position(a.position?.abbreviation||a.position?.name);
    if(p.name&&incomingName&&identity(p.name)!==identity(incomingName)||p.pos&&incomingPos&&p.pos!==incomingPos)p.identityConflict=true;
    if(!p.name)p.name=incomingName;
    if(!p.pos)p.pos=incomingPos;
    const set=(key,value)=>{if(p.conflicts.has(key))return;if(Object.hasOwn(p.stats,key)&&p.stats[key]!==value){p.conflicts.add(key);delete p.stats[key]}else p.stats[key]=value};
    row.stats.forEach((value,i)=>{
     const k=String(labels[i]||section.labels?.[i]||'').toLowerCase().replace(/[^a-z0-9]/g,''),display=String(section.labels?.[i]||'').toLowerCase().replace(/[^a-z0-9]/g,''),has=(...keys)=>keys.includes(k)||keys.includes(display);
     if(kind.includes('pass')){
      if(has('td','tds','touchdowns','passingtd','passingtds','passingtds','passingtouchdowns','passtd')){const n=asNumber(value);if(Number.isSafeInteger(n)&&n>=0)set('passTD',n)}

      if(has('catt','cmpatt','compatt','completionsattempts','completionspassingattempts','passingcompletionspassingattempts','passingcompletionsattempts','passcmpatt','completionattempts','completionattempt','completionsandattempts')){
       const m=/^\s*(\d+)\s*[-/]\s*(\d+)\s*$/.exec(String(value));if(m){const cmp=Number(m[1]),att=Number(m[2]);if(Number.isSafeInteger(cmp)&&Number.isSafeInteger(att)&&cmp<=att){set('passCmp',cmp);set('passAtt',att);}}
      }else if(has('cmp','comp','completions','passingcompletions','passcmp')){const n=asNumber(value);if(Number.isSafeInteger(n)&&n>=0)set('passCmp',n)}
      else if(has('att','attempts','passingattempts','passatt')){const n=asNumber(value);if(Number.isSafeInteger(n)&&n>=0)set('passAtt',n)}
      else if(['yds','yards','passingyards','passyds','passyards'].includes(k)){const n=asNumber(value);if(n!==null)set('passYds',n)}
     }else if(kind.includes('rush')){
     if(has('td','tds','touchdowns','rushingtd','rushingtds','rushingtouchdowns','rushtd')){const n=asNumber(value);if(Number.isSafeInteger(n)&&n>=0)set('rushTD',n)}

     if(['yds','yards','rushingyards','rushyds','rushyards'].includes(k)){const n=asNumber(value);if(n!==null)set('rushYds',n)}
     if(['car','carries','att','rushatt','attempts','rushingattempts'].includes(k)){const n=asNumber(value);if(n!==null)set('rushAtt',n)}
    }
     else if(kind.includes('receiv')){
      if(has('td','tds','touchdowns','receivingtd','receivingtds','receivingtouchdowns','rectd')){const n=asNumber(value);if(Number.isSafeInteger(n)&&n>=0)set('recTD',n)}

      if(['yds','yards','receivingyards','recyards','recyds'].includes(k)){const n=asNumber(value);if(n!==null)set('recYds',n)}
      if(['rec','receptions','catches'].includes(k)){const n=asNumber(value);if(n!==null)set('receptions',n)}
      if(['tgt','tgts','targets','target','receivingtargets','rectargets','tar'].includes(k)){const n=asNumber(value);if(n!==null)set('targets',n)}
     }else {
      // Defensive and special-teams box-score fields are descriptive roster
      // research only; they do not create new player-threshold markets.
      const maps={defensive:{totaltackles:'tackles',solotackles:'soloTackles',sacks:'sacks',tacklesforloss:'tacklesForLoss',passesdefended:'passesDefended',qbhits:'qbHits',defensivetouchdowns:'defTD'},interceptions:{interceptions:'interceptions',interceptionyards:'interceptionYards',interceptiontouchdowns:'intTD'},kickreturns:{kickreturns:'kickReturns',kickreturnyards:'kickReturnYards'},puntreturns:{puntreturns:'puntReturns',puntreturnyards:'puntReturnYards'},punting:{punts:'punts',puntyards:'puntYards'},kicking:{totalkickingpoints:'kickingPoints'}};
      const metric=maps[kind]?.[k],n=asNumber(value);if(metric&&n!==null&&n>=0)set(metric,n);
      if(kind==='kicking'&&['fieldgoalsmadefieldgoalattempts','extrapointsmadeextrapointattempts'].includes(k)){const m=/^\s*(\d+)\s*[-/]\s*(\d+)\s*$/.exec(String(value));if(m&&Number(m[1])<=Number(m[2])){const field=k.startsWith('fieldgoals')?'fieldGoals':'extraPoints';set(field+'Made',Number(m[1]));set(field+'Attempted',Number(m[2]));}}
     }
    });
    if(p.name)people.set(id,p);
   }
  }
  result.push({teamId,players:[...people.values()].filter(p=>!p.identityConflict&&!p.conflicts.size).map(({conflicts,identityConflict,...p})=>p)});
 }
 return result;
}
// Shadow evidence only: a complete official opportunity section can establish
// an observed zero for an athlete known to have participated on offense. Do not
// rewrite explicit box statistics, settlement, or probability inputs.
function parseHistoryBox(score){
 const parsed=parseBox(score),competitions=score?.header?.competitions||[];
 if(competitions.length!==1)return parsed;
 const c=competitions[0],sides=c.competitors||[],box=score?.boxscore?.players||[];
 if(c.status?.type?.completed!==true||!/^STATUS_FINAL(?:_|$)/.test(c.status?.type?.name||'')||sides.length!==2||box.length!==2||new Set(sides.map(x=>String(x.team?.id||''))).size!==2||!sides.every(x=>x.team?.id&&box.filter(t=>String(t.team?.id)===String(x.team.id)).length===1))return parsed;
 const specs=[
  ['rushing',{rushingAttempts:'rushAtt',rushingYards:'rushYds'}],
  ['receiving',{receivingTargets:'targets',receptions:'receptions',receivingYards:'recYds'}]
 ];
 const whole=(v,signed=false)=>((typeof v==='string'||typeof v==='number')&&(signed?/^-?\d+$/:/^\d+$/).test(String(v))&&Number.isSafeInteger(Number(v)))?Number(v):null;
 for(const side of parsed){
  const raw=box.find(t=>String(t.team?.id)===side.teamId),byId=new Map(side.players.map(p=>[p.id,p]));
  for(const [kind,metrics] of specs){
   const sections=(raw?.statistics||[]).filter(t=>String(t.name||'').toLowerCase()===kind);
   if(sections.length!==1)continue;
   const section=sections[0],keys=section.keys||[],rows=section.athletes||[],ids=rows.map(r=>String(r.athlete?.id||''));
   if(!Array.isArray(section.totals)||!rows.length||new Set(ids).size!==ids.length||ids.some(id=>!id||!byId.has(id))||rows.some(r=>r.didNotPlay===true||r.dnp===true||r.inactive===true))continue;
   const mapped=Object.entries(metrics).map(([key,metric])=>({i:keys.indexOf(key),metric,key}));
   if(mapped.some(({i,key})=>i<0||keys.lastIndexOf(key)!==i))continue;
   let complete=true;
   for(const {i,metric} of mapped){
    const signed=/Yds$/.test(metric),total=whole(section.totals[i],signed),vals=rows.map((r,j)=>{const v=whole(r.stats?.[i],signed);return v!==null&&byId.get(ids[j])?.stats?.[metric]===v?v:null});
    if(total===null||vals.some(v=>v===null)||vals.reduce((a,v)=>a+v,0)!==total){complete=false;break}
   }
   if(!complete)continue;
   const idSet=new Set(ids),fields=Object.values(metrics);
   for(const p of side.players){
    // A different positive offensive opportunity establishes game participation;
    // special-teams-only or defense-only observations do not establish this.
    const active=kind==='rushing'?p.stats.targets>0||p.stats.passAtt>0:p.stats.rushAtt>0||p.stats.passAtt>0;
    if(!active||idSet.has(p.id)||fields.some(k=>Object.hasOwn(p.stats,k)))continue;
    (p.zeroOpportunityEvidence??={})[kind]={policy:'official-complete-section-v1',fields};
   }
  }
 }
 return parsed;
}
function depthRoles(data){
 const out=new Map(),seen=new WeakSet();
 function walk(node,ctx='',depth=0){
  if(!node||depth>12||typeof node!=='object'||seen.has(node))return;
  seen.add(node);
  if(Array.isArray(node)){node.slice(0,120).forEach((v,i)=>walk(v,ctx,depth+1));return}
  const raw=node.position?.abbreviation||node.position?.name||node.abbreviation||node.positionGroup?.abbreviation;
  const thisPos=position(raw)||ctx;
  const athlete=node.athlete||node.player;
  const rank=Number(node.rank??node.depth??node.depthOrder??node.order);
  if(athlete&&['QB','RB','FB','WR','TE'].includes(thisPos)&&Number.isInteger(rank)&&rank>=1&&rank<=8){
   const id=String(athlete.id||''),name=String(athlete.displayName||athlete.fullName||'');
   if(id||name){const key=id||name.toLowerCase(),prev=out.get(key);if(!prev||rank<prev.rank)out.set(key,{rank,pos:thisPos,name,id,source:'ESPN depth chart'})}
  }
  if(Array.isArray(node.athletes)&&['QB','RB','FB','WR','TE'].includes(thisPos)){
   node.athletes.forEach((v,i)=>{
    const a=v.athlete||v.player||v,id=String(a.id||''),name=String(a.displayName||a.fullName||'');
    const rawRank=Number(v.rank??v.depth??v.order),slot=Number.isInteger(rawRank)&&rawRank>0?rawRank:i+1;
    if((id||name)&&slot<=8){const key=id||name.toLowerCase(),prev=out.get(key);if(!prev||slot<prev.rank)out.set(key,{rank:slot,pos:thisPos,name,id,source:'ESPN depth chart'})}
   });
  }
  for(const [k,v] of Object.entries(node))if(k!=='athlete'&&k!=='player'&&k!=='athletes'&&v&&typeof v==='object')walk(v,thisPos,depth+1);
 }
 walk(data);
 return [...out.values()];
}
// A player listed doubtful is excluded, but cannot elevate a backup until out.
const definitelyOut=s=>/\b(out|inactive|injured reserve|ir|pup|suspended|ruled out|not active|did not dress)\b/i.test(String(s||''));
const blockedStatus=s=>definitelyOut(s)||/\bdoubtful\b/i.test(String(s||''));
const isQuestionable=s=>/\b(questionable|game.time.decision|game time decision)\b/i.test(String(s||''));
const identity=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
function identityMatches(items,athlete){
 const id=String(athlete?.id??''),name=identity(athlete?.name);
 const exact=id?items.filter(x=>x.id&&String(x.id)===id):[];
 // A different explicit provider ID is never a name alias.
 return exact.length?exact:name?items.filter(x=>!x.id&&identity(x.name)===name):[];
}
function availabilityByPlayer(side,athlete){
 const matches=identityMatches(side?.players||[],athlete);
 if(matches.length===1)return matches[0];
 if(matches.length&&matches.every(x=>String(x.status||'').trim().toLowerCase()===String(matches[0].status||'').trim().toLowerCase()))return matches[0];
 return null;
}
function gameRole(depth,personnel,slot){
 let absent=0,unknown=false;const absentIds=[];
 for(let rank=1;rank<slot.rank;rank++){
  const matches=depth.filter(p=>p.pos===slot.pos&&p.rank===rank),higher=matches.length===1?matches[0]:null;
  if(!higher){unknown=true;continue}
  const record=availabilityByPlayer(personnel,higher);
  if(record&&record.id&&higher.id&&String(record.id)===String(higher.id)&&definitelyOut(record.status)){absent++;absentIds.push(String(higher.id))}
 }
 return {original:slot.rank,effective:slot.rank-absent,elevated:absent>0&&!unknown,unverifiedAbove:unknown,...(absentIds.length?{absentIds}: {})};
}
function wilson(hits,n){const stats=typeof module!=='undefined'&&module.exports?require('../ai-core/evidence.js'):root.CurrentscyEvidence;return stats.wilson(hits,n);}
function selectRules(pos,rank){
 if(pos==='QB')return RULES.QB;
 if(pos==='RB')return RULES['RB'+Math.min(3,Math.max(1,rank))]||RULES.RB;
 if(pos==='FB')return RULES.FB;
 if(pos==='WR')return RULES['WR'+Math.min(4,Math.max(1,rank))];
 if(pos==='TE')return RULES['TE'+Math.min(3,Math.max(1,rank))];
 return null;
}
// Historical target hierarchy is separate from official depth-chart slots.
function receivingRoles(players,depth){
 const rows=[...players.values()].filter(p=>position(p.pos)==='WR'&&depth.some(d=>d.pos==='WR'&&String(d.id)===String(p.id))).map(p=>({id:String(p.id),values:new Map(p.games.filter(g=>Number.isFinite(g.stats.targets)).map(g=>[g.date,g.stats.targets]))})).filter(p=>p.values.size>=7);
 if(rows.length<2)return new Map();
 const dates=[...rows[0].values.keys()].filter(d=>rows.every(p=>p.values.has(d)));if(dates.length<5)return new Map();
 const ranked=rows.map(p=>({id:p.id,targets:dates.reduce((n,d)=>n+p.values.get(d),0)})).sort((a,b)=>b.targets-a.targets||a.id.localeCompare(b.id)),total=ranked.reduce((n,p)=>n+p.targets,0);
 if(total<=0)return new Map();
 return new Map(ranked.map((p,i)=>{
 const rank=ranked.findIndex(x=>x.targets===p.targets)+1,tied=ranked.filter(x=>x.targets===p.targets).length>1,player=rows.find(x=>x.id===p.id),recent=dates.slice(0,5),prior=dates.slice(5),sum=(ds,rs)=>ds.reduce((n,d)=>n+rs.reduce((m,q)=>m+q.values.get(d),0),0),recentTotal=sum(recent,rows),priorTotal=sum(prior,rows),recentOwn=sum(recent,[player]),priorOwn=sum(prior,[player]);
 const shareTrend=dates.length>=8&&dates.length===player.values.size&&recentTotal>=30&&priorTotal>=30&&recentOwn>=8&&priorOwn>=8?{baselineShare:p.targets/total,recentShare:recentOwn/recentTotal,games:dates.length,recentOwn,priorOwn,recentTotal,priorTotal}:null;
 return [p.id,{rank,tied,targetsPerGame:p.targets/dates.length,share:p.targets/total,games:dates.length,receivers:ranked.length,label:'WR usage '+(tied?'T':'')+rank,...(shareTrend?{shareTrend}:{})}]}));
}
// TE opportunity share uses actual team pass attempts in the identical games.
function teOpportunity(p,games){
 const rows=p.games.slice(0,10).map(g=>{
  const team=games.find(t=>t.gameId&&String(t.gameId)===String(g.gameId)),passers=(team?.players||[]).filter(x=>x.stats&&Object.hasOwn(x.stats,'passAtt'));
  const attempts=passers.length&&passers.every(x=>Number.isInteger(x.stats.passAtt)&&x.stats.passAtt>=0)?passers.reduce((n,x)=>n+x.stats.passAtt,0):null;
  return {gameId:g.gameId?String(g.gameId):null,targets:g.stats.targets,attempts};
 });
 if(rows.length<8||new Set(rows.map(x=>x.gameId)).size!==rows.length||rows.some(x=>!x.gameId||!Number.isInteger(x.targets)||x.targets<0||!Number.isInteger(x.attempts)||x.attempts<=0||x.targets>x.attempts))return null;
 const recent=rows.slice(0,5),prior=rows.slice(5),sum=(a,k)=>a.reduce((n,x)=>n+x[k],0),recentOwn=sum(recent,'targets'),priorOwn=sum(prior,'targets'),recentTotal=sum(recent,'attempts'),priorTotal=sum(prior,'attempts');
 if(recentTotal<60||priorTotal<60||recentOwn<8||priorOwn<8)return null;
 return {baselineShare:(recentOwn+priorOwn)/(recentTotal+priorTotal),recentShare:recentOwn/recentTotal,games:rows.length,recentOwn,priorOwn,recentTotal,priorTotal,denominator:'team pass attempts'};
}
// Standalone board may consume an exact, fresh canonical pregame projection.
 // Only the incremental tactical delta is used, not odds or repeated baseline
 // matchup evidence. Missing or mismatched boards leave the original rank alone.
function sharedTacticalRank(p,boards,now){
 if(!p||p.questionableThisWeek||!Array.isArray(boards))return p;
 const exact=boards.filter(b=>b?.sport==='nfl'&&b.schemaVersion===1&&b.personnelVerified===true&&String(b.gameId)===String(p.gameId)&&Date.parse(b.kickoff)===Date.parse(p.date)&&[b.awayId,b.homeId].includes(String(p.teamId))&&[b.awayId,b.homeId].includes(String(p.opponentId))&&b.awayId!==b.homeId&&Number.isFinite(Date.parse(b.capturedAt))&&Date.parse(b.capturedAt)<=now&&Date.parse(b.capturedAt)<Date.parse(b.kickoff)&&now<Date.parse(b.kickoff)&&now-Date.parse(b.capturedAt)<95*60000).sort((a,b)=>Date.parse(b.capturedAt)-Date.parse(a.capturedAt));
 for(const b of exact){
  const matches=(b.legs||[]).filter(x=>String(x.playerId)===String(p.playerId)&&String(x.teamId)===String(p.teamId)&&x.metric===p.metric&&x.line===p.threshold&&x.direction==='over'),t=matches[0]?.context?.unifiedTactical;
  if(matches.length!==1||t?.policy!=='nfl-unified-overlap-v1'||![t.baselineMean,t.combinedMean,p.score].every(Number.isFinite)||t.baselineMean<=0||t.combinedMean<=0||Math.abs(t.combinedMean-matches[0].context.projectedMean)>1e-6)continue;
  const adjustment=Math.max(-.02,Math.min(.02,(t.combinedMean/t.baselineMean-1)*.2));
  return {...p,score:Math.max(0,Math.min(1,p.score+adjustment)),sharedTactical:{policy:t.policy,boardId:b.id,capturedAt:b.capturedAt,adjustment,baselineMean:t.baselineMean,combinedMean:t.combinedMean}};
 }
 return p;
}
function historicalGames(team,fixture,now){
 return I?.cleanTeamGames(team,fixture,now)||[];
}
// Condition replacement-back histories on the current backfield hierarchy.
 // Missing participation is not evidence of absence; a returning lead back
 // must have observed opportunity in the comparable games.
function backfieldHistory(games,player,slot,depth,personnel){
 const higher=[],competitors=[];
 const unique=(g,id)=>{const rows=(g.players||[]).filter(x=>String(x.id)===String(id));return rows.length===1?rows[0]:null};
 for(let rank=1;rank<slot.rank;rank++){
  const matches=depth.filter(x=>x.pos===slot.pos&&Number(x.rank)===rank);
  if(matches.length!==1||!matches[0].id)return {applied:true,games:[],reason:'unresolved depth'};
  competitors.push(matches[0]);
 }
 // A temporarily elevated RB1 can still lose work when a historically
 // dominant teammate returns, even if the current chart lists him below.
 for(const x of depth.filter(x=>x.pos===slot.pos&&Number(x.rank)>Number(slot.rank)&&x.id)){
  const shared=games.map(g=>[unique(g,player.id),unique(g,x.id)]).filter(([a,b])=>Number.isFinite(a?.stats?.rushAtt)&&Number.isFinite(b?.stats?.rushAtt));
  if(shared.filter(([a,b])=>b.stats.rushAtt>=10&&b.stats.rushAtt>a.stats.rushAtt).length>=2)competitors.push(x);
 }
 for(const x of competitors){
  const records=identityMatches(personnel.players||[],x),record=availabilityByPlayer(personnel,x);
  if(records.length&&!record||records.some(r=>isQuestionable(r.status)||r.questionableThisWeek||/doubtful|limited|did not practice|not practicing/i.test(r.status||'')))return {applied:true,games:[],reason:'uncertain material backfield availability'};
  if(record?.id&&String(record.id)===String(x.id)&&definitelyOut(record.status))continue;
  higher.push(String(x.id));
 }
 if(!higher.length)return {applied:false,games};
 const observed=x=>x&&((Number.isFinite(x.stats?.rushAtt)&&x.stats.rushAtt>0)||(Number.isFinite(x.stats?.targets)&&x.stats.targets>0));
 const comparable=games.filter(g=>g.gameId&&unique(g,player.id)&&higher.every(id=>observed(unique(g,id))));
 const expected=metric=>{const vals=comparable.map(g=>unique(g,player.id).stats?.[metric]).filter(Number.isFinite);return vals.length>=8?vals.reduce((a,b)=>a+b,0)/vals.length:null};
 return {applied:true,games:comparable,evidence:{policy:'observed-current-backfield-v1',higherRankedIds:higher,comparableGames:comparable.length,observedGames:games.length,expectedCarries:expected('rushAtt'),expectedTargets:expected('targets'),expectedSnaps:null}};
}
// A receiving role can be materially different with a returning or replacement QB.
 // Identify the historical primary passer by observed attempts, not a missing
 // box row or inferred starter. Only an exact current depth/availability
 // identity can select a comparable receiving workload.
function passPersonnelHistory(games,player,depth,personnel){
 const groups=new Map(),all=[];
 for(const g of games){
  if(!g.gameId)continue;
  const target=(g.players||[]).find(x=>String(x.id)===String(player.id))?.stats?.targets;
  if(!Number.isInteger(target)||target<0)continue;
  const q=(g.players||[]).filter(x=>position(x.pos)==='QB'&&x.id&&Number.isInteger(x.stats?.passAtt)&&x.stats.passAtt>=0).sort((a,b)=>b.stats.passAtt-a.stats.passAtt);
  const total=q.reduce((n,x)=>n+x.stats.passAtt,0);
  if(!q.length||total<15||q[0].stats.passAtt<15||q[0].stats.passAtt/total<.75||target>total)continue;
  const id=String(q[0].id),row={g,target,id};all.push(row);
  if(!groups.has(id))groups.set(id,[]);groups.get(id).push(row);
 }
 const avg=rows=>rows.reduce((n,x)=>n+x.target,0)/rows.length;
 const sufficient=[...groups.entries()].filter(([,r])=>r.length>=3);
 const material=sufficient.some(([id,rows])=>sufficient.some(([other,op])=>id!==other&&Math.abs(avg(rows)-avg(op))>=2&&Math.abs(avg(rows)-avg(op))/Math.max(1,avg(rows),avg(op))>=.25));
 if(!material)return {applied:false,games};
 const candidates=depth.filter(x=>x.pos==='QB'&&x.id&&Number.isInteger(Number(x.rank))&&Number(x.rank)>=1).sort((a,b)=>Number(a.rank)-Number(b.rank));
 let starter=null,expectedRank=1;
 for(const x of candidates){
  if(Number(x.rank)!==expectedRank++||candidates.filter(y=>Number(y.rank)===Number(x.rank)).length!==1)break;
  const matches=identityMatches(personnel.players||[],x),record=availabilityByPlayer(personnel,x);
  if(matches.length&&!record||matches.some(r=>isQuestionable(r.status)||r.questionableThisWeek||/doubtful|limited|did not practice|not practicing/i.test(r.status||'')))break;
  if(record?.id&&String(record.id)===String(x.id)&&definitelyOut(record.status))continue;
  starter=String(x.id);break;
 }
 if(!starter)return {applied:true,games:[],reason:'uncertain material primary-passer availability'};
 const comparable=groups.get(starter)||[];
 return {applied:true,games:comparable.map(x=>x.g),evidence:{policy:'observed-current-primary-passer-v1',primaryPasserId:starter,comparableGames:comparable.length,observedGames:all.length,expectedTargets:comparable.length>=8?avg(comparable):null,expectedSnaps:null}};
}
function candidates(input){
 const matchup=input.matchupOnly===true,minSample=matchup?7:8,minRate=matchup?.70:.80,minRecent=matchup?3:4;
 const fixtures=input.fixtures||[],teams=input.teams||new Map(),personnel=input.personnel||{},now=+new Date(input.now||Date.now());
 const pool=[];
 for(const f of fixtures){
  if(!Number.isFinite(Date.parse(f.date))||Date.parse(f.date)<=now)continue;
  // One bounded, identity-cleaned slate cache per fixture, used for
  // athlete logs, team matchup and positional baseline alike.
  const clean=new Map([...teams].map(([id,t])=>[String(id),historicalGames(t,f,now)])),baseline={};
  for(const rows of clean.values())for(const g of rows.slice(0,10))for(const [k,v] of Object.entries(g.allowed||{}))if(Number.isFinite(v)){const x=baseline[k]||(baseline[k]=[0,0]);x[0]+=v;x[1]++}
  for(const k of Object.keys(baseline))baseline[k]=baseline[k][0]/baseline[k][1];
  const pairs=[{id:String(f.awayId),opponentId:String(f.homeId),home:false},{id:String(f.homeId),opponentId:String(f.awayId),home:true}];
  const gamePerson=personnel[f.id]||{};
  for(const pair of pairs){
   const team=teams.get(pair.id),opp=teams.get(pair.opponentId);
   if(!team||!team.games?.length)continue;
   const injuryEntry=gamePerson.teams?.find(x=>String(x.id)===pair.id);
   // Personnel is scoped to this exact scheduled game ID, not a season-wide role guess.
   const depth=injuryEntry?.depthVerified && Array.isArray(injuryEntry.depth) ? injuryEntry.depth : [];
   const statusAt=Date.parse(injuryEntry?.statusFetchedAt),injuryFeedAvailable=injuryEntry?.reported===true&&Number.isFinite(statusAt)&&statusAt<=now&&now-statusAt<=60*60000;
   if(matchup&&(!Number.isFinite(Date.parse(injuryEntry?.statusFetchedAt))||Date.parse(injuryEntry.statusFetchedAt)>now||now-Date.parse(injuryEntry.statusFetchedAt)>60*60000))continue;
   // A missing injury feed is not proof of health or an elevated backup.
   if(!injuryFeedAvailable||!depth.length)continue;
   const playerIds=new Map();
   const wide=matchup&&input.scriptLadder===true,games=(clean.get(pair.id)||[]).slice(0,wide?12:10);
   for(const g of games)for(const p of g.players||[]){
    let rec=playerIds.get(p.id);if(!rec){rec={id:p.id,name:p.name,pos:p.pos,games:[]};playerIds.set(p.id,rec)}
    rec.games.push({date:g.date,gameId:g.gameId,stats:p.stats});
    if(!rec.pos)rec.pos=p.pos;
   }
   const receiving=receivingRoles(playerIds,depth),H=root.CurrentscyMatchupHistory||(typeof require==='function'?require('./matchup-history.js'):null),scenarios=new Map();
   for(const original of playerIds.values()){
    let p=original;
    // A current verified depth-chart entry can supersede a roster list that
    // has not yet incorporated a newly elevated or activated player.
    const pos=position(p.pos);if(!['QB','RB','FB','WR','TE'].includes(pos))continue;
    const statusEntry=availabilityByPlayer(injuryEntry,p);
    const status=String(statusEntry?.status||'');
    const statusMatches=identityMatches(injuryEntry.players||[],p);if(statusMatches.some(x=>blockedStatus(x.status))||statusMatches.length>1&&!statusEntry)continue;
    if(matchup&&statusMatches.some(x=>isQuestionable(x.status)||x.questionableThisWeek||/limited|did not practice|not practicing/i.test(x.status||'')))continue;
    // Anyone reported out/inactive/IR/doubtful is excluded from Player Picks.
    if(blockedStatus(status))continue;
    const slots=identityMatches(depth,p).filter(x=>x.pos===pos),d=slots.length===1?slots[0]:null;
    if(!d||d.pos!==pos)continue; // No unverified player-role entries.
    const rank=Number(d.rank);
    if(!Number.isInteger(rank)||rank<1||rank>(wide?8:4))continue;
    const role=gameRole(depth,injuryEntry,d);
    // QB backups require a documented QB1 absence; RB/WR/TE/FB
    // backups may qualify on demonstrated usage without an absence.
    if(pos==='QB'&&role.effective!==1)continue;
    if(!wide&&pos==='RB'&&role.effective>3)continue;
    if(!wide&&pos==='WR'&&role.effective>4)continue;
    if(!wide&&pos==='TE'&&role.effective>3)continue;
    if(!wide&&pos==='FB'&&role.effective>2)continue;
    if(role.unverifiedAbove&&role.effective<rank)continue;
    const promoted=role.elevated;
    const cohort=['RB','FB'].includes(pos)?backfieldHistory(games,p,d,depth,injuryEntry):['WR','TE'].includes(pos)?passPersonnelHistory(games,p,depth,injuryEntry):{applied:false,games};
    if(cohort.applied){
     if(cohort.games.length<8)continue;
     const ids=new Set(cohort.games.map(g=>String(g.gameId)));
     p={...p,games:p.games.filter(g=>g.gameId&&ids.has(String(g.gameId)))};
    }
    const comparableGames=cohort.applied?cohort.games:games;
    const scenarioHistory=cohort.applied?new Map(clean).set(pair.id,comparableGames):clean;
    const flaggedThisWeek=isQuestionable(status)||statusEntry?.questionableThisWeek===true;
    if(matchup&&(flaggedThisWeek||/limited|did not practice|not practicing|game.time.decision/i.test(status)))continue;
    // Use observed-role thresholds even after elevation: injuries do not
    // invent player past volume or guarantee a starter's workload.
    const standardBase=selectRules(pos,rank),verifiedTargetRows=p.games.filter(g=>g.gameId&&Number.isFinite(g.stats.targets)),targetRole=I?.workloadRole(verifiedTargetRows.map(g=>({gameId:g.gameId,date:g.date,value:g.stats.targets})),f.id,f.date,now,'targets');
    // Positions establish the original floor, not an artificial ceiling on a measured role.
    const higherReceiving=!!(targetRole&&targetRole.recent>=6&&targetRole.prior>=5&&['WR','TE','RB','FB'].includes(pos));
    const standard=standardBase&&[...new Map([...standardBase,...(higherReceiving?RULES.WR1.filter(x=>['recYds','receptions'].includes(x[0])):[])].map(x=>[x[0]+':'+x[1],x])).values()];
    const rules=matchup&&standard?standard.flatMap(([metric,threshold,label])=>{const floor=Math.max(1,Math.ceil(threshold*.8)),lines=typeof input.linesFor==='function'?input.linesFor({name:p.name,playerId:p.id,metric,date:f.date,teamId:pair.id,position:pos,role:pos+rank}):[];const unit={recYds:'receiving yards',rushYds:'rushing yards',passYds:'passing yards',receptions:'receptions',passCmp:'completions'}[metric];return [...new Set([threshold,floor,...(Array.isArray(lines)?lines:[]).filter(x=>Number.isInteger(x)&&x>=floor&&x<=threshold*2),...(input.scriptLadder===true?(SCRIPT_LINES[metric]||[]):[])])].map(x=>[metric,x,x===threshold?label:x+'+ '+unit])}):standard;
    if(!rules)continue;
    for(const [metric,threshold,label] of rules){
    for(const direction of matchup?['over','under']:['over']){
     const values=p.games.filter(g=>Number.isFinite(g.stats[metric])).slice(0,10).map(g=>g.stats[metric]);
     if(values.length<minSample||values.length/Math.max(1,Math.min(comparableGames.length,10))<(matchup?.7:.8))continue;
     const hits=v=>direction==='under'?v<threshold:v>=threshold;
     const wins=values.filter(hits).length,rate=wins/values.length,latest=values.slice(0,Math.min(5,values.length));
     const recentWins=latest.filter(hits).length;
     const mean=values.reduce((n,v)=>n+v,0)/values.length;
     const rawPass=rate>=minRate&&recentWins>=minRecent&&(direction==='over'?mean>=threshold*(matchup?1:1.06):mean>0&&threshold>=mean*.75&&(input.scriptLadder===true||threshold<=mean*1.55+1));
     // A broad, independently evaluated script ladder may test a modest
     // historical frequency when a verified matchup can change the role.
     // It remains excluded from the established daily/statistical board.
     const scriptOnly=!rawPass&&wide&&values.length>=8&&rate>=.45&&recentWins>=2&&mean>0;
     if(!rawPass&&!scriptOnly)continue;
     const group=(pos==='WR'||pos==='TE'||pos==='RB'||pos==='FB'?pos:'QB')+':'+metric;
     const opponentGames=(clean.get(pair.opponentId)||[]).filter(g=>Number.isFinite(g.allowed?.[group])).slice(0,10);
     const opMean=opponentGames.length>=5?opponentGames.reduce((n,g)=>n+g.allowed[group],0)/opponentGames.length:null;
     const leagueMean=baseline[group];
     const factor=opMean!==null&&leagueMean>0?Math.max(.85,Math.min(1.15,opMean/leagueMean)):1;
     const lower=wilson(wins,values.length);
     const usageMetric=pos==='QB'?(metric==='rushYds'?'rushAtt':'passAtt'):(pos==='RB'||pos==='FB'||pos==='WR'||pos==='TE')?(metric==='rushYds'?'rushAtt':'targets'):'targets';
     const usageRows=p.games.filter(g=>Number.isFinite(g.stats[metric])&&Number.isFinite(g.stats[usageMetric])).slice(0,10),usages=usageRows.map(g=>g.stats[usageMetric]);
     const roleEvidence=I?.roleProfile({sport:'nfl',playerId:p.id,teamId:pair.id,gameId:f.id,kickoff:f.date,now,position:pos,metric:usageMetric,expectedRole:pos+rank,personnel:role,rows:usageRows.map(g=>({gameId:g.gameId,date:g.date,...g.stats}))})||{policy:'matched-workload-role-v1',metric:usageMetric,trend:'insufficient evidence',stable:false};
     const roleImpact=I?.roleImpact(roleEvidence,direction);
     const sk=String(p.id)+'|'+metric,binding={gameId:f.id,date:f.date,playerId:p.id,teamId:pair.id,opponentId:pair.opponentId,metric,roleEvidence};
     if(!scenarios.has(sk))scenarios.set(sk,!promoted&&!flaggedThisWeek&&roleEvidence.stable?H?.scenarioProfile('nfl',f,pair,p,metric,scenarioHistory,now,{verified:injuryFeedAvailable,reports:injuryEntry.players||[],depth}):null);
     const scenario=scenarios.get(sk),scenarioEffect=H?.scenarioAdjustments(scenario,binding,now),secondaryLift=(scenarioEffect?.secondary??0)+(scenarioEffect?.script??0);
     const usageMean=usages.length>=5?usages.reduce((n,v)=>n+v,0)/usages.length:null;
     const rolePenalty=(promoted?.025:0)+(rank>=3&&!higherReceiving?.03:0);
     const availabilityPenalty=(flaggedThisWeek?.19:0)+(!statusEntry?.status?.trim()?.04:0);
     // Ranking score only; NOT a calibrated probability of cashing a leg.
     const usageEvidence=usageMean===null?0:Math.min(1,usages.length/10)*.02;
     const score=.58*lower+.23*(recentWins/latest.length)+.08*Math.min(1.4,mean/threshold)/1.4+.06*Math.max(.7,Math.min(1.3,factor))+.03*Math.min(1,values.length/10)+usageEvidence-rolePenalty-availabilityPenalty+(roleImpact?.adjustment||0)+(direction==='under'?-1:1)*secondaryLift*.5;
     const intelligence=!matchup&&I?I.analyze({sport:'nfl',metric,line:threshold,direction,gameId:f.id,playerId:p.id,teamId:pair.id,kickoff:f.date,now,rows:p.games.map(g=>({gameId:g.gameId,date:g.date,value:g.stats[metric],workload:g.stats[I?.workloadKey('nfl',metric)]})),availabilityVerified:!!injuryFeedAvailable&&Number.isFinite(Date.parse(injuryEntry.statusFetchedAt))&&Date.parse(injuryEntry.statusFetchedAt)<=now&&now-Date.parse(injuryEntry.statusFetchedAt)<3600000&&!flaggedThisWeek,roleStable:!promoted&&roleEvidence?.stable===true,contextMultiplier:scenarioEffect?1+secondaryLift:null,scenarioMix:scenarioEffect?.mix,tacticalContext:!!scenarioEffect}):null;
     pool.push({...(scriptOnly?{scriptOnly:true}:{}),...(intelligence?{intelligence}:{}),...(scenarioEffect?{tacticalScenario:scenario}:{}),gameId:String(f.id),date:f.date,team:team.name,opponent:opp?.name||f.opponentName||'Opponent',teamId:pair.id,opponentId:pair.opponentId,
      playerId:p.id,name:p.name,position:pos,...(roleEvidence?{roleEvidence}:{}),role:promoted?pos+rank+' → '+pos+role.effective+' opportunity':pos+rank,...(higherReceiving?{functionalReceiving:true}:{}),metric,label:direction==='under'?'Under '+threshold+' '+({recYds:'receiving yards',rushYds:'rushing yards',passYds:'passing yards',receptions:'receptions',passCmp:'completions'}[metric]||metric):label,threshold,...(matchup?{direction}:{}),promoted,originalRank:rank,effectiveRank:role.effective,
      hit:wins,sample:values.length,recentHit:recentWins,recentSample:latest.length,mean,score,lowerBound:lower,
      opponentAllowed:opMean,opponentGames:opponentGames.length,opponentBaseline:leagueMean||null,...(matchup?{matchupOnly:true,modelEstimate:(wins+1)/(values.length+2),modelCalibrated:false,receivingRole:cohort.applied?null:receiving.get(String(p.id))||null,depthRole:pos+rank,matchupInputs:{...(cohort.evidence?{personnelWorkload:cohort.evidence,personnelGameIds:comparableGames.map(g=>String(g.gameId))}:{}),values,datedValues:p.games.filter(g=>g.gameId&&Number.isFinite(g.stats[metric])).slice(0,10).map(g=>({gameId:String(g.gameId),date:g.date,value:g.stats[metric],workload:g.stats[I?.workloadKey('nfl',metric)]})),workloads:usages,...(pos==='QB'&&['passYds','passCmp','rushYds'].includes(metric)?{qbEfficiencyGames:p.games.slice(0,10).map(g=>({gameId:g.gameId?String(g.gameId):null,value:g.stats[metric],opportunities:g.stats[usageMetric]}))}:{}),...(['RB','FB'].includes(pos)&&['rushYds','recYds','receptions'].includes(metric)?{rbEfficiencyGames:p.games.slice(0,10).map(g=>({gameId:g.gameId?String(g.gameId):null,value:g.stats[metric],opportunities:g.stats[usageMetric]}))}:{}),...(pos==='WR'&&['recYds','receptions'].includes(metric)?{wrEfficiencyGames:p.games.slice(0,10).map(g=>({gameId:g.gameId?String(g.gameId):null,value:g.stats[metric],opportunities:g.stats.targets}))}:{}),...(pos==='TE'&&['recYds','receptions'].includes(metric)?{teEfficiencyGames:p.games.slice(0,10).map(g=>({gameId:g.gameId?String(g.gameId):null,value:g.stats[metric],opportunities:g.stats.targets})),teOpportunityShare:teOpportunity(p,games)}:{}),opponentAllowed:opMean,opponentBaseline:leagueMean||null,opponentGames:opponentGames.length,margin:Number.isFinite(f.awayScore)&&Number.isFinite(f.homeScore)?(pair.home?f.homeScore-f.awayScore:f.awayScore-f.homeScore):null,roleChanged:cohort.applied||promoted||roleEvidence.changed===true,available:true}}:{}),
      availability:flaggedThisWeek?'Questionable during this week · ranking reduced':'Matchup availability checked; participation not confirmed',
      source:'ESPN game-week injury report, team depth chart and completed game logs',
      depthVerified:true,questionableThisWeek:flaggedThisWeek,
      personnelUpdated:injuryEntry.statusFetchedAt,usageMetric,usageMean});
    }
    }
   }
  }
 }
 if(!matchup&&input.tacticalBoards)for(let i=0;i<pool.length;i++)pool[i]=sharedTacticalRank(pool[i],input.tacticalBoards[pool[i].gameId],now);
 pool.sort((a,b)=>b.score-a.score||b.hit/b.sample-a.hit/a.sample||a.name.localeCompare(b.name));
 const picks=[],usedPlayers=new Set(),perTeam=new Map(),perGame=new Map();
 for(const p of pool){
  if(p.scriptOnly||usedPlayers.has(p.playerId)||(perTeam.get(p.teamId)||0)>=2||(perGame.get(p.gameId)||0)>=3)continue;
  picks.push(p);usedPlayers.add(p.playerId);perTeam.set(p.teamId,(perTeam.get(p.teamId)||0)+1);perGame.set(p.gameId,(perGame.get(p.gameId)||0)+1);
  if(picks.length===10)break;
 }
 return {picks,pool,qualified:pool.length,fixtures:fixtures.length,mode:'observed-frequency-ranking-not-calibrated'};
}
const api={passPersonnelHistory,backfieldHistory,historicalGames,sharedTacticalRank,RULES,parseBox,parseHistoryBox,depthRoles,candidates,wilson,gameRole,selectRules,receivingRoles};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.NFLPlayerPicks=api;
})(typeof window!=='undefined'?window:globalThis);
