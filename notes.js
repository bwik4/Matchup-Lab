/*
 * Matchup Lab - Notes (betting + fantasy notes with stat lookup)
 * =============================================================
 * #notes : write on the left, look up any game / player on the right, and add stats to the notes by
 *   dragging them, pressing +, or checking games in a game log. One sheet can hold a whole slate.
 * #fnotes : Fantasy Notes, the same page for NFL / NBA fantasy (players, injuries, minutes). Its sheets have f: 1.
 * A stat is a small chip: click it for a color (base, green, yellow, red or any color) or to remove it.
 * Chips keep the numbers from the moment they were added.
 *
 * Saved in this browser (localStorage "ml-notes"). With a PRIVATE GitHub repo (the same one My Bets can
 * use, "ml-bets-repo") notes also sync between devices as notes.json. A public repo is refused.
 */
'use strict';
V_PAGES.push('notes', 'fnotes'); NEW_VIEWS.push('notes', 'fnotes'); SPORT_VIEWS.nba.push('fnotes'); ['nba', 'cfb', 'cbb'].forEach((sp) => SPORT_VIEWS[sp].push('notes')); SWITCH_VIEWS.push('notes');

document.head.append(h('style', null, `
  .nt { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
  body:has(section[data-view=notes]:not([hidden]), section[data-view=fnotes]:not([hidden])) .ml { max-width: none; } /* Notes use the whole screen width */
  .nt-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; } .nt-bar select { font: inherit; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--field); color: var(--fg); max-width: 100%; }
  .nt-b { font: inherit; font-size: .85rem; font-weight: 600; border: 1px solid var(--line); background: var(--panel); color: var(--fg); border-radius: 9px; padding: 7px 11px; cursor: pointer; } .nt-b:hover { background: var(--item); }
  .nt-b.pri { background: var(--accent); border-color: var(--accent); color: #fff; } .nt-b:disabled { opacity: .5; cursor: default; }
  .nt-new { display: flex; flex-wrap: wrap; gap: 8px; } .nt-new[hidden] { display: none; }
  .nt-top { display: flex; gap: 10px; align-items: center; } .nt-title { flex: 1; min-width: 0; font: 700 1.3rem var(--serif); border: 0; background: none; color: var(--fg); padding: 2px 0; }
  .nt-st { font-size: .78rem; color: var(--muted); white-space: nowrap; } .nt-st.bad { color: var(--bad); font-weight: 700; }
  .nt-tools { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 0 10px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--panel); z-index: 3; } .nt-tools .nt-b { padding: 5px 10px; }
  .nt-look-btn { display: none; }
  .nt-ed { min-height: 60vh; padding: 10px 2px 60px; outline: none; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 1rem; } .nt-ed:empty::before { content: attr(data-ph); color: var(--muted); }
  .nt-ed h2 { font-size: 1.12rem; font-weight: 700; margin: 18px 0 4px; padding-bottom: 4px; border-bottom: 1px solid var(--line); } .nt-ed h3 { font-size: 1rem; font-weight: 700; margin: 12px 0 2px; } .nt-ed > :first-child { margin-top: 0; }
  .nt-ed { --lg: 25px; } .nt-ed[data-lg=s] { --lg: 18px; } .nt-ed[data-lg=l] { --lg: 33px; } .nt-ed[data-lg=xl] { --lg: 42px; }
  .nt-ed h3[data-t]::before { content: attr(data-t); display: inline-grid; place-items: center; min-width: var(--lg); height: var(--lg); padding: 0 3px; border-radius: 99px; margin-right: 7px; font-size: calc(var(--lg) * .36); font-weight: 800; color: #fff; background: var(--k1, #55534e); border: 2px solid var(--k2, #8a8984); vertical-align: middle; box-sizing: border-box; }
  .nt-ed [data-z=s] { --lg: 18px; } .nt-ed [data-z=m] { --lg: 25px; } .nt-ed [data-z=l] { --lg: 33px; } .nt-ed [data-z=xl] { --lg: 42px; }
  .nt-ed .nt-tm, .nt-ed h3[data-t]::before { cursor: pointer; }
  .nt-tm.lg-on, .nt-ed h3[data-t].lg-on::before { background: var(--logo) center / contain no-repeat !important; border-color: transparent !important; color: transparent !important; }
  .nt-ed .nt-tm { display: inline-grid; place-items: center; min-width: var(--lg); height: var(--lg); padding: 0 3px; border-radius: 99px; margin: 0 2px; font-size: calc(var(--lg) * .36); font-weight: 800; color: #fff; background: var(--k1, #55534e); border: 2px solid var(--k2, #8a8984); vertical-align: middle; box-sizing: border-box; line-height: 1; user-select: all; }
  .nt-sc { display: grid; gap: 8px; } .nt-sc-g { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .nt-sc-c { display: flex; gap: 7px; align-items: center; font-size: .85rem; cursor: pointer; } .nt-sc-c input { width: 17px; height: 17px; accent-color: var(--accent); }
  .nt-tp { width: 330px; } .nt-tp-g { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; max-height: 300px; overflow-y: auto; } .nt-tp-i { --lg: 22px; display: flex; align-items: center; gap: 7px; border: 0; background: none; padding: 5px 6px; border-radius: 8px; font: inherit; font-size: .85rem; color: var(--fg); cursor: pointer; text-align: left; } .nt-tp-i:hover { background: var(--item); }
  .nt-tp-i .nt-tm { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 3px; border-radius: 99px; font-size: .5rem; font-weight: 800; color: #fff; background: var(--k1); border: 2px solid var(--k2); box-sizing: border-box; flex: none; }
  .nt-tp-s { display: flex; align-items: center; gap: 5px; border-top: 1px solid var(--line); padding-top: 8px; } .nt-tp-s span { font-size: .75rem; font-weight: 700; color: var(--muted); margin-right: auto; } .nt-tp-s .nt-b { padding: 4px 8px; font-size: .78rem; } .nt-tp-s .nt-b[aria-pressed=true] { background: var(--accent); border-color: var(--accent); color: #fff; }
  .nt-ed h3[data-pid] { font-weight: 400; } .nt-ed h3[data-pid] b { font-weight: 700; }
  .nt-ed span[data-s=s] { font-size: .85rem; } .nt-ed span[data-s=m] { font-size: 1rem; } .nt-ed span[data-s=l] { font-size: 1.25rem; } .nt-ed span[data-s=xl] { font-size: 1.6rem; }
  .nt-szp { flex-direction: column; align-items: stretch; gap: 6px; } .nt-szp > div { display: flex; gap: 6px; align-items: center; } .nt-szp > div > span { width: 92px; font-size: .78rem; font-weight: 700; color: var(--muted); } .nt-szp .nt-b[aria-pressed=true] { background: var(--accent); border-color: var(--accent); color: #fff; }
  .nt-ed ul { margin: 2px 0; padding-left: 22px; white-space: normal; } .nt-ed li { white-space: pre-wrap; } .nt-ed .nt-bet { border-left: 3px solid var(--accent); padding-left: 9px; margin: 4px 0; font-weight: 600; }
  .nt-chip { --c: var(--muted); display: inline-block; max-width: 100%; line-height: 1.35; margin: 1px 0; vertical-align: baseline; background: color-mix(in srgb, var(--c) 11%, transparent); border: 1px solid color-mix(in srgb, var(--c) 38%, transparent); border-radius: 6px; padding: 1px 6px; font-size: .84em; cursor: pointer; white-space: normal; }
  .nt-ed .nt-chip:not([data-x]) { width: max-content; } .nt-chip .nt-rkp { white-space: nowrap; }
  @media (min-width: 761px) { .nt-ed .nt-chip:not([data-x]):not(.editing) { white-space: nowrap; } }
  .nt-rkp { display: inline-block; padding: 0 6px; margin: 0 1px; border-radius: 999px; font-weight: 700; font-size: .92em; line-height: 1.3; color: var(--rc); background: color-mix(in srgb, var(--rc) 16%, transparent); }
  .nt-chip b { font-weight: 700; } .nt-chip[data-c=g] { --c: #13804f; } .nt-chip[data-c=y] { --c: #d19a00; } .nt-chip[data-c=r] { --c: #c53030; } .nt-chip[data-c]:not([data-c=""]) { background: color-mix(in srgb, var(--c) 20%, transparent); border-color: color-mix(in srgb, var(--c) 60%, transparent); }
  .nt-chip.editing { cursor: text; outline: 2px solid var(--accent); outline-offset: 1px; background: var(--panel); } .nt-chip.flash { outline: 2px solid var(--accent); outline-offset: 1px; } .nt-chip:hover { border-color: var(--accent); }
  .nt-pop { position: absolute; z-index: 80; display: flex; gap: 7px; align-items: center; background: var(--panel); border: 1px solid var(--line); border-radius: 11px; padding: 8px 10px; box-shadow: 0 8px 26px rgba(15, 23, 42, .22); }
  .nt-sw { width: 27px; height: 27px; border-radius: 50%; border: 2px solid var(--line); cursor: pointer; padding: 0; background: var(--c, var(--soft)); } .nt-sw[aria-pressed=true] { box-shadow: 0 0 0 2px var(--panel), 0 0 0 4px var(--accent); }
  .nt-any { position: relative; display: inline-grid; background: conic-gradient(#e33, #ea0, #3b3, #2ac, #64d, #e3a, #e33); } .nt-any input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
  .nt-caret { position: fixed; width: 3px; background: var(--accent); border-radius: 2px; z-index: 70; pointer-events: none; } .nt-ed.over { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent); border-radius: 8px; }
  .nt-lk { position: sticky; top: 14px; max-height: calc(100vh - 28px); overflow-y: auto; } .nt-lk > .nt-x { display: none; }
  .nt-q { width: 100%; font: inherit; font-size: 16px; padding: 10px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--field); color: var(--fg); }
  .nt-addas { display: flex; gap: 8px; align-items: center; margin: 10px 0 12px; font-size: .8rem; color: var(--muted); } .nt-addas .nt-sw { width: 22px; height: 22px; }
  .nt-i { display: flex; width: 100%; align-items: center; gap: 9px; padding: 8px 4px; border: 0; border-bottom: 1px solid var(--line); background: none; font: inherit; font-size: .9rem; color: var(--fg); text-align: left; cursor: pointer; } .nt-i:hover { background: var(--item); } .nt-i small { margin-left: auto; color: var(--muted); white-space: nowrap; }
  .nt-h { display: flex; align-items: center; gap: 9px; margin: 10px 0; } .nt-h b { font-size: 1.08rem; } .nt-h small { display: block; color: var(--muted); } .nt-h .nt-b { margin-left: auto; white-space: nowrap; }
  .nt-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--line); overflow-x: auto; } .nt-tabs button { font: inherit; font-size: .87rem; border: 0; background: none; color: var(--muted); padding: 8px 9px; cursor: pointer; border-bottom: 2px solid transparent; } .nt-tabs button[aria-pressed=true] { color: var(--fg); font-weight: 700; border-color: var(--fg); }
  .nt-lk h4 { display: flex; align-items: center; gap: 8px; margin: 14px 0 3px; font-size: .9rem; } .nt-hit-c { display: flex; gap: 8px; align-items: center; margin: 4px 0 2px; font-size: .85rem; color: var(--muted); } .nt-hit-s { font: inherit; font-size: .85rem; padding: 7px 9px; border-radius: 9px; border: 1px solid var(--line); background: var(--field); color: var(--fg); max-width: 55%; } .nt-hit-l { width: 86px; padding: 7px 9px; }
  .nt-lk .nt-hit-t { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 10px; margin: 10px 0 4px; } .nt-lk .nt-hit-t .v { font-size: 1.3rem; } .nt-hit-add { margin: 2px 0 6px; } .nt-hit-ch { position: relative; min-height: 150px; }
  .nt-lk h4 .seg button { padding: 3px 11px; font-size: .8rem; font-weight: 600; }
  .nt-r { display: flex; align-items: center; gap: 9px; padding: 5px 3px; border-bottom: 1px solid var(--line); font-size: .87rem; cursor: grab; } .nt-r:hover { background: var(--item); } .nt-r > span:first-of-type { flex: 1; min-width: 0; } .nt-r > b { text-align: right; }
  .nt-win { display: flex; align-items: center; gap: 8px; margin: 2px 0 4px; } .nt-win small { color: var(--muted); } .nt-win .seg button { padding: 3px 11px; font-size: .8rem; }
  .nt-2 { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; } .nt-2 > .nt-r { min-width: 0; } .nt-2 > .nt-r > span:first-of-type { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nt-dv { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 3px 0; white-space: pre; } .nt-dv .vx-rkp { margin-left: 1px; }
  .nt-r input { width: 18px; height: 18px; flex: none; accent-color: var(--accent); } .nt-r small { color: var(--muted); } .nt-p { font: inherit; font-weight: 700; width: 28px; height: 28px; flex: none; border: 0; border-radius: 8px; background: var(--side-active); color: var(--accent); cursor: pointer; }
  .nt-dep { display: flex; flex-wrap: wrap; gap: 6px; margin: 2px 0 8px; } .nt-dep button { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: .8rem; font-weight: 600; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); color: inherit; cursor: pointer; } .nt-dep button[aria-pressed=true] { background: var(--accent, #1e3a6e); color: #fff; border-color: transparent; } .nt-pn { max-width: 104px; overflow: hidden; text-overflow: ellipsis; } .nt-pn small { color: var(--muted); }
  .nt-gl { margin: 2px 0 4px; } .nt-gl table { width: 100%; font-size: .8rem; } .nt-gl { overflow-x: auto; max-width: 100%; } .nt-gl th, .nt-gl td { padding: 6px 3px; white-space: nowrap; position: static !important; left: auto !important; } .nt-gl th:first-child, .nt-gl td:first-child { padding-left: 2px; width: 18px; } .nt-gl td:last-child { padding-right: 0; } .nt-gl tr { cursor: grab; } .nt-gl tbody tr:hover { background: var(--item); } .nt-gl .nt-p { width: 28px; height: 26px; } .nt-gl input { margin: 0; }
  .nt-sel { position: sticky; bottom: -18px; display: flex; gap: 8px; background: var(--panel); padding: 10px 0 16px; } .nt-sel .pri { flex: 1; padding: 10px; } .nt-set { display: grid; gap: 8px; }
  .nt-r > input + span:first-of-type { flex: none; white-space: nowrap; } .nt-r input ~ b { flex: 1; min-width: 0; }
  body:has(section[data-view=notes]:not([hidden]), section[data-view=fnotes]:not([hidden])) .vx-slip-btn { display: none; }
  .nt-ed .nt-chip[data-c=inj] { background: none; border-color: transparent; padding: 0 1px; margin: 0; font-size: 1em; color: #d31f1f; } .nt-chip[data-c=inj] b, .nt-tools .nt-inj { font-weight: 800; } .nt-tools .nt-inj { color: #d31f1f; }
  /* chance to play: a ring filled to the percent. Auto color = green 70%+, grey 35-69%, red under 35% */
  body .nt-chip[data-x=ctp][data-c] { --p: 0; display: inline-grid; place-items: center; width: 3.1em; height: 3.1em; padding: 0; margin: 0 2px; border: 0; border-radius: 50%; vertical-align: middle; font-size: .7em; color: var(--c);
    background: radial-gradient(closest-side, var(--panel) 82%, transparent 84% 100%), conic-gradient(var(--c) calc(var(--p) * 1%), color-mix(in srgb, var(--c) 18%, transparent) 0); }
  .nt-chip[data-x=ctp] b { font-weight: 800; letter-spacing: -.02em; } .nt-chip[data-x=ctp]:hover { outline: 2px solid var(--accent); outline-offset: 1px; }
  .nt-ctp-pop { flex-wrap: wrap; max-width: 330px; } .nt-ctp-pop .nt-q { width: 84px; padding: 7px 9px; } .nt-ctp-pop .nt-b[aria-pressed=true] { background: var(--accent); border-color: var(--accent); color: #fff; } .nt-ctp-pop .row { display: flex; gap: 7px; align-items: center; width: 100%; }
  .nt-ed hr { --w: 2px; --l: 100%; --c: var(--line); width: var(--l); height: calc(var(--w) + 12px); margin: 6px 0; padding: 6px 0; border: 0; border-radius: 3px; background: var(--c); background-clip: content-box; cursor: pointer; }
  .nt-ed hr:hover { outline: 2px dashed color-mix(in srgb, var(--accent) 55%, transparent); outline-offset: 0; }
  .nt-hrb { display: inline-block; width: 18px; height: 2px; background: currentColor; border-radius: 2px; vertical-align: middle; } .nt-hrp > div > span { width: 74px; } .nt-hrp .nt-sw { flex: none; width: 27px; }
  .nt-ros { width: 300px; } .nt-ros-l { display: grid; max-height: 360px; overflow-y: auto; }
  .nt-ros-i { display: flex; align-items: center; gap: 9px; width: 100%; padding: 7px 6px; border: 0; border-bottom: 1px solid var(--line); background: none; font: inherit; font-size: .9rem; color: var(--fg); text-align: left; cursor: pointer; } .nt-ros-i:hover { background: var(--item); }
  .nt-ros-i small { margin-left: auto; color: var(--muted); white-space: nowrap; }
  .nt-ros-i .nt-tm { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 3px; border-radius: 99px; font-size: .52rem; font-weight: 800; color: #fff; background: var(--k1); border: 2px solid var(--k2); box-sizing: border-box; flex: none; }
  .nt-here { position: absolute; width: 2px; background: var(--accent); border-radius: 2px; pointer-events: none; }
  .nt-gr { display: block; font-size: .78rem; color: var(--muted); }
  .nt-lbs { display: contents; } .nt-tools .nt-newlb { border-style: dashed; color: var(--muted); } .nt-caret-dn { font-size: .7em; color: var(--muted); }
  .nt-lm { flex-direction: column; align-items: stretch; gap: 8px; width: 260px; padding: 10px 12px; } .nt-lm-h { font-weight: 700; font-size: .9rem; } .nt-lm-l { display: flex; flex-wrap: wrap; gap: 6px; max-height: 260px; overflow-y: auto; } .nt-lm-i { border: 0; background: none; padding: 0; cursor: pointer; font: inherit; } .nt-lm-i .nt-chip { font-size: .86rem; } .nt-lm-e { margin: 0; color: var(--muted); font-size: .85rem; } .nt-lm-f { display: flex; flex-wrap: wrap; gap: 6px; border-top: 1px solid var(--line); padding-top: 8px; } .nt-lm-f .nt-b { padding: 5px 10px; } .nt-lp .nt-lm-h { margin-bottom: -2px; } .nt-lp { flex-direction: column; align-items: stretch; width: 290px; gap: 10px; padding: 12px; } .nt-lp form { display: grid; gap: 10px; } .nt-lp .nt-bar { gap: 8px; } .nt-lp .pri { margin-left: auto; }
  .nt-ll { display: grid; max-height: 210px; overflow-y: auto; border-top: 1px solid var(--line); padding-top: 4px; } .nt-ll > div { display: flex; align-items: center; gap: 8px; padding: 4px 0; } .nt-ll .nt-b { padding: 4px 9px; } .nt-ll .nt-chip { margin-right: auto; cursor: default; overflow-wrap: anywhere; }
  .nt-back { font: inherit; font-size: .85rem; font-weight: 600; color: var(--accent); background: none; border: 0; padding: 4px 0; cursor: pointer; }
  @media (max-width: 900px) {
    .nt { grid-template-columns: minmax(0, 1fr); } .nt-look-btn { display: block; margin-left: auto; } .nt-lk { display: none; }
    .nt-lk.open { display: block; position: fixed; z-index: 75; left: 0; right: 0; top: auto; bottom: 0; max-height: 78vh; border-radius: 18px 18px 0 0; padding-bottom: calc(18px + env(safe-area-inset-bottom)); box-shadow: 0 0 0 100vmax rgba(15, 23, 42, .38); }
    .nt-lk > .nt-x { display: block; margin: 0 0 8px auto; } .nt-p { width: 36px; height: 34px; } .nt-r { padding: 7px 2px; } .nt-sw { width: 32px; height: 32px; } .nt-addas .nt-sw { width: 28px; height: 28px; }
  }`));

// ---------------------------------------------------------------- storage
const NT = { key: 'ml-notes', all: tStore.get('ml-notes', []), open: tStore.get('ml-notes-open', {}), c: '', look: {}, sel: new Map(), shell: null, range: null, drag: null, msg: '', timer: null, busy: false };
const ntTok = () => { try { return localStorage.getItem('ml-gh-token') || ''; } catch (e) { return ''; } };
const ntRepo = () => String(tStore.get('ml-bets-repo', '') || '');
const ntF = () => S.view === 'fnotes', ntOn = () => S.view === 'notes' || ntF(), ntK = () => `${ntF() ? 'f-' : ''}${S.sport}`;
const ntSheets = (sp) => NT.all.filter((n) => n.sp === sp && !n.del && !!n.f === ntF()).sort((a, b) => b.at - a.at);
const ntCur = () => { const L = ntSheets(S.sport); return L.find((n) => n.id === NT.open[ntK()]) || L[0] || null; };
function ntStore() {
  let ok = true; try { localStorage.setItem(NT.key, JSON.stringify(NT.all)); } catch (e) { ok = false; }
  tStore.set('ml-notes-open', NT.open); return ok;
}
function ntStatus(t, bad) { NT.msg = t; const e = ntQ('.nt-st'); if (e) { e.textContent = t; e.classList.toggle('bad', !!bad); } }
function ntTouch(n) {
  n.ts = Date.now();
  if (!ntStore()) { ntStatus('Not saved: browser storage is off or full', true); return; }
  ntStatus(ntTok() && ntRepo() ? 'Saving…' : 'Saved On This Device');
  clearTimeout(NT.timer); NT.timer = setTimeout(ntSync, 3500);
}
// what the editor holds -> plain, safe HTML (only the tags and attributes the notes use)
const NT_OK = { DIV: ['class'], P: [], H2: ['data-g'], H3: ['data-pid', 'data-t', 'data-z'], UL: [], LI: [], B: [], STRONG: [], I: [], EM: [], U: [], BR: [], HR: [], SPAN: ['class', 'data-c', 'data-x', 'data-s', 'data-rn', 'data-ro'] };
function ntClean(src) {
  const out = document.createDocumentFragment();
  src.childNodes.forEach((n) => {
    if (n.nodeType === 3) { out.append(n.data); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'SPAN' && n.classList.contains('nt-rkp')) { out.append(`(${n.textContent})`); return; }
    const kids = ntClean(n), ok = NT_OK[n.tagName], chip = n.tagName === 'SPAN' && n.classList.contains('nt-chip'), sz = n.tagName === 'SPAN' && !chip && /^(s|m|l|xl)$/.test(n.getAttribute('data-s') || ''), tm = n.tagName === 'SPAN' && n.classList.contains('nt-tm') && /^[\w&.' -]{1,10}$/.test(n.getAttribute('data-t') || '');
    if (!ok || (n.tagName === 'SPAN' && !chip && !sz && !tm)) { out.append(kids); return; }
    if (n.tagName === 'HR') { const e = document.createElement('hr'), c = n.getAttribute('data-c') || '', w = n.getAttribute('data-w') || '', l = n.getAttribute('data-l') || '';
      if (/^(|g|y|r|#[0-9a-f]{6})$/i.test(c)) e.setAttribute('data-c', c); if (/^[1-8]$/.test(w)) e.setAttribute('data-w', w); if (/^(25|50|75|100)$/.test(l)) e.setAttribute('data-l', l); out.append(e); return; }
    if (sz) { const e = document.createElement('span'); e.setAttribute('data-s', n.getAttribute('data-s')); e.append(kids); out.append(e); return; }
    if (tm) { const e = document.createElement('span'); e.className = 'nt-tm'; e.setAttribute('data-t', n.getAttribute('data-t')); if (/^(s|m|l|xl)$/.test(n.getAttribute('data-z') || '')) e.setAttribute('data-z', n.getAttribute('data-z')); e.textContent = n.getAttribute('data-t'); out.append(e); return; }
    const e = document.createElement(n.tagName); e.append(kids);
    ok.forEach((a) => { let v = n.getAttribute(a); if (v == null) return; if (a === 'class') v = chip ? 'nt-chip' : v.split(/\s+/).filter((c) => c === 'nt-row' || c === 'nt-bet').join(' '); if (v !== '' || a === 'data-c') e.setAttribute(a, v); });
    out.append(e);
  });
  return out;
}
const ntHtml = (ed) => h('div', null, ntClean(ed)).innerHTML;
function ntColor(c, v) { c.dataset.c = v; if (/^#[0-9a-f]{6}$/i.test(v)) c.style.setProperty('--c', v); else c.style.removeProperty('--c'); }
// chance to play ring: the number is the chip's text, the ring fills to it
const ntCtpPct = (c) => Math.max(0, Math.min(100, parseInt(c.textContent, 10) || 0));
const ntCtpAuto = (p) => (p >= 70 ? '#13804f' : p >= 35 ? 'var(--muted)' : '#c53030');
function ntCtpPaint(c) { const p = ntCtpPct(c); c.style.setProperty('--p', p); if (!c.dataset.c) c.style.setProperty('--c', ntCtpAuto(p)); c.title = `${p}% chance to play`; }
function ntCtpPop(c) {
  ntPopClose();
  const set = (v) => { const p = Math.max(0, Math.min(100, Math.round(Number(v) || 0))); c.firstChild.textContent = `${p}%`; ntCtpPaint(c); ntSaveEd(); };
  const n = h('input', { class: 'nt-q', type: 'number', inputmode: 'numeric', min: '0', max: '100', step: '1', value: ntCtpPct(c), 'aria-label': 'Percent chance to play', oninput: (e) => set(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); ntPopClose(); } } });
  const auto = h('button', { type: 'button', class: 'nt-b', 'aria-pressed': String(!c.dataset.c), onclick: () => { ntColor(c, ''); ntCtpPaint(c); ntSaveEd(); ntPopClose(); } }, 'Auto Color');
  const p = h('div', { class: 'nt-pop nt-ctp-pop', role: 'group', 'aria-label': 'Chance to play' },
    h('div', { class: 'row' }, h('b', null, '% To Play'), n, h('span', { style: 'flex:1' }), h('button', { type: 'button', class: 'nt-b', onclick: () => { c.remove(); ntSaveEd(); ntPopClose(); } }, 'Remove')),
    h('div', { class: 'row' }, auto, ntSwatches(c.dataset.c || '', (v, done) => { ntColor(c, v); ntCtpPaint(c); ntSaveEd(); if (done) ntPopClose(); }).slice(1)));
  ntPlace(p, c); n.focus({ preventScroll: true }); n.select();
}
function ntCtp() { if (!ntEd()) return; ntTag('50%', ''); const c = NT.lastTag; if (!c || !c.isConnected) return; c.dataset.x = 'ctp'; ntCtpPaint(c); ntSaveEd(); ntCtpPop(c); }
// section lines: thickness (data-w px), length (data-l %), color (data-c, blank = the normal line color)
function ntHrPaint(x) {
  x.contentEditable = 'false'; const c = x.dataset.c || '';
  x.style.setProperty('--c', /^#/.test(c) ? c : c ? NT_HEX[c] : 'var(--line)'); x.style.setProperty('--w', `${x.dataset.w || 2}px`); x.style.setProperty('--l', `${x.dataset.l || 100}%`);
}
function ntHrPop(x) {
  ntPopClose();
  const set = (k, v) => { x.dataset[k] = v; ntHrPaint(x); ntSaveEd(); draw(); };
  const p = h('div', { class: 'nt-pop nt-szp nt-hrp', role: 'group', 'aria-label': 'Line' });
  const row = (t, kids) => h('div', null, h('span', null, t), kids);
  const opt = (k, v, t, def) => h('button', { type: 'button', class: 'nt-b', 'aria-pressed': String((x.dataset[k] || def) === v), onmousedown: ntKeep, onclick: () => set(k, v) }, t);
  const draw = () => tRC(p, [
    row('Thickness', [['1', 'Thin'], ['2', 'Normal'], ['4', 'Thick'], ['6', 'Heavy']].map(([v, t]) => opt('w', v, t, '2'))),
    row('Length', [['25', '¼'], ['50', '½'], ['75', '¾'], ['100', 'Full']].map(([v, t]) => opt('l', v, t, '100'))),
    row('Color', ntSwatches(x.dataset.c || '', (v) => set('c', v))),
    row('', h('button', { type: 'button', class: 'nt-b', onmousedown: ntKeep, onclick: () => { const nx = x.nextSibling; x.remove(); if (nx && nx.nodeType === 1 && nx.tagName === 'DIV' && !nx.textContent && nx.childNodes.length <= 1) nx.remove(); ntSaveEd(); ntPopClose(); } }, 'Remove'))]);
  draw(); ntPlace(p, x);
}
function ntRule() {
  const ed = ntEd(); if (!ed) return;
  const x = h('hr', { 'data-c': '', 'data-w': '2', 'data-l': '100' }), nx = h('div', null, h('br'));
  const s = NT.range && ed.contains(NT.range.startContainer) ? NT.range.startContainer : null; let at = s; while (at && at !== ed && at.parentNode !== ed) at = at.parentNode;
  if (at && at !== ed) at.after(x, nx); else ed.append(x, nx);
  ntHrPaint(x); const r = document.createRange(); r.setStart(nx, 0); r.collapse(true); ed.focus(); const z = getSelection(); z.removeAllRanges(); z.addRange(r); NT.range = r.cloneRange(); ntSaveEd();
}
function ntHydrate(ed) {
  ed.querySelectorAll('.nt-chip').forEach((c) => { c.contentEditable = 'false'; c.draggable = true; ntColor(c, c.dataset.c || ''); if (c.dataset.x === 'ctp') ntCtpPaint(c); else ntPillify(c); });
  ed.querySelectorAll('h3[data-t]').forEach((x) => { const i = TI(x.dataset.t); x.style.setProperty('--k1', i.color); x.style.setProperty('--k2', i.color2); withLogo(x, x.dataset.t, S.sport, () => x.classList.add('lg-on')); });
  ed.querySelectorAll('[data-z]').forEach((x) => { if (!/^(s|m|l|xl)$/.test(x.dataset.z)) delete x.dataset.z; });
  ed.querySelectorAll('h3[data-pid]').forEach((x) => {
    if (![...x.children].some((c) => c.tagName === 'B')) { // name in bold (older notes had the whole line as plain text)
      const lead = []; for (const c of [...x.childNodes]) { if (c.nodeType === 1 && c.classList.contains('nt-chip')) break; lead.push(c); }
      const t = lead[lead.length - 1]; if (t && t.nodeType === 3 && /\s$/.test(t.data)) { const k = t.data.replace(/\s+$/, '').length; if (k) t.splitText(k); else lead.pop(); }
      if (lead.length) { const b = h('b'); x.prepend(b); b.append(...lead); }
    }
    const l = x.lastChild; if (!l || l.nodeType !== 3 || !/\s$/.test(l.data)) x.append(' ');
  });
  ed.querySelectorAll('hr').forEach(ntHrPaint);
  ed.querySelectorAll('.nt-tm').forEach((x) => { const i = TI(x.dataset.t); x.contentEditable = 'false'; x.style.setProperty('--k1', i.color); x.style.setProperty('--k2', i.color2); withLogo(x, x.dataset.t, S.sport, () => x.classList.add('lg-on')); });
  ed.querySelectorAll('h2[data-g]').forEach((x) => { if (x.querySelector('.nt-tm')) return; const g = vGames(S.sport).find((k) => String(k.game_id) === x.dataset.g); if (!g) return;
    const plain = `${TI(g.away_team).nick || g.away_team} @ ${TI(g.home_team).nick || g.home_team}`; if (x.textContent.trim() === plain) x.replaceWith(ntGameH2(g)); });
  ed.dataset.lg = tStore.get('ml-notes-logo', 'm');
}
function ntLoad(ed, html) { const d = new DOMParser().parseFromString(html || '', 'text/html'); ed.replaceChildren(ntClean(d.body)); ntHydrate(ed); }

// ---------------------------------------------------------------- sync (private repo only)
async function ntSync() {
  const tok = ntTok(), repo = ntRepo();
  if (NT.busy || !tok || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return;
  NT.busy = true; let again = false;
  const hd = { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' }, api = `https://api.github.com/repos/${repo}`;
  try {
    const info = await fetch(api, { headers: hd, cache: 'no-store' });
    if (!info.ok) throw new Error('Can\'t reach that repo. Check its name and your key');
    if (!(await info.json()).private) throw new Error('That repo is public, so notes weren\'t sent');
    const r = await fetch(`${api}/contents/notes.json`, { headers: hd, cache: 'no-store' });
    if (!r.ok && r.status !== 404) throw new Error(`GitHub error ${r.status}`);
    const cur = r.ok ? await r.json() : null;
    const remote = cur ? JSON.parse(decodeURIComponent(escape(atob(cur.content.replace(/\n/g, ''))))) : [];
    const byId = new Map(NT.all.map((n) => [n.id, n])); let redraw = false;
    remote.forEach((x) => {
      const me = byId.get(x.id);
      if (!me) { NT.all.push({ ...x, s: x.ts }); redraw = true; return; }
      if (x.ts <= me.ts) return;
      // both changed since the last sync: keep this device's version as a copy
      if (me.ts > (me.s || 0) && !me.del && !x.del && me.html !== x.html) NT.all.push({ ...me, id: `${me.id}c${Date.now().toString(36)}`, title: `${me.title} (Copy)`, s: 0 });
      Object.assign(me, x, { del: !!x.del, s: x.ts }); redraw = true;
    });
    const want = NT.all.map(({ s, ...n }) => n), sent = new Map(want.map((n) => [n.id, n.ts]));
    const rem = new Map(remote.map((x) => [x.id, x.ts]));
    if (want.some((n) => rem.get(n.id) !== n.ts)) {
      const p = await fetch(`${api}/contents/notes.json`, { method: 'PUT', headers: hd, body: JSON.stringify({ message: 'Update notes', content: btoa(unescape(encodeURIComponent(JSON.stringify(want)))), ...(cur ? { sha: cur.sha } : {}) }) });
      if (p.status === 409) again = true; else if (!p.ok) throw new Error(p.status === 403 || p.status === 404 ? 'Your key can\'t save to that repo' : `GitHub error ${p.status}`);
    }
    if (!again) { NT.all.forEach((n) => { if (sent.has(n.id)) n.s = sent.get(n.id); }); if (NT.all.some((n) => n.ts !== n.s)) again = true; else ntStatus('Synced'); }
    ntStore(); if (redraw && ntOn()) ntMount(true);
  } catch (e) { ntStatus(/GitHub|repo|key/.test(e.message) ? `${e.message}. Saved on this device` : 'Offline. Saved on this device', true); }
  NT.busy = false; if (again) { clearTimeout(NT.timer); NT.timer = setTimeout(ntSync, 1500); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && NT.all.some((n) => n.ts !== n.s)) ntSync(); });
window.addEventListener('online', ntSync);

// ---------------------------------------------------------------- adding stats to the notes
// item: { l: label, v: value, pid?, name?, team?, pos? }
const ntQ = (x) => { const r = vRoot(); return ntOn() && r ? r.querySelector(x) : null; }, ntEd = () => ntQ('.nt-ed');
const ntTxt = (it, named) => `${named && it.name ? `${it.name} ` : ''}${it.l}`;
function ntChip(it, named) {
  const c = h('span', { class: 'nt-chip', 'data-c': '', ...(it.rn ? { 'data-rn': it.rn } : {}), ...(it.ro ? { 'data-ro': '1' } : {}) }, `${ntTxt(it, named)} `, h('b', null, it.v));
  ntColor(c, NT.c); c.contentEditable = 'false'; c.draggable = true; ntPillify(c); return c;
}
// ranks in a stat show as colored pills in the note: "(17th)" is saved as text and drawn as a pill.
// data-rn = how many teams are ranked (for the color), data-ro = offense rank (1st = green)
const NT_ORD = /\((\d+)(st|nd|rd|th)\)/g;
function ntPillify(c) {
  // stats added before pills existed: use the sport's team count (and treat Points Scored as an offense rank)
  const n = Number(c.dataset.rn) || ({ nfl: 32, nba: 30, cfb: 136, cbb: 365 })[S.sport]; if (!n || c.dataset.x || c.querySelector('.nt-rkp')) return;
  if (!c.dataset.rn && /Points Scored/.test(c.firstChild && c.firstChild.nodeType === 3 ? c.firstChild.data : '')) c.dataset.ro = '1';
  const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), list = []; for (let t = tw.nextNode(); t; t = tw.nextNode()) list.push(t);
  list.filter((t) => /\(\d+(st|nd|rd|th)\)/.test(t.data)).forEach((t) => {
    const f = document.createDocumentFragment(), str = t.data; let last = 0;
    str.replace(NT_ORD, (m, num, suf, at) => {
      f.append(str.slice(last, at)); const r = Number(num);
      const sp = document.createElement('span'); sp.className = 'nt-rkp'; sp.style.setProperty('--rc', vRkColor(c.dataset.ro ? n + 1 - r : r, n)); sp.textContent = `${num}${suf}`;
      f.append(sp); last = at + m.length; return m;
    });
    f.append(str.slice(last)); t.replaceWith(f);
  });
}
function ntUnpill(c) { c.querySelectorAll('.nt-rkp').forEach((x) => x.replaceWith(`(${x.textContent})`)); c.normalize(); }
const ntChipTxt = (c) => { const x = c.cloneNode(true); ntUnpill(x); return x.textContent; };
function ntHeadOf(ed, node) { let e = node; while (e && e.parentNode !== ed) e = e.parentNode; while (e && !/^H[23]$/.test(e.tagName || '')) e = e.previousSibling; return e; }
function ntSaveEd(e) { const n = ntCur(), ed = ntEd(); if (n && ed && ed.dataset.id === n.id) { n.html = ntHtml(ed); ntSnap(n.id, n.html, false, !!(e && e.type === 'input')); ntTouch(n); } }
// undo / redo history per note (this visit). Typing within ~0.8s counts as one step, like Google Docs.
NT.hist = {};
function ntSnap(id, html, init, typing) {
  const H = NT.hist[id] || (NT.hist[id] = { u: [], r: [], last: null, t: 0 });
  if (init || H.last == null) { if (H.last == null) H.last = html; return; }
  if (html === H.last) return;
  // typing merges into one step; anything done with a button (a stat, label, player, line) is always its own step
  const now = Date.now(); if (!typing || now - H.t > 800) { H.u.push(H.last); if (H.u.length > 300) H.u.shift(); }
  H.last = html; H.t = typing ? now : 0; H.r = [];
}
function ntUndo(redo) {
  const n = ntCur(), ed = ntEd(); if (!n || !ed) return;
  const H = NT.hist[n.id], from = H && (redo ? H.r : H.u), to = H && (redo ? H.u : H.r);
  if (!from || !from.length) { vToast(redo ? 'Nothing to redo' : 'Nothing to undo'); return; }
  ntPopClose(); to.push(H.last); const html = from.pop(); ntLoad(ed, html); n.html = ntHtml(ed); H.last = n.html; H.t = 0; ntTouch(n);
  ed.focus(); const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); const z = getSelection(); z.removeAllRanges(); z.addRange(r); ntSetR(r.cloneRange()); ntHere();
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || !e.target.closest || !e.target.closest('.nt-ed')) return;
  const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); ntUndo(e.shiftKey); } else if (k === 'y') { e.preventDefault(); ntUndo(true); }
}, true);
// --- fantasy notes: your fantasy roster, tap a player to drop in his name heading with his team logo ---
function ntRosterPop(btn) {
  const open = document.querySelector('.nt-ros'); ntPopClose(); if (open) return;
  const sp = S.sport, nfl = sp === 'nfl', L = nfl ? nlLoad() : lgLoad();
  const p = h('div', { class: 'nt-pop nt-lm nt-ros', role: 'menu', 'aria-label': 'My fantasy roster' }, h('div', { class: 'nt-lm-h' }, 'My Roster'));
  if (!L || L.state !== 'ok') { p.append(h('p', { class: 'nt-lm-e' }, L && L.state === 'loading' ? 'Loading your league… tap again in a second.' : 'Connect your ESPN league to see your roster here.')); ntPlace(p, btn); return; }
  const me = nfl ? S.nlMe : S.lgMe, order = nfl ? NL_SLOT_ORDER : SLOT_ORDER, U = tUni(sp), pidOf = nfl ? nlPid : lgPidMap();
  const list = L.rosters.filter((x) => x.team_id === me).sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot)).map((x) => {
    let pid = null; try { pid = pidOf(x); } catch (e) { pid = null; }
    const up = pid != null ? U.byPid.get(String(pid)) : null;
    return { pid: up ? up.pid : `e${x.espn_id}`, name: up ? up.name : x.player, team: up ? up.team : x.pro_team, pos: up ? up.pos : String(x.position || x.positions || '').split('/')[0], slot: x.slot };
  });
  p.append(h('div', { class: 'nt-ros-l' }, list.map((it) => h('button', { type: 'button', role: 'menuitem', class: 'nt-ros-i', onmousedown: ntKeep,
    onclick: () => { ntPopClose(); ntAddHead(h('h3', { 'data-pid': it.pid, 'data-t': it.team }, h('b', null, `${it.name} (${it.pos})`), ' '), 3, () => ntPlayerHead(it)); } },
    ntTm(it.team), h('b', null, it.name), h('small', null, it.slot === 'BE' ? 'Bench' : it.slot === 'RB/WR/TE' ? 'FLEX' : it.slot)))));
  ntPlace(p, btn);
}
function ntFlash(cs) { cs.forEach((c) => c.classList.add('flash')); if (cs[0]) cs[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' }); setTimeout(() => cs.forEach((c) => c.classList.remove('flash')), 1400); }
function ntNeed() { if (!ntCur()) ntMake('Notes', ''); return ntEd(); }
// last block of the section that starts at heading el (stops at the next heading of the same or higher level)
function ntSecEnd(el, lvl) { let e = el; while (e.nextSibling && !(/^H[23]$/.test(e.nextSibling.tagName || '') && Number(e.nextSibling.tagName[1]) <= lvl)) e = e.nextSibling; return e; }
// team circles you can put anywhere in a note (game headings get them automatically)
function ntTm(t) { const i = TI(t), x = h('span', { class: 'nt-tm', 'data-t': t }, t); x.contentEditable = 'false'; x.style.setProperty('--k1', i.color); x.style.setProperty('--k2', i.color2); withLogo(x, t, S.sport, () => x.classList.add('lg-on')); return x; }
const ntGameH2 = (g) => h('h2', { 'data-g': String(g.game_id) }, ntTm(g.away_team), ` ${TI(g.away_team).nick || g.away_team} @ `, ntTm(g.home_team), ` ${TI(g.home_team).nick || g.home_team}`);
function ntTeamPut(t) {
  const ed = ntEd(); if (!ed) return; const x = ntTm(t);
  const at = ntCursor(); if (at) ntPut(at, [x]); else ed.append(h('div', null, x, ' '));
  ed.focus(); const r = document.createRange(), z = getSelection(); r.selectNode(x.nextSibling || x); r.collapse(false); z.removeAllRanges(); z.addRange(r); ntSetR(r.cloneRange()); ntSaveEd();
}
function ntTeamsPop(btn) {
  const open = document.querySelector('.nt-tp'); ntPopClose(); if (open) return;
  const sp = S.sport, seen = new Set();
  vGames(sp).forEach((g) => { seen.add(g.home_team); seen.add(g.away_team); });
  const all = [...seen].filter(Boolean).map((t) => ({ t, n: TI(t).nick || t, f: `${t} ${TI(t).name || ''} ${TI(t).nick || ''}`.toLowerCase() })).sort((a, b) => (a.n < b.n ? -1 : 1));
  const grid = h('div', { class: 'nt-tp-g' }), big = all.length > 40;
  const draw = (q) => { const w = q.trim().toLowerCase(), L = all.filter((x) => !w || x.f.includes(w)).slice(0, big ? 48 : 99);
    tRC(grid, L.length ? L.map((x) => h('button', { type: 'button', class: 'nt-tp-i', title: TI(x.t).name || x.n, onmousedown: ntKeep, onclick: () => ntTeamPut(x.t) }, ntTm(x.t), h('span', null, x.n))) : h('p', { class: 'nt-lm-e' }, 'No teams match')); };
  const q = h('input', { class: 'nt-q', placeholder: 'Find a team', 'aria-label': 'Find a team', autocomplete: 'off', oninput: () => draw(q.value) });
  const lg = tStore.get('ml-notes-logo', 'm'), sz = h('div', { class: 'nt-tp-s' }, h('span', null, 'All Circles'), NT_LG.map(([k, t]) => h('button', { type: 'button', class: 'nt-b', 'aria-pressed': String(lg === k), onmousedown: ntKeep,
    onclick: (e) => { tStore.set('ml-notes-logo', k); const ed = ntEd(); if (ed) ed.dataset.lg = k; e.currentTarget.parentElement.querySelectorAll('.nt-b').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, t)));
  const p = h('div', { class: 'nt-pop nt-lm nt-tp', role: 'group', 'aria-label': 'Team circles' }, h('div', { class: 'nt-lm-h' }, 'Teams'), big ? q : null, grid, sz);
  draw(''); ntPlace(p, btn); if (big) q.focus({ preventScroll: true });
}
function ntGameHead(g, quiet) {
  const ed = ntNeed(), id = String(g.game_id);
  let x = [...ed.querySelectorAll('h2[data-g]')].find((e) => e.dataset.g === id);
  if (!x) { x = ntGameH2(g); ntHydrate(ed); ed.append(x, h('div', null, h('br'))); if (!quiet) ntSaveEd(); }
  return x;
}
function ntPlayerHead(it) {
  const ed = ntNeed(); let x = [...ed.querySelectorAll('h3[data-pid]')].find((e) => e.dataset.pid === String(it.pid));
  if (x) return x;
  x = h('h3', { 'data-pid': it.pid, 'data-t': it.team }, h('b', null, `${it.name} (${it.pos})`), ' ');
  const nx = tUni(S.sport).next.get(it.team), gh = nx && [...ed.querySelectorAll('h2[data-g]')].find((e) => e.dataset.g === String(nx.g.game_id));
  const gap = h('div', null, h('br'));
  if (gh) { const e = ntSecEnd(gh, 2); e.after(x, gap); if (e !== gh && e.previousSibling === gh && e.nodeType === 1 && !e.textContent.trim()) e.remove(); } else ed.append(x, gap);
  ntHydrate(ed); return x;
}
function ntRowAfter(head) {
  const n = head.nextSibling; if (n && n.classList && n.classList.contains('nt-row')) return n;
  const r = h('div', { class: 'nt-row' }); head.after(r); return r;
}
// the cursor saved as a count of characters into the note, so it survives the page redrawing the editor
// (a browser moves a saved cursor out of anything that gets removed from the page)
function ntPos(ed, c, o) {
  let n = 0, hit = null;
  const walk = (e) => {
    for (let i = 0; i <= e.childNodes.length; i++) {
      if (e === c && i === o) { hit = n; return true; }
      if (i === e.childNodes.length) break;
      const k = e.childNodes[i];
      if (k.nodeType === 3) { if (k === c) { hit = n + o; return true; } n += k.data.length; }
      else if (k.nodeType === 1) { if (k.classList.contains('nt-chip') || k.tagName === 'BR') n += 1; else { n += 1; if (walk(k)) return true; n += 1; } }
    }
    return false;
  };
  walk(ed); return hit;
}
function ntAt(ed, pos) {
  let n = 0, res = null;
  const walk = (e) => {
    for (let i = 0; i < e.childNodes.length; i++) {
      const k = e.childNodes[i];
      if (k.nodeType === 3) { if (pos >= n && pos <= n + k.data.length) { res = [k, pos - n]; return true; } n += k.data.length; continue; }
      if (n === pos) { res = [e, i]; return true; }
      if (k.nodeType === 1) { if (k.classList.contains('nt-chip') || k.tagName === 'BR') n += 1; else { n += 1; if (walk(k)) return true; n += 1; } }
    }
    if (n === pos) { res = [e, e.childNodes.length]; return true; }
    return false;
  };
  walk(ed); return res;
}
function ntSetR(r) {
  NT.range = r; const ed = ntEd();
  if (!r || !ed || !ed.contains(r.endContainer)) { if (!r) NT.pos = null; return; }
  NT.pos = ntPos(ed, r.endContainer, r.endOffset); NT.posId = ed.dataset.id;
}
// where the typing cursor is (or last was) in the open note, else null
function ntCursor() {
  const ed = ntEd(); let r = NT.range; if (!ed) return null;
  if ((!r || !ed.contains(r.startContainer)) && NT.pos != null && NT.posId === ed.dataset.id) { const a = ntAt(ed, NT.pos); if (a) { r = document.createRange(); r.setStart(a[0], a[1]); r.collapse(true); NT.range = r; } }
  if (!r || !ed.contains(r.startContainer)) return null;
  const o = r.cloneRange(); o.collapse(false); if (!ed.contains(o.startContainer)) return null;
  const c = (o.startContainer.nodeType === 1 ? o.startContainer : o.startContainer.parentElement).closest('.nt-chip'); if (c) { o.setStartAfter(c); o.collapse(true); }
  return o;
}
// + Player / + Game: the heading goes in at the cursor, with the cursor moved under it
function ntHeadAt(x, lvl) {
  const r = ntCursor(), ed = ntEd(); if (!r) return false;
  let at = r.startContainer === ed ? ed.childNodes[r.startOffset - 1] || null : r.startContainer; while (at && at.parentNode !== ed) at = at.parentNode;
  const gap = h('div', null, h('br')), inl = (n) => n && (n.nodeType === 3 || /^(SPAN|B|I|U|EM|STRONG|BR)$/.test(n.tagName));
  if (!at) ed.prepend(x, gap);
  else {
    const blank = !inl(at) && !/^H[23]$/.test(at.tagName) && !at.textContent.trim();
    if (/^H[23]$/.test(at.tagName || '')) { if (at.tagName === 'H2' && lvl === 3) { const n = at.nextSibling; if (n && n.classList && n.classList.contains('nt-row')) at = n; } else at = ntSecEnd(at, lvl); }
    while (inl(at) && inl(at.nextSibling)) at = at.nextSibling;
    at.after(x, gap); if (blank) at.remove();
  }
  ntHydrate(ed); const nr = document.createRange();
  if (x.dataset.pid && x.lastChild && x.lastChild.nodeType === 3) nr.setStart(x.lastChild, x.lastChild.data.length); else nr.setStart(gap, 0);
  ntSetR(nr); return true;
}
function ntAddHead(x, lvl, other) {
  const ed = ntNeed(), r = ntCursor(); let cur = r && ntHeadOf(ed, r.startContainer === ed ? ed.childNodes[Math.max(0, r.startOffset - 1)] : r.startContainer);
  if (lvl === 2) while (cur && cur.tagName !== 'H2') cur = cur.previousSibling;
  if (cur && ((x.dataset.pid && cur.dataset.pid === x.dataset.pid) || (x.dataset.g && cur.dataset.g === x.dataset.g))) x = cur; // already in that section
  else if (!ntHeadAt(x, lvl)) x = other();
  ntSaveEd(); ntFlash([x]); ntHere();
}
// + button / "Add" button: stats go in at the cursor. With no cursor yet, under the player or the game
function ntAdd(items) {
  const ed = ntNeed(); if (!items.length) return;
  const r = ntCursor(), hd = r && ntHeadOf(ed, r.startContainer === ed ? ed.childNodes[Math.max(0, r.startOffset - 1)] : r.startContainer), own = hd && hd.dataset.pid;
  const cs = items.map((it) => ntChip(it, !!r && it.pid && own !== String(it.pid)));
  if (r) ntPut(r, cs);
  else if (items[0].pid) ntRowAfter(ntPlayerHead(items[0])).append(...cs.flatMap((c) => [c, ' ']));
  else if (NT.look.g) ntRowAfter(ntGameHead(NT.look.g, true)).append(...cs.flatMap((c) => [c, ' ']));
  else ed.append(h('div', { class: 'nt-row' }, cs.flatMap((c) => [c, ' '])));
  ntSaveEd(); ntFlash(cs); ntHere(); vToast(items.length > 1 ? `Added ${items.length} stats` : 'Added to notes');
}
// keeps the spot marked while you're searching
function ntHere() {
  const ed = ntEd(); document.querySelectorAll('.nt-here').forEach((x) => x.remove()); const r = ntCursor(); if (!r || document.activeElement === ed) return;
  const a = r.startContainer; let b = r.getClientRects()[0];
  if (!b || !b.height) { const e = a.nodeType === 1 ? a.childNodes[r.startOffset] || a.lastChild || a : a.parentElement, k = (e.nodeType === 1 && e.tagName !== 'BR' ? e : e.parentElement).getBoundingClientRect(); b = { left: k.left, top: k.top, height: k.height }; }
  const m = h('div', { class: 'nt-here' }), p = ed.parentElement.getBoundingClientRect(); ed.parentElement.append(m);
  m.style.left = `${b.left - p.left - 1}px`; m.style.top = `${b.top - p.top}px`; m.style.height = `${Math.max(16, Math.min(b.height || 20, 24))}px`;
}
window.addEventListener('resize', () => { if (ntOn()) ntHere(); });
// cursor position as child numbers, so it survives a redraw
const ntPath = (ed, r) => { ed.normalize(); const p = [r.startOffset]; for (let e = r.startContainer; e !== ed; e = e.parentNode) p.unshift([...e.parentNode.childNodes].indexOf(e)); return p; };
function ntUnpath(ed, p) { let e = ed; p.slice(0, -1).forEach((i) => { e = e && e.childNodes[i]; }); if (!e) return null; const r = document.createRange(); try { r.setStart(e, p[p.length - 1]); } catch (x) { return null; } return r; }
function ntTag(t, c) {
  const ed = ntEd(), x = h('span', { class: 'nt-chip', 'data-c': c }, h('b', null, t)); x.contentEditable = 'false'; x.draggable = true; NT.lastTag = x;
  const at = ntCursor(); if (at) ntPut(at, [x]); else ed.append(h('div', null, x, ' '));
  ed.focus(); const r = document.createRange(), z = getSelection(); r.selectNode(x.nextSibling || x); r.collapse(false); z.removeAllRanges(); z.addRange(r); ntSaveEd();
}
function ntPut(range, cs) {
  const ed = ntEd(), f = document.createDocumentFragment(), last = document.createTextNode(' ');
  cs.forEach((c, i) => { if (!i && range.startContainer.nodeType === 3 && /\S$/.test(range.startContainer.data.slice(0, range.startOffset))) f.append(' '); f.append(c, i < cs.length - 1 ? ' ' : last); });
  range.deleteContents();
  let at = range.startContainer; // never inside a heading: go to the line under it
  const hd = (at.nodeType === 1 ? at : at.parentElement).closest('.nt-ed h2, .nt-ed h3');
  if (hd) { // on a heading's line (player or game): right where the cursor is, same line, never inside the name
    const nm = (at.nodeType === 1 ? at : at.parentElement).closest('b'); if (nm && hd.contains(nm) && nm.parentNode === hd) { range.setStartAfter(nm); range.collapse(true); }
    range.insertNode(f);
  }
  else if (at === ed) { const row = h('div', { class: 'nt-row' }, f); ed.insertBefore(row, ed.childNodes[range.startOffset] || null); }
  else { const br = at.nodeType === 1 && at.childNodes.length === 1 && at.firstChild.tagName === 'BR' ? at.firstChild : null; if (br) br.replaceWith(f); else range.insertNode(f); }
  const r = document.createRange(); r.setStart(last, 1); r.collapse(true); ntSetR(r);
}
function ntPoint(x, y) {
  let r = null;
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); } } else if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(x, y);
  const ed = ntEd();
  const line = [...ed.children].find((c) => { const b = c.getBoundingClientRect(); return y >= b.top && y <= b.bottom; });
  if (line && (!r || !line.contains(r.startContainer))) { const b = line.getBoundingClientRect(); r = document.createRange(); r.selectNodeContents(line); r.collapse(x > b.left + 40); }
  if (!r || !ed.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); }
  const c = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('.nt-chip'); if (c) { if (c === NT.drag) return null; r.setStartAfter(c); }
  if (r.startContainer.nodeType === 3) { const t = r.startContainer.data; let i = r.startOffset; if (i && /\S/.test(t[i - 1])) while (i < t.length && /\S/.test(t[i])) i++; r.setStart(r.startContainer, i); } // never split a word
  r.collapse(true); return r;
}
const ntMark = (r) => {
  let m = document.querySelector('.nt-caret'); if (!r) { if (m) m.remove(); return; }
  let b = r.getBoundingClientRect(); if (!b.height) { const e = r.startContainer.nodeType === 1 ? r.startContainer.childNodes[r.startOffset] || r.startContainer : r.startContainer.parentElement; b = (e.nodeType === 1 ? e : e.parentElement).getBoundingClientRect(); }
  if (!m) { m = h('div', { class: 'nt-caret' }); document.body.append(m); }
  m.style.left = `${b.left - 1}px`; m.style.top = `${b.top}px`; m.style.height = `${Math.min(b.height || 22, 26)}px`;
};

// ---------------------------------------------------------------- chip menu
const NT_SW = [['', 'Base'], ['g', 'Green'], ['y', 'Yellow'], ['r', 'Red']], NT_HEX = { '': 'var(--soft)', g: '#13804f', y: '#e0aa10', r: '#c53030' };
function ntSwatches(cur, on) {
  const any = /^#/.test(cur);
  return [...NT_SW.map(([k, l]) => h('button', { type: 'button', class: 'nt-sw', style: `--c:${NT_HEX[k]}`, title: l, 'aria-label': l, 'aria-pressed': String(cur === k), onclick: () => on(k, true) })),
    h('span', { class: 'nt-sw nt-any', 'aria-pressed': String(any), title: 'Any Color' }, (() => { const i = h('input', { type: 'color', 'aria-label': 'Any color', oninput: (e) => on(e.target.value), onchange: (e) => on(e.target.value, true) }); i.value = any ? cur : '#7c4dbd'; return i; })())];
}
const ntPopClose = () => { const p = document.querySelector('.nt-pop'); if (p) p.remove(); };
// one team circle's own size (a circle on its own, or a player's circle): tap it to change just that one
function ntCirclePop(el) {
  ntPopClose(); const cur = el.dataset.z || '';
  const set = (k) => { if (k) el.dataset.z = k; else delete el.dataset.z; ntSaveEd(); ntPopClose(); };
  const p = h('div', { class: 'nt-pop nt-szp', role: 'group', 'aria-label': 'Circle size' },
    h('div', null, h('span', null, 'This Circle'), NT_LG.map(([k, t]) => h('button', { type: 'button', class: 'nt-b', 'aria-pressed': String(cur === k), onmousedown: ntKeep, onclick: () => set(k) }, t))),
    h('div', null, h('span', null, ''), h('button', { type: 'button', class: 'nt-b', 'aria-pressed': String(!cur), onmousedown: ntKeep, onclick: () => set('') }, 'Same As Others'),
      el.classList.contains('nt-tm') ? h('button', { type: 'button', class: 'nt-b', onmousedown: ntKeep, onclick: () => { el.remove(); ntSaveEd(); ntPopClose(); } }, 'Remove') : null));
  ntPlace(p, el);
}
// edit a stat's words right in the note (double-click it, or tap it and press Edit). Enter or clicking away finishes.
function ntEditChip(c) {
  ntPopClose(); const ed = ntEd(); if (!ed || !ed.contains(c)) return;
  if (NT.editing && NT.editing !== c) NT.editDone();
  ntUnpill(c); c.contentEditable = 'true'; c.draggable = false; c.classList.add('editing'); NT.editing = c; c.focus();
  const r = document.createRange(); r.selectNodeContents(c); r.collapse(false); const z = getSelection(); z.removeAllRanges(); z.addRange(r);
  const off = () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', away, true); ed.removeEventListener('focusout', out); };
  const done = () => {
    off(); NT.editing = null; NT.editDone = null;
    c.contentEditable = 'false'; c.draggable = true; c.classList.remove('editing');
    if (!c.textContent.trim()) c.remove();
    const k = document.createRange(); if (c.isConnected) { k.setStartAfter(c); k.collapse(true); ntSetR(k); }
    ntSaveEd(); if (c.isConnected) ntPillify(c);
  };
  const key = (e) => { if ((e.key === 'Enter' || e.key === 'Escape') && NT.editing === c) { e.preventDefault(); e.stopPropagation(); done(); } };
  const away = (e) => { if (!c.contains(e.target)) done(); };
  const out = (e) => { if (!e.relatedTarget || !ed.contains(e.relatedTarget)) done(); };
  NT.editDone = done;
  document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', away, true); ed.addEventListener('focusout', out);
}
function ntPop(c) {
  ntPopClose();
  const p = h('div', { class: 'nt-pop', role: 'group', 'aria-label': 'Stat color' }, c.dataset.c === 'inj' ? null : ntSwatches(c.dataset.c || '', (v, done) => { ntColor(c, v); ntSaveEd(); if (done) ntPopClose(); }),
    h('button', { type: 'button', class: 'nt-b', onclick: () => ntEditChip(c) }, 'Edit Text'),
    h('button', { type: 'button', class: 'nt-b', onclick: () => { c.remove(); ntSaveEd(); ntPopClose(); } }, 'Remove'));
  document.body.append(p); const b = c.getBoundingClientRect();
  p.style.top = `${b.bottom + window.scrollY + 6}px`; p.style.left = `${Math.max(8, Math.min(b.left, document.documentElement.clientWidth - p.offsetWidth - 8)) + window.scrollX}px`;
}
// text size (selected text, or the whole line the cursor is on) and team circle size (all notes, this device)
const NT_SZ = [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Huge']], NT_LG = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Huge']];
function ntSize(v) {
  const ed = ntEd(), r0 = ntCursor() && NT.range; if (!ed || !r0 || !ed.contains(r0.startContainer)) { vToast('Tap in your notes first'); return; }
  const r = r0.cloneRange();
  if (r.collapsed) {
    const el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement, blk = el.closest('div, li, h2, h3, p');
    if (blk && blk !== ed && ed.contains(blk)) r.selectNodeContents(blk); else if (r.startContainer.nodeType === 3) r.selectNode(r.startContainer);
  }
  const inSized = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; const x = e && e.closest('span[data-s]'); return !!x && ed.contains(x); };
  if (!r.toString().trim() && !r.cloneContents().querySelector('.nt-chip')) { // empty line: what you type next uses the size
    const sp = h('span', { 'data-s': v }, '​'); r.collapse(true); r.insertNode(sp);
    const k = document.createRange(); k.setStart(sp.firstChild, 1); k.collapse(true); ed.focus(); const z = getSelection(); z.removeAllRanges(); z.addRange(k); ntSetR(k); ntSaveEd(); return;
  }
  const wrap = v !== 'm' || inSized(r.startContainer), f = r.extractContents();
  f.querySelectorAll('span[data-s]').forEach((x) => x.replaceWith(...x.childNodes));
  let first = f.firstChild, last = f.lastChild;
  if (wrap) { const sp = h('span', { 'data-s': v }); sp.append(f); r.insertNode(sp); first = last = sp; } else r.insertNode(f);
  ed.querySelectorAll('span[data-s]').forEach((x) => { if (!x.textContent && !x.querySelector('.nt-chip')) x.remove(); });
  ntHydrate(ed);
  const k = document.createRange(); if (first && last && ed.contains(first) && ed.contains(last)) { k.setStartBefore(first); k.setEndAfter(last); } else { k.selectNodeContents(ed); k.collapse(false); }
  ed.focus(); const z = getSelection(); z.removeAllRanges(); z.addRange(k); ntSetR(k.cloneRange()); ntSaveEd();
}
function ntSizePop(btn) {
  if (document.querySelector('.nt-szp')) { ntPopClose(); return; }
  ntPopClose();
  const b = (t, on, f, l) => h('button', { type: 'button', class: 'nt-b', 'aria-pressed': String(!!on), 'aria-label': l, onmousedown: (e) => e.preventDefault(), onclick: f }, t);
  const p = h('div', { class: 'nt-pop nt-szp', role: 'group', 'aria-label': 'Sizes' });
  const draw = () => {
    const lg = tStore.get('ml-notes-logo', 'm');
    tRC(p, h('div', null, h('span', null, 'Text Size'), NT_SZ.map(([k, t]) => b(t, false, () => ntSize(k), `${t} text`))),
      h('div', null, h('span', null, 'All Circles'), NT_LG.map(([k, t]) => b(t, lg === k, () => { tStore.set('ml-notes-logo', k); const ed = ntEd(); if (ed) ed.dataset.lg = k; draw(); }, `${t} team circles`))));
  };
  draw(); document.body.append(p); const k = btn.getBoundingClientRect();
  p.style.top = `${k.bottom + window.scrollY + 6}px`; p.style.left = `${Math.max(8, Math.min(k.left, document.documentElement.clientWidth - p.offsetWidth - 8)) + window.scrollX}px`;
}
// custom labels: kept with the notes (sp "lbl") so they sync too. Each shows only on the page it was made on (see ntVis)
const ntBase = () => (ntF() ? [['Injury', 'r'], [isBB(S.sport) ? 'Minutes Up' : 'Usage Up', 'g'], [isBB(S.sport) ? 'Minutes Down' : 'Usage Down', 'r'], ['Watch', 'y']] : []);
const ntSame = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
// labels live in drop-down menus: "Labels" (no category) plus one menu per category you make (e.g. "Rankings").
// Labels are kept with the notes (sp "lbl", cat = category id); categories are sp "lcat". f = Fantasy Notes.
// where a label or category shows: sc = list of pages ("nfl", "cfb", "nba", "cbb" = betting notes, "f-nfl", "f-nba" = fantasy notes) or ["*"] = everywhere.
// Labels inside a category follow the category.
const NT_PAGES = [['nfl', 'NFL Notes'], ['cfb', 'CFB Notes'], ['nba', 'NBA Notes'], ['cbb', 'CBB Notes'], ['f-nfl', 'Fantasy Football'], ['f-nba', 'Fantasy Basketball']];
const ntVis = (n) => (n.sc ? n.sc.includes('*') || n.sc.includes(ntK()) : !!n.f === ntF());
// one-time setup of where your existing labels show (the same on every device, so syncing never doubles anything)
function ntMigrate() {
  const cats = NT.all.filter((n) => n.sp === 'lcat' && !n.del), touch = [];
  const set = (n, sc) => { if (JSON.stringify(n.sc) !== JSON.stringify(sc)) { n.sc = sc; touch.push(n); } };
  NT.all.filter((n) => (n.sp === 'lcat' || (n.sp === 'lbl' && !n.cat)) && !n.sc).forEach((n) => {
    const t = String(n.title || '').trim().toLowerCase();
    if (n.sp === 'lcat' && t === 'rankings') set(n, ['*']);
    else if (n.sp === 'lcat' && n.f && t === 'positions') set(n, ['f-nfl', 'nfl', 'cfb']);
    else if (n.sp === 'lcat' && n.f && t === 'fantasy') set(n, ['f-nfl', 'f-nba']);
    else set(n, [n.f ? 'f-nfl' : 'nfl']); // made before labels were split by sport
  });
  if (!NT.all.some((n) => n.id === 'lcat-bb-positions')) {
    const at = Date.now(); NT.all.push({ id: 'lcat-bb-positions', sp: 'lcat', f: 1, title: 'Positions', sc: ['f-nba', 'nba', 'cbb'], at }); touch.push(NT.all[NT.all.length - 1]);
    const fb = cats.find((c) => c.f && String(c.title).trim().toLowerCase() === 'positions'), fbl = fb ? NT.all.find((n) => n.sp === 'lbl' && n.cat === fb.id && !n.del) : null;
    ['PG', 'SG', 'SF', 'PF', 'C', 'G', 'F'].forEach((t, i) => { const x = { id: `lbl-bb-pos-${t}`, sp: 'lbl', f: 1, cat: 'lcat-bb-positions', title: t, c: fbl ? fbl.c || '' : '', at: at + i + 1 }; NT.all.push(x); touch.push(x); });
  }
  touch.forEach(ntTouch);
}
const ntLabels = (cat) => NT.all.filter((n) => n.sp === 'lbl' && !n.del && (cat ? n.cat === cat : !n.cat && ntVis(n))).sort((a, b) => a.at - b.at).filter((n, i, L) => L.findIndex((x) => ntSame(x.title, n.title)) === i);
const ntCats = () => NT.all.filter((n) => n.sp === 'lcat' && !n.del && ntVis(n)).sort((a, b) => a.at - b.at);
const ntNewId = (k) => `${k}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ntPlace = (p, btn) => { document.body.append(p); const b = btn.getBoundingClientRect(); p.style.top = `${b.bottom + window.scrollY + 6}px`; p.style.left = `${Math.max(8, Math.min(b.left, document.documentElement.clientWidth - p.offsetWidth - 8)) + window.scrollX}px`; };
const ntKeep = (e) => e.preventDefault(); // clicking a menu never moves the cursor out of the note
function ntLabelBar(box) {
  ntMigrate();
  const b = (t, f, l, c) => h('button', { type: 'button', class: `nt-b ${c || ''}`, 'aria-label': l, onmousedown: ntKeep, onclick: f }, t);
  const menu = (title, cat) => b([title, h('span', { class: 'nt-caret-dn', 'aria-hidden': 'true' }, ' ▾')], (e) => ntLabelMenu(e.currentTarget, cat, box), `${title} labels`, 'nt-menu');
  tRC(box, [['Q', 'Questionable'], ['O', 'Out'], ['IR', 'Injured Reserve']].map(([t, l]) => { const x = b(t, () => ntTag(t, 'inj'), l, 'nt-inj'); x.title = l; return x; }),
    (() => { const x = b('% To Play', () => ntCtp(), 'Chance to play', 'nt-ctpb'); x.title = 'Chance to play (tap it in your note to change the percent or color)'; return x; })(),
    menu('Labels', ''), ntCats().map((c) => menu(c.title, c.id)),
    b('+ New Category', (e) => ntCatPop(e.currentTarget, box), 'New label category', 'nt-newlb'));
}
// the drop-down for one menu: pick a label to drop it in at the cursor; add, edit or remove labels; rename or delete the category
function ntLabelMenu(btn, cat, box) {
  const open = document.querySelector('.nt-lm'); ntPopClose(); if (open && open.dataset.cat === (cat || '')) return; // second click closes it
  const c0 = cat ? ntCats().find((c) => c.id === cat) : null;
  const items = [...(cat ? [] : ntBase().map(([t, c]) => ({ title: t, c }))), ...ntLabels(cat)];
  const p = h('div', { class: 'nt-pop nt-lm', role: 'menu', 'aria-label': `${c0 ? c0.title : 'Labels'} menu`, 'data-cat': cat || '' });
  const it = (n) => { const x = h('span', { class: 'nt-chip' }, h('b', null, n.title)); ntColor(x, n.c || ''); return h('button', { type: 'button', role: 'menuitem', class: 'nt-lm-i', onmousedown: ntKeep, onclick: () => { ntPopClose(); ntTag(n.title, n.c || ''); } }, x); };
  const foot = (t, f, cls) => h('button', { type: 'button', class: `nt-b ${cls || ''}`, onmousedown: ntKeep, onclick: f }, t);
  let sure = false;
  p.append(h('div', { class: 'nt-lm-h' }, c0 ? c0.title : 'Labels'),
    items.length ? h('div', { class: 'nt-lm-l' }, items.map(it)) : h('p', { class: 'nt-lm-e' }, 'No labels here yet.'),
    h('div', { class: 'nt-lm-f' }, foot('+ New Label', () => ntLabelPop(btn, box, cat), 'pri'), ntLabels(cat).length ? foot('Edit', () => ntLabelPop(btn, box, cat, true)) : null,
      c0 ? foot('Rename', () => ntCatPop(btn, box, c0)) : null, c0 ? foot('Shows In', () => ntScopePop(btn, box, c0)) : null,
      c0 ? (() => { const x = foot('Delete', () => { if (!sure) { sure = true; x.textContent = 'Delete Category?'; return; } NT.all.forEach((k) => { if ((k === c0) || (k.sp === 'lbl' && k.cat === c0.id)) { k.del = true; ntTouch(k); } }); ntPopClose(); ntLabelBar(box); }); return x; })() : null));
  ntPlace(p, btn);
}
// add (or edit) labels inside one menu
function ntLabelPop(btn, box, cat, editing) {
  ntPopClose(); let c = '', edit = null;
  const c0 = cat ? ntCats().find((x) => x.id === cat) : null, where = c0 ? c0.title : 'Labels';
  const p = h('div', { class: 'nt-pop nt-lp', role: 'group', 'aria-label': `${where} labels` }), nm = h('input', { class: 'nt-q', maxlength: 30, placeholder: `New label in ${where}`, 'aria-label': 'Label name', autocomplete: 'off' });
  const row = h('div', { class: 'nt-bar' }), list = h('div', { class: 'nt-ll' });
  const draw = () => {
    tRC(row, ntSwatches(c, (v, done) => { c = v; if (done) draw(); }), h('button', { type: 'submit', class: 'nt-b pri' }, edit ? 'Save' : 'Add'));
    const L = ntLabels(cat); list.style.display = L.length && (editing || edit) ? '' : 'none';
    tRC(list, L.map((n) => { const x = h('span', { class: 'nt-chip' }, h('b', null, n.title)); ntColor(x, n.c); return h('div', null, x,
      h('button', { type: 'button', class: 'nt-b', 'aria-label': `Edit ${n.title}`, onclick: () => { edit = n; c = n.c; nm.value = n.title; draw(); nm.focus(); } }, 'Edit'),
      h('button', { type: 'button', class: 'nt-b', 'aria-label': `Remove ${n.title}`, onclick: () => { NT.all.forEach((k) => { if (k.sp === 'lbl' && !k.del && (cat ? k.cat === cat : !k.cat && ntVis(k)) && ntSame(k.title, n.title)) { k.del = true; ntTouch(k); } }); if (edit === n) { edit = null; nm.value = ''; c = ''; } draw(); } }, 'Remove')); }));
  };
  const save = (e) => {
    e.preventDefault(); const t = nm.value.trim().replace(/^\+\s*/, ''); if (!t) { nm.focus(); return; }
    if ([...(cat ? [] : ntBase().map((x) => x[0])), ...ntLabels(cat).filter((n) => n !== edit).map((n) => n.title)].some((x) => ntSame(x, t))) { vToast(`${where} already has that label`); return; }
    let n = edit; if (!n) { n = { id: ntNewId('lbl'), sp: 'lbl', f: ntF() ? 1 : 0, at: Date.now(), ...(cat ? { cat } : { sc: [ntK()] }) }; NT.all.push(n); }
    n.title = t; n.c = c; ntTouch(n); vToast(edit ? 'Label saved' : `Added to ${where}`); edit = null; nm.value = ''; c = ''; draw(); nm.focus();
  };
  draw(); p.append(h('div', { class: 'nt-lm-h' }, editing ? `Edit ${where}` : `New Label in ${where}`), h('form', { onsubmit: save }, nm, row), list); ntPlace(p, btn); nm.focus({ preventScroll: true });
}
// pick which notes pages a category shows on
function ntScopePop(btn, box, c0) {
  ntPopClose(); let sc = (c0.sc || [ntK()]).slice();
  const p = h('div', { class: 'nt-pop nt-lp', role: 'group', 'aria-label': `Where ${c0.title} shows` }), body = h('div', { class: 'nt-sc' });
  const draw = () => {
    const all = sc.includes('*'), chk = (k, l, on, f) => h('label', { class: 'nt-sc-c' }, (() => { const i = h('input', { type: 'checkbox', onchange: (e) => { f(e.target.checked); draw(); } }); i.checked = on; return i; })(), h('span', null, l));
    tRC(body, chk('*', 'Everywhere (all sports, betting and fantasy)', all, (v) => { sc = v ? ['*'] : [ntK()]; }),
      h('div', { class: 'nt-sc-g' }, NT_PAGES.map(([k, l]) => chk(k, l, all || sc.includes(k), (v) => { if (all) sc = NT_PAGES.map((x) => x[0]); sc = v ? [...new Set([...sc.filter((x) => x !== '*'), k])] : sc.filter((x) => x !== k && x !== '*'); }))));
  };
  draw();
  p.append(h('div', { class: 'nt-lm-h' }, `Where "${c0.title}" Shows`), body, h('div', { class: 'nt-bar' }, h('button', { type: 'button', class: 'nt-b pri', onclick: () => {
    if (!sc.length) { vToast('Pick at least one'); return; }
    if (NT_PAGES.every(([k]) => sc.includes(k))) sc = ['*'];
    c0.sc = sc; ntTouch(c0); ntPopClose(); ntLabelBar(box); vToast(sc.includes(ntK()) || sc.includes('*') ? 'Saved' : `Saved. ${c0.title} no longer shows on this page`);
  } }, 'Save')));
  ntPlace(p, btn);
}
// make (or rename) a label category: it becomes its own menu in the toolbar
function ntCatPop(btn, box, cat) {
  ntPopClose();
  const nm = h('input', { class: 'nt-q', maxlength: 24, placeholder: 'Category name, e.g. Rankings', 'aria-label': 'Category name', autocomplete: 'off' }); if (cat) nm.value = cat.title;
  const p = h('div', { class: 'nt-pop nt-lp', role: 'group', 'aria-label': 'Label category' });
  p.append(h('div', { class: 'nt-lm-h' }, cat ? 'Rename Category' : 'New Label Category'), h('form', { onsubmit: (e) => {
    e.preventDefault(); const t = nm.value.trim(); if (!t) { nm.focus(); return; }
    if (['labels', ...ntCats().filter((x) => x !== cat).map((x) => x.title)].some((x) => ntSame(x, t))) { vToast('You already have that one'); return; }
    let n = cat; if (!n) { n = { id: ntNewId('lcat'), sp: 'lcat', f: ntF() ? 1 : 0, at: Date.now(), sc: [ntK()] }; NT.all.push(n); }
    n.title = t; ntTouch(n); ntPopClose(); ntLabelBar(box);
    if (!cat) { const nb = [...box.querySelectorAll('.nt-menu')].find((x) => x.textContent.startsWith(t)); if (nb) ntLabelPop(nb, box, n.id); } // straight to adding its first labels
  } }, nm, h('div', { class: 'nt-bar' }, h('button', { type: 'submit', class: 'nt-b pri' }, cat ? 'Save' : 'Create'))));
  ntPlace(p, btn); nm.focus({ preventScroll: true });
}
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.nt-pop, .nt-chip, .nt-menu')) ntPopClose(); });
document.addEventListener('selectionchange', () => { const ed = ntEd(), s = document.getSelection(); if (ed && s.rangeCount && ed.contains(s.anchorNode)) ntSetR(s.getRangeAt(0).cloneRange()); });

// ---------------------------------------------------------------- lookup panel
const ntMatchTxt = (g, t) => `${t} ${TI(t).name || ''} ${TI(t).nick || ''}`.toLowerCase();
function ntGo(look) { NT.look = look; NT.sel.clear(); ntLook(); const p = ntQ('.nt-lk'); if (p) p.scrollTop = 0; }
function ntItem(it, txt, val, rk, n, pre) {
  if (rk != null && n && !it.rn) it.rn = n;
  return h('div', { class: 'nt-r', draggable: 'true', ondragstart: (e) => { const k = it.key, s = k && NT.sel.has(k) ? [...NT.sel.values()] : [it]; NT.drag = s; e.dataTransfer.setData('text/plain', s.map((x) => `${ntTxt(x, true)} ${x.v}`).join('\n')); e.dataTransfer.effectAllowed = 'copyMove'; }, ondragend: () => { NT.drag = null; ntMark(null); } },
    pre, h('span', null, txt), h('b', null, val), rk != null ? vRkPill(rk, n) : null, h('button', { type: 'button', class: 'nt-p', 'aria-label': `Add ${txt} to notes`, onclick: () => ntAdd([it]) }, '+'));
}
const ntStat = (sp, k) => tTitle(vStatLbl(sp, k));
const ntDay = (sp, r) => (isBB(sp) ? String(r.date).slice(5, 10).split('-').map(Number).join('/') : `Wk ${r.week}`);
// stat lines written the way Ben writes them: "28/42 for 382 yds & 2/1", "13/19 for 219 yds & 1 TD", "20 for 60 yds, 3/3 for 40 rec yds & 1 TD"
function ntLine(sp, pos, r) {
  const n = (k) => Number(r[k]) || 0, td = n('rushing_tds') + n('receiving_tds'), tg = r.targets != null && r.targets !== '' ? `/${n('targets')}` : '';
  if (isBB(sp)) { const fg = r.fga != null && r.fga !== '' ? `${n('fgm')}/${n('fga')} for ` : ''; return `${fg}${n('pts')} pts, ${n('reb')} reb, ${n('ast')} ast${n('fg3m') ? ` & ${n('fg3m')} 3PM` : ''}`; }
  if (pos === 'QB') { let o = `${n('completions')}/${n('attempts')} for ${n('passing_yards')} yds & ${n('passing_tds')}/${n('passing_interceptions')}`; if (n('rushing_yards') >= 20 || n('rushing_tds')) o += `, ${n('rushing_yards')} rush yds${n('rushing_tds') ? ` & ${n('rushing_tds')} rush TD` : ''}`; return o; }
  const rec = `${n('receptions')}${tg || ' rec'} for ${n('receiving_yards')}`;
  let o = pos === 'RB' ? `${n('carries')} for ${n('rushing_yards')} yds${n('receptions') || n('targets') ? `, ${rec} rec yds` : ''}` : `${rec} yds${n('carries') >= 2 ? `, ${n('carries')} for ${n('rushing_yards')} rush yds` : ''}`;
  return td ? `${o} & ${td} TD` : o;
}
// This Season / This + Last (NT.seas) and Just Him / RB1 + RB2 (NT.pair), like the player page. Both stay set from player to player.
NT.seas = tStore.get('ml-notes-seas', 'cur'); NT.pair = false;
const ntCanPair = (pos) => pos !== 'QB' && pos !== 'K';
// every player's game rows grouped by team-game and position, to add the team's top two together
const NT_TG = {};
function ntTeamGame(sp) {
  const src = sp === 'nfl' ? DATA.logs : SPX[sp]().logs || [];
  if (NT_TG[sp] && NT_TG[sp].src === src) return NT_TG[sp].m;
  const m = new Map();
  src.forEach((r) => { if (/^\s*team$/i.test(String(r.player || ''))) return; const k = ntTgKey(sp, r, r.position); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
  NT_TG[sp] = { src, m }; return m;
}
const ntTgKey = (sp, r, pos) => `${r.season}|${sp === 'nfl' ? r.week : r.game_id || r.date}|${r.team}|${pos}`;
const NT_SKIP = new Set(['player_id', 'season', 'week', 'date', 'game_id', 'home', 'depth', 'starter', 'gkey', 'opp_rank', 'ypc']);
// his row for that game with his team's #1 + #2 at his position added together (depth chart in the NFL, else that game's volume)
function ntPairRow(sp, r, pos) {
  const vk = isBB(sp) ? 'min' : NT_VOL[pos] || 'min', vol = (x) => Number(x[vk]) || 0;
  const team = (ntTeamGame(sp).get(ntTgKey(sp, r, pos)) || []).slice().sort((a, b) => {
    const da = Number(a.depth) || 99, db = Number(b.depth) || 99; return sp === 'nfl' && da !== db ? da - db : vol(b) - vol(a); });
  const top = team.slice(0, 2); if (!top.length) return { ...r, who: '', solo: true };
  const o = { ...r }, keys = new Set(); top.forEach((x) => Object.keys(x).forEach((k) => { if (!NT_SKIP.has(k) && typeof x[k] === 'number') keys.add(k); }));
  keys.forEach((k) => { const vs = top.map((x) => x[k]).filter((v) => v != null && v !== ''); o[k] = !vs.length ? null : /^long/.test(k) ? Math.max(...vs) : Math.round(vs.reduce((t, v) => t + Number(v), 0) * 10) / 10; });
  if (r.targets == null || r.targets === '' || top.some((x) => x.targets == null || x.targets === '')) o.targets = null;
  if (top.some((x) => x.fga == null || x.fga === '')) o.fga = null;
  if (o.fp_ppr != null && top.some((x) => x.fp_ppr == null)) o.fp_ppr = null;
  const last = (n) => String(n).trim().replace(/ (Jr\.?|Sr\.?|II|III|IV|V)$/, '').split(' ').pop();
  o.who = top.map((x) => last(x.player)).join(' + '); o.solo = top.length < 2; return o;
}
// hit rate: pick a stat, set a line, see how often he went over (tiles + bar chart), + drops the summary into the notes
NT.hit = { pid: null, k: null, line: null };
function ntHitBox(sp, p, me, st, rows, both, pair) {
  const H = NT.hit, opts = st.filter(([k]) => k !== 'min' || isBB(sp));
  if (H.pid !== `${sp}|${p.pid}`) { H.pid = `${sp}|${p.pid}`; H.k = null; H.line = null; }
  if (!opts.some(([k]) => k === H.k)) { H.k = (opts.find(([k]) => k === T_MAIN[p.pos]) || opts[0] || [])[0]; H.line = null; }
  if (!H.k) return null;
  const vals = () => rows.map((r) => tVal(r, H.k)).map((v) => (v == null ? 0 : Number(v)));
  if (H.line == null) { const a = mean(vals()); H.line = a == null ? 0.5 : Math.floor(a) + 0.5; }
  const out = h('div'), chart = h('div', { class: 'nt-hit-ch' });
  const lbl = () => ntStat(sp, H.k), tag = `${both ? ' (This + Last)' : ''}${pair ? ` ${p.pos}1 + ${p.pos}2` : ''}`;
  const draw = () => {
    const v = vals(), L = H.line, over = (a) => a.filter((x) => x > L).length, l5 = v.slice(-5), l3 = v.slice(-3), pc = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : '—');
    const it = { ...me, l: `${lbl()} O ${show(L)}${tag}:`, v: `${over(v)}/${v.length} (${pc(over(v), v.length)}), L5 ${over(l5)}/${l5.length}, L3 ${over(l3)}/${l3.length}, avg ${show(mean(v))}` };
    const tile = (a, b) => h('div', { class: 'stat' }, h('div', { class: 'v' }, a), h('div', { class: 'k' }, b));
    tRC(out, !v.length ? h('p', { class: 'empty' }, 'No games yet.') : [h('div', { class: 'stats nt-hit-t' },
      tile(`${over(v)}/${v.length}`, `Over ${show(L)} (${pc(over(v), v.length)})`), tile(`${over(l5)}/${l5.length}`, `L5 (${pc(over(l5), l5.length)})`), tile(`${over(l3)}/${l3.length}`, `L3 (${pc(over(l3), l3.length)})`),
      tile(show(mean(v)), 'Avg'), tile(show(median(v)), 'Median'), tile(`${show(Math.min(...v))}–${show(Math.max(...v))}`, 'Low–High')),
      h('div', { class: 'nt-hit-add' }, h('button', { type: 'button', class: 'nt-b', onclick: () => ntAdd([it]) }, '+ Add Hit Rate To Notes'))]);
    const data = rows.map((r, i) => { const y = v[i], old = r.season !== tUni(sp).season;
      return { x: `${isBB(sp) ? ntDay(sp, r) : `W${r.week}`}${old ? ` '${String(r.season - (isBB(sp) ? 1 : 0)).slice(2)}` : ''}${'\u200b'.repeat(i)}`, y, color: y > L ? 'var(--ok)' : y === L ? 'var(--muted)' : 'var(--bad)',
        tipTitle: `${isBB(sp) ? ntDay(sp, r) : `${old ? `${r.season} ` : ''}Week ${r.week}`} ${r.home === 0 ? '@' : 'vs'} ${r.opp}${r.who ? ` (${r.who})` : ''}`, tipBody: `${show(y)} ${lbl().toLowerCase()}` }; });
    const go = () => { if (chart.isConnected) bars(chart, data.slice(-20), { height: 150, line: L }); else setTimeout(go, 30); }; go();
  };
  const sel = h('select', { class: 'nt-hit-s', 'aria-label': 'Stat', onchange: (e) => { H.k = e.target.value; H.line = null; const a = mean(vals()); H.line = a == null ? 0.5 : Math.floor(a) + 0.5; ln.value = H.line; draw(); } },
    opts.map(([k]) => h('option', { value: k, selected: k === H.k }, ntStat(sp, k))));
  const ln = h('input', { class: 'nt-q nt-hit-l', type: 'number', step: '0.5', inputmode: 'decimal', 'aria-label': 'Line', value: H.line, oninput: (e) => { const x = parseFloat(e.target.value); if (!Number.isNaN(x)) { H.line = x; draw(); } } });
  draw();
  return [h('h4', null, 'Hit Rate'), h('div', { class: 'nt-hit-c' }, sel, h('span', null, 'Line'), ln), out, chart];
}
function ntPlayer(sp, pid) {
  const U = tUni(sp), p = U.byPid.get(String(pid)); if (!p) return [h('p', { class: 'empty' }, 'No games for this player this season.')];
  const me = { pid: p.pid, name: p.name, team: p.team, pos: p.pos }, g = NT.look.g, opp = g && (g.home_team === p.team ? g.away_team : g.away_team === p.team ? g.home_team : null) || (U.next.get(p.team) || {}).opp;
  const st = [...(isBB(sp) ? [['min', 'Minutes']] : []), ...tStats(sp, p.pos).filter(([k]) => ntF() || vFant(k))], ij = injOf(sp, p.team, p.name), ijT = ij && [ij.label || cap(ij.status), ij.detail].filter(Boolean).join(', '), all = sp === 'nfl' ? (IDX.logs.get(p.pid) || []) : SPX[sp]().byPid.get(p.pid) || SPX[sp]().byPid.get(Number(p.pid)) || p.logs;
  const both = NT.seas === 'both', ord = (r) => (isBB(sp) ? String(r.date) : r.season * 100 + r.week);
  const win = all.filter((r) => r.season === U.season || (both && r.season === U.season - 1)).sort((a, b) => (ord(a) < ord(b) ? -1 : 1)); // oldest first
  const logs = win.slice().reverse(), shown = NT.look.all ? logs : logs.slice(0, both ? 12 : 8);
  const pair = ntCanPair(p.pos) && NT.pair, ps = `${p.pos}1 + ${p.pos}2`;
  const sel = h('div', { class: 'nt-sel' });
  const drawSel = () => { const k = NT.sel.size; sel.hidden = !k; tRC(sel, !k ? null : [h('button', { type: 'button', class: 'nt-b pri', onclick: () => { ntAdd([...NT.sel.values()]); NT.sel.clear(); ntLook(); } }, `Add ${k} To Notes`), h('button', { type: 'button', class: 'nt-b', onclick: () => { const t = [...NT.sel.values()].map((x) => `${ntTxt(x, true)} ${x.v}`).join('\n'); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => vToast('Copied')).catch(() => vToast('Copy is blocked in this browser')); } }, 'Copy')]); };
  drawSel();
  const sfx = both ? ' (This + Last)' : '';
  return [g ? h('button', { type: 'button', class: 'nt-back', onclick: () => ntGo({ g, tab: NT.look.tab }) }, `‹ ${g.away_team} @ ${g.home_team}`) : null,
    h('div', { class: 'nt-h' }, badge(p.team), h('span', null, h('b', null, p.name), h('small', null, `${p.pos}, ${TI(p.team).nick || p.team}`)), h('button', { type: 'button', class: 'nt-b', onclick: () => ntAddHead(h('h3', { 'data-pid': me.pid, 'data-t': me.team }, h('b', null, `${me.name} (${me.pos})`), ' '), 3, () => ntPlayerHead(me)) }, '+ Player')),
    h('div', { class: 'nt-win' }, vSeg([['cur', 'This Season'], ['both', 'This + Last']], NT.seas, (v) => { NT.seas = v; tStore.set('ml-notes-seas', v); NT.look.all = false; NT.sel.clear(); ntLook(); }, 'Seasons')),
    ij ? ntItem({ ...me, l: 'Injury', v: ijT }, 'Injury', ijT) : null,
    h('h4', null, 'Per Game'), st.map(([k]) => { const a = tAvg(win, k), b = tAvg(win, k, 5); if (a == null) return null; return ntItem({ ...me, l: `${ntStat(sp, k)}${sfx}`, v: `${show(a)}/g, L5 ${show(b)}` }, ntStat(sp, k), [show(a), h('small', null, `  L5 ${show(b)}`)]); }),
    ntHitBox(sp, p, me, st, pair ? win.map((r) => ntPairRow(sp, r, p.pos)) : win, both, pair),
    opp ? [h('h4', null, badge(opp, 'sm'), `${TI(opp).nick || opp} vs ${p.pos}s`, (() => { const x = ntGrade(sp, opp, p.pos); if (x) x.style.marginLeft = 'auto'; return x; })()),
      h('div', { class: 'nt-win' }, h('small', null, 'Defense stats'), tDvWinSeg(() => ntLook())), ntVsRows(sp, opp, p.pos, st, me)] : null,
    ntGlTable(sp, p, me, U, pair ? shown.map((r) => ntPairRow(sp, r, p.pos)) : shown, ord, drawSel, pair, both),
    logs.length > shown.length ? h('button', { type: 'button', class: 'nt-back', onclick: () => { NT.look.all = true; ntLook(); } }, `All ${logs.length} Games`) : null,
    ntVsDef(sp, p, opp), opp ? [h('h4', null, badge(opp, 'sm'), `Thresholds vs ${TI(opp).nick || opp}`), ntHits(sp, opp)] : null, ntRos(sp, p, me, st), sel];
}
function ntGlCols(sp, pos) {
  const n = (r, k) => Number(r[k]) || 0;
  return isBB(sp) ? [['Min', (r) => Math.round(n(r, 'min'))], ...(sp === 'nba' ? [['FG', (r) => `${n(r, 'fgm')}/${n(r, 'fga')}`]] : []), ['Pts', (r) => n(r, 'pts')], ['Reb', (r) => n(r, 'reb')], ['Ast', (r) => n(r, 'ast')], ['3PM', (r) => n(r, 'fg3m')]]
    : pos === 'QB' ? [['C/Att', (r) => `${n(r, 'completions')}/${n(r, 'attempts')}`], ['Yds', (r) => n(r, 'passing_yards')], ['TD', (r) => n(r, 'passing_tds')], ['INT', (r) => n(r, 'passing_interceptions')], ['Rush', (r) => n(r, 'rushing_yards')]]
    : pos === 'RB' ? [['Car', (r) => n(r, 'carries')], ['Rush', (r) => n(r, 'rushing_yards')], ['Rec', (r) => n(r, 'receptions')], ['Rec Yds', (r) => n(r, 'receiving_yards')], ['TD', (r) => n(r, 'rushing_tds') + n(r, 'receiving_tds')]]
    : [...(sp === 'nfl' ? [['Tgt', (r) => n(r, 'targets')]] : []), ['Rec', (r) => n(r, 'receptions')], ['Yds', (r) => n(r, 'receiving_yards')], ['TD', (r) => n(r, 'rushing_tds') + n(r, 'receiving_tds')]];
}
// what the opponent allows to his position, in the notes format: carries for rush yds, catches / targets for rec yds
// (basketball: pts, reb, ast on one line), then the other stats, Rush + Rec Yds, and TDs last
function ntVsRows(sp, opp, pos, st, me) {
  const keys = st.map(([k]) => k), d = (k) => tDvW(sp, opp, pos, k), pill = (x) => vRkPill(x.rank, x.n);
  const combo = (lbl, parts, first) => {
    const ok = parts.filter(([x]) => x); if (!ok.length) return null;
    const txt = ok.map(([x, j, u], i) => `${i ? j : ''}${show(x.pg)}${u ? ` ${u}` : ''} (${ordinal(x.rank)})`).join('');
    const vis = ok.map(([x, j, u], i) => [i ? j : '', `${show(x.pg)}${u ? ` ${tTitle(u)}` : ''}`, ' ', pill(x)]);
    return ntItem({ ...me, l: `${opp} allows${first ? '' : ` ${lbl}`}:`, v: txt, rn: ok[0][0].n }, lbl, h('span', { class: 'nt-dv' }, vis));
  };
  const one = (k) => { const x = d(k); if (!x) return null; const fp = /^fp|fpts/.test(k);
    return ntItem(fp ? { ...me, l: `vs ${opp}`, v: `${show(x.pg)} Pts/g (${ordinal(x.rank)})` } : { ...me, l: `${opp} vs ${pos}s ${ntStat(sp, k)}`, v: `${show(x.pg)}/g (${ordinal(x.rank)})` }, ntStat(sp, k), show(x.pg), x.rank, x.n); };
  const has = (k) => keys.includes(k), used = new Set(), out = [];
  if (isBB(sp)) {
    if (['pts', 'reb', 'ast'].some(has)) { out.push(combo('Pts / Reb / Ast', [[d('pts'), '', 'pts'], [d('reb'), ', ', 'reb'], [d('ast'), ', ', 'ast']], true)); ['pts', 'reb', 'ast'].forEach((k) => used.add(k)); }
  } else {
    const rush = () => { used.add('carries'); used.add('rushing_yards'); return combo('Rush', [[d('carries'), '', ''], [d('rushing_yards'), d('carries') ? ' for ' : '', 'yds']], pos === 'RB'); };
    const rec = () => { ['receptions', 'targets', 'receiving_yards'].forEach((k) => used.add(k)); return combo('Rec', [[d('receptions'), '', ''], [d('targets'), ' / ', ''], [d('receiving_yards'), ' for ', 'yds']], pos === 'WR' || pos === 'TE'); };
    const hasRush = has('carries') || has('rushing_yards'), hasRec = has('receptions') || has('receiving_yards');
    if (pos === 'QB' && ['completions', 'attempts', 'passing_yards'].some(has)) { // "20.6 (16th) / 31.4 (12th) for 242.2 yds (21st)", like his QB lines
      ['completions', 'attempts', 'passing_yards'].forEach((k) => used.add(k));
      out.push(combo('Pass', [[d('completions'), '', ''], [d('attempts'), ' / ', ''], [d('passing_yards'), ' for ', 'yds']], true));
    }
    if (pos === 'WR' || pos === 'TE') { if (hasRec) out.push(rec()); if (hasRush) out.push(rush()); } else { if (hasRush) out.push(rush()); if (hasRec) out.push(rec()); }
  }
  const tds = keys.filter((k) => /_tds$/.test(k) && !used.has(k)), fps = keys.filter((k) => /^fp|fpts/.test(k));
  keys.filter((k) => !used.has(k) && !tds.includes(k) && !fps.includes(k) && k !== 'rush_rec_yds').forEach((k) => out.push(one(k)));
  if (has('rush_rec_yds')) out.push(one('rush_rec_yds'));
  tds.forEach((k) => out.push(one(k))); fps.forEach((k) => out.push(one(k)));
  return out;
}
// other sports have no depth chart: a player's role = his rank at his position on his team by season volume (minutes in basketball)
const NT_ROLE = {};
const NT_VOL = { QB: 'attempts', RB: 'carries', WR: 'receiving_yards', TE: 'receiving_yards' };
function ntRoles(sp) {
  const U = tUni(sp), k = `${sp}|${U.players.length}|${U.season}`;
  if (NT_ROLE[sp] && NT_ROLE[sp].k === k) return NT_ROLE[sp].m;
  const m = new Map(), by = new Map();
  U.players.forEach((p) => { if (!p.team || /^\s*team$/i.test(p.name || '')) return; const key = isBB(sp) ? 'min' : NT_VOL[p.pos]; if (!key) return;
    const vol = p.logs.filter((r) => r.season === U.season).reduce((t, r) => t + (Number(r[key]) || 0), 0); const g = `${p.team}|${p.pos}`; if (!by.has(g)) by.set(g, []); by.get(g).push([p, vol]); });
  by.forEach((a) => a.sort((x, y) => y[1] - x[1]).forEach(([p], i) => m.set(String(p.pid), i + 1)));
  NT_ROLE[sp] = { k, m }; return m;
}
const NT_DEPTHS = { bb: { G: ['1', '2', 'all', '12'], F: ['1', '2', 'all', '12'], C: ['1', 'all'] } };
// how other RB1s / RB2s / all RBs / RB1 + RB2 (basketball: G1 / G2 / all Gs / G1 + G2, by minutes) did against this defense this season
const NT_VS_KEYS = ['carries', 'rushing_yards', 'rushing_tds', 'targets', 'receptions', 'receiving_yards', 'receiving_tds', 'completions', 'attempts', 'passing_yards', 'passing_tds', 'passing_interceptions', 'fp_ppr',
  'pts', 'reb', 'ast', 'fg3m', 'fgm', 'fga', 'min', 'stl', 'blk', 'fpts'];
function ntVsPool(sp, p, d) {
  const U = tUni(sp), pos = p.pos, pair = d === '12';
  if (sp === 'nfl') {
    const fits = (r) => r.season === U.season && r.position === pos && (d === 'all' || pair || r.depth === Number(d));
    return pair ? combineTop2(DATA.logs.filter(fits), NT_VS_KEYS) : DATA.logs.filter(fits);
  }
  const roles = ntRoles(sp), rows = [];
  U.players.forEach((q) => { if (q.pos !== pos) return; const role = roles.get(String(q.pid)); if (!role) return; if (!(d === 'all' || (pair ? role <= 2 : role === Number(d)))) return;
    q.logs.forEach((r) => { if (r.season === U.season) rows.push({ ...r, player: q.name, player_id: q.pid, depth: role, team: r.team || q.team }); }); });
  if (!pair) return rows;
  const g = new Map(); rows.forEach((r) => { const k = `${r.game_id || `${r.season}|${r.week}`}|${r.team}`; if (!g.has(k)) g.set(k, []); g.get(k).push(r); });
  return [...g.values()].map((a) => { a.sort((x, y) => x.depth - y.depth); const o = { ...a[0], player: a.map((x) => x.player).join(' + '), pair: true };
    NT_VS_KEYS.forEach((k) => { const vs = a.map((x) => x[k]).filter((v) => v != null && v !== ''); o[k] = vs.length ? Math.round(vs.reduce((t, v) => t + Number(v), 0) * 10) / 10 : null; });
    if (a.some((x) => x.targets == null || x.targets === '')) o.targets = null; if (a.some((x) => x.fga == null || x.fga === '')) o.fga = null; return o; });
}
function ntVsDef(sp, p, opp) {
  const depths = sp === 'nfl' ? (typeof DEPTHS !== 'undefined' && DEPTHS[p.pos]) : isBB(sp) ? NT_DEPTHS.bb[p.pos] : DEPTHS[p.pos];
  if (!opp || !depths) return null;
  const pos = p.pos;
  if (NT.vsFor !== `${sp}|${p.pid}` || !depths.includes(NT.vsD)) {
    if (sp === 'nfl') NT.vsD = usualDepth(p.pid, pos); else { const r = String(ntRoles(sp).get(String(p.pid)) || 1); NT.vsD = depths.includes(r) ? r : depths[depths.length - 1]; }
    NT.vsFor = `${sp}|${p.pid}`;
  }
  const d = NT.vsD, pair = d === '12', pool = ntVsPool(sp, p, d);
  const ord = (r) => (isBB(sp) ? String(r.date) : String((r.week || 0) + 100));
  const rows = pool.filter((r) => r.opp === opp).sort((a, b) => (ord(a) < ord(b) ? 1 : -1)), lbl = depthLbl(pos, d);
  const cols = ntGlCols(sp, pos); if (ntF()) { const fk = isBB(sp) ? 'fpts' : 'fp_ppr'; cols.push(['FPts', (r) => show(tVal(r, fk))]); }
  const mk = T_MAIN[pos], av = (rs) => mean(rs.map((r) => Number(tVal(r, mk)) || 0)), a1 = rows.length ? av(rows) : null, a2 = pool.length ? av(pool) : null;
  const nm = (r) => r.player.split(' + ').map((x) => x.trim().replace(/^(\S)\S* /, '$1. ')).join(' + ');
  const when = (r) => (isBB(sp) ? ntDay(sp, r) : r.week);
  return [h('h4', null, badge(opp, 'sm'), `${lbl} vs ${TI(opp).nick || opp}`),
    h('div', { class: 'nt-dep' }, depths.map((x) => h('button', { type: 'button', 'aria-pressed': String(x === d), onclick: () => { NT.vsD = x; ntLook(); } }, depthBtn(pos, x)))),
    !rows.length ? h('p', { class: 'empty' }, `No ${lbl} games vs ${opp} this season.`) : [
      a1 != null ? ntItem({ name: p.name, pid: p.pid, team: p.team, pos, l: `${lbl} vs ${opp}`, v: `${show(a1)} ${ntStat(sp, mk)}/g (${rows.length} g), ${show(a2)} vs everyone` }, `${ntStat(sp, mk)}/g`, [show(a1), h('small', null, `  ${show(a2)} vs all`)]) : null,
      h('div', { class: 'tblwrap nt-gl' }, h('table', { class: 'dvp' },
        h('thead', null, h('tr', null, h('th', { class: 'l' }, isBB(sp) ? 'Date' : 'Wk'), h('th', { class: 'l' }, 'Player'), d === 'all' ? h('th', { class: 'l' }, 'Role') : null, cols.map(([l]) => h('th', null, l)), h('th', null, ''))),
        h('tbody', null, rows.map((r) => { const it = { l: nm(r), v: ntLine(sp, pos, r) };
          return h('tr', { draggable: 'true', ondragstart: (e) => { NT.drag = [it]; e.dataTransfer.setData('text/plain', `${ntTxt(it, true)} ${it.v}`); e.dataTransfer.effectAllowed = 'copyMove'; }, ondragend: () => { NT.drag = null; ntMark(null); } },
            h('td', { class: 'l' }, when(r)), h('td', { class: 'l nt-pn', title: r.player }, nm(r), h('small', null, ` ${r.team}`)), d === 'all' ? h('td', { class: 'l' }, `${pos}${r.depth}`) : null,
            cols.map(([, f]) => h('td', null, f(r))), h('td', null, h('button', { type: 'button', class: 'nt-p', 'aria-label': `Add ${r.player} vs ${opp} to notes`, onclick: () => ntAdd([it]) }, '+')));
        })))),
      !isBB(sp) && sp !== 'nfl' ? h('p', { class: 'note', style: 'margin:4px 0 0;font-size:.75rem' }, `${pos}1 / ${pos}2 = by season ${NT_VOL[pos] === 'attempts' ? 'pass attempts' : NT_VOL[pos] === 'carries' ? 'carries' : 'receiving yards'} on their team.`)
        : isBB(sp) ? h('p', { class: 'note', style: 'margin:4px 0 0;font-size:.75rem' }, `${pos}1 / ${pos}2 = most minutes at the position on their team this season.`) : null]];
}
// thresholds vs a defense (shared with team pages), + drops a summary line into the notes
const ntHits = (sp, team) => vHitsBox(sp, team, (l, v) => ntAdd([{ l, v }]), () => ntLook());
// game log as a normal table (like the player page): tick rows to add several, + adds one, rows drag into notes
function ntGlTable(sp, p, me, U, shown, ord, drawSel, pair, both) {
  const pos = p.pos, cols = ntGlCols(sp, pos), canPair = ntCanPair(pos), ps = `${pos}1 + ${pos}2`;
  if (ntF()) { const fk = isBB(sp) ? 'fpts' : 'fp_ppr'; cols.push(['FPts', (r) => show(tVal(r, fk))]); }
  const mainK = T_MAIN[pos];
  const head = h('h4', null, 'Game Log', canPair ? (() => { const x = vSeg([[false, 'Just Him'], [true, ps]], !!pair, (v) => { NT.pair = v; NT.sel.clear(); ntLook(); }, 'Game log players'); x.style.marginLeft = 'auto'; return x; })() : null);
  if (!shown.length) return [head, h('p', { class: 'empty' }, 'No games yet.')];
  return [head, h('div', { class: 'tblwrap nt-gl' }, h('table', { class: 'dvp' },
    h('thead', null, h('tr', null, h('th', null, ''), h('th', { class: 'l' }, isBB(sp) ? 'Date' : 'Wk'), h('th', { class: 'l' }, 'Opp'), pair ? h('th', { class: 'l' }, ps) : null, h('th', null, 'Rk'), cols.map(([l]) => h('th', null, l)), h('th', null, ''))),
    h('tbody', null, shown.map((r) => {
      const key = `${ord(r)}|${r.opp}${pair ? '|p' : ''}`, old = r.season !== U.season && !isBB(sp) ? ` '${String(r.season).slice(2)}` : '', oldBB = r.season !== U.season && isBB(sp) ? ` '${String(r.season - 1).slice(2)}` : '';
      const who = pair ? ` ${ps}${r.who ? ` (${r.who}${r.solo ? ', only one' : ''})` : ''}` : '';
      const it = { ...me, key, l: `${isBB(sp) ? `${ntDay(sp, r)}${oldBB} ` : ''}vs ${r.opp}${old}${who}`, v: ntLine(sp, pos, r) }, d = r.season === U.season ? tDv(sp, r.opp, pos, mainK) : null;
      const cb = h('input', { type: 'checkbox', 'aria-label': `Select ${it.l}`, onchange: (e) => { if (e.target.checked) NT.sel.set(key, it); else NT.sel.delete(key); drawSel(); } }); cb.checked = NT.sel.has(key);
      return h('tr', { draggable: 'true', ondragstart: (e) => { const s2 = NT.sel.has(key) ? [...NT.sel.values()] : [it]; NT.drag = s2; e.dataTransfer.setData('text/plain', s2.map((x) => `${ntTxt(x, true)} ${x.v}`).join('\n')); e.dataTransfer.effectAllowed = 'copyMove'; }, ondragend: () => { NT.drag = null; ntMark(null); } },
        h('td', null, cb), h('td', { class: 'l' }, isBB(sp) ? `${ntDay(sp, r)}${oldBB}` : `${r.week}${old}`), h('td', { class: 'l' }, r.home === 0 ? '@ ' : r.home === 1 ? 'vs ' : '', r.opp),
        pair ? h('td', { class: 'l nt-pn', title: r.who || '' }, r.who ? `${r.who}${r.solo ? ' (only one)' : ''}` : '—') : null,
        h('td', null, d ? vRk(d.rank, d.n) : '—'), cols.map(([, f]) => h('td', null, f(r))),
        h('td', null, h('button', { type: 'button', class: 'nt-p', 'aria-label': `Add ${it.l} to notes`, onclick: () => ntAdd([it]) }, '+')));
    }))))];
}
// rest of season: projections over every game left, schedule strength and the next few opponents (all addable)
function ntRos(sp, p, me, st) {
  const main = ntF() ? (isBB(sp) ? 'fpts' : 'fp_ppr') : T_MAIN[p.pos];
  const keys = [main, ...st.map(([k]) => k).filter((k) => k !== main && k !== 'min')].slice(0, ntF() ? 4 : 3);
  const R = tProjectROS(sp, p, main); if (!R || !R.n) return null;
  const word = R.sos == null ? null : R.sos >= 0.6 ? 'Easy' : R.sos <= 0.4 ? 'Tough' : 'Average', cls = R.sos == null ? '' : R.sos >= 0.6 ? 'g' : R.sos <= 0.4 ? 'r' : '';
  const L = (k) => ntStat(sp, k), gl = plural2(R.n, 'Game');
  const sched = word ? ntItem({ ...me, l: 'ROS Schedule', v: `${word} vs ${p.pos}s (avg opp ${ordinal(Math.round(R.avgRank))} of ${R.rankN}), ${R.soft} easy, ${R.tough} tough` }, 'Schedule',
    [h('span', { class: `grade ${cls}` }, word), h('small', null, `  ${R.soft} easy, ${R.tough} tough`)]) : null;
  const projs = keys.map((k) => { const x = k === main ? R : tProjectROS(sp, p, k); if (!x || !x.n || x.proj == null) return null;
    return ntItem({ ...me, l: `ROS ${L(k)}`, v: `${show(x.proj)}/g, ${Math.round(x.total)} total (${gl})` }, `${L(k)}`, [show(x.proj), h('small', null, `/g  ${Math.round(x.total)} tot`)]); });
  const opps = R.games.slice(0, isBB(sp) ? 6 : 8).map((x) => {
    const at = `${x.home ? 'vs' : '@'} ${x.opp}`, d = x.d;
    return ntItem({ ...me, l: `${x.label} ${at}`, v: `proj ${show(x.proj)} ${L(main)}${d ? `, ${x.opp} allows ${show(d.pg)}/g (${ordinal(d.rank)})` : ''}` },
      `${x.label} ${at}`, show(x.proj), d ? d.rank : null, d ? d.n : null);
  });
  return [h('h4', null, `Rest of Season`, h('small', { style: 'margin-left:auto;font-weight:400;color:var(--muted)' }, `${gl} left`)), sched, projs,
    h('h4', null, `Upcoming`, h('small', { style: 'margin-left:auto;font-weight:400;color:var(--muted)' }, `Proj ${L(main)}`)), opps,
    R.games.length > opps.length ? h('p', { class: 'note', style: 'margin:4px 0 0;font-size:.75rem' }, `+${R.games.length - opps.length} more after these`) : null];
}
// every rushing TD a defense allows (QBs, RBs, WRs, TEs), ranked 1st = fewest
const NT_RTD = {};
function ntRushTd(sp, t) {
  const ms = ['QB', 'RB', 'WR', 'TE'].map((p) => tDvMap(sp, p, 'rushing_tds')), k = `${sp}|${S.dvWin}|${ms.map((m) => m.size).join(',')}|${(sp === 'nfl' ? DATA.matchups_weekly : SPX[sp]().logs || []).length}`;
  if (!NT_RTD[k]) {
    const m = new Map();
    ms.forEach((x) => x.forEach((v, d) => { const o = m.get(d) || { pg: 0, games: v.games }; o.pg += v.pg; m.set(d, o); }));
    NT_RTD[k] = m;
  }
  return tDvRank(NT_RTD[k], t);
}
// what a defense allows, written the way Ben pastes it into notes, with colored rank pills on screen:
//   NFL/CFB  "RB: 19.7 (4th) for 78.5 yds (7th)", "WR: 11.2 (18th) / 17.8 (13th) for 147.2 yds (16th)" (catches / targets for yds)
//   NBA/CBB  "G: 24.1 pts (5th), 8.3 reb (12th), 6.2 ast (20th)"
// then the smaller stats (TDs, or 3PM / PRA in basketball) two to a row
function ntDefRows(sp, t) {
  const d = (pos, k) => tDvW(sp, t, pos, k), pill = (x) => vRkPill(x.rank, x.n);
  const row = (lbl, parts) => { // parts: [stat, joiner before it, unit]
    const ok = parts.filter(([x]) => x); if (!ok.length) return null;
    const txt = ok.map(([x, j, u], i) => `${i ? j : ''}${show(x.pg)}${u ? ` ${u}` : ''} (${ordinal(x.rank)})`).join('');
    const vis = ok.map(([x, j, u], i) => [i ? j : '', `${show(x.pg)}${u ? ` ${tTitle(u)}` : ''}`, ' ', pill(x)]);
    return ntItem({ l: `${lbl}:`, v: txt, rn: ok[0][0].n }, lbl, h('span', { class: 'nt-dv' }, vis));
  };
  const cell = (lbl, x) => (x ? ntItem({ l: `${lbl}:`, v: `${show(x.pg)} (${ordinal(x.rank)})` }, lbl, show(x.pg), x.rank, x.n) : null);
  const pairs = (cells) => { const c = cells.filter(Boolean); return c.length ? h('div', { class: 'nt-2' }, c) : null; };
  if (isBB(sp)) {
    return [T_POS[sp].map((pos) => row(pos, [[d(pos, 'pts'), '', 'pts'], [d(pos, 'reb'), ', ', 'reb'], [d(pos, 'ast'), ', ', 'ast']])),
      pairs(T_POS[sp].flatMap((pos) => [cell(`${pos} 3PM`, d(pos, 'fg3m')), cell(`${pos} PRA`, d(pos, 'pra'))]))];
  }
  const rec = (pos) => [[d(pos, 'receptions'), '', ''], [d(pos, 'targets'), ' / ', ''], [d(pos, 'receiving_yards'), d(pos, 'receptions') || d(pos, 'targets') ? ' for ' : '', 'yds']];
  return [row('QB', [[d('QB', 'passing_yards'), '', 'yds']]), row('RB', [[d('RB', 'carries'), '', ''], [d('RB', 'rushing_yards'), d('RB', 'carries') ? ' for ' : '', 'yds']]),
    row('RB Rec', rec('RB')), row('WR', rec('WR')), row('TE', rec('TE')),
    pairs([cell('QB Pass TDs', d('QB', 'passing_tds')), cell('Rush TDs', ntRushTd(sp, t)), cell('WR Rec TDs', d('WR', 'receiving_tds')), cell('TE Rec TDs', d('TE', 'receiving_tds'))])];
}
function ntGame(sp, g) {
  const T = [g.away_team, g.home_team], sl = g.spread_line, U = tUni(sp), tabs = sp === 'nfl' ? ['Odds', 'Matchup', 'Players', 'Usage', 'Lines', 'Thresholds'] : ['Odds', 'Matchup', 'Players', 'Lines', 'Thresholds'], tab = tabs.includes(NT.look.tab) ? NT.look.tab : 'Matchup';
  const hd = (t, x) => h('h4', null, badge(t, 'sm'), `${TI(t).nick || t}${x ? ` ${x}` : ''}`), R = (l, v, o) => ntItem({ l, v }, (o && o.t) || l, (o && o.b) || v, o && o.rk, o && o.n), px = (o) => (o == null ? '' : ` (${oddsTxt(o)})`);
  const body = { Odds: () => {
    const out = [];
    if (sl != null) out.push(R('Spread', `${T[0]} ${spreadTxt(sl)}${px(g.away_spread_odds)}`), R('Spread', `${T[1]} ${spreadTxt(-sl)}${px(g.home_spread_odds)}`));
    [['away', T[0]], ['home', T[1]]].forEach(([s, t]) => { if (g[`${s}_moneyline`] != null) out.push(R('Moneyline', `${t} ${oddsTxt(g[`${s}_moneyline`])}`)); });
    if (g.total_line != null) { out.push(R('Total', `O ${show(g.total_line)}${px(g.over_odds)}`), R('Total', `U ${show(g.total_line)}${px(g.under_odds)}`)); if (sl != null) out.push(R('Implied Total', `${T[0]} ${show((g.total_line - sl) / 2)}`), R('Implied Total', `${T[1]} ${show((g.total_line + sl) / 2)}`)); }
    if (g.proj_total != null) out.push(R('Projected Total', show(g.proj_total)));
    if (vFinal(sp, g)) out.unshift(R('Final', `${T[0]} ${g.away_score}, ${T[1]} ${g.home_score}`));
    return out.length ? out : h('p', { class: 'empty' }, 'No odds posted yet.');
  }, Matchup: () => T.map((t) => {
    const p = vTeamPts(sp).get(t), n = vTeamPts(sp).size;
    // points scored: 1st = most points, colored green like other offense ranks; points allowed: 1st = fewest, same colors as defense ranks
    const off = (rk) => h('span', { class: 'vx-rkp', style: `--c:${vRkColor(n + 1 - rk, n)}` }, ordinal(rk));
    return [hd(t), p ? h('div', { class: 'nt-2' }, ntItem({ l: `${t} Points Scored`, v: `${show(p.pfg)}/g (${ordinal(p.pfRank)})`, rn: n, ro: 1 }, 'Points Scored', [show(p.pfg), ' ', off(p.pfRank)]),
      R(`${t} Points Allowed`, `${show(p.pag)}/g (${ordinal(p.paRank)})`, { t: 'Points Allowed', b: show(p.pag), rk: p.paRank, n })) : null,
      hd(t, 'Defense Allows'), ntDefRows(sp, t)];
  }).reduce((a, x, i) => (i ? [...a, x] : [h('div', { class: 'nt-win' }, h('small', null, 'Defense stats'), tDvWinSeg(() => ntLook())), x]), []), Players: () => T.map((t) => {
    const ps = U.players.filter((p) => p.team === t).sort((a, b) => tUsage(sp, b) - tUsage(sp, a)), cap2 = { QB: 2, RB: 3, WR: 5, TE: 2 };
    const list = isBB(sp) ? ps.slice(0, 10) : T_POS[sp].flatMap((pos) => ps.filter((p) => p.pos === pos).slice(0, cap2[pos]));
    return [hd(t), list.map((p) => h('button', { type: 'button', class: 'nt-i', onclick: () => ntGo({ g, tab: 'Players', pid: p.pid }) }, h('span', null, `${p.name} (${p.pos})`, (() => { const o = t === T[0] ? T[1] : T[0], x = ntGrade(sp, o, p.pos); return x ? h('span', { class: 'nt-gr' }, `vs ${o} `, x) : null; })()), h('small', null, `${show(tAvg(p.logs, T_MAIN[p.pos]))} ${ntStat(sp, T_MAIN[p.pos])}`)))];
  }), Usage: () => T.map((t) => {
    const keys = teamKeys(t, 'l5'), rows = DATA.logs.filter((r) => r.team === t && keys.has(`${r.season}|${r.week}`));
    return [['targets', 'Target Share'], ['carries', 'Carry Share']].map(([k, l]) => {
      const m = new Map(); let tot = 0; rows.forEach((r) => { const v = r[k] || 0; tot += v; m.set(r.player_id, { r, v: ((m.get(r.player_id) || {}).v || 0) + v }); });
      return [hd(t, `${l} L5`), [...m.values()].filter((x) => x.v).sort((a, b) => b.v - a.v).slice(0, k === 'targets' ? 6 : 4).map(({ r, v }) => { const s = `${Math.round((v / tot) * 100)}%`, pl = U.byPid.get(String(r.player_id)), it = { l: `L5 ${l}`, v: s, ...(pl ? { pid: pl.pid, name: pl.name, team: pl.team, pos: pl.pos } : { l: `${r.player} L5 ${l}` }) }; return ntItem(it, `${r.player} (${r.position})`, s); })];
    });
  }), Lines: () => T.map((t) => {
    let a, rows;
    if (sp === 'nfl') { const gs = DATA.team_games.filter((x) => x.team === t && x.season === S.season); const A = aggTeam(gs); if (!A.games) return null; a = [['ATS', A.ats], ['O/U', A.ou], ['ATS As Favorite', A.ats_fav], ['ATS As Underdog', A.ats_dog], ['ATS Home', A.ats_home], ['ATS Away', A.ats_away]]; rows = lineRows(gs).sort((x, y) => y.gkey - x.gkey).map((r) => [`Wk ${r.week} ${r.opp}`, `${r.res}, ${r.ats}, ${r.ouTxt}`]); }
    else { const x = xgAts(t, sp); a = x.n ? [['ATS', `${x.w}-${x.l}${x.p ? `-${x.p}` : ''}`], ['O/U', `${x.o}-${x.u}`]] : []; rows = xgAtsRows(t, sp).reverse().map((r) => [`${ntDay(sp, r)} ${r.opp}`, `${r.score}, ${r.ats}, ${r.oures}`]); }
    return [hd(t), a.map(([l, v]) => R(`${t} ${l}`, v, { t: l })), rows.slice(0, 5).map(([l, v]) => R(`${t} ${l}`, v, { t: l }))];
  }), Thresholds: () => { const d = T.includes(NT.hitT) ? NT.hitT : T[1];
    return [h('div', { class: 'nt-dep' }, T.map((t) => h('button', { type: 'button', 'aria-pressed': String(t === d), onclick: () => { NT.hitT = t; ntLook(); } }, badge(t, 'sm'), ` ${TI(t).nick || t} Defense`))), ntHits(sp, d)];
  } }[tab];
  return [h('button', { type: 'button', class: 'nt-back', onclick: () => ntGo({}) }, '‹ All Games'),
    h('div', { class: 'nt-h' }, badge(T[0]), h('span', null, h('b', null, `${TI(T[0]).nick || T[0]} @ ${TI(T[1]).nick || T[1]}`), h('small', null, [dayTxt(kickDate(g)), tmTxt(kickDate(g))].join(', '))), badge(T[1]), h('button', { type: 'button', class: 'nt-b', onclick: () => ntAddHead(ntGameH2(g), 2, () => ntGameHead(g, true)) }, '+ Game')),
    h('div', { class: 'nt-tabs' }, tabs.map((x) => h('button', { type: 'button', 'aria-pressed': String(x === tab), onclick: () => { NT.look.tab = x; ntLook(); } }, x))), body()];
}
const ntGameBtn = (g) => h('button', { type: 'button', class: 'nt-i', onclick: () => { ntQ('.nt-q').value = ''; ntGo({ g }); } }, badge(g.away_team, 'sm'), badge(g.home_team, 'sm'), h('span', null, `${TI(g.away_team).nick || g.away_team} @ ${TI(g.home_team).nick || g.home_team}`), h('small', null, dayTxt(kickDate(g))));
function ntLook() {
  const el = ntQ('.nt-res'), q = ntQ('.nt-q'); if (!el) return;
  const sp = S.sport, s = q.value.trim().toLowerCase();
  if (s.length > 1) {
    const w = s.split(/\s+/).filter((x) => !['vs', 'v', '@', 'at'].includes(x)), U = tUni(sp);
    const gs = vGames(sp).filter((g) => { const a = ntMatchTxt(g, g.away_team), b = ntMatchTxt(g, g.home_team); return w.every((x) => a.includes(x) || b.includes(x)) && (w.length < 2 || (w.some((x) => a.includes(x)) && w.some((x) => b.includes(x))) || w.every((x) => a.includes(x)) || w.every((x) => b.includes(x))); });
    const up = gs.filter((g) => g.status !== 'final').sort((a, b) => (a.gameday < b.gameday ? -1 : 1)), past = gs.filter((g) => g.status === 'final').sort((a, b) => (a.gameday < b.gameday ? 1 : -1));
    const ps = U.players.filter((p) => { const n = `${nmKey(p.name)} ${p.name.toLowerCase()}`; return w.every((x) => n.includes(x)); }).sort((a, b) => tUsage(sp, b) - tUsage(sp, a)).slice(0, 8);
    tRC(el, ps.map((p) => h('button', { type: 'button', class: 'nt-i', onclick: () => { q.value = ''; const nx = U.next.get(p.team); ntGo({ pid: p.pid, g: nx ? nx.g : null }); } }, badge(p.team, 'sm'), h('span', null, p.name), h('small', null, `${p.pos}, ${p.team}`))), [...up.slice(0, 4), ...past.slice(0, up.length ? 2 : 4)].map(ntGameBtn), !ps.length && !gs.length ? h('p', { class: 'empty' }, 'No matches') : null);
  } else if (NT.look.pid) tRC(el, ntPlayer(sp, NT.look.pid)); else if (NT.look.g) tRC(el, ntGame(sp, NT.look.g));
  else { const sl = vSlate(sp); tRC(el, sl.length ? [h('h4', null, vSlateLabel(sp, sl)), sl.map(({ g }) => ntGameBtn(g))] : h('p', { class: 'empty' }, 'No upcoming games.')); }
}

// ---------------------------------------------------------------- page
function ntMake(title, grp, games) {
  const n = { id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, sp: S.sport, title, grp: grp || '', html: '', at: Date.now(), ts: Date.now(), ...(ntF() ? { f: 1 } : {}) };
  if (games) n.html = games.map((g) => h('div', null, ntGameH2(g), h('div', null, h('br'))).innerHTML).join('');
  NT.all.push(n); NT.open[ntK()] = n.id; ntSetR(null); ntMount(true); ntTouch(n);
}
// same matchup grade as the game page's Players tab
function ntGrade(sp, opp, pos) {
  const d = tDv(sp, opp, pos, T_MAIN[pos]); if (!d) return null;
  const N = sp === 'nfl' ? 32 : sp === 'nba' ? 30 : Math.max(2, SPX[sp]().nDef || 130), [e, t] = { nfl: [7, 8], nba: [7, 8], cbb: [60, 60], cfb: [20, 20] }[sp], r = d.rank;
  return h('span', { class: `grade ${r >= N - e ? 'g' : r <= t ? 'r' : ''}`, title: `${opp} ranks ${r} of ${N} against ${pos}s (${N} = easiest)` }, `${GRADES[Math.max(0, Math.min(12, Math.round(((r - 1) / (N - 1)) * 12)))]} matchup`);
}
function ntNewMenu(box) {
  const sp = S.sport, td = etToday(), end = dayShift(td, isBB(sp) ? 3 : 8), by = new Map();
  vGames(sp).filter((g) => g.status !== 'final' && g.gameday >= td && g.gameday <= end).sort((x, y) => (x.gameday < y.gameday ? -1 : 1)).forEach((g) => { if (!by.has(g.gameday)) by.set(g.gameday, []); by.get(g.gameday).push(g); });
  const b = (t, f) => h('button', { type: 'button', class: 'nt-b', onclick: f }, t), grp = (g) => (isBB(sp) ? new Date().toLocaleDateString([], { month: 'long', year: 'numeric' }) : g ? `Week ${g.week}` : '');
  if (ntF()) { tRC(box, b('Blank Note', () => ntMake('New Note', '')), b('Injuries', () => ntMake('Injuries', '')), b('Waivers', () => ntMake('Waivers', '')), b('Trades', () => ntMake('Trades', ''))); return; }
  const first = [...by.values()][0];
  tRC(box, b('Blank Note', () => ntMake('New Note', grp(first && first[0]))), [...by].slice(0, 6).map(([, gs]) => { const d = dayTxt(kickDate(gs[0])); return b(`${d} (${plural2(gs.length, 'Game')})`, () => ntMake(d, grp(gs[0]), gs.length <= 20 ? gs : null)); }));
}
const plural2 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function ntSettings(box) {
  const ok = !!ntTok(), rp = h('input', { class: 'nt-q', placeholder: 'yourname/private-repo', 'aria-label': 'Private GitHub repo', value: ntRepo(), autocapitalize: 'off', autocorrect: 'off' });
  const key = h('input', { class: 'nt-q', type: 'password', placeholder: ok ? 'Key saved. Paste a new one to replace it' : 'GitHub key', 'aria-label': 'GitHub key', autocomplete: 'off' });
  tRC(box, h('div', { class: 'card nt-set' }, h('h2', null, 'Sync Notes'), h('p', { class: 'note' }, 'Notes save on this device. Add a private GitHub repo to sync your phone and computer. Your key needs access to that repo too.'), rp, key,
    h('div', { class: 'nt-bar' }, h('button', { type: 'button', class: 'nt-b pri', onclick: () => { if (key.value.trim()) { try { localStorage.setItem('ml-gh-token', key.value.trim()); } catch (e) { /* storage off */ } } tStore.set('ml-bets-repo', rp.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '')); if (!ntTok() || !ntRepo()) { vToast('Add the repo and your key'); return; } ntStatus('Syncing…'); ntSync(); } }, 'Sync Now'))));
}
function ntMount(force) {
  const root = vRoot(), sp = S.sport, n = ntCur(), sig = `${ntK()}|${n ? n.id : ''}`; if (!root) return;
  if (!force && NT.shell && root.contains(NT.shell) && NT.sig === sig) return; // never redraw under the cursor
  if (NT.sp !== ntK()) { NT.look = {}; NT.sel.clear(); ntSetR(null); NT.sp = ntK(); } NT.sig = sig;
  ntPopClose(); const old = ntEd() || NT.edEl, keepQ = (ntQ('.nt-q') || {}).value || '', hadFocus = !!old && document.activeElement === old, R = NT.range;
  const was = old && n && R && old.dataset.id === n.id && old.contains(R.startContainer) && ntHtml(old) === n.html ? ntPath(old, R) : null;
  const L = ntSheets(sp), gr = new Map(); L.forEach((x) => { const k = x.grp || 'Notes'; if (!gr.has(k)) gr.set(k, []); gr.get(k).push(x); });
  const menu = h('div', { class: 'nt-new', hidden: true }), tools = (t, f, l) => h('button', { type: 'button', class: 'nt-b', 'aria-label': l, onmousedown: (e) => e.preventDefault(), onclick: f }, t);
  const tog = (f) => () => { const same = menu.dataset.k === f.name && !menu.hidden; menu.hidden = same; menu.dataset.k = f.name; if (!same) f(menu); };
  const pick = h('select', { 'aria-label': 'Note', onchange: (e) => { NT.open[ntK()] = e.target.value; ntSetR(null); ntStore(); ntMount(true); } }, [...gr].map(([k, a]) => h('optgroup', { label: k }, a.map((x) => h('option', { value: x.id, selected: n && x.id === n.id }, x.title || 'Untitled')))));
  const cmd = (c, v) => () => { ntEd().focus(); document.execCommand(c, false, v); ntSaveEd(); };
  const ed = n && h('div', { class: 'nt-ed', 'data-id': n.id, contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Notes', 'data-ph': 'Write here, or add stats from the lookup', oninput: ntSaveEd, onblur: () => setTimeout(ntHere), onfocus: () => document.querySelectorAll('.nt-here').forEach((x) => x.remove()),
    onpaste: (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); },
    oncopy: (e) => {
      const z = getSelection(); if (!z.rangeCount || !e.clipboardData) return;
      const d = h('div'); d.append(z.getRangeAt(0).cloneContents()); if (!d.querySelector('.nt-rkp')) return;
      const t = d.cloneNode(true); t.querySelectorAll('.nt-rkp').forEach((x) => x.replaceWith(`(${x.textContent})`));
      d.querySelectorAll('.nt-rkp').forEach((x) => { const c = x.style.getPropertyValue('--rc') || 'rgb(120,120,120)', bg = c.replace(/^rgb\((.*)\)$/, 'rgba($1,0.16)');
        x.setAttribute('style', `color:${c};background:${bg};border-radius:999px;padding:0 6px;font-weight:700`); x.removeAttribute('class'); });
      e.clipboardData.setData('text/plain', t.textContent); e.clipboardData.setData('text/html', d.innerHTML); e.preventDefault();
    },
    onclick: (e) => {
      if (e.target.tagName === 'HR') { ntHrPop(e.target); return; }
      const tm = e.target.closest('.nt-tm'); if (tm) { ntCirclePop(tm); return; }
      const h3 = e.target.matches && e.target.matches('h3[data-t]') ? e.target : null;
      if (h3) { const b = h3.getBoundingClientRect(), w = parseFloat(getComputedStyle(h3, '::before').width) || 25; if (e.clientX <= b.left + w + 4) { ntCirclePop(h3); return; } }
      const c = e.target.closest('.nt-chip'); if (c && !c.classList.contains('editing')) { if (c.dataset.x === 'ctp') ntCtpPop(c); else ntPop(c); }
    },
    ondblclick: (e) => { const c = e.target.closest('.nt-chip'); if (c && !c.classList.contains('editing')) { e.preventDefault(); if (c.dataset.x === 'ctp') ntCtpPop(c); else ntEditChip(c); } },
    ondragstart: (e) => { const c = e.target.closest && e.target.closest('.nt-chip'); if (c) { NT.drag = c; e.dataTransfer.setData('text/plain', ntChipTxt(c)); ntPopClose(); } },
    ondragend: () => { NT.drag = null; ntMark(null); ed.classList.remove('over'); },
    ondragover: (e) => { if (!NT.drag) return; e.preventDefault(); ed.classList.add('over'); ntMark(ntPoint(e.clientX, e.clientY)); },
    ondragleave: () => { ed.classList.remove('over'); ntMark(null); },
    ondrop: (e) => {
      if (!NT.drag) return; e.preventDefault(); ed.classList.remove('over'); ntMark(null);
      const d = NT.drag, r = ntPoint(e.clientX, e.clientY); NT.drag = null; if (!r) return;
      const hd = ntHeadOf(ed, r.startContainer), own = hd && hd.dataset.pid, cs = Array.isArray(d) ? d.map((it) => ntChip(it, it.pid && own !== String(it.pid))) : [d];
      ntPut(r, cs); ntSaveEd(); ntFlash(cs); if (Array.isArray(d) && NT.sel.size) { NT.sel.clear(); ntLook(); }
    } });
  if (ed) { ntLoad(ed, n.html); ntSnap(n.id, ntHtml(ed), true); const fixed = ntHtml(ed); if (fixed !== n.html) { n.html = fixed; ntStore(); } NT.edEl = ed; } // older notes get updated to the newest layout
  const q = h('input', { type: 'search', class: 'nt-q', placeholder: 'Search a game, team or player', 'aria-label': 'Look up stats', oninput: ntLook }); q.value = keepQ;
  const sw = h('div', { class: 'nt-addas' }), drawSw = () => tRC(sw, 'Add As', ntSwatches(NT.c, (v, done) => { NT.c = v; if (done) drawSw(); })); drawSw();
  const lk = h('div', { class: 'card nt-lk' }, h('button', { type: 'button', class: 'nt-b nt-x', onclick: () => lk.classList.remove('open') }, 'Done'), q, sw, h('div', { class: 'nt-res' }));
  if (NT.shell && NT.shell.querySelector('.nt-lk.open')) lk.classList.add('open');
  const del = h('button', { type: 'button', class: 'nt-b', onclick: () => { if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Delete This Note?'; setTimeout(() => { del.dataset.sure = ''; del.textContent = 'Delete'; }, 3500); return; } n.del = true; n.html = ''; delete NT.open[ntK()]; ntTouch(n); ntMount(true); } }, 'Delete');
  NT.shell = h('div', { class: 'stack' }, h('div', { class: 'pg-head' }, h('h1', null, ntF() ? 'Fantasy Notes' : 'Notes'), ntF() ? vSeg([['nfl', 'NFL'], ['nba', 'NBA']], sp, (k) => { S.sport = k; tStore.set('ml-fnotes-sp', k); try { localStorage.setItem('ml-sport', k); } catch (e) { /* storage off */ } render(); }, 'Sport') : null),
    h('div', { class: 'nt-bar' }, L.length ? pick : null, h('button', { type: 'button', class: 'nt-b pri', onclick: tog(ntNewMenu) }, '+ New Note'), n ? del : null, h('button', { type: 'button', class: 'nt-b', onclick: tog(ntSettings) }, 'Sync')), menu,
    h('div', { class: 'nt' }, h('div', { class: 'card', style: 'overflow: visible; position: relative' }, n ? [
      h('div', { class: 'nt-top' }, (() => { const t = h('input', { class: 'nt-title', 'aria-label': 'Note title', value: n.title, oninput: () => { n.title = t.value; ntTouch(n); const o = pick.selectedOptions[0]; if (o) o.textContent = t.value || 'Untitled'; } }); return t; })(), h('span', { class: 'nt-st', role: 'status' }, NT.msg || 'Saved On This Device')),
      h('div', { class: 'nt-tools' }, (() => { const x = tools('↶', () => ntUndo(false), 'Undo'); x.title = 'Undo (Ctrl/Cmd+Z)'; return x; })(), (() => { const x = tools('↷', () => ntUndo(true), 'Redo'); x.title = 'Redo (Ctrl/Cmd+Shift+Z)'; return x; })(), tools(h('b', null, 'B'), cmd('bold'), 'Bold'), tools(h('i', null, 'I'), cmd('italic'), 'Italic'), tools('• List', cmd('insertUnorderedList'), 'List'), tools('Heading', cmd('formatBlock', 'h3'), 'Heading'), tools('Size', (e) => ntSizePop(e.currentTarget), 'Text and team circle size'), tools(['Teams', h('span', { class: 'nt-caret-dn', 'aria-hidden': 'true' }, ' ▾')], (e) => ntTeamsPop(e.currentTarget), 'Add a team circle'),
        ntF() ? null : tools('+ Bet', () => { const b = h('div', { class: 'nt-bet' }, 'Bet: '), s = NT.range && ed.contains(NT.range.startContainer) ? NT.range.startContainer : null; let at = s; while (at && at !== ed && at.parentNode !== ed) at = at.parentNode; if (at && at !== ed) at.after(b); else ed.append(b); const r = document.createRange(); r.selectNodeContents(b); r.collapse(false); ed.focus(); const z = getSelection(); z.removeAllRanges(); z.addRange(r); ntSaveEd(); }, 'Add a bet line'),
        ntF() ? tools(['My Roster', h('span', { class: 'nt-caret-dn', 'aria-hidden': 'true' }, ' ▾')], (e) => ntRosterPop(e.currentTarget), 'Add a player from your fantasy roster') : null,
        (() => { const x = tools(h('span', { class: 'nt-hrb', 'aria-hidden': 'true' }), () => ntRule(), 'Add a line'); x.title = 'Line (tap it in your note to change thickness, length or color)'; return x; })(),
        (() => { const x = h('span', { class: 'nt-lbs' }); ntLabelBar(x); return x; })(),
        h('button', { type: 'button', class: 'nt-b pri nt-look-btn', onclick: () => lk.classList.add('open') }, 'Look Up Stats')), ed]
      : h('p', { class: 'empty' }, 'No notes yet. Start one with + New Note.')), lk));
  tRC(root, NT.shell); ntLook(); if (was && ed) NT.range = ntUnpath(ed, was); if (ed && !(NT.range && ed.contains(NT.range.startContainer))) { NT.range = null; ntCursor(); } if (hadFocus && ed) { const r = NT.range; ed.focus(); if (was && r) { const z = getSelection(); z.removeAllRanges(); z.addRange(r); } } else ntHere();
}
VX.fnotes = VX.notes = function () {
  if (ntF() && !ntSheets(S.sport).length && !NT.all.some((n) => n.sp === S.sport && n.f)) {
    // same id on every device, so syncing never makes a second one
    NT.all.push({ id: `fantasy-${S.sport}`, sp: S.sport, f: 1, title: S.sport === 'nba' ? 'Fantasy Basketball' : 'Fantasy Football', grp: '', html: '', at: 1, ts: 1, s: 1 }); ntStore();
  }
  const first = !NT.pulled; ntMount(false); if (first) { NT.pulled = true; try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch (e) { /* old browser */ } ntSync(); } };
if (['notes', 'fnotes'].includes(location.hash.slice(1).split('/')[0])) applyRoute();
