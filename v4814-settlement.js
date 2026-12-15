/* V4.8.14: display immutable picks against verified published results. */
(function(root){'use strict';
const stamp=x=>Date.parse(x),validScore=x=>typeof x==='number'&&Number.isInteger(x)&&x>=0;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function grade(report,scope,g,winner,kind,capturedAt,now=Date.now()){
 const kick=stamp(g?.date),cap=stamp(capturedAt);
 if(!Number.isFinite(kick)||!Number.isFinite(cap)||cap>=kick||kick>now||!winner)return null;
 const sides=g.competitors||[],a=sides.find(x=>x.homeAway==='away'),h=sides.find(x=>x.homeAway==='home');
 const ai=String(a?.team?.id??''),hi=String(h?.team?.id??'');
 if(sides.length!==2||!ai||!hi||ai===hi)return null;
 const pick=sides.filter(x=>x.team?.displayName===winner);
 const draw=/^Draw(?: most likely)?$/i.test(winner);
 if(pick.length!==1&&!draw)return null;
 const pid=draw?'draw':String(pick[0].team.id);
 const r=report?.scopes?.[scope],rows=kind==='upset'?r?.recentUpsets:r?.recent;
 const found=(rows||[]).filter(x=>x.kind===kind&&String(x.gameId)===String(g.id)&&stamp(x.kickoff)===kick&&stamp(x.capturedAt)<kick&&(x.winner===winner||draw&&/^Draw(?: most likely)?$/i.test(x.winner||''))&&(!x.winnerId||String(x.winnerId)===pid)&&['hit','miss','void'].includes(x.status));
 const verified=found.filter(x=>x.status==='void'||Object.keys(x.actual||{}).length===2&&validScore(x.actual[ai])&&validScore(x.actual[hi]));
 if(!verified.length)return null;
 const x=verified[0];if(verified.some(y=>y.status!==x.status||y.actual?.[ai]!==x.actual?.[ai]||y.actual?.[hi]!==x.actual?.[hi]))return null;
 if(x.status==='void')return {status:'void'};
 const av=x.actual[ai],hv=x.actual[hi],actual=av>hv?ai:hv>av?hi:'draw';
 // Individual matches may publish result semantics other than numeric team scores.
 if(!['tennis','ufc'].includes(scope)&&((actual===pid)!==(x.status==='hit')))return null;
 return {status:x.status,away:av,home:hv,actualWinner:actual==='draw'?'Draw':(actual===ai?a:h).team.displayName};
}
function panel(result,g,p){
 if(!result)return '';
 const status=result.status,voided=status==='void',label=voided?'VOID':status==='hit'?'✓ HIT':'✕ MISS';
 const av=result.away,hv=result.home,hasScore=validScore(av)&&validScore(hv);
 const projected=Number.isFinite(p?.awayScore)&&Number.isFinite(p?.homeScore);
 return '<span class="v4814-settlement" data-grade="'+status+'"><strong>'+label+'</strong>'+(!voided&&hasScore?'<span>Final: '+esc(g.competitors.find(x=>x.homeAway==='away')?.team?.abbreviation||'Away')+' '+av+'–'+hv+' '+esc(g.competitors.find(x=>x.homeAway==='home')?.team?.abbreviation||'Home')+'</span>':'')+(!voided&&hasScore&&projected?'<small>Projected total '+(p.awayScore+p.homeScore)+' · actual '+(av+hv)+' · '+(p.awayScore+p.homeScore===av+hv?'exact total':'total missed')+'</small>':'')+'</span>';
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
const api={grade,panel,ncaaFixtures,verifySummary};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyV4814=api;
})(typeof window!=='undefined'?window:globalThis);
