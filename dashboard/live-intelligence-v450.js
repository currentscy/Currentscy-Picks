/* V4.5.0: independent NFL live evidence and prospective score challenger. */
(function(root){
'use strict';
const VERSION='nfl-v450-opponent-adjusted-shadow-v1',finite=Number.isFinite,stamp=Date.parse;
const num=x=>x!==null&&x!==undefined&&x!==''&&finite(Number(x))?Number(x):null;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function sides(g){const out={};for(const c of g?.competitors||[]){if(!['away','home'].includes(c.homeAway)||out[c.homeAway]||!c.team?.id)return null;out[c.homeAway]=String(c.team.id)}return out.away&&out.home&&out.away!==out.home?out:null}
function candidate(g,p,records,now=Date.now()){
 const ids=sides(g),kick=stamp(g?.date);if(!ids||!finite(kick)||now>=kick||!finite(p?.awayScore)||!finite(p?.homeScore))return null;
 const cutoff=Math.min(now,kick),valid=r=>finite(stamp(r.date))&&stamp(r.date)<cutoff&&finite(r.scored)&&finite(r.allowed)&&r.scored>=0&&r.allowed>=0;
 const history=id=>(records.get(String(id))||[]).filter(valid).sort((a,b)=>stamp(b.date)-stamp(a.date));
 const pool=[...records.values()].flat().filter(valid);if(pool.length<40)return null;
 const league=mean(pool.map(x=>x.scored));if(league<10||league>40)return null;
 const team=id=>{const rows=history(id).slice(0,8);if(rows.length<3)return null;let matched=0;const corrected=rows.map(r=>{const opp=history(r.opponentId).filter(o=>stamp(o.date)<stamp(r.date)).slice(0,8);if(opp.length<3)return {attack:r.scored,defense:r.allowed};matched++;return {attack:r.scored-(mean(opp.map(x=>x.allowed))-league)*.5,defense:r.allowed-(mean(opp.map(x=>x.scored))-league)*.5}});if(matched<2)return null;const shrink=rows.length/(rows.length+4);return {n:rows.length,matched,attack:league+shrink*(mean(corrected.map(x=>x.attack))-league),defense:league+shrink*(mean(corrected.map(x=>x.defense))-league)}};
 const a=team(ids.away),h=team(ids.home);if(!a||!h)return null;
 const away=Math.max(0,Math.round((a.attack+h.defense)/2-.75)),home=Math.max(0,Math.round((h.attack+a.defense)/2+.75));
 return {version:VERSION,capturedAt:new Date(now).toISOString(),kickoff:new Date(kick).toISOString(),awayId:ids.away,homeId:ids.home,away,home,baselineAway:p.awayScore,baselineHome:p.homeScore,leaguePoints:league,awaySample:a.n,homeSample:h.n,opponentMatches:[a.matched,h.matched],active:false};
}
function observation(g,j,now=Date.now()){
 const ids=sides(g),c=j?.header?.competitions?.[0],kick=stamp(g?.date);if(!ids||!c||String(c.id||j.header?.id)!==String(g.id)||stamp(c.date)!==kick||now<kick||c.competitors?.length!==2)return null;
 const a=c.competitors.find(x=>x.homeAway==='away'),h=c.competitors.find(x=>x.homeAway==='home');
 if(String(a?.team?.id||a?.id)!==ids.away||String(h?.team?.id||h?.id)!==ids.home)return null;
 const status=c.status||{},type=status.type||{},final=type.completed===true&&type.state==='post';
 if(!final&&type.state!=='in')return null;
 if(/cancel|abandon|postpon|suspend|forfeit/i.test(type.description||''))return null;
 const away=num(a.score),home=num(h.score);if(!Number.isInteger(away)||!Number.isInteger(home)||away<0||home<0)return null;
 const sit=j.situation||{},pos=String(sit.possession||'');
 return {gameId:String(g.id),kickoff:g.date,awayId:ids.away,homeId:ids.home,away,home,final,period:num(status.period),clock:typeof status.displayClock==='string'?status.displayClock:null,possession:[ids.away,ids.home].includes(pos)?pos:null,downDistance:typeof sit.downDistanceText==='string'?sit.downDistanceText:null,lastPlay:typeof sit.lastPlay?.text==='string'?sit.lastPlay.text.slice(0,250):null,observedAt:new Date(now).toISOString(),source:'ESPN summary'};
}
function evaluate(rows){
 const clean=rows.filter(r=>r&&finite(stamp(r.kickoff))&&[r.away,r.home,r.baselineAway,r.baselineHome,r.actualAway,r.actualHome].every(finite)).sort((a,b)=>stamp(a.kickoff)-stamp(b.kickoff)),unique=[...new Map(clean.map(r=>[r.gameId+'|'+r.kickoff,r])).values()];
 const metric=xs=>{if(!xs.length)return null;let base=0,challenger=0,baseMargin=0,challengerMargin=0,baseWins=0,challengerWins=0;for(const r of xs){base+=Math.abs(r.baselineAway-r.actualAway)+Math.abs(r.baselineHome-r.actualHome);challenger+=Math.abs(r.away-r.actualAway)+Math.abs(r.home-r.actualHome);const actual=r.actualHome-r.actualAway,b=r.baselineHome-r.baselineAway,c=r.home-r.away;baseMargin+=Math.abs(b-actual);challengerMargin+=Math.abs(c-actual);baseWins+=Number(Math.sign(b)===Math.sign(actual));challengerWins+=Number(Math.sign(c)===Math.sign(actual))}return {n:xs.length,baselineMAE:base/(2*xs.length),challengerMAE:challenger/(2*xs.length),baselineMarginMAE:baseMargin/xs.length,challengerMarginMAE:challengerMargin/xs.length,baselineWinnerAccuracy:baseWins/xs.length,challengerWinnerAccuracy:challengerWins/xs.length}};
 const cut=unique[Math.floor(unique.length*2/3)]?.kickoff,train=metric(unique.filter(r=>stamp(r.kickoff)<stamp(cut))),holdout=metric(unique.filter(r=>stamp(r.kickoff)>=stamp(cut)));
 const improves=x=>x&&x.challengerMAE<=x.baselineMAE*.95&&x.challengerMarginMAE<=x.baselineMarginMAE&&x.challengerWinnerAccuracy>=x.baselineWinnerAccuracy;
 return {version:VERSION,total:unique.length,train,holdout,eligibleForReview:!!(train?.n>=100&&holdout?.n>=50&&improves(train)&&improves(holdout)),active:false};
}
const api={VERSION,candidate,observation,evaluate,sides};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyLive450=api;
})(typeof window!=='undefined'?window:globalThis);
