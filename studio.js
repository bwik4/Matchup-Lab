/*
 * Matchup Lab - Mockup Studio
 * ===========================
 * A blank page plus a menu of pieces (basic shapes/text/tables and real Matchup Lab pieces) for sketching how a
 * page should look. Nothing here changes the real site. Mockups are saved in this browser (export/import as a file).
 *
 * "Grab from site": go to any page, click a box/table/anything, and it is copied (with its exact look) into the
 * library, so it can be dropped on the page, resized, retyped, recolored, or have parts removed.
 *
 * Grouping (like Canva): Shift-click or drag a box around pieces to pick several, then Group (Ctrl+G). A group
 * moves, resizes, copies and deletes as one. Double-click a piece in a group to change just that piece.
 */
V_PAGES.push('studio'); NEW_VIEWS.push('studio'); ['nba', 'cfb', 'cbb'].forEach((sp) => SPORT_VIEWS[sp].push('studio'));

const ST_KEY = 'ml-studio-v1';
const ST = (() => {
  let s = null; try { s = JSON.parse(localStorage.getItem(ST_KEY) || 'null'); } catch (e) { s = null; }
  s = s || {}; s.docs = s.docs || []; s.lib = s.lib || [];
  if (!s.docs.length) s.docs.push({ id: 'd' + Date.now(), name: 'Mockup 1', w: 1200, h: 1600, bg: '', items: [] });
  if (!s.docs.some((d) => d.id === s.cur)) s.cur = s.docs[0].id;
  s.zoom = s.zoom || 0.75; s.tab = s.tab || 'basic';
  return s;
})();
const stTmp = { sel: null, many: [], solo: false, inner: null, undo: [], redo: [], editing: false, clip: null };
const stDoc = () => ST.docs.find((d) => d.id === ST.cur);
const stUid = () => 'i' + Math.random().toString(36).slice(2, 9);
// ---- selection: one piece, several pieces (Shift-click / drag a box), or a whole group
function stSelItems() {
  const d = stDoc(); if (!d) return [];
  if (stTmp.solo && stTmp.sel) return d.items.filter((i) => i.id === stTmp.sel);
  const ids = new Set(stTmp.many.length ? stTmp.many : (stTmp.sel ? [stTmp.sel] : []));
  const gs = new Set(d.items.filter((i) => ids.has(i.id) && i.g).map((i) => i.g));
  return d.items.filter((i) => ids.has(i.id) || (i.g && gs.has(i.g)));
}
function stClearSel() { stTmp.sel = null; stTmp.many = []; stTmp.solo = false; stTmp.inner = null; }
function stSelect(ids) { stTmp.many = ids.length > 1 ? ids.slice() : []; stTmp.sel = ids[ids.length - 1] || null; stTmp.solo = false; stTmp.inner = null; }
function stBox(items) {
  const x = Math.min(...items.map((i) => i.x)), y = Math.min(...items.map((i) => i.y));
  return { x, y, w: Math.max(...items.map((i) => i.x + i.w)) - x, h: Math.max(...items.map((i) => i.y + i.h)) - y };
}
const stIsGroup = (items) => items.length > 1 && !!items[0].g && items.every((i) => i.g === items[0].g);
function stGroup() {
  const items = stSelItems(); if (items.length < 2) { vToast('Pick 2 or more pieces first (Shift-click them or drag a box around them).'); return; }
  if (stIsGroup(items)) return;
  stPush(); const g = 'g' + stUid(); items.forEach((i) => { i.g = g; }); stSelect(items.map((i) => i.id)); stSave(); stDraw(); vToast(`Grouped ${items.length} pieces`);
}
function stUngroup() {
  const items = stSelItems(); if (!items.some((i) => i.g)) return;
  stPush(); items.forEach((i) => { delete i.g; }); stSelect(items.map((i) => i.id)); stSave(); stDraw(); vToast('Ungrouped');
}
function stDelMany(items) { stPush(); const d = stDoc(), gone = new Set(items.map((i) => i.id)); d.items = d.items.filter((x) => !gone.has(x.id)); stClearSel(); stSave(); stDraw(); }
// copies keep their own groups (with new group ids) so a copied group is still a group
function stCopies(items, dx, dy) {
  const d = stDoc(), gmap = {}; let z = d.items.reduce((m, i) => Math.max(m, i.z || 0), 0);
  return items.slice().sort((a, b) => (a.z || 0) - (b.z || 0)).map((it) => {
    const c = JSON.parse(JSON.stringify(it)); c.id = stUid(); c.x += dx; c.y += dy; c.z = ++z;
    if (c.g) c.g = gmap[c.g] || (gmap[c.g] = 'g' + stUid());
    return c;
  });
}
function stAddMany(cs) { stPush(); stDoc().items.push(...cs); stSelect(cs.map((c) => c.id)); stSave(); stDraw(); }
function stAlign(items, how) {
  const b = stBox(items); stPush();
  items.forEach((i) => {
    if (how === 'left') i.x = b.x; if (how === 'right') i.x = b.x + b.w - i.w; if (how === 'center') i.x = Math.round(b.x + (b.w - i.w) / 2);
    if (how === 'top') i.y = b.y; if (how === 'bottom') i.y = b.y + b.h - i.h; if (how === 'middle') i.y = Math.round(b.y + (b.h - i.h) / 2);
  });
  stSave(); stDraw();
}
let stSaveT = 0;
function stSave(now) {
  clearTimeout(stSaveT);
  const f = () => { try { localStorage.setItem(ST_KEY, JSON.stringify(ST)); } catch (e) { vToast('Mockup storage is full. Remove some grabbed pieces or export a backup.'); } };
  if (now) f(); else stSaveT = setTimeout(f, 300);
}
// undo history = copies of the current mockup
function stPush() { stTmp.undo.push(JSON.stringify(stDoc())); if (stTmp.undo.length > 120) stTmp.undo.shift(); stTmp.redo.length = 0; }
function stUndo(redo) {
  const from = redo ? stTmp.redo : stTmp.undo, to = redo ? stTmp.undo : stTmp.redo;
  if (!from.length) return;
  to.push(JSON.stringify(stDoc()));
  const d = JSON.parse(from.pop()), i = ST.docs.findIndex((x) => x.id === d.id);
  if (i >= 0) ST.docs[i] = d; else ST.docs.push(d);
  ST.cur = d.id; stClearSel(); stSave(); stDraw();
}

// ---------------------------------------------------------------- copying a real piece of the site with its exact look
const ST_PROPS = ['display', 'position', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-self', 'flex-grow', 'flex-shrink', 'flex-basis', 'gap', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'min-width', 'max-width', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'background-color', 'background-image',
  'background-size', 'background-position', 'background-repeat', 'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align',
  'text-transform', 'text-decoration-line', 'white-space', 'vertical-align', 'box-shadow', 'opacity', 'overflow', 'text-overflow', 'border-collapse', 'border-spacing', 'list-style-type',
  'fill', 'stroke', 'stroke-width', 'object-fit', 'top', 'left', 'right', 'bottom'];
const ST_FIXED = /^(IMG|SVG|CANVAS|TD|TH|svg|INPUT|SELECT|BUTTON)$/;
function stSnap(el) {
  const root = el.cloneNode(true), src = [el, ...el.querySelectorAll('*')], dst = [root, ...root.querySelectorAll('*')];
  if (src.length > 4000) return null;
  const drop = [];
  src.forEach((o, i) => {
    const c = dst[i]; if (!c) return;
    const cs = getComputedStyle(o);
    if (cs.display === 'none' || o.hidden) { drop.push(c); return; }
    const st = ST_PROPS.map((p) => { const v = cs.getPropertyValue(p); return v && v !== 'normal' && v !== 'auto' && v !== 'none' && v !== '0px' ? `${p}:${v}` : (p === 'display' || p === 'border-collapse' ? `${p}:${v}` : ''); }).filter(Boolean);
    if (cs.position === 'fixed' || cs.position === 'sticky') st.push('position:relative', 'top:auto', 'left:auto', 'right:auto', 'bottom:auto');
    if (ST_FIXED.test(o.tagName)) { const r = o.getBoundingClientRect(); st.push(`width:${Math.round(r.width)}px`); if (/IMG|svg|SVG|CANVAS/.test(o.tagName)) st.push(`height:${Math.round(r.height)}px`); }
    if (o.tagName === 'CANVAS') { try { const img = document.createElement('img'); img.src = o.toDataURL(); img.style.cssText = st.join(';'); c.replaceWith(img); return; } catch (e) { /* tainted */ } }
    if ((o.tagName === 'INPUT' || o.tagName === 'SELECT') && c.setAttribute) c.setAttribute('value', o.value);
    c.removeAttribute('class'); c.removeAttribute('id'); c.removeAttribute('contenteditable'); c.removeAttribute('draggable'); c.removeAttribute('href');
    [...c.attributes].forEach((a) => { if (/^on|^aria-|^data-/.test(a.name)) c.removeAttribute(a.name); });
    c.setAttribute('style', st.join(';'));
  });
  drop.forEach((c) => c.remove());
  const r = el.getBoundingClientRect();
  root.style.margin = '0'; root.style.width = '100%';
  return { html: root.outerHTML, w: Math.max(40, Math.round(r.width)), h: Math.max(20, Math.round(r.height)) };
}

// ---------------------------------------------------------------- the basic pieces
const ST_FONTS = [['', 'Site font'], ['"Inter", system-ui, sans-serif', 'Inter'], ['"Poppins", system-ui, sans-serif', 'Poppins'], ['"Barlow", system-ui, sans-serif', 'Barlow'],
  ['"Helvetica Neue", Helvetica, Arial, sans-serif', 'Helvetica'], ['Georgia, serif', 'Georgia'], ['ui-monospace, Menlo, monospace', 'Monospace']];
const stTable = (r, c) => `<table class="dvp" style="width:100%"><thead><tr>${Array.from({ length: c }, (_, i) => `<th${i ? '' : ' class="l"'}>${i ? `Stat ${i}` : 'Name'}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: r }, (_, j) => `<tr>${Array.from({ length: c }, (_, i) => `<td${i ? '' : ' class="l"'}>${i ? (10 + j * 3 + i) : `Row ${j + 1}`}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const ST_BASIC = [
  ['text', 'Text', 'T', () => ({ w: 260, h: 40, html: 'Double-click to type', st: { size: 16 } })],
  ['heading', 'Heading', 'H', () => ({ w: 360, h: 48, html: 'Heading', st: { size: 28, bold: 1 } })],
  ['box', 'Box', '▭', () => ({ w: 360, h: 220, html: '', st: { bg: 'var(--panel)', bw: 1, bc: 'var(--line)', radius: 12 } })],
  ['card', 'Card', '▤', () => ({ w: 420, h: 220, html: '<h2 style="margin:0 0 8px">Card title</h2><p class="muted" style="margin:0">Card text</p>', st: { bg: 'var(--panel)', bw: 1, bc: 'var(--line)', radius: 14, pad: 16 } })],
  ['circle', 'Circle', '●', () => ({ w: 90, h: 90, html: '', st: { bg: 'var(--accent)', radius: 999 } })],
  ['line', 'Line', '─', () => ({ w: 360, h: 3, html: '', st: { bg: 'var(--line)' } })],
  ['button', 'Button', '⬚', () => ({ w: 140, h: 40, html: 'Button', st: { bg: 'var(--accent)', color: '#ffffff', radius: 8, bold: 1, align: 'center', vcenter: 1 } })],
  ['table', 'Table', '▦', () => ({ w: 520, h: 210, html: stTable(4, 4), st: {} })],
  ['tile', 'Stat tile', '#', () => ({ w: 170, h: 76, html: '<small style="color:var(--muted);font-size:.75rem">Rec Yds / G</small><br><b style="font-size:1.4rem">68.4</b>', st: { bg: 'var(--item)', radius: 12, pad: 10 } })],
  ['rank', 'Rank pill', '1st', () => ({ w: 60, h: 28, rank: 1, n: 32 })],
  ['chip', 'Notes chip', '▢', () => ({ w: 260, h: 32, html: 'vs CAR <b>13/19 for 219 yds &amp; 1 TD</b>', st: { bg: '#e7f3ea', bw: 1, bc: '#9ccfa9', radius: 8, pad: 4, size: 14 } })],
  ['logo', 'Team logo', '◎', () => ({ w: 64, h: 64, team: S.sport === 'nba' ? 'BOS' : 'MIN', sp: S.sport === 'nba' ? 'nba' : 'nfl' })],
  ['image', 'Image / screenshot', '🖼', () => null],
];

// ---------------------------------------------------------------- page
const VXs = typeof VX !== 'undefined' ? VX : {};
VXs.studio = function () { stDraw(); };
function stAdd(it, at) {
  const d = stDoc(); stPush();
  const pg = document.querySelector('.st-page'), stage = document.querySelector('.st-stage');
  let x = 40, y = 40;
  if (at) { x = at.x; y = at.y; } else if (pg && stage) { const r = pg.getBoundingClientRect(), sr = stage.getBoundingClientRect(); x = (sr.left + sr.width / 2 - r.left) / ST.zoom - it.w / 2; y = (Math.max(sr.top, r.top) + 120 - r.top) / ST.zoom; }
  if (!at) while (d.items.some((o) => Math.abs(o.x - x) < 6 && Math.abs(o.y - y) < 6)) { x += 24; y += 24; }
  it = { id: stUid(), x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), z: d.items.reduce((m, i) => Math.max(m, i.z || 0), 0) + 1, st: {}, ...it };
  d.items.push(it); stSelect([it.id]); stSave(); stDraw();
}
function stMake(key, at) {
  const b = ST_BASIC.find((x) => x[0] === key);
  if (b) {
    if (key === 'image') { stPickImage(at); return; }
    stAdd({ t: key, ...b[3]() }, at); return;
  }
  const g = ST.lib.find((x) => x.id === key);
  if (g) { const z = g.w > 1100 ? Math.floor(110000 / g.w) : 100; stAdd({ t: 'grab', html: g.html, w: Math.round(g.w * z / 100), h: Math.round(g.h * z / 100), st: z < 100 ? { zoom: z } : {} }, at); }
}
function stPickImage(at) {
  const inp = h('input', { type: 'file', accept: 'image/*' });
  inp.onchange = () => { const f = inp.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => {
    const img = new Image(); img.onload = () => { const s = Math.min(1, 600 / img.width); stAdd({ t: 'image', w: Math.round(img.width * s), h: Math.round(img.height * s), html: `<img src="${rd.result}" style="width:100%;height:100%;object-fit:contain;display:block" alt="">` }, at); }; img.src = rd.result;
  }; rd.readAsDataURL(f); };
  inp.click();
}
function stCss(it) {
  const s = it.st || {}, o = [];
  if (s.font) o.push(`font-family:${s.font}`); if (s.size) o.push(`font-size:${s.size}px`); if (s.bold) o.push('font-weight:700'); if (s.italic) o.push('font-style:italic');
  if (s.align) o.push(`text-align:${s.align}`); if (s.color) o.push(`color:${s.color}`); if (s.bg) o.push(`background:${s.bg}`);
  if (s.bw) o.push(`border:${s.bw}px solid ${s.bc || 'var(--line)'}`); if (s.radius) o.push(`border-radius:${s.radius}px`); if (s.pad) o.push(`padding:${s.pad}px`);
  if (s.op != null && s.op !== '' && s.op < 100) o.push(`opacity:${s.op / 100}`); if (s.shadow) o.push('box-shadow:0 6px 20px rgba(0,0,0,.18)');
  if (s.vcenter) o.push('display:flex;align-items:center;justify-content:center');
  if (s.zoom && s.zoom !== 100) o.push(`zoom:${s.zoom / 100}`);
  return o.join(';');
}
function stInner(it) {
  if (it.t === 'rank') return vRkPill(it.rank, it.n || 32);
  if (it.t === 'logo') {
    const url = typeof teamLogo === 'function' ? teamLogo(it.team, it.sp) : null;
    return url ? h('img', { src: url, alt: it.team, style: 'width:100%;height:100%;object-fit:contain;display:block', onerror: (e) => e.target.replaceWith(badge(it.team)) }) : badge(it.team);
  }
  const d = h('div'); d.innerHTML = it.html || ''; return [...d.childNodes];
}
function stItemEl(it, sels) {
  const one = sels.length === 1 && sels[0].id === it.id, inSel = sels.length > 1 && sels.includes(it);
  const sel = one;
  const inn = h('div', { class: 'st-in', style: stCss(it) }, stInner(it));
  const el = h('div', { class: `st-it${one ? ' on' : ''}${inSel ? ' on2' : ''}${it.g ? ' grp' : ''} st-t-${it.t}`, 'data-id': it.id, style: `left:${it.x}px;top:${it.y}px;width:${it.w}px;height:${it.h}px;z-index:${it.z || 1}` }, inn,
    sel ? ['e', 's', 'se', 'w', 'n'].map((k) => h('i', { class: `st-h st-h-${k}`, 'data-h': k })) : null);
  return el;
}
const ST_EDITABLE = ['text', 'heading', 'button', 'card', 'table', 'tile', 'chip', 'grab', 'box'];

function stDraw() {
  const root = document.querySelector('section[data-view="studio"] .vx-root'); if (!root) return;
  document.body.classList.add('st-on');
  const d = stDoc(), sels = stSelItems(), it = sels.length === 1 ? sels[0] : null;
  const isGrp = stIsGroup(sels);
  // top bar
  const docSel = h('select', { class: 'st-sel', 'aria-label': 'Mockup', onchange: (e) => { ST.cur = e.target.value; stClearSel(); stTmp.undo = []; stTmp.redo = []; stSave(); stDraw(); } },
    ST.docs.map((x) => h('option', { value: x.id }, x.name))); docSel.value = ST.cur;
  const bar = h('div', { class: 'st-bar' },
    h('button', { type: 'button', class: 'st-b', onclick: () => { document.body.classList.remove('st-on'); history.length > 1 ? history.back() : go('home'); } }, '‹ Exit'),
    h('b', { class: 'st-ttl' }, 'Mockup Studio'), docSel,
    h('button', { type: 'button', class: 'st-b', onclick: () => { const n = prompt('Name for the new mockup', `Mockup ${ST.docs.length + 1}`); if (!n) return; const nd = { id: 'd' + Date.now(), name: n, w: d.w, h: d.h, bg: '', items: [] }; ST.docs.push(nd); ST.cur = nd.id; stClearSel(); stSave(); stDraw(); } }, '+ New'),
    h('button', { type: 'button', class: 'st-b', onclick: () => { const n = prompt('Rename mockup', d.name); if (n) { d.name = n; stSave(); stDraw(); } } }, 'Rename'),
    h('button', { type: 'button', class: 'st-b', onclick: () => { const c = JSON.parse(JSON.stringify(d)); c.id = 'd' + Date.now(); c.name = `${d.name} copy`; ST.docs.push(c); ST.cur = c.id; stSave(); stDraw(); } }, 'Duplicate'),
    h('button', { type: 'button', class: 'st-b', onclick: () => { if (ST.docs.length < 2) { vToast('This is your only mockup.'); return; } if (!confirm(`Delete "${d.name}"?`)) return; ST.docs = ST.docs.filter((x) => x !== d); ST.cur = ST.docs[0].id; stSave(); stDraw(); } }, 'Delete'),
    h('span', { class: 'st-sp' }),
    h('button', { type: 'button', class: 'st-b st-grpb', title: 'Group the selected pieces (Ctrl+G). Shift-click or drag a box to pick several.', disabled: sels.length < 2 || isGrp ? '' : null, onclick: stGroup }, '▣ Group'),
    h('button', { type: 'button', class: 'st-b', title: 'Ungroup (Ctrl+Shift+G)', disabled: sels.some((x) => x.g) ? null : '', onclick: stUngroup }, 'Ungroup'),
    h('button', { type: 'button', class: 'st-b', title: 'Undo (Ctrl+Z)', onclick: () => stUndo(false) }, '↶'), h('button', { type: 'button', class: 'st-b', title: 'Redo (Ctrl+Shift+Z)', onclick: () => stUndo(true) }, '↷'),
    h('label', { class: 'st-zl' }, 'Zoom ', (() => { const s = h('select', { class: 'st-sel', onchange: (e) => { ST.zoom = Number(e.target.value); stSave(); stDraw(); } }, [0.4, 0.5, 0.6, 0.75, 0.9, 1, 1.25].map((z) => h('option', { value: z }, `${Math.round(z * 100)}%`))); s.value = String(ST.zoom); return s; })()),
    h('button', { type: 'button', class: 'st-b', onclick: stPng }, 'Save as image'),
    h('button', { type: 'button', class: 'st-b', onclick: stExport }, 'Backup'), h('button', { type: 'button', class: 'st-b', onclick: stImport }, 'Restore'));
  // library
  const tabs = h('div', { class: 'st-tabs' }, [['basic', 'Basics'], ['site', `Matchup Lab (${ST.lib.length})`]].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(ST.tab === k), onclick: () => { ST.tab = k; stSave(); stDraw(); } }, l)));
  const libItem = (key, ico, label, extra) => h('div', { class: 'st-li', draggable: 'true', title: `Click or drag onto the page`, ondragstart: (e) => { e.dataTransfer.setData('text/st', key); e.dataTransfer.effectAllowed = 'copy'; }, onclick: () => stMake(key) }, ico, h('span', null, label), extra);
  const lib = h('div', { class: 'st-lib' }, tabs, ST.tab === 'basic'
    ? h('div', { class: 'st-grid' }, ST_BASIC.map(([k, l, ico]) => libItem(k, h('b', { class: 'st-ico' }, ico), l)))
    : [h('button', { type: 'button', class: 'st-grab', onclick: stGrabStart }, '＋ Grab pieces from the site'),
      h('p', { class: 'st-tip' }, 'Opens the site. Click any box, table, chart or button to copy it here with its exact look.'),
      !ST.lib.length ? h('p', { class: 'empty' }, 'Nothing grabbed yet.') : h('div', { class: 'st-glist' }, ST.lib.slice().reverse().map((g) => {
        const pv = h('div', { class: 'st-pv' }); pv.innerHTML = g.html; pv.firstElementChild && (pv.firstElementChild.style.width = `${g.w}px`);
        pv.style.zoom = String(Math.min(1, 220 / g.w));
        return libItem(g.id, h('div', { class: 'st-pvw' }, pv), g.name, h('button', { type: 'button', class: 'st-x', 'aria-label': `Remove ${g.name}`, onclick: (e) => { e.stopPropagation(); ST.lib = ST.lib.filter((x) => x !== g); stSave(); stDraw(); } }, '×'));
      }))]);
  // page
  const page = h('div', { class: 'st-page', style: `width:${d.w}px;height:${d.h}px;${d.bg ? `background:${d.bg}` : ''}` }, d.items.slice().sort((a, b) => (a.z || 0) - (b.z || 0)).map((x) => stItemEl(x, sels)),
    sels.length > 1 ? (() => { const b = stBox(sels); return h('div', { class: `st-gbox${isGrp ? ' is-grp' : ''}`, style: `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px` },
      isGrp ? h('span', { class: 'st-gtag' }, 'Group') : null, ['e', 's', 'se', 'w', 'n'].map((k) => h('i', { class: `st-h st-h-${k}`, 'data-gh': k }))); })() : null);
  const scaler = h('div', { class: 'st-scale', style: `width:${d.w * ST.zoom}px;height:${d.h * ST.zoom}px` }, h('div', { style: `transform:scale(${ST.zoom});transform-origin:0 0;width:${d.w}px` }, page));
  const stage = h('div', { class: 'st-stage' }, scaler);
  stWire(stage, page);
  const keep = document.querySelector('.st-stage'), sx = keep ? keep.scrollLeft : 0, sy = keep ? keep.scrollTop : 0;
  tRC(root, h('div', { class: 'st-app' }, bar, h('div', { class: 'st-body' }, lib, stage, sels.length > 1 ? stGroupProps(sels) : stProps(d, it))));
  stage.scrollLeft = sx; stage.scrollTop = sy;
}

// ---------------------------------------------------------------- right-hand panel
function stProps(d, it) {
  const row = (l, ...k) => h('label', { class: 'st-row' }, h('span', null, l), ...k);
  const num = (v, f, min, max, step) => h('input', { type: 'number', value: v == null ? '' : v, min, max, step: step || 1, onchange: (e) => f(e.target.value === '' ? null : Number(e.target.value)) });
  const col = (v, f) => { const c = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(v || '') ? v : '#ffffff', oninput: (e) => f(e.target.value, true), onchange: (e) => f(e.target.value) }); return [c, h('button', { type: 'button', class: 'st-mini', title: 'Clear', onclick: () => f('') }, '×')]; };
  const box = h('div', { class: 'st-props' });
  if (!it) {
    const set = (k) => (v, live) => { if (!live) stPush(); d[k] = v; if (live) { const p = document.querySelector('.st-page'); if (p && k === 'bg') p.style.background = v; return; } stSave(); stDraw(); };
    box.append(h('h4', null, 'Page'),
      row('Width', num(d.w, set('w'), 200, 4000)), row('Height', num(d.h, set('h'), 200, 12000)),
      h('div', { class: 'st-pre' }, [['Desktop', 1200, 1600], ['Laptop', 1440, 900], ['Phone', 390, 844], ['Long page', 1200, 3200]].map(([l, w, hh]) => h('button', { type: 'button', class: 'st-b', onclick: () => { stPush(); d.w = w; d.h = hh; stSave(); stDraw(); } }, l))),
      row('Background', ...col(d.bg, set('bg'))),
      h('p', { class: 'st-tip' }, 'Click a piece on the page to change it. Double-click to type in it, or to pick a part inside it (a column, a word, a stat) to recolor or delete just that part.'),
      h('p', { class: 'st-tip' }, 'To group pieces like in Canva: Shift-click them (or drag a box around them on an empty spot), then press Group. Double-click a piece in a group to change just that piece.'),
      h('p', { class: 'st-tip' }, 'Shortcuts: Delete removes, Ctrl+D duplicates, Ctrl+C / Ctrl+V copy and paste, Ctrl+G group, Ctrl+Shift+G ungroup, Ctrl+A select all, arrow keys nudge (Shift = 10px), Ctrl+Z undo.'));
    return box;
  }
  const upd = (fn, live) => { if (!live) stPush(); fn(); if (live) { const el = document.querySelector(`.st-it[data-id="${it.id}"] .st-in`); if (el) el.style.cssText = stCss(it); return; } stSave(); stDraw(); };
  const sv = (k) => (v, live) => upd(() => { it.st = it.st || {}; if (v === '' || v == null) delete it.st[k]; else it.st[k] = v; }, live);
  const s = it.st || {};
  const tog = (k, l) => h('button', { type: 'button', class: 'st-b', 'aria-pressed': String(!!s[k]), onclick: () => sv(k)(s[k] ? '' : 1) }, l);
  const fontSel = h('select', { class: 'st-sel', onchange: (e) => sv('font')(e.target.value) }, ST_FONTS.map(([v, l]) => h('option', { value: v }, l))); fontSel.value = s.font || '';
  const NAME = { grab: 'Matchup Lab piece', ...Object.fromEntries(ST_BASIC.map(([k, l]) => [k, l])) };
  if (it.g) box.append(h('div', { class: 'st-gnote' }, h('span', null, 'This piece is in a group.'),
    h('button', { type: 'button', class: 'st-b', onclick: () => { stTmp.solo = false; stStopEdit(); stDraw(); } }, 'Select whole group')));
  box.append(h('h4', null, NAME[it.t] || 'Piece'),
    h('div', { class: 'st-xy' }, row('X', num(it.x, (v) => upd(() => { it.x = v || 0; }))), row('Y', num(it.y, (v) => upd(() => { it.y = v || 0; }))),
      row('W', num(it.w, (v) => upd(() => { it.w = Math.max(4, v || 4); }))), row('H', num(it.h, (v) => upd(() => { it.h = Math.max(2, v || 2); })))));
  if (it.t === 'rank') box.append(row('Rank', num(it.rank, (v) => upd(() => { it.rank = Math.max(1, v || 1); }), 1, 400)), row('Out of', num(it.n || 32, (v) => upd(() => { it.n = Math.max(1, v || 32); }), 1, 400)));
  if (it.t === 'logo') {
    const spSel = h('select', { class: 'st-sel', onchange: (e) => upd(() => { it.sp = e.target.value; }) }, ['nfl', 'nba', 'cfb', 'cbb'].map((x) => h('option', { value: x }, x.toUpperCase()))); spSel.value = it.sp;
    box.append(row('Sport', spSel), row('Team', h('input', { type: 'text', value: it.team, size: 6, onchange: (e) => upd(() => { it.team = e.target.value.trim().toUpperCase(); }) })));
  }
  if (it.t === 'table') {
    const tb = (fn) => () => upd(() => { const w = h('div'); w.innerHTML = it.html; const t = w.querySelector('table'); if (t) fn(t); it.html = w.innerHTML; });
    box.append(h('div', { class: 'st-pre' },
      h('button', { type: 'button', class: 'st-b', onclick: tb((t) => { const tr = t.tBodies[0].rows[t.tBodies[0].rows.length - 1]; if (tr) tr.after(tr.cloneNode(true)); }) }, '+ Row'),
      h('button', { type: 'button', class: 'st-b', onclick: tb((t) => { const b = t.tBodies[0]; if (b.rows.length > 1) b.deleteRow(-1); }) }, '− Row'),
      h('button', { type: 'button', class: 'st-b', onclick: tb((t) => { [...t.rows].forEach((r) => { const c = r.cells[r.cells.length - 1]; if (c) c.after(c.cloneNode(true)); }); }) }, '+ Column'),
      h('button', { type: 'button', class: 'st-b', onclick: tb((t) => { [...t.rows].forEach((r) => { if (r.cells.length > 1) r.deleteCell(-1); }); }) }, '− Column')));
  }
  if (it.t !== 'rank' && it.t !== 'logo' && it.t !== 'image') box.append(h('h4', null, 'Text'), row('Font', fontSel), row('Size', num(s.size, sv('size'), 6, 200)),
    h('div', { class: 'st-pre' }, tog('bold', 'Bold'), tog('italic', 'Italic'), ...['left', 'center', 'right'].map((a) => h('button', { type: 'button', class: 'st-b', 'aria-pressed': String(s.align === a), onclick: () => sv('align')(s.align === a ? '' : a) }, a[0].toUpperCase() + a.slice(1)))),
    row('Text color', ...col(s.color, sv('color'))));
  box.append(h('h4', null, 'Look'), row('Fill', ...col(s.bg, sv('bg'))), row('Border', num(s.bw, sv('bw'), 0, 40)), row('Border color', ...col(s.bc, sv('bc'))),
    row('Corners', num(s.radius, sv('radius'), 0, 999)), row('Padding', num(s.pad, sv('pad'), 0, 200)), row('Opacity %', num(s.op, sv('op'), 5, 100, 5)),
    it.t === 'grab' || it.t === 'table' ? row('Scale %', num(s.zoom || 100, sv('zoom'), 20, 400, 5)) : null,
    h('div', { class: 'st-pre' }, tog('shadow', 'Shadow'), tog('vcenter', 'Center inside')),
    h('h4', null, 'Arrange'),
    h('div', { class: 'st-pre' },
      h('button', { type: 'button', class: 'st-b', onclick: () => upd(() => { it.z = stDoc().items.reduce((m, i) => Math.max(m, i.z || 0), 0) + 1; }) }, 'To front'),
      h('button', { type: 'button', class: 'st-b', onclick: () => upd(() => { const d2 = stDoc(); d2.items.forEach((i) => { i.z = (i.z || 1) + 1; }); it.z = 1; }) }, 'To back'),
      h('button', { type: 'button', class: 'st-b', onclick: () => stDup(it) }, 'Duplicate'),
      h('button', { type: 'button', class: 'st-b st-del', onclick: () => stDel(it) }, 'Delete')));
  if (ST_EDITABLE.includes(it.t)) box.append(h('p', { class: 'st-tip' }, 'Double-click the piece to type in it or to pick one part inside it.'));
  // a part inside the piece
  const p = stTmp.inner;
  if (p && p.isConnected && stTmp.editing) {
    const ps = (prop) => (v, live) => { if (!live) stPush(); p.style[prop] = v; stKeepHtml(it, live); };
    const pcol = (prop) => { const cv = getComputedStyle(p)[prop]; const m = cv.match(/\d+/g); const hex = m && m.length >= 3 ? `#${m.slice(0, 3).map((x) => Number(x).toString(16).padStart(2, '0')).join('')}` : '#000000'; return col(hex, ps(prop)); };
    box.append(h('h4', null, `Part: ${(p.textContent || p.tagName).trim().slice(0, 24) || p.tagName.toLowerCase()}`),
      row('Text color', ...pcol('color')), row('Fill', ...pcol('backgroundColor')),
      row('Size', num(parseFloat(getComputedStyle(p).fontSize), (v) => ps('fontSize')(v ? `${v}px` : ''), 6, 200)),
      h('div', { class: 'st-pre' },
        h('button', { type: 'button', class: 'st-b', onclick: () => ps('fontWeight')(getComputedStyle(p).fontWeight >= 600 ? '400' : '700') }, 'Bold'),
        h('button', { type: 'button', class: 'st-b', onclick: () => { const up = p.parentElement; if (up && !up.classList.contains('st-in')) { stTmp.inner = up; stMark(); stDrawProps(); } } }, 'Select bigger part'),
        h('button', { type: 'button', class: 'st-b st-del', onclick: () => { stPush(); const tr = p.closest('td, th'); const tgt = p; if (tr && tr === p) { const t = p.closest('table'), i = p.cellIndex; if (confirm('Delete this whole column?')) { [...t.rows].forEach((r) => r.cells[i] && r.deleteCell(i)); } else tgt.remove(); } else tgt.remove(); stTmp.inner = null; stKeepHtml(it); stDrawProps(); } }, 'Delete part'),
        p.tagName === 'TR' ? null : h('button', { type: 'button', class: 'st-b st-del', onclick: () => { const tr = p.closest('tr'); if (!tr) return; stPush(); tr.remove(); stTmp.inner = null; stKeepHtml(it); stDrawProps(); } }, 'Delete row')));
  }
  return box;
}
function stGroupProps(items) {
  const grp = stIsGroup(items), b = stBox(items);
  const row = (l, ...k) => h('label', { class: 'st-row' }, h('span', null, l), ...k);
  const num = (v, f) => h('input', { type: 'number', value: v, onchange: (e) => f(Number(e.target.value) || 0) });
  const moveTo = (k) => (v) => { stPush(); const dv = v - b[k]; items.forEach((i) => { i[k] += dv; }); stSave(); stDraw(); };
  const btn = (l, f, cls) => h('button', { type: 'button', class: `st-b${cls ? ` ${cls}` : ''}`, onclick: f }, l);
  return h('div', { class: 'st-props' },
    h('h4', null, grp ? `Group · ${items.length} pieces` : `${items.length} pieces selected`),
    h('div', { class: 'st-pre' }, grp ? btn('Ungroup', stUngroup) : btn('▣ Group these', stGroup, 'st-grpb')),
    h('div', { class: 'st-xy' }, row('X', num(b.x, moveTo('x'))), row('Y', num(b.y, moveTo('y')))),
    h('h4', null, 'Line up'),
    h('div', { class: 'st-pre' }, [['left', 'Left'], ['center', 'Center'], ['right', 'Right'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']].map(([k, l]) => btn(l, () => stAlign(items, k)))),
    h('h4', null, 'Arrange'),
    h('div', { class: 'st-pre' },
      btn('To front', () => { stPush(); let z = stDoc().items.reduce((m, i) => Math.max(m, i.z || 0), 0); items.slice().sort((a, c) => (a.z || 0) - (c.z || 0)).forEach((i) => { i.z = ++z; }); stSave(); stDraw(); }),
      btn('To back', () => { stPush(); const n = items.length; stDoc().items.forEach((i) => { if (!items.includes(i)) i.z = (i.z || 1) + n; }); items.slice().sort((a, c) => (a.z || 0) - (c.z || 0)).forEach((i, k) => { i.z = k + 1; }); stSave(); stDraw(); }),
      btn('Duplicate', () => stAddMany(stCopies(items, 20, 20))),
      btn('Delete', () => stDelMany(items), 'st-del')),
    h('p', { class: 'st-tip' }, grp ? 'Drag to move the whole group. Pull a handle to resize it (the corner keeps its shape). Double-click a piece to change just that piece.'
      : 'Press Group so these move and resize together. Shift-click a piece to add or remove it.'));
}
function stDrawProps() { const old = document.querySelector('.st-props'); if (!old) return; const sels = stSelItems(); old.replaceWith(sels.length > 1 ? stGroupProps(sels) : stProps(stDoc(), sels[0] || null)); }
function stKeepHtml(it, live) { const el = document.querySelector(`.st-it[data-id="${it.id}"] .st-in`); if (!el) return; const c = el.cloneNode(true); c.querySelectorAll('.st-part').forEach((x) => x.classList.remove('st-part')); it.html = c.innerHTML; if (!live) stSave(); }
function stMark() { document.querySelectorAll('.st-part').forEach((x) => x.classList.remove('st-part')); if (stTmp.inner) stTmp.inner.classList.add('st-part'); }
function stDel(it) { stPush(); const d = stDoc(); d.items = d.items.filter((x) => x !== it); stClearSel(); stSave(); stDraw(); }
function stDup(it) { stPush(); const c = JSON.parse(JSON.stringify(it)); c.id = stUid(); c.x += 20; c.y += 20; c.z = stDoc().items.reduce((m, i) => Math.max(m, i.z || 0), 0) + 1; stDoc().items.push(c); stSelect([c.id]); stSave(); stDraw(); }

// ---------------------------------------------------------------- mouse: select, move, resize, type, drop
function stWire(stage, page) {
  const pos = (e) => { const r = page.getBoundingClientRect(); return { x: (e.clientX - r.left) / ST.zoom, y: (e.clientY - r.top) / ST.zoom }; };
  stage.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('text/st')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  stage.addEventListener('drop', (e) => { const k = e.dataTransfer.getData('text/st'); if (!k) return; e.preventDefault(); const p = pos(e); stMake(k, { x: p.x - 20, y: p.y - 10 }); });
  stage.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.st-it'), d = stDoc();
    if (stTmp.editing) {
      const ed = document.querySelector('.st-in[contenteditable="true"]');
      if (ed && ed.contains(e.target)) { const part = e.target.closest('.st-in *'); stTmp.inner = part && part !== ed ? part : null; stMark(); stDrawProps(); return; }
      stStopEdit();
    }
    const gh = e.target.closest('.st-gbox .st-h');
    if (gh) { e.preventDefault(); stGroupResize(e, gh.dataset.gh, pos); return; }
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!el) {
      if (!(e.target.closest('.st-page') || e.target === stage || e.target.closest('.st-scale'))) return;
      e.preventDefault(); stMarquee(e, pos, add, page); return;
    }
    const it = d.items.find((x) => x.id === el.dataset.id); if (!it) return;
    e.preventDefault();
    if (add) { // Shift/Ctrl-click: add or remove this piece (or its whole group) from the selection
      const cur = stSelItems().map((x) => x.id), mine = d.items.filter((x) => x === it || (it.g && x.g === it.g)).map((x) => x.id);
      const has = mine.some((id) => cur.includes(id));
      const next = has ? cur.filter((id) => !mine.includes(id)) : [...cur, ...mine];
      stSelect(next); stDraw(); return;
    }
    let sels = stSelItems();
    if (!sels.includes(it)) { stSelect([it.id]); stDraw(); sels = stSelItems(); }
    const live = document.querySelector(`.st-it[data-id="${it.id}"]`);
    const hd = sels.length === 1 && e.target.closest('.st-h') ? e.target.dataset.h : null, p0 = pos(e), o = { x: it.x, y: it.y, w: it.w, h: it.h };
    const os = sels.map((x) => ({ x, ox: x.x, oy: x.y, el: document.querySelector(`.st-it[data-id="${x.id}"]`) }));
    const gb = document.querySelector('.st-gbox'), gb0 = gb && sels.length > 1 ? stBox(sels) : null;
    let moved = false;
    const mv = (ev) => {
      const p = pos(ev), dx = p.x - p0.x, dy = p.y - p0.y, snap = ev.altKey ? 1 : 4, sn = (v) => Math.round(v / snap) * snap;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return;
      if (!moved) { stPush(); moved = true; }
      if (!hd && sels.length > 1) {
        const mdx = Math.max(-gb0.x, sn(dx)), mdy = Math.max(-gb0.y, sn(dy));
        os.forEach((q) => { q.x.x = q.ox + mdx; q.x.y = q.oy + mdy; if (q.el) { q.el.style.left = `${q.x.x}px`; q.el.style.top = `${q.x.y}px`; } });
        if (gb) { gb.style.left = `${gb0.x + mdx}px`; gb.style.top = `${gb0.y + mdy}px`; }
        return;
      }
      if (!hd) { it.x = Math.max(0, sn(o.x + dx)); it.y = Math.max(0, sn(o.y + dy)); }
      else {
        if (hd.includes('e')) it.w = Math.max(4, sn(o.w + dx));
        if (hd.includes('s')) it.h = Math.max(2, sn(o.h + dy));
        if (hd === 'w') { const nw = Math.max(4, sn(o.w - dx)); it.x = o.x + (o.w - nw); it.w = nw; }
        if (hd === 'n') { const nh = Math.max(2, sn(o.h - dy)); it.y = o.y + (o.h - nh); it.h = nh; }
        if (ev.shiftKey && hd === 'se') it.h = Math.round(o.h * (it.w / o.w));
      }
      if (live) { live.style.left = `${it.x}px`; live.style.top = `${it.y}px`; live.style.width = `${it.w}px`; live.style.height = `${it.h}px`; }
    };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (moved) { stSave(); stDrawProps(); } };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  stage.addEventListener('dblclick', (e) => {
    let el = e.target.closest('.st-it'); if (!el) return;
    const it = stDoc().items.find((x) => x.id === el.dataset.id); if (!it) return;
    if (stSelItems().length > 1) { stTmp.sel = it.id; stTmp.many = []; stTmp.solo = true; stTmp.inner = null; stDraw(); el = document.querySelector(`.st-it[data-id="${it.id}"]`); if (!el) return; }
    if (!ST_EDITABLE.includes(it.t)) return;
    const inn = el.querySelector('.st-in'); stPush();
    inn.contentEditable = 'true'; stTmp.editing = true; el.classList.add('edit'); inn.focus();
    const part = e.target.closest('.st-in *'); stTmp.inner = part && part !== inn ? part : null; stMark(); stDrawProps();
    inn.addEventListener('input', () => stKeepHtml(it, true));
  });
}
function stStopEdit() {
  const ed = document.querySelector('.st-in[contenteditable="true"]');
  stTmp.editing = false; stTmp.inner = null;
  if (ed) { ed.contentEditable = 'false'; const el = ed.closest('.st-it'), it = stDoc().items.find((x) => x.id === el.dataset.id); if (it) stKeepHtml(it); el.classList.remove('edit'); }
  stMark(); stDrawProps();
}
// drag on an empty spot: draw a box; every piece it touches gets selected
function stMarquee(e, pos, add, page) {
  const p0 = pos(e), before = add ? stSelItems().map((x) => x.id) : [];
  let box = null;
  const mv = (ev) => {
    const p = pos(ev); if (!box && Math.abs(p.x - p0.x) + Math.abs(p.y - p0.y) < 4) return;
    if (!box) { box = h('div', { class: 'st-marq' }); page.append(box); }
    const x = Math.min(p.x, p0.x), y = Math.min(p.y, p0.y);
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${Math.abs(p.x - p0.x)}px`, height: `${Math.abs(p.y - p0.y)}px` });
    box.dataset.r = JSON.stringify([x, y, Math.abs(p.x - p0.x), Math.abs(p.y - p0.y)]);
  };
  const up = () => {
    window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
    if (!box) { if (!add && (stTmp.sel || stTmp.many.length)) { stClearSel(); stDraw(); } return; }
    const [x, y, w, hh] = JSON.parse(box.dataset.r || '[0,0,0,0]'); box.remove();
    const hit = stDoc().items.filter((i) => i.x < x + w && i.x + i.w > x && i.y < y + hh && i.y + i.h > y).map((i) => i.id);
    stSelect([...new Set([...before, ...hit])]); stDraw();
  };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}
// resize several pieces / a group together. The corner keeps the shape and scales text; the sides stretch.
function stGroupResize(e, hd, pos) {
  const sels = stSelItems(), b0 = stBox(sels), p0 = pos(e);
  const o = sels.map((i) => ({ i, x: i.x, y: i.y, w: i.w, h: i.h, size: i.st && i.st.size, zoom: i.st && i.st.zoom }));
  let moved = false;
  const mv = (ev) => {
    const p = pos(ev), dx = p.x - p0.x, dy = p.y - p0.y;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    if (!moved) { stPush(); moved = true; }
    let nx = b0.x, ny = b0.y, nw = b0.w, nh = b0.h;
    if (hd.includes('e')) nw = Math.max(8, b0.w + dx);
    if (hd.includes('s')) nh = Math.max(8, b0.h + dy);
    if (hd === 'w') { nw = Math.max(8, b0.w - dx); nx = b0.x + b0.w - nw; }
    if (hd === 'n') { nh = Math.max(8, b0.h - dy); ny = b0.y + b0.h - nh; }
    if (hd === 'se') nh = b0.h * (nw / b0.w);
    const sx = nw / b0.w, sy = nh / b0.h;
    o.forEach((q) => {
      const i = q.i; i.x = Math.round(nx + (q.x - b0.x) * sx); i.y = Math.round(ny + (q.y - b0.y) * sy);
      i.w = Math.max(4, Math.round(q.w * sx)); i.h = Math.max(2, Math.round(q.h * sy));
      if (hd === 'se') { i.st = i.st || {}; if (q.size) i.st.size = Math.max(4, Math.round(q.size * sx)); if (q.zoom || i.t === 'grab' || i.t === 'table') i.st.zoom = Math.max(10, Math.round((q.zoom || 100) * sx)); }
      const el = document.querySelector(`.st-it[data-id="${i.id}"]`);
      if (el) { el.style.left = `${i.x}px`; el.style.top = `${i.y}px`; el.style.width = `${i.w}px`; el.style.height = `${i.h}px`; if (hd === 'se') { const inn = el.querySelector('.st-in'); if (inn) inn.style.cssText = stCss(i); } }
    });
    const gb = document.querySelector('.st-gbox'); if (gb) Object.assign(gb.style, { left: `${nx}px`, top: `${ny}px`, width: `${nw}px`, height: `${nh}px` });
  };
  const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (moved) { stSave(); stDraw(); } };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}
document.addEventListener('keydown', (e) => {
  if (S.view !== 'studio') return;
  const mod = e.ctrlKey || e.metaKey, typing = stTmp.editing || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '');
  if (e.key === 'Escape' && stTmp.editing) { stStopEdit(); return; }
  if (typing) return;
  const d = stDoc(), sels = stSelItems(), k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); stUndo(e.shiftKey); return; }
  if (mod && k === 'y') { e.preventDefault(); stUndo(true); return; }
  if (mod && k === 'a') { e.preventDefault(); stSelect(d.items.map((x) => x.id)); stDraw(); return; }
  if (mod && k === 'v' && stTmp.clip) { e.preventDefault(); let cs = JSON.parse(stTmp.clip); if (!Array.isArray(cs)) cs = [cs]; const n = stCopies(cs, 24, 24); stTmp.clip = JSON.stringify(n); stAddMany(n); return; }
  if (e.key === 'Escape' && sels.length) { stClearSel(); stDraw(); return; }
  if (!sels.length) return;
  if (mod && k === 'g') { e.preventDefault(); if (e.shiftKey) stUngroup(); else stGroup(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); stDelMany(sels); }
  else if (mod && k === 'd') { e.preventDefault(); stAddMany(stCopies(sels, 20, 20)); }
  else if (mod && k === 'c') { stTmp.clip = JSON.stringify(sels); vToast(sels.length > 1 ? `Copied ${sels.length} pieces` : 'Copied'); }
  else if (e.key.startsWith('Arrow')) {
    e.preventDefault(); const n = e.shiftKey ? 10 : 1, b = stBox(sels); stPush();
    const dx = e.key === 'ArrowLeft' ? -Math.min(n, b.x) : e.key === 'ArrowRight' ? n : 0, dy = e.key === 'ArrowUp' ? -Math.min(n, b.y) : e.key === 'ArrowDown' ? n : 0;
    sels.forEach((it) => { it.x += dx; it.y += dy; const el = document.querySelector(`.st-it[data-id="${it.id}"]`); if (el) { el.style.left = `${it.x}px`; el.style.top = `${it.y}px`; } });
    const gb = document.querySelector('.st-gbox'); if (gb) { gb.style.left = `${b.x + dx}px`; gb.style.top = `${b.y + dy}px`; }
    stSave();
  }
});

// ---------------------------------------------------------------- save / backup
function stPng() {
  stClearSel(); stStopEdit(); stDraw();
  const go2 = () => {
    const pg = document.querySelector('.st-page'); const wrap = pg.parentElement, t = wrap.style.transform; wrap.style.transform = 'none';
    window.html2canvas(pg, { scale: 2, useCORS: true, backgroundColor: null }).then((c) => {
      wrap.style.transform = t;
      const a = document.createElement('a'); a.download = `${stDoc().name}.png`; a.href = c.toDataURL('image/png'); a.click();
    }).catch(() => { wrap.style.transform = t; vToast('Could not save the image.'); });
  };
  if (window.html2canvas) go2();
  else { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'; s.onload = go2; s.onerror = () => vToast('Could not load the image saver.'); document.head.append(s); }
}
function stExport() {
  const b = new Blob([JSON.stringify({ docs: ST.docs, lib: ST.lib })], { type: 'application/json' });
  const a = document.createElement('a'); a.download = 'matchup-lab-mockups.json'; a.href = URL.createObjectURL(b); a.click();
}
function stImport() {
  const inp = h('input', { type: 'file', accept: '.json,application/json' });
  inp.onchange = () => { const f = inp.files[0]; if (!f) return; f.text().then((t) => {
    try { const j = JSON.parse(t); const ids = new Set(ST.docs.map((d) => d.id)); (j.docs || []).forEach((d) => { if (!ids.has(d.id)) ST.docs.push(d); }); const li = new Set(ST.lib.map((g) => g.id)); (j.lib || []).forEach((g) => { if (!li.has(g.id)) ST.lib.push(g); }); stSave(true); stDraw(); vToast('Restored'); }
    catch (e) { vToast('That file is not a mockup backup.'); }
  }); };
  inp.click();
}

// ---------------------------------------------------------------- grab mode (works on every page)
function stGrabStart() { try { sessionStorage.setItem('ml-grab', '1'); sessionStorage.setItem('ml-grab-back', ST.lastView || 'home'); } catch (e) { /* storage off */ } document.body.classList.remove('st-on'); go(ST.lastView || 'home'); stGrabOn(); }
let stGrabEl = null, stGrabPick = null, stBrowse = false;
// grab bar: jump to any page/sport, flip between Grab (clicks copy pieces) and Browse (clicks use the site:
// tabs, games, dropdowns), all without leaving grab mode. The side menu and top bar always work normally.
function stGrabOn() {
  document.querySelectorAll('.st-gbar').forEach((x) => x.remove());
  const seenV = new Set(), navBtns = [...document.querySelectorAll('.side-nav button[data-view]')].filter((b) => b.dataset.view !== 'studio' && getComputedStyle(b).display !== 'none' && !seenV.has(b.dataset.view) && seenV.add(b.dataset.view));
  const pageSel = h('select', { class: 'st-sel st-gsel2', 'aria-label': 'Go to page', onchange: (e) => { const b = navBtns[Number(e.target.value)]; if (b) { stGrabCancel(); b.click(); } } },
    navBtns.map((b, i) => h('option', { value: i }, (b.textContent || b.dataset.view).replace(/\s+/g, ' ').trim())));
  const cur = navBtns.findIndex((b) => b.dataset.view === S.view); pageSel.value = String(Math.max(0, cur));
  const seenS = new Set(), sports = [...document.querySelectorAll('.sport-sw button[data-s]')].filter((b) => !seenS.has(b.dataset.s) && seenS.add(b.dataset.s));
  const sportSel = sports.length ? h('select', { class: 'st-sel st-gsel2', 'aria-label': 'Sport', onchange: (e) => { const b = sports.find((x) => x.dataset.s === e.target.value); if (b) { stGrabCancel(); b.click(); setTimeout(stGrabOn, 300); } } },
    sports.map((b) => h('option', { value: b.dataset.s }, b.textContent.trim()))) : null;
  if (sportSel) { const on = sports.find((b) => b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true'); sportSel.value = on ? on.dataset.s : (S.sport || sports[0].dataset.s); }
  const mode = h('div', { class: 'st-gmode', role: 'group', 'aria-label': 'Mode' },
    h('button', { type: 'button', 'aria-pressed': String(!stBrowse), title: 'Clicks copy pieces (G)', onclick: () => stSetBrowse(false) }, 'Grab'),
    h('button', { type: 'button', 'aria-pressed': String(stBrowse), title: 'Clicks work like the normal site, to open tabs, games or sections (B). Or hold Alt and click.', onclick: () => stSetBrowse(true) }, 'Browse'));
  const info = h('span', { class: 'st-ginfo' }, stBrowse ? 'Browsing: use the site normally, then switch back to Grab.' : 'Click anything to copy it. Alt-click to use the site.');
  const bar = h('div', { class: `st-gbar${stBrowse ? ' browsing' : ''}` }, mode, sportSel, pageSel, info,
    h('button', { type: 'button', class: 'st-b', onclick: () => { const sec = document.querySelector('section.view:not([hidden])'); if (sec) stGrabAdd(sec); } }, 'Grab whole page'),
    h('button', { type: 'button', class: 'st-b st-gdone', onclick: stGrabOff }, 'Done · back to Studio'));
  document.body.append(bar); document.body.classList.add('st-grabbing');
  document.body.classList.toggle('st-browsing', stBrowse);
}
function stGrabCancel() { document.querySelectorAll('.st-gpop').forEach((n) => n.remove()); document.querySelectorAll('.st-ghov, .st-gsel').forEach((n) => n.classList.remove('st-ghov', 'st-gsel')); stGrabPick = null; stGrabEl = null; }
function stSetBrowse(v) { stBrowse = !!v; stGrabCancel(); stGrabOn(); }
document.addEventListener('keydown', (e) => {
  if (!stGrabbing() || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;
  const k = e.key.toLowerCase(); if (k === 'b' && !stBrowse) stSetBrowse(true); else if (k === 'g' && stBrowse) stSetBrowse(false); else if (e.key === 'Escape') stGrabCancel();
});
function stGrabOff() { try { sessionStorage.removeItem('ml-grab'); } catch (e) { /* storage off */ } stBrowse = false; document.querySelectorAll('.st-gbar, .st-gpop').forEach((x) => x.remove()); document.querySelectorAll('.st-ghov, .st-gsel').forEach((x) => x.classList.remove('st-ghov', 'st-gsel')); document.body.classList.remove('st-grabbing', 'st-browsing'); go('studio'); }
const stGrabbing = () => document.body.classList.contains('st-grabbing') && S.view !== 'studio';
const stOk = (t) => t && t.closest && t.closest('main') && !t.closest('.st-gbar, .st-gpop, .ed-ui, main.ml > header.bar') && !t.matches('main, main.ml, section.view');
// the side menu, menu button and top bar always work, so you can change pages while grabbing
const stNavHit = (t) => !!(t && t.closest && t.closest('.side, .side-tog, main.ml > header.bar'));
document.addEventListener('pointerover', (e) => {
  if (!stGrabbing() || stGrabPick || stBrowse || e.altKey) { if (stGrabEl && (stBrowse || e.altKey)) { stGrabEl.classList.remove('st-ghov'); stGrabEl = null; } return; } const t = e.target;
  if (stNavHit(t)) { if (stGrabEl) stGrabEl.classList.remove('st-ghov'); stGrabEl = null; return; }
  if (stGrabEl) stGrabEl.classList.remove('st-ghov'); stGrabEl = stOk(t) ? (t.closest('svg') || t) : null; if (stGrabEl) stGrabEl.classList.add('st-ghov');
}, true);
document.addEventListener('click', (e) => {
  if (!stGrabbing() || e.target.closest('.st-gbar, .st-gpop')) return;
  if (stBrowse || e.altKey || stNavHit(e.target)) { stGrabCancel(); return; }
  e.preventDefault(); e.stopPropagation();
  const t = stOk(e.target) ? (e.target.closest('svg') || e.target) : null; if (!t) return;
  stGrabSel(t, e.clientX, e.clientY);
}, true);
function stGrabSel(t, x, y) {
  document.querySelectorAll('.st-ghov, .st-gsel').forEach((n) => n.classList.remove('st-ghov', 'st-gsel'));
  document.querySelectorAll('.st-gpop').forEach((n) => n.remove());
  stGrabPick = t; t.classList.add('st-gsel');
  const r = t.getBoundingClientRect(), nm = (t.innerText || t.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
  const pop = h('div', { class: 'st-gpop', style: `left:${Math.min(window.innerWidth - 300, Math.max(8, x || r.left))}px;top:${Math.min(window.innerHeight - 70, (y || r.top) + 14)}px` },
    h('small', null, `${Math.round(r.width)}×${Math.round(r.height)} · ${nm || 'piece'}`),
    h('div', null,
      h('button', { type: 'button', class: 'st-b', onclick: () => { const p = stGrabPick.parentElement; if (stOk(p)) { const b = p.getBoundingClientRect(); stGrabSel(p, b.left, b.top); } } }, 'Bigger'),
      h('button', { type: 'button', class: 'st-b', onclick: () => { const c = stGrabPick.firstElementChild; if (c) { const b = c.getBoundingClientRect(); stGrabSel(c, b.left, b.top); } } }, 'Smaller'),
      h('button', { type: 'button', class: 'st-b st-gdone', onclick: () => stGrabAdd(stGrabPick) }, 'Add to Studio'),
      h('button', { type: 'button', class: 'st-b', onclick: () => { pop.remove(); stGrabPick.classList.remove('st-gsel'); stGrabPick = null; } }, 'Cancel')));
  document.body.append(pop);
}
function stGrabAdd(el) {
  el.classList.remove('st-gsel', 'st-ghov');
  const snap = stSnap(el); if (!snap) { vToast('That piece is too big to copy. Pick a smaller part.'); return; }
  const raw = (el.querySelector('h1, h2, h3, h4') || el).textContent.replace(/\s+/g, ' ').trim();
  const sec = el.closest('section.view'), page = sec ? sec.dataset.view : '';
  ST.lib.push({ id: 'g' + Date.now(), name: `${raw.slice(0, 30) || 'Piece'}${page ? ` · ${page}` : ''}`, ...snap }); ST.tab = 'site'; stSave(true);
  document.querySelectorAll('.st-gpop').forEach((n) => n.remove()); stGrabPick = null;
  vToast(`Added to Mockup Studio (${ST.lib.length} grabbed)`);
}
// remember the last real page (Grab opens it) and keep the studio full screen only on its own page
window.addEventListener('hashchange', () => {
  if (S.view !== 'studio') { document.body.classList.remove('st-on'); ST.lastView = location.hash.slice(1) || 'home'; stSave(); }
  try { if (sessionStorage.getItem('ml-grab') === '1' && S.view !== 'studio') { stGrabCancel(); stGrabOn(); } } catch (e) { /* storage off */ }
});
try { if (sessionStorage.getItem('ml-grab') === '1') setTimeout(stGrabOn, 500); } catch (e) { /* storage off */ }

// styles
document.head.append(h('style', null, `
  body.st-on .side, body.st-on .side-tog, body.st-on main.ml > header.bar, body.st-on footer, body.st-on .vx-slip-btn, body.st-grabbing .vx-slip-btn { display: none !important; }
  body.st-on .app { grid-template-columns: minmax(0, 1fr) !important; }
  body.st-on main.ml { max-width: none !important; padding: 0 !important; margin: 0 !important; }
  section[data-view="studio"] { padding: 0 !important; margin: 0 !important; max-width: none !important; }
  .st-app { display: flex; flex-direction: column; height: 100vh; background: var(--bg); }
  .st-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 8px 12px; border-bottom: 1px solid var(--line); background: var(--panel); }
  .st-ttl { margin: 0 6px; font-size: 1rem; } .st-sp { flex: 1; } .st-zl { font-size: .82rem; color: var(--muted); display: flex; align-items: center; gap: 4px; }
  .st-b { font: inherit; font-size: .82rem; font-weight: 600; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
  .st-b:hover { background: var(--item); } .st-b[aria-pressed="true"] { background: var(--accent); color: #fff; border-color: transparent; } .st-del { color: var(--bad); }
  .st-sel, .st-props input[type=number], .st-props input[type=text] { font: inherit; font-size: .82rem; padding: 5px 7px; border-radius: 7px; border: 1px solid var(--line); background: var(--field, var(--panel)); color: var(--fg); }
  .st-body { flex: 1; display: grid; grid-template-columns: 250px minmax(0, 1fr) 260px; min-height: 0; }
  .st-lib, .st-props { overflow: auto; padding: 12px; background: var(--panel); }
  .st-lib { border-right: 1px solid var(--line); } .st-props { border-left: 1px solid var(--line); }
  .st-tabs { display: flex; gap: 6px; margin-bottom: 10px; } .st-tabs button { flex: 1; font: inherit; font-size: .8rem; font-weight: 600; padding: 7px 6px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
  .st-tabs button[aria-pressed="true"] { background: var(--accent); color: #fff; border-color: transparent; }
  .st-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .st-li { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); cursor: grab; font-size: .78rem; font-weight: 600; text-align: center; user-select: none; }
  .st-li:hover { border-color: var(--accent); } .st-ico { font-size: 1.2rem; line-height: 1; }
  .st-glist { display: flex; flex-direction: column; gap: 8px; } .st-glist .st-li { align-items: stretch; text-align: left; }
  .st-pvw { max-height: 120px; overflow: hidden; pointer-events: none; border-radius: 6px; background: var(--panel); } .st-pv { pointer-events: none; }
  .st-x { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--line); background: var(--panel); color: var(--muted); cursor: pointer; line-height: 1; }
  .st-grab { width: 100%; font: inherit; font-weight: 700; padding: 10px; border-radius: 10px; border: 0; background: var(--accent); color: #fff; cursor: pointer; }
  .st-tip { font-size: .76rem; color: var(--muted); margin: 8px 0; line-height: 1.4; }
  .st-stage { overflow: auto; padding: 30px; background: repeating-conic-gradient(rgba(127,127,127,.06) 0 25%, transparent 0 50%) 0 0 / 22px 22px; }
  .st-scale { margin: 0 auto; }
  .st-page { position: relative; background: var(--bg); box-shadow: 0 2px 18px rgba(0,0,0,.22); overflow: hidden; color: var(--fg); }
  .st-it { position: absolute; box-sizing: border-box; cursor: move; }
  .st-it > .st-in { width: 100%; height: 100%; box-sizing: border-box; overflow: hidden; }
  .st-it:hover { outline: 1px dashed var(--accent); } .st-it.on { outline: 2px solid var(--accent); } .st-it.edit { cursor: text; outline: 2px solid #f59e0b; }
  .st-it.edit .st-in { overflow: visible; } .st-in[contenteditable="true"] * { cursor: text; }
  .st-part { outline: 2px solid #f59e0b !important; outline-offset: 1px; }
  .st-it.on2 { outline: 1px solid var(--accent); } .st-it.grp:hover { outline: 1px dashed var(--accent); }
  .st-gbox { position: absolute; z-index: 99990; border: 2px dashed var(--accent); pointer-events: none; box-sizing: border-box; }
  .st-gbox.is-grp { border-style: solid; } .st-gbox .st-h { pointer-events: auto; }
  .st-gtag { position: absolute; top: -22px; left: -2px; font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px 6px 0 0; background: var(--accent); color: #fff; }
  .st-marq { position: absolute; z-index: 99991; border: 1px solid var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); pointer-events: none; }
  .st-b:disabled { opacity: .45; cursor: default; } .st-b.st-grpb:not(:disabled) { border-color: var(--accent); color: var(--accent); }
  .st-gnote { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; font-size: .78rem; color: var(--muted); padding: 8px; margin-bottom: 8px; border: 1px dashed var(--accent); border-radius: 8px; }
  .st-h { position: absolute; width: 12px; height: 12px; background: #fff; border: 2px solid var(--accent); border-radius: 3px; z-index: 5; }
  .st-h-e { right: -7px; top: calc(50% - 6px); cursor: ew-resize; } .st-h-w { left: -7px; top: calc(50% - 6px); cursor: ew-resize; }
  .st-h-s { bottom: -7px; left: calc(50% - 6px); cursor: ns-resize; } .st-h-n { top: -7px; left: calc(50% - 6px); cursor: ns-resize; } .st-h-se { right: -7px; bottom: -7px; cursor: nwse-resize; }
  .st-t-text .st-in, .st-t-heading .st-in { line-height: 1.3; }
  .st-props h4 { margin: 14px 0 6px; font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); } .st-props h4:first-child { margin-top: 0; }
  .st-row { display: flex; align-items: center; gap: 6px; margin: 5px 0; font-size: .82rem; } .st-row > span { min-width: 82px; color: var(--muted); }
  .st-row input[type=number] { width: 70px; } .st-row input[type=color] { width: 36px; height: 28px; padding: 0; border: 1px solid var(--line); border-radius: 6px; background: none; }
  .st-mini { border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 1rem; }
  .st-xy { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; } .st-xy .st-row > span { min-width: 16px; } .st-xy input { width: 76px !important; }
  .st-pre { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
  .st-gbar { position: fixed; left: 50%; top: 10px; transform: translateX(-50%); z-index: 9999; display: flex; align-items: center; gap: 8px; padding: 8px 10px 8px 14px; border-radius: 12px; background: #111827; color: #fff; font-size: .85rem; box-shadow: 0 8px 30px rgba(0,0,0,.35); }
  .st-gbar { flex-wrap: wrap; max-width: calc(100vw - 20px); } .st-gbar.browsing { background: #1e3a8a; }
  .st-gbar .st-sel { background: #374151; color: #fff; border-color: transparent; max-width: 170px; }
  .st-gmode { display: flex; border-radius: 9px; overflow: hidden; border: 1px solid #4b5563; }
  .st-gmode button { font: inherit; font-size: .8rem; font-weight: 700; padding: 6px 11px; border: 0; background: transparent; color: #d1d5db; cursor: pointer; }
  .st-gmode button[aria-pressed="true"] { background: #f59e0b; color: #111827; }
  .st-ginfo { font-size: .78rem; color: #d1d5db; }
  body.st-grabbing main.ml { padding-top: 96px !important; } /* keep the page from hiding under the grab bar */
  body.st-grabbing:not(.st-browsing) main.ml { cursor: crosshair; } body.st-grabbing .side, body.st-grabbing main.ml > header.bar { cursor: auto; }
  .st-gbar .st-b { background: #374151; color: #fff; border-color: transparent; } .st-gdone { background: var(--accent) !important; color: #fff !important; border-color: transparent !important; }
  .st-ghov { outline: 2px dashed #f59e0b !important; outline-offset: 2px; cursor: crosshair !important; } .st-gsel { outline: 3px solid #f59e0b !important; outline-offset: 2px; }
  .st-gpop { position: fixed; z-index: 10000; display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line); box-shadow: 0 8px 30px rgba(0,0,0,.3); max-width: 300px; }
  .st-gpop small { color: var(--muted); } .st-gpop div { display: flex; gap: 6px; flex-wrap: wrap; }
  @media (max-width: 900px) { .st-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr auto; } .st-lib, .st-props { max-height: 30vh; } }
`));
