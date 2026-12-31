/* V4.2.27: independent upset classification, no implied calibration. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CurrentscyUpsets=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const VERSION='upset-v4.2.27',finite=Number.isFinite,stamp=x=>typeof x==='number'?x:Date.parse(x);
const SERIES={nba:['KXNBAGAME'],ncaab:['KXNCAAMBGAME','KXNCAABGAME'],ncaa:['KXNCAAFGAME'],nhl:['KXNHLGAME'],mlb:['KXMLBGAME'],tennis:['KXATPMATCH','KXWTAMATCH','KXATPGAME','KXWTAGAME'],ufc:['KXUFCFIGHT','KXUFCGAME']};
const norm=x=>String(x||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const price=x=>x===null||x===undefined||x===''?null:finite(Number(x))&&Number(x)>=0&&Number(x)<=1?Number(x):null;
function sides(g){const c=g?.competitors||[],a=c.find(x=>x.homeAway==='away'),h=c.find(x=>x.homeAway==='home');return c.length===2&&a?.team?.id&&h?.team?.id&&String(a.team.id)!==String(h.team.id)&&a.team.displayName&&h.team.displayName?{away:a.team,home:h.team}:null}
function day(x){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(x)).filter(x=>['year','month','day'].includes(x.type)).sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(x=>x.value).join('')}
function dateToken(x){const d=new Date(x);return String(d.getUTCFullYear()).slice(2)+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.getUTCMonth()]+String(d.getUTCDate()).padStart(2,'0')}
const cityLabels={nba:{'LA Clippers':'Los Angeles C','Los Angeles Clippers':'Los Angeles C','Los Angeles Lakers':'Los Angeles L'},nhl:{'New York Islanders':'New York I','New York Rangers':'New York R'}};
const collegeLabels={'2447':'Nicholls St.','3134':'Champion Christian College','2630':'Tennessee-Martin','399':'University at Albany','2908':'USC Upstate','2433':'Louisiana-Monroe','2582':'Southern University'};
function exactSide(label,s,sport){const n=norm(label);if(!n)return null;const hits=['away','home'].filter(k=>{const t=s[k],names=['tennis','ufc'].includes(sport)?[t.displayName,t.fullName]:[t.displayName,t.shortDisplayName,t.name,t.abbreviation,t.location,cityLabels[sport]?.[t.displayName]];if(sport==='ncaa'||sport==='ncaab'){
  if(sport==='ncaab')names.push(collegeLabels[t.id]);
  if(/ State$/.test(t.location||''))names.push(t.location.replace(/ State$/,' St.'));
 }return names.some(x=>norm(x)===n&&n.length>=2)});return hits.length===1?hits[0]:null}
// UFC prefixes numbered cards. Tennis titles often contain only surnames.
// The two actual contract labels must still match full participant names.
function titleSide(label,s,sport){
 const exact=exactSide(label,s,sport);
 if(exact||sport!=='tennis')return exact;
 const words=x=>String(x||'').trim().split(/\s+/),parts=words(label);
 const hits=['away','home'].filter(k=>[s[k].displayName,s[k].fullName].some(name=>{
  const full=words(name);
  return full.length>parts.length&&norm(label).length>1&&norm(full.slice(-parts.length).join(' '))===norm(label);
 }));
 return hits.length===1?hits[0]:null;
}
function marketFor(g,sport,events,observedAt,live=false){const s=sides(g),kick=stamp(g?.date),at=stamp(observedAt);if(!s||!finite(kick)||!finite(at)||(live?at<kick:at>=kick))return null;const local=day(kick),tokens=[dateToken(kick),dateToken(Date.UTC(+local.slice(0,4),+local.slice(4,6)-1,+local.slice(6)))],matches=[];
 for(const e of events||[]){if(!SERIES[sport]?.includes(e.series_ticker)||!tokens.some(x=>String(e.event_ticker).startsWith(e.series_ticker+'-'+x))||e.markets?.length!==2)continue;
  const title=sport==='ufc'?String(e.title||'').replace(/^(?:UFC\s+)?(?:\d{1,4}|Fight Night)\s*:\s*/i,''):String(e.title||'');
  const names=title.replace(/\s*[-–:]\s*(winner|game winner|match winner|fight winner)$/i,'').replace(/\s+(?:game|match|fight)?\s*winner$/i,'').split(/\s+(?:vs\.?|v\.?|@)\s+/i.test(e.title)?/\s+(?:vs\.?|v\.?|@)\s+/i:/\s+at\s+/i),pair=names.map(x=>titleSide(x,s,sport));
  if(pair.length!==2||pair.some(x=>!x)||pair[0]===pair[1])continue;
  const q={};let valid=true;
  for(const m of e.markets){const k=exactSide(m.yes_sub_title||m.subtitle,s,sport),bid=price(m.yes_bid_dollars),ask=price(m.yes_ask_dollars),u=stamp(m.updated_time);if(!k||q[k]||m.event_ticker!==e.event_ticker||!['active','open'].includes(m.status)||bid===null||ask===null||ask<=0||ask>=1||m.yes_ask_size_fp!=null&&!(Number(m.yes_ask_size_fp)>0)||ask<bid||ask-bid>.120000001||(finite(u)&&(u>at||(!live&&u>=kick)))){valid=false;break}q[k]={ticker:m.ticker,bid,ask,mid:(bid+ask)/2}}
  if(!valid||!q.away||!q.home)continue;const sum=q.away.mid+q.home.mid;if(sum<.85||sum>1.15)continue;matches.push({source:'Kalshi public markets',eventTicker:e.event_ticker,observedAt,quotes:q,normalized:{away:q.away.mid/sum,home:q.home.mid/sum}});
 }return matches.length===1?matches[0]:null}
function uniqueDailyFixture(g,games){const s=sides(g);if(!s)return false;const ids=[String(s.away.id),String(s.home.id)].sort().join('|'),date=day(g.date);return (games||[]).filter(x=>{const a=sides(x);return a&&day(x.date)===date&&[String(a.away.id),String(a.home.id)].sort().join('|')===ids}).length===1}
function eligible(g,now){return !!(sides(g)&&g.id&&finite(stamp(g.date))&&stamp(g.date)>now&&!g.completed&&!/final|complete|cancel|postpon|abandon|suspend|in progress|halftime|live/i.test(g.status||''))}
function modelSide(s,p){return ['away','home'].find(k=>p.winnerId!=null?String(p.winnerId)===String(s[k].id):p.winner===s[k].displayName)}
function support(p,side,sport){const c=p.comparison||{},other=side==='away'?'home':'away',m=p.soccerIntelligence,sign=side==='home'?1:-1,items=[];
 const add=(label,a,b,low=false)=>{if(finite(a)&&finite(b)&&(low?a<b:a>b))items.push(label)};
 if(sport==='soccer'&&m){add('Opponent-adjusted attack',m[side+'Attack'],m[other+'Attack']);add('Opponent-adjusted defense',m[side+'Defense'],m[other+'Defense'],true);for(const f of m.layer2Factors||[])if(f.side===side&&f.note)items.push(String(f.note).slice(0,110))}
 for(const f of p.nflIntelligence?.factors||[])if(finite(f.edge)&&f.edge*sign>.05&&f.label)items.push(f.label);
 if(sport==='ncaa'&&p.ncaaOffense?.policy==='ncaa-offense-phase1-v1'&&p.ncaaOffense.active&&finite(p.ncaaOffense.edge)&&p.ncaaOffense.edge*(-sign)>.05)items.push('Verified college offensive efficiency matchup');
 if(sport==='ncaa'&&p.ncaaOffense?.quarterback?.active&&finite(p.ncaaOffense.quarterback.appliedAdjustment)&&p.ncaaOffense.quarterback.appliedAdjustment*(-sign)>0)items.push('Recent primary passer execution residual');
 if(sport==='ncaa'&&p.ncaaOffense?.runningBack?.active&&finite(p.ncaaOffense.runningBack.appliedAdjustment)&&p.ncaaOffense.runningBack.appliedAdjustment*(-sign)>0)items.push('Observed running role efficiency residual');
 if(sport==='tennis'||sport==='ufc'){const index=side==='away'?0:1;for(const f of p.factors||p.features||[])if(finite(f.value)&&f.value*(index===0?1:-1)>0&&f.label)items.push(f.label)}
 add('Recent scoring advantage',c[side+'Scored'],c[other+'Scored']);add('Recent defensive advantage',c[side+'Allowed'],c[other+'Allowed'],true);add('Rest advantage',c[side+'Rest'],c[other+'Rest']);
 return [...new Set(items)].slice(0,3)}
function candidate(g,p,market,sport,now){if(!eligible(g,now)||!p||!market)return null;const s=sides(g),q=market.normalized,at=stamp(market.observedAt);if(!q||!['away','home'].every(k=>finite(q[k])&&q[k]>=0&&q[k]<=1)||!finite(at)||at>now||at>=stamp(g.date)||now-at>24*3600000)return null;
 const soccer=sport==='soccer';if(soccer&&(!finite(q.draw)||q.draw<0||q.draw>1))return null;const sum=q.away+q.home+(soccer?q.draw:0);if(Math.abs(sum-1)>.01)return null;
 const side=q.away<q.home?'away':'home',other=side==='away'?'home':'away';if(q[other]-q[side]<.02||(soccer&&q[other]<=q.draw))return null;
 const m=p.soccerIntelligence,sim=p.eventSimulation,ms=modelSide(s,p),signals=support(p,side,sport);let estimate=null,rank=null;
 if(sport==='tennis'||sport==='ufc'){
  if(!ms||!finite(p.rankScore)||p.rankScore<0||p.rankScore>1||!signals.length||p.eligible===false)return null;
  // Signed evidence ranking, not a synthetic probability. Only model-backed reversal.
  if(ms!==side)return null;rank=p.rankScore;
 }else{
  if(soccer){if(!m||m.awayGames<8||m.homeGames<8||m.awayVenueGames<3||m.homeVenueGames<3||![m.awayWin,m.homeWin,m.draw,m.awayGames,m.homeGames,m.awayVenueGames,m.homeVenueGames].every(finite)||Math.abs(m.awayWin+m.homeWin+m.draw-1)>.01)return null;estimate=m[side+'Win']}
  else if(sport==='nfl'&&p.nflIntelligence){const n=p.nflIntelligence;if(n.factorCount<3||!ms||!finite(n.modelWin))return null;if(n.tacticalPolicy==='nfl-hybrid-team-v1'){const o=n.outcome,h=p.scoreIntegrity?.hybrid,scoreSide=p.awayScore>p.homeScore?'away':'home';if(h?.policy!=='nfl-hybrid-team-v1'||![p.awayScore,p.homeScore].every(x=>finite(x)&&x>=0)||p.awayScore===p.homeScore||h.combined?.away!==p.awayScore||h.combined?.home!==p.homeScore||scoreSide!==ms||String(p.winnerId)!==String(s[ms].id)||!o||![o.away,o.home].every(x=>finite(x)&&x>=0&&x<=1)||Math.abs(o.away+o.home-1)>1e-9||Math.abs(o[ms]-n.modelWin)>1e-9)return null;estimate=o[side]}else estimate=ms===side?n.modelWin:1-n.modelWin}
  else if(finite(sim?.[side+'Win']))estimate=sim[side+'Win'];
  else if(ms&&finite(p.winProbability)&&p.historySample>=3)estimate=ms===side?p.winProbability:1-p.winProbability;
  if(!finite(estimate)||estimate< (soccer?.20:.25)||estimate>1||!signals.length)return null;
  // Extreme market disagreements require independent tactical evidence, not raw form/rest.
  if(q[side]<.10&&estimate-q[side]>.20)return null;
  rank=estimate;
  if(sport==='nfl'&&p.nflIntelligence?.tacticalPolicy==='nfl-unified-overlap-v1'){const fs=p.nflIntelligence.factors||[],w=fs.map(f=>f.provisional?.35:1),total=w.reduce((a,b)=>a+b,0),signed=total?fs.reduce((a,f,i)=>a+(finite(f.edge)?f.edge:0)*w[i]*((p.nflIntelligence.scoreSharedFamilies||[]).includes(f.family)?.2:1),0)/total*(side==='home'?1:-1):0;rank=Math.max(0,Math.min(1,estimate+Math.max(-.02,Math.min(.02,signed*.02))));}
 }
 return {id:String(g.id),date:g.date,side,underdogId:String(s[side].id),underdog:s[side].displayName,favorite:s[other].displayName,rankScore:rank,modelEstimate:estimate,marketProbability:q[side],marketDraw:soccer?q.draw:null,gap:null,calibrated:false,signals,reason:signals.join(' · '),market:{source:market.source,eventTicker:market.eventTicker,observedAt:market.observedAt,quote:market.quotes?.[side]||null},capturedAt:new Date(now).toISOString(),modelVersion:VERSION,sourceModel:p.modelVersion||p.version||'existing-forecast',game:g,forecast:p}
}
function build(scope,key,games,forecasts,markets,now=Date.now(),limit=5){const sport=scope.split(':')[0],entries=[];for(const g of games||[]){if(sport!=='nfl'&&day(g.date)!==key)continue;const c=candidate(g,forecasts?.[g.id],markets?.[g.id],sport,now);if(c)entries.push(c)}
 const seen=new Set(),ranked=entries.sort((a,b)=>b.rankScore-a.rankScore||a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true});
 return {schemaVersion:1,modelVersion:VERSION,scope,key,observedAt:new Date(now).toISOString(),calibrated:false,scheduled:games.length,marketMatched:Object.keys(markets||{}).length,qualified:ranked.length,entries:ranked.slice(0,limit)}
}
// A live display is independent of the archived upset candidate and rank.
function marketDisagreement(g,p,market,sport,now=Date.now()){
 if(!eligible(g,now)||!market||!market.eventTicker||!market.source)return null;
 const s=sides(g),at=stamp(market.observedAt),keys=sport==='soccer'?['away','home','draw']:['away','home'];
 if(!finite(at)||at>now||now-at>90000)return null;
 const q=market.quotes,values={};
 for(const k of keys){const x=q?.[k];if(!x||typeof x.ticker!=='string'||!x.ticker||!finite(x.bid)||!finite(x.ask)||x.bid<0||x.ask>1||x.ask<x.bid||x.ask-x.bid>.12)return null;values[k]=(x.bid+x.ask)/2;}
 if(new Set(keys.map(k=>q[k].ticker)).size!==keys.length)return null;
 const sum=keys.reduce((a,k)=>a+values[k],0);if(sum<.85||sum>1.15)return null;
 const ranked=[...keys].sort((a,b)=>values[b]-values[a]);
 // A rounded tie is not a clear market favorite.
 const favorite=Math.round(values[ranked[0]]*100)>Math.round(values[ranked[1]]*100)?ranked[0]:null;
 const chosen=p?modelSide(s,p)||(sport==='soccer'&&String(p.winner||'').toLowerCase()==='draw'?'draw':null):null;
 return {values,favorite,chosen,disagreement:!!(chosen&&favorite&&chosen!==favorite),observedAt:at};
}
return {VERSION,SERIES,sides,day,marketFor,eligible,uniqueDailyFixture,candidate,build,marketDisagreement};
});