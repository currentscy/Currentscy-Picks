/* Rules-aware singles scoring challenger. Conditional model masses, not calibrated odds. */
'use strict';
const M=require('./tennis.js'),S=require('./tennis-surface.js'),R=require('./tennis-serve-return.js'),VERSION='tennis-format-v1',DAY=86400000;
const finite=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),valid=v=>finite(v)&&v>=0&&v<=1;
const SOURCES={nextgen:'https://www.nextgenatpfinals.com/en/event/rules-and-innovations',slam:'https://www.usopen.org/en_US/news/articles/2022-03-16/us_open_to_join_all_grand_slams_in_playing_10point_final_set_tiebreak.html',standard:'https://www.world.tennis/en/about-us/governance/rules-and-regulations/'};
function rules(m){
 const t=M.officialMetadata(m),name=String(t.tournament||t.name||''),year=new Date(t.stamp).getUTCFullYear(),bo=t.bestOf;
 if(/\bnext\s*gen\b/i.test(name)&&t.id?.startsWith('tennis/atp:')&&year>=2017&&bo===5)return {key:'short4',bestOf:5,games:4,tieAt:3,tie:7,finalTie:7,noAd:true,source:SOURCES.nextgen};
 if(![3,5].includes(bo))return null;
 if(/\b(australian open|roland garros|french open|wimbledon|us open)\b/i.test(name)&&year>=2023)return {key:'slam',bestOf:bo,games:6,tieAt:6,tie:7,finalTie:10,noAd:false,source:SOURCES.slam};
 // 2022 transition and older slams, team events and experimental formats are not inferred.
 if(/\b(australian open|roland garros|french open|wimbledon|us open|davis cup|billie jean king|laver cup|united cup|fast4|uts)\b/i.test(name)||t.matchTiebreak===true||t.noAd===true||t.format==='match-tiebreak')return null;
 if(!/^(tennis\/(atp|wta):)/.test(t.id||'')&&!['itf','challenger'].includes(t.providerTour))return null;
 return {key:'standard',bestOf:bo,games:6,tieAt:6,tie:7,finalTie:7,noAd:false,source:SOURCES.standard};
}
function validSet(a,b,r){if(!r||![a,b].every(Number.isInteger)||Math.min(a,b)<0||a===b)return false;const hi=Math.max(a,b),lo=Math.min(a,b);return hi===r.games&&(lo<=r.games-2||lo===r.tieAt&&r.games===r.tieAt+1)||hi===r.tieAt+1&&lo===r.tieAt||hi===r.games+1&&lo===r.games-1&&r.tieAt===r.games}
function result(m,r=rules(m)){
 if(!r||!m.completed||m.exceptional||![0,1].includes(m.winner)||!Array.isArray(m.sets?.[0])||m.sets[0].length!==m.sets?.[1]?.length)return null;
 const n=m.sets[0].length,need=(r.bestOf+1)/2,score=[0,0],sets=[];
 if(n<need||n>r.bestOf)return null;
 for(let i=0;i<n;i++){const a=m.sets[0][i],b=m.sets[1][i];if(!validSet(a,b,r)||score.includes(need))return null;const winner=a>b?0:1;score[winner]++;sets.push({winner,a,b,tiebreak:Math.max(a,b)===r.tieAt+1&&Math.min(a,b)===r.tieAt,deciding:i===r.bestOf-1})}
 if(score[m.winner]!==need||score[1-m.winner]>=need)return null;
 return {score,sets,winner:m.winner};
}
function hold(p,noAd=false){if(!valid(p))return null;const q=1-p,pre=p**4*(1+4*q+10*q*q),deuce=20*p**3*q**3;return pre+deuce*(noAd?p:(p*p+q*q===0?.5:p*p/(p*p+q*q)))}
function tie(p0,p1,first,n=7){
 if(![p0,p1].every(valid)||![0,1].includes(first)||![7,10].includes(n))return null;
 const memo=new Map(),onServe=[p0,1-p1],deuce=p0*(1-p1)/(p0*(1-p1)+(1-p0)*p1||1);
 // Degenerate both servers always win/lose can never finish a tied tiebreak.
 const tailDen=p0*(1-p1)+(1-p0)*p1,tail=tailDen?deuce:.5;
 function f(a,b){if(Math.max(a,b)>=n&&Math.abs(a-b)>=2)return Number(a>b);if(a===n-1&&b===n-1)return tail;const k=a+'|'+b;if(memo.has(k))return memo.get(k);const i=a+b,server=i===0?first:(Math.floor((i-1)/2)%2===0?1-first:first),p=onServe[server],v=p*f(a+1,b)+(1-p)*f(a,b+1);memo.set(k,v);return v}
 return f(0,0);
}
function setMass(r,p0,p1,first,deciding=false){
 const h=[hold(p0,r.noAd),hold(p1,r.noAd)],out=new Map();if(h.some(x=>x===null))return [];
 const add=(a,b,next,m,tb)=>{const k=[a,b,next].join('|'),v=out.get(k)||{a,b,next,mass:0,tiebreak:tb};v.mass+=m;out.set(k,v)};
 function walk(a,b,server,mass){
  if(a===r.tieAt&&b===r.tieAt){const q=tie(p0,p1,server,deciding?r.finalTie:r.tie);add(a+1,b,1-server,mass*q,true);add(a,b+1,1-server,mass*(1-q),true);return}
  if(Math.max(a,b)>=r.games&&Math.abs(a-b)>=2){add(a,b,server,mass,false);return}
  const q=server===0?h[0]:1-h[1];walk(a+1,b,1-server,mass*q);walk(a,b+1,1-server,mass*(1-q));
 }walk(0,0,first,1);return [...out.values()];
}
function histories(target,rows,now,embargo=2*DAY){
 const r=rules(target),cutoff=Math.min(now,target.stamp)-embargo;if(!r)return null;
 const players=target.ids.map(()=>({first:{n:0,w:0},deciding:{n:0,w:0},tie:{n:0,w:0},sets:{n:0,w:0},matches:0}));
 for(const m of S.clean(rows,cutoff).filter(x=>x.stamp>=cutoff-730*DAY)){const mr=rules(m),v=result(m,mr);if(!v||mr.key!==r.key||mr.bestOf!==r.bestOf)continue;
 for(let i=0;i<2;i++){const k=target.ids.indexOf(m.ids[i]);if(k<0)continue;const p=players[k];p.matches++;for(let j=0;j<v.sets.length;j++){const z=v.sets[j],w=Number(z.winner===i);for(const a of ['sets',...(j===0?['first']:[]),...(z.deciding?['deciding']:[]),...(z.tiebreak?['tie']:[])]){p[a].n++;p[a].w+=w}}}}
 return {rules:r,players};
}
function simulateMatch(r,p0,p1,decidingEdge=0){
 if(!r||![p0,p1].every(x=>valid(x)&&x>0&&x<1))return null;
 const need=(r.bestOf+1)/2,dist={},sets=Array.from({length:r.bestOf},()=>({playedMass:0,side0Mass:0,tiebreakMass:0})),cache=new Map();
 const masses=(server,d)=>{const key=server+'|'+d;if(!cache.has(key)){const a=clamp(p0+(d?decidingEdge:0),.01,.99),b=clamp(p1-(d?decidingEdge:0),.01,.99);cache.set(key,setMass(r,a,b,server,d))}return cache.get(key)};
 function walk(a,b,server,mass){if(a===need||b===need){const k=a+'–'+b;dist[k]=(dist[k]||0)+mass;return}const i=a+b,d=i===r.bestOf-1,z=sets[i];z.playedMass+=mass;
 const groups=new Map();for(const x of masses(server,d)){const w=x.a>x.b?0:1,v=mass*x.mass;z.side0Mass+=w===0?v:0;z.tiebreakMass+=x.tiebreak?v:0;const k=w+'|'+x.next,g=groups.get(k)||{w,next:x.next,m:0};g.m+=v;groups.set(k,g)}
 for(const g of groups.values())walk(a+Number(g.w===0),b+Number(g.w===1),g.next,g.m);
 }walk(0,0,0,.5);walk(0,0,1,.5);
 const distribution=Object.entries(dist).map(([score,mass])=>({score,mass})).sort((a,b)=>b.mass-a.mass),mass0=distribution.filter(x=>+x.score.split('–')[0]===need).reduce((n,x)=>n+x.mass,0);
 return {distribution,matchMass0:mass0,sets:sets.map(z=>({...z,conditionalSide0:z.playedMass?z.side0Mass/z.playedMass:null,conditionalTiebreak:z.playedMass?z.tiebreakMass/z.playedMass:null})),winner:mass0>.5?0:mass0<.5?1:null,projected:distribution[0]?.score||null,calibrated:false};
}
function empiricalMatch(r,players){
 if(!players.every(p=>p.matches>=8&&p.sets.n>=16))return null;
 const rate=q=>(q.w+5)/(q.n+10),edge=(x,y)=>clamp(.5+(rate(x)-rate(y))/2,.1,.9),[a,b]=players,base=edge(a.sets,b.sets),first=a.first.n>=8&&b.first.n>=8?.65*base+.35*edge(a.first,b.first):base,dec=a.deciding.n>=5&&b.deciding.n>=5?.8*base+.2*edge(a.deciding,b.deciding):base;
 const need=(r.bestOf+1)/2,dist={},sets=Array.from({length:r.bestOf},()=>({playedMass:0,side0Mass:0,tiebreakMass:null}));
 function walk(a,b,mass){if(a===need||b===need){const k=a+'–'+b;dist[k]=(dist[k]||0)+mass;return}const i=a+b,p=i===0?first:i===r.bestOf-1?dec:base;sets[i].playedMass+=mass;sets[i].side0Mass+=mass*p;walk(a+1,b,mass*p);walk(a,b+1,mass*(1-p))}
 walk(0,0,1);const distribution=Object.entries(dist).map(([score,mass])=>({score,mass})).sort((a,b)=>b.mass-a.mass),matchMass0=distribution.filter(x=>+x.score.split('–')[0]===need).reduce((n,x)=>n+x.mass,0);
 return {distribution,matchMass0,sets:sets.map(z=>({...z,conditionalSide0:z.playedMass?z.side0Mass/z.playedMass:null,conditionalTiebreak:null})),winner:Math.abs(matchMass0-.5)<1e-12?null:matchMass0>.5?0:1,projected:distribution[0]?.score||null,calibrated:false};
}
function challenge(target,rows,now,baseline=null,embargo=2*DAY){
 const b=baseline||M.build(target,rows,now,null,embargo);if(![0,1].includes(b.winner))return null;
 const evidence=histories(target,rows,now,embargo);if(!evidence)return null;
 const p=R.profiles(target,rows,now,embargo),pointReady=p&&p.players.every(x=>['servePoints','returnPoints'].every(k=>x[k].all.n>=5&&valid(x[k].value)));
 if(!pointReady){const sim=empiricalMatch(evidence.rules,evidence.players);if(!sim)return null;return {version:VERSION,method:'format-matched-set-history',matchId:target.id,stamp:target.stamp,ids:target.ids,names:target.names,asOf:new Date(now).toISOString(),baselineVersion:b.version,baselineWinner:b.winner,baselineProjected:b.projected,baselineSets:b.sets,baselineScore:b.score,winner:sim.winner,score:2*sim.matchMass0-1,evidence:{...evidence,surface:S.getCourt(target)||'Unknown',servePointInputs:null,decidingPointAdjustment:null,firstServer:'not modeled'},simulation:sim,shadowOnly:true,calibrated:false}}
 const [a,z]=p.players;
 // Blend server's observed point win rate with opponent's return-point loss rate.
 const p0=(a.servePoints.value+1-z.returnPoints.value)/2,p1=(z.servePoints.value+1-a.returnPoints.value)/2;
 const [x,y]=evidence.players,shrunk=q=>(q.w+5)/(q.n+10),edge=x.deciding.n>=5&&y.deciding.n>=5?clamp(((shrunk(x.deciding)-shrunk(x.sets))-(shrunk(y.deciding)-shrunk(y.sets)))*.05,-.02,.02):0;
 const sim=simulateMatch(evidence.rules,p0,p1,edge);if(!sim)return null;
 return {version:VERSION,method:'serve-point-scoring',matchId:target.id,stamp:target.stamp,ids:target.ids,names:target.names,asOf:new Date(now).toISOString(),baselineVersion:b.version,baselineWinner:b.winner,baselineProjected:b.projected,baselineSets:b.sets,baselineScore:b.score,winner:sim.winner,score:2*sim.matchMass0-1,evidence:{...evidence,surface:p.surface,servePointInputs:[p0,p1],decidingPointAdjustment:edge,firstServer:'unknown; equally weighted'},simulation:sim,shadowOnly:true,calibrated:false};
}
function evaluate(captures,rows){
 const map=new Map(),bad=new Set();for(const m of rows||[]){const v=result(m);if(!v)continue;const old=map.get(m.id);if(old&&JSON.stringify(old.v)!==JSON.stringify(v))bad.add(m.id);else map.set(m.id,{m,v})}
 const totals={paired:0,baselineHits:0,candidateHits:0,exactScorePaired:0,baselineExact:0,candidateExact:0,tiebreakN:0,tiebreakBrier:0,setN:0,setBrier:0},byFormat={},seen=new Set();
 for(const c of captures||[]){const hit=map.get(c.matchId);if(!hit||bad.has(c.matchId)||seen.has(c.matchId)||!(Date.parse(c.asOf)<hit.m.stamp)||c.stamp!==hit.m.stamp||c.ids?.length!==2||!c.ids.every(id=>hit.m.ids.includes(id))||rules(hit.m)?.key!==c.evidence.rules.key)continue;
 const actual=c.ids.indexOf(hit.m.ids[hit.m.winner]);if(actual<0||![0,1].includes(c.winner))continue;seen.add(c.matchId);
 const score=hit.v.score[c.ids[0]===hit.m.ids[0]?0:1]+'–'+hit.v.score[c.ids[0]===hit.m.ids[0]?1:0];
 const g=byFormat[c.evidence.rules.key+'|'+(c.method||'unknown')]??=Object.fromEntries(Object.keys(totals).map(k=>[k,0]));for(const z of [totals,g]){z.paired++;z.baselineHits+=Number(c.baselineWinner===actual);z.candidateHits+=Number(c.winner===actual);if(c.baselineProjected&&c.simulation.projected){z.exactScorePaired++;z.baselineExact+=Number(c.baselineProjected===score);z.candidateExact+=Number(c.simulation.projected===score)}for(let i=0;i<hit.v.sets.length;i++){const s=c.simulation.sets[i],v=hit.v.sets[i];if(valid(s?.conditionalSide0)){z.setN++;z.setBrier+=(s.conditionalSide0-Number(c.ids[0]===hit.m.ids[v.winner]))**2}if(valid(s?.conditionalTiebreak)){z.tiebreakN++;z.tiebreakBrier+=(s.conditionalTiebreak-Number(v.tiebreak))**2}}}}
 for(const z of [totals,...Object.values(byFormat)]){z.setBrier=z.setN?z.setBrier/z.setN:null;z.tiebreakBrier=z.tiebreakN?z.tiebreakBrier/z.tiebreakN:null}
 return {totals,byFormat,promotion:false,calibrated:false};
}
function audit(rows,now){const groups={};for(const m of S.clean(rows,now-2*DAY)){const r=rules(m),k=r?.key||'unsupported',z=groups[k]??={matches:0,validCompletedScores:0,sets:0,tiebreaks:0,deciders:0};z.matches++;const v=result(m,r);if(!v)continue;z.validCompletedScores++;z.sets+=v.sets.length;z.tiebreaks+=v.sets.filter(x=>x.tiebreak).length;z.deciders+=v.sets.filter(x=>x.deciding).length}return groups}
module.exports={VERSION,rules,validSet,result,hold,tie,setMass,histories,simulateMatch,empiricalMatch,challenge,evaluate,audit};
