/* V4.2.15 NFL winner intelligence, independent market observations and conservative rank. */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse,clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function sides(g){const a=(g?.competitors||[]).filter(x=>x.homeAway==='away'),h=(g?.competitors||[]).filter(x=>x.homeAway==='home');return a.length===1&&h.length===1&&g.competitors.length===2&&a[0].team?.id&&h[0].team?.id&&String(a[0].team.id)!==String(h[0].team.id)?{away:a[0].team,home:h[0].team}:null}
function aliases(t){const sharedCity={'New York Jets':'New York J','New York Giants':'New York G','Los Angeles Chargers':'Los Angeles C','Los Angeles Rams':'Los Angeles R'};
 const names=[sharedCity[t.displayName],t.displayName,t.shortDisplayName,t.name,t.abbreviation,t.location,t.location&&t.name?t.location+' '+t.name:null,t.abbreviation&&t.name?t.abbreviation+' '+t.name:null];return new Set(names.map(norm).filter(Boolean))}
function sideOf(n,s){const a=aliases(s.away).has(norm(n)),h=aliases(s.home).has(norm(n));return a===h?null:a?'away':'home'}
function dateToken(d){const x=new Date(d);return String(x.getUTCFullYear()).slice(-2)+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][x.getUTCMonth()]+String(x.getUTCDate()).padStart(2,'0')}
function price(v){if(v===null||v===undefined||v==='')return null;const n=Number(v);return finite(n)&&n>=0&&n<=1?n:null}
function marketFor(g,events,observedAt,live=false){const s=sides(g),at=ts(observedAt),kick=ts(g.date);if(!s||!finite(at)||!finite(kick)||(live?at<kick:at>=kick))return null;const matches=[];
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(kick)),part=k=>parts.find(x=>x.type===k)?.value,dates=[dateToken(kick),dateToken(Date.UTC(+part('year'),+part('month')-1,+part('day')))];
 for(const e of events||[]){if(e.series_ticker!=='KXNFLGAME'||!dates.some(x=>String(e.event_ticker).startsWith('KXNFLGAME-'+x)))continue;
 const pair=String(e.title||'').replace(/\s*[-–:]\s*(winner|game winner)$/i,'').replace(/\s+winner$/i,'').split(/\s+(?:vs\.?|at|@|v\.?)\s+/i);
 if(pair.length!==2||pair.some(x=>!sideOf(x,s))||sideOf(pair[0],s)===sideOf(pair[1],s)||e.markets?.length!==2)continue;
 const q={};let ok=true;for(const m of e.markets){const k=sideOf(m.yes_sub_title||m.subtitle,s),bid=price(m.yes_bid_dollars),ask=price(m.yes_ask_dollars),u=ts(m.updated_time);if(!k||q[k]||m.event_ticker!==e.event_ticker||!['active','open'].includes(m.status)||bid===null||ask===null||ask<bid||ask-bid>.12||(finite(u)&&(u>at||(!live&&u>=kick)))){ok=false;break}q[k]={ticker:m.ticker,bid,ask,mid:(bid+ask)/2}}
 if(!ok||!q.away||!q.home)continue;const total=q.away.mid+q.home.mid;if(total<.85||total>1.15)continue;
 matches.push({eventTicker:e.event_ticker,source:'Kalshi public markets',...(live?{observationType:'REST quote snapshot',exchangeQuoteTimestampVerified:false}:{}),observedAt,quotes:q,normalized:{away:q.away.mid/total,home:q.home.mid/total}});
 }return matches.length===1?matches[0]:null
}
// Live-only fallback: exact pregame-verified contract IDs, fresh individual REST responses.
function liveContracts(g,saved,markets,observedAt){
 const s=sides(g),at=ts(observedAt),kick=ts(g?.date),old=saved?.market;
 if(!s||!finite(at)||!finite(kick)||at<kick||!valid(g,saved,at)||!old||!/^KXNFLGAME-[A-Z0-9]+$/.test(old.eventTicker||'')||!finite(ts(old.observedAt))||ts(old.observedAt)>=kick||!Array.isArray(markets)||markets.length!==2)return null;
 const q={};for(const side of ['away','home']){const ticker=old.quotes?.[side]?.ticker;if(typeof ticker!=='string'||!ticker.startsWith(old.eventTicker+'-'))return null;const matches=markets.filter(m=>m?.ticker===ticker);if(matches.length!==1)return null;const m=matches[0],bid=price(m.yes_bid_dollars),ask=price(m.yes_ask_dollars),updated=ts(m.updated_time);if(m.event_ticker!==old.eventTicker||sideOf(m.yes_sub_title||m.subtitle,s)!==side||!['active','open'].includes(m.status)||bid===null||ask===null||ask<bid||ask-bid>.12||(finite(updated)&&updated>at))return null;q[side]={ticker,bid,ask,mid:(bid+ask)/2}}
 if(q.away.ticker===q.home.ticker)return null;const total=q.away.mid+q.home.mid;if(total<.85||total>1.15)return null;
 return {eventTicker:old.eventTicker,source:'Kalshi public markets',observationType:'REST quote snapshot',exchangeQuoteTimestampVerified:false,observedAt,quotes:q,normalized:{away:q.away.mid/total,home:q.home.mid/total}};
}
function identity(g,j){const s=sides(g),c=j?.header?.competitions?.[0];return !!(s&&c&&String(c.id||j.header?.id)===String(g.id)&&finite(ts(c.date))&&Math.abs(ts(c.date)-ts(g.date))<=15*60000&&c.competitors?.length===2&&['away','home'].every(k=>c.competitors.some(x=>x.homeAway===k&&String(x.team?.id||x.id)===String(s[k].id))))}
function raw(t,keys){for(const k of keys){const x=(t?.statistics||[]).find(v=>norm(v.name||v.label)===norm(k));if(x){const v=x.displayValue??x.value;if(v!==null&&v!==undefined&&v!=='')return String(v)}}return null}
function num(t,keys){const r=raw(t,keys);if(r===null)return null;const n=Number(r.replace(/%$/,''));return finite(n)&&n>=0?n:null}
function ratio(t,keys){const r=raw(t,keys),m=r?.match(/^(\d+)\s*[-/]\s*(\d+)$/);if(!m||+m[2]===0||+m[1]>+m[2])return null;return +m[1]/+m[2]}
function sacks(t){const r=raw(t,['sacksYardsLost','sacks','sacks-yards lost']);const m=r?.match(/^(\d+)(?:-\d+)?$/);return m?+m[1]:null}
function qb(j,team){const b=(j?.boxscore?.players||[]).find(x=>String(x.team?.id)===String(team));const cat=(b?.statistics||[]).find(x=>norm(x.name)==='passing');if(!cat)return null;const keys=cat.keys||cat.labels||[],idx=(...names)=>keys.findIndex(k=>names.map(norm).includes(norm(k))),v=(row,i)=>i<0?null:row.stats?.[i];const rows=(cat.athletes||[]).map(r=>{let ca=String(v(r,idx('completions/passingAttempts','C/ATT','completions/passingAttempts'))||'').match(/^(\d+)\/(\d+)$/);if(!ca||+ca[2]<10||+ca[1]>+ca[2])return null;const get=(...names)=>{const x=v(r,idx(...names));return x==null||x===''||!finite(Number(x))?null:Number(x)};return {id:String(r.athlete?.id||''),name:r.athlete?.displayName||'',attempts:+ca[2],completion:+ca[1]/+ca[2],ypa:get('yardsPerPassAttempt','AVG'),interceptions:get('interceptions','INT'),qbr:get('QBR','adjustedQBR')}}).filter(Boolean).sort((a,b)=>b.attempts-a.attempts);return rows[0]||null}
function historical(g,j,teamId,now,kick){if(!identity(g,j)||j.header.competitions[0].status?.type?.completed!==true||ts(g.date)>=now||ts(g.date)>=kick)return null;const s=sides(g),side=String(s.away.id)===String(teamId)?'away':String(s.home.id)===String(teamId)?'home':null;if(!side)return null;const opp=side==='away'?'home':'away',groups=j.boxscore?.teams||[],a=groups.find(x=>String(x.team?.id)===String(s[side].id)),b=groups.find(x=>String(x.team?.id)===String(s[opp].id));if(!a||!b)return null;
 const metrics=t=>({yardsPerPlay:num(t,['yardsPerPlay','yards per play']),passYpa:num(t,['yardsPerPass','yardsPerPassAttempt','yards per pass']),rushYpa:num(t,['yardsPerRushAttempt','yardsPerRush','yards per rush']),sacks:sacks(t),turnovers:num(t,['turnovers']),thirdDown:ratio(t,['thirdDownEff','third down efficiency']),redZone:ratio(t,['redZoneAttempts','redZoneEff','red zone (made-att)']),completion:ratio(t,['completionAttempts','completions/passingAttempts','comp-att'])});
 return {id:String(g.id),date:g.date,own:metrics(a),opp:metrics(b),qb:qb(j,teamId)}
}
function aggregate(rows){const unique=new Map(),bad=new Set(),canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;for(const x of rows||[]){if(!x?.id||!x.own||!x.opp)continue;const k=String(x.id),old=unique.get(k);if(old&&JSON.stringify(canonical(old))!==JSON.stringify(canonical(x)))bad.add(k);else if(!old)unique.set(k,x)}const v=[...unique].filter(([id])=>!bad.has(id)).map(([,x])=>x),out={};for(const k of ['yardsPerPlay','passYpa','rushYpa','sacks','turnovers','thirdDown','redZone','completion']){const a=v.filter(x=>finite(x.own[k])&&finite(x.opp[k]));if(a.length>=3)out[k]={for:a.reduce((n,x)=>n+x.own[k],0)/a.length,against:a.reduce((n,x)=>n+x.opp[k],0)/a.length,n:a.length}}
 const qbs=new Map();for(const r of v){if(!r.qb?.id)continue;const a=qbs.get(r.qb.id)||[];a.push(r.qb);qbs.set(r.qb.id,a)}const q=[...qbs.values()].sort((a,b)=>b.length-a.length)[0];if(q?.length>=3){out.qb={id:q[0].id,name:q[0].name,n:q.length};for(const k of ['completion','ypa','interceptions','qbr']){const a=q.filter(x=>finite(x[k]));if(a.length>=3){const total=a.reduce((n,x)=>n+x[k],0);out.qb[k]=total/a.length;if(k==='interceptions'){out.qb.interceptionTotal=total;out.qb.interceptionGames=a.length}}}}
 return out
}
function valid(g,e,now=Date.now()){const s=sides(g),at=ts(e?.observedAt);return !!(s&&e&&String(e.gameId)===String(g.id)&&ts(e.kickoff)===ts(g.date)&&e.awayId===String(s.away.id)&&e.homeId===String(s.home.id)&&finite(at)&&at<=now&&at<ts(g.date))}
function compare(p,e){const side=p?.winnerId===e?.awayId?'away':p?.winnerId===e?.homeId?'home':null;const q=e?.market?.normalized,model=p?.nflIntelligence?.modelWin??p?.winProbability??p?.rankScore;if(!side||!q||!finite(model)||!finite(q[side]))return null;return {side,model,market:q[side],gap:model-q[side],material:Math.abs(model-q[side])>.15,marketFavorite:q.away>=q.home?'away':'home',observedAt:e.market.observedAt,eventTicker:e.market.eventTicker}}
function factors(e){const a=e?.history?.away||{},h=e?.history?.home||{},out=[];const add=(label,k,scale,lower=false)=>{if(!a[k]||!h[k])return;const av=a[k].for,hv=h[k].for,ad=a[k].against,hd=h[k].against;if(![av,hv,ad,hd].every(finite)||!finite(a[k].n)||!finite(h[k].n)||Math.min(a[k].n,h[k].n)<3)return;const edge=(hv+ad-av-hd)*(lower?-1:1);out.push({label,edge:clamp(edge/scale,-1,1),sample:Math.min(a[k].n,h[k].n)})};
 add('Overall yards/play matchup','yardsPerPlay',2);add('Passing efficiency vs coverage proxy','passYpa',3);add('Rushing efficiency vs run defense','rushYpa',3);add('Sacks allowed vs sacks generated','sacks',4,true);add('Turnover differential','turnovers',3,true);add('Third-down conversion matchup','thirdDown',.3);add('Red-zone conversion matchup','redZone',.4);
 // Advanced pressure is a team-level proxy, not an exact blocking assignment or coverage grade.
 const adv=e?.advanced,at=ts(adv?.observedAt),paRate=adv?.metrics?.away?.pressureRate,phRate=adv?.metrics?.home?.pressureRate;
 if(finite(at)&&at<=ts(e.observedAt)&&at<ts(e.kickoff)&&[paRate,phRate].every(x=>x&&x.n>=3&&[x.for,x.against].every(v=>finite(v)&&v>=0&&v<=1)))out.push({label:'QB pressure faced / opponent pressure proxy',edge:clamp((paRate.for+phRate.against-phRate.for-paRate.against)/.30,-1,1),sample:Math.min(paRate.n,phRate.n)});
 // QB identity must be corroborated by depth and availability; historic passers are not assumed to start.
 const qa=a.qb,qh=h.qb,pa=e?.personnel?.away,ph=e?.personnel?.home;
 if(qa&&qh&&pa?.qb1?.id===qa.id&&ph?.qb1?.id===qh.id&&pa.depthVerified&&ph.depthVerified&&pa.reported&&ph.reported&&!pa.qb1.flag&&!ph.qb1.flag&&finite(qa.ypa)&&finite(qh.ypa))out.push({label:'Reported QB1 passing efficiency',edge:clamp((qh.ypa-qa.ypa)/3,-1,1),sample:Math.min(qa.n,qh.n)});
 // Add direction-bearing advanced unit performance only. Scheme frequencies,
 // formations and raw blitz rates are descriptive, not automatic advantages.
 if(finite(at)&&at<=ts(e.observedAt)&&at<ts(e.kickoff)){
  const blockReady=adv.sources?.['Authorized individual blocking']?.state==='provided';
  if(blockReady)for(const kind of ['pass','run']){const a=adv.playerTactics?.away?.authorizedBlocking,h=adv.playerTactics?.home?.authorizedBlocking,rows=[a?.own?.[kind],h?.own?.[kind],a?.against?.[kind],h?.against?.[kind]];if(!rows.every(x=>x?.source==='authorized individual blocking outcomes'&&x.games>=3&&x.n>=20&&finite(x.winRate)&&x.winRate>=0&&x.winRate<=1&&x.eligiblePlays>=20&&x.chartedPlays/x.eligiblePlays>=.8))continue;out.push({label:kind==='pass'?'Authorized pass protection matchup':'Authorized rush blocking matchup',edge:clamp((rows[1].winRate+rows[2].winRate-rows[0].winRate-rows[3].winRate)/.35,-1,1)*.35,sample:Math.min(...rows.map(x=>x.games)),provisional:true});}
  for(const [key,label,scale,lower] of [['epaDropback','Passing EPA matchup',.45,false],['epaRush','Rushing EPA matchup',.35,false],['qbHitRate','QB hit / pass protection matchup',.20,true],['cpoe','Completion above expectation matchup',15,false],['successRate','Play success matchup',.20,false],['secondHalfEpa','Second-half adjustment matchup',.45,false],['fourthDownConversion','Fourth-down execution matchup',.50,false]]){
   const a=adv.metrics?.away?.[key],h=adv.metrics?.home?.[key];if(![a,h].every(x=>x&&Number.isInteger(x.n)&&x.n>=3&&[x.for,x.against].every(finite)&&x.playsFor>=20&&x.playsAgainst>=20))continue;
   out.push({label,edge:clamp((h.for+a.against-a.for-h.against)*(lower?-1:1)/scale,-1,1)*.35,sample:Math.min(a.n,h.n),provisional:true});
  }
 }
 return out
}
function factorFamily(label){
 if(/sacks|pressure|QB hit|protection/i.test(label))return 'protection';
 if(/rush/i.test(label))return 'run';
 if(/passing|coverage|completion above/i.test(label))return 'pass';
 if(/down|red.zone|second.half/i.test(label))return 'situation';
 if(/turnover/i.test(label))return 'turnovers';
 return 'overall';
}
// One vote per domain. Multiple proxies for the same underlying performance
// cannot gain weight just because additional sources report them.
function factorFamilies(rows){
 const groups={};for(const x of rows||[]){if(!finite(x.edge)||!finite(x.sample)||x.sample<3)continue;const k=factorFamily(x.label),g=groups[k]??=[];if(!g.some(y=>y.label===x.label))g.push(x);}
 return Object.entries(groups).map(([family,items])=>{const weights=items.map(x=>x.provisional?.35:1),total=weights.reduce((s,x)=>s+x,0);return {family,label:'NFL '+family+' matchup',edge:items.reduce((s,x,i)=>s+x.edge*weights[i],0)/total,sample:Math.min(...items.map(x=>x.sample)),components:items.map(x=>x.label),provisional:items.every(x=>x.provisional===true)};});
}
// The guarded score is the only directional team forecast. Winner ranks
// express reliability/selection quality, not a second directional estimate.
function providerQuality(g,e,now){const r=e?.providerEvidence,s=sides(g),at=ts(r?.observedAt);if(r?.version!=='football-hybrid-v4.7'||!s||String(g.id)!==r.gameId||ts(r.kickoff)!==ts(g.date)||r.awayId!==String(s.away.id)||r.homeId!==String(s.home.id)||!finite(now)||now>=ts(g.date)||!finite(at)||at>now||at>=ts(g.date)||now-at>6*3600000)return null;
 if(!['away','home'].every(k=>{const q=r.sides?.[k];return q&&['matchedFinals','conflictingFinals','depthMatched','depthDisputed','rosterMatched'].every(n=>Number.isInteger(q[n])&&q[n]>=0&&q[n]<=100)&&Array.isArray(q.riskyStarterIds)&&q.riskyStarterIds.length<=40&&q.riskyStarterIds.every(x=>typeof x==='string'&&/^\d{1,12}$/.test(x));}))return null;
 return r;
}
function assessHybrid(g,p,e,now){
 const s=sides(g),h=p?.scoreIntegrity?.hybrid;
 if(!s||h?.policy!=='nfl-hybrid-team-v1'||!finite(now)||now>=ts(g.date)||![p.awayScore,p.homeScore,p.rankScore].every(finite)||h.combined?.away!==p.awayScore||h.combined?.home!==p.homeScore)return null;
 const ev=valid(g,e,now)?e:null,fs=h.factors||[],tie=p.awayScore===p.homeScore,side=tie?null:p.homeScore>p.awayScore?'home':'away',sign=side==='home'?1:-1;
 const model=tie?.5:clamp(p.rankScore,.5,.99),outcome={away:tie?.5:side==='away'?model:1-model,home:tie?.5:side==='home'?model:1-model,conditionalOnDecisiveResult:true,calibrated:false};
 const weights=fs.map(x=>x.provisional?.35:1),den=weights.reduce((a,b)=>a+b,0),agreement=side&&den?fs.reduce((n,x,i)=>n+sign*x.edge*weights[i],0)/den:0,coverage=Math.min(1,fs.filter(x=>!x.provisional).length/5);
 const provider=providerQuality(g,ev,now),providerRisk=!!side&&!!provider?.sides?.[side]?.riskyStarterIds.length,providerConflict=!!provider&&['away','home'].some(s=>provider.sides[s].conflictingFinals>0);
 const personnelRisk=!!side&&(!!ev?.personnel?.[side]?.qb1?.flag||!!ev?.personnel?.[side]?.importantOut?.length||providerRisk);
 let rank=clamp(.5+(model-.5)*(.72+.28*coverage)-(personnelRisk?.08:0),.5,.99);
 const result={...p,modelVersion:'nfl-v4.7',winner:side?s[side].displayName:'Too close to call',winnerId:side?String(s[side].id):null,winProbability:side?model:null,probabilityUncalibrated:true,rankScore:rank,nflIntelligence:{modelWin:side?model:null,margin:Math.abs(p.homeScore-p.awayScore),factorCount:fs.length,factors:fs,tacticalPolicy:'nfl-hybrid-team-v1',outcome,agreement,rankAgreement:0,scoreSharedFamilies:fs.map(x=>x.family),personnelRisk,eligible:false}};
 const market=side&&ev?.market&&now-ts(ev.market.observedAt)<=48*3600000?compare(result,ev):null;if(market){result.marketComparison=market;if(market.marketFavorite!==side||market.material)rank=clamp(rank-.08,.5,.99);}
 const conflict=p.scoreIntegrity?.conflict===true||providerConflict,contradiction=!!side&&fs.length>=3&&agreement<0;if(conflict||contradiction)rank=Math.min(rank,.60);
 result.rankScore=rank;Object.assign(result.nflIntelligence,{scoreConflict:conflict,providerRisk,providerConflict,tacticalContradiction:contradiction,eligible:!!side&&!conflict&&!contradiction&&rank>=.65&&fs.length>=3&&agreement>=0&&!personnelRisk&&!(market&&(market.marketFavorite!==side||market.material)&&!(fs.length>=5&&agreement>=.25&&ev?.personnel?.away?.reported&&ev?.personnel?.home?.reported))});
 result.nflEvidence=ev?{observedAt:ev.observedAt,history:ev.history,personnel:ev.personnel,advanced:ev.advanced||null,coverage:ev.coverage||null,providerEvidence:provider||null}:null;
 if(fs.length&&side)result.reason=(p.reason||'')+' Hybrid matchup domains: '+fs.filter(x=>sign*x.edge>.05).sort((a,b)=>Math.abs(b.edge)-Math.abs(a.edge)).slice(0,3).map(x=>x.label).join('; ')+'.';
 result.method='Unified NFL team hybrid: guarded score, one outcome estimate, quality-only winner rank, independent market comparison. Uncalibrated.';
 return result;
}
function assess(g,p,e,now=Date.now(),agreementMultiplier=1){const hybrid=assessHybrid(g,p,e,now);if(hybrid)return hybrid;if(![1,1.05].includes(agreementMultiplier))return p;const s=sides(g);if(!s||!p||!finite(p.rankScore)||p.awayScore===p.homeScore)return p;const side=p.homeScore>p.awayScore?'home':'away',sign=side==='home'?1:-1,model=clamp(p.rankScore,.5,.99),ev=valid(g,e,now)?e:null,rawFactors=factors(ev),fs=factorFamilies(rawFactors),weight=x=>x.provisional?.35:1,agreement=fs.length?fs.reduce((n,x)=>n+sign*x.edge*weight(x),0)/fs.reduce((n,x)=>n+weight(x),0):0,coverage=Math.min(1,fs.filter(x=>!x.provisional).length/5);
 // Rank is not a probability: shrink unsupported extremes, reward independent tactical agreement and penalize contradictory signals.
 const personnelRisk=!!ev?.personnel?.[side]?.qb1?.flag||!!ev?.personnel?.[side]?.importantOut?.length;
 const base=.5+(model-.5)*(.72+.28*coverage),risk=personnelRisk?.08:0;
 // The score-derived prior already includes some domains: retain only a residual.
 const scored=new Set(p.scoreIntegrity?.tactical?.policy==='nfl-unified-overlap-v1'?(p.scoreIntegrity.tactical.factors||[]).map(x=>x.family):[]);
 const den=fs.reduce((n,x)=>n+weight(x),0),rankAgreement=den?fs.reduce((n,x)=>n+sign*x.edge*weight(x)*(scored.has(x.family)?.2:1),0)/den:0;
 let rank=clamp(base+(.08*agreementMultiplier)*rankAgreement-risk,.5,.99);
 const result={...p,modelVersion:'nfl-v4.2.15',winner:s[side].displayName,winnerId:String(s[side].id),nflIntelligence:{modelWin:model,margin:Math.abs(p.homeScore-p.awayScore),factorCount:fs.length,factors:fs,rawFactors,tacticalPolicy:'nfl-unified-overlap-v1',agreement,rankAgreement,scoreSharedFamilies:[...scored],personnelRisk,eligible:false},rankScore:rank,winProbability:model,probabilityUncalibrated:true};
 const market=ev?.market&&now-ts(ev.market.observedAt)<=48*3600000?compare(result,ev):null;if(market){result.marketComparison=market;if(market.marketFavorite!==side||market.material)rank=clamp(rank-.08,.5,.99)}
 const conflict=p.scoreIntegrity?.conflict===true,contradiction=fs.length>=3&&agreement<0;if(conflict||contradiction)rank=Math.min(rank,.60);
 result.rankScore=rank;result.nflIntelligence.scoreConflict=conflict;result.nflIntelligence.tacticalContradiction=contradiction;result.nflIntelligence.eligible=!conflict&&!contradiction&&rank>=.65&&fs.length>=3&&agreement>=0&&!personnelRisk&&!(market&&(market.marketFavorite!==side||market.material)&&!(fs.length>=5&&agreement>=.25&&ev?.personnel?.away?.reported&&ev?.personnel?.home?.reported));
 result.nflEvidence=ev?{observedAt:ev.observedAt,history:ev.history,personnel:ev.personnel,advanced:ev.advanced||null,coverage:ev.coverage||null}:null;result.reason=fs.length?'Matchup evidence: '+fs.filter(x=>sign*x.edge>.05).sort((a,b)=>Math.abs(b.edge)-Math.abs(a.edge)).slice(0,3).map(x=>x.label).join('; ')+(personnelRisk?'; personnel concern':'')+'.':p.reason;
 result.method='NFL V4.2.15: baseline outcome model, sample-coverage shrinkage, observed matchup agreement and personnel/market disagreement penalties. Rank is not calibrated probability; score stays independent.';return result
}
function seasonPassingFromGames(entries,playerId,teamId,season,now,kick){
 if(!entries?.length||new Set(entries.map(x=>String(x.g?.id))).size!==entries.length)return null;
 let games=0,interceptions=0;
 for(const {g,j} of entries){
  if(!identity(g,j)||j.header.competitions[0].status?.type?.completed!==true||ts(g.date)>=now||ts(g.date)>=kick)return null;
  const box=(j.boxscore?.players||[]).find(x=>String(x.team?.id)===String(teamId)),cat=(box?.statistics||[]).find(x=>norm(x.name)==='passing');if(!cat?.athletes?.length)return null;
  const keys=cat.keys||cat.labels||[],idx=(...names)=>keys.findIndex(k=>names.map(norm).includes(norm(k))),attempts=idx('completions/passingAttempts','C/ATT','completionsAttempts'),int=idx('interceptions','passingInterceptions','INT');if(attempts<0||int<0)return null;
  const match=cat.athletes.filter(x=>String(x.athlete?.id)===String(playerId));if(match.length>1)return null;if(!match.length)continue;
  const vals=match[0].stats||[],ca=String(vals[attempts]??'').match(/^(\d+)\/(\d+)$/),raw=vals[int],ints=raw==null||raw===''?NaN:Number(raw);
  if(!ca||+ca[1]>+ca[2]||!Number.isInteger(ints)||ints<0||ints>+ca[2])return null;
  if(+ca[2]>0){games++;interceptions+=ints}
 }
 return games?{season,games,interceptions,interceptionsPerGame:interceptions/games,scope:'team-season-passing-games',teamId:String(teamId),teamGamesChecked:entries.length}:null;
}
function seasonPassing(data,season){
 const cats=data?.splits?.categories;if(!Array.isArray(cats))return null;
 const normKey=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const category=k=>cats.find(x=>normKey(x.name)===k);
 const value=(cat,keys)=>{const x=(cat?.stats||[]).find(v=>keys.includes(normKey(v.name)));if(x?.value==null||x.value===''||!finite(Number(x.value)))return null;return Number(x.value)};
 const games=value(category('general'),['gamesplayed']),ints=value(category('passing'),['interceptions','passinginterceptions']);
 if(!Number.isInteger(games)||games<1||games>18||!Number.isInteger(ints)||ints<0)return null;
 return {season,games,interceptions:ints,interceptionsPerGame:ints/games};
}
function render(g,p,e){
 if(!valid(g,e))return '';const s=sides(g),a=e.history?.away||{},h=e.history?.home||{},T=root.CurrentscyTacticalComparison||(typeof require==='function'?require('./tactical-comparison.js'):null);if(!T)return '';
 const teams={away:s.away.abbreviation||s.away.name||'Away',home:s.home.abbreviation||s.home.name||'Home'},fmt=x=>finite(x)?x.toFixed(1):'—',two=x=>finite(x)?x.toFixed(2):'—',rate=x=>finite(x)?(x*100).toFixed(1)+'%':'—',header=x=>'<h3 class="v328-heading">'+esc(x)+'</h3>',row=(label,l,r,mode='high',format=fmt)=>T.row(label,l,r,teams,{mode,format}),section=(title,rows,note)=>T.section(title,teams,rows,note);
 const q=e.market?.normalized,side=p?.winner===s.away.displayName?'away':p?.winner===s.home.displayName?'home':null,pp=p?.nflIntelligence?.modelWin??p?.winProbability;
 let out='';
 if(q&&finite(q.away)&&finite(q.home)){const model=side&&finite(pp)?(side==='away'?rate(pp)+' · '+teams.away:rate(pp)+' · '+teams.home):'Unavailable';out+='<section class="v328-panel tc-section">'+header('Model vs Kalshi')+'<p class="tc-market-note">Model favorite: '+esc(model)+' (uncalibrated)</p>'+row('Market win estimate',q.away,q.home,'neutral',rate)+(side&&finite(pp)?'<p class="tc-market-note">Model − market for '+esc(teams[side])+': '+((pp-q[side])*100).toFixed(1)+' percentage points · not validated value.</p>':'')+'<small class="muted">Kalshi midpoint snapshot '+esc(new Date(e.market.observedAt).toLocaleString('en-US',{timeZone:'America/Los_Angeles'}))+' PT.</small></section>'}
 const metric=(k,label,field,mode='high',format=fmt)=>row(label,a[k]?.[field],h[k]?.[field],mode,format);
 const defs=[['yardsPerPlay','Yards / play','Yards allowed / play'],['passYpa','Pass yards / attempt','Pass yards allowed / attempt'],['rushYpa','Rush yards / attempt','Rush yards allowed / attempt'],['sacks','Sacks allowed / game','Sacks generated / game','low','high'],['turnovers','Turnovers / game','Takeaways / game','low','high'],['thirdDown','Third-down conversion','Third-down conversions allowed','high','low',rate],['redZone','Red-zone TD rate','Red-zone TDs allowed','high','low',rate],['completion','Completion rate','Completion rate allowed','high','low',rate]];
 const note='ESPN · recent 3–5 matched games per metric. Bars and edges compare observed rates; not direct matchup grades.';
 out+=section('Offensive performance',defs.map(([k,l,r,o,d,v])=>metric(k,l,'for',o||'high',v||fmt)),note);
 out+=section('Defensive performance',defs.map(([k,l,r,o,d,v])=>metric(k,r,'against',d||'low',v||fmt)),note);
 if(a.qb&&h.qb){const qa=a.qb,qh=h.qb,sa=e.seasonQb?.away,sh=e.seasonQb?.home,saOk=sa?.id===qa.id&&Number.isInteger(sa.games)&&Number.isInteger(sa.interceptions),shOk=sh?.id===qh.id&&Number.isInteger(sh.games)&&Number.isInteger(sh.interceptions);
 const recentN=x=>Number.isInteger(x.interceptionGames)?x.interceptionGames:null,tot=x=>Number.isInteger(x.interceptionTotal)&&recentN(x)>0?x.interceptionTotal:null;
 const stat=(x,ok)=>ok?String(x.interceptions)+' INT / '+x.games+(x.scope==='team-season-passing-games'?' passing games':' GP')+' · '+two(x.interceptions/x.games)+' INT/G':'Season totals unavailable';
 out+='<section class="v328-panel tc-section">'+header('Quarterback comparison')+'<div class="tc-qb-names"><b>'+esc(qa.name)+'<br><small>'+esc(qa.n)+' recent games</small></b><b>'+esc(qh.name)+'<br><small>'+esc(qh.n)+' recent games</small></b></div>'+row('Recent completion',qa.completion,qh.completion,'high',rate)+row('Recent yards / attempt',qa.ypa,qh.ypa)+row('Recent INT / game',qa.interceptions,qh.interceptions,'low',two)+'<div class="tc-qb-names"><small>'+esc(tot(qa)===null?'Recent INT total unavailable':tot(qa)+' INT / '+recentN(qa)+' games')+'</small><small>'+esc(tot(qh)===null?'Recent INT total unavailable':tot(qh)+' INT / '+recentN(qh)+' games')+'</small></div>'+((saOk||shOk)?'<h3 class="v328-heading">Season interceptions</h3><div class="tc-qb-names"><b>'+esc(stat(sa,saOk))+'</b><b>'+esc(stat(sh,shOk))+'</b></div>':'')+'<small class="muted">Recent primary passers; season data uses regular-season games played or explicitly labeled passing games with this team. Not confirmed starters.</small></section>'}
 const personnel=['away','home'].filter(k=>e.personnel?.[k]?.reported||e.personnel?.[k]?.qb1);if(personnel.length)out+='<details class="tc-subfold"><summary>Reported personnel</summary>'+personnel.map(k=>{const z=e.personnel[k];return '<p><b>'+esc(s[k].displayName)+'</b> · '+esc(z.qb1?.name||'QB1 not reported')+(z.qb1?.flag?' · '+esc(z.qb1.flag):'')+'</p>'+(z.importantOut||[]).map(x=>'<small>'+esc(x.position+' '+x.name+' · '+x.status)+'</small>').join('<p></p>')}).join('')+'</details>';
 const al=e.advanced?.metrics?.away||{},hl=e.advanced?.metrics?.home||{},adv=(k,label,field,mode,format)=>row(label,al[k]?.[field],hl[k]?.[field],mode,format);
 const advanced=[['epaPlay','EPA / play','EPA allowed / play','high','low',two],['successRate','Success rate','Success rate allowed','high','low',rate],['epaDropback','EPA / dropback','EPA allowed / dropback','high','low',two],['epaRush','EPA / rush','EPA allowed / rush','high','low',two],['cpoe','Completion above expected','Completion above expected allowed','high','low',x=>two(x)+' pts'],['qbHitRate','QB hit rate suffered','QB hit rate generated','low','high',rate],['pressureRate','Pressure rate suffered','Pressure rate generated','low','high',rate],['secondHalfEpa','Second-half EPA / play','Second-half EPA allowed / play','high','low',two],['explosiveRate','Explosive play rate','Explosive plays allowed','high','low',rate]];
 const tendencies=[['blitzRate','Blitz faced','Blitz used',rate],['motionRate','Motion used','Opponent motion',rate],['playActionRate','Play action used','Opponent play action',rate],['rpoRate','RPO used','Opponent RPO',rate],['neutralPassRate','Neutral early-down pass rate','Opponent neutral pass rate',rate],['airYards','Air yards','Air yards allowed',fmt],['passRushers','Pass rushers faced','Pass rushers sent',fmt]];
 const advancedBody=section('Advanced offense',advanced.map(([k,l,r,o,d,v])=>adv(k,l,'for',o,v)))+section('Advanced defense',advanced.map(([k,l,r,o,d,v])=>adv(k,r,'against',d,v)))+section('Scheme tendencies · no automatic edge',tendencies.flatMap(([k,l,r,v])=>[adv(k,l,'for','neutral',v),adv(k,r,'against','neutral',v)]));
 if(advancedBody)out+='<details class="tc-subfold"><summary>Advanced efficiency &amp; scheme</summary>'+advancedBody+'<small class="muted">nflverse CC BY 4.0; FTN via nflverse CC BY-SA 4.0 (derived FTN metrics same license); PFR via nflverse. Research evidence, not newly weighted into the score.</small></details>';
 return out
}
const api={providerQuality,assessHybrid,factorFamily,factorFamilies,sides,marketFor,liveContracts,identity,historical,aggregate,seasonPassing,seasonPassingFromGames,valid,compare,factors,assess,render};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.NFLWinnerEvidence=api;
})(typeof window!=='undefined'?window:globalThis);