// ==UserScript==
// @name         WME Google Places List Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.06.02
// @description  Compact Google Places list: search, filter, sort by distance, name or category, see your pending edits, hover to locate, click to open. Never edits or saves.
// @author       TxAgBQ
// @license      MIT
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/*user/*editor/*
// @exclude      https://beta.waze.com/*user/*editor/*
// @exclude      https://www.waze.com/editor/sdk/*
// @exclude      https://beta.waze.com/editor/sdk/*
// @grant        none
// @run-at       document-start
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Google-Places-List-Assist/WME-Google-Places-List-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Google-Places-List-Assist/WME-Google-Places-List-Assist.user.js
// ==/UserScript==

(function () {
  'use strict';

  const ID = 'wme-google-places-list-assist';
  const NAME = 'WME Google Places List Assist';
  const LAYER = ID + '-hover';
  const SORT_KEY = ID + '-sort';
  const OPENED_KEY = ID + '-opened';
  const MIN_OPEN_ZOOM = 18;

  const places = new Map();    // Google place ID -> place
  const proposals = new Map(); // my edit proposal ID -> { open, placeIds }
  let wazeLinked = new Set();  // Google IDs linked on Waze places currently loaded
  const opened = new Set(readJson(sessionStorage, OPENED_KEY, []));

  let sdk = null;
  let ui = null;
  let dirty = true;
  let selectedId = null;       // last Google place selected, from the list or the map
  let revealSelected = false;  // scroll to it next time the list is visible
  let renderTimer = null;
  let pulseTimer = null;
  let filter = 'all';
  let query = '';
  let sort = readJson(localStorage, SORT_KEY, 'distance');

  function readJson(store, key, fallback) {
    try { const v = JSON.parse(store.getItem(key)); return v === null ? fallback : v; } catch (e) { return fallback; }
  }
  function writeJson(store, key, value) {
    try { store.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }

  // ---------------------------------------------------------------------------
  // Read-only copy of WME's own responses. No extra requests, nothing altered.
  // ---------------------------------------------------------------------------
  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    const result = nativeFetch.apply(this, arguments);
    let url = '';
    try { url = String(input && input.url ? input.url : input); } catch (e) { /* ignore */ }
    if (url.includes('MapEditorWebServer/searchGooglePlaces')) {
      result.then((res) => readPlaces(res.clone())).catch(() => {});
    } else if (url.includes('/app/v1/Proposals') && /[?&]createdBy=/.test(url)) {
      result.then((res) => readProposals(res.clone())).catch(() => {});
    }
    return result;
  };

  async function readPlaces(res) {
    if (!res.ok) return;
    let bytes;
    if ((res.headers.get('content-type') || '').includes('grpc-web-text')) {
      const text = await res.text();
      const chunks = text.match(/[A-Za-z0-9+/]+={0,2}/g) || [];
      const bin = chunks.map((c) => atob(c)).join('');
      bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    } else {
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    let pos = 0;
    let added = false;
    while (pos + 5 <= bytes.length) {
      const flag = bytes[pos];
      const len = new DataView(bytes.buffer, bytes.byteOffset + pos + 1, 4).getUint32(0);
      const frame = bytes.subarray(pos + 5, pos + 5 + len);
      pos += 5 + len;
      if (flag !== 0) continue; // trailer frame
      for (const [field, value] of fields(frame)) {
        if (field !== 1 || !(value instanceof Uint8Array)) continue;
        const place = parsePlace(value);
        if (place) { places.set(place.id, place); added = true; }
      }
    }
    if (added) changed();
  }

  // Minimal protobuf reader: returns [fieldNumber, value] pairs.
  function fields(buf) {
    const out = [];
    let p = 0;
    const varint = () => {
      let r = 0;
      let mul = 1;
      let b;
      do {
        if (p >= buf.length) throw new Error('short');
        b = buf[p++];
        r += (b & 127) * mul;
        mul *= 128;
      } while (b & 128);
      return r;
    };
    while (p < buf.length) {
      const tag = varint();
      const field = Math.floor(tag / 8);
      const wire = tag % 8;
      if (wire === 0) out.push([field, varint()]);
      else if (wire === 1) { out.push([field, new DataView(buf.buffer, buf.byteOffset + p, 8).getFloat64(0, true)]); p += 8; }
      else if (wire === 5) { p += 4; }
      else if (wire === 2) { const n = varint(); out.push([field, buf.subarray(p, p + n)]); p += n; }
      else throw new Error('wire');
    }
    return out;
  }

  const utf8 = new TextDecoder();
  const first = (list, field) => { const hit = list.find((f) => f[0] === field); return hit ? hit[1] : undefined; };
  const str = (v) => (v instanceof Uint8Array ? utf8.decode(v) : '');

  function parsePlace(buf) {
    try {
      const f = fields(buf);
      const id = str(first(f, 1));
      const geometry = first(f, 3);
      if (!id || !geometry) return null;
      const point = first(fields(geometry), 2);
      if (!point) return null;
      const xy = fields(point);
      const lon = first(xy, 1);
      const lat = first(xy, 2);
      if (typeof lon !== 'number' || typeof lat !== 'number') return null;
      const names = f.filter((x) => x[0] === 2).map((x) => {
        const n = fields(x[1]);
        return { lang: str(first(n, 1)), text: str(first(n, 2)) };
      });
      const name = (names.find((n) => n.lang.startsWith('en') && n.text.trim()) || names.find((n) => n.text.trim()) || {}).text || '(no name)';
      return {
        id,
        name,
        lon,
        lat,
        category: categoryLabel(str(first(f, 4))),
        status: first(f, 8) || 1,
        linked: f.some((x) => x[0] === 11 && x[1].length > 0),
      };
    } catch (e) {
      return null;
    }
  }

  function categoryLabel(raw) {
    const last = raw.split(/[/:]/).pop() || '';
    const text = last.replace(/_/g, ' ').replace(/\btex mex\b/, 'Tex-Mex').replace(/\batm\b/, 'ATM');
    return text ? text[0].toUpperCase() + text.slice(1) : 'No category';
  }

  async function readProposals(res) {
    if (!res.ok) return;
    const data = await res.json();
    const list = (data && data.editProposals && data.editProposals.objects) || [];
    for (const p of list) {
      const placeIds = [];
      for (const edit of p.edits || []) {
        for (const e of edit.entityEdits || []) {
          if (e.objectType === 'googlePlace' && e.objectId) placeIds.push(String(e.objectId));
        }
      }
      if (placeIds.length) proposals.set(p.id, { open: p.status === 'OPEN', placeIds });
    }
    changed();
  }

  function pendingIds() {
    const ids = new Set();
    for (const p of proposals.values()) if (p.open) p.placeIds.forEach((id) => ids.add(id));
    return ids;
  }

  // ---------------------------------------------------------------------------
  // List UI
  // ---------------------------------------------------------------------------
  const CSS = `
    #sidepanel-google-places wz-tab.gpla-host > :not(.gpla-root) { display: none !important; }
    #sidepanel-google-places.gpla-on [class*="footer--"] { display: none !important; }
    .gpla-root { display: flex; flex-direction: column; min-height: 260px; font-size: 13px; line-height: 1.2; }
    .gpla-top { padding: 0 8px 3px; border-bottom: 1px solid #ddd; }
    .gpla-search { box-sizing: border-box; width: 100%; padding: 4px 8px; border: 1px solid #bbb; border-radius: 6px; font-size: 13px; }
    .gpla-chips { display: flex; flex-wrap: wrap; gap: 3px; margin: 4px 0 3px; }
    .gpla-chip { border: 1px solid #bbb; border-radius: 12px; background: #fff; color: #222; padding: 2px 6px; font-size: 11.5px; white-space: nowrap; cursor: pointer;
      box-shadow: 0 2px 3px rgba(0,0,0,.25); }
    .gpla-chip:active { transform: translateY(1px); box-shadow: inset 0 2px 4px rgba(0,0,0,.35); }
    .gpla-chip.on { background: #1a73e8; border-color: #1a73e8; color: #fff; box-shadow: inset 0 2px 4px rgba(0,0,0,.4); }
    .gpla-bar { display: flex; justify-content: space-between; align-items: center; color: #666; font-size: 12px; }
    .gpla-sort { height: 22px; font-size: 12px; padding: 0 2px; }
    .gpla-note { color: #8a5a00; background: #fff4d6; font-size: 11px; padding: 3px 8px; }
    .gpla-msg { color: #fff; background: #c62828; font-size: 12px; padding: 4px 8px; }
    .gpla-list { flex: 1; overflow-y: auto; }
    .gpla-row { padding: 1px 8px 2px; border-bottom: 1px solid #eee; cursor: pointer; }
    .gpla-row:hover { background: #eaf2fe; }
    .gpla-row:active { box-shadow: inset 0 2px 5px rgba(0,0,0,.3); }
    .gpla-row.seen { opacity: .55; }
    .gpla-row.sel { opacity: 1; background: #cfe2ff; box-shadow: inset 4px 0 0 #1a73e8; }
    .gpla-line { display: flex; align-items: center; gap: 6px; }
    .gpla-name { flex: 1; min-width: 0; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gpla-sub { padding-left: 19px; color: #666; font-size: 11.5px; }
    .gpla-cat { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gpla-dist { flex: none; white-space: nowrap; }
    .gpla-link { flex: none; width: 13px; height: 13px; color: #2e7d32; }
    .gpla-link svg { display: block; width: 13px; height: 13px; }
    .gpla-badge { flex: none; border-radius: 4px; padding: 0 4px; font-size: 10px; font-weight: 700; color: #222; background: #ffc107; }
    .gpla-badge.temp { background: #ef6c00; color: #fff; }
    .gpla-badge.perm { background: #c62828; color: #fff; }
    .gpla-check { flex: none; color: #2e7d32; font-size: 11px; }
    .gpla-empty { padding: 14px 8px; color: #666; text-align: center; }
  `;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Two interlocking links. Blank slot when not linked keeps names lined up.
  function linkMark(linked) {
    const mark = el('span', 'gpla-link');
    if (!linked) return mark;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    const attrs = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '3', 'stroke-linecap': 'round' };
    Object.entries(attrs).forEach(([k, v]) => svg.setAttribute(k, v));
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5');
    svg.appendChild(path);
    mark.appendChild(svg);
    mark.title = 'Linked to Waze';
    return mark;
  }

  function buildUi() {
    const root = el('div', 'gpla-root');
    const top = el('div', 'gpla-top');
    const search = el('input', 'gpla-search');
    search.type = 'search';
    search.placeholder = 'Filter by name or category';
    search.value = query;
    // Keep typing from triggering WME keyboard shortcuts.
    ['keydown', 'keyup', 'keypress'].forEach((t) => search.addEventListener(t, (e) => e.stopPropagation()));
    search.addEventListener('input', () => { query = search.value; render(true); });

    const chips = el('div', 'gpla-chips');
    const chipEls = {};
    [['all', 'All'], ['unlinked', 'Unlinked'], ['linked', 'Linked'], ['pending', 'My Pending']].forEach(([key, label]) => {
      const chip = el('button', 'gpla-chip', label);
      chip.type = 'button';
      chip.addEventListener('click', () => { filter = key; render(true); });
      if (key === 'linked') {
        chip.textContent = '';
        const mark = linkMark(true);
        mark.style.cssText = 'display:inline-block;vertical-align:-2px;margin-right:3px;color:inherit';
        chip.append(mark, label);
      }
      chipEls[key] = chip;
      chips.appendChild(chip);
    });

    const bar = el('div', 'gpla-bar');
    const count = el('span');
    const select = el('select', 'gpla-sort');
    [['distance', 'Distance'], ['name', 'Name (A-Z)'], ['category', 'Category']].forEach(([value, label]) => {
      const option = el('option', '', label);
      option.value = value;
      select.appendChild(option);
    });
    select.value = sort;
    select.addEventListener('change', () => { sort = select.value; writeJson(localStorage, SORT_KEY, sort); render(true); });
    bar.append(count, select);
    top.append(search, chips, bar);

    const note = el('div', 'gpla-note');
    const msg = el('div', 'gpla-msg');
    note.hidden = true;
    msg.hidden = true;
    const list = el('div', 'gpla-list');
    list.addEventListener('mouseleave', stopPulse);
    root.append(top, note, msg, list);
    return { root, chipEls, count, note, msg, list };
  }

  // Put the list into WME's first Google Places tab once there is data to show.
  function attach() {
    const pane = document.querySelector('#sidepanel-google-places');
    if (!pane || !places.size) { stopPulse(); return; }
    const host = pane.querySelector('wz-tabs > wz-tab');
    if (!host) { stopPulse(); return; }
    if (!ui) ui = buildUi();
    if (ui.root.parentElement !== host) {
      host.appendChild(ui.root);
      dirty = true;
    }
    host.classList.add('gpla-host');
    // Footer checkbox is hidden only while the compact list is the visible tab.
    const visible = ui.root.offsetParent !== null;
    pane.classList.toggle('gpla-on', visible);
    if (!visible) { stopPulse(); return; }
    fitHeight();
    // WME's own "more results" warning lives in the hidden list; repeat it here.
    const alert = host.querySelector('[class*="hasMoreResultsAlert"]');
    const warning = alert && alert.style.display !== 'none' ? alert.textContent.trim() : '';
    ui.note.hidden = !warning;
    ui.note.textContent = warning;
    if (dirty) render(false);
    else if (revealSelected) showSelected();
  }

  // Mark the selected place's row and bring it into view.
  function showSelected() {
    if (!ui) return;
    let hit = null;
    for (const row of ui.list.children) {
      const on = !!selectedId && row.dataset.id === selectedId;
      row.classList.toggle('sel', on);
      if (on) hit = row;
    }
    if (!revealSelected || ui.root.offsetParent === null) return;
    revealSelected = false;
    if (!hit) return;
    const top = hit.offsetTop - ui.list.offsetTop;
    if (top < ui.list.scrollTop || top + hit.offsetHeight > ui.list.scrollTop + ui.list.clientHeight) {
      ui.list.scrollTop = Math.max(0, top - (ui.list.clientHeight - hit.offsetHeight) / 2);
    }
  }

  function select(id) {
    selectedId = id;
    revealSelected = true;
    markOpened(id);
    showSelected();
  }

  function fitHeight() {
    // End at the bottom of WME's tab so there is only one scrollbar.
    const bottom = Math.min(window.innerHeight, ui.root.parentElement.getBoundingClientRect().bottom);
    const height = Math.max(260, Math.floor(bottom - ui.root.getBoundingClientRect().top - 1)) + 'px';
    if (ui.root.style.height !== height) ui.root.style.height = height;
  }

  function changed() {
    dirty = true;
    clearTimeout(renderTimer);
    renderTimer = setTimeout(async () => {
      await refreshWazeLinks();
      if (sdk) attach();
    }, 250);
  }

  async function refreshWazeLinks() {
    if (!sdk) return;
    try {
      const venues = await sdk.DataModel.Venues.getAll();
      const ids = new Set();
      for (const v of venues) (v.externalProviderIds || []).forEach((id) => ids.add(String(id)));
      wazeLinked = ids;
    } catch (e) { /* keep the previous set */ }
  }

  const isLinked = (p) => p.linked || wazeLinked.has(p.id);
  const normalize = (s) => s.normalize('NFD').replace(/[\u0300-\u036f'\u2019]/g, '').toLowerCase();

  function metersBetween(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  }

  function distanceText(meters) {
    const miles = meters / 1609.344;
    if (miles < 0.1) return Math.round(meters * 3.28084) + ' ft';
    return (miles < 10 ? miles.toFixed(1) : Math.round(miles)) + ' mi';
  }

  let renderSeq = 0;
  async function render(toTop) {
    if (!ui || !sdk) return;
    const seq = ++renderSeq;
    const center = await sdk.Map.getMapCenter();
    if (seq !== renderSeq) return;
    dirty = false;

    const pending = pendingIds();
    const needle = normalize(query.trim());
    const rows = [];
    let pendingHere = 0;
    for (const p of places.values()) {
      if (pending.has(p.id)) pendingHere++;
      if (filter === 'linked' && !isLinked(p)) continue;
      if (filter === 'unlinked' && isLinked(p)) continue;
      if (filter === 'pending' && !pending.has(p.id)) continue;
      if (needle && !normalize(p.name + '\n' + p.category).includes(needle)) continue;
      rows.push({ p, d: metersBetween(center, p) });
    }
    const byName = (a, b) => a.p.name.localeCompare(b.p.name, 'en', { sensitivity: 'base' });
    rows.sort(sort === 'name' ? byName
      : sort === 'category' ? (a, b) => a.p.category.localeCompare(b.p.category) || a.d - b.d
        : (a, b) => a.d - b.d);

    for (const [key, chip] of Object.entries(ui.chipEls)) chip.classList.toggle('on', key === filter);
    ui.chipEls.pending.textContent = 'My Pending' + (pendingHere ? ' (' + pendingHere + ')' : '');
    ui.count.textContent = rows.length === places.size ? places.size + ' places' : rows.length + ' of ' + places.size;

    stopPulse();
    const scroll = ui.list.scrollTop;
    const frag = document.createDocumentFragment();
    for (const { p, d } of rows) frag.appendChild(rowFor(p, d, pending.has(p.id)));
    if (!rows.length) frag.appendChild(el('div', 'gpla-empty', 'No places match.'));
    ui.list.replaceChildren(frag);
    ui.list.scrollTop = toTop ? 0 : scroll;
    showSelected();
  }

  function rowFor(p, meters, isPending) {
    const row = el('div', 'gpla-row' + (opened.has(p.id) ? ' seen' : ''));
    row.dataset.id = p.id;
    const line = el('div', 'gpla-line');
    const name = el('span', 'gpla-name', p.name);
    name.title = p.name;
    line.append(linkMark(isLinked(p)), name);
    if (isPending) line.appendChild(el('span', 'gpla-badge', 'PENDING'));
    if (opened.has(p.id)) line.appendChild(el('span', 'gpla-check', '\u2713'));
    const sub = el('div', 'gpla-line gpla-sub');
    sub.append(el('span', 'gpla-cat', p.category), el('span', 'gpla-dist', '\u00b7 ' + distanceText(meters)));
    if (p.status === 2) sub.appendChild(el('span', 'gpla-badge temp', 'Temporarily closed'));
    if (p.status === 3) sub.appendChild(el('span', 'gpla-badge perm', 'Permanently closed'));
    row.append(line, sub);
    row.addEventListener('mouseenter', () => startPulse(p));
    row.addEventListener('mouseleave', stopPulse);
    row.addEventListener('click', () => openPlace(p, row));
    return row;
  }

  function showError(text) {
    if (!ui) return;
    ui.msg.textContent = text;
    ui.msg.hidden = false;
    setTimeout(() => { ui.msg.hidden = true; }, 6000);
  }

  function markOpened(id) {
    if (opened.has(id)) return;
    opened.add(id);
    writeJson(sessionStorage, OPENED_KEY, [...opened]);
    dirty = true;
  }

  // ---------------------------------------------------------------------------
  // Map interaction
  // ---------------------------------------------------------------------------
  let pulseSeq = 0;
  async function startPulse(p) {
    stopPulse();
    if (!sdk || !ui || ui.root.offsetParent === null) return;
    const seq = ++pulseSeq;
    try {
      await Promise.resolve(sdk.Map.removeAllFeaturesFromLayer({ layerName: LAYER })).catch(() => {});
      if (seq !== pulseSeq || !ui || ui.root.offsetParent === null) return;
      await sdk.Map.addFeatureToLayer({
        layerName: LAYER,
        feature: { type: 'Feature', id: LAYER + '-' + seq, geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: {} },
      });
      if (seq !== pulseSeq || !ui || ui.root.offsetParent === null) {
        await sdk.Map.removeAllFeaturesFromLayer({ layerName: LAYER });
        return;
      }
      let bright = true;
      pulseTimer = setInterval(() => {
        if (seq !== pulseSeq || !ui || ui.root.offsetParent === null) {
          stopPulse();
          return;
        }
        bright = !bright;
        Promise.resolve(sdk.Map.setLayerOpacity({ layerName: LAYER, opacity: bright ? 1 : 0.25 })).catch(() => {});
      }, 350);
    } catch (e) {
      console.warn(NAME + ': highlight failed', e);
    }
  }

  function stopPulse() {
    pulseSeq++;
    if (pulseTimer) {
      clearInterval(pulseTimer);
      pulseTimer = null;
    }
    if (!sdk) return;
    Promise.resolve(sdk.Map.removeAllFeaturesFromLayer({ layerName: LAYER })).catch(() => {});
    Promise.resolve(sdk.Map.setLayerOpacity({ layerName: LAYER, opacity: 1 })).catch(() => {});
  }

  async function openPlace(p, row) {
    stopPulse();
    try {
      const zoom = await sdk.Map.getZoomLevel();
      await sdk.Map.setMapCenter({ lonLat: { lon: p.lon, lat: p.lat }, zoomLevel: Math.max(zoom, MIN_OPEN_ZOOM) });
      await sdk.Editing.setSelection({ selection: { objectType: 'googlePlace', ids: [p.id] } });
      select(p.id);
      row.classList.add('seen');
    } catch (e) {
      console.warn(NAME + ': could not open place', e);
      showError(p.name + ': could not open it. The map is centered on it, so try clicking its pin.');
    }
  }

  // ---------------------------------------------------------------------------
  // Start-up
  // ---------------------------------------------------------------------------
  async function init() {
    await window.SDK_INITIALIZED;
    const api = await window.getWmeSdk({ scriptId: ID, scriptName: NAME, mode: 'async' });
    if (!(await api.State.isReady())) await api.Events.once({ eventName: 'wme-ready' });
    sdk = api;

    const style = el('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    await sdk.Map.addLayer({
      layerName: LAYER,
      styleRules: [{ style: { pointRadius: 34, fillColor: '#ffab00', fillOpacity: 0.3, strokeColor: '#ff00c8', strokeWidth: 6, strokeOpacity: 1 } }],
    });

    await sdk.Events.on({
      eventName: 'wme-map-move-end',
      eventHandler: async () => {
        await refreshWazeLinks();
        dirty = true;
        if (ui && ui.root.offsetParent !== null) render(sort === 'distance');
      },
    });
    await sdk.Events.on({
      eventName: 'wme-selection-changed',
      eventHandler: async () => {
        stopPulse();
        const current = await sdk.Editing.getSelection();
        if (current && current.objectType === 'googlePlace' && current.ids.length) select(String(current.ids[0]));
      },
    });

    await refreshWazeLinks();
    const current = await sdk.Editing.getSelection();
    if (current && current.objectType === 'googlePlace' && current.ids.length) select(String(current.ids[0]));
    // WME rebuilds the sidebar as you move around, so re-check cheaply.
    setInterval(attach, 600);
    console.log(NAME + ' ready');
  }

  // At document-start the SDK bootstrap does not exist yet, so wait for it.
  const wait = setInterval(() => {
    if (!window.SDK_INITIALIZED || !window.getWmeSdk) return;
    clearInterval(wait);
    init().catch((e) => console.error(NAME + ': start failed', e));
  }, 200);
})();
