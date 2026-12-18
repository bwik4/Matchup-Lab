// ===================== MY LEAGUE (ESPN fantasy football) =====================
// Reads data/nfl/league/* (written by espn_nfl_league.py from your private ESPN football league) and builds
// My Team, Add / Drop, Matchup and League tabs at the top of the NFL Fantasy page.
// This week uses ESPN's projections. Later weeks use the site's own projection: each player's baseline
// (season + recent form) x how many fantasy points the opponent allows to his position, and his bye week.

const NL_TABS = [['team', 'My Team'], ['matchup', 'Matchup'], ['moves', 'Waivers'], ['startsit', 'Start / Sit'], ['trades', 'Trades'], ['rankings', 'Rankings'], ['league', 'League']];
const NL_FLEX = { 'RB/WR/TE': ['RB', 'WR', 'TE'], 'WR/TE': ['WR', 'TE'], 'RB/WR': ['RB', 'WR'], OP: ['QB', 'RB', 'WR', 'TE'] };
const NL_SLOT_ORDER = ['QB', 'RB', 'WR', 'TE', 'RB/WR/TE', 'RB/WR', 'WR/TE', 'OP', 'D/ST', 'K', 'BE', 'IR'];
const NL_LAST_WEEK = 17;
const nlSigned = (v) => (v == null ? '—' : v > 0 ? `+${v}` : String(v));
const nlCls = (v) => (v > 0 ? 'nr-up' : v < 0 ? 'nr-dn' : '');
S.nlTab = (() => { try { return localStorage.getItem('ml-nl-tab') || 'team'; } catch (e) { return 'team'; } })();
S.nlMe = null;

function nlLoad() {
  // a failed load tries again after 20 seconds instead of staying empty until the page reloads
  if (DATA.nl && !(DATA.nl.state === 'none' && Date.now() - DATA.nl.at > 20000)) return DATA.nl;
  if (!DATA.nl || DATA.nl.state !== 'ok') DATA.nl = { state: 'loading' };
  const b = `?v=${Date.now()}`, dir = 'data/nfl/league';
  Promise.all([
    d3.json(`${dir}/league.json${b}`),
    ...['teams', 'rosters', 'free_agents', 'matchups'].map((n) => d3.csv(`${dir}/${n}.csv${b}`).then((rows) => rows.map(clean)).catch(() => [])),
  ]).then(([info, teams, rosters, fa, matchups]) => {
    if (!info || !teams.length) throw new Error('no league');
    // 'played' stays a string in clean(): make it a real yes / no
    [...rosters, ...fa].forEach((p) => { p.played = p.played === true || p.played === 1 || p.played === '1' || String(p.played).toLowerCase() === 'true'; });
    DATA.nl = { state: 'ok', info, teams, rosters, fa, matchups };
    // score the site's projections the way the league does
    const fmt = info.rec >= 1 ? 'ppr' : info.rec > 0 ? 'half' : 'std';
    if (!S.nlFmtSet) { S.nlFmtSet = true; S.fmt = fmt; }
    try { S.nlMe = Number(localStorage.getItem('ml-nl-me')) || null; } catch (e) { /* private mode */ }
    if (!teams.some((t) => t.team_id === S.nlMe)) S.nlMe = info.my_team_id || teams[0].team_id;
    nlRender();
  }, (err) => { console.warn('My League (NFL) load failed, retrying', err); DATA.nl = { state: 'none', at: Date.now() }; setTimeout(nlRender, 21000); nlRender(); });
  return DATA.nl;
}

// re-draw the page outside the loading promise, so a drawing error elsewhere can't mark the league as missing
function nlRender() { setTimeout(() => { if ((S.view === 'fantasy' && S.sport === 'nfl') || S.view === 'home') { try { render(); } catch (e) { console.error(e); } } }, 0); }

// ESPN player -> site player id (team + name, then name alone)
function nlPid(p) {
  if (!DATA.nlPidMap) {
    const full = new Map(), name = new Map();
    DATA.players.forEach((x) => {
      const k = nmKey(x.player);
      full.set(`${x.team}|${k}`, x.player_id);
      name.set(k, name.has(k) && name.get(k) !== x.player_id ? null : x.player_id);
    });
    DATA.nlPidMap = { full, name };
  }
  const k = nmKey(String(p.player).replace(/ (Jr|Sr|II|III|IV)\.?$/i, '')), m = DATA.nlPidMap;
  return m.full.get(`${p.pro_team}|${nmKey(p.player)}`) || m.name.get(nmKey(p.player)) || m.full.get(`${p.pro_team}|${k}`) || m.name.get(k) || null;
}

// every league player with this week (ESPN) and later weeks (site projection)
function nlPlayers() {
  const L = DATA.nl, fp = fpKey(), key = `${fp}|${L.info.built_at}|${S.upWeek}`;
  if (L.cache && L.cache.key === key) return L.cache;
  const wk = L.info.week;
  const mk = (p, fa) => {
    const pid = POS.includes(p.position) ? nlPid(p) : null, base = pid ? baseline(pid) : { b: null };
    const inj = String(p.injury || '').toUpperCase();
    const sched = remaining(p.pro_team), weeks = {};
    sched.forEach((x) => {
      if (x.week <= wk) return;
      let v = 0;
      if (!x.bye) {
        if (p.position === 'D/ST') v = p.proj || 5;
        else if (base.b != null) v = base.b * defFactor(x.opp, p.position) * (x.home ? 1.02 : 0.98);
        else v = p.proj || 0;
        if (inj === 'IR') v = x.week - wk <= 3 ? 0 : v;
        else if (inj === 'OUT' || inj === 'SUSPENSION') v *= x.week === wk + 1 ? 0.5 : 1;
        else if (inj === 'DOUBTFUL') v *= x.week === wk + 1 ? 0.7 : 1;
      }
      weeks[x.week] = { v, opp: x.opp, home: x.home, bye: !!x.bye };
    });
    const sum = (a, b) => Object.entries(weeks).filter(([w]) => w >= a && w <= b).reduce((s, [, x]) => s + x.v, 0);
    const byes = Object.entries(weeks).filter(([, x]) => x.bye).map(([w]) => Number(w));
    const now = p.played ? 0 : (p.bye || inj === 'OUT' || inj === 'IR' ? 0 : p.proj || 0);
    const sp = pid ? IDX.player.get(pid) : null, mr = p.opp && POS.includes(p.position) ? mrow(p.opp, p.position, fp) : null;
    return {
      ...p, fa, pid, now, base: base.b, L3: base.L3, avg: sp ? sp[fp] : p.avg || null, gp: sp ? sp.games : null,
      next3: Math.round(sum(wk + 1, wk + 3) * 10) / 10, ros: Math.round(sum(wk + 1, NL_LAST_WEEK) + now), weeks, byes,
      oppRank: mr ? mr.rank : null, status: inj === 'NORMAL' ? '' : ({ OUT: 'Out', IR: 'IR', QUESTIONABLE: 'Q', DOUBTFUL: 'D', SUSPENSION: 'Susp' }[inj] || (inj ? inj[0] + inj.slice(1).toLowerCase() : '')),
    };
  };
  const rostered = L.rosters.map((p) => mk(p, false)), fa = L.fa.map((p) => mk(p, true));
  const byTeam = new Map(L.teams.map((t) => [t.team_id, rostered.filter((p) => p.team_id === t.team_id)]));
  return (L.cache = { key, rostered, fa, byTeam });
}

// best lineup for what's left of this week: players who already played stay where they are
function nlLineup(players, slots, val = (p) => p.now, future = false) {
  const list = Object.entries(slots || {}).filter(([k]) => k !== 'BE' && k !== 'IR').flatMap(([k, n]) => Array(n).fill(k));
  const elig = (p, s) => (NL_FLEX[s] || [s]).includes(p.position);
  const fixed = future ? [] : players.filter((p) => p.played && list.includes(p.slot));
  const open = list.slice();
  fixed.forEach((p) => { const i = open.indexOf(p.slot); if (i >= 0) open.splice(i, 1); });
  const pool = players.filter((p) => !fixed.includes(p) && (future || p.slot !== 'IR')).sort((a, b) => val(b) - val(a));
  const start = [];
  // single-position slots first, then the flex spots
  open.sort((a, b) => (NL_FLEX[a] ? 1 : 0) - (NL_FLEX[b] ? 1 : 0)).forEach((s) => {
    const i = pool.findIndex((p) => elig(p, s));
    if (i >= 0) { start.push({ slot: s, p: pool[i] }); pool.splice(i, 1); }
  });
  return { start, fixed, pts: start.reduce((s, x) => s + val(x.p), 0) + fixed.reduce((s, p) => s + (p.pts || 0), 0) };
}

const nlTeam = (id) => DATA.nl.teams.find((t) => t.team_id === id) || {};
const nlClick = (p) => { if (!p.pid) return; S.ffPlayer = p.pid; S.ffWeek = null; S.nlTab = 'rankings'; render(); setTimeout(() => $('#ff-player').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
const nlOpp = (p) => (p.bye ? 'BYE' : p.opp || '—');
const nlEase = (r) => (r == null ? '' : r >= 25 ? 'Easy' : r <= 8 ? 'Tough' : 'Avg');
function nlTable(name, cols, rows, opts) { const t = h('table', { class: `t-${name}` }, h('thead'), h('tbody')); table(t, name, cols, rows, { ...opts, rerender: render }); return h('div', { class: 'scroll' }, t); }

function renderNFLLeague() {
  const card = $('#ff-league');
  if (!card) return;
  const L = nlLoad(), body = card.querySelector('.nl-body'), tabs = $('.nl-tabs'), me = $('.nl-me');
  const head = $('.ff-phead');
  me.hidden = L.state !== 'ok';
  const rk = S.nlTab === 'rankings';
  document.querySelectorAll('.ff-nfl > .joined').forEach((j) => { j.hidden = !rk; });
  card.hidden = rk && L.state === 'ok';
  if (L.state !== 'ok') {
    tabs.hidden = true;
    pgHead(head, 'Fantasy', 'NFL Fantasy', $('.ff-fmt'));
    body.replaceChildren(h('p', { class: 'note' }, L.state === 'loading' ? 'Loading your league…' : 'Your ESPN league will show here after the next data run.'));
    document.querySelectorAll('.ff-nfl > .joined').forEach((j) => { j.hidden = false; });
    return;
  }
  let X;
  try { X = nlPlayers(); } catch (e) { console.error(e); body.replaceChildren(h('p', { class: 'note' }, 'Still loading player stats…')); setTimeout(nlRender, 1500); return; }
  const t = nlTeam(S.nlMe);
  me.replaceChildren(...L.teams.map((x) => h('option', { value: x.team_id }, x.name)));
  me.value = String(S.nlMe);
  me.onchange = () => { S.nlMe = Number(me.value); try { localStorage.setItem('ml-nl-me', me.value); } catch (e) { /* ignore */ } render(); };
  const title = { team: t.name, startsit: 'Every decision, one answer each', moves: 'Waiver wire', trades: 'Trade analyzer', matchup: `${t.name} matchup`, rankings: 'Rankings & matchups', league: L.info.name }[S.nlTab] || t.name;
  pgHead(head, `Fantasy · ${L.info.name} · Week ${L.info.week}`, title, me, $('.ff-fmt'));
  tabs.hidden = false;
  tabs.replaceChildren(...NL_TABS.map(([k, lbl]) => h('button', { type: 'button', 'aria-current': String(S.nlTab === k),
    onclick: () => { S.nlTab = k; try { localStorage.setItem('ml-nl-tab', k); } catch (e) { /* ignore */ } render(); } }, lbl)));
  if (rk) return;
  const fn = { team: nlTabTeam2, moves: nlTabMoves, matchup: nlTabMatchup, league: nlTabLeague, startsit: nlTabDecide, trades: (x, m) => [nlTrade(x, m)] }[S.nlTab] || nlTabTeam2;
  card.classList.toggle('ff-plain', ['team', 'startsit', 'trades'].includes(S.nlTab));
  body.replaceChildren(...fn(X, S.nlMe));
}

// opponent text with home / away, from the schedule
function nlHA(p) {
  if (p.bye) return 'BYE';
  if (!p.opp) return '—';
  const g = DATA.games.find((x) => x.week === DATA.nl.info.week && (x.home_team === p.pro_team || x.away_team === p.pro_team));
  return g ? `${g.home_team === p.pro_team ? 'vs' : '@'} ${p.opp}` : p.opp;
}
const nlLeft = (ps) => ps.filter((p) => p.slot !== 'BE' && p.slot !== 'IR' && !p.played && !p.bye && !['Out', 'IR'].includes(p.status)).length;
const NL_SLOT_TXT = { 'RB/WR/TE': 'FLEX', 'WR/TE': 'FLEX', 'RB/WR': 'FLEX', OP: 'OP' };
const nlEspnAdd = () => `https://fantasy.espn.com/football/players/add?leagueId=${(DATA.nl.info.league_id) || '456190046'}`;

// ---------- My Team (scoreboard, starters, bench, to-do list) ----------
function nlTabTeam2(X, me) {
  const L = DATA.nl, t = nlTeam(me), mine = X.byTeam.get(me) || [], wk = L.info.week;
  const m = L.matchups.find((x) => x.home_id === me || x.away_id === me);
  const out = [];
  if (m) {
    const home = m.home_id === me, oid = home ? m.away_id : m.home_id, ot = nlTeam(oid);
    const a = home ? m.home_score : m.away_score, b = home ? m.away_score : m.home_score, pa = home ? m.home_proj : m.away_proj, pb = home ? m.away_proj : m.home_proj;
    const share = pa + pb > 0 ? pa / (pa + pb) : 0.5, diff = Math.round(Math.abs(pa - pb) * 10) / 10;
    out.push(h('div', { class: 'fx-score' },
      h('div', null, h('small', null, `${t.name} · ${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''} · ${ordinal(t.standing)}`), h('b', null, show(fp1(a))), h('small', null, 'Projected ', h('strong', null, show(pa)), ` · ${nlLeft(mine)} players left`)),
      h('div', { class: 'fx-mid' }, h('span', null, `Week ${wk}`), h('div', { class: 'fx-bar' }, h('i', { style: `width:${Math.round(share * 100)}%` })), h('small', null, pa >= pb ? `Projected to win by ${diff}` : `Projected to lose by ${diff}`)),
      h('div', { class: 'fx-r' }, h('small', null, ot.name), h('b', { class: 'dim' }, show(fp1(b))), h('small', null, 'Projected ', h('strong', null, show(pb)), ` · ${nlLeft(X.byTeam.get(oid) || [])} players left`))));
  }
  const starters = mine.filter((p) => p.slot !== 'BE' && p.slot !== 'IR').sort((a, b) => NL_SLOT_ORDER.indexOf(a.slot) - NL_SLOT_ORDER.indexOf(b.slot));
  const bench = mine.filter((p) => p.slot === 'BE' || p.slot === 'IR').sort((a, b) => (a.slot === 'IR') - (b.slot === 'IR') || b.now - a.now);
  const pill = (e) => (e ? h('span', { class: `fx-pill ${e === 'Easy' ? 'g' : e === 'Tough' ? 'r' : ''}` }, e) : h('span', { class: 'muted' }, '—'));
  const srow = (p) => h('div', { class: 'fx-row', ...pressable(() => nlClick(p)) },
    h('b', { class: 'fx-slot' }, NL_SLOT_TXT[p.slot] || p.slot),
    h('div', { class: 'fx-who' }, h('b', null, p.player, p.status ? h('span', { class: 'fx-st' }, ` ${p.status}`) : null), h('small', null, [p.pro_team, p.avg != null ? `${show(fp1(p.avg))} avg` : null].filter(Boolean).join(' · '))),
    h('span', null, nlHA(p)), pill(nlEase(p.oppRank)),
    h('b', { class: 'fx-proj' }, show(fp1(p.proj))),
    h('b', { class: `fx-pts${p.played ? ' g' : ''}` }, p.played || p.pts ? show(fp1(p.pts)) : '—'));
  const brow = (p) => { const bad = ['Out', 'IR'].includes(p.status);
    return h('div', { class: 'fx-bench', ...pressable(() => nlClick(p)) }, h('span', null, h('b', null, p.player), h('small', { class: bad ? 'r' : '' }, ` ${p.position} · ${bad ? p.status.toUpperCase() : p.played ? `played · ${show(fp1(p.pts))}` : nlHA(p)}`)), h('b', null, show(fp1(p.now)))); };
  const left = h('div', { class: 'stack fx-left' },
    h('div', { class: 'fx-hbar' }, 'Starters'),
    h('div', { class: 'fx-cols' }, ...['Slot', 'Player', 'Opp', 'Matchup', 'Proj', 'Pts'].map((x) => h('span', null, x))),
    h('div', { class: 'fx-rows' }, starters.map(srow)),
    h('div', { class: 'fx-hbar' }, 'Bench'),
    h('div', { class: 'fx-bgrid' }, bench.map(brow)));
  out.push(h('div', { class: 'fx-grid' }, left, h('div', { class: 'stack' }, nlTodo(X, me), nlRace(me), nlStrength(X, me))));
  out.push(h('p', { class: 'note' }, `Proj = ESPN's projection this week. Matchup = this week's opponent vs his position (Easy = top-8 softest). Tap a player for his outlook under Rankings.`));
  return out;
}
function nlTodo(X, me) {
  const L = DATA.nl, mine = X.byTeam.get(me) || [], items = [];
  const best = nlLineup(mine, L.info.slots), curStart = mine.filter((p) => p.slot !== 'BE' && p.slot !== 'IR' && !p.played);
  const benchIn = best.start.filter((x) => !curStart.includes(x.p)), outs = curStart.filter((p) => !best.start.some((x) => x.p === p));
  benchIn.forEach((x, i) => { const o = outs[i]; if (o) items.push([h('b', null, `Start ${x.p.player}`), ` over ${o.player}`, ` (${show(fp1(x.p.now))} vs ${show(fp1(o.now))} projected).`]); });
  curStart.filter((p) => ['Q', 'D', 'Out'].includes(p.status) && !outs.includes(p)).forEach((p) => items.push([h('b', null, p.player), ` is ${p.status === 'Q' ? 'questionable' : p.status === 'D' ? 'doubtful' : 'out'}. Have a backup ready before kickoff.`]));
  try { const r = nlMoveRows(X, me)[0]; if (r && r.n3 > 1) items.push(['Add ', h('b', null, r.player), ` (${r.position}, ${r.pro_team}) for ${r.drop}. +${show(r.n3)} lineup pts over the next 3 weeks.`]); } catch (e) { /* */ }
  mine.filter((p) => p.slot === 'BE' && ['Out', 'IR'].includes(p.status)).slice(0, 2).forEach((p) => items.push([`${p.player} is ${p.status === 'IR' ? 'on IR' : 'out'}. Free up his bench spot if you need it.`]));
  if (!items.length) items.push(['Your lineup is set and nobody on the wire would start for you.']);
  return h('div', { class: 'card' }, h('h2', null, 'To do before kickoff'),
    h('ol', { class: 'fx-todo' }, items.slice(0, 4).map((x, i) => h('li', { class: i < 2 ? 'hot' : null }, h('span', null, String(i + 1)), h('p', null, ...x)))));
}
function nlRace(me) {
  const L = DATA.nl, ts = L.teams.slice().sort((a, b) => a.standing - b.standing), i = ts.findIndex((t) => t.team_id === me), t = ts[i];
  const near = ts.slice(Math.max(0, i - 1), i + 2), cut = Math.ceil(ts.length / 2);
  return h('div', { class: 'card' }, h('h2', null, 'Playoff race'),
    h('p', { class: 'note' }, `Regular season ends Week ${L.info.reg_weeks || 14}. You're ${ordinal(t.standing)} at ${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}${t.standing <= cut ? ', in a playoff spot.' : '.'}`),
    h('div', { class: 'fx-race' }, near.map((x) => h('div', { class: x.team_id === me ? 'me' : null }, h('span', null, `${ordinal(x.standing)} · ${x.name}`), h('b', null, `${x.wins}-${x.losses}${x.ties ? `-${x.ties}` : ''}`)))));
}
function nlStrength(X, me) {
  const L = DATA.nl, pos = ['QB', 'RB', 'WR', 'TE'];
  const score = (id) => { const ps = (X.byTeam.get(id) || []).map((p) => ({ ...p, played: false })); const lu = nlLineup(ps, L.info.slots, (p) => (p.base != null ? p.base : p.proj || 0));
    const o = {}; pos.forEach((k) => { o[k] = lu.start.filter((x) => x.p.position === k).reduce((s, x) => s + (x.p.base != null ? x.p.base : x.p.proj || 0), 0); }); return o; };
  const all = L.teams.map((t) => ({ id: t.team_id, s: score(t.team_id) })), n = all.length;
  return h('div', { class: 'card' }, h('h2', null, 'Strength by position'),
    h('div', { class: 'fx-str' }, pos.map((k) => { const rk = all.slice().sort((a, b) => b.s[k] - a.s[k]).findIndex((x) => x.id === me) + 1, q = (n - rk) / Math.max(1, n - 1);
      return h('div', null, h('b', null, k), h('span', { class: 'fx-track' }, h('i', { class: q >= 0.66 ? 'g' : q <= 0.33 ? 'r' : 'b', style: `width:${Math.max(6, q * 100)}%` })), h('small', null, `${ordinal(rk)} of ${n}`)); })),
    h('p', { class: 'note' }, `Your starters' per-game ${FMT_NAME[S.fmt]} baseline at each spot, compared with the other ${n - 1} teams' starters.`));
}

// ---------- Who should I start? (pick any players, get them ranked) ----------
S.ssPick = (() => { try { return JSON.parse(localStorage.getItem('ml-ss-pick') || '[]'); } catch (e) { return []; } })();
S.ssN = 1;
const nlSsSave = () => { try { localStorage.setItem('ml-ss-pick', JSON.stringify(S.ssPick)); } catch (e) { /* private mode */ } };
document.head.append(h('style', null, `
  .ssx { display: grid; gap: 12px; } .ssx-in { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .ssx-in input, .ssx-in select { font: inherit; font-size: 16px; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--field); color: var(--fg); }
  .ssx-in input { flex: 1 1 220px; min-width: 0; } .ssx-in select { flex: 0 1 220px; max-width: 100%; }
  .ssx-sug { display: grid; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; } .ssx-sug[hidden] { display: none; }
  .ssx-sug button { font: inherit; text-align: left; display: flex; gap: 8px; align-items: center; padding: 8px 12px; border: 0; border-bottom: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; } .ssx-sug button:hover { background: var(--item); } .ssx-sug small { margin-left: auto; color: var(--muted); }
  .ssx-chips { display: flex; flex-wrap: wrap; gap: 6px; } .ssx-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 6px 5px 11px; border-radius: 999px; background: var(--soft); font-size: .88rem; font-weight: 600; }
  .ssx-chip button { border: 0; background: none; color: var(--muted); cursor: pointer; font-size: .95rem; padding: 0 4px; }
  .ssx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; } .ssx-grid .fx-ss { padding: 16px 18px; } .ssx-grid .fx-ss h3 { font-size: 1.3rem; margin: 8px 0 6px; } .ssx-grid .fx-ss-nums b { font-size: 1.15rem; }
  .ssx-v { font-size: 1.05rem; line-height: 1.45; margin: 0; } .ssx-v b { color: var(--accent); }
`));
function nlStartSitPicker(X, me) {
  const all = [...X.rostered, ...X.fa].filter((p) => p.position !== 'D/ST' || true);
  const byId = new Map(all.map((p) => [String(p.espn_id), p]));
  S.ssPick = S.ssPick.filter((id) => byId.has(id));
  const ps = S.ssPick.map((id) => byId.get(id));
  const add = (p) => { const id = String(p.espn_id); if (!S.ssPick.includes(id)) { S.ssPick = [...S.ssPick, id]; nlSsSave(); render(); } };
  const sug = h('div', { class: 'ssx-sug', hidden: true });
  const q = h('input', { type: 'search', placeholder: 'Search any player to add', 'aria-label': 'Search players', autocomplete: 'off', oninput: () => {
    const w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hits = w.length && q.value.trim().length > 1 ? all.filter((p) => !S.ssPick.includes(String(p.espn_id)) && w.every((x) => String(p.player).toLowerCase().includes(x))).sort((a, b) => (b.now || 0) - (a.now || 0)).slice(0, 6) : [];
    sug.hidden = !hits.length;
    sug.replaceChildren(...hits.map((p) => h('button', { type: 'button', onclick: () => add(p) }, h('b', null, p.player), h('span', { class: 'muted' }, `${p.position} · ${p.pro_team}`),
      h('small', null, p.team_id === me ? 'Your team' : p.fa ? 'Free agent' : nlTeam(p.team_id).abbrev || ''))));
  } });
  const mine = (X.byTeam.get(me) || []).filter((p) => p.slot !== 'IR' && !S.ssPick.includes(String(p.espn_id))).sort((a, b) => NL_SLOT_ORDER.indexOf(a.slot) - NL_SLOT_ORDER.indexOf(b.slot));
  const pick = h('select', { 'aria-label': 'Add from your team', onchange: (e) => { const p = byId.get(e.target.value); if (p) add(p); } },
    h('option', { value: '' }, '+ From your team'), ...mine.map((p) => h('option', { value: p.espn_id }, `${p.player} · ${p.position}`)));
  const chips = h('div', { class: 'ssx-chips' }, ...ps.map((p) => h('span', { class: 'ssx-chip' }, `${p.player} (${p.position})`,
    h('button', { type: 'button', 'aria-label': `Remove ${p.player}`, onclick: () => { S.ssPick = S.ssPick.filter((x) => x !== String(p.espn_id)); nlSsSave(); render(); } }, '✕'))),
    ps.length ? h('button', { type: 'button', class: 'more', onclick: () => { S.ssPick = []; nlSsSave(); render(); } }, 'Clear') : null);
  const out = [h('h2', { class: 'fx-h' }, 'Who Should I Start?'), h('div', { class: 'ssx' }, h('div', { class: 'ssx-in' }, q, pick), sug, chips)];
  if (ps.length < 2) { out.push(h('p', { class: 'note' }, 'Add 2 or more players to get a start/sit call.')); return out; }
  // score: ESPN's projection and the site's, averaged when both exist
  const rows = ps.map((p) => {
    const site = nlSiteProj(p), espn = p.proj, gone = p.bye || ['Out', 'IR', 'Susp'].includes(p.status);
    const score = p.played ? -1 : gone ? 0 : (espn != null && site != null ? (espn + site) / 2 : espn != null ? espn : site != null ? site : 0);
    return { p, site, espn, score, gone };
  }).sort((a, b) => b.score - a.score);
  const N = Math.min(Math.max(1, S.ssN), rows.length - 1);
  out.push(h('div', { class: 'ssx-in' }, h('span', { class: 'muted' }, 'Spots to fill'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Spots to fill' }, ...Array.from({ length: rows.length - 1 }, (_, i) => i + 1).slice(0, 5).map((k) =>
      h('button', { type: 'button', 'aria-pressed': String(k === N), onclick: () => { S.ssN = k; render(); } }, `Start ${k}`)))));
  const st = rows.slice(0, N), sit = rows.slice(N), gap = st.length && sit.length ? st[st.length - 1].score - sit[0].score : 0;
  const nm = (r) => r.p.player, list = (a) => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  out.push(h('p', { class: 'ssx-v' }, 'Start ', h('b', null, list(st.map(nm))), ` over ${list(sit.map(nm))}.`,
    gap < 1 && sit.length && !sit[0].gone ? h('span', { class: 'muted' }, ` Close call: within ${show(fp1(gap))} points, so go with your gut or the later game news.`) : null));
  const why = (r) => { const p = r.p, e = nlEase(p.oppRank), bits = [];
    if (p.played) return 'Already played this week.';
    if (p.bye) return 'On bye this week.';
    if (['Out', 'IR', 'Susp'].includes(p.status)) return `Listed ${p.status === 'Susp' ? 'suspended' : p.status}, so he won't play.`;
    try { const up = p.pid && tUni('nfl').byPid.get(p.pid), av = up && tAvail('nfl', up); if (av && av.boost >= 1.2 && av.gone && av.gone.length) bits.push(`${av.gone[0]} is out, so he takes over that workload`); } catch (er) { /* */ }
    if (p.status) bits.push(`listed ${p.status === 'Q' ? 'questionable' : p.status === 'D' ? 'doubtful' : p.status}`);
    if (e) bits.push(`${e.toLowerCase()} matchup (${nlHA(p)} is ${ordinal(p.oppRank)} vs ${p.position}s)`);
    if (p.L3 != null && p.avg != null) bits.push(p.L3 > p.avg + 2 ? `hot lately: ${show(fp1(p.L3))} over his last 3` : p.L3 < p.avg - 2 ? `cooled off: ${show(fp1(p.L3))} over his last 3` : `steady: ${show(fp1(p.L3))} over his last 3`);
    return bits.length ? `${bits.join(', ').replace(/^./, (c) => c.toUpperCase())}.` : ''; };
  out.push(h('div', { class: 'ssx-grid' }, ...rows.map((r, i) => { const on = i < N, p = r.p;
    return h('div', { class: `fx-ss${on ? ' on' : ''}` },
      h('div', { class: 'fx-ss-top' }, h('span', { class: `fx-tag${on ? ' on' : ''}` }, `${on ? 'Start' : 'Sit'} · #${i + 1}`), h('small', null, `${p.position} · ${p.pro_team} ${nlHA(p)}`)),
      h('h3', null, p.player),
      h('div', { class: 'fx-ss-nums' }, h('div', null, h('b', null, p.played ? '—' : show(fp1(r.score))), h('small', null, 'Proj')), h('div', null, h('b', null, show(fp1(r.espn))), h('small', null, 'ESPN')),
        h('div', null, h('b', null, show(fp1(r.site))), h('small', null, 'Site')), h('div', null, h('b', null, show(fp1(p.L3))), h('small', null, 'Last 3'))),
      h('p', null, why(r)));
  })), h('p', { class: 'note' }, `Proj is the average of ESPN's projection and the site's (${FMT_NAME[S.fmt]}) when both exist. Byes, Out and IR count as 0.`));
  return out;
}

// ---------- Start / Sit + waivers + trades on one page ----------
function nlSiteProj(p) { if (!p.pid) return null; try { const up = tUni('nfl').byPid.get(p.pid); const pr = up ? tProject('nfl', up, fpKey()) : null; return pr ? pr.proj : null; } catch (e) { return null; } }
function nlTabDecide(X, me) {
  const L = DATA.nl, mine = X.byTeam.get(me) || [], out = [];
  try { out.push(...nlStartSitPicker(X, me)); } catch (e) { console.error(e); }
  // the closest call in your lineup: a recommended swap, or else your flex vs the best bench player who could play there
  const best = nlLineup(mine, L.info.slots), curStart = mine.filter((p) => p.slot !== 'BE' && p.slot !== 'IR' && !p.played);
  const bIn = best.start.find((x) => !curStart.includes(x.p)), bOut = curStart.find((p) => !best.start.some((x) => x.p === p));
  let start, sit, slot;
  if (bIn && bOut) { start = bIn.p; sit = bOut; slot = NL_SLOT_TXT[bOut.slot] || bOut.slot; }
  else {
    const flex = curStart.find((p) => NL_FLEX[p.slot]) || curStart.filter((p) => ['RB', 'WR', 'TE'].includes(p.position)).sort((a, b) => a.now - b.now)[0];
    if (flex) {
      const elig = NL_FLEX[flex.slot] || [flex.position];
      const alt = mine.filter((p) => p.slot === 'BE' && !p.played && elig.includes(p.position) && !['Out', 'IR'].includes(p.status)).sort((a, b) => b.now - a.now)[0];
      if (alt) { start = flex.now >= alt.now ? flex : alt; sit = start === flex ? alt : flex; slot = NL_SLOT_TXT[flex.slot] || flex.slot; }
    }
  }
  if (start && sit) {
    const gap = Math.round((start.now - sit.now) * 10) / 10;
    const why = (p, on) => { const e = nlEase(p.oppRank), bits = [];
      try { const up = p.pid && tUni('nfl').byPid.get(p.pid), av = up && tAvail('nfl', up); if (av && av.boost >= 1.2 && av.gone && av.gone.length) bits.push(`${av.gone[0]} is out, so he takes over that workload`); } catch (er) { /* */ }
      if (p.status) bits.push(`listed ${p.status === 'Q' ? 'questionable' : p.status === 'D' ? 'doubtful' : p.status}`);
      if (e) bits.push(`${e.toLowerCase()} matchup (${nlHA(p)} is ${ordinal(p.oppRank)} vs ${p.position}s)`);
      if (p.L3 != null && p.avg != null) bits.push(p.L3 > p.avg + 2 ? `hot lately: ${show(fp1(p.L3))} over his last 3` : p.L3 < p.avg - 2 ? `cooled off: ${show(fp1(p.L3))} over his last 3` : `steady: ${show(fp1(p.L3))} over his last 3`);
      return `${on ? 'Start him' : 'Sit him'}: ${bits.join(', ') || 'projection edge'}.`; };
    const card = (p, on) => h('div', { class: `fx-ss${on ? ' on' : ''}` },
      h('div', { class: 'fx-ss-top' }, h('span', { class: `fx-tag${on ? ' on' : ''}` }, on ? 'Start' : 'Sit'), h('small', null, `${p.position} · ${p.pro_team} ${nlHA(p)}`)),
      h('h3', null, p.player),
      h('div', { class: 'fx-ss-nums' }, h('div', null, h('b', null, show(fp1(nlSiteProj(p)))), h('small', null, `Site proj (${FMT_NAME[S.fmt]})`)),
        h('div', null, h('b', null, show(fp1(p.proj))), h('small', null, 'ESPN proj')), h('div', null, h('b', null, show(fp1(p.L3))), h('small', null, 'Last 3 avg')), h('div', null, h('b', null, show(fp1(p.avg))), h('small', null, 'Season avg'))),
      h('p', null, why(p, on)));
    out.push(h('h2', { class: 'fx-h' }, `Closest Call In Your Lineup · ${slot} spot`),
      h('div', { class: 'fx-ssgrid' }, card(start, true), h('div', { class: 'fx-gap' }, h('b', null, `${gap >= 0 ? '+' : ''}${gap}`), h('small', null, `ESPN proj gap · lean ${start.player.split(' ').slice(-1)[0]}`)), card(sit, false)));
  } else out.push(h('h2', { class: 'fx-h' }, 'Start / Sit'), h('p', { class: 'note' }, 'No close calls left in your lineup this week.'));
  // waiver wire
  let rows = [];
  try { rows = nlMoveRows(X, me); } catch (e) { /* */ }
  out.push(h('div', { class: 'fx-hrow' }, h('h2', { class: 'fx-h' }, "Waiver wire · players who'd start for you"), h('small', { class: 'muted' }, 'Ranked by lineup points added')));
  const top = rows.slice(0, 3);
  out.push(h('div', { class: 'fx-wgrid' }, ...top.map((r, i) => h('div', { class: 'fx-wc' },
    h('div', { class: 'fx-wc-top' }, h('b', { class: 'acc' }, `#${i + 1} · ${r.type.toUpperCase()}`), h('small', null, r.owned != null && r.owned >= 0 ? `${Math.round(r.owned)}% rostered` : '')),
    h('h3', null, r.player), h('small', { class: 'muted' }, `${r.position} · ${r.pro_team} · ${nlHA(r)}`),
    h('div', { class: 'fx-wc-n' }, h('div', null, h('b', { class: 'g' }, nlSigned(r.n3)), h('small', null, 'Next 3 wks')), h('div', null, h('b', null, show(fp1(r.avg))), h('small', null, 'Avg'))),
    h('p', null, `${r.why.split(' · ')[0].replace(/^./, (c) => c.toUpperCase())}. Drop ${r.drop}.`),
    h('a', { class: `btn ${i === 0 ? 'pri' : 'soft'}`, href: nlEspnAdd(), target: '_blank', rel: 'noopener' }, 'Add on ESPN'))),
  h('div', { class: 'fx-wc dashed' }, h('h3', null, 'Who to drop'),
    h('p', null, top.length ? `${top[0].drop} (${top[0].dropPos}) is your lowest-value player who hasn't played yet. Byes, injuries and position needs are all counted.` : 'Nobody on the wire would start for you, so keep your roster as is.'))));
  out.push(h('h2', { class: 'fx-h' }, 'Trade analyzer'), nlTrade(X, me));
  return out;
}

// ---------- Trade analyzer ----------
S.ntGive = S.ntGive || []; S.ntGet = S.ntGet || [];
function nlTrade(X, me) {
  const L = DATA.nl, slots = L.info.slots, wk = L.info.week;
  const all = X.rostered, byId = new Map(all.map((p) => [String(p.espn_id), p]));
  const give = S.ntGive.map((id) => byId.get(id)).filter((p) => p && p.team_id === me);
  const get = S.ntGet.map((id) => byId.get(id)).filter((p) => p && p.team_id !== me);
  const them = get.length ? get[0].team_id : null;
  const pick = (list, key, ph) => h('select', { class: 'fx-tsel', onchange: (e) => { if (e.target.value) { S[key] = [...S[key], e.target.value]; render(); } } },
    h('option', { value: '' }, ph), ...list.map((p) => h('option', { value: p.espn_id }, `${p.player} · ${p.position} · ${nlTeam(p.team_id).abbrev || p.pro_team}`)));
  const chip = (p, key) => h('div', { class: 'fx-tp' }, h('b', null, p.player), h('small', null, `${p.position} · ${p.pro_team}`), h('button', { type: 'button', class: 'bt-x', onclick: () => { S[key] = S[key].filter((x) => x !== String(p.espn_id)); render(); } }, '✕'));
  const myList = (X.byTeam.get(me) || []).filter((p) => !S.ntGive.includes(String(p.espn_id)));
  const otherList = all.filter((p) => p.team_id !== me && (them == null || p.team_id === them) && !S.ntGet.includes(String(p.espn_id))).sort((a, b) => b.ros - a.ros);
  const box = (k, ps, key, list, ph) => h('div', { class: 'card fx-tbox' }, h('p', { class: 'fx-k' }, k), ...ps.map((p) => chip(p, key)), pick(list, key, ph));
  let verdict = h('p', { class: 'note' }, 'Pick players on both sides to see who wins the trade.');
  if (give.length && get.length) {
    const weeks = []; for (let w = wk + 1; w <= NL_LAST_WEEK; w += 1) weeks.push(w);
    const per = (ps) => (weeks.length ? weeks.reduce((s, w) => s + nlLineup(ps, slots, (p) => (p.weeks[w] ? p.weeks[w].v : 0), true).pts, 0) / weeks.length : 0);
    const mine = X.byTeam.get(me) || [], theirs = X.byTeam.get(them) || [];
    const myA = per(mine), myB = per([...mine.filter((p) => !give.includes(p)), ...get]);
    const thA = per(theirs), thB = per([...theirs.filter((p) => !get.includes(p)), ...give]);
    const dm = myB - myA, dt = thB - thA, mx = Math.max(1, Math.abs(dm), Math.abs(dt));
    const say = dm > 0.5 && dt > 0.5 ? `Both teams get better. ${nlTeam(them).name} should say yes.` : dm > 0.5 ? `You win this one. ${nlTeam(them).name} would likely say no, since their lineup gets worse.`
      : dt > 0.5 ? `They win this one. Your lineup gets worse, so pass.` : 'About even. Neither lineup changes much.';
    const bar = (d, cls) => h('div', null, h('span', { class: 'fx-track' }, h('i', { class: d >= 0 ? cls : 'r', style: `width:${Math.max(4, (Math.abs(d) / mx) * 100)}%` })), h('small', null, h('b', null, `${d >= 0 ? '+' : ''}${show(fp1(d))} pts`), ' per week'));
    verdict = h('div', { class: 'card fx-verdict' }, h('div', null, h('p', { class: 'fx-k acc' }, 'Verdict'), h('h3', null, say)),
      h('div', null, h('small', null, 'Your lineup, rest of season'), bar(dm, 'g')), h('div', null, h('small', null, 'Their lineup, rest of season'), bar(dt, 'b')));
  }
  return h('div', { class: 'stack' }, h('div', { class: 'fx-tgrid' }, box('You give', give, 'ntGive', myList, `+ Add a player from ${nlTeam(me).name}`), box('You get', get, 'ntGet', otherList, them ? `+ Add from ${nlTeam(them).name}` : '+ Add from any team')), verdict);
}

// ---------- My Team ----------
function nlTabTeam(X, me) {
  const L = DATA.nl, t = nlTeam(me), mine = X.byTeam.get(me) || [];
  const m = L.matchups.find((x) => x.home_id === me || x.away_id === me);
  const home = m && m.home_id === me, opp = m ? (home ? m.away_id : m.home_id) : null;
  const best = nlLineup(mine, L.info.slots), curStart = mine.filter((p) => p.slot !== 'BE' && p.slot !== 'IR' && !p.played);
  const cur = curStart.reduce((s, p) => s + p.now, 0) + mine.filter((p) => p.played && p.slot !== 'BE' && p.slot !== 'IR').reduce((s, p) => s + (p.pts || 0), 0);
  const gain = Math.round((best.pts - cur) * 10) / 10;
  const benchIn = best.start.filter((x) => !curStart.includes(x.p)), out = curStart.filter((p) => !best.start.some((x) => x.p === p));
  const res = [
    h('div', { class: 'stats' },
      tile(`${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`, `Record · ${ordinal(t.standing)} place`),
      tile(m ? `${show(home ? m.home_score : m.away_score)} – ${show(home ? m.away_score : m.home_score)}` : '—', m ? `So far vs ${nlTeam(opp).name}` : 'No matchup'),
      tile(m ? `${show(home ? m.home_proj : m.away_proj)} – ${show(home ? m.away_proj : m.home_proj)}` : '—', 'ESPN projected final'),
      tile(gain > 0.4 ? `+${gain}` : 'Set', gain > 0.4 ? 'Pts from fixing your lineup' : 'Your lineup is optimal', gain > 0.4 ? 'r' : 'g')),
  ];
  if (gain > 0.4) {
    res.push(h('p', { class: 'note' }, `Start ${benchIn.map((x) => `${x.p.player} (${show(x.p.now)})`).join(', ')} over ${out.map((p) => `${p.player} (${show(p.now)})`).join(', ')}.`));
  }
  const rows = mine.map((p) => ({ ...p, so: NL_SLOT_ORDER.indexOf(p.slot) * 100 + (99 - Math.min(99, p.now)), oppTxt: nlOpp(p), ease: nlEase(p.oppRank),
    byeTxt: p.byes.filter((w) => w > L.info.week).map((w) => `Wk ${w}`).join(', ') }));
  res.push(...lgSplit('nlroster', [
    { f: 'slot', label: 'Slot', l: true }, { f: 'player', label: 'Player', l: true }, { f: 'position', label: 'Pos', l: true }, { f: 'pro_team', label: 'Team', l: true },
    { f: 'status', label: 'Status', l: true, cls: (v) => (v ? 'nr-warn' : '') }, { f: 'oppTxt', label: 'Opp', l: true, group: true },
    { f: 'ease', label: 'Matchup', l: true, cls: (v) => (v === 'Easy' ? 'nr-up' : v === 'Tough' ? 'nr-dn' : '') },
    { f: 'proj', label: 'Proj', group: true }, { f: 'pts', label: 'Pts' }, { f: 'avg', label: 'Avg', group: true }, { f: 'L3', label: 'L3', fmt: show },
    { f: 'next3', label: 'Next 3 Wks', group: true, fmt: show }, { f: 'ros', label: 'ROS Proj' }, { f: 'byeTxt', label: 'Bye', l: true },
  ], rows, (p) => p.slot === 'BE' || p.slot === 'IR', { sort: { f: 'so', dir: 'asc' }, onClick: nlClick }));
  res.push(h('p', { class: 'note' }, `Proj = ESPN's projection this week. Next 3 Wks and ROS Proj use the site's projection through Week ${NL_LAST_WEEK}: his ${FMT_NAME[S.fmt]} baseline x each opponent's points allowed to his position, with bye weeks as 0. Matchup = this week's opponent vs his position (Easy = top-8 softest).`));
  return res;
}

// ---------- Add / Drop ----------
function nlTabMoves(X, me) { return nlMovesView(nlMoveRows(X, me)); }
function nlMoveRows(X, me) {
  const key = `${me}|${fpKey()}|${DATA.nl.info.built_at}`;
  if (DATA.nl.moveCache && DATA.nl.moveCache.key === key) return DATA.nl.moveCache.rows;
  const L = DATA.nl, wk = L.info.week, mine = (X.byTeam.get(me) || []).filter((p) => p.slot !== 'IR');
  const slots = L.info.slots, base = nlLineup(mine, slots).pts;
  const need = {}; Object.entries(slots).forEach(([k, n]) => { if (!NL_FLEX[k] && k !== 'BE' && k !== 'IR') need[k] = n; });
  const count = (pos) => mine.filter((p) => p.position === pos).length;
  // never drop below one starter's worth at a position (plus one at QB/RB/WR so a bye doesn't leave a hole)
  const canDrop = (d) => count(d.position) > (need[d.position] || 0) + (['K', 'D/ST', 'TE'].includes(d.position) ? 0 : 1) - 1;
  const drops = mine.filter((p) => !(p.played && p.slot !== 'BE')).sort((a, b) => a.ros - b.ros).slice(0, 7);
  const pool = X.fa.filter((p) => !['OUT', 'IR', 'SUSPENSION'].includes(String(p.injury).toUpperCase()) && p.position && (POS.includes(p.position) || p.position === 'D/ST'));
  const cands = [...new Map([...pool.slice().sort((a, b) => b.ros - a.ros).slice(0, 50), ...pool.slice().sort((a, b) => b.now - a.now).slice(0, 30)].map((p) => [p.espn_id, p])).values()];
  // future weeks: what the roster scores with its best lineup each week (byes, depth and position needs all count)
  const fut = [], weeksAhead = [];
  for (let w = wk + 1; w <= NL_LAST_WEEK; w += 1) weeksAhead.push(w);
  const wv = (w) => (p) => (p.weeks[w] ? p.weeks[w].v : 0);
  const teamWeeks = (ps) => weeksAhead.map((w) => nlLineup(ps, slots, wv(w), true).pts);
  const baseWeeks = teamWeeks(mine);
  const rows = [];
  cands.forEach((p) => {
    let best = null;
    drops.forEach((d) => {
      const special = ['K', 'D/ST'];
      if ((special.includes(p.position) || special.includes(d.position)) && p.position !== d.position) return;
      if (p.position !== d.position && !canDrop(d)) return;
      const roster = [...mine.filter((x) => x !== d), p];
      const wkGain = nlLineup(roster, slots).pts - base;
      const tw = teamWeeks(roster), diff = tw.map((v, i) => v - baseWeeks[i]);
      const depth = 0.1 * (p.ros - d.ros); // bench depth still matters a little (injuries, byes you can't see yet)
      const n3 = diff.slice(0, 3).reduce((a, b) => a + b, 0), ros = wkGain + diff.reduce((a, b) => a + b, 0);
      const score = wkGain + 0.6 * n3 + 0.4 * (ros - wkGain - n3) + depth;
      if (!best || score > best.score) best = { d, wkGain, n3, ros, score };
    });
    if (!best || best.ros <= 0.5) return;
    const why = [], d = best.d;
    if (best.wkGain > 0.5) why.push(`starts for you this week (+${show(fp1(best.wkGain))})`);
    const easy = Object.entries(p.weeks).filter(([w, x]) => w <= wk + 3 && !x.bye && nlEase((mrow(x.opp, p.position, fpKey()) || {}).rank) === 'Easy').length;
    if (easy >= 2) why.push(`${easy} easy matchups in the next 3 weeks`);
    const dBye = d.byes.filter((w) => w > wk && w <= wk + 3);
    if (dBye.length) why.push(`${d.player} has a bye Wk ${dBye.join(', ')}`);
    if (p.L3 != null && p.avg != null && p.L3 - p.avg >= 3) why.push(`hot: ${show(fp1(p.L3))} L3 vs ${show(fp1(p.avg))} avg`);
    if (d.status) why.push(`${d.player} is ${d.status}`);
    if (best.ros > 0.5) why.push('more lineup points rest of season');
    rows.push({ ...p, oppTxt: nlOpp(p), drop: d.player, dropPos: d.position, wk: fp1(best.wkGain), n3: fp1(best.n3), rosD: Math.round(best.ros),
      score: Math.round(best.score), type: best.ros - best.wkGain - best.n3 >= 0 ? 'Keeper' : 'Streamer', why: why.join(' · ') || 'Higher projection' });
  });
  rows.sort((a, b) => b.score - a.score);
  DATA.nl.moveCache = { key, rows };
  return rows;
}
function nlMovesView(rows) {
  const top = rows.slice(0, 20), out = [];
  if (top.length) {
    const t = top[0];
    out.push(h('div', { class: 'stats' },
      tile(t.player, `Best add · ${t.position} · ${t.pro_team}`, 'g'),
      tile(t.drop, `Drop for him · ${t.dropPos}`, 'r'),
      tile(nlSigned(t.n3), 'Lineup pts added next 3 weeks', t.n3 >= 0 ? 'g' : 'r'),
      tile(nlSigned(t.rosD), `Lineup pts added through Wk ${NL_LAST_WEEK}`, t.rosD >= 0 ? 'g' : 'r')),
    h('p', { class: 'note' }, `Why: ${t.why}.`));
  }
  out.push(top.length ? nlTable('nlmoves', [
    { f: 'player', label: 'Add', l: true }, { f: 'position', label: 'Pos', l: true }, { f: 'pro_team', label: 'Team', l: true },
    { f: 'status', label: 'Status', l: true, cls: (v) => (v ? 'nr-warn' : '') }, { f: 'owned', label: '% Rost', fmt: (v) => (v == null || v < 0 ? '—' : `${Math.round(v)}%`) },
    { f: 'oppTxt', label: 'Opp', l: true, group: true }, { f: 'proj', label: 'Proj' }, { f: 'avg', label: 'Avg', fmt: show }, { f: 'L3', label: 'L3', fmt: show },
    { f: 'drop', label: 'Drop', l: true, group: true }, { f: 'wk', label: 'This Wk +', cls: nlCls, fmt: nlSigned }, { f: 'n3', label: 'Next 3 +', cls: nlCls, fmt: nlSigned },
    { f: 'rosD', label: 'ROS +', cls: nlCls, fmt: nlSigned }, { f: 'type', label: 'Type', l: true, cls: (v) => (v === 'Keeper' ? 'nr-up' : '') }, { f: 'why', label: 'Why', l: true },
  ], top, { sort: { f: 'score', dir: 'desc' }, onClick: nlClick }) : h('p', { class: 'note' }, 'No free agent would crack your starting lineup over anyone you have right now.'));
  out.push(h('p', { class: 'note' }, `Ranked by points added to your best starting lineup this week, each of the next 3 weeks (opponents and byes) and the rest of the season, so a player only counts if he'd actually start for you. Drops only come from players who haven't played yet this week, and you always keep enough players to fill your starting spots; kickers and defenses only swap for each other. Keeper = better the rest of the way; Streamer = short-term matchup play.`));
  return out;
}

// ---------- Matchup ----------
// Win chance, Matchup Lab's own model (not ESPN's win %). For each starter who hasn't played yet:
//  - expected points = the average of ESPN's projection and the site's projection (his season + last-5 rate in your league's
//    scoring, adjusted for this week's defense). Kickers and defenses use ESPN's projection.
//  - spread = how much his own weekly scores have bounced around this season, blended with a typical spread for his position
//    (so a 3-game sample doesn't swing it), scaled to this week's projection.
//  - injury risk: Questionable plays ~85% of the time, Doubtful ~25%, Out/IR 0%; the miss chance lowers his expected points
//    and adds risk, because he either scores or gives you zero.
// Points already scored are locked in. Win chance = chance your final beats theirs (normal model on the totals).
const NL_CV = { QB: 0.38, RB: 0.55, WR: 0.62, TE: 0.68, K: 0.5, 'D/ST': 0.8 }, NL_PLAY = { QUESTIONABLE: 0.85, DOUBTFUL: 0.25, OUT: 0, IR: 0, SUSPENSION: 0 };
function nlWinSide(X, id, score, key) {
  let mean = score, v = 0, espn = score, n = 0;
  (X.byTeam.get(id) || []).filter((p) => p.slot !== 'BE' && p.slot !== 'IR' && !p.played && !p.bye).forEach((p) => {
    const ej = Number(p.proj) || 0, inj = String(p.injury || '').toUpperCase(), q = NL_PLAY[inj] ?? 1;
    let pr = null; try { const up = p.pid ? tUni('nfl').byPid.get(p.pid) : null; pr = up ? tProject('nfl', up, key) : null; } catch (e) { pr = null; }
    const site = pr && pr.base != null ? pr.base * (pr.f || 1) : null;
    const base = site != null && ej > 0 ? (ej + site) / 2 : ej > 0 ? ej : site || 0;
    const cv = NL_CV[p.position] || 0.6, prior = Math.max(2.5, cv * base), vals = pr ? pr.vals : [];
    let sd = prior;
    if (vals.length >= 3) { const m = vals.reduce((a, x) => a + x, 0) / vals.length, s2 = vals.reduce((a, x) => a + (x - m) ** 2, 0) / (vals.length - 1);
      const own = m > 0 ? Math.sqrt(s2) * (base / m) : Math.sqrt(s2); sd = Math.sqrt((vals.length * own ** 2 + 4 * prior ** 2) / (vals.length + 4)); }
    mean += q * base; v += q * sd ** 2 + q * (1 - q) * base ** 2; espn += ej; n += 1;
  });
  return { mean, sd: Math.sqrt(v), espn, left: n };
}
function nlTabMatchup(X, me) {
  const L = DATA.nl, m = L.matchups.find((x) => x.home_id === me || x.away_id === me);
  if (!m) return [h('p', { class: 'note' }, 'No matchup this week.')];
  const home = m.home_id === me, opp = home ? m.away_id : m.home_id;
  const sc = { me: home ? m.home_score : m.away_score, op: home ? m.away_score : m.home_score };
  const pj = { me: home ? m.home_proj : m.away_proj, op: home ? m.away_proj : m.home_proj };
  const key = `fp_${L.info.rec >= 1 ? 'ppr' : L.info.rec > 0 ? 'half' : 'std'}`, A = nlWinSide(X, me, sc.me || 0, key), B = nlWinSide(X, opp, sc.op || 0, key);
  const sdT = Math.sqrt(A.sd ** 2 + B.sd ** 2), win = sdT > 0.01 ? normCdf((A.mean - B.mean) / sdT) : A.mean > B.mean ? 1 : A.mean < B.mean ? 0 : 0.5;
  const lineup = (id) => (X.byTeam.get(id) || []).filter((p) => p.slot !== 'BE' && p.slot !== 'IR')
    .map((p) => ({ ...p, so: NL_SLOT_ORDER.indexOf(p.slot), oppTxt: nlOpp(p), left: p.played ? 'Done' : p.bye ? 'Bye' : '' }));
  const cols = [{ f: 'slot', label: 'Slot', l: true }, { f: 'player', label: 'Player', l: true }, { f: 'oppTxt', label: 'Opp', l: true },
    { f: 'status', label: 'Status', l: true, cls: (v) => (v ? 'nr-warn' : '') }, { f: 'proj', label: 'Proj', group: true }, { f: 'pts', label: 'Pts' }, { f: 'left', label: '', l: true }];
  return [
    h('div', { class: 'stats' },
      tile(`${show(sc.me)} – ${show(sc.op)}`, `So far vs ${nlTeam(opp).name}`),
      tile(`${show(A.mean)} – ${show(B.mean)}`, 'Projected final (Matchup Lab)'),
      tile(`${Math.round(win * 100)}%`, 'Win chance', win >= 0.5 ? 'g' : 'r'),
      tile(`${show(pj.me)} – ${show(pj.op)}`, 'ESPN projected final'),
      tile(`${lineup(me).filter((p) => !p.played && !p.bye).length} / ${lineup(opp).filter((p) => !p.played && !p.bye).length}`, 'Players left, you / them')),
    h('p', { class: 'note' }, 'Win chance is Matchup Lab\'s own: points already scored, plus each starter left at the average of ESPN\'s and the site\'s projection (opponent-adjusted, in your league\'s scoring), with each player\'s own week-to-week swings and his injury status (Q ~85% to play, D ~25%) as the risk.'),
    h('div', { class: 'lg-two' },
      h('div', null, h('h3', null, nlTeam(me).name), nlTable('nlmme', cols, lineup(me), { sort: { f: 'so', dir: 'asc' }, onClick: nlClick })),
      h('div', null, h('h3', null, nlTeam(opp).name), nlTable('nlmop', cols, lineup(opp), { sort: { f: 'so', dir: 'asc' }, onClick: nlClick }))),
  ];
}

// ---------- League ----------
function nlTabLeague(X, me) {
  const L = DATA.nl;
  const rows = L.teams.map((t) => {
    const ps = X.byTeam.get(t.team_id) || [];
    const lu = nlLineup(ps.map((p) => ({ ...p, played: false })), L.info.slots, (p) => (p.base != null ? p.base : p.proj || 0));
    return { ...t, rec: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`, str: Math.round(lu.pts) };
  });
  rows.slice().sort((a, b) => b.str - a.str).forEach((r, i) => { r.strRk = i + 1; });
  return [nlTable('nlleague', [
    { f: 'standing', label: '#' }, { f: 'name', label: 'Team', l: true }, { f: 'rec', label: 'W-L', l: true }, { f: 'points_for', label: 'Pts For', group: true },
    { f: 'points_against', label: 'Pts Against' }, { f: 'streak', label: 'Streak', l: true }, { f: 'strRk', label: 'Lineup Strength Rk', group: true },
  ], rows, { sort: { f: 'standing', dir: 'asc' }, selected: (r) => r.team_id === me }),
  h('p', { class: 'note' }, `Lineup Strength = each team's best starting lineup by the site's per-game projections, ranked. Regular season runs through Week ${L.info.reg_weeks || 14}.`)];
}

// the NFL fantasy menu button shows the imported league and your team ("League · Team")
(function nlNavName() {
  const dir = 'data/nfl/league', b = `?v=${Date.now()}`;
  Promise.all([d3.json(`${dir}/league.json${b}`), d3.csv(`${dir}/teams.csv${b}`)]).then(([info, teams]) => {
    const me = (teams || []).find((t) => String(t.mine) === '1' || String(t.team_id) === String(info && info.my_team_id));
    const txt = [info && info.name, me && me.name].filter(Boolean).join(' · ');
    if (txt) document.querySelectorAll('.nl-navname').forEach((e) => { e.textContent = txt; });
  }).catch(() => {});
})();
