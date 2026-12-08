/* V4.4.1 — explain saved upset evidence without changing the pick or inventing a score. */
(function(root){'use strict';
const finite=Number.isFinite,esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=x=>Number(x.toFixed(1)).toString();
const football={
 'Overall yards/play matchup':'sustain drives by gaining more yards per play against the opposing defense',
 'Passing efficiency vs coverage proxy':'move the chains through efficient passing against the opponent’s defensive efficiency profile',
 'Rushing efficiency vs run defense':'establish the run against the opposing run defense and create manageable downs',
 'Sacks allowed vs sacks generated':'protect the quarterback and disrupt the opposing passing game in the sack matchup',
 'Turnover differential':'win the possession battle by limiting giveaways and creating takeaways',
 'Third-down conversion matchup':'extend drives and get stops on third down',
 'Red-zone conversion matchup':'finish scoring drives more efficiently in the red zone',
 'Reported QB1 passing efficiency':'capitalize on the reported quarterback efficiency edge, if that quarterback starts',
 'EPA/play':'create more efficient offensive possessions',
 'Success rate':'stay ahead of the chains with more consistent plays'
};
const individual={
 'serve':'hold service games and limit break opportunities','return':'pressure opposing service games and create break chances','surface':'use the court-surface performance advantage','opponent':'translate the stronger opponent-adjusted record into this matchup','form':'carry recent performance into the contest','striking':'win striking exchanges and limit clean opposing strikes','wrestling':'control grappling exchanges and dictate where the fight takes place','durability':'maintain effectiveness as the contest progresses','late-round':'maintain output later in the fight','finishing':'capitalize on finishing opportunities','rest':'use the preparation or recovery advantage','inactivity':'avoid the disadvantages associated with inactivity'};
function name(c){return c?.team?.displayName||''}
function facts(e,sport){const p=e.forecast||{},g=e.game||{},a=g.competitors?.find(c=>c.homeAway==='away'),h=g.competitors?.find(c=>c.homeAway==='home'),side=['away','home'].includes(e.side)?e.side:null,other=side==='away'?'home':'away',u=side==='away'?a:h,v=side==='away'?h:a;
 if(!side||!a||!h||String(u?.team?.id)!==String(e.underdogId)||name(u)!==e.underdog||name(v)!==e.favorite)return {why:'Archived matchup details are insufficient to explain this upset.',risk:'The archived team identities could not be verified.'};
 const c=p.comparison||{},m=p.soccerIntelligence||{},label=['nba','ncaab'].includes(sport)?'points/game':sport==='soccer'||sport==='nhl'?'goals/game':sport==='mlb'?'runs/game':'points/game',paths=[],risks=[];
 const add=(arr,x)=>{if(x&&!arr.includes(x))arr.push(x)};
 const validPair=(x,y)=>finite(x)&&finite(y)&&x>=0&&y>=0;
 if(['nfl','ncaa'].includes(sport)){
  const direction=side==='home'?1:-1,fs=(p.nflIntelligence?.factors||[]).filter(x=>finite(x.edge)&&finite(x.sample)&&x.sample>=3&&football[x.label]);
  const positive=fs.filter(x=>x.edge*direction>.05).sort((a,b)=>Math.abs(b.edge)-Math.abs(a.edge)),negative=fs.filter(x=>x.edge*direction<-.05).sort((a,b)=>Math.abs(b.edge)-Math.abs(a.edge));
  if(positive.length)add(paths,'The saved '+positive[0].sample+'-game matchup indicator favors '+e.underdog+' in '+positive[0].label.toLowerCase()+'. The upset path is to '+football[positive[0].label]+'.');
  if(positive.length>1)add(paths,'A second route is to '+football[positive[1].label]+'.');
  if(negative.length)add(risks,e.favorite+' has the stronger '+negative[0].label.toLowerCase()+' indicator; '+e.underdog+' must overcome that advantage.');
 }
 if(sport==='soccer'){
  if(validPair(m[side+'Attack'],m[other+'Attack'])&&m[side+'Attack']>m[other+'Attack'])add(paths,e.underdog+' has the stronger opponent-adjusted attack ('+fmt(m[side+'Attack'])+' vs '+fmt(m[other+'Attack'])+'); the upset path is to turn that chance-creation edge into goals.');
  if(validPair(m[side+'Defense'],m[other+'Defense'])&&m[side+'Defense']<m[other+'Defense'])add(paths,'Its lower opponent-adjusted defensive allowance ('+fmt(m[side+'Defense'])+' vs '+fmt(m[other+'Defense'])+') offers a route to limiting '+e.favorite+'’s chances.');
  if(validPair(m[side+'Xg'],m[other+'Xg'])&&m[side+'Xg']<m[other+'Xg'])add(risks,e.favorite+' has the higher modeled goal expectation ('+fmt(m[other+'Xg'])+' vs '+fmt(m[side+'Xg'])+').');
  const layer=(m.layer2Factors||[]).filter(x=>x.side===side&&typeof x.note==='string'&&x.note.trim());
  if(!paths.length&&layer.length)add(paths,'Saved tactical observation: '+layer[0].note.slice(0,240));
 }
 if(!['tennis','ufc'].includes(sport)){
  if(validPair(c[side+'Scored'],c[other+'Scored'])&&c[side+'Scored']>c[other+'Scored'])add(paths,e.underdog+' recently averaged '+fmt(c[side+'Scored'])+' '+label+' versus '+fmt(c[other+'Scored'])+' for '+e.favorite+'; maintaining that production is a route to an upset.');
  if(validPair(c[side+'Allowed'],c[other+'Allowed'])&&c[side+'Allowed']<c[other+'Allowed'])add(paths,'Its recent defense allowed '+fmt(c[side+'Allowed'])+' '+label+' versus '+fmt(c[other+'Allowed'])+'; limiting the favorite’s scoring would improve the upset path.');
  if(validPair(c[side+'Rest'],c[other+'Rest'])&&c[side+'Rest']>c[other+'Rest'])add(paths,'The saved schedule gives '+e.underdog+' '+fmt(c[side+'Rest'])+' rest days versus '+fmt(c[other+'Rest'])+'; that may help sustain performance.');
  if(validPair(c[side+'Allowed'],c[other+'Allowed'])&&c[side+'Allowed']>c[other+'Allowed'])add(risks,e.favorite+' recently allowed fewer '+label+' ('+fmt(c[other+'Allowed'])+' vs '+fmt(c[side+'Allowed'])+').');
 }else{
  const direction=side==='away'?1:-1,fs=(p.factors||p.features||[]).filter(x=>typeof x.label==='string'&&finite(x.value)),pos=fs.filter(x=>x.value*direction>0).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value)),neg=fs.filter(x=>x.value*direction<0).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));
  for(const x of pos.slice(0,2)){const key=Object.keys(individual).find(k=>x.label.toLowerCase().includes(k));add(paths,'The saved model favors '+e.underdog+' on '+x.label.toLowerCase()+(key?'; the upset path is to '+individual[key]:'; that edge would need to translate into the contest')+'.')}
  if(neg.length)add(risks,e.favorite+' has the stronger '+neg[0].label.toLowerCase()+' signal.');
 }
 if(!paths.length){const signal=(e.signals||[]).find(x=>typeof x==='string'&&football[x]);if(signal)add(paths,'The recorded upset signal is '+signal.toLowerCase()+'. To win, '+e.underdog+' would need to '+football[signal]+'.');else add(paths,'The archived board records '+((e.signals||[]).filter(x=>typeof x==='string').slice(0,2).join(' and ')||'a model ranking')+', but does not retain enough supporting detail for a more specific explanation.')}
 if(!risks.length&&p.winner&&p.winner!==e.underdog)add(risks,'The original model favors '+p.winner+'; this is a possible upset rather than the baseline prediction.');
 return {why:paths.slice(0,2).join(' '),risk:risks[0]||'The matchup advantages still need to translate into actual performance.'}
}
function score(e){const p=e.forecast||{},a=e.game?.competitors?.find(x=>x.homeAway==='away'),h=e.game?.competitors?.find(x=>x.homeAway==='home');if(!finite(p.awayScore)||!finite(p.homeScore)||p.awayScore<0||p.homeScore<0||!a||!h)return null;const winner=p.awayScore>p.homeScore?name(a):p.homeScore>p.awayScore?name(h):'Draw';return {text:fmt(p.awayScore)+'–'+fmt(p.homeScore),winner,agrees:winner===e.underdog&&p.winner===e.underdog}}
function card(e,i,sport,source=''){const g=e.game||{},p=e.forecast||{},a=g.competitors?.find(x=>x.homeAway==='away'),h=g.competitors?.find(x=>x.homeAway==='home');if(!a||!h)return '';
 const color=c=>/^[0-9a-f]{6}$/i.test(c?.team?.color||'')?'#'+c.team.color:'#a6adbb',jersey=c=>'<span class="v374-match-team" style="--match-color:'+color(c)+'"><i class="v374-stripe" aria-hidden="true"></i>'+(/^https:\/\//.test(c.team?.logo||'')?'<img loading="lazy" src="'+esc(c.team.logo)+'" alt="">':'')+'<span>'+esc(name(c))+'</span></span>',date=new Date(e.date).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).replace(', ',' at '),s=score(e),x=facts(e,sport),rank=finite(e.rankScore)?Math.round(e.rankScore*100)+'/100':'—',market=finite(e.marketProbability)?Math.round(e.marketProbability*100)+'%':'—',gap=e.calibrated===true&&finite(e.gap)?(e.gap>=0?'+':'')+(e.gap*100).toFixed(1)+' pp':null;
 return '<button type="button" class="game-row v374-winner-card upset-full-card" data-game="'+esc(e.id)+'" data-upset-entry="'+i+'"'+(g.competitors?.filter(c=>name(c)===e.underdog).length===1?' data-saved-pick="'+esc(g.competitors.find(c=>name(c)===e.underdog).team.id)+'"':'')+' style="--away-color:'+color(a)+';--home-color:'+color(h)+'"><span class="v374-topline"><span class="v374-rank">'+(i+1)+'</span><span class="v374-matchup">'+jersey(a)+jersey(h)+'<span class="v374-kickoff">'+esc(date)+' PT'+(source?' · '+esc(source):'')+'</span></span></span><span class="v374-forecast"><span class="v374-projection-label">'+(p.winner===e.underdog&&(!s||s.agrees)?'Projected upset winner':'Potential upset winner')+'</span><strong>'+esc(e.underdog)+'</strong>'+(s?'<span class="v374-predscore">'+(s.agrees?'Projected score: ':'Baseline score: ')+esc(s.text)+'</span>':'')+'</span><span class="v374-why upset-evidence"><b>Model rank</b> '+rank+' <span>·</span> <b>Kalshi midpoint</b> '+market+(gap?' <span>·</span> <b>Estimate gap*</b> '+gap:'')+'</span>'+(p.winner&&p.winner!==e.underdog?'<p class="v374-why">Original projected winner: '+esc(p.winner)+'</p>':'')+'<p class="v374-why"><b>Why the upset can happen:</b> '+esc(x.why)+'</p><p class="v374-why"><b>Main risk:</b> '+esc(x.risk)+'</p>'+(e.revision?'<p class="v374-why">Pregame update: '+esc(e.revision.status==='supported'?'Still supported':'No longer qualifies')+' · original pick retained</p>':'')+'<span class="v374-open">View matchup details ›</span></button>'
}
const api={facts,score,card};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyUpsetExplanation=api;
})(typeof window!=='undefined'?window:globalThis);
