/* Isolated, read-only comparison. No hooks into model inputs or grades. */
(function (root) {
  'use strict';
  const K = typeof module !== 'undefined' && module.exports ? require('./nfl-kickoff.js') : root.CurrentscyKickoff;
  const sides = [-1,0,1], kinds = ['spread','moneyline'];
  const pct = n=>Number.isInteger(n) && n>=0 && n<=100;
  const band = v=>Math.sign(v-50)*(1+[60,70,80,90].filter(t=>Math.max(v,100-v)>=t).length);
  const key = 'currentscy.nfl.money.notes.1';
  const valid = (a,kind)=>kinds.includes(kind) && Array.isArray(a) && a.length===6 &&
    a.slice(0,2).every(v=>Number.isInteger(v) && Math.abs(v)<=5) &&
    a.slice(2).every((v,i)=>sides.includes(v) || (i===1 || i===2) && v===null) &&
    (kind==='spread' || a[4]===null);
  function inputs(data,rows) {
    const map = new Map();
    if (data?.version !== 1 || !data.results || Array.isArray(data.results)) return map;
    for (const g of rows) {
      const r = data.results[g.id];
      if (!g.side || !r || !Array.isArray(r.game) || r.game.length!==6 ||
          ![g.start,g.away,g.home,g.a,g.h,g.line].every((v,i)=>v===r.game[i])) continue;
      const out = {};
      for (const k of kinds) if (valid(r[k],k) && (k!=='moneyline' || r[k][5]===Math.sign(g.margin))) out[k]=r[k];
      if (Object.keys(out).length) map.set(g.id,out);
    }
    return map;
  }
  function compare(rows,map,kind,minimum,team) {
    const cutoff = [51,60,70,80,90].indexOf(Number(minimum))+1, games=[];
    if (!cutoff || !kinds.includes(kind)) return {n:0};
    for (const g of rows) {
      const sample = map.get(g.id)?.[kind];
      if (!g.side || !valid(sample,kind)) continue;
      const [money,tickets,gap,move,line,result]=sample;
      const focus = team && team!=='All teams' ? (team===g.home?1:team===g.away?-1:0) : g.side;
      if (!focus) continue;
      games.push({focus,money,tickets,gap,move,line,result,pick:g.pick,win:Math.sign(g.margin)});
    }
    const record = (include,grade=g=>g.result*g.focus)=>K.rate(games.filter(include).map(grade));
    const backed=g=>Math.abs(g.money)>=cutoff;
    return {n:games.length, forMoney:record(g=>g.focus*g.money>=cutoff), againstMoney:record(g=>g.focus*g.money<=-cutoff),
      forBets:record(g=>g.focus*g.tickets>=cutoff), againstBets:record(g=>g.focus*g.tickets<=-cutoff),
      majority:record(backed,g=>g.result*Math.sign(g.money)),
      gap:record(g=>g.gap===g.focus), conflict:record(g=>g.focus*g.money>=cutoff && g.focus*g.tickets<0),
      gained:record(g=>g.move===g.focus), lost:record(g=>g.move===-g.focus),
      reverse:record(g=>g.line===-g.focus && g.tickets*g.focus>0),
      agree:record(g=>backed(g) && g.pick===Math.sign(g.money),g=>g.pick*g.win),
      disagree:record(g=>backed(g) && g.pick===-Math.sign(g.money),g=>g.pick*g.win)};
  }
  function identity(game) {
    const side=where=>game?.competitors?.find(c=>c.homeAway===where)?.team?.abbreviation;
    const id=String(game?.id), away=side('away'), home=side('home'), start=Date.parse(game?.date)/1000;
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(start) || ![away,home].every(t=>typeof t==='string' && /^[A-Z]{2,3}$/.test(t)) || away===home) return null;
    return {id,start,away,home};
  }
  // A checked historical run can survive a stale generic Pages build. Never
  // let it imply that a current per-game reading is available.
  function feedStatus(liveData, summary, now, kickoff) {
    const status=liveData?.status;
    const verified=Date.parse(summary?.generatedAt)/1000;
    const checked=summary?.version===1 && Number.isInteger(summary?.coverage?.attempted) && summary.coverage.attempted>0 && typeof summary?.checked==='string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(summary.checked) && Number.isFinite(verified) &&
      verified<=now && now-verified<=172800;
    if (status==='unavailable') return 'Automatic feed temporarily unavailable. The next scheduled refresh will retry.';
    if (status==='inactive' && !checked) return 'Automatic feed inactive. Waiting for a successful scheduled provider check.';
    if (kickoff && kickoff-now>259200) return 'Automatic updates begin within 72 hours of kickoff.';
    if (status==='idle') return 'No eligible pregame fixtures in the current automatic refresh.';
    if (status==='connected') return 'No recent verified shares for this game in the latest automatic refresh.';
    if (checked) return 'Historical provider check succeeded. Waiting for the next verified pregame refresh.';
    return 'Automatic feed status unavailable. The next scheduled refresh will retry.';
  }
  function live(data,g,kind,now) {
    const r=data?.games?.[g?.id], v=r?.[kind];
    if (!g || !kinds.includes(kind) || data?.version!==1 || data.status!=='connected' ||
        !Array.isArray(r?.game) || r.game.length!==3 || ![g.start,g.away,g.home].every((x,i)=>x===r.game[i]) ||
        !Number.isInteger(r.asOf) || r.asOf>now || now-r.asOf>=7200 || now>=g.start ||
        !Array.isArray(v) || v.length!==3 || !pct(v[0]) || !pct(v[1]) ||
        !(kind==='spread'?sides.includes(v[2]):v[2]===null)) return null;
    return {money:v[0],tickets:v[1],side:v[2],at:r.asOf};
  }
  // Notes are opt-in and local to this browser. Use an exact game and timestamp,
  // retain the first and last observations only, and never merge them with a feed.
  function read() {
    try {
      const raw = JSON.parse(root.localStorage.getItem(key)||'{}');
      return raw && typeof raw==='object' && !Array.isArray(raw) ? raw : {};
    } catch {return {}}
  }
  const noteKey = (g,kind)=>[g.id,g.start,g.away,g.home,kind].join('/');
  function note(data,g,kind,now) {
    const x=data[noteKey(g,kind)];
    if (!kinds.includes(kind) || !x || ![x.first,x.last].every(v=>v &&
      Number.isInteger(v.at) && v.at>0 && v.at<=now && v.at<g.start && pct(v.money) && pct(v.tickets) &&
      (kind==='moneyline'?v.line===null:Number.isFinite(v.line) && Math.abs(v.line)<=60 && v.line*2%1===0 && v.line!==0)) ||
      x.first.at>x.last.at) return null;
    return x;
  }
  function save(g,kind,sample) {
    const now=Math.floor(Date.now()/1000);
    if (!g || now>=g.start || !kinds.includes(kind)) return false;
    try {
      const data=read(), id=noteKey(g,kind), old=note(data,g,kind,now);
      if (sample===null) delete data[id];
      else {
        const last={money:sample.money,tickets:sample.tickets,line:sample.line,at:now};
        data[id]={first:old?.first || last,last};
        if (!note(data,g,kind,now)) return false;
      }
      root.localStorage.setItem(key,JSON.stringify(data));
      return true;
    } catch {return false}
  }
  function notes(data,rows,now) {
    const map = new Map();
    for (const g of rows) {
      if (g.start>=now || !g.side) continue;
      const out={};
      for (const kind of kinds) {
        const r=note(data,g,kind,now);
        if (!r) continue;
        const {first:a,last:b}=r, moved=a.at!==b.at, gap=b.money-b.tickets;
        if (kind==='spread' && Math.sign(b.line)!==g.side) continue;
        out[kind]=[band(b.money),band(b.tickets),Math.abs(gap)>=10 ? Math.sign(gap) : 0,
          moved ? Math.sign(b.money-a.money) : null, moved && kind==='spread' ? Math.sign(b.line-a.line) : null,
          Math.sign(g.margin-(b.line||0))];
      }
      if (Object.keys(out).length) map.set(g.id,out);
    }
    return map;
  }
  const api = {inputs,compare,feedStatus,live,identity,note,save,notes,read,band};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.CurrentscyNFLMoney=Object.freeze(api);
})(globalThis);
