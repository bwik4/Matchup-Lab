// ===================== MY LEAGUE (ESPN fantasy basketball) =====================
// Reads data/nba/league/* (written by espn_league.py from your private ESPN league) and builds
// My Team, This Week's Matchup, Waivers, Trade Analyzer, Trade Finder and League tabs on the NBA Fantasy page.
// Projections and values come from nbaProjections()/nbaValues() in index.html, scored with your league's own settings.

const LG_TABS = [['team', 'My Team'], ['moves', 'Add / Drop'], ['matchup', 'Matchup'], ['startsit', 'Start / Sit'], ['waivers', 'Waivers'], ['trade', 'Trade'], ['finder', 'Trade Finder'], ['league', 'League']];
const LG_POS = ['PG', 'SG', 'SF', 'PF', 'C'];
const SLOT_ELIG = { PG: ['PG'], SG: ['SG'], SF: ['SF'], PF: ['PF'], C: ['C'], G: ['PG', 'SG'], F: ['SF', 'PF'], 'SG/SF': ['SG', 'SF'],
  'G/F': ['PG', 'SG', 'SF'], 'PF/C': ['PF', 'C'], 'F/C': ['SF', 'PF', 'C'], UTIL: LG_POS };
const SLOT_ORDER = ['PG', 'SG', 'SF', 'PF', 'C', 'G', 'F', 'SG/SF', 'G/F', 'PF/C', 'F/C', 'UTIL', 'BE', 'IR'];
const OUT_INJ = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION']);
const INJ_TXT = { OUT: 'Out', INJURY_RESERVE: 'IR', SUSPENSION: 'Suspended', DAY_TO_DAY: 'DTD', QUESTIONABLE: 'Q', DOUBTFUL: 'D', PROBABLE: 'P' };
S.lgTab = (() => { try { return localStorage.getItem('ml-lg-tab') || 'team'; } catch (e) { return 'team'; } })();
S.lgWaive = 'week'; S.lgSsDay = null; S.lgSsN = 1;
S.lgSsPick = (() => { try { return JSON.parse(localStorage.getItem('ml-lg-ss-pick') || '[]'); } catch (e) { return []; } })();
const lgSsSave = () => { try { localStorage.setItem('ml-lg-ss-pick', JSON.stringify(S.lgSsPick)); } catch (e) { /* storage off */ } }; S.lgGive = new Set(); S.lgGet = new Set(); S.lgTradeTeam = null; S.lgNeed = 'any'; S.lgMe = null;

function lgLoad() {
  if (NBA.lg && !(NBA.lg.state === 'none' && Date.now() - NBA.lg.at > 20000)) return NBA.lg;
  NBA.lg = { state: 'loading' };
  const b = `?v=${Date.now()}`, dir = 'data/nba/league';
  Promise.all([
    d3.json(`${dir}/league.json${b}`),
    ...['teams', 'rosters', 'free_agents', 'matchups'].map((n) => d3.csv(`${dir}/${n}.csv${b}`).then((rows) => rows.map(clean)).catch(() => [])),
  ]).then(([info, teams, rosters, fa, matchups]) => {
    if (!info || !teams.length) throw new Error('no league');
    NBA.lg = { state: 'ok', info, teams, rosters, fa, matchups };
    NBA.lgScore = info.scoring && Object.keys(info.scoring).length ? info.scoring : null;
    const slots = info.slots || {};
    const size = Object.entries(slots).filter(([k]) => k !== 'IR').reduce((s, [, n]) => s + n, 0);
    if (size) NR_ROSTER = size;
    if (info.teams) S.nrTeams = info.teams;
    if (NBA.lgScore && !S.nfFmtTouched) S.nfFmt = 'league';
    try { S.lgMe = Number(localStorage.getItem('ml-lg-me')) || null; } catch (e) { /* private mode */ }
    if (!teams.some((t) => t.team_id === S.lgMe)) S.lgMe = info.my_team_id || teams[0].team_id;
    NBA.nrCache = {}; NBA.nfCache = {};
    lgRender();
  }, (err) => { console.warn('My League (NBA) load failed, retrying', err); NBA.lg = { state: 'none', at: Date.now() }; setTimeout(lgRender, 21000); lgRender(); });
  return NBA.lg;
}

function lgRender() { setTimeout(() => { if ((S.view === 'fantasy' && S.sport === 'nba') || S.view === 'home') { try { render(); } catch (e) { console.error(e); } } }, 0); }

// ESPN player -> box score player id (by team + name, then name alone)
function lgPidMap() {
  if (NBA.lgPid) return NBA.lgPid;
  const full = new Map(), name = new Map(), short = new Map();
  NBA.byPid.forEach((logs, pid) => {
    const l = logs[logs.length - 1], k = nmKey(l.player);
    full.set(`${l.team}|${k}`, pid);
    name.set(k, name.has(k) && name.get(k) !== pid ? null : pid);
    short.set(`${l.team}|${nmShort(l.player)}`, pid);
  });
  return (NBA.lgPid = (p) => full.get(`${p.pro_team}|${nmKey(p.player)}`) || name.get(nmKey(p.player)) || short.get(`${p.pro_team}|${nmShort(p.player)}`) || null);
}

const lgPos = (p) => String(p.positions || '').split('/').filter((x) => LG_POS.includes(x));
const lgDates = (L) => { const a = []; for (let d = etToday(); d <= (L.info.matchup_end || etToday()); d = dayShift(d, 1)) a.push(d); return a; };

// one player's projected points for each of his games on the given dates (opponent, home/away, back-to-back, day-to-day)
function lgDaysFor(r, team, inj, ret, D, dates, lastLog) {
  const days = [];
  if (!r || r.proj == null || r.sitting) return days;
  NBA.games.forEach((g) => {
    if (g.status === 'final' || g.gameday <= lastLog || !dates.includes(g.gameday) || (g.away_team !== team && g.home_team !== team)) return;
    if (OUT_INJ.has(inj) && (!ret || ret > g.gameday)) return;
    const home = g.home_team === team, opp = home ? g.away_team : g.home_team, dr = D.by.get(opp), pos = r.pos;
    const raw = dr && D.lg[pos] ? dr[pos] / D.lg[pos] : 1, f = 1 + (raw - 1) * 0.5 * Math.min(1, (dr ? dr.games : 0) / 15);
    const v = r.proj * f * (home ? 1.01 : 0.99) * (nbaPlayedOn(team, dayShift(g.gameday, -1)) ? 0.96 : 1) * (inj === 'DAY_TO_DAY' ? 0.8 : 1);
    days.push({ date: g.gameday, v });
  });
  return days;
}
// every player in the league (rostered + free agents) with projections and this matchup's games
function lgPlayers(D) {
  const L = NBA.lg, fmt = NBA.lgScore ? 'league' : 'espn';
  const key = `${fmt}|${S.nrTeams}|${L.info.built_at}`;
  if (L.cache && L.cache.key === key) return L.cache;
  const P = nbaProjections(fmt, D), repl = nbaValues(P, S.nrTeams), byPid = new Map(P.rows.map((r) => [r.pid, r]));
  const pidOf = lgPidMap(), dates = lgDates(L), lastLog = P.lastLog;
  const mk = (p, fa) => {
    const pid = pidOf(p), r = pid ? byPid.get(pid) : null, inj = String(p.injury || 'ACTIVE').toUpperCase();
    const days = lgDaysFor(r, p.pro_team, inj, p.return_date, D, dates, lastLog);
    const out = OUT_INJ.has(inj) ? INJ_TXT[inj] : r && r.seasonOut ? 'Out for season' : r && r.missed >= 3 ? `Missed L${r.missed}` : INJ_TXT[inj] || '';
    return { ...p, fa, pid, r, pos: lgPos(p), proj: r ? r.proj : null, value: r && r.value != null ? r.value : 0, games: r ? r.games : 0,
      days, wkGames: days.length, wkProj: Math.round(days.reduce((s, x) => s + x.v, 0)), status: out };
  };
  const rostered = L.rosters.map((p) => mk(p, false)), fa = L.fa.map((p) => mk(p, true));
  const byTeam = new Map(L.teams.map((t) => [t.team_id, rostered.filter((p) => p.team_id === t.team_id)]));
  const faVals = fa.map((p) => p.value).sort((a, b) => b - a);
  const pad = Math.max(0, faVals.length ? mean(faVals.slice(0, 5)) : 0); // what an open roster spot is worth: a top waiver pickup
  return (L.cache = { key, P, repl, rostered, fa, byTeam, dates, pad, fmt, D });
}

// best daily lineups: each day, fill the starting slots with the players who have a game, highest projection first
function lgPlan(players, slots, dates) {
  const list = Object.entries(slots || {}).filter(([k]) => k !== 'BE' && k !== 'IR').flatMap(([k, n]) => Array(n).fill(k));
  return dates.map((date) => {
    const c = players.filter((p) => p.slot !== 'IR').map((p) => ({ p, v: (p.days.find((x) => x.date === date) || {}).v })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
    const owner = Array(list.length).fill(-1), started = [], sat = [];
    const can = (x, s) => (SLOT_ELIG[list[s]] || LG_POS).some((q) => x.p.pos.includes(q)) || (list[s] === 'UTIL');
    const tryPlace = (i, seen) => {
      for (let s = 0; s < list.length; s += 1) {
        if (seen[s] || !can(c[i], s)) continue;
        seen[s] = true;
        if (owner[s] < 0 || tryPlace(owner[s], seen)) { owner[s] = i; return true; }
      }
      return false;
    };
    c.forEach((x, i) => { (tryPlace(i, Array(list.length).fill(false)) ? started : sat).push(x); });
    owner.forEach((i, sl) => { if (i >= 0) c[i].slot = list[sl]; });
    return { date, games: c.length, started, sat, open: Math.max(0, list.length - started.length), pts: started.reduce((s, x) => s + x.v, 0),
      var: started.reduce((s, x) => s + (0.3 * x.v) ** 2, 0) };
  });
}
const lgPlanSum = (plan) => ({ pts: plan.reduce((s, d) => s + d.pts, 0), starts: plan.reduce((s, d) => s + d.started.length, 0),
  games: plan.reduce((s, d) => s + d.games, 0), sd: Math.sqrt(plan.reduce((s, d) => s + d.var, 0)) });
const normCdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };

// roster strength for trades: fill the starting slots by position with the highest values (starters count in full),
// then the bench counts at half (bench players fill in on nights starters are off). Open spots are worth a top waiver pickup.
// Because positions matter, a trade can help both teams: each side fills a thin spot with a surplus player.
function lgTeamScore(players, slots, pad) {
  const list = Object.entries(slots || {}).filter(([k]) => k !== 'BE' && k !== 'IR').flatMap(([k, n]) => Array(n).fill(k));
  const bench = (slots && slots.BE) || 3;
  const c = players.map((p) => ({ pos: p.pos.length ? p.pos : LG_POS, v: Math.max(p.value || 0, pad) }));
  for (let i = 0; i < list.length + bench; i += 1) c.push({ pos: LG_POS, v: pad }); // waiver fill-ins
  c.sort((a, b) => b.v - a.v);
  const owner = Array(list.length).fill(-1);
  const tryPlace = (i, seen) => {
    for (let s = 0; s < list.length; s += 1) {
      if (seen[s] || !(SLOT_ELIG[list[s]] || LG_POS).some((q) => c[i].pos.includes(q))) continue;
      seen[s] = true;
      if (owner[s] < 0 || tryPlace(owner[s], seen)) { owner[s] = i; return true; }
    }
    return false;
  };
  const start = new Set();
  c.forEach((x, i) => { if (start.size < list.length && tryPlace(i, Array(list.length).fill(false))) start.add(i); });
  const inLineup = new Set(owner.filter((i) => i >= 0));
  const rest = c.filter((_, i) => !inLineup.has(i)).slice(0, bench);
  return owner.reduce((s, i) => s + (i >= 0 ? c[i].v : 0), 0) + 0.5 * rest.reduce((s, x) => s + x.v, 0);
}
function lgTrade(X, give, get, me, them) {
  const sl = NBA.lg.info.slots, mine = X.byTeam.get(me) || [], theirs = X.byTeam.get(them) || [];
  const gv = new Set(give.map((p) => p.espn_id)), gt = new Set(get.map((p) => p.espn_id));
  const before = lgTeamScore(mine, sl, X.pad), tBefore = lgTeamScore(theirs, sl, X.pad);
  const after = lgTeamScore([...mine.filter((p) => !gv.has(p.espn_id)), ...get], sl, X.pad);
  const tAfter = lgTeamScore([...theirs.filter((p) => !gt.has(p.espn_id)), ...give], sl, X.pad);
  return { me: Math.round(after - before), them: Math.round(tAfter - tBefore) };
}

// the game a player's team has on a day (today by default), as "vs BOS 7:00 PM" / "@ BOS · Final"
const lgGameOn = (team, date) => NBA.games.find((g) => g.gameday === date && (g.away_team === team || g.home_team === team));
function lgGameTxt(p, date = etToday()) {
  const g = lgGameOn(p.pro_team, date); if (!g) return '';
  const home = g.home_team === p.pro_team, opp = home ? g.away_team : g.home_team;
  return `${home ? 'vs' : '@'} ${opp}${g.status === 'final' ? ' · Final' : g.status === 'in' || g.status === 'live' ? ' · Live' : ` ${tmTxt(kickDate(g))}`}`;
}
// injury tag shown right after the name: DTD, Out, IR...
const lgTag = (p) => { const i = String(p.injury || '').toUpperCase(); return INJ_TXT[i] || (p.r && p.r.seasonOut ? 'Out' : ''); };
const lgNameCol = { f: 'player', label: 'Player', l: true, node: (v, r) => [v, lgTag(r) ? h('span', { class: 'lg-inj' }, lgTag(r)) : null] };
const lgGameCol = (label = 'Game') => ({ f: 'gameTxt', label, l: true, fmt: (v) => v || '—', cls: (v) => (v ? '' : 'lg-nog') });
const lgTeam = (id) => NBA.lg.teams.find((t) => t.team_id === id) || {};
const lgName = (p) => `${p.player}`;
const lgClick = (p) => (p.pid ? () => { S.nfPlayer = p.pid; render(); $('#nf-player').scrollIntoView({ behavior: 'smooth', block: 'start' }); } : null);
const signed = (v) => (v == null ? '—' : v > 0 ? `+${v}` : String(v));
const valCls = (v) => (v > 0 ? 'nr-up' : v < 0 ? 'nr-dn' : '');

function renderNFLeague(D) {
  const card = $('#nf-league'), L = lgLoad();
  if (!card) return;
  const body = $('.lg-body'), tabs = $('.lg-tabs');
  $('.lg-me').hidden = L.state !== 'ok';
  if (L.state === 'loading') { tabs.hidden = true; body.replaceChildren(h('p', { class: 'note' }, 'Loading your league…')); return; }
  if (L.state !== 'ok') {
    tabs.hidden = true; $('.lg-title').textContent = 'My League';
    body.replaceChildren(
      h('p', { class: 'note' }, 'Connect your ESPN league to see your team, matchup, waivers and trade tools here.'),
      h('ol', { class: 'lg-steps' },
        h('li', null, 'In your GitHub repo, go to Settings → Secrets and variables → Actions.'),
        h('li', null, 'Add three secrets: ', h('b', null, 'ESPN_S2'), ', ', h('b', null, 'ESPN_SWID'), ' and ', h('b', null, 'ESPN_LEAGUE_ID'), '.'),
        h('li', null, 'Go to Actions → Update ESPN league → Run workflow.')));
    return;
  }
  // scoring button for the league's own settings
  const seg = $('.nf-fmt');
  if (NBA.lgScore && !seg.querySelector('[data-v="league"]')) {
    seg.prepend(h('button', { 'data-v': 'league' }, 'My League'));
    document.querySelectorAll('.nf-fmt button').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.v === S.nfFmt)); b.onclick = () => { S.nfFmt = b.dataset.v; S.nfFmtTouched = true; render(); }; });
  }
  const X = lgPlayers(D), me = S.lgMe;
  $('.lg-title').textContent = L.info.name || 'My League';
  tabs.hidden = false;
  tabs.replaceChildren(...LG_TABS.map(([k, lbl]) => h('button', { type: 'button', 'aria-current': String(S.lgTab === k),
    onclick: () => { S.lgTab = k; try { localStorage.setItem('ml-lg-tab', k); } catch (e) { /* ignore */ } render(); } }, lbl)));
  const meSel = $('.lg-me');
  meSel.replaceChildren(...L.teams.map((t) => h('option', { value: t.team_id }, t.name)));
  meSel.value = String(me); meSel.onchange = () => { S.lgMe = Number(meSel.value); try { localStorage.setItem('ml-lg-me', meSel.value); } catch (e) { /* ignore */ } render(); };
  const fn = { team: lgTabTeam, moves: lgTabMoves, matchup: lgTabMatchup, startsit: lgTabStartSit, waivers: lgTabWaivers, trade: lgTabTrade, finder: lgTabFinder, league: lgTabLeague }[S.lgTab] || lgTabTeam;
  body.replaceChildren(...fn(X, me));
}

// starters and bench as two tables, each under a bar
const lgSec = (label) => h('div', { class: 'lg-sec' }, label);
function lgSplit(name, cols, rows, isBench, opts) {
  const st = rows.filter((r) => !isBench(r)), be = rows.filter(isBench);
  return [lgSec('Starters'), lgTable(`${name}-s`, cols, st, opts), ...(be.length ? [lgSec('Bench'), lgTable(`${name}-b`, cols, be, opts)] : [])];
}
function lgTable(name, cols, rows, opts) { const t = h('table', { class: `t-${name}` }, h('thead'), h('tbody')); table(t, name, cols, rows, { ...opts, rerender: render }); return h('div', { class: 'scroll' }, t); }

// ---------- My Team ----------
function lgTabTeam(X, me) {
  const L = NBA.lg, t = lgTeam(me), mine = X.byTeam.get(me) || [];
  const plan = lgPlan(mine, L.info.slots, X.dates), sum = lgPlanSum(plan);
  const scores = L.teams.map((x) => ({ id: x.team_id, v: lgTeamScore(X.byTeam.get(x.team_id) || [], L.info.slots, X.pad) })).sort((a, b) => b.v - a.v);
  const vr = scores.findIndex((s) => s.id === me) + 1;
  const rows = mine.map((p) => ({ ...p, so: SLOT_ORDER.indexOf(p.slot), posTxt: p.pos.join('/') || '—', gameTxt: lgGameTxt(p) }));
  const out = [
    h('div', { class: 'stats' },
      tile(`${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`, `Record · ${ordinal(t.standing)} place`),
      tile(ordinal(vr), `Roster value, of ${L.teams.length}`),
      tile(String(Math.round(sum.pts)), 'Projected pts left this matchup'),
      tile(`${sum.starts} / ${sum.games}`, 'Games you can start / games left')),
    ...lgSplit('lgroster', [
      { f: 'slot', label: 'Slot', l: true }, lgNameCol, { f: 'posTxt', label: 'Pos', l: true }, { f: 'pro_team', label: 'Team', l: true },
      lgGameCol(), { f: 'proj', label: 'Proj /g', group: true },
      { f: 'wkGames', label: 'Games Left' }, { f: 'wkProj', label: 'Week Proj' }, { f: 'value', label: 'ROS Value', group: true, cls: valCls },
    ], rows, (p) => p.slot === 'BE' || p.slot === 'IR', { sort: { f: 'so', dir: 'asc' }, onClick: (p) => { const f = lgClick(p); if (f) f(); } }),
  ];
  const lost = plan.filter((d) => d.sat.length);
  out.push(h('h3', null, 'Daily Lineups'), lgTable('lgdays', [
    { f: 'day', label: 'Day', l: true }, { f: 'games', label: 'Games' }, { f: 'starts', label: 'Starts' }, { f: 'open', label: 'Open Slots' },
    { f: 'sit', label: 'Bench (no slot)', l: true }, { f: 'pts', label: 'Proj', group: true },
  ], plan.map((d) => ({ day: dayLabel(d.date), date: d.date, games: d.games, starts: d.started.length, open: d.open, sit: d.sat.map((x) => x.p.player).join(', '), pts: Math.round(d.pts) })),
  { sort: { f: 'date', dir: 'asc' } }));
  if (lost.some((d) => d.sat.length)) out.push(h('p', { class: 'note' }, 'Bench (no slot) = players with a game who don\'t fit in your starting slots that day.'));
  return out;
}

// ---------- Add / Drop ----------
// Each free agent paired with the player on your roster he should replace. Scored on three things:
//   This week: points he adds to your best daily lineups for the rest of this matchup (schedule + opponents)
//   Next 14 days: his games x proj x opponent strength, minus the same for the player you drop
//   Rest of season: ROS value difference (stats, minutes, role)
const LG_SPAN = 14;
function lgAhead(X, p) {
  const inj = String(p.injury || 'ACTIVE').toUpperCase();
  if (!p.r || p.proj == null || p.r.sitting || p.r.seasonOut) return { g: 0, pts: 0, f: 1 };
  const from = etToday(), to = dayShift(from, LG_SPAN), D = X.D;
  let g = 0, pts = 0, fs = 0;
  NBA.games.forEach((x) => {
    if (x.status === 'final' || x.gameday <= X.P.lastLog || x.gameday < from || x.gameday >= to || (x.away_team !== p.pro_team && x.home_team !== p.pro_team)) return;
    if (OUT_INJ.has(inj) && (!p.return_date || p.return_date > x.gameday)) return;
    const opp = x.home_team === p.pro_team ? x.away_team : x.home_team, dr = D.by.get(opp), pos = p.r.pos;
    const raw = dr && D.lg[pos] ? dr[pos] / D.lg[pos] : 1, f = 1 + (raw - 1) * 0.5 * Math.min(1, (dr ? dr.games : 0) / 15);
    g += 1; fs += f; pts += p.proj * f * (inj === 'DAY_TO_DAY' ? 0.85 : 1);
  });
  return { g, pts, f: g ? fs / g : 1 };
}
function lgTabMoves(X, me) {
  const L = NBA.lg, mine = (X.byTeam.get(me) || []).filter((p) => p.slot !== 'IR');
  const base = lgPlanSum(lgPlan(mine, L.info.slots, X.dates)).pts;
  const ahead = new Map();
  const A = (p) => { if (!ahead.has(p.espn_id)) ahead.set(p.espn_id, lgAhead(X, p)); return ahead.get(p.espn_id); };
  const drops = mine.slice().sort((a, b) => a.value - b.value).slice(0, 5);
  const pool = X.fa.filter((p) => p.proj != null && !(p.status || '').startsWith('Out') && !OUT_INJ.has(String(p.injury || '').toUpperCase()));
  const byVal = pool.slice().sort((a, b) => b.value - a.value).slice(0, 40), byWk = pool.slice().sort((a, b) => b.wkProj - a.wkProj).slice(0, 40);
  const cands = [...new Map([...byVal, ...byWk].map((p) => [p.espn_id, p])).values()];
  const sched = (f) => (f >= 1.04 ? 'Easy' : f <= 0.96 ? 'Tough' : 'Avg');
  const rows = [];
  cands.forEach((p) => {
    const a = A(p);
    let best = null;
    drops.forEach((d) => {
      const wk = lgPlanSum(lgPlan([...mine.filter((x) => x.espn_id !== d.espn_id), p], L.info.slots, X.dates)).pts - base;
      const b = A(d), n14 = a.pts - b.pts, ros = (p.value || 0) - (d.value || 0);
      const score = wk + 0.5 * n14 + 0.3 * ros;
      if (!best || score > best.score) best = { d, wk, n14, ros, score, b };
    });
    if (!best || best.score <= 0) return;
    const r = p.r || {}, trend = r.l10 != null && r.fpg ? r.l10 - r.fpg : 0;
    const why = [];
    if (p.wkGames > best.d.wkGames) why.push(`${p.wkGames} game${p.wkGames === 1 ? '' : 's'} left this week vs ${best.d.wkGames}`);
    if (a.g > best.b.g) why.push(`${a.g} games in next ${LG_SPAN} days vs ${best.b.g}`);
    if (a.f >= 1.04) why.push('soft upcoming opponents');
    if (trend >= 3) why.push(`hot: ${fp1(r.l10)} L10 vs ${fp1(r.fpg)} season`);
    if (best.ros > 0) why.push('better rest-of-season value');
    if (best.d.status) why.push(`${best.d.player} is ${best.d.status}`);
    rows.push({ ...p, posTxt: p.pos.join('/') || '—', l10: r.l10 != null ? fp1(r.l10) : null, g14: a.g, sched: sched(a.f),
      drop: best.d.player, dropInfo: `${best.d.player} (${best.d.pos.join('/')}, ${show(best.d.proj)} /g)`,
      wk: Math.round(best.wk), n14: Math.round(best.n14), ros: Math.round(best.ros), score: Math.round(best.score),
      type: best.ros >= 0 ? 'Keeper' : 'Streamer', why: why.join(' · ') || 'Higher projection' });
  });
  rows.sort((a, b) => b.score - a.score);
  const top = rows.slice(0, 20);
  const out = [];
  if (top.length) {
    const t = top[0];
    out.push(h('div', { class: 'stats' },
      tile(t.player, `Best add · ${t.posTxt} · ${t.pro_team}`, 'g'),
      tile(t.drop, 'Drop for him', 'r'),
      tile(signed(t.wk), 'Pts added this matchup', t.wk >= 0 ? 'g' : 'r'),
      tile(signed(t.n14), `Pts added next ${LG_SPAN} days`, t.n14 >= 0 ? 'g' : 'r')),
    h('p', { class: 'note' }, `Why: ${t.why}.${L.info.matchup_adds != null ? ` Adds used this matchup: ${L.info.matchup_adds}.` : ''}`));
  }
  out.push(top.length ? lgTable('lgmoves', [
    { f: 'player', label: 'Add', l: true }, { f: 'posTxt', label: 'Pos', l: true }, { f: 'pro_team', label: 'Team', l: true },
    { f: 'status', label: 'Status', l: true, cls: (v) => (v ? 'nr-warn' : '') }, { f: 'proj', label: 'Proj /g', group: true }, { f: 'l10', label: 'L10' },
    { f: 'wkGames', label: 'Games Wk', group: true }, { f: 'g14', label: `Games ${LG_SPAN}d` }, { f: 'sched', label: 'Sched', l: true, cls: (v) => (v === 'Easy' ? 'nr-up' : v === 'Tough' ? 'nr-dn' : '') },
    { f: 'drop', label: 'Drop', l: true, group: true }, { f: 'wk', label: 'Wk +', cls: valCls, fmt: signed }, { f: 'n14', label: `${LG_SPAN}d +`, cls: valCls, fmt: signed },
    { f: 'ros', label: 'ROS +', cls: valCls, fmt: signed }, { f: 'type', label: 'Type', l: true, cls: (v) => (v === 'Keeper' ? 'nr-up' : '') },
    { f: 'why', label: 'Why', l: true },
  ], top, { sort: { f: 'score', dir: 'desc' }, onClick: (p) => { const f = lgClick(p); if (f) f(); } }) : h('p', { class: 'note' }, 'No pickups beat anyone on your roster right now.'));
  out.push(h('p', { class: 'note' }, `Ranked by points added to your lineups this matchup, plus half the points added over the next ${LG_SPAN} days (games × projection × opponent), plus rest-of-season value. Drop candidates are your ${drops.length} lowest-value players not on IR: ${drops.map((d) => d.player).join(', ')}. Keeper = better for the rest of the season too; Streamer = short-term schedule play.`));
  return out;
}

// ---------- Matchup ----------
function lgTabMatchup(X, me) {
  const L = NBA.lg, m = L.matchups.find((x) => x.home_id === me || x.away_id === me);
  if (!m) return [h('p', { class: 'note' }, 'No matchup this week.')];
  const home = m.home_id === me, opp = home ? m.away_id : m.home_id;
  const now = { me: home ? m.home_score : m.away_score, opp: home ? m.away_score : m.home_score };
  const pm = lgPlan(X.byTeam.get(me) || [], L.info.slots, X.dates), po = lgPlan(X.byTeam.get(opp) || [], L.info.slots, X.dates);
  const a = lgPlanSum(pm), b = lgPlanSum(po);
  const fa = now.me + a.pts, fb = now.opp + b.pts, sd = Math.sqrt(a.sd ** 2 + b.sd ** 2) || 1, win = normCdf((fa - fb) / sd);
  const days = X.dates.map((d, i) => ({ date: d, day: dayLabel(d), mg: pm[i].started.length, mp: Math.round(pm[i].pts), og: po[i].started.length, op: Math.round(po[i].pts) }));
  const top = (plan) => { const m2 = new Map(); plan.forEach((d) => d.started.forEach((x) => { const o = m2.get(x.p.espn_id) || { ...x.p, g: 0, pts: 0 }; o.g += 1; o.pts += x.v; m2.set(x.p.espn_id, o); })); return [...m2.values()].map((p) => ({ ...p, pts: Math.round(p.pts), gameTxt: lgGameTxt(p) })); };
  const cols = [lgNameCol, { f: 'pro_team', label: 'Team', l: true }, lgGameCol(), { f: 'g', label: 'Starts Left' }, { f: 'pts', label: 'Proj Left', group: true }];
  return [
    h('div', { class: 'stats' },
      tile(`${Math.round(now.me)} – ${Math.round(now.opp)}`, `So far vs ${lgTeam(opp).name}`),
      tile(`${Math.round(fa)} – ${Math.round(fb)}`, 'Projected final'),
      tile(`${Math.round(win * 100)}%`, 'Win chance', win >= 0.5 ? 'g' : 'r'),
      tile(`${a.starts} / ${b.starts}`, 'Starts left, you / them')),
    lgTable('lgmdays', [{ f: 'day', label: 'Day', l: true }, { f: 'mg', label: 'Your Starts', group: true }, { f: 'mp', label: 'Your Proj' }, { f: 'og', label: 'Their Starts', group: true }, { f: 'op', label: 'Their Proj' }],
      days, { sort: { f: 'date', dir: 'asc' } }),
    h('div', { class: 'lg-two' },
      h('div', null, h('h3', null, 'Your Players'), lgTable('lgmme', cols, top(pm), { sort: { f: 'pts', dir: 'desc' } })),
      h('div', null, h('h3', null, lgTeam(opp).name), lgTable('lgmopp', cols, top(po), { sort: { f: 'pts', dir: 'desc' } }))),
  ];
}

// ---------- Waivers ----------
// ---------- Start / Sit ----------
// "Who should I start?": search any NBA player (your team, other teams, free agents, or anyone with box scores this season),
// add 2 or more, pick how many to start, and get the call for the chosen day. Same layout as the NFL start/sit.
function lgSsPicker(X, me, day, why) {
  const L = NBA.lg, idOf = (p) => (p.espn_id != null ? `e${p.espn_id}` : `p${p.pid}`), known = new Set();
  const all = [...X.rostered, ...X.fa].map((p) => { if (p.pid) known.add(p.pid); return p; });
  // anyone else in the box scores this season, built the same way (no ESPN record, so no fantasy team)
  X.P.rows.forEach((r) => { if (known.has(r.pid) || r.seasonOut) return; const inj = String(r.inj || '').toUpperCase();
    all.push({ player: r.player, pro_team: r.team, pid: r.pid, r, pos: [], posTxt: r.pos, injury: inj, other: true, days: lgDaysFor(r, r.team, inj, null, X.D, X.dates.length ? X.dates : [day], X.P.lastLog) }); });
  const byId = new Map(all.map((p) => [idOf(p), p]));
  S.lgSsPick = S.lgSsPick.filter((id) => byId.has(id));
  const ps = S.lgSsPick.map((id) => byId.get(id)), vOf = (p) => (p.days.find((x) => x.date === day) || {}).v || 0;
  const add = (p) => { const id = idOf(p); if (!S.lgSsPick.includes(id)) { S.lgSsPick = [...S.lgSsPick, id]; lgSsSave(); render(); } };
  const where = (p) => (p.team_id === me ? 'Your team' : p.fa ? 'Free agent' : p.other ? 'Not in league list' : lgTeam(p.team_id).abbrev || lgTeam(p.team_id).name || '');
  const posOf = (p) => (p.pos && p.pos.length ? p.pos.join('/') : p.posTxt || (p.r && p.r.pos) || '');
  const sug = h('div', { class: 'ssx-sug', hidden: true });
  const q = h('input', { type: 'search', placeholder: 'Search any player to add', 'aria-label': 'Search players', autocomplete: 'off', oninput: () => {
    const w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hits = w.length && q.value.trim().length > 1 ? all.filter((p) => !S.lgSsPick.includes(idOf(p)) && w.every((x) => String(p.player).toLowerCase().includes(x))).sort((a, b) => (b.proj || (b.r && b.r.proj) || 0) - (a.proj || (a.r && a.r.proj) || 0)).slice(0, 6) : [];
    sug.hidden = !hits.length;
    sug.replaceChildren(...hits.map((p) => h('button', { type: 'button', onclick: () => add(p) }, h('b', null, p.player), h('span', { class: 'muted' }, `${posOf(p)} · ${p.pro_team}`), h('small', null, where(p)))));
  } });
  const mine = (X.byTeam.get(me) || []).filter((p) => p.slot !== 'IR' && !S.lgSsPick.includes(idOf(p))).sort((a, b) => vOf(b) - vOf(a));
  const pick = h('select', { 'aria-label': 'Add from your team', onchange: (e) => { const p = byId.get(e.target.value); if (p) add(p); } },
    h('option', { value: '' }, '+ From your team'), ...mine.map((p) => h('option', { value: idOf(p) }, `${p.player} · ${posOf(p)}`)));
  const chips = h('div', { class: 'ssx-chips' }, ...ps.map((p) => h('span', { class: 'ssx-chip' }, `${p.player} (${posOf(p)})`,
    h('button', { type: 'button', 'aria-label': `Remove ${p.player}`, onclick: () => { S.lgSsPick = S.lgSsPick.filter((x) => x !== idOf(p)); lgSsSave(); render(); } }, '✕'))),
    ps.length ? h('button', { type: 'button', class: 'more', onclick: () => { S.lgSsPick = []; lgSsSave(); render(); } }, 'Clear') : null);
  const out = [h('h2', { class: 'fx-h' }, 'Who Should I Start?'), h('div', { class: 'ssx' }, h('div', { class: 'ssx-in' }, q, pick), sug, chips)];
  if (ps.length < 2) { out.push(h('p', { class: 'note' }, `Add 2 or more players to get a start/sit call for ${dayLabel(day)}.`)); return out; }
  const rows = ps.map((p) => ({ p, score: vOf(p), game: lgGameTxt(p, day) })).sort((a, b) => b.score - a.score);
  const N = Math.min(Math.max(1, S.lgSsN), rows.length - 1);
  out.push(h('div', { class: 'ssx-in' }, h('span', { class: 'muted' }, 'Spots to fill'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Spots to fill' }, ...Array.from({ length: rows.length - 1 }, (_, i) => i + 1).slice(0, 5).map((k) =>
      h('button', { type: 'button', 'aria-pressed': String(k === N), onclick: () => { S.lgSsN = k; render(); } }, `Start ${k}`)))));
  const st = rows.slice(0, N), sit = rows.slice(N), gap = st.length && sit.length ? st[st.length - 1].score - sit[0].score : 0;
  const nm = (r) => r.p.player, list = (a) => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  out.push(h('p', { class: 'ssx-v' }, 'Start ', h('b', null, list(st.map(nm))), ` over ${list(sit.map(nm))}${day === etToday() ? ' today' : ` on ${dayLabel(day)}`}.`,
    gap < 2 && sit.length && sit[0].score > 0 ? h('span', { class: 'muted' }, ` Close call: within ${show(fp1(gap))} points, so check the injury news before tip.`) : null));
  const reason = (r) => { const p = r.p; if (!r.game) return 'No game that day.'; if (!r.score) return `Listed ${lgTag(p) || 'out'}, so he won't play.`; const t = why(p); return t ? `${t.replace(/^./, (c) => c.toUpperCase())}.` : ''; };
  out.push(h('div', { class: 'ssx-grid' }, ...rows.map((r, i) => { const on = i < N, p = r.p, x = p.r || {};
    return h('div', { class: `fx-ss${on ? ' on' : ''}` },
      h('div', { class: 'fx-ss-top' }, h('span', { class: `fx-tag${on ? ' on' : ''}` }, `${on ? 'Start' : 'Sit'} · #${i + 1}`), h('small', null, `${posOf(p)} · ${r.game || `${p.pro_team} · no game`}`)),
      h('h3', null, p.player, lgTag(p) ? h('span', { class: 'lg-inj' }, lgTag(p)) : null),
      h('div', { class: 'fx-ss-nums' }, h('div', null, h('b', null, r.game ? show(fp1(r.score)) : '—'), h('small', null, 'Proj')), h('div', null, h('b', null, show(x.fpg)), h('small', null, 'Season /g')),
        h('div', null, h('b', null, show(x.l10)), h('small', null, 'Last 10')), h('div', null, h('b', null, show(x.min)), h('small', null, 'Min'))),
      h('p', null, reason(r)), h('small', { class: 'muted' }, where(p)));
  })));
  return out;
}
// Pick a day: your best lineup that day (every slot filled with the highest projections that fit), what to change from your
// current ESPN lineup (today only), who sits, and a head-to-head comparison of any two of your players.
function lgTabStartSit(X, me) {
  const L = NBA.lg, mine = (X.byTeam.get(me) || []).filter((p) => p.slot !== 'IR'), D = X.D, dates = X.dates.length ? X.dates : [etToday()];
  if (!dates.includes(S.lgSsDay)) S.lgSsDay = dates[0];
  const day = S.lgSsDay, today = day === etToday(), plan = lgPlan(mine, L.info.slots, [day])[0];
  const vOf = (p) => (p.days.find((x) => x.date === day) || {}).v || 0;
  const oppOf = (p) => { const g = lgGameOn(p.pro_team, day); return g ? (g.home_team === p.pro_team ? g.away_team : g.home_team) : null; };
  const dRank = (p) => { const o = oppOf(p), pos = p.r && p.r.pos, row = o && D && D.by.get(o); return row && row[`${pos}_rk`] != null ? row[`${pos}_rk`] : null; };
  const why = (p) => { const bits = []; const rk = dRank(p), o = oppOf(p); if (rk != null) bits.push(`${o} defense ${ordinal(rk)} vs ${NF_POS[p.r.pos] || p.r.pos}`);
    if (p.r && p.r.l10 != null && p.r.fpg != null) bits.push(p.r.l10 >= p.r.fpg + 2 ? 'hot lately' : p.r.l10 <= p.r.fpg - 2 ? 'cold lately' : ''); if (lgTag(p)) bits.push(lgTag(p)); return bits.filter(Boolean).join(', '); };
  const row = (p, extra) => ({ ...p, ...extra, gameTxt: lgGameTxt(p, day), dayProj: fp1(vOf(p)), l10: p.r ? p.r.l10 : null, why: why(p) });
  const startRows = plan.started.map((x) => row(x.p, { slotNow: x.slot, so: SLOT_ORDER.indexOf(x.slot) }));
  const sitRows = plan.sat.map((x) => row(x.p, {})), idle = mine.filter((p) => !lgGameOn(p.pro_team, day)).map((p) => row(p, {}));
  const out = [h('div', { class: 'lg-ss-pick' }, h('b', null, 'Day'), (() => { const sel = h('select', { 'aria-label': 'Day', onchange: (e) => { S.lgSsDay = e.target.value; render(); } }, dates.map((d) => h('option', { value: d }, `${dayLabel(d)}${d === etToday() ? ' (today)' : ''}`))); sel.value = day; return sel; })(),
    h('span', { class: 'note', style: 'margin:0' }, `${plan.games} of your players play · ${plan.started.length} can start · ${Math.round(plan.pts)} projected pts`))];
  // today: compare with the lineup set in ESPN right now
  if (today) {
    const startedIds = new Set(plan.started.map((x) => x.p.espn_id)), live = mine.filter((p) => p.slot !== 'BE');
    const ins = plan.started.filter((x) => x.p.slot === 'BE').map((x) => x.p), outs = live.filter((p) => !startedIds.has(p.espn_id));
    const gain = Math.round(plan.pts - live.reduce((a, p) => a + vOf(p), 0));
    out.push(ins.length ? h('p', { class: 'lg-ss-v' }, 'Change your lineup: start ', h('b', null, ins.map((p) => p.player).join(', ')), outs.length ? [' and bench ', h('span', { class: 'nr-dn' }, outs.map((p) => p.player).join(', '))] : null, gain > 0 ? ` (+${gain} projected pts)` : '')
      : h('p', { class: 'lg-ss-v' }, 'Your ESPN lineup is already the best one for today.'));
  }
  const cols = [lgNameCol, { f: 'posTxt', label: 'Pos', l: true }, lgGameCol(), { f: 'dayProj', label: 'Proj', group: true }, { f: 'l10', label: 'L10' }, { f: 'why', label: 'Why', l: true }];
  const fix = (rs) => rs.map((r) => ({ ...r, posTxt: r.pos.join('/') || '—' }));
  out.push(lgSec('Start'), lgTable('lgss-s', [{ f: 'slotNow', label: 'Slot', l: true }, ...cols], fix(startRows), { sort: { f: 'so', dir: 'asc' }, onClick: (p) => { const f = lgClick(p); if (f) f(); } }));
  if (sitRows.length) out.push(lgSec('Sit (plays, but no open slot)'), lgTable('lgss-b', cols, fix(sitRows), { sort: { f: 'dayProj', dir: 'desc' }, onClick: (p) => { const f = lgClick(p); if (f) f(); } }));
  if (idle.length) out.push(h('p', { class: 'note' }, `No game ${today ? 'today' : 'that day'}: ${idle.map((p) => p.player).join(', ')}.`));
  out.push(...lgSsPicker(X, me, day, why));
  out.push(h('p', { class: 'note' }, 'Proj = his projection for that game in your league\'s scoring: his per-minute rate and minutes, adjusted for the opponent\'s defense against his position, home or away, back-to-backs and day-to-day status. Out players have no game.'));
  return out;
}

function lgTabWaivers(X, me) {
  const L = NBA.lg, mine = (X.byTeam.get(me) || []).filter((p) => p.slot !== 'IR');
  const drops = mine.slice().sort((a, b) => a.value - b.value).slice(0, 3);
  const base = lgPlanSum(lgPlan(mine, L.info.slots, X.dates)).pts;
  const week = S.lgWaive === 'week';
  let list = X.fa.filter((p) => p.proj != null);
  list = list.sort((a, b) => (week ? b.wkProj - a.wkProj : b.value - a.value)).slice(0, 60);
  // what each pickup adds to your lineups this matchup if you drop your lowest-value player who isn't playing more
  if (week) {
    list.forEach((p) => {
      let best = -Infinity, who = null;
      drops.forEach((d) => { const v = lgPlanSum(lgPlan([...mine.filter((x) => x.espn_id !== d.espn_id), p], L.info.slots, X.dates)).pts - base; if (v > best) { best = v; who = d; } });
      p.net = Math.round(best); p.drop = who ? who.player : '';
    });
  }
  const low = drops.length ? drops[0].value : 0;
  const rows = list.map((p) => ({ ...p, posTxt: p.pos.join('/') || '—', up: p.value > low ? 'Upgrade' : '' }));
  const cols = [{ f: 'player', label: 'Player', l: true }, { f: 'posTxt', label: 'Pos', l: true }, { f: 'pro_team', label: 'Team', l: true },
    { f: 'status', label: 'Status', l: true, cls: (v) => (v ? 'nr-warn' : '') }, { f: 'proj', label: 'Proj /g', group: true }];
  if (week) cols.push({ f: 'wkGames', label: 'Games Left', group: true }, { f: 'wkProj', label: 'Week Proj' }, { f: 'net', label: 'Adds to You', cls: valCls, fmt: signed }, { f: 'drop', label: 'Drop', l: true });
  else cols.push({ f: 'games', label: 'Games', group: true }, { f: 'value', label: 'ROS Value', cls: valCls }, { f: 'up', label: '', l: true, cls: () => 'nr-up' });
  const seg = h('div', { class: 'seg', role: 'group' }, ...[['week', 'This Week'], ['ros', 'Rest of Season']].map(([k, lbl]) =>
    h('button', { 'aria-pressed': String(S.lgWaive === k), onclick: () => { S.lgWaive = k; render(); } }, lbl)));
  return [
    h('div', { class: 'bar' }, seg, h('p', { class: 'note', style: 'margin:0' },
      `Lowest values on your roster: ${drops.map((d) => `${d.player} (${d.value})`).join(', ')}.${L.info.matchup_adds ? ` ${L.info.matchup_adds} adds per matchup.` : ''}`)),
    week ? h('p', { class: 'note' }, 'Adds to You = projected points he adds to your best daily lineups for the rest of this matchup.') : null,
    lgTable(`lgfa-${S.lgWaive}`, cols, rows, { sort: { f: week ? 'net' : 'value', dir: 'desc' }, onClick: (p) => { const f = lgClick(p); if (f) f(); } }),
  ];
}

// ---------- Trade Analyzer ----------
function lgTabTrade(X, me) {
  const L = NBA.lg, others = L.teams.filter((t) => t.team_id !== me);
  if (!S.lgTradeTeam || S.lgTradeTeam === me || !others.some((t) => t.team_id === S.lgTradeTeam)) S.lgTradeTeam = others[0].team_id;
  const mine = (X.byTeam.get(me) || []).slice().sort((a, b) => b.value - a.value), theirs = (X.byTeam.get(S.lgTradeTeam) || []).slice().sort((a, b) => b.value - a.value);
  const pick = (list, set) => h('div', { class: 'lg-pick' }, ...list.map((p) => h('label', { class: set.has(p.espn_id) ? 'on' : '' },
    h('input', { type: 'checkbox', checked: set.has(p.espn_id), onchange: (e) => { if (e.target.checked) set.add(p.espn_id); else set.delete(p.espn_id); render(); } }),
    h('span', { class: 'nm' }, p.player), h('span', { class: 'mt' }, `${p.pos.join('/')} · ${show(p.proj)} /g`), h('span', { class: `vl ${valCls(p.value)}` }, String(p.value)))));
  const sel = h('select', { 'aria-label': 'Trade with', onchange: (e) => { S.lgTradeTeam = Number(e.target.value); S.lgGet.clear(); render(); } },
    ...others.map((t) => h('option', { value: t.team_id }, t.name)));
  sel.value = String(S.lgTradeTeam);
  const give = mine.filter((p) => S.lgGive.has(p.espn_id)), get = theirs.filter((p) => S.lgGet.has(p.espn_id));
  const out = [h('div', { class: 'lg-two' },
    h('div', null, h('h3', null, 'You Give'), pick(mine, S.lgGive)),
    h('div', null, h('div', { class: 'bar', style: 'margin:0' }, h('h3', null, 'You Get'), sel), pick(theirs, S.lgGet)))];
  if (give.length && get.length) {
    const r = lgTrade(X, give, get, me, S.lgTradeTeam);
    const pg = (a) => a.reduce((s, p) => s + (p.proj || 0), 0);
    const verdict = r.me > 0 && r.them >= 0 ? 'Good for both teams. They have a reason to accept.'
      : r.me > 0 ? `You win this one by ${r.me}. They probably say no unless they need what you're sending.`
        : r.them > 0 && r.me > -50 ? 'About even, slightly in their favor.' : `They win this one. You'd lose ${-r.me} in value.`;
    out.push(h('div', { class: 'stats' },
      tile(signed(r.me), 'Your roster value change', r.me >= 0 ? 'g' : 'r'),
      tile(signed(r.them), 'Their roster value change', r.them >= 0 ? 'g' : 'r'),
      tile(`${show(fp1(pg(give)))} → ${show(fp1(pg(get)))}`, 'Proj pts /g, give → get'),
      tile(`${give.length} for ${get.length}`, give.length > get.length ? 'You open a roster spot' : give.length < get.length ? 'You have to drop a player' : 'Even swap')),
    h('p', { class: 'note' }, verdict));
  }
  out.push(h('p', { class: 'note' }, 'Value change is for your whole roster. Starters count fully and bench players count half, so filling a thin position is worth more. Open spots are filled from waivers.'));
  return out;
}

// ---------- Trade Finder ----------
function lgTabFinder(X, me) {
  const L = NBA.lg, mine = (X.byTeam.get(me) || []).filter((p) => p.slot !== 'IR' || p.value > 0);
  const need = S.lgNeed, found = [];
  const combos = (a) => { const c = a.map((x) => [x]); for (let i = 0; i < a.length; i += 1) for (let j = i + 1; j < a.length; j += 1) c.push([a[i], a[j]]); return c; };
  const myC = combos(mine.filter((p) => p.value > -200));
  L.teams.filter((t) => t.team_id !== me).forEach((t) => {
    const theirs = (X.byTeam.get(t.team_id) || []).filter((p) => p.value > 0);
    const theirC = combos(theirs).filter((g) => need === 'any' || g.some((p) => p.pos.includes(need)));
    const best = [];
    myC.forEach((give) => theirC.forEach((get) => {
      const r = lgTrade(X, give, get, me, t.team_id);
      if (r.me > 15 && r.them >= 0) best.push({ team: t, give, get, ...r });
    }));
    // best balanced deals first; when two deals score the same, the one with fewer players wins
    best.sort((a, b) => Math.min(b.me, b.them + 40) - Math.min(a.me, a.them + 40) || b.me - a.me || (a.give.length + a.get.length) - (b.give.length + b.get.length));
    const seenGive = new Set(), seenGet = new Set();
    best.forEach((x) => {
      const kg = x.give.map((p) => p.espn_id).join(','), kt = x.get.map((p) => p.espn_id).join(',');
      if (seenGive.size < 3 && !seenGive.has(kg) && !seenGet.has(kt)) { seenGive.add(kg); seenGet.add(kt); found.push(x); }
    });
  });
  const rows = found.sort((a, b) => b.me - a.me).slice(0, 20).map((x) => ({
    team: x.team.name, give: x.give.map((p) => p.player).join(' + '), get: x.get.map((p) => `${p.player} (${p.pos.join('/')})`).join(' + '), me: x.me, them: x.them, x }));
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Position you need' }, ...[['any', 'Any'], ...LG_POS.map((p) => [p, p])].map(([k, lbl]) =>
    h('button', { 'aria-pressed': String(need === k), onclick: () => { S.lgNeed = k; render(); } }, lbl)));
  return [
    h('div', { class: 'bar' }, h('span', { class: 'lbl' }, 'Get a'), seg),
    rows.length ? lgTable(`lgfind-${need}`, [
      { f: 'team', label: 'Team', l: true }, { f: 'give', label: 'You Give', l: true }, { f: 'get', label: 'You Get', l: true },
      { f: 'me', label: 'Your Gain', group: true, cls: valCls, fmt: signed }, { f: 'them', label: 'Their Gain', cls: valCls, fmt: signed },
    ], rows, { sort: { f: 'me', dir: 'desc' }, onClick: (r) => {
      S.lgTradeTeam = r.x.team.team_id; S.lgGive = new Set(r.x.give.map((p) => p.espn_id)); S.lgGet = new Set(r.x.get.map((p) => p.espn_id)); S.lgTab = 'trade'; render();
    } }) : h('p', { class: 'note' }, 'No trades found that help both teams.'),
    h('p', { class: 'note' }, 'Trades where you gain value and the other team doesn\'t lose any, so they have a reason to accept. Click one to open it in Trade.'),
  ];
}

// ---------- League ----------
function lgTabLeague(X, me) {
  const L = NBA.lg;
  // position strength: projected pts /g of each team's best two players eligible at the position
  const rows = L.teams.map((t) => {
    const ps = (X.byTeam.get(t.team_id) || []).filter((p) => p.proj != null && !p.status.startsWith('Out'));
    const o = { id: t.team_id, team: t.name, rec: `${t.wins}-${t.losses}`, pf: t.points_for, val: Math.round(lgTeamScore(X.byTeam.get(t.team_id) || [], L.info.slots, X.pad)) };
    LG_POS.forEach((q) => { o[q] = fp1(ps.filter((p) => p.pos.includes(q)).map((p) => p.proj).sort((a, b) => b - a).slice(0, 2).reduce((s, v) => s + v, 0)); });
    return o;
  });
  ['val', ...LG_POS].forEach((k) => rows.slice().sort((a, b) => b[k] - a[k]).forEach((r, i) => { r[`${k}_rk`] = i + 1; }));
  const N = rows.length, rk = (v) => (v <= Math.ceil(N * 0.3) ? 'rk rk-g' : v > N - Math.ceil(N * 0.3) ? 'rk rk-r' : 'rk');
  const cols = [{ f: 'team', label: 'Team', l: true }, { f: 'rec', label: 'W-L', l: true }, { f: 'pf', label: 'Pts For' }, { f: 'val_rk', label: 'Value Rk', group: true, cls: rk }];
  LG_POS.forEach((q) => cols.push({ f: `${q}_rk`, label: q, cls: rk, title: `Best two ${q}-eligible players, projected pts /g` }));
  return [lgTable('lgleague', cols, rows, { sort: { f: 'val_rk', dir: 'asc' }, selected: (r) => r.id === me,
    onClick: (r) => { if (r.id !== me) { S.lgTradeTeam = r.id; S.lgGet.clear(); S.lgTab = 'trade'; render(); } } }),
  h('p', { class: 'note' }, 'Position ranks use each team\'s best two players at that spot. Green = strong, red = thin. Click a team to start a trade.')];
}
