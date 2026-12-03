// ==UserScript==
// @name         WME Place Coordinates Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.03.06
// @description  Paste a block of labels and GPS coordinates and see them as pins on the map. Click a pin for a line to the closest road. Display only: nothing is saved and the map is never edited. Built for US locations.
// @author       TxAgBQ
// @license      MIT
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/*user/*editor/*
// @exclude      https://beta.waze.com/*user/*editor/*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Place-Coordinates-Assist/WME-Place-Coordinates-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Place-Coordinates-Assist/WME-Place-Coordinates-Assist.user.js
// ==/UserScript==

(function () {
  'use strict';
  const ID = 'wme-place-coordinates-assist';
  const NAME = 'WME Place Coordinates Assist';
  const LAYER = ID;
  const LINE_LAYER = ID + '-line';
  const CHECKBOX = 'Place Coordinates Assist';
  const COMBINE_PX = 24; // tips closer than this on screen share one pin
  const JUMP_ZOOM = 20;
  const COLORS = { green: '#2e7d32', yellow: '#f9a825', red: '#c62828', grey: '#616161' };
  const TYPES = {
    pin:      { code: 'G',  color: '',        re: /\bpin\b/ },
    house:    { code: 'H',  color: '#185FA5', re: /\b(?:house|home|residence)\b/ },
    barn:     { code: 'B',  color: '#712B13', re: /\bbarn\b/ },
    gate:     { code: 'G',  color: '#3C3489', re: /\bgate\b/ },
    driveway: { code: 'D',  color: '#444441', re: /\b(?:drive\s?way|drwy|dwy)/ },
    stop:     { code: 'SP', color: '#993556', re: /\bstop(?:ping)?[\s-]*(?:point|pt)\b|\bsp(?=\s*#?\d|\b)/ },
    entrance: { code: 'E',  color: '#27500A', re: /\b(?:entrance|entry|enterance)|\bent\b/ },
    parking:  { code: 'PK', color: '#085041', re: /\bparking|\b(?:pkg|pk)(?=\s*#?\d|\b)/ },
    navpoint: { code: 'N',  color: '#FFE53B', ink: '#111', re: /\bnav(?:igation)?[\s-]*(?:point|pt)\b/ },
    other:    { code: '',   color: '#757575', re: null },
  };

  // ---------- parsing (no WME calls in here) ----------
  const num = '(-?\\d{1,3}\\.\\d{3,})';
  const COORD = new RegExp('(?:\\b([NSEW])\\s*)?(?<![\\d.])' + num + '(?:\\s*°)?(?:\\s*([NSEW])\\b)?[\\s,;/|&]+(?:\\b([NSEW])\\s*)?' + num + '(?:\\s*°)?(?:[ \\t]*([NSEW])\\b)?', 'gi');

  function classify(label) {
    const low = label.toLowerCase();
    let best = null;
    for (const [type, t] of Object.entries(TYPES)) {
      if (!t.re) continue;
      const g = new RegExp(t.re.source, 'g');
      let m;
      // the keyword that comes last wins: "barn gate" is a gate
      while ((m = g.exec(low))) {
        if (!best || m.index >= best.index) best = { type, index: m.index, end: m.index + m[0].length };
      }
    }
    if (!best) return { type: 'other', n: null };
    const n = low.slice(best.end).match(/^[a-z]*\s*(?:#|no\.?\s*)?\s*(\d{1,2})\b/);
    return { type: best.type, n: n ? Number(n[1]) : null };
  }

  const clean = (s) => s
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/^[\s\-*•>.,;:)\]}|]+/, '')
    .replace(/^\d{1,2}[.)]\s+/, '')
    .replace(/[\s\-–—=:,;@([{|]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  function pickLine(lines, fromEnd) {
    const list = lines.map(clean).filter(Boolean);
    if (fromEnd) list.reverse();
    return list.find((l) => classify(l).type !== 'other') || list[0] || '';
  }

  function parse(raw) {
    const text = String(raw)
      .replace(/\r/g, '')
      .replace(/[−–](?=\d)/g, '-')
      .replace(/\b(?:latitude|longitude|lat|lon|lng|long)\b\s*[:=]\s*(?=[-\d])/gi, '');
    const hits = [...text.matchAll(COORD)];
    const gaps = [];
    let at = 0;
    for (const h of hits) { gaps.push(text.slice(at, h.index)); at = h.index + h[0].length; }
    gaps.push(text.slice(at));
    const labelsFollow = hits.length > 0 && !clean(gaps[0]) && !!clean(gaps[gaps.length - 1]);

    const points = [];
    const warnings = [];
    hits.forEach((h, i) => {
      let label;
      if (labelsFollow) {
        label = pickLine(gaps[i + 1].split('\n'), false);
      } else {
        let lines = gaps[i].split('\n');
        // the first line of a later gap trails the previous coordinate
        if (i > 0 && lines.length > 1) lines = lines.slice(1);
        label = pickLine(lines, true);
      }
      let lat = Number(h[2]);
      let lon = Number(h[5]);
      const letters = [h[1], h[3], h[4], h[6]].filter(Boolean).join('').toUpperCase();
      const name = label || 'point ' + (i + 1);
      if (Math.abs(lat) > 72 && Math.abs(lon) <= 72) { [lat, lon] = [lon, lat]; warnings.push(name + ': latitude and longitude were swapped, fixed.'); }
      if (letters.includes('W')) lon = -Math.abs(lon);
      else if (lon > 60 && !letters.includes('E')) { lon = -lon; warnings.push(name + ': added the missing minus on the longitude.'); }
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) { warnings.push(name + ': not a valid location, skipped.'); return; }
      if (lat < 15 || lat > 72 || lon > -60) warnings.push(name + ': outside the US, check it.');
      const c = label ? classify(label) : { type: hits.length === 1 ? 'pin' : 'other', n: null };
      points.push({ label: label || (c.type === 'pin' ? 'Pin' : 'Point ' + (i + 1)), type: c.type, n: c.n, lat, lon });
    });

    // number the points: keep given numbers, fill the rest in order
    const used = {};
    points.forEach((p) => { if (p.n !== null) (used[p.type] = used[p.type] || new Set()).add(p.n); });
    let others = 0;
    points.forEach((p) => {
      if (p.type === 'pin') { p.code = TYPES.pin.code; return; }
      if (p.type === 'other') { p.code = String(++others); return; }
      if (p.n === null) {
        const s = (used[p.type] = used[p.type] || new Set());
        let n = 1;
        while (s.has(n)) n++;
        s.add(n);
        p.n = n;
      }
      p.code = TYPES[p.type].code + p.n;
      if (p.type === 'navpoint') p.label = 'NavPoint ' + p.n;
    });

    const rest = labelsFollow ? '' : clean((gaps[gaps.length - 1].split('\n').slice(hits.length ? 1 : 0)).join(' '));
    if (rest && classify(rest).type !== 'other') warnings.push('"' + rest.slice(0, 40) + '" has no coordinates.');
    const unread = text.replace(COORD, ' ').split('\n').filter((l) => /-?\d{1,3}\.\d{3,}|\d\s*°/.test(l.replace(/https?:\/\/\S+/g, '')));
    unread.forEach((l) => warnings.push('Could not read: ' + l.trim().slice(0, 50)));
    return { points, warnings };
  }

  // ---------- pins ----------
  const PATH = 'M24 60C20 48 3 37 3 23a21 21 0 1 1 42 0C45 37 28 48 24 60Z';
  const iconCache = {};
  function icon(type, code) {
    const key = type + code;
    if (iconCache[key]) return iconCache[key];
    let body;
    if (type === 'pin') {
      const stripes = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#1E88E5', '#8E24AA']
        .map((c, i) => `<rect y="${i * 10}" width="48" height="10" fill="${c}"/>`).join('');
      body = `<clipPath id="c"><path d="${PATH}"/></clipPath><g clip-path="url(#c)">${stripes}</g>` +
        `<path d="${PATH}" fill="none" stroke="#fff" stroke-width="3"/><circle cx="24" cy="23" r="13" fill="#fff"/>` +
        '<text x="24" y="30" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="bold" fill="#222">G</text>';
    } else {
      body = `<path d="${PATH}" fill="${TYPES[type].color}" stroke="#fff" stroke-width="3"/>` +
        `<text x="24" y="30" text-anchor="middle" font-family="sans-serif" font-size="${code.length > 2 ? 16 : 20}" font-weight="bold" fill="${TYPES[type].ink || '#fff'}">${code}</text>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="48" viewBox="0 0 48 64">${body}</svg>`;
    return (iconCache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }

  // ---------- state (memory only, cleared by a refresh) ----------
  let sdk = null;
  const sets = []; // {id, points:[{..., hidden}]}
  let nextSet = 1;
  let nextPoint = 1;
  let layerOn = true;
  let drawSeq = 0;
  let lastZoom = null;
  const ui = {};

  const visiblePoints = () => sets.flatMap((s) => s.points.filter((p) => !p.hidden));

  // ---------- line from a clicked pin to the closest road ----------
  let lineFor = null; // point id
  const pinGroups = new Map(); // feature id -> point ids under that pin

  async function closestRoadPoint(p) {
    const mLat = 111320;
    const mLon = mLat * Math.cos((p.lat * Math.PI) / 180);
    let best = null;
    for (const seg of await sdk.DataModel.Segments.getAll()) {
      if (!seg.isDrivable) continue;
      const c = seg.geometry.coordinates;
      for (let i = 1; i < c.length; i++) {
        const ax = (c[i - 1][0] - p.lon) * mLon;
        const ay = (c[i - 1][1] - p.lat) * mLat;
        const dx = (c[i][0] - p.lon) * mLon - ax;
        const dy = (c[i][1] - p.lat) * mLat - ay;
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        const x = ax + t * dx;
        const y = ay + t * dy;
        const d = Math.hypot(x, y);
        if (!best || d < best.d) best = { d, coords: [p.lon + x / mLon, p.lat + y / mLat] };
      }
    }
    return best;
  }

  let lineSeq = 0;
  async function drawLine() {
    const seq = ++lineSeq;
    const p = visiblePoints().find((x) => x.id === lineFor);
    const best = p ? await closestRoadPoint(p) : null;
    if (seq !== lineSeq) return; // a newer line started
    sdk.Map.removeAllFeaturesFromLayer({ layerName: LINE_LAYER });
    if (!p) { lineFor = null; return; }
    if (!best) { status('No road loaded near ' + p.label + '. Zoom or pan so roads show.', 'yellow'); return; }
    status('', 'grey');
    sdk.Map.addFeatureToLayer({
      layerName: LINE_LAYER,
      feature: { type: 'Feature', id: LINE_LAYER + '-1', geometry: { type: 'LineString', coordinates: [[p.lon, p.lat], best.coords] }, properties: {} },
    });
  }

  // a click shows the line; on a combined pin each click steps to the next point, then off
  function pinClicked(featureId) {
    const ids = pinGroups.get(featureId);
    if (!ids) return;
    const next = ids.indexOf(lineFor) + 1;
    lineFor = next < ids.length ? ids[next] : null;
    drawLine();
  }

  async function draw() {
    const seq = ++drawSeq;
    const groups = [];
    for (const p of visiblePoints()) {
      const px = await sdk.Map.getPixelFromLonLat({ lonLat: { lon: p.lon, lat: p.lat } });
      const g = groups.find((x) => Math.hypot(x.px.x - px.x, x.px.y - px.y) < COMBINE_PX);
      if (g) g.points.push(p);
      else groups.push({ px, points: [p] });
    }
    if (seq !== drawSeq) return; // a newer draw started
    sdk.Map.removeAllFeaturesFromLayer({ layerName: LAYER });
    pinGroups.clear();
    groups.forEach((g) => pinGroups.set(ID + '-' + g.points[0].id, g.points.map((p) => p.id)));
    drawLine();
    if (!groups.length) return;
    sdk.Map.addFeaturesToLayer({
      layerName: LAYER,
      features: groups.map((g) => {
        const first = g.points[0];
        let text = '';
        if (g.points.length > 1) text = g.points.map((p) => p.code).join(', ');
        else if (first.type === 'other') text = first.label.slice(0, 30);
        return {
          type: 'Feature',
          id: ID + '-' + first.id,
          geometry: { type: 'Point', coordinates: [first.lon, first.lat] },
          properties: { icon: icon(first.type, first.code), text },
        };
      }),
    });
  }

  function setLayerOn(on) {
    layerOn = on;
    sdk.Map.setLayerVisibility({ layerName: LAYER, visibility: on });
    sdk.Map.setLayerVisibility({ layerName: LINE_LAYER, visibility: on });
    if (ui.show) ui.show.checked = on;
    if (sdk.LayerSwitcher.isLayerCheckboxChecked({ name: CHECKBOX }) !== on) {
      sdk.LayerSwitcher.setLayerCheckboxChecked({ name: CHECKBOX, isChecked: on });
    }
    if (on) draw();
  }

  // ---------- sidebar ----------
  function el(tag, css, text) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(text, bg, onClick, small) {
    const up = '0 3px 6px rgba(0,0,0,.35)';
    const b = el('button', `border:0;border-radius:6px;background:${bg};color:#fff;font-weight:700;cursor:pointer;box-shadow:${up};` +
      (small ? 'padding:2px 8px;font-size:11px' : 'padding:7px 10px;flex:1'), text);
    b.type = 'button';
    const press = (down) => {
      b.style.boxShadow = down ? 'inset 0 3px 7px rgba(0,0,0,.5)' : up;
      b.style.transform = down ? 'translateY(2px)' : '';
    };
    b.addEventListener('mousedown', () => press(true));
    b.addEventListener('mouseup', () => press(false));
    b.addEventListener('mouseleave', () => press(false));
    b.addEventListener('click', onClick);
    return b;
  }

  function status(text, color) {
    ui.status.textContent = text;
    ui.status.style.display = text ? 'block' : 'none';
    ui.status.style.background = COLORS[color] || '';
    ui.status.style.color = color === 'yellow' ? '#000' : '#fff';
  }

  async function jump(p) {
    p.hidden = false;
    if (!layerOn) setLayerOn(true);
    await sdk.Map.setMapCenter({ lonLat: { lon: p.lon, lat: p.lat }, zoomLevel: JUMP_ZOOM });
    renderList();
    draw();
  }

  function renderList() {
    ui.list.textContent = '';
    for (const s of sets) {
      const head = el('div', 'display:flex;align-items:center;gap:6px;margin-top:10px;border-bottom:1px solid #ccc;padding-bottom:4px');
      const all = el('input', 'margin:0');
      all.type = 'checkbox';
      all.title = 'Show or hide this set';
      all.checked = s.points.some((p) => !p.hidden);
      all.onchange = () => { s.points.forEach((p) => { p.hidden = !all.checked; }); renderList(); draw(); };
      head.append(all, el('b', 'flex:1', 'Set ' + s.id + ' (' + s.points.length + ')'),
        button('Delete set', COLORS.grey, () => { sets.splice(sets.indexOf(s), 1); renderList(); draw(); }, true));
      ui.list.append(head);
      for (const p of s.points) {
        const row = el('div', 'display:flex;align-items:center;gap:6px;padding:3px 0');
        const cb = el('input', 'margin:0');
        cb.type = 'checkbox';
        cb.checked = !p.hidden;
        cb.onchange = () => { p.hidden = !cb.checked; renderList(); draw(); };
        const img = el('img', 'width:18px;height:24px');
        img.src = icon(p.type, p.code);
        const link = el('a', 'flex:1;cursor:pointer;overflow-wrap:anywhere', p.label);
        link.title = 'Jump to ' + p.lat + ', ' + p.lon;
        link.onclick = () => jump(p);
        const del = button('✕', COLORS.grey, () => {
          s.points.splice(s.points.indexOf(p), 1);
          if (!s.points.length) sets.splice(sets.indexOf(s), 1);
          renderList();
          draw();
        }, true);
        row.append(cb, img, link, del);
        ui.list.append(row);
      }
    }
  }

  function preview() {
    ui.preview.textContent = '';
    const { points, warnings } = parse(ui.box.value);
    for (const p of points) ui.preview.append(el('div', 'font-size:12px', p.code + ' · ' + p.label + ' · ' + p.lat.toFixed(6) + ', ' + p.lon.toFixed(6)));
    for (const w of warnings) ui.preview.append(el('div', 'font-size:12px;color:#b26a00', '⚠ ' + w));
    return { points, warnings };
  }

  async function plot() {
    const { points, warnings } = preview();
    if (!points.length) { status('No coordinates found. Nothing plotted.', 'red'); return; }
    const set = { id: nextSet++, points: points.map((p) => ({ ...p, id: nextPoint++, hidden: false })) };
    sets.push(set);
    ui.box.value = '';
    ui.preview.textContent = '';
    for (const w of warnings) ui.preview.append(el('div', 'font-size:12px;color:#b26a00', '⚠ ' + w));
    status(points.length + (points.length === 1 ? ' point plotted.' : ' points plotted.') + (warnings.length ? ' Check the warnings.' : ''), warnings.length ? 'yellow' : 'green');
    if (!layerOn) setLayerOn(true);
    renderList();
    // fit the new set on screen
    const lons = set.points.map((p) => p.lon);
    const lats = set.points.map((p) => p.lat);
    const box = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
    const center = { lon: (box[0] + box[2]) / 2, lat: (box[1] + box[3]) / 2 };
    const span = Math.max(box[2] - box[0], box[3] - box[1]);
    const zoom = span < 0.0007 ? 20 : span < 0.0014 ? 19 : span < 0.0028 ? 18 : span < 0.0056 ? 17 : span < 0.0112 ? 16 : span < 0.045 ? 14 : 12;
    await sdk.Map.setMapCenter({ lonLat: center, zoomLevel: zoom });
    draw();
  }

  async function buildTab() {
    const { tabLabel, tabPane } = await sdk.Sidebar.registerScriptTab();
    const tabIcon = el('img', 'width:18px;height:24px;display:block;margin:0 auto');
    tabIcon.src = icon('pin', 'G');
    tabIcon.alt = NAME;
    tabLabel.replaceChildren(tabIcon);
    tabLabel.title = NAME;
    tabPane.style.paddingTop = '14px';

    const show = el('label', 'display:flex;align-items:center;gap:6px;margin:6px 0');
    ui.show = el('input', 'margin:0');
    ui.show.type = 'checkbox';
    ui.show.checked = layerOn;
    ui.show.onchange = () => setLayerOn(ui.show.checked);
    show.append(ui.show, document.createTextNode('Show pins on map'));

    ui.box = el('textarea', 'width:100%;height:140px;font-size:12px;box-sizing:border-box');
    ui.box.placeholder = 'Entrance 1\n29.528037, -98.473153';
    ui.box.addEventListener('input', preview);

    const row = el('div', 'display:flex;gap:8px;margin:6px 0');
    row.append(
      button('Plot pins', '#0099ff', plot),
      button('Clear all', COLORS.grey, () => {
        sets.length = 0;
        ui.box.value = '';
        ui.preview.textContent = '';
        status('', 'grey');
        renderList();
        draw();
      }),
    );

    ui.status = el('div', 'display:none;padding:6px 8px;border-radius:6px;font-weight:600;margin:6px 0');
    ui.preview = el('div');
    ui.list = el('div');
    tabPane.append(el('b', '', NAME), el('div', 'font-size:11px;color:#777', 'v' + GM_VERSION + ' · cleared on refresh'),
      show, ui.box, row, ui.status, ui.preview, ui.list);
  }

  const GM_VERSION = typeof GM_info !== 'undefined' ? GM_info.script.version : '2026.12.03.06';

  async function init() {
    sdk = await window.getWmeSdk({ scriptId: ID, scriptName: NAME, mode: 'async' });
    await sdk.Events.once({ eventName: 'wme-ready' });
    // line first so the pins sit on top of it
    sdk.Map.addLayer({ layerName: LINE_LAYER, styleRules: [{ style: { strokeColor: '#00E5DD', strokeWidth: 3, strokeDashstyle: 'dash' } }] });
    sdk.Map.addLayer({
      layerName: LAYER,
      styleContext: {
        icon: ({ feature }) => feature.properties.icon,
        text: ({ feature }) => feature.properties.text,
      },
      styleRules: [{
        style: {
          externalGraphic: '${icon}', graphicWidth: 36, graphicHeight: 48, graphicXOffset: -18, graphicYOffset: -45, graphicOpacity: 1,
          label: '${text}', labelYOffset: -12, fontColor: '#111', fontSize: '13px', fontWeight: 'bold', labelOutlineColor: '#fff', labelOutlineWidth: 4,
        },
      }],
    });
    sdk.Events.trackLayerEvents({ layerName: LAYER });
    sdk.Events.on({
      eventName: 'wme-layer-feature-clicked',
      eventHandler: (e) => { if (e.layerName === LAYER) pinClicked(String(e.featureId)); },
    });
    sdk.LayerSwitcher.addLayerCheckbox({ name: CHECKBOX });
    sdk.Events.on({
      eventName: 'wme-layer-checkbox-toggled',
      eventHandler: (e) => { if (e.name === CHECKBOX) setLayerOn(e.checked); },
    });
    // combined pins separate as you zoom in
    sdk.Events.on({
      eventName: 'wme-map-move-end',
      eventHandler: async () => {
        const z = await sdk.Map.getZoomLevel();
        if (z !== lastZoom) { lastZoom = z; draw(); }
        else if (lineFor !== null) drawLine(); // more roads may have loaded
      },
    });
    await buildTab();
    setLayerOn(true);
    console.log(NAME, 'ready');
  }

  window.SDK_INITIALIZED.then(init).catch((e) => console.error(NAME, e));
})();
