/* V4.1.1 evidence-first adaptive checkpoint engine. */
(function(root){
'use strict';
const topics={
nfl:['pass protection','coverage changes','play calling','clock management','fatigue'],
ncaa:['quarterback pressure','tempo','coaching adjustments','depth','clock management'],
nba:['pick-and-roll coverage','defensive switches','rotation changes','foul trouble','shot quality'],
ncaab:['zone defense','turnovers','bench depth','shot quality','foul trouble'],
soccer:['pressing','formation changes','substitutions','counterattacks','set pieces'],
nhl:['line changes','power plays','goaltending','shot quality','fatigue'],
mlb:['pitcher fatigue','bullpen changes','handedness','batting order','defensive changes'],
tennis:['serve effectiveness','return positioning','break points','surface','fatigue'],
ufc:['cardio','takedown defense','striking adjustments','grappling','round pace']};
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function questions(sport){return {Who:'Which starters, substitutes and coaches affect this matchup?',What:'Which schemes and matchup weaknesses are supported by evidence?',When:'When do scoring, fatigue and adjustments change?',Where:'How do venue, surface and travel affect performance?',Why:'Which measured factors explain changes rather than merely correlate?',How:'How can each side counter the other?',Followups:(topics[sport]||[]).map(t=>'What evidence shows a change in '+t+' and how does the opponent respond?')}}
function forecast(model,actual,completed){
 if(!model||!Array.isArray(model.expectedAway)||!Array.isArray(model.expectedHome))return null;
 const a=model.expectedAway,h=model.expectedHome,n=a.length;
 if(!n||h.length!==n||![...a,...h].every(finite)||!Number.isInteger(completed)||completed<0||completed>=n||!actual||![actual.away,actual.home].every(finite))return null;
 const sum=x=>x.reduce((s,v)=>s+v,0);
 const pa=sum(a.slice(0,completed)),ph=sum(h.slice(0,completed));
 // Shrink observed scoring pace toward prior; not evidence of a specific tactical cause.
 const weight=completed/(completed+4);
 const factor=(observed,expected)=>expected>0?1+weight*(Math.max(.5,Math.min(1.5,observed/expected))-1):1;
 return {away:Math.round(actual.away+sum(a.slice(completed))*factor(actual.away,pa)),home:Math.round(actual.home+sum(h.slice(completed))*factor(actual.home,ph)),completed,method:'Observed checkpoint + shrinkage-adjusted remaining historical scoring; uncalibrated'};
}
function summarize(rows){const valid=rows.filter(r=>r&&[r.mid,r.final].every(Number.isFinite));return {sample:valid.length,leads:valid.filter(r=>r.mid>0).length,blown:valid.filter(r=>r.mid>0&&r.final<0).length,trails:valid.filter(r=>r.mid<0).length,comebacks:valid.filter(r=>r.mid<0&&r.final>0).length}}
function render(sport,g,p,e){
 const q=questions(sport),c=p?.comparison||{},teams=(g.competitors||[]).map(x=>x.team?.displayName||'Unknown');
 const rows=Object.entries(q).filter(([k])=>k!=='Followups').map(([k,v])=>'<div class="v329-factor"><b>'+escape(k)+'</b><span>'+escape(v)+'</span></div>').join('');
 const evidence=[['Participants',teams.join(' vs ')],['Venue',g.venue?.fullName||g.venue?.name||'Not verified'],['Scheduled time',g.date||'Unavailable'],['Historical scoring',finite(c.awayScored)&&finite(c.homeScored)?c.awayScored+' / '+c.homeScored:'Unavailable'],['Rest days',finite(c.awayRest)&&finite(c.homeRest)?c.awayRest+' / '+c.homeRest:'Unavailable'],['Injury feed',Array.isArray(e?.injuries)?e.injuries.length+' entries; availability must be checked':'Unavailable']];
 return '<section class="v328-panel"><h3>Adaptive intelligence · V4.1.1</h3><p class="v328-note">Evidence-first questions for this matchup. Tactical causes remain hypotheses until verified.</p>'+evidence.map(([k,v])=>'<div class="v329-factor"><b>'+escape(k)+'</b><span>'+escape(v)+'</span></div>').join('')+'<details><summary>Who · What · When · Where · Why · How</summary>'+rows+q.Followups.map(x=>'<p>'+escape(x)+'</p>').join('')+'</details></section>';
}
const api={questions,forecast,summarize,render};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyAdaptive=api;
})(typeof window!=='undefined'?window:globalThis);
