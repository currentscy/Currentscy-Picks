/* V4.6.13.1: provisional bounded production blend. No invented individual assignments. */
(function(root){'use strict';
const VERSION='soccer-v4.6.13.1-hybrid-v1',K=['home','away','draw'],finite=Number.isFinite,ts=Date.parse,cap=(x,l,h)=>Math.max(l,Math.min(h,x));
const valid=p=>p&&K.every(k=>finite(p[k])&&p[k]>=0&&p[k]<=1)&&Math.abs(K.reduce((s,k)=>s+p[k],0)-1)<1e-6;
const nominal={players:.25,offenseDefense:.30,coach:.15,history:.10,availability:.08,state:.05,environment:.03};
function role(p){const x=String(p||'').toLowerCase().trim();if(/^(st|cf|striker|centre.forward|center.forward)$/.test(x))return 'ST';if(/^(cb|lcb|rcb|centre.back|center.back)$/.test(x))return 'CB';if(/^(lw|left.wing(?:er)?)$/.test(x))return 'LW';if(/^(rw|right.wing(?:er)?)$/.test(x))return 'RW';if(/^(lb|lwb|left.back|left.wing.back)$/.test(x))return 'LB';if(/^(rb|rwb|right.back|right.wing.back)$/.test(x))return 'RB';if(/^(cam|am|attacking.midfield(?:er)?)$/.test(x))return 'AM';if(/^(cdm|dm|defensive.midfield(?:er)?)$/.test(x))return 'DM';if(/^(cm|central.midfield(?:er)?)$/.test(x))return 'CM';if(/^(gk|goalkeeper)$/.test(x))return 'GK';return null}
const pair={ST:['CB'],LW:['RB'],RW:['LB'],AM:['DM'],CM:['CM','DM']};
// Prefer an explicit position name over a generic abbreviation; never resolve conflicting specific roles.
function playerRole(p){const a=role(p?.position),b=role(p?.positionName);return a&&b&&a!==b?null:a||b}
function players(lineups,profiles){
 const E=root.CurrentscySoccerEvidence||(typeof require==='function'?require('../dashboard/soccer-evidence.js'):null);
 if(!E?.validLineups?.(lineups)||!lineups.away||!lineups.home)return [];
 const out=[];for(const side of ['away','home']){
  const other=side==='away'?'home':'away',own=lineups[side].players,opp=lineups[other].players;
  for(const a of own){const ar=playerRole(a),targets=opp.filter(b=>pair[ar]?.includes(playerRole(b)));if(!targets.length)continue;
   // All plausible opposing roles share one interaction budget, not one bonus per defender.
   const ap=profiles?.[side]?.[a.id],def=targets.map(b=>profiles?.[other]?.[b.id]);
   const rateOK=v=>finite(v)&&v>=0&&v<=1,known=Number.isInteger(ap?.attackN)&&ap.attackN>=3&&ap.attackN<=ap.n&&rateOK(ap.attack)&&def.every(d=>Number.isInteger(d?.defenseN)&&d.defenseN>=3&&d.defenseN<=d.n&&rateOK(d.defense));
   out.push({side,attackerId:a.id,attacker:a.name,role:ar,opponents:targets.map(b=>({id:b.id,name:b.name,role:playerRole(b),share:1/targets.length})),evidence:known?'historical-role-proxy':'role-only',edge:known?cap(ap.attack-def.reduce((s,d)=>s+d.defense,0)/def.length,-1,1):null});
  }
 }return out
}
function blend(base,ctx,input,aux,ev,prior,now,league,policy){
 if(!valid(base)||!ctx||![base.awayXg,base.homeXg].every(x=>finite(x)&&x>0))return base;
 const parts=[],add=(name,q,reliability)=>{if(valid(q)&&finite(reliability)&&reliability>0){const learned=policy?.[name];const mult=finite(learned)?cap(learned,0,1.25):1;if(mult===0)return;parts.push({name,p:Object.fromEntries(K.map(k=>[k,q[k]])),w:Math.min(.12,nominal[name]*cap(reliability,0,1)*.5*mult)})}};
 const dist=(a,h)=>ctx.distribution(cap(a,.15,4.8),cap(h,.15,4.8));
 const tactical=ev?.tactical&&ts(ev.tactical.observedAt)<=now&&ts(ev.tactical.observedAt)<ts(ev.kickoff)&&String(ev.tactical.gameId)===String(ev.gameId)&&ev.tactical.awayId===ev.awayId&&ev.tactical.homeId===ev.homeId?ev.tactical:null,core=root.CurrentscySoccerRecoveryCore||(typeof require==='function'?require('./soccer-recovery-core.js'):null),T=root.CurrentscySoccerTactics||(typeof require==='function'?require('./soccer-tactical-interactions.js'):null);
 const pairs=players(ev?.lineups,ev?.playerProfiles);
 const goalEdge=side=>{const q=pairs.filter(x=>x.side===side&&finite(x.edge));return q.length?cap(q.reduce((s,x)=>s+x.edge,0)/q.length*.18,-.18,.18):0};
 if(pairs.some(x=>finite(x.edge)))add('players',dist(base.awayXg+goalEdge('away'),base.homeXg+goalEdge('home')),.5);
 // Single xG channel: no extra additive shot, possession or formation bonus.
 const E=root.CurrentscySoccerEvidence||(typeof require==='function'?require('../dashboard/soccer-evidence.js'):null),history=E?.cleanHistory?.(ev?.history);const a=history?.away?.xg,h=history?.home?.xg;
 if([a,h].every(x=>x?.n>=3&&finite(x.for)&&finite(x.against))){add('offenseDefense',dist((a.for+h.against)/2,(h.for+a.against)/2),Math.min(a.n,h.n)/8)}
 if(tactical?.away?.coach?.id&&tactical?.home?.coach?.id){const effect=side=>{const z=(tactical.interactions||[]).filter(x=>x.side===side&&x.metric==='xg'&&x.n>=3&&x.opponentN>=3&&finite(x.attackRelative)&&finite(x.defenseRelative)).sort((a,b)=>Number(b.condition.startsWith('formation:'))-Number(a.condition.startsWith('formation:'))||b.n-a.n)[0];return z?{a:cap(z.attackRelative*z.n/(z.n+10),-.3,.3),d:cap(z.defenseRelative*z.n/(z.n+10),-.3,.3),n:z.n}:null};const x=effect('away'),y=effect('home');if(x&&y&&!parts.some(p=>p.name==='offenseDefense'))add('coach',dist(base.awayXg+(x.a+y.d)/2,base.homeXg+(y.a+x.d)/2),Math.min(x.n,y.n)/8)}
 if(core&&aux)add('history',core.predict(input,aux,base,ctx,'hybrid'),.5);
 if(T&&tactical)add('state',T.simulate(tactical,base),.6);
 // League draw prevalence is a low-weight historical prior, never a forced draw.
 const d=prior?.leagues?.[league];if(prior?.schemaVersion===1&&ts(prior.generatedAt)<=now&&now-ts(prior.generatedAt)<45*864e5&&d?.validated===true&&d.n>=150&&finite(d.drawRate)&&d.drawRate>=.1&&d.drawRate<=.45&&base.draw<1&&!parts.some(p=>p.name==='history')){const r=cap(d.drawRate,.18,.36);add('history',{draw:r,home:base.home*(1-r)/(1-base.draw),away:base.away*(1-r)/(1-base.draw)},.5)}
 const total=parts.reduce((s,x)=>s+x.w,0),scale=total>.25?.25/total:1;let q=Object.fromEntries(K.map(k=>[k,base[k]]));for(const p of parts){p.w*=scale;for(const k of K)q[k]+=p.w*(p.p[k]-base[k])}
 const side=K.reduce((a,b)=>q[b]>q[a]?b:a),score=(side==='draw'?[Math.round((base.awayXg+base.homeXg)/2),Math.round((base.awayXg+base.homeXg)/2)]:side==='away'?[Math.max(1,Math.round(base.awayXg),Math.round(base.homeXg)+1),Math.round(base.homeXg)]:[Math.round(base.awayXg),Math.max(1,Math.round(base.homeXg),Math.round(base.awayXg)+1)]);
 // Keep conservative sensitivity: never increase qualification because of blend alone.
 return {...base,...q,side,awayScore:side===base.side?base.awayScore:score[0],homeScore:side===base.side?base.homeScore:score[1],rankScore:q[side],sensitivityFloor:Math.min(base.sensitivityFloor??0,q[side]),hybrid:{version:VERSION,provisional:true,base:Object.fromEntries(K.map(k=>[k,base[k]])),parts,matchups:pairs,baselineWeight:1-parts.reduce((s,p)=>s+p.w,0),missing:Object.keys(nominal).filter(k=>!parts.some(p=>p.name===k))}};
}
const api={VERSION,nominal,role,players,blend};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerHybrid=api;
})(typeof window!=='undefined'?window:globalThis);
