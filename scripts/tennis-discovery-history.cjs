/* Descriptive historical evidence only; separate namespace from ESPN identities. */
'use strict';
const DAY=86400000,SOURCE='https://www.valuebetennis.com/en/donnees.htm';
const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,' ').trim().split(/\s+/).sort().join(' ');
function date(s){const v=String(s||'').trim().replace(' ','T');return /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v)?Date.parse(/Z$|[+-]\d\d:\d\d$/.test(v)?v:v+'Z'):NaN}
function surface(s){const k=key(s);if(/\b(?:hard|dur)\b/.test(k))return /\b(?:indoor|interieur)\b/.test(k)?'Indoor hard':'Hard';if(/\b(?:clay|terre|battue)\b/.test(k))return 'Clay';if(/\b(?:grass|gazon|herbe)\b/.test(k))return 'Grass';if(/\b(?:carpet|moquette)\b/.test(k))return 'Carpet';return null}
function historical(rows,fixtures,now){
 const names=new Map(),logs=new Map(),unique=new Map(),conflicts=new Set();
 for(const r of rows){
  const tour=String(r.genre||'').toLowerCase(),ids=[r.joueur1_id,r.joueur2_id].map(x=>String(x||'')),labels=[r.joueur1,r.joueur2],t=date(r.date),winner=ids.indexOf(String(r.vainqueur_id||'')),match=String(r.match_id||'');
  if(!['atp','wta'].includes(tour)||!match||!ids.every(Boolean)||ids[0]===ids[1]||!labels.every(x=>key(x).split(' ').length>=2)||!Number.isFinite(t)||t>=now||winner<0||!r.score||!/^\d/.test(String(r.score).trim())||/ret|walkover|w\/o|abandon|default/i.test(r.score))continue;
  const row={id:match,tour,t,ids,labels,winner,surface:surface(r.surface),score:String(r.score).slice(0,100)};
  const matchKey=tour+':'+match,old=unique.get(matchKey);if(old&&JSON.stringify(old)!==JSON.stringify(row))conflicts.add(matchKey);else unique.set(matchKey,row);
 }
 for(const [id,r] of unique){if(conflicts.has(id))continue;
  for(let i=0;i<2;i++){const k=key(r.labels[i]),pid=r.tour+':'+r.ids[i];if(!names.has(k))names.set(k,new Set());names.get(k).add(pid);
   if(!logs.has(pid))logs.set(pid,[]);logs.get(pid).push({...r,side:i})}
 }
 const profiles={};
 for(const f of fixtures||[]){
  if(f.modelEligible!==false||!Array.isArray(f.playerNames)||f.playerNames.length!==2||!Number.isFinite(Date.parse(f.start)))continue;
  const tour=['women','female'].includes(f.providerGender)?'wta':['men','male'].includes(f.providerGender)?'atp':null;
  const ids=f.playerNames.map(n=>{
   if(!n||key(n).split(' ').length<2||key(n).split(' ').some(v=>v.length===1))return null;
   const candidates=[...(names.get(key(n))||[])].filter(id=>!tour||id.startsWith(tour+':'));
   return candidates.length===1?candidates[0]:null;
  });
  if(!tour&&ids.some(id=>!id)||ids[0]&&ids[0]===ids[1]||ids.every(Boolean)&&ids[0].split(':')[0]!==ids[1].split(':')[0])continue;
  if(/^ATP/.test(f.tour)&&!ids[0]?.startsWith('atp:')||/^WTA/.test(f.tour)&&!ids[0]?.startsWith('wta:'))continue;
  const cutoff=Math.min(now,Date.parse(f.start))-2*DAY;
  const players=ids.map((pid,i)=>{
   const list=(logs.get(pid)||[]).filter(r=>r.t<cutoff).sort((a,b)=>b.t-a.t||a.id.localeCompare(b.id));
   const recent=list.slice(0,20),surfaces={};for(const r of recent){if(!r.surface)continue;const k=r.surface,s=surfaces[k]||={n:0,w:0};s.n++;s.w+=Number(r.winner===r.side)}
   return {name:f.playerNames[i],historyId:pid?'valuebetennis:'+pid:null,historyCount:pid?list.length:null,last5:recent.slice(0,5).map(r=>({date:new Date(r.t).toISOString(),opponent:r.labels[1-r.side],won:r.winner===r.side,surface:r.surface})),last20:{n:recent.length,w:recent.filter(r=>r.winner===r.side).length},surfaces};
  });
  if(!players.some(p=>p.historyCount>=2)||!tour&&players.some(p=>p.historyCount<2))continue;
  profiles[f.id]={id:f.id,start:f.start,playerNames:f.playerNames,identity:'unique exact full-name historical candidate; not official player-ID verification',source:SOURCE,cutoff:new Date(cutoff).toISOString(),players,modelEligible:false};
 }
 return {version:'tennis-discovery-history-v1',observedAt:new Date(now).toISOString(),source:SOURCE,license:'CC BY 4.0',fixtures:(fixtures||[]).length,matched:Object.keys(profiles).length,profiles,productionChanged:false}
}
module.exports={historical};
