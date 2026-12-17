// ==UserScript==
// @name         WME UR Phone Reply
// @namespace    https://github.com/TxAgBQ
// @version      2026.12.17.06
// @description  Phone-friendly Update Request panel: open a UR link and read the conversation, tap a canned reply, send it (and close it) without using WME's tiny controls.
// @author       TxAgBQ
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @inject-into  auto
// @run-at       document-end
// @grant        none
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-UR-Phone-Reply/WME-UR-Phone-Reply.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-UR-Phone-Reply/WME-UR-Phone-Reply.user.js
// ==/UserScript==

(function () {
  'use strict';
  const BANNER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAawAAAApBAMAAACb7ABAAAAAMFBMVEXV19vV17u919rU1trT1dnS1NjU1dPVxqfOz9W4xs+2lm5ih6dWWGlTNTQzNVQzMzMA0utsAAACzElEQVR4Xu2aT2jTUBzHv6+Ni+Tg2lVkoIMg6EEU6raLc0JBRMSpA/GuO5UeZKDixbIdPOitBxGHDgQPXiwJY4I4ROncYbB2lXkQrM2Y8zBHTYYH/2TNT5Is7VwHuY0k5EtbXt778fq+/fzyfikJxpIIoCJUDqArRH4H0RUigXSFiBZIX0GlFUhYIS1fKUxCPymk5Sc1aXXNQvjsLD1bsFqS7OqFr4iuMTuvTUkownwFQy3nVttdWG/7A8DuUcfpPQDplHNkttKNMa+psbCuFQg6q0okt0lULPAKTXQRLQmKIQOCrsh5WkWG9KooyXxFzJI+KCjGQ4WMnNc8tV5lsH75PDc41YF9Bx6fu1CulW8IIycAcHv4449+5s6sT9iJyoZefbx667t0uUhFD9raSkuRBV3QIRXSo3xFlGRIsqCbtAbNXlmSBcOidURPZZekmTYzynuwWs4tWgQSQAljRz+Z62XJUwvMbMiJ6JdkZxL1RdsFNz7El/pmnnrQ0zZJCCej7lyasg0o6rzNw1BrK00TpNZm7+d7Zz1vq8PExHJADehG98thEeCovNxXfGeuvUa94/NlRE2PURH1m09KQw+ud3jTFtdYVo2bS/wA+mcAbi7xFfufAaWRifrJ5xfTVlD09aEPNDANYGAav5Zvd37Tr03ib/TF+2HveWtWnjyt51g1b23wbwoZWq2IgrIiKMakuWUAeVpNZZT1qmgNZUkXM2RMIkvulyI7r00FNZ0Cqx52yrFTeLeU47NV0R7ySTm2y1HVbbvmXSO8oID+MWluGZbooNtv/cc1wgsKKK3Qlp8U0vKTQlp+UkjLTwpp+UkBpcXtugJAiwFk3kWOO0hoLfY/HWIq4lARJy1uhTbUOIxjY8zqaXSzmAoWA7R2zZmeoKlg8fbmPCym7j32lrVvfK01UWwtpp0GUF/Y/tmRermnNYPq0TnWU/wHoHUH9h9ZujQAAAAASUVORK5CYII=';
  const VERSION = '2026.12.17.06';
  const SCRIPT_ID = 'wme-ur-phone-reply';
  const SCRIPT_NAME = 'WME UR Phone Reply';
  const SHEET_TAB = 'CustomComments';
  const K_SHEET = 'wme-upr-sheet';
  const K_FAV = 'wme-upr-fav';
  const K_CACHE = 'wme-upr-cache';

  const params = new URLSearchParams(location.search);
  const urId = Number(params.get('mapUpdateRequest'));
  if (!urId) return;
  // Phone only (touch screen or narrow window). Add &urphone=1 to the link to force it on a computer.
  const phone = params.get('urphone') === '1' || matchMedia('(pointer: coarse)').matches || innerWidth <= 820;
  if (!phone) return;

  const UR_TYPES = {
    6: 'Incorrect turn', 7: 'Incorrect address', 8: 'Incorrect route', 9: 'Missing roundabout',
    10: 'General error', 11: 'Turn not allowed', 12: 'Incorrect junction', 13: 'Missing bridge overpass',
    14: 'Wrong driving direction', 15: 'Missing exit', 16: 'Missing road', 18: 'Missing landmark',
    19: 'Blocked road', 20: 'Missing parking', 21: 'Missing street name', 22: 'Incorrect street prefix/suffix',
    23: 'Missing speed limit',
  };
  const MAP_TEAM_RE = /^\s*thank you for your report\.\s*could you share what issue you encountered during your drive/i;

  // ---------- small helpers ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
  };
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
    return n;
  };
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg || 'timed out')), ms))]);
  const fmtTime = ts => {
    if (!ts) return '';
    const d = new Date(ts);
    const day = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const t = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${day}, ${t}`;
  };

  // ---------- state ----------
  const S = {
    sdk: null, sdkReady: false, myName: '',
    ur: null, comments: [], users: new Map(),
    replies: null, sheetNote: '', fav: [], showAll: false, showSettings: false,
    chosen: null, state: 'open', busy: false, collapsed: {},
  };
  try { S.fav = JSON.parse(store.get(K_FAV, '[]')) || []; } catch { S.fav = []; }

  // ---------- reading the UR (plain page requests, no map needed) ----------
  async function loadUr() {
    const coord = { lat: Number(params.get('lat')), lon: Number(params.get('lon')) };
    const sessP = fetch(`/Descartes/app/MapProblems/UpdateRequests?ids=${urId}`, { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    let featP = Promise.resolve(null);
    if (Number.isFinite(coord.lat) && Number.isFinite(coord.lon)) {
      const pad = 0.008;
      const bbox = [coord.lon - pad, coord.lat - pad, coord.lon + pad, coord.lat + pad].map(n => n.toFixed(6)).join(',');
      featP = fetch(`/Descartes/app/Features?language=en&mapUpdateRequestFilter=3%2C0&mapComments=false&editableAreas=true&bbox=${encodeURIComponent(bbox)}`, { credentials: 'same-origin' })
        .then(r => (r.ok ? r.json() : null)).catch(() => null);
    }
    const [sess, feat] = await Promise.all([sessP, featP]);
    const users = new Map();
    for (const u of [...(sess?.users?.objects || []), ...(feat?.users?.objects || [])]) {
      const id = Number(u.id ?? u.userID);
      if (Number.isFinite(id)) users.set(id, { name: u.userName || '', rank: u.rank != null ? Number(u.rank) + 1 : null });
    }
    S.users = users;
    const sObj = sess?.updateRequestSessions?.objects?.find(x => Number(x.id) === urId) || sess?.updateRequestSessions?.objects?.[0];
    if (sObj) S.comments = sObj.comments || [];
    const uObj = (feat?.mapUpdateRequests?.objects || []).find(x => Number(x.id) === urId);
    if (uObj) S.ur = uObj;
    else if (!S.ur && sObj) S.ur = { open: sObj.open !== false };
    S.loaded = !!(sObj || uObj);
  }

  function describeComment(c) {
    const uid = Number(c.userID);
    const u = S.users.get(uid);
    const text = String(c.text || '').trim();
    if (uid === 0 || MAP_TEAM_RE.test(text)) return { who: 'Map_Team', role: 'system', text };
    if (u?.name && S.myName && u.name.toLowerCase() === S.myName.toLowerCase()) return { who: 'You', role: 'me', text };
    if (u?.name && u.rank >= 2) return { who: `${u.name}(${u.rank})`, role: 'editor', text };
    if (uid === -1 || !u?.name) return { who: 'Reporter', role: 'reporter', text };
    return { who: u.name, role: 'reporter', text };
  }

  // ---------- canned replies (the same Google Sheet URC-E uses) ----------
  function parseCsv(text) {
    const rows = []; let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  function buildReplies(rows) {
    const out = { list: [], defaults: {}, vars: {} };
    const typeRow = rows.findIndex(r => /^TYPE$/i.test((r[0] || '').trim()));
    const start = rows.findIndex(r => /COMMENT LIST STARTS/i.test(r[0] || ''));
    if (start < 0) throw new Error('Sheet is missing the "COMMENT LIST STARTS" row');
    if (typeRow >= 0) {
      for (let k = typeRow + 1; k < start; k++) {
        const label = (rows[k][0] || '').trim().replace(/:\s*$/, '');
        const title = (rows[k][1] || '').trim();
        if (label && title && !/^(reminder|close) comment/i.test(label)) out.defaults[norm(label)] = title;
      }
    }
    let group = '';
    for (let k = start + 1; k < rows.length; k++) {
      const title = (rows[k][0] || '').trim();
      const text = rows[k][1] || '';
      const status = (rows[k][2] || '').trim().toUpperCase();
      if (status === 'GROUP TITLE') { group = title || group; continue; }
      if (status === 'BLANK LINE' || status === 'REMOVED' || !title) continue;
      if (status === 'CUSTOM VAR') { out.vars[title.replace(/\$/g, '').trim()] = text; continue; }
      const state = { SOLVED: 'solved', NOTIDENTIFIED: 'not-identified', OPEN: 'open' }[status.replace(/[\s_-]/g, '')] || 'open';
      out.list.push({ title, text, state, group });
    }
    return out;
  }
  const sheetIdFrom = v => { const m = String(v || '').match(/\/d\/([\w-]+)/); return m ? m[1] : String(v || '').trim(); };

  async function loadReplies(force) {
    const id = store.get(K_SHEET, '');
    if (!id) { S.replies = null; S.sheetNote = 'No reply sheet set yet. Tap Settings and paste your Google Sheet link.'; return; }
    let csv = null;
    try {
      const cache = JSON.parse(store.get(K_CACHE, 'null'));
      if (!force && cache && cache.id === id && Date.now() - cache.time < 6 * 3600e3) csv = cache.csv;
    } catch { /* ignore */ }
    let from = 'cache';
    if (!csv) {
      try {
        const r = await withTimeout(fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(SHEET_TAB)}`), 15000, 'sheet request timed out');
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        csv = await r.text();
        store.set(K_CACHE, JSON.stringify({ id, time: Date.now(), csv }));
        from = 'sheet';
      } catch (e) {
        try { const cache = JSON.parse(store.get(K_CACHE, 'null')); if (cache && cache.id === id) { csv = cache.csv; from = 'old cache'; } } catch { /* ignore */ }
        if (!csv) { S.replies = null; S.sheetNote = `Could not load the sheet: ${e.message}`; return; }
      }
    }
    try {
      S.replies = buildReplies(parseCsv(csv));
      S.sheetNote = `${S.replies.list.length} replies loaded (${from}).`;
    } catch (e) { S.replies = null; S.sheetNote = e.message; }
  }

  // ---------- filling the variables ----------
  function greeting(d) { const h = d.getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
  function varValue(name) {
    const now = new Date();
    const drive = S.ur?.driveDate ? new Date(S.ur.driveDate) : null;
    const date = { month: '2-digit', day: '2-digit', year: 'numeric' };
    switch (name) {
      case 'USERNAME': return S.myName || null;
      case 'URID': return String(urId);
      case 'URTYPE': return UR_TYPES[S.ur?.type] || null;
      case 'CURRENTDATE_DAY_OF_WEEK': return now.toLocaleDateString(undefined, { weekday: 'long' });
      case 'CURRENTDATE_DATE': return now.toLocaleDateString(undefined, date);
      case 'CURRENTDATE_TIME_CASUAL': return greeting(now);
      case 'DRIVEDATE_DAY_OF_WEEK': return drive ? drive.toLocaleDateString(undefined, { weekday: 'long' }) : null;
      case 'DRIVEDATE_DATE': return drive ? drive.toLocaleDateString(undefined, date) : null;
      default: return null;
    }
  }
  function fillVars(text) {
    const desc = String(S.ur?.description || '').trim();
    let out = text.replace(/"?\$URD\$"?/g, desc ? `"${desc}"` : '');
    for (let i = 0; i < 10; i++) {
      const next = out.replace(/\$([A-Z0-9_]+)\$/g, (m, n) => {
        if (S.replies && n in S.replies.vars) return S.replies.vars[n];
        const v = varValue(n);
        return v == null ? m : v;
      });
      if (next === out) break;
      out = next;
    }
    return { text: out.trim(), unresolved: [...new Set(out.match(/\$[A-Z0-9_]+\$/g) || [])] };
  }

  // ---------- sending (needs the WME SDK) ----------
  async function startSdk() {
    try {
      for (let i = 0; !(window.getWmeSdk && window.SDK_INITIALIZED); i++) {
        if (i > 200) throw new Error('WME SDK not found');
        await new Promise(r => setTimeout(r, 150));
      }
      await window.SDK_INITIALIZED;
      S.sdk = window.getWmeSdk({ scriptId: SCRIPT_ID, scriptName: SCRIPT_NAME, mode: 'async' });
      if (!(await S.sdk.State.isReady())) await S.sdk.Events.once({ eventName: 'wme-ready' });
      S.myName = (await S.sdk.State.getUserInfo())?.userName || '';
      S.sdkReady = true;
    } catch (e) {
      S.sdkError = e.message;
    }
    render();
  }

  async function send() {
    if (S.busy) return;
    const box = document.getElementById('upr-text');
    const text = box.value.trim();
    if (!text) { flash('Type a reply or tap a canned one first.'); return; }
    const left = text.match(/\$[A-Z0-9_]+\$/g);
    if (left) { flash(`Fill in or remove: ${[...new Set(left)].join(' ')}`); return; }
    S.busy = true; render();
    try {
      if (!S.sdkReady) {
        flash('Waiting for WME to finish loading, then sending...');
        await withTimeout((async () => { while (!S.sdkReady) { if (S.sdkError) throw new Error(S.sdkError); await new Promise(r => setTimeout(r, 200)); } })(), 60000, 'WME took too long to load');
      }
      const api = S.sdk.DataModel.MapUpdateRequests;
      try {
        await withTimeout(api.addComment({ mapUpdateRequestId: urId, text }), 8000, 'send timed out');
      } catch (first) {
        await withTimeout(api.getUpdateRequestDetails({ mapUpdateRequestId: urId }), 5000, 'load timed out').catch(() => null);
        await withTimeout(api.addComment({ mapUpdateRequestId: urId, text }), 8000, first.message);
      }
      if (S.state !== 'open') {
        await withTimeout(api.updateResolutionState({ mapUpdateRequestId: urId, resolutionState: S.state }), 6000, 'comment sent, but closing timed out');
        await withTimeout(S.sdk.Editing.save(), 15000, 'comment sent and UR closed, but saving timed out. Open WME and press Save');
      }
      const closed = S.state !== 'open';
      const cur = document.getElementById('upr-text');
      if (cur) cur.value = '';
      S.chosen = null; S.state = 'open';
      await loadUr();
      S.busy = false; S.noteGood = true; S.note = closed ? 'Sent and closed.' : 'Sent.';
    } catch (e) {
      S.busy = false; S.noteGood = false; S.note = `Not sent: ${e.message}`;
    }
    render();
  }

  // ---------- panel ----------
  const css = `
    #upr,#upr *{box-sizing:border-box;font-family:-apple-system,system-ui,Roboto,sans-serif;-webkit-text-size-adjust:none;text-size-adjust:none}
    #upr{position:fixed;left:0;top:0;transform-origin:0 0;z-index:2147483646;background:#f2f4f7;color:#111;overflow:auto;
      -webkit-overflow-scrolling:touch;font-size:16px;line-height:1.35;padding:12px 14px 40px}
    #upr .bar{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
    #upr h1{font-size:19px;margin:2px 0}
    #upr .ver{font-size:12px;color:#556}
    #upr .card{background:#fff;border:2px solid #cfd5df;border-radius:14px;padding:12px 14px;margin:10px 0}
    #upr .urid{font-size:19px;font-weight:800}
    #upr .chip{display:inline-block;border-radius:999px;padding:3px 14px;font-size:14px;font-weight:700;margin-left:8px;vertical-align:2px}
    #upr .open{background:#fde68a;color:#7a4b00}#upr .closed{background:#bbf7d0;color:#14532d}
    #upr .meta{font-size:14px;color:#334;margin-top:4px}
    #upr .desc{margin-top:8px;font-size:16px}
    #upr .thread{max-height:300px;overflow:auto;-webkit-overflow-scrolling:touch}
    #upr .msg{border-radius:14px;padding:10px 14px;margin:8px 0;max-width:94%;word-wrap:break-word;white-space:pre-wrap;font-size:16px}
    #upr .msg small{display:block;font-size:12px;color:#445;margin-bottom:3px;font-weight:600}
    #upr .reporter{background:#fff;border:2px solid #cfd5df}
    #upr .system{background:#e0e7ff;border:2px solid #a5b4fc}
    #upr .editor,#upr .me{background:#bfdbfe;border:2px solid #60a5fa;margin-left:auto}
    #upr textarea{display:block;width:100%;height:110px;font-size:16px;line-height:1.35;padding:12px;border:2px solid #8a94a6;border-radius:12px;background:#fff;color:#111}
    #upr button{display:block;width:100%;min-height:46px;font-size:16px;font-weight:700;line-height:1.2;border:2px solid #1d4ed8;background:#2563eb;color:#fff;
      border-radius:14px;padding:12px 14px;box-shadow:0 5px 0 #1e3a8a;margin:10px 0 12px;text-align:left;touch-action:manipulation}
    #upr button:active{transform:translateY(5px);box-shadow:0 0 0 #1e3a8a;filter:brightness(.9)}
    #upr button.alt{background:#fff;color:#1d4ed8;box-shadow:0 5px 0 #aab8dd;border-color:#8da2e0}
    #upr button.alt:active{box-shadow:0 0 0 #aab8dd}
    #upr button.pressed{background:#fef3c7;color:#7a4b00;border-color:#f59e0b;box-shadow:0 5px 0 #b97a0a}
    #upr button.go{background:#16a34a;border-color:#15803d;box-shadow:0 5px 0 #14532d;text-align:center;font-size:18px;min-height:51px}
    #upr button.go:active{box-shadow:0 0 0 #14532d}
    #upr button.go[disabled]{background:#94a3b8;border-color:#94a3b8;box-shadow:none}
    #upr .seg{display:flex;gap:8px;margin:10px 0 4px}
    #upr .seg button{text-align:center;padding:10px 4px;font-size:15px;margin:0 0 10px;min-height:45px}
    #upr .seg button.on{background:#0f172a;color:#fff;border-color:#0f172a;box-shadow:0 5px 0 #000}
    #upr h2{font-size:15px;margin:16px 0 4px;color:#223;text-transform:uppercase;letter-spacing:.03em}
    #upr .note{font-size:15px;font-weight:600;color:#7c2d12;background:#ffedd5;border-radius:10px;padding:10px 12px;margin:8px 0}
    #upr .note.good{color:#14532d;background:#dcfce7}
    #upr input[type=text]{width:100%;padding:12px;font-size:16px;border:2px solid #8a94a6;border-radius:12px}
    #upr label.row{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px solid #e3e6ec;font-size:16px}
    #upr label.row input{width:30px;height:30px;flex:none;margin-top:1px}
    #upr .fine{font-size:13px;color:#445}
    #upr{padding:0 0 40px}
    #upr > *:not(.hdr):not(.sec):not(.ur-head){margin-left:14px;margin-right:14px}
    #upr > button, #upr > .seg, #upr > textarea{width:calc(100% - 28px)}
    #upr .hdr{position:relative;line-height:0;background:#d5d7db}
    #upr .hdr img{display:block;width:100%;height:auto}
    #upr .hdr .ver{position:absolute;right:8px;top:50%;transform:translateY(-50%);font-size:11px;line-height:1;color:#555}
    #upr .ur-head{background:#fff;padding:12px 16px 8px}
    #upr .ur-type{font-size:20px;font-weight:800;margin-bottom:6px}
    #upr .ur-line{font-size:15px;color:#333;margin:3px 0}
    #upr .ur-line a{color:#1565c0;font-weight:700;text-decoration:none}
    #upr .sec{background:#fff}
    #upr .secbar{display:flex;justify-content:space-between;align-items:center;background:#e9ebee;border-top:2px solid #c9cdd3;border-bottom:2px solid #c9cdd3;
      padding:11px 16px;font-size:16px;font-weight:700;color:#222;touch-action:manipulation}
    #upr .secbar .count{color:#d32f2f}
    #upr .secbar .chev{font-size:20px;line-height:1}
    #upr .secbody{padding:10px 16px}
    #upr .desc{font-size:16px}
    #upr .chips{display:flex;flex-wrap:wrap;gap:10px}
    #upr .pill{border:2px solid #aab0ba;border-radius:10px;padding:8px 14px;font-size:15px;background:#fff;color:#222}
    #upr .pill.hot{border-color:#e08a00;background:#fff3dc;font-weight:700}
    #upr .dcard{background:#fff;border:2px solid #cfd5df;border-radius:10px;padding:10px 12px;margin:8px 0}
    #upr .dcard.me,#upr .dcard.editor{background:#eaf3ff;border-color:#9ec5f5}
    #upr .dcard.system{background:#eef0ff;border-color:#b6bdf0}
    #upr .dname{font-size:16px}
    #upr .ddate{font-size:12px;color:#667}
    #upr .dtext{font-size:16px;white-space:pre-wrap;word-wrap:break-word;margin-top:3px}
    #upr-open{position:fixed;left:0;top:0;transform-origin:0 0;z-index:2147483645;padding:16px 20px;border-radius:14px;border:2px solid #1d4ed8;background:#2563eb;color:#fff;font:700 21px -apple-system,system-ui,sans-serif;box-shadow:0 5px 0 #1e3a8a}
  `;
  document.head.append(el('style', { text: css }));
  let root = null, opener = null;

  function flash(msg, good) { S.note = msg; S.noteGood = !!good; render(); }

  function pickReply(r) {
    S.chosen = r.title;
    S.state = r.state;
    const filled = fillVars(r.text);
    document.getElementById('upr-text').value = filled.text;
    S.note = filled.unresolved.length ? `Fill in or remove: ${filled.unresolved.join(' ')}` : `Filled "${r.title}". Check it, then tap Send.`;
    S.noteGood = !filled.unresolved.length;
    render(true);
  }

  function replyButtons() {
    if (!S.replies) return [];
    const list = S.replies.list;
    const favSet = new Set(S.fav);
    const useFav = favSet.size > 0 && !S.showAll;
    const shown = useFav ? list.filter(r => favSet.has(r.title)) : list;
    const typeDefault = S.replies.defaults[norm(UR_TYPES[S.ur?.type] || '')];
    const out = [];
    let lastGroup = null;
    for (const r of shown) {
      if (!useFav && r.group !== lastGroup) { out.push(el('h2', { text: r.group || 'Replies' })); lastGroup = r.group; }
      const tag = r.state === 'solved' ? ' (Solved)' : r.state === 'not-identified' ? ' (Not identified)' : '';
      const star = typeDefault && typeDefault.toLowerCase() === r.title.toLowerCase() ? '★ ' : '';
      const b = el('button', { class: S.chosen === r.title ? 'pressed' : 'alt', text: `${star}${r.title}${tag}`, onclick: () => pickReply(r) });
      out.push(b);
    }
    if (useFav) out.push(el('button', { class: 'alt', text: 'Show all replies', onclick: () => { S.showAll = true; render(true); } }));
    else if (favSet.size) out.push(el('button', { class: 'alt', text: 'Show only my chosen replies', onclick: () => { S.showAll = false; render(true); } }));
    return out;
  }

  function settingsPanel() {
    const sheetInput = el('input', { type: 'text', id: 'upr-sheet', placeholder: 'Paste your Google Sheet link', value: store.get(K_SHEET, '') });
    const rows = (S.replies?.list || []).map(r => {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = S.fav.includes(r.title);
      cb.addEventListener('change', () => {
        S.fav = cb.checked ? [...new Set([...S.fav, r.title])] : S.fav.filter(t => t !== r.title);
        store.set(K_FAV, JSON.stringify(S.fav));
      });
      return el('label', { class: 'row' }, cb, el('span', { text: `${r.title}${r.group ? `  [${r.group}]` : ''}` }));
    });
    return el('div', { class: 'card' },
      el('h2', { text: 'Reply sheet' }),
      sheetInput,
      el('button', { text: 'Save and load sheet', onclick: async () => {
        store.set(K_SHEET, sheetIdFrom(document.getElementById('upr-sheet').value));
        S.note = 'Loading sheet...'; render(true);
        await loadReplies(true); S.noteGood = !!S.replies; S.note = S.sheetNote; render(true);
      } }),
      el('p', { class: 'fine', text: S.sheetNote }),
      el('h2', { text: 'Replies to show on the main screen' }),
      el('p', { class: 'fine', text: 'Check the ones you use on the phone. If none are checked, all of them show.' }),
      ...rows);
  }


  // ---------- labels for the info shown on a real UR ----------
  const SOURCE_LABEL = { WEB: 'Live Map', REPORTING_AGENT: 'Map Mate (voice report)', WAZE_APP: 'Waze app', APP: 'Waze app' };
  const LANG_LABEL = { eng: 'English', spa: 'Spanish', fre: 'French', fra: 'French', por: 'Portuguese', ger: 'German', deu: 'German', ita: 'Italian' };
  const PASS_LABEL = { 'harriseztag-us': 'EZ TAG', 'ez-tag-express-us': 'EZ TAG', 'txtagtoll-us': 'TxTag', 'ntta-us': 'TollTag', 'nttatolltag-us': 'TollTag',
    'pikepass-us': 'PikePass', 'ktag-us': 'K-TAG', 'epass-us': 'E-PASS', 'sunpass-us': 'SunPass', 'ezpass-us-ny': 'E-ZPass', 'ipass-us': 'I-PASS' };
  const cap = t => { const x = String(t || '').toLowerCase().replace(/_/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1); };
  function sourceLabel(ur) {
    if (!ur.source) return '';
    if (/^INACCURATE_|^[A-Z_]+:/.test(String(ur.description || '')) && ur.source === 'REPORTING_AGENT') return SOURCE_LABEL.REPORTING_AGENT;
    return SOURCE_LABEL[ur.source] || cap(ur.source);
  }
  function fmtSubmitted(ts) {
    const d = new Date(ts);
    const wd = d.toLocaleDateString('en-US', { weekday: 'short' });
    const mon = d.toLocaleDateString('en-US', { month: 'short' });
    const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `${wd} ${d.getDate()} ${mon} ${String(d.getFullYear()).slice(2)} ${t}`;
  }
  function ago(ts) {
    const hrs = Math.max(0, Math.floor((Date.now() - ts) / 3600e3));
    return hrs < 96 ? `${hrs} h` : `${Math.floor(hrs / 24)} d`;
  }
  function settingChips(ur) {
    const out = [];
    const add = (text, hot) => out.push({ text, hot: !!hot });
    if (ur.os) add(/carplay/i.test(ur.os) ? 'CarPlay' : /android.?auto/i.test(ur.os) ? 'Android Auto' : cap(ur.os));
    if (ur.reporterLanguage) add(LANG_LABEL[ur.reporterLanguage] || ur.reporterLanguage);
    if (ur.vehicleType) add(cap(ur.vehicleType));
    if (ur.avoidTrails) add(/long/i.test(ur.avoidTrails) ? 'Avoid long unpaved' : /avoid/i.test(ur.avoidTrails) ? 'Avoid unpaved' : cap(ur.avoidTrails));
    if (ur.avoidTolls) add('Avoid tolls', true);
    if (ur.avoidPrimaries) add('Avoid primaries');
    if (ur.avoidFerries) add('Avoid ferries');
    if (ur.avoidDangerousTurns) add('Avoid difficult turns');
    if (ur.isEmailVerified || ur.emailVerified) add('Verified email');
    if (ur.hasEv) add('EV');
    for (const sub of (ur.activeHovSubscriptions || [])) add(PASS_LABEL[String(sub).toLowerCase()] || sub);
    return out;
  }
  function reporterName(ur) {
    const id = Number(ur.createdBy);
    const u = id > 0 ? S.users.get(id) : null;
    if (u?.name) return u.rank ? `${u.name}(${u.rank})` : u.name;
    for (const c of S.comments) {
      const cu = S.users.get(Number(c.userID));
      if (cu?.name && !(cu.rank >= 2 && Number(c.userID) !== id) && Number(c.userID) > 0 && cu.name !== S.myName) return cu.rank ? `${cu.name}(${cu.rank})` : cu.name;
    }
    return '';
  }
  function section(key, title, badge, body) {
    const shut = !!S.collapsed[key];
    const bar = el('div', { class: 'secbar', onclick: () => { S.collapsed[key] = !S.collapsed[key]; render(true); } },
      el('span', {}, title, badge ? el('span', { class: 'count', text: ` ${badge}` }) : null),
      el('span', { class: 'chev', text: shut ? '⌄' : '⌃' }));
    return el('div', { class: 'sec' }, bar, shut ? null : el('div', { class: 'secbody' }, body));
  }

  function render(keepScroll) {
    if (!root) return;
    const prevText = document.getElementById('upr-text')?.value || '';
    const prevScroll = root.scrollTop;
    const ur = S.ur || {};
    const open = ur.open !== false;
    const typeName = UR_TYPES[ur.type] || (ur.type != null ? `Type ${ur.type}` : '');
    const statusChip = ur.open === undefined ? null
      : el('span', { class: `chip ${open ? 'open' : 'closed'}`, text: open ? 'Open' : (Number(ur.resolution) === 0 ? 'Solved' : Number(ur.resolution) === 1 ? 'Not identified' : 'Closed') });

    const subTs = ur.driveDate || ur.reportedOn || 0;
    const who = reporterName(ur);
    const src = sourceLabel(ur);
    const head = el('div', { class: 'ur-head' },
      el('div', { class: 'ur-type' }, typeName || 'Update request', statusChip),
      subTs ? el('div', { class: 'ur-line', text: `Submitted on: ${fmtSubmitted(subTs)} (${ago(subTs)})` }) : null,
      src ? el('div', { class: 'ur-line', text: `Source: ${src}` }) : null,
      who ? el('div', { class: 'ur-line' }, 'Username: ', el('a', { href: `https://www.waze.com/user/editor/${encodeURIComponent(who.replace(/\(\d+\)$/, ''))}`, target: '_blank', rel: 'noopener', text: who })) : null,
      S.loaded === false ? el('div', { class: 'ur-line', text: 'Could not read this UR. Are you signed in?' }) : null);

    const desc = section('desc', 'Description', '', el('div', { class: 'desc', text: String(ur.description || '').trim() || 'No description.' }));
    const chips = settingChips(ur);
    const settings = chips.length ? section('settings', 'Driver settings', '', el('div', { class: 'chips' }, ...chips.map(c => el('span', { class: `pill${c.hot ? ' hot' : ''}`, text: c.text })))) : null;

    const thread = el('div', { class: 'thread', id: 'upr-thread' }, ...(S.comments.length ? S.comments.map(c => {
      const d = describeComment(c);
      const day = c.createdOn ? new Date(c.createdOn).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
      const t = c.createdOn ? new Date(c.createdOn).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
      return el('div', { class: `dcard ${d.role}` }, el('div', {}, el('b', { class: 'dname', text: d.who }), el('span', { class: 'ddate', text: ` ${day} ${t}` })), el('div', { class: 'dtext', text: d.text }));
    }) : [el('div', { class: 'meta', text: 'No comments yet.' })]));
    const discussion = section('disc', 'Discussion', S.comments.length || '', thread);

    const stateBtn = (key, label) => el('button', { class: S.state === key ? 'on' : 'alt', text: label, onclick: () => { S.state = key; render(true); } });
    const sendLabel = S.busy ? 'Sending...' : S.state === 'solved' ? 'Send and close as Solved' : S.state === 'not-identified' ? 'Send and close as Not Identified' : 'Send reply';
    const sdkLine = S.sdkReady ? '' : (S.sdkError ? `WME did not finish loading: ${S.sdkError}` : 'WME is still loading in the background. You can type now; sending waits for it.');

    const kids = [
      el('div', { class: 'hdr' }, el('img', { src: BANNER, alt: 'Update request' }), el('span', { class: 'ver', text: `v${VERSION}` })),
      head, desc, settings, discussion,
      el('h2', { text: 'Your reply' }),
      el('textarea', { id: 'upr-text', placeholder: 'Type a reply or tap a canned one below' }),
      el('div', { class: 'seg' }, stateBtn('open', 'Leave open'), stateBtn('solved', 'Solved'), stateBtn('not-identified', 'Not identified')),
      el('button', { class: 'go', disabled: S.busy ? 'disabled' : null, text: sendLabel, onclick: send }),
      sdkLine ? el('p', { class: 'fine', text: sdkLine }) : null,
      S.note ? el('div', { class: `note ${S.noteGood || /^Sent/.test(S.note) ? 'good' : ''}`, text: S.note }) : null,
      el('h2', { text: 'Canned replies' }),
      S.replies ? replyButtons() : el('p', { class: 'fine', text: S.sheetNote || 'Loading replies...' }),
      el('button', { class: 'alt', text: S.showSettings ? 'Hide settings' : 'Settings', onclick: () => { S.showSettings = !S.showSettings; render(true); } }),
      S.showSettings ? settingsPanel() : null,
      el('button', { class: 'alt', text: 'Close this panel (use WME)', onclick: () => { root.style.display = 'none'; opener.style.display = 'block'; } }),
    ];
    root.replaceChildren(...kids.flat().filter(Boolean));
    const box = document.getElementById('upr-text');
    if (box) box.value = prevText;
    const th = document.getElementById('upr-thread'); if (th) th.scrollTop = th.scrollHeight;
    if (keepScroll) root.scrollTop = prevScroll;
  }


  // WME lays its page out wider than a phone, so scale the panel back up to real size.
  function fit() {
    if (!root) return;
    const wide = innerWidth > innerHeight;
    const real = wide ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    const full = document.documentElement.clientWidth;
    const k = Number(params.get('uprscale')) || Math.max(1, full / real);
    root.style.width = (full / k) + 'px';
    root.style.height = (innerHeight / k) + 'px';
    root.style.transform = 'scale(' + k + ')';
    if (opener) {
      opener.style.transform = 'scale(' + k + ')';
      opener.style.left = (full - 150 * k - 10) + 'px';
      opener.style.top = (innerHeight - 160 * k) + 'px';
    }
  }
  addEventListener('resize', () => fit());

  function build() {
    root = el('div', { id: 'upr' });
    opener = el('button', { id: 'upr-open', text: 'UR panel', style: 'display:none', onclick: () => { root.style.display = 'block'; opener.style.display = 'none'; } });
    document.body.append(root, opener);
    fit();
    render();
  }

  async function start() {
    build();
    startSdk();
    await loadUr();
    render(true);
    await loadReplies(false);
    render(true);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
