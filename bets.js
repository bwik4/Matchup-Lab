/*
 * Matchup Lab - My Bets (bet tracker)
 * ===================================
 * Sportsbooks (DraftKings, FanDuel, etc.) have no public API for personal bet history, so bets are added here:
 *   - "Save to My Bets" in the bet slip (legs, parlay odds and stake carry over), or
 *   - the "Add a bet" form (anything: props, spreads, totals, parlays, futures).
 * Player props and game totals saved from Matchup Lab grade themselves from the box scores once the game is in the data.
 * Everything else is graded with the Win / Loss / Push buttons.
 * Saved in this browser (localStorage "ml-bets"). Export / Import moves them between devices, and
 * "GitHub backup" can keep a copy in a private repo using the same token as Edit mode.
 */
'use strict';
V_PAGES.push('bets'); NEW_VIEWS.push('bets'); ['nba', 'cfb', 'cbb'].forEach((sp) => SPORT_VIEWS[sp].push('bets'));
const B_KEY = 'ml-bets';
const B_BOOKS = ['DraftKings', 'FanDuel', 'BetMGM', 'Caesars', 'ESPN Bet', 'Fanatics', 'bet365', 'Hard Rock', 'PrizePicks', 'Underdog', 'Kalshi', 'Other'];
const B_TYPES = [['prop', 'Player prop'], ['spread', 'Spread'], ['total', 'Total'], ['ml', 'Moneyline'], ['parlay', 'Parlay'], ['future', 'Future'], ['other', 'Other']];
const bAll = () => tStore.get(B_KEY, []);
const bSave = (a) => { tStore.set(B_KEY, a); };
const bUnit = () => Number(tStore.get('ml-bets-unit', 10)) || 10;
const bAm = (dec) => (dec >= 2 ? `+${Math.round((dec - 1) * 100)}` : `${Math.round(-100 / (dec - 1))}`);
const bOdds = (o) => (o == null || o === '' ? '—' : Number(o) > 0 ? `+${o}` : String(o));
const bToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const bId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// profit in dollars for a settled bet
function bProfit(b) {
  const st = Number(b.stake) || 0;
  if (b.status === 'win') return st * (vDec(Number(b.odds) || -110) - 1);
  if (b.status === 'loss') return -st;
  return 0;
}
const bMoney = (v) => `${v < 0 ? '−' : v > 0 ? '+' : ''}$${Math.abs(v).toFixed(2)}`;

// ---------------------------------------------------------------- slip -> bet
// called from the bet slip: every leg keeps what it needs to grade itself
function bFromSlip(stake) {
  const s = vSlip(); if (!s.length) return;
  const dec = s.reduce((a, x) => a * vDec(Number(x.odds) || -110), 1);
  const bet = {
    id: bId(), date: bToday(), ts: Date.now(), sp: s[0].sp || S.sport,
    type: s.length > 1 ? 'parlay' : bLegType(s[0]),
    label: s.length > 1 ? `${s.length}-Leg Parlay` : s[0].label,
    legs: s.map((x) => ({ ...x, res: null })), odds: Number(bAm(dec)), stake: Number(stake) || bUnit(), book: tStore.get('ml-bets-book', ''), status: 'open', note: '',
  };
  const a = bAll(); a.unshift(bet); bSave(a);
  vToast('Saved to My Bets');
}
function bLegType(x) { return String(x.id || '').split('|')[1] === 'tot' ? 'total' : 'prop'; }
// stamp each slip item with how many games the player had when it was added (the next one is the bet's game)
function bStamp(item) {
  const [sp, a, b] = String(item.id).split('|');
  const out = { ...item, ts: Date.now() };
  if (a === 'tot') { out.gid = b; return out; }
  if (tReady(sp)) { const p = tUni(sp).byPid.get(String(a)); if (p) out.n0 = p.logs.length; }
  return out;
}

// ---------------------------------------------------------------- auto-grading from box scores
// returns 'win' | 'loss' | 'push' | null (not played yet / can't tell)
function bGradeLeg(x) {
  const [sp, a, k, side0] = String(x.id || '').split('|');
  if (!sp || !V_SP.includes(sp) || !tReady(sp)) return null;
  const m = String(x.label || '').match(/\b(Over|Under)\s+([\d.]+)/i);
  if (a === 'tot') {
    const g = vGames(sp).find((r) => String(r.game_id) === String(k));
    if (!g || !vFinal(sp, g) || !m) return null;
    const tot = Number(g.away_score) + Number(g.home_score), line = Number(m[2]);
    if (tot === line) return 'push';
    return (tot > line) === (m[1].toLowerCase() === 'over') ? 'win' : 'loss';
  }
  if (!m || x.n0 == null) return null;
  const p = tUni(sp).byPid.get(String(a)); if (!p || p.logs.length <= x.n0) return null;
  const v = tVal(p.logs[x.n0], k), line = Number(m[2]), over = (side0 || m[1]).toLowerCase() === 'over';
  if (v == null) return null;
  if (v === line) return 'push';
  return (v > line) === over ? 'win' : 'loss';
}
function bAutoGrade() {
  const a = bAll(); let changed = false;
  const need = new Set();
  a.forEach((b) => {
    if (b.status !== 'open' || !b.legs || !b.legs.length) return;
    b.legs.forEach((x) => { if (!x.res) { const sp = String(x.id || '').split('|')[0]; if (V_SP.includes(sp)) need.add(sp); } });
  });
  need.forEach((sp) => { if (!tReady(sp)) tEnsure(sp); });
  a.forEach((b) => {
    if (b.status !== 'open' || !b.legs || !b.legs.length) return;
    b.legs.forEach((x) => { if (!x.res) { const r = bGradeLeg(x); if (r) { x.res = r; changed = true; } } });
    if (b.legs.some((x) => x.res === 'loss')) { b.status = 'loss'; b.auto = true; changed = true; return; }
    if (b.legs.every((x) => x.res)) {
      const live = b.legs.filter((x) => x.res !== 'push');
      if (!live.length) b.status = 'push';
      else { b.status = 'win'; if (live.length < b.legs.length) b.odds = Number(bAm(live.reduce((s, x) => s * vDec(Number(x.odds) || -110), 1))); }
      b.auto = true; changed = true;
    }
  });
  if (changed) bSave(a);
}

// ---------------------------------------------------------------- page
S.bTab = S.bTab || 'open';
S.bAdd = S.bAdd || false;
VX.bets = function () {
  const root = vRoot(); if (!root) return;
  vTitle('My Bets');
  bAutoGrade();
  const all = bAll();
  const done = all.filter((b) => b.status !== 'open'), open = all.filter((b) => b.status === 'open');
  const w = done.filter((b) => b.status === 'win').length, l = done.filter((b) => b.status === 'loss').length, p = done.filter((b) => b.status === 'push').length;
  const risked = done.reduce((s, b) => s + (b.status === 'push' ? 0 : Number(b.stake) || 0), 0);
  const profit = done.reduce((s, b) => s + bProfit(b), 0);
  const u = bUnit();
  const decs = all.map((b) => Number(b.odds)).filter((o) => o && Math.abs(o) >= 100).map(vDec);
  const avgDec = decs.length ? decs.reduce((a, b) => a + b, 0) / decs.length : null;
  const kpi = (v, k, cls, sub) => h('div', { class: 'bt-kpi' }, h('b', { class: cls || null }, v), h('span', null, k), sub ? h('small', null, sub) : null);
  const head = h('div', { class: 'pg-head' }, h('div', null, h('p', { class: 'pg-kick' }, 'My Bets'), h('h1', null, 'Bet tracker')),
    h('div', { class: 'bt-hright' }, h('p', { class: 'pg-desc' }, 'Your weekly bet log, built in. Bet slip picks save here, props and totals grade themselves from box scores, and notes sit next to each bet.'),
      h('div', { class: 'bt-actions' }, h('button', { type: 'button', class: 'btn pri', onclick: () => { S.bAdd = !S.bAdd; render(); } }, S.bAdd ? 'Close' : '+ Add a bet'),
        h('button', { type: 'button', class: 'btn', onclick: vSlipOpen }, 'Open bet slip'))));
  const kpis = h('div', { class: 'bt-kpis' },
    kpi(`${w}-${l}${p ? `-${p}` : ''}`, 'Record'),
    kpi(`${profit >= 0 ? '+' : '−'}${Math.abs(profit / u).toFixed(1)}u`, 'Units', profit > 0 ? 'g' : profit < 0 ? 'r' : '', `${bMoney(profit)} · 1u = $${u}`),
    kpi(risked ? `${profit >= 0 ? '+' : ''}${((profit / risked) * 100).toFixed(1)}%` : '—', 'ROI', profit > 0 ? 'g' : profit < 0 ? 'r' : ''),
    kpi(String(open.length), 'Open bets', '', `$${open.reduce((s, b) => s + (Number(b.stake) || 0), 0).toFixed(0)} at risk`),
    kpi(avgDec ? bAm(avgDec) : '—', 'Avg odds'));
  const left = h('div', { class: 'stack' },
    S.bAdd ? bForm() : null,
    h('h2', { class: 'bt-h' }, 'Open'),
    open.length ? h('div', { class: 'bt-list' }, open.map(bRow)) : h('div', { class: 'bt-empty' }, 'No open bets. Add one with "+ Add a bet" or save your bet slip.'),
    h('h2', { class: 'bt-h' }, 'Settled'),
    done.length ? h('div', { class: 'bt-list' }, done.map(bRow)) : h('div', { class: 'bt-empty' }, 'Nothing settled yet.'));
  const right = h('div', { class: 'stack' }, bBreakdown(done), bNotes(), bTools());
  tRC(root, h('div', { class: 'stack bt' }, head, kpis, h('div', { class: 'bt-grid' }, left, right)));
};

function bRow(b) {
  const set = (patch) => { const a = bAll(); const j = a.findIndex((x) => x.id === b.id); if (j < 0) return; Object.assign(a[j], patch, { ts2: Date.now() }); bSave(a); render(); };
  const del = h('button', { type: 'button', class: 'bt-x', title: 'Delete bet', onclick: () => { if (!window.confirm('Delete this bet?')) return; const a = bAll(); a.splice(a.findIndex((x) => x.id === b.id), 1); bSave(a); render(); } }, '✕');
  const st = b.status, legs = b.legs || [];
  const legTxt = legs.length > 1 ? h('div', { class: 'bt-legs' }, legs.map((x) => h('span', null, h('i', { class: `bt-dot ${x.res || ''}`, title: x.res || 'pending' }), x.label)))
    : h('span', { class: 'muted' }, legs[0] && legs[0].sub ? legs[0].sub : b.note || '');
  if (st === 'open') {
    return h('div', { class: 'bt-row open' },
      h('div', { class: 'bt-main' }, h('b', null, b.label), h('small', null, [(b.sp || '').toUpperCase(), (B_TYPES.find((t) => t[0] === b.type) || [0, ''])[1], b.book, b.date].filter(Boolean).join(' · '))),
      h('div', { class: 'bt-ctx' }, legTxt),
      h('b', { class: 'bt-odds' }, bOdds(b.odds)),
      h('b', { class: 'bt-stake' }, `$${Number(b.stake || 0).toFixed(0)}`, h('small', null, ` to win $${(Number(b.stake || 0) * (vDec(Number(b.odds) || -110) - 1)).toFixed(2)}`)),
      h('div', { class: 'bt-grade' },
        h('button', { type: 'button', class: 'g', onclick: () => set({ status: 'win', auto: false }) }, 'Win'),
        h('button', { type: 'button', class: 'r', onclick: () => set({ status: 'loss', auto: false }) }, 'Loss'),
        h('button', { type: 'button', onclick: () => set({ status: 'push', auto: false }) }, 'Push'), del),
      h('input', { class: 'bt-note', type: 'text', value: b.note || '', placeholder: 'Add a note…', 'aria-label': 'Note', onchange: (e) => set({ note: e.target.value }) }));
  }
  const pr = bProfit(b), uu = pr / bUnit();
  return h('div', { class: 'bt-row done' },
    h('span', { class: 'bt-date' }, String(b.date || '').slice(5).replace('-', '/')),
    h('div', { class: 'bt-main' }, h('b', null, b.label), b.note ? h('small', null, b.note) : legs.length > 1 ? legTxt : null),
    h('span', { class: 'bt-odds muted' }, bOdds(b.odds)),
    h('span', { class: `bt-pill ${st}` }, st.toUpperCase()),
    h('b', { class: `bt-u ${pr > 0 ? 'g' : pr < 0 ? 'r' : ''}` }, pr ? `${uu > 0 ? '+' : '−'}${Math.abs(uu).toFixed(1)}u` : '0'),
    h('div', { class: 'bt-grade' }, h('button', { type: 'button', class: 'linkish', title: 'Move back to open', onclick: () => set({ status: 'open', auto: false, legs: legs.map((x) => ({ ...x, res: null })) }) }, 'Undo'), del));
}

// weekly notes: teams / players you're watching
const bNotesAll = () => tStore.get('ml-bet-notes', []);
function bNotes() {
  const notes = bNotesAll();
  const form = S.bNote ? (() => {
    const t = h('input', { type: 'text', placeholder: 'Game or player (e.g. Rams vs Chiefs)', class: 'bt-ni' });
    const b = h('textarea', { rows: 3, placeholder: 'What you noticed…', class: 'bt-ni' });
    return h('div', { class: 'bt-nform' }, t, b, h('div', { class: 'bt-actions' },
      h('button', { type: 'button', class: 'btn pri', onclick: () => { if (!t.value.trim() && !b.value.trim()) return; const a = bNotesAll(); a.unshift({ id: bId(), date: bToday(), title: t.value.trim(), body: b.value.trim() }); tStore.set('ml-bet-notes', a); S.bNote = false; render(); } }, 'Save note'),
      h('button', { type: 'button', class: 'btn', onclick: () => { S.bNote = false; render(); } }, 'Cancel')));
  })() : null;
  return h('div', { class: 'card' }, h('h2', null, 'Weekly notes'),
    h('div', { class: 'bt-notes' }, notes.map((n) => h('div', { class: 'bt-n' },
      h('div', { class: 'bt-nhd' }, h('b', null, n.title || 'Note'), h('button', { type: 'button', class: 'bt-x', title: 'Delete note', onclick: () => { tStore.set('ml-bet-notes', bNotesAll().filter((x) => x.id !== n.id)); render(); } }, '✕')),
      n.body ? h('p', null, n.body) : null, h('small', null, n.date)))),
    form || h('button', { type: 'button', class: 'bt-addnote', onclick: () => { S.bNote = true; render(); } }, '+ Add a note to a game or player'));
}

function bForm() {
  const f = { date: bToday(), sp: S.sport, type: 'prop', label: '', odds: -110, stake: bUnit(), book: tStore.get('ml-bets-book', ''), legs: 1 };
  const inp = (k, attrs) => h('input', { ...attrs, value: f[k], oninput: (e) => { f[k] = e.target.value; upd(); } });
  const sel = (k, opts) => h('select', { onchange: (e) => { f[k] = e.target.value; upd(); } }, opts.map(([v, t]) => h('option', { value: v, selected: String(f[k]) === String(v) }, t)));
  const pay = h('small', { class: 'muted' });
  function upd() { const o = Number(f.odds), st = Number(f.stake); pay.textContent = o && Math.abs(o) >= 100 && st ? `To win $${(st * (vDec(o) - 1)).toFixed(2)}` : 'Odds like -110 or +250'; }
  upd();
  const lbl = (t, el) => h('label', { class: 'bt-f' }, h('span', null, t), el);
  return h('div', { class: 'card bt-form' }, h('h2', null, 'Add a Bet'),
    h('div', { class: 'bt-fgrid' },
      lbl('Bet', inp('label', { type: 'text', placeholder: 'e.g. Puka Nacua Over 85.5 Rec Yds, or Bills -3', class: 'bt-wide' })),
      lbl('Type', sel('type', B_TYPES)),
      lbl('Sport', sel('sp', [['nfl', 'NFL'], ['nba', 'NBA'], ['cfb', 'CFB'], ['cbb', 'CBB'], ['other', 'Other']])),
      lbl('Odds', inp('odds', { type: 'number', step: '5' })),
      lbl('Stake ($)', inp('stake', { type: 'number', step: '1', min: '0' })),
      lbl('Book', sel('book', [['', '—'], ...B_BOOKS.map((x) => [x, x])])),
      lbl('Date placed', inp('date', { type: 'date' }))),
    h('div', { class: 'bt-fbar' }, pay,
      h('button', { type: 'button', class: 'bt-primary', onclick: () => {
        const o = Number(f.odds);
        if (!String(f.label).trim()) { vToast('Type what the bet was first'); return; }
        if (!o || Math.abs(o) < 100) { vToast('Odds should look like -110 or +150'); return; }
        tStore.set('ml-bets-book', f.book);
        const a = bAll();
        a.unshift({ id: bId(), date: f.date, ts: Date.now(), sp: f.sp, type: f.type, label: String(f.label).trim(), legs: [], odds: o, stake: Number(f.stake) || 0, book: f.book, status: 'open', note: '' });
        bSave(a); S.bAdd = false; S.bTab = 'open'; render(); vToast('Bet added');
      } }, 'Save Bet')));
}

S.bBy = S.bBy || 'type';
function bBreakdown(done) {
  const tName = (k) => (B_TYPES.find((t) => t[0] === k) || [0, 'Other'])[1];
  const by = { type: [(b) => b.type || 'other', tName], sport: [(b) => (b.sp || 'other').toUpperCase(), (k) => k], book: [(b) => b.book || 'No book', (k) => k] }[S.bBy];
  const m = new Map();
  done.forEach((b) => { const k = by[0](b); if (!m.has(k)) m.set(k, []); m.get(k).push(b); });
  const rows = [...m.entries()].map(([k, a]) => ({ k, u: a.reduce((s, b) => s + bProfit(b), 0) / bUnit(), w: a.filter((b) => b.status === 'win').length, l: a.filter((b) => b.status === 'loss').length }))
    .sort((a, b) => b.u - a.u);
  const mx = Math.max(1, ...rows.map((r) => Math.abs(r.u)));
  return h('div', { class: 'card' }, h('h2', null, "What's working"),
    rows.length ? h('div', { class: 'bt-work' }, rows.map((r) => h('div', { class: 'bt-wrow', title: `${r.w}-${r.l}` }, h('span', null, by[1](r.k)),
      h('span', { class: 'bt-track' }, h('i', { class: r.u >= 0 ? 'g' : 'r', style: `width:${Math.max(4, (Math.abs(r.u) / mx) * 100)}%` })),
      h('b', { class: r.u > 0 ? 'g' : r.u < 0 ? 'r' : '' }, `${r.u >= 0 ? '+' : '−'}${Math.abs(r.u).toFixed(1)}u`))))
      : h('p', { class: 'note' }, 'Settle a few bets and this shows which kinds are making you money.'),
    h('div', { class: 'bt-by' }, h('small', null, 'Also by '), ...[['type', 'bet type'], ['sport', 'sport'], ['book', 'book']].map(([k, l]) => h('button', { type: 'button', class: `linkish${S.bBy === k ? ' on' : ''}`, onclick: () => { S.bBy = k; render(); } }, l))));
}

// ---------------------------------------------------------------- export / import / GitHub backup
function bTools() {
  const dl = (name, text, type) => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); };
  const csv = () => {
    const cols = ['date', 'sp', 'type', 'label', 'book', 'odds', 'stake', 'status', 'profit', 'note'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [cols.join(','), ...bAll().map((b) => cols.map((c) => esc(c === 'profit' ? bProfit(b).toFixed(2) : b[c])).join(','))].join('\n');
  };
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
    const fl = e.target.files[0]; if (!fl) return;
    try { const got = JSON.parse(await fl.text()); bMerge(Array.isArray(got) ? got : got.bets || []); vToast('Bets imported'); render(); } catch (er) { vToast('That file isn\'t a Matchup Lab bets backup'); }
  } });
  const unit = h('input', { type: 'number', min: '1', step: '1', value: bUnit(), class: 'num', 'aria-label': 'Unit size', onchange: (e) => { tStore.set('ml-bets-unit', Number(e.target.value) || 10); render(); } });
  const repo = tStore.get('ml-bets-repo', '');
  const hasTok = (() => { try { return !!localStorage.getItem('ml-gh-token'); } catch (e) { return false; } })();
  return h('div', { class: 'card bt-tools' }, h('h2', null, 'Backup & Settings'),
    h('div', { class: 'bt-trow' }, h('span', { class: 'lbl' }, 'Unit size $'), unit),
    h('div', { class: 'bt-trow' },
      h('button', { type: 'button', onclick: () => dl(`matchup-lab-bets-${bToday()}.json`, JSON.stringify(bAll(), null, 1), 'application/json') }, 'Export Backup'),
      h('button', { type: 'button', onclick: () => file.click() }, 'Import Backup'), file,
      h('button', { type: 'button', onclick: () => dl(`matchup-lab-bets-${bToday()}.csv`, csv(), 'text/csv') }, 'Download CSV')),
    h('p', { class: 'note' }, 'Bets live in this browser. Export on one device and Import on another, or use GitHub backup to keep phone and laptop in sync.'),
    h('details', { class: 'bt-gh' }, h('summary', null, 'GitHub backup (sync between devices)'),
      h('p', { class: 'note' }, 'Uses the same GitHub token as Edit mode. Use a PRIVATE repo (for example yourname/my-bets), since the Matchup Lab repo is public.'),
      h('div', { class: 'bt-trow' },
        h('input', { type: 'text', class: 'search', placeholder: 'owner/private-repo', value: repo, onchange: (e) => tStore.set('ml-bets-repo', e.target.value.trim()) }),
        h('button', { type: 'button', disabled: !hasTok, onclick: () => bGh('push') }, 'Back Up Now'),
        h('button', { type: 'button', disabled: !hasTok, onclick: () => bGh('pull') }, 'Pull & Merge')),
      hasTok ? null : h('p', { class: 'note' }, 'Add your GitHub token in Edit mode first.')));
}
function bMerge(got) {
  const a = bAll(), byId = new Map(a.map((b) => [b.id, b]));
  got.forEach((b) => { if (!b || !b.id) return; const cur = byId.get(b.id); if (!cur) { a.push(b); byId.set(b.id, b); } else if ((b.ts2 || 0) > (cur.ts2 || 0)) Object.assign(cur, b); });
  a.sort((x, y) => String(y.date).localeCompare(String(x.date)) || (y.ts || 0) - (x.ts || 0));
  bSave(a);
}
async function bGh(dir) {
  let tok = ''; try { tok = localStorage.getItem('ml-gh-token') || ''; } catch (e) { /* */ }
  const repo = tStore.get('ml-bets-repo', '');
  if (!tok || !/^[\w.-]+\/[\w.-]+$/.test(repo)) { vToast('Enter owner/repo first'); return; }
  const url = `https://api.github.com/repos/${repo}/contents/bets.json`;
  const hd = { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' };
  try {
    const r = await fetch(url, { headers: hd });
    const cur = r.ok ? await r.json() : null;
    const remote = cur ? JSON.parse(decodeURIComponent(escape(atob(cur.content.replace(/\n/g, ''))))) : [];
    bMerge(remote);
    if (dir === 'push') {
      const body = btoa(unescape(encodeURIComponent(JSON.stringify(bAll(), null, 1))));
      const p = await fetch(url, { method: 'PUT', headers: hd, body: JSON.stringify({ message: 'Update bets', content: body, ...(cur ? { sha: cur.sha } : {}) }) });
      if (!p.ok) throw new Error(String(p.status));
      vToast('Backed up to GitHub');
    } else vToast(cur ? 'Pulled from GitHub' : 'No backup there yet');
    render();
  } catch (e) { vToast('GitHub backup failed. Check the repo name and token.'); }
}
if (location.hash.slice(1).split('/')[0] === 'bets') applyRoute();
