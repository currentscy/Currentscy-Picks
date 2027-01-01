/* Shared presentation contract only. Sport adapters provide already-rendered
 * body content; this module never computes forecasts, prices or settlements. */
(function(root){
'use strict';
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const routes={game:'data-game',ufcCard:'data-ufc-card',tennisDiscovery:'data-tennis-discovery',boxingFight:'data-boxing-fight',boxingDay:'data-boxing-day'};
const variants={standard:'',winner:' v374-winner-card',upset:' v374-winner-card upset-full-card',globalWinner:' upset-card',tennisDaily:' tennis-daily-card',completed:' completed-game'};
const color=x=>/^#[0-9a-f]{6}$/i.test(x||'')?x:'#a6adbb';
function shell({id,route='game',variant='standard',colors,entry,grade,savedPick,body=''}={}){
 if(!Object.hasOwn(routes,route)||!Object.hasOwn(variants,variant)||id==null||String(id)==='')return '';
 const attr=(key,value)=>value==null?'':' '+key+'="'+escape(value)+'"';
 return '<button type="button" class="game-row'+variants[variant]+'" '+routes[route]+'="'+escape(id)+'"'+
  attr('data-upset-entry',Number.isInteger(entry)&&entry>=0?entry:null)+attr('data-grade',grade)+attr('data-saved-pick',savedPick)+
  (colors?' style="--away-color:'+color(colors.away)+';--home-color:'+color(colors.home)+'"':'')+'>'+body+'</button>';
}
function row({rank,team='',summary='View →',footer='',...props}={}){
 return shell({...props,body:'<div class="rowtop">'+
  (rank==null?'':'<span class="rank">'+escape(rank)+'</span>')+
  '<span class="team">'+team+'</span><span class="prob">'+summary+'</span></div>'+footer});
}
const api={shell,row};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyGameCard=api;
})(typeof window!=='undefined'?window:globalThis);
