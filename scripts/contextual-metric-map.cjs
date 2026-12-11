'use strict';
// Equivalence here means the measured statistic only, not equivalence of
// a pregame average to a realized outcome or a production scoring coefficient.
const norm=x=>String(x||'').trim().toLowerCase().replace(/\s+/g,' ');
const aliases={
 football:[['yards per play','yards/play'],['passing yards per attempt','passing yards/attempt'],['rushing yards per attempt','rushing yards/attempt']],
 basketball:[['three-point %','three-point percentage'],['rebounds','total rebounds'],['offensive rebounds']],
 hockey:[['faceoff %','faceoff percentage'],['shots on goal']],
 soccer:[['expected goals','xg'],['shots on target'],['shots','total shots']],
};
function family(s){return ['nfl','ncaa'].includes(s)?'football':['nba','ncaab'].includes(s)?'basketball':s==='nhl'?'hockey':s;}
function key(s,label){const v=norm(label);return (aliases[family(s)]||[]).find(x=>x.includes(v))?.[0]||v}
function same(s,a,b){return !!norm(a)&&!!norm(b)&&key(s,a)===key(s,b)}
function signalLabel(x){return String(x?.text||'').split(/ tactical research snapshot favored | favored | signed home edge /)[0].trim()}
function metricLabel(x){return String(x?.text||'').split(' · ').at(-1)}
module.exports={key,same,signalLabel,metricLabel};
