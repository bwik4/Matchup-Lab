/*
 * Matchup Lab - Combine Players (all sports)
 * ==========================================
 * #combine : pick up to 8 players, pick a stat, and see their combined numbers:
 *   combined average / L10 / L5 / L3 / median / floor / ceiling, hit rate over your line,
 *   a combined game log, and each player's next opponent with its defense rank vs his position.
 * Loaded after views.js and uses the same helpers (h, $, show, mean, median, ordinal, badge,
 * tUni, tVal, tDv, tDvStat, tProject, tStats, vRk, vRoot, vPlayerLink, vSlipAdd ...).
 *
 * "Played together" = only games (same date in basketball, same week in football) where every
 * picked player has a box score line. "All games" adds up each player's own averages instead.
 *
 * Saved in this browser (localStorage):
 *   ml-combine   picked players per sport   { nba: [pid, ...], ... }
 */
'use strict';
const CB_MAX = 8;
NEW_VIEWS.push('combine');
['nba', 'cfb', 'cbb'].forEach((sp) => SPORT_VIEWS[sp].push('combine'));
SWITCH_VIEWS.push('combine');
S.cb = S.cb || { stat: {}, win: 'season', mode: 'together', line: {} };

const cbIds = (sp) => (tStore.get('ml-combine', {})[sp] || []).map(String);
function cbSet(sp, ids) { const all = tStore.get('ml-combine', {}); all[sp] = ids.slice(0, CB_MAX); tStore.set('ml-combine', all); }
function cbAdd(sp, pid) {
  const ids = cbIds(sp), id = String(pid);
  if (ids.includes(id)) return;
  if (ids.length >= CB_MAX) { vToast(`Up to ${CB_MAX} players. Remove one first.`); return; }
  cbSet(sp, [...ids, id]); delete S.cb.line[sp]; render();
}
function cbToggle(sp, pid) {
  const ids = cbIds(sp), id = String(pid);
  if (ids.includes(id)) cbSet(sp, ids.filter((x) => x !== id));
  else if (ids.length >= CB_MAX) { vToast(`Up to ${CB_MAX} players. Remove one first.`); return; }
  else cbSet(sp, [...ids, id]);
  delete S.cb.line[sp];
  render();
}
// stats you can combine: every stat any picked player has (basketball: the full list)
function cbStats(sp, ps) {
  if (isBB(sp)) return T_BB;
  const pos = [...new Set(ps.map((p) => p.pos))];
  const seen = new Map();
  (pos.length ? pos : T_POS[sp]).forEach((ps2) => tStats(sp, ps2).forEach(([k, l]) => { if (!seen.has(k)) seen.set(k, [k, l]); }));
  return [...seen.values()].filter(([k]) => k !== 'long_reception' && (sp === 'nfl' || k !== 'fp_ppr'));
}
// one game per date (basketball) or week (football), so players on different teams line up
const cbKey = (sp, r) => (isBB(sp) ? String(r.date) : `${r.season}-${String(r.week).padStart(2, '0')}`);
const cbLbl = (sp, r) => {
  if (!isBB(sp)) return `Wk ${r.week}`;
  const [y, m, d] = String(r.date).split('-').map(Number);
  return y ? new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric' }) : r.date;
};
const cbWin = { season: [null, 'Season'], l10: [10, 'L10'], l5: [5, 'L5'], l3: [3, 'L3'] };

VX.combine = function () {
  const sp = S.sport, root = vRoot(); if (!root) return;
  if (!tEnsure(sp)) { tLoading(root, sp); return; }
  const U = tUni(sp), ids = cbIds(sp).filter((id) => U.byPid.has(id)), ps = ids.map((id) => U.byPid.get(id));

  // ---- picker
  const opts = U.players.slice().sort((a, b) => a.name.localeCompare(b.name));
  const lab = (p) => `${p.name} (${p.pos}, ${p.team})`;
  const list = h('datalist', { id: 'cb-list' }, ...opts.filter((p) => !ids.includes(p.pid)).map((p) => h('option', { value: lab(p) })));
  const inp = h('input', { type: 'search', list: 'cb-list', class: 't-search t-wide', 'aria-label': 'Add a player', disabled: ids.length >= CB_MAX,
    placeholder: ids.length >= CB_MAX ? `${CB_MAX} players max` : `Add a player (${ids.length} of ${CB_MAX})…`,
    onchange: (e) => {
      const v = e.target.value.trim().toLowerCase(); if (!v) return;
      const hit = opts.find((p) => lab(p).toLowerCase() === v) || opts.find((p) => p.name.toLowerCase() === v) || opts.find((p) => p.name.toLowerCase().includes(v));
      e.target.value = ''; if (hit) cbAdd(sp, hit.pid);
    } });
  const stats = cbStats(sp, ps);
  let stat = S.cb.stat[sp];
  if (!stat || !stats.some((x) => x[0] === stat)) {
    const pos = [...new Set(ps.map((p) => p.pos))];
    stat = S.cb.stat[sp] = isBB(sp) ? 'pra' : pos.length === 1 ? T_MAIN[pos[0]] : sp === 'nfl' ? 'fp_ppr' : 'rush_rec_yds';
  }
  const statSel = h('select', { 'aria-label': 'Stat', onchange: (e) => { S.cb.stat[sp] = e.target.value; delete S.cb.line[sp]; render(); } }, ...stats.map(([k, l]) => h('option', { value: k, selected: k === stat }, l)));
  const winSeg = vSeg(Object.entries(cbWin).map(([k, [, l]]) => [k, l]), S.cb.win, (k) => { S.cb.win = k; render(); }, 'Games');
  const modeSeg = vSeg([['together', 'Played Together'], ['all', 'All Games']], S.cb.mode, (k) => { S.cb.mode = k; render(); }, 'Which games');
  const chips = h('div', { class: 't-chips' }, ...ps.map((p) => h('span', { class: 't-chip' }, badge(p.team, 'sm'), vPlayerLink(sp, p.pid, p.name), h('button', { type: 'button', title: 'Remove', onclick: () => cbToggle(sp, p.pid) }, '×'))));
  const head = [
    h('div', { class: 't-controls' }, inp, list, h('label', { class: 't-lab' }, 'Stat', statSel),
      ps.length ? h('button', { type: 'button', class: 'more', onclick: () => { cbSet(sp, []); delete S.cb.line[sp]; render(); } }, 'Clear') : null),
    h('div', { class: 't-controls' }, winSeg, modeSeg), chips];
  if (!ps.length) { tRC(root, ...head, h('p', { class: 'empty' }, `Add 1 to ${CB_MAX} ${T_SPNAME[sp]} players to see their combined stats.`)); return; }

  // ---- per-game values
  const statL = vStatLbl(sp, stat), n = cbWin[S.cb.win][0];
  const per = ps.map((p) => {
    const m = new Map();
    p.logs.forEach((r) => { const v = tVal(r, stat); if (v != null) m.set(cbKey(sp, r), { v, r }); });
    return m;
  });
  const keys = [...new Set(per.flatMap((m) => [...m.keys()]))].sort();
  const together = keys.filter((k) => per.every((m) => m.has(k)));
  const tg = n ? together.slice(-n) : together;
  const rows = tg.map((k) => { const parts = per.map((m) => m.get(k)); return { k, parts, total: parts.reduce((a, x) => a + x.v, 0), lbl: cbLbl(sp, parts[0].r) }; });
  const vals = rows.map((x) => x.total);
  // each player's own average over the window (all of his games)
  const own = ps.map((p, i) => { const v = [...per[i].values()].map((x) => x.v); const w = n ? v.slice(-n) : v; return { avg: mean(w), g: w.length }; });
  const sumAvg = own.every((x) => x.avg != null) ? own.reduce((a, x) => a + x.avg, 0) : null;
  const proj = ps.map((p) => tProject(sp, p, stat));
  const projSum = proj.every((x) => x && x.nx) ? proj.reduce((a, x) => a + x.proj, 0) : null;
  const useAll = S.cb.mode === 'all' || ps.length === 1;
  const avgShown = useAll ? sumAvg : mean(vals);
  // ---- line + hit rate (on games played together)
  const dflt = tHalf(median(vals.length ? vals : [sumAvg || 0]));
  const line = S.cb.line[sp] != null ? S.cb.line[sp] : dflt;
  const lineIn = h('input', { type: 'number', step: '0.5', value: line, class: 't-line', 'aria-label': 'Line', onchange: (e) => { const v = parseFloat(e.target.value); S.cb.line[sp] = Number.isNaN(v) ? null : v; render(); } });
  const over = vals.filter((v) => v > line).length, under = vals.filter((v) => v < line).length;
  const hitTxt = vals.length ? `${over}-${under}${vals.length - over - under ? `-${vals.length - over - under}` : ''}` : '—';
  const hitPct = vals.length ? Math.round((over / vals.length) * 100) : null;
  const names = ps.map((p) => p.name.split(' ').slice(-1)[0]).join(' + ');
  const slipBtn = h('button', { type: 'button', class: 'more', onclick: () => vSlipAdd({ id: `${sp}|cb|${ids.join(',')}|${stat}|${line}`, sp, label: `${names} Over ${show(line)} ${statL}`, sub: `Combined · ${ps.map((p) => p.team).filter((t, i, a) => a.indexOf(t) === i).join(' / ')}`, href: '#combine' }) }, '+ Bet Slip');

  const tile = (label, v, cls) => h('div', null, h('small', null, label), h('b', { class: cls || null }, v));
  const tiles = h('div', { class: 'vx-tiles wide' },
    tile(useAll ? `Sum Of Averages (${cbWin[S.cb.win][1]})` : `Combined Avg (${cbWin[S.cb.win][1]})`, show(avgShown)),
    projSum != null ? tile('Next Game Projection', show(projSum)) : null,
    tile('Median', show(median(vals))),
    tile('Floor / Ceiling', vals.length ? `${show(tQuant(vals, 0.2))} / ${show(tQuant(vals, 0.8))}` : '—'),
    tile(`Over ${show(line)}`, hitPct == null ? '—' : `${hitPct}% (${hitTxt})`, hitPct == null ? '' : hitPct >= 60 ? 'g' : hitPct <= 40 ? 'r' : ''),
    tile('Games Together', `${together.length}`));

  // ---- per player: averages + next opponent's defense rank vs his position
  const pRows = ps.map((p, i) => {
    const pr = proj[i], nx = pr && pr.nx, d = nx ? tDv(sp, nx.opp, p.pos, tDvStat(sp, p.pos, stat)) : null;
    const share = sumAvg ? Math.round((own[i].avg / sumAvg) * 100) : null;
    return h('tr', null,
      h('td', { class: 'l' }, h('span', { class: 'cb-pl' }, badge(p.team, 'sm'), vPlayerLink(sp, p.pid, p.name), h('small', { class: 'muted' }, ` ${p.pos}`))),
      h('td', null, String(own[i].g), p.missed ? h('small', { class: 'r' }, ` (missed L${p.missed})`) : null),
      h('td', null, show(own[i].avg)), h('td', null, pr ? show(pr.l5) : '—'), h('td', null, share == null ? '—' : `${share}%`),
      h('td', null, nx ? h('span', null, `${nx.home ? 'vs' : '@'} `, vTeamLink(sp, nx.opp)) : '—'),
      h('td', null, d ? h('span', null, vRk(d.rank, d.n), h('small', { class: 'muted' }, ` · ${show(d.pg)} allowed`)) : '—'),
      h('td', null, pr && nx ? show(pr.proj) : '—'));
  });
  const pTbl = h('table', { class: 'dvp' },
    h('thead', null, h('tr', null, ...['Player', 'Games', cbWin[S.cb.win][1] === 'Season' ? 'Avg' : `${cbWin[S.cb.win][1]} Avg`, 'L5', 'Share', 'Next', 'Def Rank vs Pos', 'Proj'].map((t, i) => h('th', { class: i ? null : 'l' }, t)))),
    h('tbody', null, ...pRows,
      h('tr', { class: 'cb-tot' }, h('td', { class: 'l' }, h('b', null, 'Combined')), h('td', null, ''), h('td', null, h('b', null, show(sumAvg))),
        h('td', null, h('b', null, proj.every((x) => x) ? show(proj.reduce((a, x) => a + x.l5, 0)) : '—')), h('td', null, ''), h('td', null, ''), h('td', null, ''),
        h('td', null, h('b', null, show(projSum))))));

  // ---- combined game log (newest first)
  const logTbl = rows.length ? h('table', { class: 'dvp' },
    h('thead', null, h('tr', null, h('th', { class: 'l' }, isBB(sp) ? 'Date' : 'Week'), ...ps.map((p) => h('th', null, p.name.split(' ').slice(-1)[0])), h('th', null, 'Total'), h('th', null, `O/U ${show(line)}`))),
    h('tbody', null, ...rows.slice().reverse().map((x) => h('tr', null,
      h('td', { class: 'l' }, x.lbl, h('small', { class: 'muted' }, ` ${x.parts.map((y) => y.r.opp).filter((t, i, a) => a.indexOf(t) === i).join('/')}`)),
      ...x.parts.map((y) => h('td', null, show(y.v))),
      h('td', null, h('b', null, show(x.total))),
      h('td', { class: x.total > line ? 'g' : x.total < line ? 'r' : '' }, x.total > line ? 'Over' : x.total < line ? 'Under' : 'Push'))))) : null;

  tRC(root, ...head,
    h('div', { class: 't-controls' }, h('label', { class: 't-lab' }, 'Line', lineIn), slipBtn),
    tiles,
    h('h3', { class: 't-h' }, `Players · ${statL}`),
    h('div', { class: 'scroll', style: 'max-height: none' }, pTbl),
    h('h3', { class: 't-h' }, `Combined Game Log${n ? ` · ${cbWin[S.cb.win][1]}` : ''}`),
    ps.length > 1 && !together.length ? h('p', { class: 'empty' }, 'These players have no games where they all played.') : logTbl ? h('div', { class: 'scroll' }, logTbl) : null,
    h('p', { class: 'note' }, `${useAll ? 'Sum of averages uses every game each player played.' : 'Combined avg and hit rate use only games where every player played.'} Def rank: 1st = toughest.${isBB(sp) ? '' : ' Week = same week, so players on different teams line up.'}`));
};

// ---------------------------------------------------------------- styles for this page
document.head.append(h('style', null, `
  .cb-pl { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  tr.cb-tot td { border-top: 2px solid var(--line); }
  .vx-tiles b.g { color: var(--ok); } .vx-tiles b.r { color: var(--bad); }
`));
// the router ran before this file loaded, so open #combine if that's the address
if (location.hash.slice(1).split('/')[0] === 'combine') applyRoute();
