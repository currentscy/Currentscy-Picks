/* V4.2.18 readable tactical comparisons. Descriptive edges only. */
(function(root){'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),finite=Number.isFinite;
function compare(a,b,mode='high',format=x=>x.toFixed(1)){
 if(!finite(a)||!finite(b)||mode==='neutral'||format(a)===format(b))return {side:null,bar:null};
 const side=(mode==='low'?a<b:a>b)?'away':'home';
 // Bar shows relative magnitude favoring the better value, never probability. Signed metrics use text only.
 const bar=a>=0&&b>=0&&a+b>0?(mode==='low'?b:a)/(a+b):null;
 return {side,bar};
}
function row(label,a,b,teams,opts={}){
 if(!finite(a)||!finite(b))return '';
 const format=opts.format||((x)=>x.toFixed(1)),q=compare(a,b,opts.mode||'high',format),name=q.side?teams[q.side]:null;
 const edge=opts.mode==='neutral'?'':name?'<small class="tc-edge tc-'+q.side+'">'+esc(name)+' edge</small>':'<small class="tc-edge">Even at shown precision</small>';
 const bar=q.bar===null?'':'<div class="tc-bar" aria-hidden="true"><i style="width:'+Math.max(0,Math.min(100,q.bar*100)).toFixed(1)+'%"></i><i></i></div>';
 return '<div class="tc-row"><div class="tc-values"><b class="tc-away">'+esc(format(a))+'</b><span>'+esc(label)+'</span><b class="tc-home">'+esc(format(b))+'</b></div>'+bar+edge+'</div>';
}
function section(title,teams,rows,note=''){const body=rows.filter(Boolean).join('');return body?'<section class="v328-panel tc-section"><h3 class="v328-heading">'+esc(title)+'</h3><div class="tc-values tc-labels"><b>'+esc(teams.away)+'</b><span>Metric</span><b>'+esc(teams.home)+'</b></div>'+body+(note?'<small class="muted">'+esc(note)+'</small>':'')+'</section>':''}
const api={compare,row,section};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTacticalComparison=api;
})(typeof window!=='undefined'?window:globalThis);
