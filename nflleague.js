// ===================== MY LEAGUE (ESPN fantasy football) =====================
// Reads data/nfl/league/* (written by espn_nfl_league.py from your private ESPN football league) and builds
// My Team, Add / Drop, Matchup and League tabs at the top of the NFL Fantasy page.
// This week uses ESPN's projections. Later weeks use the site's own projection: each player's baseline
// (season + recent form) x how many fantasy points the opponent allows to his position, and his bye week.

const NL_TABS = [['team', 'My Team'], ['moves', 'Add / Drop'], ['matchup', 'Matchup'], ['league', 'League']];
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
function nlRender() { setTimeout(() => { if (S.view === 'fantasy' && S.sport === 'nfl') { try { render(); } catch (e) { console.error(e); } } }, 0); }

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
const nlClick = (p) => { if (!p.pid) return; S.ffPlayer = p.pid; S.ffWeek = null; render(); $('#ff-player').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
const nlOpp = (p) => (p.bye ? 'BYE' : p.opp || '—');
const nlEase = (r) => (r == null ? '' : r >= 25 ? 'Easy' : r <= 8 ? 'Tough' : 'Avg');
function nlTable(name, cols, rows, opts) { const t = h('table', { class: `t-${name}` }, h('thead'), h('tbody')); table(t, name, cols, rows, { ...opts, rerender: render }); return h('div', { class: 'scroll' }, t); }

function renderNFLLeague() {
  const card = $('#ff-league');
  if (!card) return;
  const L = nlLoad(), body = card.querySelector('.nl-body'), tabs = card.querySelector('.nl-tabs'), me = card.querySelector('.nl-me');
  me.hidden = L.state !== 'ok';
  if (L.state !== 'ok') {
    tabs.hidden = true;
    body.replaceChildren(h('p', { class: 'note' }, 'Loading your league…'));
    return;
  }
  let X;
  try { X = nlPlayers(); } catch (e) { console.error(e); body.replaceChildren(h('p', { class: 'note' }, 'Still loading player stats…')); setTimeout(nlRender, 1500); return; }
  card.querySelector('.nl-title').textContent = `${L.info.name} · Week ${L.info.week}`;
  tabs.hidden = false;
  tabs.replaceChildren(...NL_TABS.map(([k, lbl]) => h('button', { type: 'button', 'aria-current': String(S.nlTab === k),
    onclick: () => { S.nlTab = k; try { localStorage.setItem('ml-nl-tab', k); } catch (e) { /* ignore */ } render(); } }, lbl)));
  me.replaceChildren(...L.teams.map((t) => h('option', { value: t.team_id }, t.name)));
  me.value = String(S.nlMe);
  me.onchange = () => { S.nlMe = Number(me.value); try { localStorage.setItem('ml-nl-me', me.value); } catch (e) { /* ignore */ } render(); };
  const fn = { team: nlTabTeam, moves: nlTabMoves, matchup: nlTabMatchup, league: nlTabLeague }[S.nlTab] || nlTabTeam;
  body.replaceChildren(...fn(X, S.nlMe));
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
function nlTabMoves(X, me) {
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
function nlTabMatchup(X, me) {
  const L = DATA.nl, m = L.matchups.find((x) => x.home_id === me || x.away_id === me);
  if (!m) return [h('p', { class: 'note' }, 'No matchup this week.')];
  const home = m.home_id === me, opp = home ? m.away_id : m.home_id;
  const sc = { me: home ? m.home_score : m.away_score, op: home ? m.away_score : m.home_score };
  const pj = { me: home ? m.home_proj : m.away_proj, op: home ? m.away_proj : m.home_proj };
  const sdOf = (id) => Math.sqrt((X.byTeam.get(id) || []).filter((p) => p.slot !== 'BE' && p.slot !== 'IR' && !p.played).reduce((s, p) => s + (0.45 * p.now) ** 2, 0)) || 1;
  const win = normCdf((pj.me - pj.op) / Math.sqrt(sdOf(me) ** 2 + sdOf(opp) ** 2));
  const lineup = (id) => (X.byTeam.get(id) || []).filter((p) => p.slot !== 'BE' && p.slot !== 'IR')
    .map((p) => ({ ...p, so: NL_SLOT_ORDER.indexOf(p.slot), oppTxt: nlOpp(p), left: p.played ? 'Done' : p.bye ? 'Bye' : '' }));
  const cols = [{ f: 'slot', label: 'Slot', l: true }, { f: 'player', label: 'Player', l: true }, { f: 'oppTxt', label: 'Opp', l: true },
    { f: 'status', label: 'Status', l: true, cls: (v) => (v ? 'nr-warn' : '') }, { f: 'proj', label: 'Proj', group: true }, { f: 'pts', label: 'Pts' }, { f: 'left', label: '', l: true }];
  return [
    h('div', { class: 'stats' },
      tile(`${show(sc.me)} – ${show(sc.op)}`, `So far vs ${nlTeam(opp).name}`),
      tile(`${show(pj.me)} – ${show(pj.op)}`, 'ESPN projected final'),
      tile(`${Math.round(win * 100)}%`, 'Win chance', win >= 0.5 ? 'g' : 'r'),
      tile(`${lineup(me).filter((p) => !p.played && !p.bye).length} / ${lineup(opp).filter((p) => !p.played && !p.bye).length}`, 'Players left, you / them')),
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
