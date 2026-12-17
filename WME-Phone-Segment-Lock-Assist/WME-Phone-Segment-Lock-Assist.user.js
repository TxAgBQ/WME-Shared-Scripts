// ==UserScript==
// @name         WME Phone Segment Lock Assist
// @namespace    https://github.com/TxAgBQ
// @version      2026.12.17.03
// @description  Phone-friendly panel: paste a relock request, pick the level, lock and save.
// @author       TxAgBQ
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @inject-into  auto
// @run-at       document-end
// @grant        none
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Phone-Segment-Lock-Assist/WME-Phone-Segment-Lock-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Phone-Segment-Lock-Assist/WME-Phone-Segment-Lock-Assist.user.js
// ==/UserScript==

(function () {
  'use strict';
  const VERSION = '2026.12.17.03';
  const KEY = 'wme-psla-job';
  const ROAD = { 1: 'Street', 2: 'Primary', 3: 'Freeway', 4: 'Ramp', 5: 'Walking trail', 6: 'Major Hwy', 7: 'Minor Hwy',
    8: 'Off-road', 10: 'Pedestrian boardwalk', 15: 'Ferry', 16: 'Stairway', 17: 'Private Rd', 18: 'Railroad',
    19: 'Runway', 20: 'Parking Lot', 22: 'Passageway' };
  const phone = window.__pslaForce || window.matchMedia('(pointer: coarse)').matches;
  if (!phone) return;

  // Read the link and any pasted level before WME rewrites the address bar.
  const idsFrom = (url) => (url.searchParams.get('segments') || '').split(',').map(Number).filter(Boolean);
  const ids = idsFrom(new URL(location.href));
  let level = 0;
  try {
    const job = JSON.parse(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    if (job && Date.now() - job.time < 120000 && job.ids === ids.join()) level = job.level;
  } catch (e) { /* no stored level */ }

  let sdk, maxLevel = 0, segments = [], busy = false;

  const style = document.createElement('style');
  style.textContent = `
    #psla,#psla *{box-sizing:border-box;font-family:-apple-system,sans-serif}
    #psla{position:fixed;left:0;top:0;z-index:2147483646;background:#f2f4f7;color:#111;overflow:auto;
      padding:16px 16px 40px;transform-origin:0 0;-webkit-text-size-adjust:none;text-size-adjust:none}
    #psla h1{font-size:21px;line-height:1.2;margin:0;text-align:center}
    #psla .ver{font-size:14px;color:#667;text-align:center;margin:4px 0 16px}
    #psla .step{font-size:18px;font-weight:700;margin:16px 0 8px}
    #psla .hint{font-size:16px;line-height:1.35;color:#445;text-align:center;margin:12px 0}
    #psla textarea{display:block;width:100%;height:130px;font-size:18px;line-height:1.35;padding:12px;border-radius:12px;
      border:2px solid #8a94a6;background:#fff;color:#111}
    #psla button,#psla-open{display:block;border:0;border-radius:14px;font-size:20px;font-weight:700;line-height:1.2;
      background:#fff;color:#111;box-shadow:0 4px 0 #8a94a6,0 5px 10px rgba(0,0,0,.25);touch-action:manipulation}
    #psla button{width:100%;min-height:60px;padding:12px;margin-top:12px}
    #psla button:active,#psla-open:active{transform:translateY(4px);box-shadow:inset 0 3px 8px rgba(0,0,0,.35)}
    #psla button.blue{background:#1565c0;color:#fff}
    #psla button.go{background:#1b7f3b;color:#fff;min-height:70px;font-size:22px;margin-top:18px}
    #psla button.lower{background:#b45309}
    #psla button:disabled{background:#c5cbd3;color:#556;box-shadow:none}
    #psla button.lock{display:flex;align-items:center;justify-content:center;gap:14px;font-size:24px}
    #psla button.lock.on{background:#1565c0;color:#fff;transform:translateY(4px);box-shadow:inset 0 3px 8px rgba(0,0,0,.4)}
    #psla button.quiet{background:none;box-shadow:none;color:#1565c0;font-size:17px;min-height:44px}
    #psla .row{display:flex;align-items:center;gap:10px;background:#fff;border-radius:12px;padding:10px 12px;margin-bottom:8px}
    #psla .type{font-size:14px;font-weight:700;border-radius:14px;padding:5px 10px;border:1px solid rgba(0,0,0,.25)}
    #psla .name{flex:1;min-width:0;font-size:17px}
    #psla .msg{margin-top:14px;font-size:18px;font-weight:700;line-height:1.35;text-align:center}
    #psla .done{font-size:26px;font-weight:800;color:#1b7f3b;text-align:center;margin:40px 0 10px;line-height:1.3}
    #psla [hidden]{display:none!important}
    #psla-open{position:fixed;right:10px;bottom:90px;z-index:2147483645;padding:14px;transform-origin:100% 100%}
  `;
  document.head.appendChild(style);

  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const button = (text, cls, fn) => {
    const b = el('button', text, cls);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  };
  const lockSvg = (n) => '<svg viewBox="0 0 24 26" width="34" height="37" aria-hidden="true">' +
    '<path d="M6.5 12V8a5.5 5.5 0 0 1 11 0v4" fill="none" stroke="#c8102e" stroke-width="3"/>' +
    '<rect x="2" y="11" width="20" height="14" rx="3" fill="#c8102e"/>' +
    '<text x="12" y="22.5" text-anchor="middle" font-size="12" font-weight="700" font-family="Arial" fill="#fff">' + Number(n) + '</text></svg>';

  const panel = el('div');
  panel.id = 'psla';
  const openBtn = button('🔒', '', () => { panel.style.display = 'block'; openBtn.hidden = true; });
  openBtn.id = 'psla-open';
  openBtn.hidden = true;

  // Start screen
  const startView = el('div');
  const paste = el('textarea');
  paste.placeholder = 'Or press and hold here, then tap Paste';
  paste.addEventListener('paste', () => setTimeout(openPasted, 0));
  startView.append(el('div', 'Copy the relock request in Discord, then:', 'step'),
    button('Paste & Open', 'blue', pasteAndOpen), el('div', '', 'step'), paste,
    button('Open request', '', openPasted));

  // Lock screen
  const lockView = el('div');
  lockView.hidden = true;
  const list = el('div');
  const levels = el('div');
  const goBtn = button('Lock & Save', 'go', lockAndSave);
  lockView.append(list, el('div', 'Tap the lock they asked for', 'step'), levels, goBtn,
    el('div', 'That one tap locks and saves. Nothing else to do.', 'hint'),
    button('Different request', 'quiet', () => show(startView)));

  // Done screen
  const doneView = el('div');
  doneView.hidden = true;
  const doneText = el('div', '', 'done');
  doneView.append(doneText, el('div', 'Saved in WME. You can let them know in Discord.', 'hint'),
    button('Next request', 'blue', () => { paste.value = ''; say(''); show(startView); }));

  const msg = el('div', '', 'msg');
  panel.append(el('h1', 'WME Phone Segment Lock Assist'), el('div', 'Version ' + VERSION, 'ver'),
    startView, lockView, doneView, msg,
    button('Show map', 'quiet', () => { panel.style.display = 'none'; openBtn.hidden = false; }));
  document.body.append(panel, openBtn);

  function show(view) {
    for (const v of [startView, lockView, doneView]) v.hidden = v !== view;
    panel.scrollTop = 0;
  }

  // WME lays its page out wider than a phone, so scale the panel back up to real size.
  function fit() {
    const wide = window.innerWidth > window.innerHeight;
    const real = wide ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    const full = document.documentElement.clientWidth;
    const k = Math.max(1, full / real);
    panel.style.width = (full / k) + 'px';
    panel.style.height = (window.innerHeight / k) + 'px';
    panel.style.transform = openBtn.style.transform = 'scale(' + k + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  async function pasteAndOpen() {
    try {
      paste.value = await navigator.clipboard.readText();
    } catch (e) {
      return say('Press and hold the box below, then tap Paste.', '#b3261e');
    }
    openPasted();
  }

  const say = (text, color) => { msg.textContent = text; msg.style.color = color || '#111'; };
  const lockName = (s) => (s.lockRank == null ? 'Auto (L' + ((s.rank || 0) + 1) + ')' : 'L' + (s.lockRank + 1));

  function openPasted() {
    const text = paste.value;
    const found = text.match(/https:\/\/(?:www|beta)\.waze\.com\/[^\s<>]*editor[^\s<>]*/i);
    if (!found) return say('No WME link found in that text.', '#b3261e');
    const url = new URL(found[0]);
    const linkIds = idsFrom(url);
    if (!linkIds.length) return say('That link has no segments in it.', '#b3261e');
    const lock = text.match(/:lock([1-6]):/i) || text.match(/\bL([1-6])\b/);
    sessionStorage.setItem(KEY, JSON.stringify({ ids: linkIds.join(), level: lock ? +lock[1] : 0, time: Date.now() }));
    say('Opening...');
    location.assign(url.href);
  }

  const PILL = { 1: ['St', '#ffffeb'], 2: ['PS', '#f0ea58'], 3: ['Fwy', '#c577d2'], 4: ['Rmp', '#b3bfb3'], 6: ['MH', '#45b8d1'],
    7: ['mH', '#69bf88'], 8: ['OR', '#e0d5c1'], 17: ['PR', '#beba6c'], 18: ['RR', '#c62925', '#fff'], 20: ['PLR', '#ababab'] };

  function refresh() {
    const lowers = segments.some((x) => (x.lockRank ?? x.rank ?? 0) + 1 > level);
    goBtn.disabled = busy || !level || !segments.length;
    goBtn.textContent = !level ? 'Pick a lock first' : (lowers ? 'LOWER to L' : 'Lock & Save at L') + level + (lowers ? ' & Save' : '');
    goBtn.classList.toggle('lower', !!level && lowers);
    [...levels.children].forEach((b, i) => b.classList.toggle('on', i + 1 === level));
  }

  async function describe(seg) {
    let name = 'No name';
    try {
      const street = await sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId });
      if (street && (street.name || street.streetName)) name = street.name || street.streetName;
    } catch (e) { /* unnamed */ }
    const [label, bg, fg] = PILL[seg.roadType] || [ROAD[seg.roadType] || 'Road', '#fff'];
    const row = el('div', '', 'row');
    const pill = el('span', label, 'type');
    pill.style.background = bg;
    if (fg) pill.style.color = fg;
    row.append(pill, el('span', name, 'name'), el('b', 'now ' + lockName(seg)));
    return row;
  }

  async function loadSegments() {
    segments = [];
    for (let i = 0; i < 40; i++) {
      const found = [];
      for (const id of ids) {
        const s = await sdk.DataModel.Segments.getById({ segmentId: id });
        if (s) found.push(s);
      }
      segments = found;
      if (found.length === ids.length) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    const rows = [];
    for (const s of segments) rows.push(await describe(s));
    list.replaceChildren(el('div', rows.length + ' segment' + (rows.length === 1 ? '' : 's') + ' in this request', 'step'), ...rows);
    refresh();
    if (segments.length < ids.length) {
      segments = [];
      refresh();
      say('Only ' + rows.length + ' of ' + ids.length + ' segments loaded. Nothing will be changed. Try reloading.', '#b3261e');
      return false;
    }
    return true;
  }

  async function lockAndSave() {
    if (busy) return;
    busy = true;
    refresh();
    let changed = 0;
    try {
      if (await sdk.Editing.getUnsavedChangesCount() > 0) {
        throw new Error('WME already has unsaved changes. Save or discard them first.');
      }
      say('Locking...');
      const todo = [];
      for (const id of ids) {
        const s = await sdk.DataModel.Segments.getById({ segmentId: id });
        if (!s) throw new Error('Segment ' + id + ' is not loaded.');
        if (s.lockRank !== level - 1) todo.push(id);
      }
      if (!todo.length) {
        say('Already locked at L' + level + '. Nothing to save.', '#1b7f3b');
      } else {
        for (const id of todo) {
          await sdk.DataModel.Segments.updateSegment({ segmentId: id, lockRank: level - 1 });
          changed++;
        }
        say('Saving...');
        await sdk.Editing.save();
        if (await sdk.Editing.getUnsavedChangesCount() > 0) {
          changed = 0;
          throw new Error('WME did not finish saving. Close this panel and check.');
        }
        changed = 0;
        busy = false;
        doneText.textContent = '\u2714 Done! ' + todo.length + ' segment' + (todo.length === 1 ? '' : 's') + ' locked at L' + level;
        say('');
        show(doneView);
        loadSegments().catch(() => {});
      }
    } catch (e) {
      try { while (changed-- > 0) await sdk.Editing.undo(); } catch (u) { /* leave for the user */ }
      say('Not done: ' + (e && e.message ? e.message : e), '#b3261e');
    }
    busy = false;
    refresh();
  }

  async function start() {
    if (ids.length) { show(lockView); say('Waiting for WME...'); }
    for (let i = 0; !(window.getWmeSdk && window.SDK_INITIALIZED); i++) {
      if (i > 60) return say('SDK not found. Reload the page.', '#b3261e');
      await new Promise((r) => setTimeout(r, 500));
    }
    await window.SDK_INITIALIZED;
    sdk = window.getWmeSdk({ scriptId: 'wme-phone-segment-lock-assist', scriptName: 'WME Phone Segment Lock Assist', mode: 'async' });
    if (!await sdk.State.isReady()) await sdk.Events.once({ eventName: 'wme-ready' });
    const user = await sdk.State.getUserInfo();
    if (!user) return say('Log in to Waze, then reload.', '#b3261e');
    maxLevel = user.rank + 1;
    for (let n = 1; n <= maxLevel; n++) {
      const lock = button('', 'lock', () => { level = n; say(''); refresh(); });
      lock.innerHTML = lockSvg(n) + '<span>Lock ' + n + '</span>'; // static markup and a number
      levels.appendChild(lock);
    }
    if (level > maxLevel) level = 0;
    refresh();
    if (!ids.length) return say('');
    say('Loading segments...');
    if (await loadSegments()) say('');
  }

  refresh();
  start().catch((e) => say('SDK error: ' + e.message, '#b3261e'));
})();
