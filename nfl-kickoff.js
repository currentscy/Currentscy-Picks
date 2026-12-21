/* Read-only NFL history. No dependency from predictions, player picks or training. */
(function (root) {
  'use strict';
  const ET = new Intl.DateTimeFormat('en-US', {
    timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23', weekday:'long'
  });
  const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const windows = ['Monday night','Thursday night','Sunday early','Sunday afternoon','Sunday night',
    'All nights','Late starts','Morning','All kickoffs', ...days];
  const situations = ['All situations','Home favorite','Away favorite','Neutral site','International',
    'Holiday','Division game','Favorite on short rest','Favorite more rested','Favorite less rested'];
  const bands = ['Any spread','Up to 3','3½ to 6½','7 to 9½','10 or more'];
  function slot(ms) {
    if (!Number.isFinite(ms)) return null;
    const p = Object.fromEntries(ET.formatToParts(ms).map(x => [x.type,x.value]));
    const day = p.weekday, time = +p.hour*60 + +p.minute;
    const night = time >= 19*60;
    const window = night && ['Sunday','Thursday','Monday'].includes(day) ? day+' night'
      : time < 12*60 ? 'Morning' : night ? 'All nights'
      : day === 'Sunday' ? (time < 15*60 ? 'Sunday early' : 'Sunday afternoon') : day;
    const md = p.month+'-'+p.day;
    const holiday = (p.month === '11' && day === 'Thursday' && +p.day >= 22 && +p.day <= 28)
      || ['12-24','12-25','01-01'].includes(md);
    return {day, time, date:p.year+'-'+md, window, holiday, night};
  }

  function validSplit(s) {
    return s && Number.isSafeInteger(s.observations) && s.observations > 0 &&
      [s.first, s.last].every(pair => Array.isArray(pair) && pair.length === 2 &&
        pair.every(x => Number.isInteger(x) && x >= 0 && x <= 100));
  }
  function decode(data) {
    if (data?.version !== 1 || !Array.isArray(data.games) || !data.games.length) throw Error('Invalid NFL history');
    const ids = new Set(), fixtures = new Set();
    return data.games.map(row => {
      const [id,season,start,away,home,a,h,line,post,division,neutral,abroad,ar,hr] = row;
      const key = [season,start,away,home].join('|');
      if (row.length !== 14 || !/^\d+$/.test(id) || ids.has(id) || fixtures.has(key) ||
          !Number.isInteger(season) || season < 2021 || !Number.isInteger(start) || start < 1609459200 || start > 4102444800 ||
          ![away,home].every(s => /^[A-Z]{2,3}$/.test(s)) || away === home ||
          ![a,h].every(n => Number.isInteger(n) && n >= 0 && n <= 150) || a+h === 0 ||
          (line !== null && (!Number.isFinite(line) || Math.abs(line) > 60 || line*2 % 1)) ||
          ![post,division,neutral,abroad].every(n => n === 0 || n === 1) ||
          ![ar,hr].every(n => n === null || Number.isInteger(n) && n >= 0)) throw Error('Malformed or duplicate NFL result');
      ids.add(id);
      fixtures.add(key);
      const side = Math.sign(line || 0), margin = h-a, size = Math.abs(line||0);
      const pick = data.picks?.[id], shares = {};
      for (const kind of ['moneyline','spread']) {
        const snapshot = data.splits?.[id]?.[kind];
        if (validSplit(snapshot)) shares[kind] = snapshot;
      }
      return {id,season,start,away,home,a,h,line,post,division,neutral,abroad,ar,hr,side,margin,
        ...slot(start*1000), pick:pick === 1 || pick === -1 ? pick : null, shares,
        favorite:side ? (side === 1 ? home : away) : null,
        band:side ? bands[size <= 3 ? 1 : size < 7 ? 2 : size < 10 ? 3 : 4] : null,
        win:side ? Math.sign(margin)*side : null,
        cover:side ? Math.sign(margin*side-size) : null};
    });
  }
  function inWindow(g, name) {
    return name === 'All kickoffs' || g.window === name || g.day === name ||
      (name === 'All nights' && g.night) || (name === 'Late starts' && g.time >= 21*60);
  }
  function inSituation(g, situation) {
    const f = g.side === 1 ? g.hr : g.ar, other = g.side === 1 ? g.ar : g.hr;
    switch (situation) {
      case 'Home favorite': return !g.neutral && g.side === 1;
      case 'Away favorite': return !g.neutral && g.side === -1;
      case 'Neutral site': return !!g.neutral;
      case 'International': return !!g.abroad;
      case 'Division game': return !!g.division;
      case 'Holiday': return g.holiday;
      case 'Favorite on short rest': return g.side !== 0 && f !== null && f <= 5;
      case 'Favorite more rested': return g.side !== 0 && f !== null && other !== null && f > other;
      case 'Favorite less rested': return g.side !== 0 && f !== null && other !== null && f < other;
      default: return true;
    }
  }
  function groups(rows, filters) {
    const {window,season,stage,team,role,situation,band} = filters;
    const selected = [], rest = [];
    for (const g of rows) {
      if (season && season !== 'All seasons' && String(g.season) !== season) continue;
      if ((stage === 'Regular season' && g.post) || (stage === 'Playoffs' && !g.post)) continue;
      if (team && team !== 'All teams' && (team !== g.away && team !== g.home ||
          role === 'As favorite' && g.favorite !== team ||
          role === 'As underdog' && (!g.side || g.favorite === team))) continue;
      if (band && band !== bands[0] && g.band !== band || !inSituation(g,situation)) continue;
      (inWindow(g,window) ? selected : rest).push(g);
    }
    return {selected,rest};
  }
  // Wilson intervals are descriptive for a single group. No significance or edge claim.
  function rate(values) {
    let won = 0, lost = 0, tied = 0;
    for (const v of values) {
      if (v === 1) won++;
      else if (v === -1) lost++;
      else if (v === 0) tied++;
    }
    const n = won+lost, p = n ? won/n : null;
    if (!n) return {won,lost,tied,n,p,range:null};
    const z = 1.96, d = 1+z*z/n, mid = (p+z*z/(2*n))/d;
    const delta = z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;
    return {won,lost,tied,n,p,range:[Math.max(0,mid-delta),Math.min(1,mid+delta)]};
  }
  function stats(rows) {
    const picks = rows.filter(g => g.pick && g.margin);
    const accuracy = games => rate(games.map(g => g.pick*Math.sign(g.margin)));
    return {games:rows.length, missing:rows.filter(g=>g.line === null).length,
      even:rows.filter(g=>g.line === 0).length, win:rate(rows.map(g=>g.win)), cover:rate(rows.map(g=>g.cover)),
      ai:accuracy(picks), agree:accuracy(picks.filter(g=>g.side === g.pick)),
      oppose:accuracy(picks.filter(g=>g.side === -g.pick))};
  }
  function support(rows, kind, minimum) {
    const paired = rows.filter(g => g.side && g.shares[kind]);
    const favored = (g,index) => g.side === 1 ? g.shares[kind].last[index] : 100-g.shares[kind].last[index];
    const mean = items => items.length ? items.reduce((sum,x)=>sum+x,0)/items.length : null;
    const strong = paired.filter(g=>favored(g,0) >= minimum);
    const outcome = g=>kind === 'spread' ? g.cover : g.win;
    const changes = paired.filter(g=>g.shares[kind].observations > 1);
    return {n:paired.length, money:mean(paired.map(g=>favored(g,0))),
      tickets:mean(paired.map(g=>favored(g,1))), changes:changes.length,
      movement:mean(changes.map(g=>g.side*(g.shares[kind].last[0]-g.shares[kind].first[0]))),
      strong:rate(strong.map(outcome)), against:rate(paired.filter(g=>favored(g,0) <= 100-minimum).map(outcome))};
  }
  const api = {slot, decode, inWindow, groups, rate, stats, support, windows, situations, bands};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CurrentscyKickoff = Object.freeze(api);
})(globalThis);
