/* V4.8.14: display immutable picks against verified published results. */
(function(root){'use strict';
const stamp=x=>Date.parse(x),validScore=x=>typeof x==='number'&&Number.isInteger(x)&&x>=0;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stampValid=x=>Number.isFinite(stamp(x));
const individual=scope=>['tennis','ufc'].includes(scope),soccer=scope=>String(scope).startsWith('soccer:');
const id=x=>String(x??'');
function grade(report,scope,g,winner,kind,capturedAt,now=Date.now()){
 const kick=stamp(g?.date),cap=stamp(capturedAt);
 if(!Number.isFinite(kick)||!Number.isFinite(cap)||cap>=kick||cap>now||kick>now||!winner)return null;
 const sides=g.competitors||[],a=sides.find(x=>x.homeAway==='away'),h=sides.find(x=>x.homeAway==='home');
 const ai=id(a?.team?.id),hi=id(h?.team?.id);
 if(sides.length!==2||!ai||!hi||ai===hi)return null;
 const pick=sides.filter(x=>x.team?.displayName===winner);
 const draw=soccer(scope)&&/^Draw(?: most likely)?$/i.test(winner);
 if(pick.length!==1&&!draw)return null;
 const pid=draw?'draw':id(pick[0].team.id);
 const r=report?.scopes?.[scope],rows=kind==='upset'?r?.recentUpsets:kind==='top'?(r?.recentTop||r?.recent):r?.recent;
 const found=(rows||[]).filter(x=>x.kind===kind&&id(x.gameId)===id(g.id)&&stamp(x.kickoff)===kick&&(stamp(x.capturedAt)===cap||stamp(x.boardPublishedAt)===cap)&&stamp(x.capturedAt)<kick&&(x.winner===winner||draw&&/^Draw(?: most likely)?$/i.test(x.winner||''))&&(!x.winnerId||id(x.winnerId)===pid)&&(!x.sourcePath||!g.sourcePath||x.sourcePath===g.sourcePath)&&(!x.sides||x.sides.length===2&&x.sides.some(y=>y.side==='away'&&id(y.id)===ai)&&x.sides.some(y=>y.side==='home'&&id(y.id)===hi))&&(!x.observedAt||stamp(x.observedAt)>=kick&&stamp(x.observedAt)<=now)&&['hit','miss','void'].includes(x.status));
 const resolved=found.flatMap(x=>{
  if(x.status==='void')return [{status:'void',detail:x.review||null}];
  if(soccer(scope)&&x.regulationVerified===false)return [];
  const hasScore=Object.keys(x.actual||{}).length===2&&validScore(x.actual[ai])&&validScore(x.actual[hi]);
  const av=hasScore?x.actual[ai]:null,hv=hasScore?x.actual[hi]:null;
  const outcome=individual(scope)?id(x.actualWinnerId):!hasScore?null:av>hv?ai:hv>av?hi:soccer(scope)?'draw':null;
  if(![ai,hi,'draw'].includes(outcome)||outcome==='draw'&&!soccer(scope)||x.actualWinnerId&&id(x.actualWinnerId)!==outcome||x.actualOutcome&&id(x.actualOutcome)!==outcome||(outcome===pid)!==(x.status==='hit'))return [];
  return [{status:x.status,away:av,home:hv,actualWinner:outcome==='draw'?'Draw':(outcome===ai?a:h).team.displayName}];
 });
 const signature=x=>JSON.stringify([x.status,x.away,x.home,x.actualWinner]);
 return resolved.length===found.length&&resolved.length&&resolved.every(x=>signature(x)===signature(resolved[0]))?resolved[0]:null;
}
function pending(g,capturedAt,now=Date.now()){
 const kick=stamp(g?.date),cap=stamp(capturedAt);
 return Number.isFinite(kick)&&Number.isFinite(cap)&&cap<kick&&cap<=now&&kick<=now?{status:'pending'}:null;
}
function panel(result,g,p){
 if(!result)return '';
 const status=result.status,voided=status==='void',pending=status==='pending',label=voided?'VOID':pending?'Awaiting verified result':status==='hit'?'✓ HIT':'✕ MISS';
 const av=result.away,hv=result.home,hasScore=validScore(av)&&validScore(hv);
 const projected=Number.isFinite(p?.awayScore)&&Number.isFinite(p?.homeScore);
 return '<span class="v4814-settlement" data-grade="'+status+'"><strong>'+label+'</strong>'+(!voided&&!pending&&hasScore?'<span>Final: '+esc(g.competitors.find(x=>x.homeAway==='away')?.team?.abbreviation||'Away')+' '+av+'–'+hv+' '+esc(g.competitors.find(x=>x.homeAway==='home')?.team?.abbreviation||'Home')+'</span>':'')+(!voided&&!pending&&!hasScore&&result.actualWinner?'<span>Winner: '+esc(result.actualWinner)+'</span>':'')+(!voided&&hasScore&&projected?'<small>Projected total '+(p.awayScore+p.homeScore)+' · actual '+(av+hv)+' · '+(p.awayScore+p.homeScore===av+hv?'exact total':'total missed')+'</small>':'')+'</span>';
}
function playerKey(p){return [p.gameId,p.playerId,p.metric,p.line??p.threshold,p.direction||'over'].map(id).join(':')}
function playerGrade(p,rows,now=Date.now()){
 const line=p?.line??p?.threshold,dir=p?.direction||'over',key=playerKey(p||{}),kick=stamp(p?.date),found=(rows||[]).filter(q=>q.key===key);
 if(!p?.gameId||!p.playerId||!p.metric||!Number.isInteger(line)||line<1||!['over','under'].includes(dir)||!Number.isFinite(kick)||kick>now||found.length!==1)return null;
 const q=found[0],at=stamp(q.observedAt),valid=Number.isFinite(at)&&at>=kick&&at<=now&&q.marketSettlement===false;
 if(!valid)return null;
 if(q.status==='void')return q;
 if(!['hit','miss'].includes(q.status)||!Number.isInteger(q.actual)||q.actual<0&&!['passYds','rushYds','recYds'].includes(p.metric)||(dir==='under'?q.actual<line:q.actual>=line)!==(q.status==='hit'))return null;
 return q;
}
function playerCounts(rows,now=Date.now()){
 const out={hit:0,miss:0,void:0,pending:0,scheduled:0};
 for(const x of rows||[]){const status=x.grade?.status;if(['hit','miss','void'].includes(status))out[status]++;else out[stamp(x.pick?.date)>now?'scheduled':'pending']++;}
 return out;
}
function ncaaFixtures(ledger,season,id,start,kickoff,now=Date.now()){
 if(ledger?.version!=='ncaa-fbs-unified-season-v1'||ledger.season!==season||ledger.membershipVerified!==true)return [];
 return Object.entries(ledger.games||{}).flatMap(([gid,g])=>{
 const t=stamp(g.kickoff),a=String(g.awayId),h=String(g.homeId);
 if(!/^\d+$/.test(gid)||g.state!=='final'||!['official_or_cfbd','espn_same_upstream'].includes(g.verification)||!Number.isFinite(t)||t<start||t>=kickoff||t>now||a===h||![a,h].includes(String(id))||!Array.isArray(g.scores)||g.scores.length!==2||!g.scores.every(validScore))return [];
 return [{id:gid,date:g.kickoff,ledgerFinal:true,competitions:[{competitors:[{team:{id:a},homeAway:'away',score:g.scores[0]},{team:{id:h},homeAway:'home',score:g.scores[1]}],status:{type:{completed:true}}}]}];
 });
}
function verifySummary(sum,event,id){
 const c=sum?.header?.competitions?.[0],actual=c?.competitors||[],expected=event.competitions?.[0]?.competitors||[];
 if(!c||String(c.id??sum.header?.id)!==String(event.id)||c.status?.type?.completed!==true||actual.length!==2||expected.length!==2||!/final|completed/i.test(c.status.type.description||c.status.type.name||'')||/cancel|postpon|forfeit|abandon|suspend/i.test(c.status.type.description||c.status.type.name||''))return false;
 if(!expected.every(x=>actual.some(y=>String(y.team?.id??y.id)===String(x.team?.id)&&y.homeAway===x.homeAway&&y.score!=null&&String(y.score).trim()!==''&&validScore(Number(y.score))&&(!event.ledgerFinal||Number(y.score)===Number(x.score)))))return false;
 return actual.some(x=>String(x.team?.id??x.id)===String(id));
}
const api={grade,pending,panel,playerKey,playerGrade,playerCounts,ncaaFixtures,verifySummary};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyV4814=api;
})(typeof window!=='undefined'?window:globalThis);
