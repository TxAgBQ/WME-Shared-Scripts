// ==UserScript==
// @name         iPhone UR Assist
// @namespace    https://github.com/TxAgBQ
// @version      2026.12.23.03
// @description  Your UR-MP list on the iPhone with UR Assist icons, hide filters, flags and notes. Tap the target to open a UR.
// @author       TxAgBQ
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @run-at       document-end
// @grant        GM.xmlHttpRequest
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/iPhone-UR-Assist/iPhone-UR-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/iPhone-UR-Assist/iPhone-UR-Assist.user.js
// ==/UserScript==

// Open https://www.waze.com/editor?env=usa&iphoneur=1 in Safari (bookmark it). The list covers WME.
(function () {
  'use strict';
  const VERSION = '2026.12.23.03';
  const q = new URLSearchParams(location.search);
  if (q.get('iphoneur') !== '1' || document.getElementById('iua')) return;

  const ICONS = {
    priority: '<svg viewBox="0 0 16 16"><rect x="6.5" y="1.2" width="3" height="9.3" rx="1.3" fill="#d32f2f"/><circle cx="8" cy="13.5" r="1.7" fill="#d32f2f"/></svg>',
    blacklist: '<svg viewBox="0 0 16 16"><path d="M8 1.3L15.2 14.2H.8z" fill="#111" stroke="#111" stroke-width="1" stroke-linejoin="round"/><rect x="7.15" y="5.3" width="1.7" height="5" rx=".7" fill="#fff"/><circle cx="8" cy="12.2" r=".95" fill="#fff"/></svg>',
    mapwork: '<svg viewBox="0 0 16 16"><rect x="3.3" y="3.3" width="9.4" height="9.4" rx="1" transform="rotate(45 8 8)" fill="#f28c00" stroke="#222" stroke-width="1"/></svg>',
    closure: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="#d32f2f"/><rect x="3.6" y="6.8" width="8.8" height="2.4" fill="#fff"/></svg>',
    maybeclosure: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="#ffa000"/><rect x="3.6" y="6.8" width="8.8" height="2.4" fill="#fff"/></svg>',
    trafficlight: '<svg viewBox="0 0 16 16"><rect x="4.2" y="0.8" width="7.6" height="14.4" rx="2" fill="#222" stroke="#000" stroke-width="0.6"/><circle cx="8" cy="4" r="1.9" fill="#e53935"/><circle cx="8" cy="8" r="1.9" fill="#fbc02d"/><circle cx="8" cy="12" r="1.9" fill="#43a047"/></svg>',
    speedlimit: '<svg viewBox="0 0 16 16"><rect x="2.6" y=".7" width="10.8" height="14.6" rx="1.6" fill="#fff" stroke="#111" stroke-width="1.1"/><rect x="3.5" y="1.6" width="9" height="12.8" rx="1" fill="none" stroke="#111" stroke-width=".5"/><text x="8" y="5" font-family="Arial,sans-serif" font-size="2.35" font-weight="700" text-anchor="middle" fill="#111">SPEED</text><text x="8" y="7.6" font-family="Arial,sans-serif" font-size="2.35" font-weight="700" text-anchor="middle" fill="#111">LIMIT</text><text x="8" y="13" font-family="Arial,sans-serif" font-size="5.6" font-weight="700" text-anchor="middle" fill="#111">30</text></svg>',
    missingroad: '<svg viewBox="0 0 16 16"><circle cx="11.6" cy="10.8" r="3.6" fill="#3c3733" stroke="#231f20" stroke-width="1"/><circle cx="11.6" cy="10.8" r="2.05" fill="#e09112"/><path d="M4.4 5.3H3.1c-.5 0-.8-.3-.8-.8" fill="none" stroke="#231f20" stroke-width="1.1" stroke-linecap="round"/><rect x="4.6" y="2.2" width="5.4" height="6.4" rx="1" fill="#f6b426" stroke="#231f20" stroke-width="1"/><rect x="5.9" y="3.3" width="2.8" height="3.5" rx=".45" fill="#e0f2fe" stroke="#231f20" stroke-width=".65"/><path d="M2.1 8.8c0-1.2.9-2.1 2.2-2.1h4.8l2.5 2.1v2.6H2.1z" fill="#f6b426" stroke="#231f20" stroke-width="1" stroke-linejoin="round"/><circle cx="3.2" cy="9.2" r=".85" fill="#b91c1c"/><rect x="6.9" y="9.9" width="4.8" height="1.8" rx=".7" fill="#f6b426" stroke="#231f20" stroke-width=".8"/><circle cx="11.6" cy="10.8" r=".65" fill="#231f20"/><circle cx="4.9" cy="12.3" r="2.25" fill="#3c3733" stroke="#231f20" stroke-width="1"/><circle cx="4.9" cy="12.3" r=".95" fill="#a1887f"/></svg>',
    tolltag: '<svg viewBox="0 0 16 16"><rect x="1.8" y="2.2" width="7.4" height="11.6" rx=".6" fill="#f1f3f4" stroke="#111" stroke-width="1.2"/><rect x="1" y="1.1" width="9" height="1.7" rx=".5" fill="#111"/><rect x="1" y="13.2" width="9" height="1.7" rx=".5" fill="#111"/><rect x="3.2" y="3.7" width="4.6" height="3.2" rx=".5" fill="#111"/><rect x="5" y="7.7" width="10.2" height="3.5" rx="1.5" fill="#fff"/><path d="M7.1 7.7h1.9L7.5 11.2H5.6zM10.4 7.7h1.9l-1.5 3.5H8.9zM13.7 7.7h1.1l-.3.9-1.1 2.6h-1.2z" fill="#d93025"/><rect x="5" y="7.7" width="10.2" height="3.5" rx="1.5" fill="none" stroke="#111" stroke-width="1.1"/></svg>',
    laneguidance: '<svg viewBox="0 0 16 16"><rect x="2.2" y=".7" width="11.6" height="14.6" rx="1.8" fill="#fff" stroke="#111" stroke-width="1.1"/><rect x="3.1" y="1.6" width="9.8" height="12.8" rx="1.1" fill="none" stroke="#111" stroke-width=".45"/><path d="M5.7 13.4V5.4" stroke="#111" stroke-width="1.6" fill="none"/><path d="M5.7 2.6L8.1 5.9H3.3z" fill="#111"/><path d="M5.7 10.8Q5.7 8.6 8 8.6Q10.5 8.6 10.5 7V6" stroke="#111" stroke-width="1.4" fill="none"/><path d="M10.5 3.6L12.5 6.6H8.5z" fill="#111"/></svg>',
    schoolzone: '<svg viewBox="0 0 16 16"><path d="M8 .9L15 5.4V15.1H1V5.4z" fill="#f7d417" stroke="#2b2b2b" stroke-width="1" stroke-linejoin="round"/><circle cx="5.4" cy="6.2" r="1.05" fill="#111"/><path d="M5.4 7.4L4.5 10.4L3.7 13M5.4 7.4L6.4 10.4L7 13M4.5 8.2L6.6 9" stroke="#111" stroke-width="1" stroke-linecap="round" fill="none"/><circle cx="10.1" cy="5.6" r="1.15" fill="#111"/><path d="M10.1 7L9.4 10.2L8.7 13M10.1 7L11 10.2L11.6 13M8.7 8.2L10.1 8.6L11.6 8" stroke="#111" stroke-width="1.1" stroke-linecap="round" fill="none"/></svg>',
    asked: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="#7b1fa2"/><text x="8" y="11.7" text-anchor="middle" font-size="10" font-weight="bold" fill="#fff" font-family="Arial,sans-serif">?</text></svg>',
    waiting: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.3" fill="none" stroke="#1e66f5" stroke-width="2.4"/></svg>',
    watching: '<svg viewBox="0 0 16 16"><circle cx="5.3" cy="4.9" r="1.8" fill="#ffe082" stroke="#b08d00" stroke-width=".5"/><circle cx="8" cy="3.8" r="2" fill="#ffe082" stroke="#b08d00" stroke-width=".5"/><circle cx="10.7" cy="4.9" r="1.8" fill="#ffe082" stroke="#b08d00" stroke-width=".5"/><path d="M3.4 6.2h9.2l-1.3 8.4H4.7z" fill="#fff" stroke="#d32f2f" stroke-width=".8"/><path d="M5.5 6.2l.6 8.4M8 6.2v8.4M10.5 6.2l-.6 8.4" stroke="#d32f2f" stroke-width="1.2"/></svg>',
    dupe: '<svg viewBox="0 0 16 16"><rect x="1.8" y="1.8" width="8.6" height="8.6" fill="#fff" stroke="#d32f2f" stroke-width="1.8"/><rect x="5.6" y="5.6" width="8.6" height="8.6" fill="#ffcdd2" stroke="#d32f2f" stroke-width="1.8"/></svg>',
    dupeMaybe: '<svg viewBox="0 0 16 16" opacity=".6"><rect x="1.8" y="1.8" width="8.6" height="8.6" fill="#fff" stroke="#d32f2f" stroke-width="1.4" stroke-dasharray="2 1.6"/><rect x="5.6" y="5.6" width="8.6" height="8.6" fill="#fff" stroke="#d32f2f" stroke-width="1.4" stroke-dasharray="2 1.6"/></svg>',
    camera: '<svg viewBox="0 0 16 16"><rect x="1" y="4.2" width="9.6" height="7.6" rx="1.4" fill="#d32f2f"/><path d="M11.2 7.1L15 4.8v6.4l-3.8-2.3z" fill="#d32f2f"/></svg>',
    train: '<svg viewBox="0 0 16 16"><rect x="3" y="1.3" width="10" height="10.4" rx="2.5" fill="#d32f2f"/><rect x="5" y="3.3" width="6" height="3.2" rx=".6" fill="#fff"/><circle cx="5.7" cy="9.2" r="1" fill="#fff"/><circle cx="10.3" cy="9.2" r="1" fill="#fff"/><path d="M5 12l-1.8 2.8M11 12l1.8 2.8" stroke="#d32f2f" stroke-width="1.4" stroke-linecap="round"/></svg>',
    stopsign: '<svg viewBox="0 0 16 16"><polygon points="5,.8 11,.8 15.2,5 15.2,11 11,15.2 5,15.2 .8,11 .8,5" fill="#d32f2f" stroke="#fff" stroke-width=".8"/><text x="8" y="9.9" text-anchor="middle" font-size="4.6" font-weight="bold" fill="#fff" font-family="Arial,sans-serif">STOP</text></svg>',
    xRed: '<svg viewBox="0 0 16 16"><path d="M4 4L12 12M12 4L4 12" stroke="#e53935" stroke-width="2.6" stroke-linecap="round"/></svg>',
    hidden: '<svg viewBox="0 0 16 16"><path d="M1.5 8s2.5-4.3 6.5-4.3S14.5 8 14.5 8s-2.5 4.3-6.5 4.3S1.5 8 1.5 8z" fill="none" stroke="#5f6368" stroke-width="1.5"/><circle cx="8" cy="8" r="2.1" fill="#5f6368"/><path d="M2.5 13.5L13.5 2.5" stroke="#d93025" stroke-width="1.7" stroke-linecap="round"/></svg>',
    noteOn: '<svg viewBox="0 0 16 16"><path d="M1.5 1.5h13v9L10.5 14.5h-9z" fill="#ffd54f" stroke="#a88600" stroke-width=".8"/><path d="M3.8 5h8.4M3.8 7.6h8.4M3.8 10.2h5" stroke="#6d5a00" stroke-width=".9"/><path d="M10.5 14.5v-4h4" fill="#e6b800" stroke="#a88600" stroke-width=".8"/></svg>',
    noteOff: '<svg viewBox="0 0 16 16"><path d="M1.5 1.5h13v9L10.5 14.5h-9z" fill="#f2f2f2" stroke="#a0a0a0" stroke-width=".8"/><path d="M10.5 14.5v-4h4" fill="#ddd" stroke="#a0a0a0" stroke-width=".8"/></svg>',
  };
  const FLAGS = [
    ['priority', 'High priority'], ['mapwork', 'Map work'], ['missingroad', 'Missing road'], ['closure', 'Closure'],
    ['maybeclosure', 'Maybe closure'], ['trafficlight', 'Traffic light'], ['schoolzone', 'School zone'],
    ['laneguidance', 'Lane guidance'], ['speedlimit', 'Speed limit'], ['tolltag', 'Toll tag'], ['asked', 'Asked'],
    ['watching', 'Watching'], ['dupe', 'Duplicate'], ['hidden', 'Hide'],
  ];
  const CHIPS = [['hidden', 'hidden'], ['asked', 'asked'], ['popcorn', 'watching'], ['dupes', 'dupe'], ['tolltag', 'tolltag'], ['seen', 'waiting']];

  const store = {
    get(k, d) { try { const v = localStorage.getItem('iua-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('iua-' + k, JSON.stringify(v)); } catch { /* storage blocked or full */ } },
  };
  const S = {
    cfg: store.get('cfg', null),
    data: store.get('data', { list: null, flags: {} }),
    hide: store.get('hide', { hidden: true }),
    sort: store.get('sort', null),   // null = UR-MP's order, else { col, dir }
    peek: false, open: 0, busy: '', msg: '', setup: false, draft: null,
  };

  function post(body) {
    const payload = JSON.stringify({ secret: S.cfg.secret, ...body });
    const headers = { 'Content-Type': 'text/plain;charset=utf-8' };
    const parse = (text, status) => {
      try { return JSON.parse(text); } catch { throw new Error(status === 200 ? 'Unexpected reply. Is the web app access set to "Anyone"?' : `HTTP ${status}`); }
    };
    if (typeof GM !== 'undefined' && GM.xmlHttpRequest) {
      return new Promise((resolve, reject) => GM.xmlHttpRequest({
        method: 'POST', url: S.cfg.url, headers, data: payload, timeout: 30000,
        onload: r => { try { resolve(parse(r.responseText, r.status)); } catch (e) { reject(e); } },
        onerror: () => reject(new Error('network error')),
        ontimeout: () => reject(new Error('timed out')),
      }));
    }
    return fetch(S.cfg.url, { method: 'POST', headers, body: payload }).then(async r => parse(await r.text(), r.status));
  }

  async function call(body, label) {
    if (S.busy) return false;
    S.busy = label; S.msg = ''; render();
    let ok = false;
    try {
      const res = await post(body);
      if (res.error) throw new Error(res.error);
      if (!res.phoneOk) throw new Error('The web app is the old version. Redeploy Apps Script with the new Code.gs.');
      if (res.list !== undefined) S.data = { list: res.list, flags: res.flags || {} };
      else Object.assign(S.data.flags, res.flags || {});
      store.set('data', S.data);
      ok = true;
      if (!S.data.list) S.msg = 'No list saved yet. Open UR-MP on your laptop and let it scan.';
    } catch (e) {
      S.msg = `${label} failed: ${e.message}`;
    }
    S.busy = ''; render();
    return ok;
  }
  const refresh = () => call({ wantPhoneList: true }, 'Loading');

  // What a row looks like now: the laptop's copy plus any flag changes made since it was published
  function view(r) {
    const cur = S.data.flags[r.id];
    const has = f => (cur ? cur.flags.includes(f) : r.f.includes(f));
    const added = f => has(f) && !r.f.includes(f);
    const removed = f => r.f.includes(f) && !has(f);
    const ic = r.ic.filter(n => !removed(n === 'waiting' ? 'seen' : n));
    for (const [id] of FLAGS) if (added(id) && !ic.includes(id)) ic.push(id);
    if (r.k.hidden && cur && !has('hidden')) { const i = ic.indexOf('hidden'); if (i >= 0) ic.splice(i, 1); }
    const k = { ...r.k };
    if (cur) {
      if (added('hidden')) k.hidden = true; else if (!has('hidden')) k.hidden = false;
      if (added('asked')) k.asked = true; else if (removed('asked')) k.asked = false;
      if (added('dupe')) k.dupes = true; else if (removed('dupe')) k.dupes = false;
      if (added('tolltag')) k.tolltag = true; else if (removed('tolltag')) k.tolltag = false;
    }
    return { has, ic, k, note: cur ? cur.note : '' };
  }

  function toggleFlag(r, id) {
    const v = view(r);
    const on = v.has(id) && (id !== 'hidden' || v.k.hidden);
    let op;
    if (id === 'hidden') {
      const clear = ['hidden', 'hidoff', 'hid-rc:', 'hid-at:'];
      op = on ? { remove: clear, add: ['hidoff'] } : { remove: clear, add: ['hidden', 'hid-rc:' + (r.rc || 0), 'hid-at:' + Date.now()] };
    } else op = on ? { remove: [id] } : { add: [id] };
    call({ phoneOp: { id: r.id, ...op } }, 'Saving');
  }

  function openUrl(r) {
    const path = /\/editor/.test(location.pathname) ? location.pathname.replace(/\/editor.*$/, '/editor') : '/editor';
    const at = r.lon != null && r.lat != null ? `&lat=${r.lat}&lon=${r.lon}&zoomLevel=17` : '';
    return `${location.origin}${path}?env=usa${at}&mapUpdateRequest=${r.id}`;
  }

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
    return n;
  };
  const icon = name => { const s = el('span', { class: 'ic' }); s.innerHTML = ICONS[name] || ''; return s; }; // fixed built-in SVGs only
  const btn = (label, onclick, cls = '') => el('button', { type: 'button', class: cls, onclick }, label);

  const CSS = `
  #iua{box-sizing:border-box;position:fixed;inset:0;z-index:2147483000;background:#fff;color:#111;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;font:12px/1.3 -apple-system,Arial,sans-serif;padding:env(safe-area-inset-top) 0 calc(env(safe-area-inset-bottom) + 120px)}
  #iua *{box-sizing:border-box;margin:0;padding:0}
  #iua .wrap{max-width:430px;margin:0 auto;padding:0 4px}
  #iua button{font:inherit;color:#111;background:#f1f3f4;border:1px solid #9aa0a6;border-radius:6px;padding:6px 8px;box-shadow:0 2px 0 #9aa0a6;display:inline-flex;align-items:center;justify-content:center;gap:4px;touch-action:manipulation}
  #iua button:active,#iua .go:active{transform:translateY(2px);box-shadow:inset 0 2px 4px #0006}
  #iua button.on{background:#3c4043;color:#fff;border-color:#202124;box-shadow:inset 0 2px 4px #0009}
  #iua .bar{display:flex;gap:6px;margin:6px 0;align-items:center;flex-wrap:wrap}
  #iua .grow{flex:1}
  #iua .dim{color:#5f6368}
  #iua .msg{background:#fff4e5;border:1px solid #f28c00;border-radius:6px;padding:6px;margin:6px 0}
  #iua .ic{display:inline-block;width:16px;height:16px;flex:none}
  #iua .ic svg{width:100%;height:100%;display:block}
  #iua table{width:100%;border-collapse:collapse;table-layout:fixed}
  #iua th,#iua td{border:1px solid #000;padding:3px 2px;text-align:center;vertical-align:middle;overflow:hidden}
  #iua th{background:#a9d1e8;position:sticky;top:0;font-size:11px}
  #iua th{padding:0}
  #iua button.th{display:flex;flex-direction:column;gap:0;width:100%;min-height:30px;padding:2px 0;border:0;border-radius:0;background:#a9d1e8;box-shadow:inset 0 -3px 0 #6f9fbd;font-weight:700}
  #iua button.th:active{transform:none;box-shadow:inset 0 3px 6px #0007}
  #iua button.th small{font-size:8px;line-height:1}
  #iua td.desc{text-align:left;padding:3px 4px;overflow-wrap:anywhere}
  #iua td.desc div{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  #iua tr.peek td{opacity:.45}
  #iua .st{display:flex;flex-wrap:wrap;gap:1px;justify-content:center;min-height:16px}
  #iua .go{display:flex;justify-content:center;align-items:center;min-height:30px;font-size:20px;color:#111;text-decoration:none}
  #iua td.open{text-align:left;background:#eef6fb;padding:6px}
  #iua td.open .full{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:6px}
  #iua .flags{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px}
  #iua .flags button{justify-content:flex-start;font-size:11px;padding:6px 4px}
  #iua textarea,#iua input{width:100%;font:16px -apple-system,Arial,sans-serif;border:1px solid #9aa0a6;border-radius:6px;padding:6px;margin:6px 0;background:#fff;color:#111}`;

  const root = el('div', { id: 'iua' });
  const style = el('style');
  style.textContent = CSS;

  function setupView() {
    const url = el('input', { type: 'url', placeholder: 'Apps Script web app URL (ends in /exec)', autocapitalize: 'off' });
    const secret = el('input', { type: 'password', placeholder: 'Secret word', autocapitalize: 'off' });
    url.value = S.cfg?.url || ''; secret.value = S.cfg?.secret || '';
    return [
      el('div', { class: 'bar' }, el('b', {}, 'Setup'), el('span', { class: 'grow' }), el('span', { class: 'dim' }, `v${VERSION}`)),
      el('div', { class: 'dim' }, 'Use the same two things as in the UR Assist tab on your laptop.'),
      url, secret,
      el('div', { class: 'bar' }, btn('Save and load', () => {
        if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url.value.trim()) || !secret.value) { S.msg = 'Enter the /exec web app URL and the secret word.'; render(); return; }
        S.cfg = { url: url.value.trim(), secret: secret.value };
        store.set('cfg', S.cfg);
        S.setup = false;
        refresh();
      }), S.cfg ? btn('Cancel', () => { S.setup = false; render(); }) : null),
    ];
  }

  function expanded(r, v) {
    const note = el('textarea', { rows: '2', placeholder: 'Note' });
    note.value = S.draft ?? v.note;
    note.addEventListener('input', () => { S.draft = note.value; });
    return el('tr', {}, el('td', { class: 'open', colspan: '8' },
      el('div', { class: 'full' }, r.desc || '(no description)'),
      el('div', { class: 'flags' }, FLAGS.map(([id, label]) =>
        btn([icon(id), label], () => toggleFlag(r, id), v.has(id) && (id !== 'hidden' || v.k.hidden) ? 'on' : ''))),
      note,
      el('div', { class: 'bar' }, btn('Save note', async () => {
        if (await call({ phoneOp: { id: r.id, note: note.value } }, 'Saving')) { S.draft = null; render(); }
      }))));
  }

  // Header sorting. A tap sorts, a second tap reverses, a third goes back to UR-MP's order. Blanks stay last.
  const hours = t => { const m = String(t).match(/([\d.]+)\s*(mo|y|w|d|h|m)/i); return m ? +m[1] * { y: 8760, mo: 730, w: 168, d: 24, h: 1, m: 1 / 60 }[m[2].toLowerCase()] : null; };
  const num = t => { const n = parseFloat(String(t).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
  const SORTS = {
    bl: { first: -1, val: x => (x.r.bl ? 1 : 0) },
    age: { first: -1, val: x => hours(x.r.age) },
    type: { first: 1, val: x => x.r.type || null },
    desc: { first: 1, val: x => x.r.desc.trim().toLowerCase() || null },
    cc: { first: -1, val: x => num(x.r.cc) },
    dist: { first: 1, val: x => num(x.r.dist) },
    st: { first: 1, val: x => x.v.ic.join(' ') || null },
  };
  function sortRows(list) {
    const by = S.sort && SORTS[S.sort.col];
    if (!by) return list;
    return list.slice().sort((a, b) => {
      const x = by.val(a), y = by.val(b);
      if (x === null || y === null) return (x === null) - (y === null);
      return (x < y ? -1 : x > y ? 1 : 0) * S.sort.dir;
    });
  }
  function tapSort(col) {
    const { first } = SORTS[col];
    if (S.sort?.col !== col) S.sort = { col, dir: first };
    else S.sort = S.sort.dir === first ? { col, dir: -first } : null;
    store.set('sort', S.sort);
    render();
  }
  function head(col, label) {
    if (!col) return el('th', {}, label);
    const mine = S.sort?.col === col;
    return el('th', {}, el('button', { type: 'button', class: 'th', 'data-sort': col, onclick: () => tapSort(col) },
      label, mine ? el('small', {}, S.sort.dir > 0 ? '▲' : '▼') : null));
  }

  function listView() {
    const list = S.data.list;
    const rows = (list?.rows || []).map(r => ({ r, v: view(r) }));
    const hiddenBy = x => (S.hide.blank && x.v.k.blank) || CHIPS.some(([key]) => S.hide[key] && x.v.k[key]);
    const shown = sortRows(rows.filter(x => S.peek || !hiddenBy(x) || x.r.id === S.open));
    const nHidden = rows.filter(hiddenBy).length;
    const count = key => rows.filter(x => x.v.k[key]).length;
    const toggle = key => { S.hide[key] = !S.hide[key]; store.set('hide', S.hide); render(); };
    const when = list ? new Date(list.published).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'never';

    const trs = [];
    for (const { r, v } of shown) {
      const toggleOpen = () => { S.open = S.open === r.id ? 0 : r.id; S.draft = null; render(); };
      const age = el('td', {}, r.age);
      if (/^rgb/.test(r.ageBg)) age.style.background = r.ageBg;
      trs.push(el('tr', { class: S.peek && hiddenBy({ r, v }) ? 'peek' : '', 'data-ur': r.id },
        el('td', {}, r.bl ? icon('blacklist') : ''),
        age,
        el('td', {}, r.type),
        el('td', { class: 'desc', onclick: toggleOpen }, el('div', {}, r.desc)),
        el('td', {}, r.cc),
        el('td', {}, String(r.dist || '').replace(/\s*(mi|km)\b.*$/i, '')),
        el('td', {}, el('a', { class: 'go', href: openUrl(r), target: '_blank', rel: 'noopener' }, '◎')),
        el('td', { onclick: toggleOpen }, el('div', { class: 'st' }, v.ic.map(icon), v.note ? icon('noteOn') : null))));
      if (S.open === r.id) trs.push(expanded(r, v));
    }
    const widths = [20, 30, 34, 0, 20, 30, 30, 34];
    return [
      el('div', { class: 'bar' },
        el('b', {}, 'iPhone UR Assist'), el('span', { class: 'dim' }, `v${VERSION}`), el('span', { class: 'grow' }),
        btn('Refresh', refresh), btn('Setup', () => { S.setup = true; render(); })),
      el('div', { class: 'dim' }, `List from laptop: ${when}`),
      el('div', { class: 'bar' },
        btn(`No-Desc / Map Team ${S.hide.blank ? 'hidden' : 'hide'} (${count('blank')})`, () => toggle('blank'), 'grow' + (S.hide.blank ? ' on' : '')),
        btn(S.peek ? 'Peeking' : 'Peek', () => { S.peek = !S.peek; render(); }, S.peek ? 'on' : '')),
      el('div', { class: 'bar' }, el('span', {}, `${shown.length}/${rows.length} · Hide:`),
        CHIPS.map(([key, ic]) => btn([icon(ic), String(count(key))], () => toggle(key), S.hide[key] ? 'on' : ''))),
      el('div', {}, `${rows.length} URs (${nHidden} hidden)`),
      el('table', {},
        el('colgroup', {}, widths.map(w => { const c = el('col'); if (w) c.style.width = w + 'px'; return c; })),
        el('thead', {}, el('tr', {}, [['bl', ''], ['age', 'Age'], ['type', 'Ty'], ['desc', 'Description'], ['cc', '#'], ['dist', 'Mi'], [null, '◎']].map(([c, h]) => head(c, h)), head('st', icon('mapwork')))),
        el('tbody', {}, trs)),
    ];
  }

  function render() {
    const top = root.scrollTop;
    root.replaceChildren(el('div', { class: 'wrap' },
      S.busy ? el('div', { class: 'msg' }, `${S.busy}...`) : null,
      S.msg ? el('div', { class: 'msg' }, S.msg) : null,
      !S.cfg || S.setup ? setupView() : listView()));
    root.scrollTop = top;
  }

  // Keep WME's keyboard shortcuts from reacting to typing in the note or setup boxes
  for (const t of ['keydown', 'keyup', 'keypress']) root.addEventListener(t, e => e.stopPropagation());
  document.head.append(style);
  document.body.append(root);

  // WME sets its own page width, which shrinks the list and can push its bottom behind Safari's bars.
  // Use the phone's real width, and keep the list exactly the size of what is visible.
  function fixViewport() {
    const want = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';
    const metas = [...document.querySelectorAll('meta[name="viewport"]')];
    if (metas.length === 1 && metas[0].content === want) return;
    metas.forEach(m => m.remove());
    document.head.append(el('meta', { name: 'viewport', content: want }));
  }
  function fit() {
    const vv = window.visualViewport;
    if (!vv) return;
    Object.assign(root.style, { top: vv.offsetTop + 'px', left: vv.offsetLeft + 'px', width: vv.width + 'px', height: vv.height + 'px', right: 'auto', bottom: 'auto' });
  }
  fixViewport(); fit();
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);
  for (const ms of [1000, 4000, 10000]) setTimeout(() => { fixViewport(); fit(); }, ms);
  render();
  if (S.cfg) refresh();
})();
