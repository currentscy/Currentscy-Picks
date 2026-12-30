/* First immutable quality-screened board per physical fixture; descriptive research only. */
'use strict';
const finite=Number.isFinite,ts=Date.parse,routes={nfl:'football/nfl',nba:'basketball/nba'},P=require('../dashboard/matchup-parlays.js'),K=require('./kalshi-contract-audit.cjs');
const version='parlay-audit-v448',source='https://site.api.espn.com/apis/site/v2/sports/';
function validBoard(b,now){
 const cap=ts(b?.capturedAt),kick=ts(b?.kickoff);
 if(b?.legacyStatsOnly===true){
  return !!(routes[b.sport]&&b.id&&b.gameId&&b.awayId&&b.homeId&&b.awayId!==b.homeId&&b.personnelVerified===true&&
   cap<kick&&cap<=now&&b.legs?.length>0&&b.legs.length<=10&&new Set(b.legs.map(p=>p.key)).size===b.legs.length&&
   b.legs.every(p=>p.playerId&&[b.awayId,b.homeId].includes(p.teamId)&&p.key===[b.gameId,p.playerId,p.metric,p.line,p.direction].join(':')&&
    finite(p.line)&&['over','under'].includes(p.direction)&&p.selectionQuality?.passed===true&&finite(p.selectionQuality.stressRate)&&p.selectionQuality.stressRate>=.7&&p.selectionQuality.stressRate<=1));
 }
 if(b?.sportsOnly===true){
  const game={id:b.gameId,date:b.kickoff,competitors:['away','home'].map(homeAway=>({homeAway,team:{id:b[homeAway+'Id']}}))};
  return !!(b.id&&routes[b.sport]&&cap<=now&&b.legs?.length&&b.legs.every(p=>p.quote===null)&&
    require('../dashboard/matchup-board.js').valid(b,b.sport,game,cap));
 }
 return !!(routes[b?.sport]&&b.id&&b.gameId&&b.awayId&&b.homeId&&b.awayId!==b.homeId&&b.personnelVerified===true&&b.quotesAvailable===true&&finite(cap)&&finite(kick)&&cap<kick&&cap<=now&&Array.isArray(b.legs)&&b.legs.length>0&&b.legs.length<=10&&new Set(b.legs.map(p=>p.key)).size===b.legs.length&&new Set(b.legs.map(p=>p.quote?.ticker)).size===b.legs.length&&b.legs.every(p=>p.playerId&&[b.awayId,b.homeId].includes(p.teamId)&&p.key===[b.gameId,p.playerId,p.metric,p.line,p.direction].join(':')&&finite(p.line)&&['over','under'].includes(p.direction)&&p.selectionQuality?.passed===true&&finite(p.selectionQuality.stressRate)&&p.selectionQuality.stressRate>=.7&&p.selectionQuality.stressRate<=1&&p.quote?.source==='Kalshi public market endpoint'&&p.quote.ticker&&p.quote.side===(p.direction==='over'?'YES':'NO')&&finite(p.quote.ask)&&p.quote.ask>0&&p.quote.ask<1&&finite(ts(p.quote.checkedAt))&&ts(p.quote.checkedAt)<=cap&&ts(p.quote.checkedAt)<kick&&cap-ts(p.quote.checkedAt)<=15*60000));
}
function firstBoards(boards,now){const out=new Map(),bad=new Set();for(const b of boards.filter(x=>validBoard(x,now)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){const k=[b.sport,b.gameId,ts(b.kickoff)].join('|'),old=out.get(k);if(!old)out.set(k,b);else if(ts(old.capturedAt)===ts(b.capturedAt)&&JSON.stringify(old.legs.map(p=>[p.key,p.quote?.ticker,p.quote?.side,p.quote?.ask]))!==JSON.stringify(b.legs.map(p=>[p.key,p.quote?.ticker,p.quote?.side,p.quote?.ask])))bad.add(k)}return [...out].filter(([k])=>!bad.has(k)).map(([,b])=>b)}
function stat(b,p,r,now){if(!r||r.id!==b.id||r.sport!==b.sport||r.gameId!==b.gameId||r.source!==source+routes[b.sport]+'/summary?event='+b.gameId||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(b.kickoff)||ts(r.observedAt)>now)return null;const rows=(r.legs||[]).filter(x=>x.key===p.key);if(rows.length!==1)return null;const x=rows[0];if(!['hit','miss'].includes(x.status)||x.marketSettlement!==false||!finite(x.actual)||x.actual<0&&!['rushYds','recYds','passYds'].includes(p.metric)||!finite(ts(x.observedAt))||ts(x.observedAt)<ts(b.kickoff)||ts(x.observedAt)>now||Number(x.status==='hit')!==Number(p.direction==='under'?x.actual<p.line:x.actual>=p.line))return null;return x.status}
function contract(b,p,r,now){if(!r||r.id!==b.id+'|'+p.key||r.boardId!==b.id||r.sport!==b.sport||r.gameId!==b.gameId||r.key!==p.key||r.ticker!==p.quote.ticker||r.side!==p.quote.side||r.ask!==p.quote.ask||ts(r.capturedAt)!==ts(b.capturedAt)||!finite(ts(r.settledAt))||ts(r.settledAt)<ts(b.kickoff)||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(r.settledAt)||ts(r.observedAt)>now)return null;
 if(r.status==='nonbinary_or_void')return r;
 if(!['hit','miss'].includes(r.status)||!['yes','no'].includes(r.result)||Number(r.status==='hit')!==Number(r.result===r.side.toLowerCase())||r.settlementValue!==null&&r.settlementValue!==Number(r.result==='yes'))return null;
 return {...r,midpoint:finite(p.quote.midpoint)&&p.quote.midpoint>0&&p.quote.midpoint<1&&finite(p.quote.bid)&&p.quote.bid>0&&p.quote.bid<=p.quote.ask&&Math.abs(p.quote.midpoint-(p.quote.bid+p.quote.ask)/2)<1e-8?p.quote.midpoint:null}
}
function uniqueRows(rows){const m=new Map(),bad=new Set();for(const r of rows){if(!r?.id)continue;if(m.has(r.id)&&JSON.stringify(m.get(r.id))!==JSON.stringify(r))bad.add(r.id);else m.set(r.id,r)}for(const id of bad)m.delete(id);return m}
function report(boards,results,markets,now=Date.now()){
 const rs=uniqueRows(results),ms=uniqueRows(markets),first=firstBoards(boards,now),sports={};
 for(const sport of Object.keys(routes)){
  const group=first.filter(b=>b.sport===sport),out={boards:group.length,fullTenBoards:0,fullTenSettled:0,fullTenPerfect:0,statSettledBoards:0,statPerfectBoards:0,statLegs:0,statHits:0,unverifiedLegs:0,scheduledLegs:0,awaitingResultWindowLegs:0,dueUnverifiedLegs:0,dueMarketPending:0,qualityBands:{'70–89%':{n:0,hits:0},'90–100%':{n:0,hits:0}},pairs:0,estimablePairs:0,unresolvedPairs:0,marketPending:0,marketNonbinary:0,marketSettledBoards:0,marketPerfectBoards:0},marketRows=[],boardRows=[];
  for(const b of group){
   const stats=b.legs.map(p=>stat(b,p,rs.get(b.id),now)),quotes=b.sportsOnly||b.legacyStatsOnly?[]:b.legs.map(p=>contract(b,p,ms.get(b.id+'|'+p.key),now));
   const n=b.legs.length,graded=stats.filter(Boolean).length,hits=stats.filter(x=>x==='hit').length,settled=quotes.filter(x=>['hit','miss'].includes(x?.status)).length,mh=quotes.filter(x=>x?.status==='hit').length;
   out.fullTenBoards+=Number(n===10);out.statLegs+=graded;out.statHits+=hits;out.unverifiedLegs+=n-graded;
   const due=now>ts(b.kickoff)+3*3600000;
   if(now<ts(b.kickoff))out.scheduledLegs+=n-graded;else if(!due)out.awaitingResultWindowLegs+=n-graded;else {out.dueUnverifiedLegs+=n-graded;out.dueMarketPending+=quotes.filter(x=>!x).length;}
   if(graded===n){out.statSettledBoards++;out.statPerfectBoards+=Number(hits===n);if(n===10){out.fullTenSettled++;out.fullTenPerfect+=Number(hits===n)}}
   if(settled===n){out.marketSettledBoards++;out.marketPerfectBoards+=Number(mh===n)}
   out.marketPending+=quotes.filter(x=>!x).length;out.marketNonbinary+=quotes.filter(x=>x?.status==='nonbinary_or_void').length;
   const keys=new Set(b.legs.map(p=>p.key)),seen=new Set(),pairs=(b.dependencies||[]).filter(x=>{const k=[x.a,x.b].sort().join('|');if(x.a===x.b||!keys.has(x.a)||!keys.has(x.b)||seen.has(k))return false;seen.add(k);return true});out.pairs+=n*(n-1)/2;out.estimablePairs+=pairs.filter(x=>x.n>=7&&finite(x.phi)&&Math.abs(x.phi)<=1).length;
   b.legs.forEach((p,i)=>{if(stats[i]){const q=out.qualityBands[p.selectionQuality.stressRate>=.9?'90–100%':'70–89%'];q.n++;q.hits+=Number(stats[i]==='hit')}if(quotes[i])marketRows.push({...quotes[i],statStatus:stats[i]||'unverified'})});
   boardRows.push({gameId:b.gameId,boardId:b.id,kickoff:b.kickoff,capturedAt:b.capturedAt,legs:n,statGraded:graded,statHits:hits,marketGraded:settled,marketHits:mh,marketNonbinary:quotes.filter(x=>x?.status==='nonbinary_or_void').length});
  }
  out.unresolvedPairs=out.pairs-out.estimablePairs;out.market=K.metrics(marketRows);out.statAccuracy=out.statLegs?out.statHits/out.statLegs:null;out.fullTenAccuracy=out.fullTenSettled?out.fullTenPerfect/out.fullTenSettled:null;out.recent=boardRows.sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,8);sports[sport]=out;
 }
 return {schemaVersion:1,version,generatedAt:new Date(now).toISOString(),sports,productionWeightsChanged:false,comboProbabilityVerified:false,note:'First eligible directly checked quality-screened board per fixture; no stacking repeated captures. Stat thresholds and individual contract settlements are distinct; no combined contract or return claim.'};
}
function researchReport(boards,results,now=Date.now()){
 const V=require('../dashboard/matchup-board.js'),rs=uniqueRows(results),groups=new Map(),sports={};
 for(const b of boards){const g={id:b.gameId,date:b.kickoff,competitors:[{homeAway:'away',team:{id:b.awayId}},{homeAway:'home',team:{id:b.homeId}}]};if(!V.researchValid(b,b.sport,g,now))continue;const key=[b.sport,b.gameId,b.kickoff].join('|');if(!groups.has(key))groups.set(key,{g,sport:b.sport,rows:[]});groups.get(key).rows.push(b)}
 for(const sport of Object.keys(routes)){sports[sport]={};for(const stage of ['two-week','one-week','pregame']){const out={boards:0,settledBoards:0,perfectBoards:0,fullTenSettled:0,fullTenPerfect:0,legs:0,graded:0,hits:0,scheduledLegs:0,awaitingResultWindowLegs:0,dueUnverifiedLegs:0,meanLeadHours:null};let lead=0;
 for(const g of groups.values()){if(g.sport!==sport)continue;const b=V.researchCheckpoints(g.rows,sport,g.g,now).find(x=>x.researchStage===stage);if(!b)continue;out.boards++;lead+=(ts(b.kickoff)-ts(b.capturedAt))/3600000;out.legs+=b.legs.length;const grades=b.legs.map(p=>stat(b,p,rs.get(b.id),now));const n=grades.filter(Boolean).length,h=grades.filter(x=>x==='hit').length;out.graded+=n;out.hits+=h;const missing=b.legs.length-n;if(now<ts(b.kickoff))out.scheduledLegs+=missing;else if(now<=ts(b.kickoff)+3*3600000)out.awaitingResultWindowLegs+=missing;else out.dueUnverifiedLegs+=missing;if(n===b.legs.length){out.settledBoards++;out.perfectBoards+=Number(h===n);if(n===10){out.fullTenSettled++;out.fullTenPerfect+=Number(h===n)}}}
 out.meanLeadHours=out.boards?lead/out.boards:null;out.statAccuracy=out.graded?out.hits/out.graded:null;sports[sport][stage]=out}}
 return {schemaVersion:1,generatedAt:new Date(now).toISOString(),sports,marketVerified:false,productionWeightsChanged:false,note:'First immutable quality-screened research checkpoint per fixture and window; separate from exchange-verified boards. Actual lead times retained; no hindsight, market or joint probability claims.'};
}
function statisticalReport(boards,results,now){
 const clean=require('../dashboard/market-access.js').sportsOnly(boards).map(b=>({...b,legacyStatsOnly:b.sportsOnly!==true&&!b.researchOnly&&b.quotesAvailable===true}));
 return {...report(clean,results,[],now),contractAccess:'disabled'};
}
function publishArchive(root,now=Date.now()){
 const fs=require('node:fs'),path=require('node:path');
 function scan(kind){const rows=[];for(const sport of Object.keys(routes)){const dir=path.join(root,kind,sport);if(!fs.existsSync(dir))continue;for(const n of fs.readdirSync(dir).filter(x=>x.endsWith('.json')).sort()){const v=JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));if(!Array.isArray(v))throw Error('Invalid archived ledger: '+kind+'/'+sport+'/'+n);rows.push(...v)}}return rows}
 const result=statisticalReport(scan('predictions'),scan('results'),now);
 fs.writeFileSync(path.join(root,'parlay-audit.json'),JSON.stringify(result)+'\n');
 console.log(JSON.stringify({version:result.version,sports:Object.fromEntries(Object.entries(result.sports).map(([k,x])=>[k,{boards:x.boards,statLegs:x.statLegs,statHits:x.statHits,fullTenSettled:x.fullTenSettled,fullTenPerfect:x.fullTenPerfect,marketSettled:x.market.settled,marketHits:x.market.hits,unresolvedPairs:x.unresolvedPairs,pairs:x.pairs}]))}));
 return result;
}
if(require.main===module)publishArchive(require('node:path').join(__dirname,'../research-ledger/matchup-decisions'));
module.exports={statisticalReport,version,validBoard,firstBoards,stat,contract,report,publishArchive,researchReport};
