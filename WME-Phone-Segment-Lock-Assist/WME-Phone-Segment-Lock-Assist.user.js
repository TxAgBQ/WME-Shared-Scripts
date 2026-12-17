// ==UserScript==
// @name         WME Phone Segment Lock Assist
// @namespace    https://github.com/TxAgBQ
// @version      2026.12.17.02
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
  const VERSION = '2026.12.17.02';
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
    #psla{position:fixed;inset:0;z-index:2147483646;background:#f2f4f7;color:#111;overflow:auto;padding:14px;
      padding-bottom:calc(30px + env(safe-area-inset-bottom));display:none}
    #psla h1{font-size:18px;margin:0 0 10px}
    #psla textarea{width:100%;height:76px;font-size:16px;padding:8px;border-radius:10px;border:1px solid #999;background:#fff;color:#111}
    #psla button,#psla-open{border:0;border-radius:12px;font-size:20px;font-weight:700;padding:14px;background:#fff;color:#111;
      box-shadow:0 4px 0 #8a94a6,0 5px 10px rgba(0,0,0,.25);touch-action:manipulation}
    #psla button:active,#psla-open:active{transform:translateY(4px);box-shadow:0 0 0 #8a94a6,inset 0 3px 8px rgba(0,0,0,.35)}
    #psla button.on{background:#1565c0;color:#fff;transform:translateY(4px);box-shadow:inset 0 3px 8px rgba(0,0,0,.4)}
    #psla button.wide{width:100%;margin-top:12px}
    #psla button.go{background:#1b7f3b;color:#fff}
    #psla button:disabled{opacity:.4}
    #psla .levels{display:flex;gap:8px;margin-top:14px}
    #psla .levels button{flex:1;padding:16px 0}
    #psla .row{background:#fff;border-radius:10px;padding:10px;margin-top:8px;font-size:16px}
    #psla .msg{margin-top:14px;font-size:17px;font-weight:700;text-align:center}
    #psla-open{position:fixed;right:10px;bottom:90px;z-index:2147483645}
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

  const panel = el('div');
  panel.id = 'psla';
  const openBtn = button('🔒', '', () => { panel.style.display = 'block'; });
  openBtn.id = 'psla-open';
  const paste = el('textarea');
  paste.placeholder = 'Paste the relock request here';
  const loadBtn = button('Open pasted request', 'wide', openPasted);
  const list = el('div');
  const levels = el('div', '', 'levels');
  const goBtn = button('Lock & Save', 'wide go', lockAndSave);
  const msg = el('div', 'Waiting for WME...', 'msg');
  panel.append(el('h1', 'Phone Segment Lock ' + VERSION), paste, loadBtn, list, levels, goBtn, msg,
    button('Close (show map)', 'wide', () => { panel.style.display = 'none'; }));
  document.body.append(panel, openBtn);
  panel.style.display = 'block';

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

  function refresh() {
    goBtn.disabled = busy || !level || !segments.length;
    goBtn.textContent = level ? 'Lock & Save at L' + level : 'Pick a level';
    [...levels.children].forEach((b, i) => b.classList.toggle('on', i + 1 === level));
  }

  async function describe(seg) {
    let name = 'No name';
    try {
      const street = await sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId });
      if (street && (street.name || street.streetName)) name = street.name || street.streetName;
    } catch (e) { /* unnamed */ }
    return (ROAD[seg.roadType] || 'Road') + ' • ' + name + ' • now ' + lockName(seg);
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
    for (const s of segments) rows.push(el('div', await describe(s), 'row'));
    list.replaceChildren(...rows);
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
        await loadSegments();
        say('Saved ' + todo.length + ' segment(s) at L' + level + '.', '#1b7f3b');
      }
    } catch (e) {
      try { while (changed-- > 0) await sdk.Editing.undo(); } catch (u) { /* leave for the user */ }
      say('Not done: ' + (e && e.message ? e.message : e), '#b3261e');
    }
    busy = false;
    refresh();
  }

  async function start() {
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
    for (let n = 1; n <= maxLevel; n++) levels.appendChild(button('L' + n, '', () => { level = n; refresh(); }));
    if (level > maxLevel) level = 0;
    refresh();
    if (!ids.length) return say('Paste a request above to start.');
    say('Loading segments...');
    if (await loadSegments()) say(level ? 'Check it, then tap Lock & Save.' : 'Tap the level they asked for.');
  }

  refresh();
  start().catch((e) => say('SDK error: ' + e.message, '#b3261e'));
})();
