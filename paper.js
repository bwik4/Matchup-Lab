/*
 * Matchup Lab - page layouts from the "Paper / Cloud" mockups
 * ===========================================================
 * Page headers (kicker + big title), Today, Props cards, Player profile, Teams (defense vs position),
 * Trends cards and the shell (sport switch in the sidebar, search in the page header).
 * Loaded last; uses the helpers from index.html, tools.js, views.js and bets.js.
 */
'use strict';

// ---------------------------------------------------------------- shared bits
const P_SPN = { nfl: 'NFL', nba: 'NBA', cfb: 'College Football', cbb: 'College Basketball' };
function pgHead(el, kick, title, ...right) {
  if (!el) return;
  tRC(el, h('div', null, kick ? h('p', { class: 'pg-kick' }, kick) : null, h('h1', null, title)), right.length ? h('div', { class: 'pg-right' }, right) : null);
}
const pChip = (label, on, click, attrs = {}) => h('button', { type: 'button', class: 'pchip', 'aria-pressed': String(!!on), onclick: click, ...attrs }, label);
const pSep = () => h('span', { class: 'sep', 'aria-hidden': 'true' });
const pWeekTxt = (sp) => (sp === 'nfl' && S.upWeek ? `NFL Week ${S.upWeek}` : sp === 'cfb' && CFB.upWeek ? `CFB Week ${CFB.upWeek}` : P_SPN[sp]);
const pSearchSlot = () => h('div', { class: 'pg-search' });
const pInit = (nm) => String(nm).split(/[\s-]+/).filter((w) => /^[A-Za-z]/.test(w) && !/^(jr|sr|ii|iii|iv)\.?$/i.test(w)).map((w) => w[0].toUpperCase()).slice(0, 3).join('');
const pRankCls = (rk, n) => { if (rk == null || !n) return ''; const q = (rk - 1) / Math.max(1, n - 1); return q >= 0.75 ? 'g' : q <= 0.25 ? 'r' : ''; };

// ---------------------------------------------------------------- shell: sport switch + search placement
const P_MQ = window.matchMedia('(max-width: 760px)');
function afterRender() {
  const sw = $('.sport-sw'), side = $('.side'), bar = $('header.bar');
  if (sw && side && bar) {
    if (P_MQ.matches) { if (sw.parentElement !== bar) bar.prepend(sw); }
    else if (sw.parentElement !== side) side.querySelector('.brand-row').after(sw);
    sw.hidden = false;
  }
  const srch = (window.P_SRCH = window.P_SRCH || $('.vx-search'));
  if (srch) {
    const slot = document.querySelector(`section.view[data-view="${S.view}"] .pg-search`);
    const want = !P_MQ.matches && slot ? slot : bar;
    if (want && srch.parentElement !== want) want.append(srch);
  }
}
P_MQ.addEventListener('change', afterRender);

// ================================================================= TODAY
function pGreeting() { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'; }
function renderToday() {
  const sp = S.sport, sec = document.querySelector('section[data-view="home"]');
  const day = new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  pgHead(sec.querySelector('.hm-head'), `${day} · ${pWeekTxt(sp)}`, `${pGreeting()}, Ben`, pSearchSlot());
  const hero = sec.querySelector('.hm-hero');
  if (!tEnsure(sp)) { tRC(hero, h('p', { class: 'note' }, `Loading ${T_SPNAME[sp]}…`)); return; }
  tRC(hero, pEdgeCard(sp), pFantasyCard(sp), pHeadsUp(sp));
  pJump(sec.querySelector('.hm-jump'), sp);
}
function pEdgeCard(sp) {
  let list = [];
  try { list = vEdgeList(sp); } catch (e) { list = []; }
  const x = list.find((y) => y.pr.f >= 1) || list[0];
  if (!x) return h('div', { class: 'hm-card dark' }, h('p', { class: 'hm-k' }, 'Best edge today'), h('h2', null, 'No games on the slate'), h('p', { class: 'hm-sub' }, 'Edges show up once the next games are scheduled.'));
  const p = x.p, nx = x.pr.nx, st = vStatLbl(sp, x.stat), over = x.side === 'over';
  const hits = over ? x.hit.h : x.hit.n - x.hit.h;
  const item = { id: `${sp}|${p.pid}|${x.stat}|${x.side}`, sp, label: `${p.name} ${over ? 'Over' : 'Under'} ${show(x.line)} ${st}`, sub: `${p.team} ${nx.home ? 'vs' : '@'} ${nx.opp} · ${nx.label}`, href: `#player/${sp}/${p.pid}` };
  const inSlip = vInSlip(item.id);
  return h('div', { class: 'hm-card dark' },
    h('p', { class: 'hm-k' }, 'Best edge today'),
    h('h2', null, h('a', { href: `#player/${sp}/${encodeURIComponent(p.pid)}` }, p.name)),
    h('p', { class: 'hm-sub' }, `${p.pos} · ${p.team} ${nx.home ? 'vs' : '@'} ${nx.opp} · ${st}`),
    h('div', { class: 'hm-nums' },
      h('div', null, h('b', null, show(x.pr.proj)), h('small', null, 'Projection')),
      h('div', null, h('b', null, show(x.line)), h('small', null, 'Est. line')),
      h('div', null, h('b', { class: hits / Math.max(1, x.hit.n) >= 0.6 ? 'hi' : '' }, `${hits} / ${x.hit.n}`), h('small', null, `${over ? 'Over' : 'Under'}, last ${x.hit.n}`))),
    h('div', { class: 'hm-acts' },
      h('button', { type: 'button', class: 'btn', onclick: () => { if (!vInSlip(item.id)) vSlipAdd(item); else vSlipOpen(); render(); } }, inSlip ? '✓ In bet slip' : 'Add to bet slip'),
      h('a', { class: 'hm-more', href: '#edges' }, 'All edges →')));
}
function pFantasyCard(sp) {
  const nba = sp === 'nba';
  const card = (k, title, sub, extra, link) => h('div', { class: 'hm-card' }, h('p', { class: 'hm-k g' }, k), h('h2', null, title), sub ? h('p', { class: 'hm-sub' }, sub) : null, extra, link);
  const open = h('a', { class: 'hm-link', href: '#fantasy', onclick: (e) => { e.preventDefault(); const t = nba ? 'nba' : 'nfl'; if (S.sport !== t) { S.sport = t; try { localStorage.setItem('ml-sport', t); } catch (er) { /* */ } } go('fantasy'); applyRoute(); } }, 'Open fantasy →');
  if (!nba) {
    const L = nlLoad();
    if (L.state !== 'ok') return card('Your fantasy team', L.state === 'loading' ? 'Loading your league…' : 'League not connected', null, null, open);
    const me = S.nlMe, t = nlTeam(me), m = L.matchups.find((x) => x.home_id === me || x.away_id === me);
    if (!m) return card('Your fantasy team', `${t.name} · ${t.wins}-${t.losses}`, 'No matchup this week.', null, open);
    const home = m.home_id === me, a = home ? m.home_score : m.away_score, b = home ? m.away_score : m.home_score;
    const pa = home ? m.home_proj : m.away_proj, pb = home ? m.away_proj : m.home_proj, opp = nlTeam(home ? m.away_id : m.home_id);
    const verb = a > b ? 'is up' : a < b ? 'is down' : 'is tied';
    let gain = 0;
    try { const X = nlPlayers(), mine = X.byTeam.get(me) || []; const best = nlLineup(mine, L.info.slots).pts;
      const cur = mine.filter((p) => p.slot !== 'BE' && p.slot !== 'IR' && !p.played).reduce((s, p) => s + p.now, 0) + mine.filter((p) => p.played && p.slot !== 'BE' && p.slot !== 'IR').reduce((s, p) => s + (p.pts || 0), 0);
      gain = Math.round((best - cur) * 10) / 10; } catch (e) { /* stats still loading */ }
    const share = pa + pb > 0 ? pa / (pa + pb) : 0.5;
    return card('Your fantasy team', `${t.name} ${verb} ${show(a)} – ${show(b)}`, `vs ${opp.name} · projected ${show(pa)} – ${show(pb)}`,
      h('div', null, h('div', { class: 'hm-bar' }, h('i', { style: `width:${Math.round(share * 100)}%` })),
        h('p', { class: 'hm-note' }, pa >= pb ? 'Projected to win by ' : 'Projected to lose by ', h('b', null, show(Math.round(Math.abs(pa - pb) * 10) / 10)), ` · ${gain > 0.4 ? `+${gain} pts by fixing your lineup` : 'lineup is set'}`)), open);
  }
  const L = typeof lgLoad === 'function' ? lgLoad() : { state: 'none' };
  if (L.state !== 'ok') return card('Your fantasy team', L.state === 'loading' ? 'Loading your league…' : 'League not connected', null, null, open);
  const me = S.lgMe, t = L.teams.find((x) => x.team_id === me) || {}, m = L.matchups.find((x) => x.home_id === me || x.away_id === me);
  if (!m) return card('Your fantasy team', `${t.name} · ${t.wins}-${t.losses}`, 'No matchup this week.', null, open);
  const home = m.home_id === me, a = home ? m.home_score : m.away_score, b = home ? m.away_score : m.home_score, opp = L.teams.find((x) => x.team_id === (home ? m.away_id : m.home_id)) || {};
  const share = a + b > 0 ? a / (a + b) : 0.5;
  return card('Your fantasy team', `${t.name} ${a > b ? 'is up' : a < b ? 'is down' : 'is tied'} ${show(a)} – ${show(b)}`, `vs ${opp.name} · ${t.wins}-${t.losses} on the season`,
    h('div', null, h('div', { class: 'hm-bar' }, h('i', { style: `width:${Math.round(share * 100)}%` })), h('p', { class: 'hm-note' }, `${ordinal(t.standing)} in the league`)), open);
}
// the one injury that matters most to you right now
function pHeadsUp(sp) {
  const U = tUni(sp), fk = isBB(sp) ? 'pts' : fpKey();
  const card = (title, body, link) => h('div', { class: 'hm-card' }, h('p', { class: 'hm-k r' }, 'Heads up'), h('h2', null, title), h('p', { class: 'hm-body' }, body), link);
  const mine = new Map();
  if (sp === 'nfl' && DATA.nl && DATA.nl.state === 'ok') {
    try { (nlPlayers().byTeam.get(S.nlMe) || []).forEach((p) => { if (p.pid) mine.set(String(p.pid), p); }); } catch (e) { /* loading */ }
  }
  const cands = [];
  U.players.forEach((p) => {
    if (!U.next.has(p.team) || p.missed > 1) return;
    let av; try { av = tAvail(sp, p); } catch (e) { return; }
    const m = mine.get(String(p.pid)), pr = (() => { try { return tProject(sp, p, fk); } catch (e) { return null; } })();
    if (!pr) return;
    if (av.out && m && m.slot !== 'BE' && m.slot !== 'IR') cands.push({ score: 1000 + pr.seas, p, kind: 'myout', pr });
    else if (!av.out && av.boost >= 1.25 && av.gone && av.gone.length) cands.push({ score: (m ? 500 : 0) + (pr.proj - pr.proj / av.mult) * 10, p, kind: 'boost', pr, av, m });
  });
  cands.sort((a, b) => b.score - a.score);
  const c = cands[0];
  if (!c) return card('No big injury news', 'Nobody on your radar is out, and no backup is stepping into a bigger role this week.', h('a', { class: 'hm-link', href: '#injuries' }, 'Injury report →'));
  const lbl = isBB(sp) ? 'pts' : FMT_NAME[S.fmt];
  if (c.kind === 'myout') return card(`${c.p.name} is out`, `He's in your starting lineup. Swap him out before kickoff.`, h('a', { class: 'hm-link', href: '#fantasy' }, 'Fix your lineup →'));
  const before = c.pr.proj / c.av.mult, team = TI(c.p.team).nick || c.p.team;
  return card(`${c.av.gone[0].split(' ').slice(-1)[0]} is out`,
    `${c.p.name} steps in for the ${team}. His projection jumps from ${show(Math.round(before * 10) / 10)} to ${show(c.pr.proj)} ${lbl}${c.m ? `, and he's ${c.m.slot === 'BE' ? 'on your bench' : 'in your lineup'}` : ''}.`,
    h('a', { class: 'hm-link', href: `#team/${sp}/${encodeURIComponent(c.p.team)}` }, `See ${c.p.team} depth chart →`));
}
function pJump(el, sp) {
  const c = S.scr && S.scr[sp];
  const cmp = tCmpIds(sp).map((id) => (tUni(sp).byPid.get(id) || {}).name).filter(Boolean).map((n) => n.split(' ').slice(-1)[0]);
  const b = bAll(), done = b.filter((x) => x.status !== 'open');
  const w = done.filter((x) => x.status === 'win').length, l = done.filter((x) => x.status === 'loss').length, o = b.length - done.length;
  const it = (href, t, s) => h('a', { class: 'hm-jcard', href }, h('b', null, t), h('small', null, s));
  tRC(el, it('#screener', 'Prop research', c ? `Last: ${c.pos} ${tLow(tStatLabel(sp, c.stat))}` : 'Every player vs his next defense'),
    it('#compare', 'Compare', cmp.length >= 2 ? cmp.slice(0, 2).join(' vs ') : 'Side by side + start/sit'),
    it('#combine', 'Combine players', 'Two players, one combined line'),
    it('#bets', 'My Bets', b.length ? `${o} open · ${w}-${l} record` : 'Open bets + your record'));
}

// ================================================================= PROPS (cards)
S.ppMode = S.ppMode || 'cards'; S.ppShown = 24; S.ppEasy = false; S.ppSort = 'proj';
function ppRender() {
  const sp = S.sport, sec = document.querySelector('section[data-view="screener"]'), root = sec.querySelector('.pp-root');
  sec.querySelector('.pp-table').hidden = true; root.hidden = false;
  const modeSeg = h('div', { class: 'seg' }, ...[['cards', 'Cards'], ['table', 'Table'], ['edges', 'Edges only']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(S.ppMode === k), onclick: () => { S.ppMode = k; ppModeSync(); render(); } }, l)));
  if (!tEnsure(sp)) { pgHead(sec.querySelector('.pg-head'), `Props · ${pWeekTxt(sp)}`, 'Props', modeSeg); tLoading(root, sp); return; }
  const U = tUni(sp), c = tScr(sp), stats = tStats(sp, isBB(sp) ? null : c.pos), statL = tStatLabel(sp, c.stat);
  pgHead(sec.querySelector('.pg-head'), `Props · ${pWeekTxt(sp)}`, `${c.pos} ${tLow(statL)}`, modeSeg);
  const main = stats.slice(0, 4), more = stats.slice(4);
  const setStat = (k) => { c.stat = k; c.line = null; S.ppShown = 24; render(); };
  const chips = h('div', { class: 'chips-row' },
    ...T_POS[sp].map((p) => pChip(p, p === c.pos, () => { c.pos = p; c.stat = null; c.line = null; S.ppShown = 24; render(); })), pSep(),
    ...main.map(([k, l]) => pChip(l, k === c.stat, () => setStat(k))),
    more.length ? h('select', { class: `pchip${more.some((x) => x[0] === c.stat) ? ' on' : ''}`, 'aria-label': 'More stats', onchange: (e) => setStat(e.target.value) },
      h('option', { value: c.stat, selected: !more.some((x) => x[0] === c.stat) }, '+ more'), ...more.map(([k, l]) => h('option', { value: k, selected: k === c.stat }, l))) : null, pSep(),
    pChip(`${c.onlyNext ? '✓ ' : ''}Playing this week`, c.onlyNext, () => { c.onlyNext = !c.onlyNext; render(); }),
    pChip('Easy matchups only', S.ppEasy, () => { S.ppEasy = !S.ppEasy; render(); }),
    h('label', { class: 'sortlbl' }, 'Sort: ', h('select', { class: 'sortsel', onchange: (e) => { S.ppSort = e.target.value; render(); } },
      ...[['proj', 'Projection ↓'], ['edge', 'Edge ↓'], ['hit', 'L10 hit rate ↓'], ['seas', 'Season avg ↓']].map(([k, l]) => h('option', { value: k, selected: S.ppSort === k }, l)))));
  const rows = [];
  U.players.filter((p) => p.pos === c.pos && p.logs.length >= 2).forEach((p) => {
    if (c.onlyNext && !U.next.has(p.team)) return;
    const pr = tProject(sp, p, c.stat); if (!pr || pr.proj == null) return;
    const line = vLine(pr.vals), h10 = vHits(pr.vals, line, 10);
    const q = pr.d ? (pr.d.rank - 1) / Math.max(1, pr.d.n - 1) : null;
    if (S.ppEasy && !(q != null && q >= 0.75)) return;
    const edge = line ? (pr.proj - line) / Math.max(0.5, line) : 0;
    if (S.ppMode === 'edges' && Math.abs(edge) < 0.1) return;
    rows.push({ p, pr, line, h10, edge, q });
  });
  const key = { proj: (r) => r.pr.proj, edge: (r) => (S.ppMode === 'edges' ? Math.abs(r.edge) : r.edge), hit: (r) => (r.h10.n ? r.h10.h / r.h10.n : 0), seas: (r) => r.pr.seas }[S.ppSort] || ((r) => r.pr.proj);
  rows.sort((a, b) => key(b) - key(a));
  const max = Math.max(...rows.map((r) => r.pr.proj), 1);
  const shown = rows.slice(0, S.ppShown);
  const unit = vStatLbl(sp, c.stat).toLowerCase();
  const cards = shown.map((r, i) => {
    const p = r.p, nx = r.pr.nx, over = r.pr.proj >= r.line;
    const item = { id: `${sp}|${p.pid}|${c.stat}|${over ? 'over' : 'under'}`, sp, label: `${p.name} ${over ? 'Over' : 'Under'} ${show(r.line)} ${vStatLbl(sp, c.stat)}`, sub: nx ? `${p.team} ${nx.home ? 'vs' : '@'} ${nx.opp} · ${nx.label}` : p.team, href: `#player/${sp}/${p.pid}` };
    const inS = vInSlip(item.id);
    return h('div', { class: `pp-card${i === 0 ? ' top' : ''}` },
      h('div', { class: 'pp-top' }, h('div', null, h('a', { class: 'pp-nm', href: `#player/${sp}/${encodeURIComponent(p.pid)}` }, p.name), h('small', null, `${p.pos} · ${p.team}${nx ? ` ${nx.home ? 'vs' : '@'} ${nx.opp}` : ''}`)),
        r.pr.d ? h('span', { class: `pp-rk ${pRankCls(r.pr.d.rank, r.pr.d.n)}`, title: `${nx ? nx.opp : 'Opponent'} is ${ordinal(r.pr.d.rank)} of ${r.pr.d.n} vs ${p.pos}s (1st = toughest)` }, ordinal(r.pr.d.rank)) : null),
      h('div', { class: 'pp-proj' }, h('b', null, show(r.pr.proj)), h('span', null, `proj ${unit}`)),
      h('div', { class: 'pp-bar' }, h('i', { style: `width:${Math.max(3, (r.pr.proj / max) * 100)}%` })),
      h('div', { class: 'pp-nums' }, h('div', null, h('b', null, show(r.pr.seas)), h('small', null, 'Season')), h('div', null, h('b', null, show(r.pr.l5)), h('small', null, 'Last 5')),
        h('div', null, h('b', null, show(r.line)), h('small', null, `Line · ${over ? r.h10.h : r.h10.n - r.h10.h}/${r.h10.n} L10`))),
      h('div', { class: 'pp-acts' }, h('a', { class: 'btn soft', href: `#player/${sp}/${encodeURIComponent(p.pid)}` }, 'Open'),
        h('button', { type: 'button', class: `btn ${inS ? 'on' : 'pri'}`, onclick: () => { if (!vInSlip(item.id)) vSlipAdd(item); else vSlipOpen(); render(); } }, inS ? '✓ In slip' : '+ Slip')));
  });
  tRC(root, h('div', { class: 'stack' }, chips,
    rows.length ? h('div', { class: 'pp-grid' }, cards) : h('p', { class: 'empty' }, S.ppMode === 'edges' ? 'No projection is 10% or more away from its line here.' : 'No players match these filters.'),
    rows.length > S.ppShown ? h('button', { type: 'button', class: 'btn', onclick: () => { S.ppShown += 24; render(); } }, `Show more (${rows.length - S.ppShown} left)`) : null,
    h('p', { class: 'note' }, `Green badge = one of the softest defenses vs ${c.pos}s at this stat, red = one of the toughest. Line = his last-10 median (an estimate; edit it to your book's line on his page). The full table is one click away under Table.`)));
}
function ppModeSync() {
  const sec = document.querySelector('section[data-view="screener"]');
  sec.querySelector('.pp-table').hidden = S.ppMode !== 'table'; sec.querySelector('.pp-root').hidden = S.ppMode === 'table';
  if (S.ppMode === 'table') {
    const modeSeg = h('div', { class: 'seg' }, ...[['cards', 'Cards'], ['table', 'Table'], ['edges', 'Edges only']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(S.ppMode === k), onclick: () => { S.ppMode = k; ppModeSync(); render(); } }, l)));
    const c = tScr(S.sport);
    pgHead(sec.querySelector('.pg-head'), `Props · ${pWeekTxt(S.sport)}`, `${c.pos} ${tLow(tStatLabel(S.sport, c.stat))}`, modeSeg);
  }
}

// ================================================================= PLAYER PROFILE (mockup layout + game log)
S.plStat = S.plStat || {}; S.plLine = S.plLine || {}; S.plLast = S.plLast || {};
function plGame(sp, p, r) {
  const gs = vGames(sp);
  if (r.game_id != null) { const g = gs.find((x) => String(x.game_id) === String(r.game_id)); if (g) return g; }
  return gs.find((g) => g.week === r.week && (g.home_team === p.team || g.away_team === p.team) && (g.home_team === r.opp || g.away_team === r.opp)) || null;
}
function plFind(sp, pid) {
  const U = tUni(sp);
  let p = U.byPid.get(String(pid));
  if (!p) {
    const logs = sp === 'nfl' ? (IDX.logs.get(pid) || []) : (SPX[sp]().byPid.get(String(pid)) || SPX[sp]().byPid.get(Number(pid)) || []);
    if (!logs.length) return null;
    const last = logs[logs.length - 1];
    p = { sp, pid: String(pid), name: String(last.player).trim(), team: last.team, pos: last.position, logs, key: (r) => (sp === 'nfl' ? r.week : String(r.game_id)), missed: 0, old: true };
  }
  return p;
}
// the full profile (games without, shot zones, defense vs position, averages, history) is kept one click away
const pFullPlayer = VX.player;
const P_MORE = [['Full game log & charts', '.vx-ps, .vx-logcard'], ['Games Without', '.vx-wocard, .vx-ps .wo, .vx-wo'], ['Shot Zones', '.vx-shotp'], ['Defense vs Position', '.vx-dvcard'], ['Averages & Matchup', '.vx-avg']];
function pFullOpen(sel) {
  S.plFull = true; render();
  if (!sel) { window.scrollTo(0, 0); return; }
  let n = 0; const t = setInterval(() => { const el = [...document.querySelectorAll(sel)].find((x) => x.offsetParent); if (el || ++n > 30) { clearInterval(t); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 120);
}
function pViewSw(full) {
  return h('div', { class: 'chips-row pl-viewsw' }, pChip('Overview', !full, () => { S.plFull = false; render(); window.scrollTo(0, 0); }), pChip('Full profile', full, () => pFullOpen()));
}
VX.player = function () {
  const [sp0, pid0] = S.vArgs, sp = V_SP.includes(sp0) ? sp0 : S.sport;
  const root = vRoot(); if (!root) return;
  if (S.plFull && pid0) { pFullPlayer(); const sw = pViewSw(true); root.prepend(sw); return; }
  if (!tEnsure(sp)) { tLoading(root, sp); return; }
  let pid = pid0;
  if (!pid) {
    pid = S.plLast[sp];
    if (!pid) { try { const e = vEdgeList(sp)[0]; pid = e && e.p.pid; } catch (er) { /* */ } }
    if (!pid) { const U0 = tUni(sp); pid = (U0.players.slice().sort((a, b) => b.logs.length - a.logs.length)[0] || {}).pid; }
    if (pid) { history.replaceState(null, '', `#player/${sp}/${encodeURIComponent(pid)}`); S.vArgs = [sp, String(pid)]; }
  }
  const p = plFind(sp, pid);
  if (!p) { vTitle('Player'); tRC(root, h('p', { class: 'empty' }, 'Player not found.')); return; }
  S.plLast[sp] = p.pid;
  const U = tUni(sp), nx = U.next.get(p.team), opp = nx && nx.opp;
  const stats = tStats(sp, p.pos).filter(([k]) => vFant(k) || k === 'fp_ppr').slice(0, 7);
  let stat = S.plStat[`${sp}|${p.pos}`];
  if (!stats.some((x) => x[0] === stat)) stat = T_MAIN[p.pos] && stats.some((x) => x[0] === T_MAIN[p.pos]) ? T_MAIN[p.pos] : stats[0][0];
  const lbl = vStatLbl(sp, stat), pr = tProject(sp, p, stat);
  const seasonLogs = p.logs.filter((r) => r.season == null || r.season === (U.season || r.season));
  const vals = seasonLogs.map((r) => tVal(r, stat) ?? 0);
  const lk = `${sp}|${p.pid}|${stat}`, estLine = vLine(pr ? pr.vals : vals);
  const line = S.plLine[lk] != null ? S.plLine[lk] : estLine;
  const hit = (a) => ({ h: a.filter((v) => v > line).length, n: a.length });
  const hs = hit(vals), h10 = hit(vals.slice(-10)), h5 = hit(vals.slice(-5));
  const hc = (x) => (!x.n ? '' : x.h / x.n >= 0.6 ? 'g' : x.h / x.n <= 0.4 ? 'r' : '');
  const tc = TI(p.team);
  // header
  const when = nx ? (nx.when ? `${nx.when.toLocaleDateString([], { weekday: 'short' })} ${tmTxt(nx.when)}` : nx.label) : '';
  const over = pr && pr.proj != null ? pr.proj >= line : true;
  const slipItem = { id: `${sp}|${p.pid}|${stat}|${over ? 'over' : 'under'}`, sp, label: `${p.name} ${over ? 'Over' : 'Under'} ${show(line)} ${lbl}`, sub: nx ? `${p.team} ${nx.home ? 'vs' : '@'} ${nx.opp} · ${nx.label}` : p.team, href: `#player/${sp}/${p.pid}` };
  const fav = tIsFav(sp, p.pid);
  const head = h('div', { class: 'pl-head' },
    h('div', { class: 'pl-av', style: `--tc:${tc.color};--tc2:${tc.color2 || tc.color}` }, pInit(p.name)),
    h('div', { class: 'pl-id' }, h('h1', null, p.name),
      h('p', null, `${p.pos} · `, vTeamLink(sp, p.team, tc.name || p.team), nx ? ` · next: ${nx.home ? 'vs' : '@'} ${nx.opp}${when ? `, ${when}` : ''}` : p.old ? ' · not active this season' : ' · no game scheduled',
        p.missed ? h('span', { class: 'pl-warn' }, ` · missed last ${p.missed}`) : null)),
    h('div', { class: 'pl-acts' }, pSearchSlot(),
      h('button', { type: 'button', class: `btn${fav ? ' on' : ''}`, onclick: () => { tToggleFav(sp, p.pid); render(); } }, fav ? '★ Starred' : '☆ Star'),
      h('button', { type: 'button', class: 'btn', onclick: () => { tCmpAdd(sp, p.pid); go('compare'); } }, 'Compare'),
      nx ? h('button', { type: 'button', class: 'btn pri', onclick: () => { if (!vInSlip(slipItem.id)) vSlipAdd(slipItem); else vSlipOpen(); render(); } }, vInSlip(slipItem.id) ? '✓ In bet slip' : '+ Bet slip') : null));
  const chips = h('div', { class: 'chips-row' }, ...stats.map(([k]) => pChip(vStatLbl(sp, k), k === stat, () => { S.plStat[`${sp}|${p.pos}`] = k; render(); })));
  // chart
  const max = Math.max(line, ...vals, 1);
  const lineIn = h('input', { type: 'number', step: '0.5', min: '0', class: 'pl-line', value: String(line), 'aria-label': 'Line',
    onchange: (e) => { const v = Number(e.target.value); if (!Number.isNaN(v)) { S.plLine[lk] = v; render(); } } });
  const bars = h('div', { class: 'pl-bars', style: `--line:${(line / max) * 100}%` },
    h('i', { class: 'pl-lineh', title: `Line ${show(line)}` }),
    ...seasonLogs.map((r, i) => { const v = vals[i], up = v > line;
      return h('div', { class: 'pl-b', title: `${isBB(sp) ? r.date : `Week ${r.week}`} vs ${r.opp}: ${show(v)} ${lbl.toLowerCase()}` },
        h('div', { class: 'pl-bv' }, h('span', null, show(v)), h('i', { class: up ? 'g' : v === line ? 'm' : 'r', style: `height:${Math.max(2, (v / max) * 100)}%` })),
        h('small', null, isBB(sp) ? String(r.date || '').slice(5).replace('-', '/') : `W${r.week}`, h('br'), r.opp)); }));
  const byes = sp === 'nfl' ? (() => { const wk = new Set(seasonLogs.map((r) => r.week)); const teamWeeks = new Set(DATA.team_games.filter((x) => x.season === S.season && x.team === p.team).map((x) => x.week)); const mx = Math.max(0, ...teamWeeks); const out = []; for (let w = 1; w <= mx; w += 1) if (!teamWeeks.has(w)) out.push(w); return out.filter((w) => !wk.has(w)); })() : [];
  const chartCard = h('div', { class: 'card pl-chart' },
    h('div', { class: 'pl-ch-hd' }, h('h2', null, `${lbl}, every game this season`), h('label', { class: 'pl-lab' }, 'Line', lineIn, h('small', null, S.plLine[lk] != null ? h('button', { type: 'button', class: 'linkish', onclick: () => { delete S.plLine[lk]; render(); } }, 'reset') : 'example line'))),
    h('div', { class: 'pl-tiles' },
      h('div', null, h('b', { class: hc(hs) }, `${hs.h} / ${hs.n}`), h('small', null, `Season over ${show(line)}`)),
      h('div', null, h('b', { class: hc(h10) }, `${h10.h} / ${h10.n}`), h('small', null, 'Last 10')),
      h('div', null, h('b', { class: hc(h5) }, `${h5.h} / ${h5.n}`), h('small', null, 'Last 5')),
      h('div', null, h('b', null, pr && nx ? show(pr.proj) : '—'), h('small', null, nx ? `Projection vs ${nx.opp}` : 'Projection'))),
    vals.length ? bars : h('p', { class: 'empty' }, 'No games this season yet.'),
    h('p', { class: 'note' }, `Green = over the line, red = under.${byes.length ? ` Bye in Week ${byes.join(', ')}.` : ''}`));
  // game log (under the chart)
  const cols = tStats(sp, p.pos).map((x) => x[0]).filter((k) => vFant(k)).slice(0, 8);
  if (!cols.includes(stat)) cols.unshift(stat);
  const glRows = seasonLogs.slice().reverse();
  const glCard = h('div', { class: 'card pl-log' }, h('div', { class: 'bar' }, h('h2', null, 'Game Log'),
    h('button', { type: 'button', class: 'btn', onclick: () => (sp === 'nfl' ? tOpenPlayer(sp, p.pid, stat) : openLog(sp, p.pid)) }, sp === 'nfl' ? 'Full prop card' : 'Full game log')),
  h('div', { class: 'tblwrap' }, h('table', { class: 'dvp' },
    h('thead', null, h('tr', null, h('th', { class: 'l' }, isBB(sp) ? 'Date' : 'Wk'), h('th', { class: 'l' }, 'Opp'), h('th', null, 'Opp Rk'), ...cols.map((k) => h('th', { class: k === stat ? 'pl-on' : null }, vStatLbl(sp, k))))),
    h('tbody', null, glRows.map((r) => { const d = tDv(sp, r.opp, p.pos, stat), g = plGame(sp, p, r), home = r.home != null ? r.home === 1 || r.home === true : g ? g.home_team === p.team : null;
      return h('tr', null, h('td', { class: 'l' }, isBB(sp) ? String(r.date || '').slice(5) : String(r.week)),
        h('td', { class: 'l' }, home === false ? '@ ' : home ? 'vs ' : '', vTeamLink(sp, r.opp)),
        h('td', null, d ? vRk(d.rank, d.n) : '—'),
        ...cols.map((k) => { const v = tVal(r, k); return h('td', { class: k === stat ? (v > line ? 'g pl-on' : v < line ? 'r pl-on' : 'pl-on') : null }, show(v)); })); })))));
  // right column
  const d = opp ? tDv(sp, opp, p.pos, stat) : null, sim = opp ? tVsSimilar(sp, p, stat, opp) : null;
  const q = d ? (d.rank - 1) / Math.max(1, d.n - 1) : null;
  const row = (k, v) => h('div', { class: 'pl-kv' }, h('span', null, k), h('b', null, v));
  const mCard = h('div', { class: 'card pl-side' }, h('h2', null, 'This matchup'),
    opp ? h('div', { class: 'pl-kv' }, h('span', null, `${opp} vs ${p.pos}s`), d ? h('span', { class: `pl-pill ${q >= 0.75 ? 'g' : q <= 0.25 ? 'r' : ''}` }, `${ordinal(d.rank)} · ${q >= 0.75 ? 'EASY' : q <= 0.25 ? 'TOUGH' : 'AVERAGE'}`) : h('b', null, '—')) : h('p', { class: 'note' }, 'No game scheduled.'),
    opp ? row('vs similar defenses', sim ? show(sim.avg) : '—') : null,
    row('Season avg', show(mean(vals))), row('Last 5 avg', show(mean(vals.slice(-5)))), row('Median', show(median(vals))));
  const split = (f) => { const a = seasonLogs.filter(f).map((r) => tVal(r, stat) ?? 0); return a.length ? { v: show(mean(a)), n: a.length } : { v: '—', n: 0 }; };
  const gi = (r) => { const g = plGame(sp, p, r); if (!g) return {}; const home = g.home_team === p.team, s = Number(g.spread_line); return { home, fav: Number.isFinite(s) && s !== 0 ? (home ? s > 0 : s < 0) : null }; };
  const sp1 = [['Home', (r) => gi(r).home === true], ['Away', (r) => gi(r).home === false], ['As favorite', (r) => gi(r).fav === true], ['As underdog', (r) => gi(r).fav === false]].map(([k, f]) => [k, split(f)]);
  const sCard = h('div', { class: 'card pl-side' }, h('h2', null, 'Splits'),
    h('div', { class: 'pl-splits' }, ...sp1.map(([k, x]) => h('div', null, h('b', null, x.v), h('small', null, `${k}${x.n ? ` · ${x.n} g` : ''}`)))));
  const role = (() => {
    const avg = (k) => mean(seasonLogs.map((r) => tVal(r, k) ?? 0));
    const big = line > 0 ? vals.filter((v) => v >= line * 1.5).length : 0;
    let t;
    if (isBB(sp)) t = `${show(avg('min'))} minutes a game this season${seasonLogs.some((r) => r.starter != null) ? `, ${seasonLogs.filter((r) => r.starter === 1 || r.starter === true).length} starts` : ''}.`;
    else if (p.pos === 'QB') t = `${show(avg('attempts'))} pass attempts and ${show(avg('carries'))} carries a game this season.`;
    else if (p.pos === 'RB') t = `${show(avg('carries'))} carries and ${show(avg('targets'))} targets a game this season.`;
    else if (p.pos === 'K') t = `${show(avg('fg_att'))} field goal tries a game this season.`;
    else t = `${show(avg('targets'))} targets a game this season${seasonLogs[0] && seasonLogs[0].target_share != null ? ` (${show(avg('target_share'))}% share)` : ''}.`;
    return `${t} ${big} game${big === 1 ? '' : 's'} of ${show(Math.round(line * 1.5 * 10) / 10)}+ ${lbl.toLowerCase()}.`;
  })();
  const rCard = h('div', { class: 'card pl-side' }, h('h2', null, 'Role'), h('p', { class: 'pl-role' }, role));
  vTitle(p.name);
  const more = h('div', { class: 'card pl-side pl-more' }, h('h2', null, 'More'),
    P_MORE.filter(([l]) => l !== 'Shot Zones' || sp === 'nba').filter(([l]) => l !== 'Games Without' || !p.old)
      .map(([l, sel]) => h('button', { type: 'button', class: 'pl-more-b', onclick: () => pFullOpen(sel) }, h('span', null, l), h('span', { 'aria-hidden': 'true' }, '→'))));
  tRC(root, h('div', { class: 'stack pl' }, pViewSw(false), head, chips,
    h('div', { class: 'pl-grid' }, h('div', { class: 'stack' }, chartCard, glCard), h('div', { class: 'stack' }, more, mCard, sCard, rCard))));
};

// ================================================================= TEAMS (defense vs position, records, offense, injuries)
S.dvWin = S.dvWin || 'season';
function pTeamTabs(cur) {
  const tabs = [['dvp', 'Defense vs Position', () => go('stats/dvp')], ['betting', 'Betting records', () => { S.tView = 'betting'; go('stats/teams'); render(); }],
    ['offense', 'Offense', () => { S.tView = 'offense'; go('stats/teams'); render(); }], ['injuries', 'Injuries', () => go('injuries')]];
  return h('div', { class: 'seg' }, ...tabs.map(([k, l, f]) => h('button', { type: 'button', 'aria-pressed': String(k === cur), onclick: f }, l)));
}
function pTeams() {
  const sec = document.querySelector('section[data-view="stats"]'), sub = S.statsSub;
  sec.querySelector('.st-bar').hidden = sub !== 'players';
  if (sub === 'players') { pgHead(sec.querySelector('.st-head'), `Players · ${pWeekTxt('nfl')}`, 'Player stats'); return; }
  const cur = sub === 'dvp' ? 'dvp' : S.tView === 'defense' ? 'defense' : S.tView;
  const title = { dvp: 'Defense vs position', betting: 'Betting records', offense: 'Offense', defense: 'Defense' }[cur];
  pgHead(sec.querySelector('.st-head'), 'Teams', title, pTeamTabs(cur));
  if (sub !== 'dvp') return;
  const page = sec.querySelector('.page[data-page="matchups"]');
  let card = page.querySelector('.dvp-over');
  if (!card) {
    card = h('div', { class: 'card dvp-over' }, h('div', { class: 'bar' }, h('h2', { class: 'dvo-title' }), h('div', { class: 'dvo-win' })), h('div', { class: 'scroll' }, h('table', { class: 't-dvo' })));
    page.prepend(card);
  }
  const fp = fpKey(), win = S.dvWin;
  card.querySelector('.dvo-title').textContent = `${FMT_NAME[S.fmt]} points allowed per game, all 32 defenses`;
  tRC(card.querySelector('.dvo-win'), h('div', { class: 'seg' }, ...[['season', 'Season'], ['last3', 'Last 3']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(win === k), onclick: () => { S.dvWin = k; render(); } }, l))));
  const defs = [...new Set(DATA.matchups.map((r) => r.defense))].sort();
  const rows = defs.map((d) => { const o = { defense: d, next: (IDX.team.get(d) || {}).next_opp }; POS.forEach((p) => { const r = mrow(d, p, fp, win); if (r) { o[p] = r.per_game; o[`${p}_rk`] = r.rank; } }); return o; });
  heatmap(card.querySelector('.t-dvo'), 'dvo', rows, POS.map((p) => ({ k: p, label: p, title: `${p}s (${FMT_NAME[S.fmt]} pts)` })), {
    n: rows.length, sort: { k: 'defense', dir: 'asc' }, next: (r) => (r.next && r.next !== 'BYE' ? `vs ${r.next}` : 'Bye'), nextLabel: S.upWeek ? `Wk ${S.upWeek}` : 'Next',
    selected: (r) => r.defense === S.mDef,
    onClick: (r, k) => { S.mDef = r.defense; if (k !== 'K' || true) S.mPos = k; render(); const t = page.querySelector('.t-match'); if (t) t.closest('.joined').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  });
  const h2 = page.querySelector('.t-match').closest('.card').querySelector('h2');
  if (h2) h2.textContent = `${S.mPos} stat breakdown: what each defense allows per game`;
}
function pInjHead() {
  const sec = document.querySelector('section[data-view="injuries"]');
  if (S.sport === 'nfl') pgHead(sec.querySelector('.pg-head'), 'Teams', 'Injuries', pTeamTabs('injuries'));
  else pgHead(sec.querySelector('.pg-head'), P_SPN[S.sport], 'Injuries');
}

// ================================================================= TRENDS chip row
function pTrends() {
  const sec = document.querySelector('section[data-view="trends"]');
  pgHead(sec.querySelector('.tr-phead'), `Trends · ${pWeekTxt(S.sport)}`, 'Streaks this week');
  const T = S.tr, nba = S.sport === 'nba' || S.sport === 'cbb', cfb = S.sport === 'cfb';
  const list = (nba ? NBA_STATS : cfb ? CFB_STATS : TR_STATS);
  const on = (k) => T.stats && T.stats.includes(k);
  const tog = (k) => { const cur = T.stats ? T.stats.slice() : []; const i = cur.indexOf(k); if (i >= 0) cur.splice(i, 1); else cur.push(k); T.stats = cur.length ? cur : null; S.trShown = 40; trSave(); render(); };
  const anyBook = (trData().items || []).some((t) => t.real);
  tRC(sec.querySelector('.tr-chiprow'), h('span', { class: 'lbl2' }, 'Window'),
    ...trWins().filter(([k]) => k !== 'h2h' && k !== 'prev').map(([k]) => pChip(k === 'cur' ? 'Season' : trWinLabel(k), T.win === k, () => { T.win = k; S.trShown = 40; trSave(); render(); })), pSep(),
    h('span', { class: 'lbl2' }, 'Stat'), ...list.slice(0, 4).map((s) => pChip(s.label, on(s.k), () => tog(s.k))),
    pChip(`+ more${$('.tr-fcount').textContent ? ` (${$('.tr-fcount').textContent})` : ''}`, S.trOpen, () => { S.trOpen = !S.trOpen; render(); }),
    h('label', { class: 'sortlbl' }, 'Sort: ', h('select', { class: 'sortsel', onchange: (e) => { T.sort = e.target.value; S.trShown = 40; trSave(); render(); } },
      h('option', { value: 'hit', selected: T.sort !== 'edge' }, 'Hit rate ↓'), anyBook ? h('option', { value: 'edge', selected: T.sort === 'edge' }, 'Edge ↓') : null)));
}

// ---------------------------------------------------------------- after every render
const _pAfter = afterRender;
// eslint-disable-next-line no-func-assign
afterRender = function () {
  _pAfter();
  try {
    if (S.view === 'home') renderToday();
    else if (S.view === 'screener' && S.ppMode === 'table') ppModeSync();
    else if (S.view === 'stats') pTeams();
    else if (S.view === 'injuries') pInjHead();
    else if (S.view === 'trends') pTrends();
    if (typeof pFantasy === 'function' && S.view === 'fantasy') pFantasy();
  } catch (e) { console.error(e); }
  _pAfter();
};
if (location.hash.slice(1).split('/')[0] === 'player' || !location.hash || location.hash === '#home') { try { render(); } catch (e) { /* data not loaded yet */ } }

// ================================================================= FANTASY page header (NBA; NFL builds its own in nflleague.js)
function pFantasy() {
  if (S.sport !== 'nba') return;
  const L = NBA.lg, head = $('.nba-phead');
  if (!L || L.state !== 'ok') { pgHead(head, 'Fantasy', 'NBA Fantasy', $('.nf-fmt')); return; }
  const t = L.teams.find((x) => x.team_id === S.lgMe) || {};
  pgHead(head, `Fantasy · ${L.info.name || 'My League'}`, t.name || 'My Team', $('.lg-me'), $('.nf-fmt'));
}
