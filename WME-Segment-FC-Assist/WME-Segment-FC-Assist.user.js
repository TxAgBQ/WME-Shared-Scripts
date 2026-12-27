// ==UserScript==
// @name         WME Segment FC Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.27.01
// @description  Highlights Texas segments whose road type differs from TxDOT's functional classification, plus frontage roads (Minor Hwy, routing one type higher), and helps fix them (review a checklist, apply, then save in WME yourself).
// @author       TxAgBQ
// @license      MIT
// @supportURL   https://greasyfork.org/en/scripts/612791-wme-segment-fc-assist/feedback
// @match        https://*.waze.com/*/editor*
// @match        https://*.waze.com/editor*
// @exclude      https://*.waze.com/user/editor*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=waze.com
// @grant        none
// @run-at       document-end
// @homepageURL  https://greasyfork.org/en/scripts/612791-wme-segment-fc-assist
// @downloadURL  https://update.greasyfork.org/scripts/612791/WME%20Segment%20FC%20Assist.user.js
// @updateURL    https://update.greasyfork.org/scripts/612791/WME%20Segment%20FC%20Assist.meta.js
// ==/UserScript==

/* global getWmeSdk, SDK_INITIALIZED */

/*
 * WME Segment FC Assist
 *
 * Compares WME segments with TxDOT's Functional Classification service and lists the roads whose WME road type
 * differs. Works in WME production and beta.
 *
 *   - Uses getWmeSdk({ ..., mode: 'async' }) only. No W.*, no OpenLayers, no sync mode.
 *   - A segment is compared only when it lies on a TxDOT mainline (close to it and running parallel to it).
 *   - Skipped: ramps, private, parking lot, alleys, paths, railroads, ferries, etc. Turnarounds are left to
 *     WME Segment Turnaround Assist.
 *   - Frontage roads (TxDOT roadbeds A*, X*): only where the route's main roadbed is expected to be a Freeway or
 *     Major Hwy. Expected: Minor Hwy with routing "one type higher" (Major Hwy). Listed in their own rows with an
 *     orange dashed highlight. Routing +1 is only asked for on the frontage segment(s) between the immediate ramp and the
 *     Major Hwy it serves (Freeway > Ramp > Frontage > Major Hwy, or back from the Major Hwy; the ramp must lead to a Freeway and flow the right way). Existing +1 on frontage segments outside
 *     that rule is listed in purple rows (pre-checked) and Fix checked sets it back to Unchanged. Also, a Minor Hwy main-roadbed segment touching a frontage road
 *     counts as the start of that frontage road (it touches a frontage road or has "Frontage" in its name). Rows that only need the routing change are pre-checked; rows that also need the road
 *     type changed to Minor Hwy are left unchecked for review. Dead ends and frontage roads beside Minor Hwys are left alone.
 *   - Expected type from TxDOT F_SYSTEM: 1 Freeway, 2 Freeway or Major Hwy, 3 Major Hwy, 4 Minor Hwy,
 *     5-6 Primary Street, 7 Street (Street is never flagged because TxDOT does not publish local streets).
 *     Route prefix minimums: IH = Freeway, US/BI/UA = Major Hwy, UP/BU/SH/SA = Minor Hwy, SL/SS/BS = Primary Street.
 *   - Colors (by what TxDOT expects): pink Freeway, bright blue dashed Major Hwy, green Minor Hwy, yellow Primary Street.
 *   - When a road type is changed, the lock is set to match it (Street L1, Primary Street L2, Minor Hwy L3, Major Hwy L4,
 *     Freeway L5), or the highest level the user can lock to if that is lower.
 *   - Only segments inside the visible map area (not the strip under the left panel) are listed and counted.
 *   - Hovering a row in the list flashes that row's segments on the map.
 *   - Nothing is saved. Changes are made in WME as unsaved edits; review them and save yourself.
 */

(function () {
  'use strict';
  const SCRIPT_ID = 'wme-segment-fc-assist';
  const SCRIPT_NAME = 'WME Segment FC Assist';
  const VERSION = '2026.12.27.01';
  const LAYER_NAME = 'FC Assist';
  const HOVER_LAYER = 'FC Assist hover';
  const TX_URL = 'https://services.arcgis.com/KTcxiTD9dsQw4r7Z/ArcGIS/rest/services/TxDOT_Functional_Classification/FeatureServer/0/query';
  const TX_WHERE = 'F_SYSTEM IS NOT NULL AND RTE_PRFX IS NOT NULL';
  const FR_COLOR = '#ff8c00', OVER_COLOR = '#b266ff';   // orange: frontage fix; purple: +1 that is not called for
  const DIV_TYPES = new Set([2, 3, 6]), DIV_TOL_M = 25;   // divided-highway carriageways: road types checked and how far from the TxDOT centreline they may lie
  const MIN_ZOOM = 15, TOL_M = 8, MIN_IN = 0.9, MIN_PAR = 0.8, MAX_ANGLE = 25, STEP_M = 10, CELL_M = 40;
  const PAD = 0.2, CACHE_MS = 10 * 60 * 1000, MAX_PAGES = 6;
  const SKIP_TYPES = new Set([4, 5, 8, 9, 10, 15, 16, 17, 18, 19, 20, 22]);
  const TYPE_NAME = { 1: 'Street', 2: 'Primary Street', 3: 'Freeway', 6: 'Major Hwy', 7: 'Minor Hwy' };
  const TYPE_COLOR = { 3: '#ff00c5', 6: '#00c8ff', 7: '#4ce600', 2: '#cfae0e' };
  const FC_TO_TYPE = { 1: 3, 2: 6, 3: 6, 4: 7, 5: 2, 6: 2, 7: 1 };
  // Lock rank set when the script changes a segment to this road type (0-based like the SDK: 0 = L1).
  // Street L1, Primary Street L2, Minor Hwy L3, Major Hwy L4, Freeway L5. Capped at the user's own rank.
  const LOCK_BY_TYPE = { 1: 0, 2: 1, 7: 2, 6: 3, 3: 4 };

  let sdk = null, userRank = 0, groups = [], lastScan = null;
  const txCache = [], txInFlight = [], TX_CACHE_MAX = 16;
  let hoverTimer = null, hoverGroup = null, hoverPhase = 1, hoverBusy = false, hoverSeq = 0;
  let scanning = false, rescan = false, applying = false, timer = null, epoch = 0;
  let minimized = false;   // set from the saved setting when the UI is built (setMinimized)
  let statusText = '', statusState = 'idle', notice = '';
  const streetNames = new Map();
  const ui = {};

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (...a) => console.log('[' + SCRIPT_NAME + ']', ...a);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('wsfa_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('wsfa_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  };
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }

  // ---------- TxDOT data ----------
  function expectedFc(a) {
    let fc = a.F_SYSTEM;
    const px = (a.RTE_PRFX || '').slice(0, 2).toUpperCase();
    if (px === 'IH' && fc > 1) fc = 1;
    else if (['US', 'BI', 'UA'].includes(px) && fc > 3) fc = 3;
    else if (['UP', 'BU', 'SH', 'SA'].includes(px) && fc > 4) fc = 4;
    else if (['SL', 'SS', 'BS'].includes(px) && fc > 6) fc = 6;
    return fc;
  }

  const gridKey = (gx, gy) => (gx + 524288) * 1048576 + (gy + 524288);
  function buildGrid(lines, toXY) {
    const grid = new Map();
    lines.forEach((L, li) => (L.geometry.paths || []).forEach((pp) => {
      const c = pp.map(toXY);
      for (let i = 0; i < c.length - 1; i++) {
        const ax = c[i][0], ay = c[i][1], dx = c[i + 1][0] - ax, dy = c[i + 1][1] - ay;
        const e = { ax, ay, dx, dy, l2: dx * dx + dy * dy, ang: Math.atan2(dy, dx), li };
        const x0 = Math.floor((Math.min(ax, ax + dx) - TOL_M) / CELL_M), x1 = Math.floor((Math.max(ax, ax + dx) + TOL_M) / CELL_M);
        const y0 = Math.floor((Math.min(ay, ay + dy) - TOL_M) / CELL_M), y1 = Math.floor((Math.max(ay, ay + dy) + TOL_M) / CELL_M);
        for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) { const k = gridKey(gx, gy); let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(e); }
      }
    }));
    return grid;
  }

  async function loadTx(ext) {
    const [w, s, e, n] = ext, now = Date.now();
    for (let i = txCache.length - 1; i >= 0; i--) {
      const c = txCache[i];
      if (now - c.ts >= CACHE_MS) { txCache.splice(i, 1); continue; }
      if (w >= c.bbox[0] && s >= c.bbox[1] && e <= c.bbox[2] && n <= c.bbox[3]) {
        txCache.splice(i, 1); txCache.push(c);
        return c;
      }
    }
    for (const f of txInFlight) {
      if (w >= f.bbox[0] && s >= f.bbox[1] && e <= f.bbox[2] && n <= f.bbox[3]) return f.promise;
    }
    const dw = (e - w) * PAD, dh = (n - s) * PAD;
    const bbox = [w - dw, s - dh, e + dw, n + dh];
    const work = (async () => {
      let feats = [], offset = 0, truncated = false;
      for (let page = 0; page < MAX_PAGES; page++) {
        const p = new URLSearchParams({
          f: 'json', where: TX_WHERE, geometry: bbox.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326',
          spatialRel: 'esriSpatialRelIntersects', outFields: 'RTE_PRFX,RTE_NBR,RDBD_TYPE,F_SYSTEM', returnGeometry: 'true',
          maxAllowableOffset: '0.00003', geometryPrecision: '5', resultOffset: String(offset), resultRecordCount: '1000', orderByFields: 'OBJECTID',
        });
        const res = await fetch(TX_URL + '?' + p.toString());
        if (!res.ok) throw new Error('TxDOT service HTTP ' + res.status);
        const j = await res.json();
        if (j.error) throw new Error('TxDOT service: ' + (j.error.message || 'error'));
        const f = j.features || [];
        feats = feats.concat(f);
        if (!j.exceededTransferLimit) { truncated = false; break; }
        offset += f.length; truncated = true;
      }
    const lat0 = (s + n) / 2, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
    const toXY = (c) => [c[0] * kx, c[1] * ky];
    // Split mainline roadbeds from frontage roadbeds (A*, X*). A frontage line counts only when the main roadbed of the
    // same route is expected to be a Freeway or Major Hwy (not beside Minor Hwys and below).
    const isFr = (a) => /^[AX]/i.test(a.RDBD_TYPE || '');
    const rkey = (a) => (a.RTE_PRFX || '').trim().toUpperCase() + ' ' + (parseInt(a.RTE_NBR, 10) || a.RTE_NBR || '');
    // Toll mainlines (prefix TL) often carry frontage roadbeds under the SH/US number, so TL also matches by number alone.
    const mainF = [], frF = [], parent = new Map(), tollByNum = new Map();
    feats.forEach((f) => {
      if (isFr(f.attributes)) return;
      mainF.push(f);
      const k = rkey(f.attributes), fc = expectedFc(f.attributes);
      if (!parent.has(k) || fc < parent.get(k)) parent.set(k, fc);
      if ((f.attributes.RTE_PRFX || '').trim().toUpperCase() === 'TL') {
        const nk = String(parseInt(f.attributes.RTE_NBR, 10) || f.attributes.RTE_NBR);
        if (!tollByNum.has(nk) || fc < tollByNum.get(nk)) tollByNum.set(nk, fc);
      }
    });
    // A frontage roadbed also counts when most of it lies within 50 m of the mainline of another route that is FC 3 or higher.
    const big = mainF.filter((f) => expectedFc(f.attributes) <= 3).map((f) => {
      const paths = f.geometry.paths.map((pp) => pp.map(toXY));
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const pp of paths) for (const p of pp) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      return { k: rkey(f.attributes), paths, x0: x0 - 50, y0: y0 - 50, x1: x1 + 50, y1: y1 + 50 };
    });
    const near = (p, pp) => {
      let m = 1e9;
      for (let i = 0; i < pp.length - 1; i++) {
        const ax = pp[i][0], ay = pp[i][1], dx = pp[i + 1][0] - ax, dy = pp[i + 1][1] - ay, l2 = dx * dx + dy * dy;
        let t = l2 ? ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = ax + t * dx - p[0], ey = ay + t * dy - p[1], v = ex * ex + ey * ey;
        if (v < m) m = v;
      }
      return Math.sqrt(m);
    };
    const besideBig = (f) => {
      const own = rkey(f.attributes), cand = big.filter((b) => b.k !== own);
      if (!cand.length) return false;
      let tot = 0, ok = 0;
      for (const path of f.geometry.paths) for (const c of densify(path, toXY)) {
        tot++;
        if (cand.some((b) => c.x >= b.x0 && c.x <= b.x1 && c.y >= b.y0 && c.y <= b.y1 && b.paths.some((pp) => near([c.x, c.y], pp) <= 50))) ok++;
      }
      return tot > 0 && ok / tot >= 0.6;
    };
    feats.forEach((f) => {
      if (!isFr(f.attributes)) return;
      let pf = parent.get(rkey(f.attributes));
      if (pf === undefined) pf = tollByNum.get(String(parseInt(f.attributes.RTE_NBR, 10) || f.attributes.RTE_NBR));
      if (pf !== undefined && pf <= 3) { frF.push(f); return; }
      if (besideBig(f)) frF.push(f);   // e.g. FM 1093 frontage roadbeds along Westpark Tollway (TL 32): the route numbers differ
    });
      const entry = {
        ts: Date.now(), bbox, lines: mainF.map((f) => f.attributes), grid: buildGrid(mainF, toXY), toXY, truncated,
        fr: { lines: frF.map((f) => f.attributes), grid: buildGrid(frF, toXY), toXY },
      };
      txCache.push(entry);
      if (txCache.length > TX_CACHE_MAX) txCache.shift();
      return entry;
    })();
    const holder = { bbox, promise: work };
    txInFlight.push(holder);
    try { return await work; }
    finally { const idx = txInFlight.indexOf(holder); if (idx >= 0) txInFlight.splice(idx, 1); }
  }

  function densify(coords, toXY) {
    const pts = coords.map(toXY), out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / STEP_M)), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (let k = 0; k < n; k++) out.push({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n, ang });
    }
    const l = pts[pts.length - 1], pl = pts[pts.length - 2];
    out.push({ x: l[0], y: l[1], ang: Math.atan2(l[1] - pl[1], l[0] - pl[0]) });
    return out;
  }
  const angDiff = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d) * 180 / Math.PI; };

  // Returns the TxDOT attributes of the line this segment lies on (close and parallel), or null.
  // tol is how far from the TxDOT line it may lie (metres; the default suits a segment drawn on the line, a larger one finds the line a parallel
  // carriageway runs beside).
  function matchSegment(seg, data, tol) {
    tol = tol || TOL_M;
    const coords = seg.geometry.coordinates;
    if (data.grid.size === 0) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < coords.length; i++) {
      const p = data.toXY(coords[i]);
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    }
    const gx0 = Math.floor((x0 - tol) / CELL_M), gx1 = Math.floor((x1 + tol) / CELL_M);
    const gy0 = Math.floor((y0 - tol) / CELL_M), gy1 = Math.floor((y1 + tol) / CELL_M);
    if ((gx1 - gx0 + 1) * (gy1 - gy0 + 1) <= 16) {
      let hit = false;
      for (let gx = gx0; gx <= gx1 && !hit; gx++) for (let gy = gy0; gy <= gy1; gy++) if (data.grid.has(gridKey(gx, gy))) { hit = true; break; }
      if (!hit) return null;
    }
    const pts = densify(coords, data.toXY);
    const stats = new Map();
    let covered = 0;   // points lying on at least one parallel TxDOT line (a segment can cross where TxDOT changes class, so no single line covers it)
    for (const q of pts) {
      const cx = Math.floor(q.x / CELL_M), cy = Math.floor(q.y / CELL_M);
      let edges = data.grid.get(gridKey(cx, cy));
      if (tol > TOL_M) {   // the grid only reaches TOL_M past each line, so look in the neighbouring cells too
        const set = new Set();
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) { const g = data.grid.get(gridKey(cx + ox, cy + oy)); if (g) for (const e of g) set.add(e); }
        edges = set.size ? [...set] : null;
      }
      if (!edges) continue;
      const near = new Map();
      for (const e of edges) {
        let t = e.l2 ? ((q.x - e.ax) * e.dx + (q.y - e.ay) * e.dy) / e.l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = e.ax + t * e.dx - q.x, ey = e.ay + t * e.dy - q.y, v = Math.sqrt(ex * ex + ey * ey);
        if (v <= tol) { const b = near.get(e.li); if (!b || v < b.d) near.set(e.li, { d: v, ang: e.ang }); }
      }
      let any = false;
      near.forEach((b, li) => {
        let s = stats.get(li);
        if (!s) { s = { n: 0, par: 0, sum: 0 }; stats.set(li, s); }
        s.n++; s.sum += b.d; if (angDiff(q.ang, b.ang) <= MAX_ANGLE) { s.par++; any = true; }
      });
      if (any) covered++;
    }
    let best = null;
    stats.forEach((s, li) => {
      if (s.n / pts.length >= MIN_IN && s.par / pts.length >= MIN_PAR) {
        const score = s.n / pts.length - (s.sum / s.n) / 100;
        if (!best || score > best.score) best = { li, score };
      }
    });
    if (best) return data.lines[best.li];
    // No single line covers it: accept the segment when the lines it lies on together cover it and all expect the same road type
    // (TxDOT splits a roadbed where the class or the route changes, e.g. FC 2 then FC 3, or SH 36 then Loop 363). The line covering most of it decides.
    if (covered / pts.length >= MIN_IN) {
      let top = null, want = null, same = true;
      stats.forEach((s, li) => {
        if (s.par / pts.length < 0.1) return;
        const w = FC_TO_TYPE[expectedFc(data.lines[li])];
        if (want === null) want = w; else if (w !== want) same = false;
        if (!top || s.par > top.par) top = { li, par: s.par };
      });
      if (same && top && top.par / pts.length >= 0.3) return data.lines[top.li];
    }
    return null;
  }

  async function streetName(id) {
    if (id === null || id === undefined) return '';
    if (streetNames.has(id)) return streetNames.get(id);
    let name = '';
    try { const st = await sdk.DataModel.Streets.getById({ streetId: id }); name = (st && st.name) || ''; } catch (e) { /* ignore */ }
    streetNames.set(id, name);
    return name;
  }
  async function segName(seg) {
    let n = await streetName(seg.primaryStreetId);
    if (!n) for (const id of seg.alternateStreetIds || []) { n = await streetName(id); if (n) break; }
    return n;
  }

  // The core check, shared by the live scan and the area sweep: compares segments with the TxDOT data and returns what differs, the frontage roads,
  // and which frontage segments should carry routing +1. nameOf(seg) gives a segment's street name.
  // opts.loaded: the box inside which every segment is known to be in `all`. A frontage run that leaves it may carry on to a ramp or Major
  // Hwy that is not loaded, so such segments come back as `unsure` and their +1 is never called unwanted. opts.known settles some of them
  // from a wider read (see resolveOpen).
  async function analyzeSegments(all, data, nameOf, opts = {}) {
    const bb = data.bbox;
      const mism = [], frHits = [];
      let checked = 0, i = 0, sliceT0 = performance.now();
      const frOnly = !!opts.frOnly, vis = opts.vis;
      for (const seg of all) {
        if (++i % 500 === 0 && performance.now() - sliceT0 > 12) { await sleep(0); sliceT0 = performance.now(); }
        if (SKIP_TYPES.has(seg.roadType) || !seg.geometry) continue;
        const c = seg.geometry.coordinates;
        let sx0 = 180, sy0 = 90, sx1 = -180, sy1 = -90;
        for (const [x, y] of c) { sx0 = Math.min(sx0, x); sx1 = Math.max(sx1, x); sy0 = Math.min(sy0, y); sy1 = Math.max(sy1, y); }
        if (sx1 < bb[0] || sx0 > bb[2] || sy1 < bb[1] || sy0 > bb[3]) continue;   // not within the TxDOT area at all
        const inVis = !vis || (sx1 >= vis[0] && sx0 <= vis[2] && sy1 >= vis[1] && sy0 <= vis[3]);
        const a = ((!frOnly && inVis) || seg.roadType === 7) ? matchSegment(seg, data) : null;
        if (a) {
          checked++;
          const fc = expectedFc(a), exp = FC_TO_TYPE[fc];
          if (!exp) continue;
          const ok = fc === 2 ? (seg.roadType === 3 || seg.roadType === 6) : seg.roadType === exp;
          if (ok) continue;
          mism.push({ seg, exp, route: (a.RTE_PRFX || '') + ' ' + (parseInt(a.RTE_NBR, 10) || a.RTE_NBR || '') });
          continue;
        }
        const f = data.fr.lines.length ? matchSegment(seg, data.fr) : null;
        if (!f) {
          // Divided highway: TxDOT draws one centreline down the middle, the two one-way carriageways lie 10-20 m to either side of it.
          if (!frOnly && inVis && seg.isAtoB !== seg.isBtoA && DIV_TYPES.has(seg.roadType) && !/frontage|lane/i.test(await nameOf(seg))) {   // a one-way Minor Hwy or anything named Frontage beside the highway is a frontage road, not a carriageway
            const dv = matchSegment(seg, data, DIV_TOL_M);
            if (dv) {
              checked++;
              const fc = expectedFc(dv), exp = FC_TO_TYPE[fc];
              const ok = !exp || (fc === 2 ? (seg.roadType === 3 || seg.roadType === 6) : seg.roadType === exp);
              if (!ok) mism.push({ seg, exp, div: true, route: (dv.RTE_PRFX || '') + ' ' + (parseInt(dv.RTE_NBR, 10) || dv.RTE_NBR || '') });
            }
          }
          continue;
        }
        checked++;
        frHits.push({ seg, route: (f.RTE_PRFX || '') + ' ' + (parseInt(f.RTE_NBR, 10) || f.RTE_NBR || '') });
      }
      // Index segments by node to follow frontage roads from segment to segment.
      const nodeSegs = new Map();
      for (const sg of all) for (const n of [sg.fromNodeId, sg.toNodeId]) { let l = nodeSegs.get(n); if (!l) { l = []; nodeSegs.set(n, l); } l.push(sg); }
      const frIds = new Set(frHits.map((h) => h.seg.id));
      // A Minor Hwy segment on the main roadbed that touches a frontage road is the very start of that frontage road:
      // the frontage rules (Minor Hwy + routing +1) win over the functional class chart.
      for (let k = mism.length - 1; k >= 0; k--) {
        const m = mism[k];
        if (m.seg.roadType !== 7) continue;
        let touches = [m.seg.fromNodeId, m.seg.toNodeId].some((n) => (nodeSegs.get(n) || []).some((o) => o.id !== m.seg.id && frIds.has(o.id)));
        if (!touches) touches = /frontage/i.test(await nameOf(m.seg)); // TxDOT sometimes draws the first stretch on the main roadbed; the name says it is a frontage road
        if (touches) { mism.splice(k, 1); frHits.push({ seg: m.seg, route: m.route }); frIds.add(m.seg.id); }
      }
      // TxDOT's frontage line does not always follow the WME road (it can stray where the road swings out to meet a ramp). A Minor Hwy named
      // Frontage that connects to a frontage segment is part of it, so a run is not cut short just before its ramp.
      const mainIds = new Set(mism.map((m) => m.seg.id));
      for (let k = 0; k < frHits.length; k++) {   // frHits grows while we walk it, so a chain of such segments is followed to its end
        const h = frHits[k];
        for (const n of [h.seg.fromNodeId, h.seg.toNodeId]) for (const o of nodeSegs.get(n) || []) {
          if (o.roadType !== 7 || frIds.has(o.id) || mainIds.has(o.id) || !/frontage/i.test(await nameOf(o))) continue;
          if (frIds.has(o.id)) continue;
          frIds.add(o.id); frHits.push({ seg: o, route: h.route });
        }
      }
      // Group the frontage segments into connected runs. Routing +1 only matters when the run touches a ramp, Freeway or
      // Major Hwy; a run connected only through Streets and Primary Streets gets the road type fix but not +1.
      const comp = new Map(), runs = [];
      for (const h of frHits) {
        if (comp.has(h.seg.id)) continue;
        const idx = runs.length, members = [], q = [h.seg];
        comp.set(h.seg.id, idx);
        while (q.length) {
          const sg = q.pop(); members.push(sg);
          for (const n of [sg.fromNodeId, sg.toNodeId]) for (const o of nodeSegs.get(n) || []) if (frIds.has(o.id) && !comp.has(o.id)) { comp.set(o.id, idx); q.push(o); }
        }
        runs.push(members);
      }
      // Routing +1 belongs on the frontage segment(s) between the immediate ramp and the Major Hwy it serves (Freeway > Ramp > Frontage > Major Hwy,
      // either direction). From each junction with a Major Hwy, walk along the run and stop at the first junction with a ramp that fits the
      // direction of travel (an on-ramp going away from the Major Hwy, an off-ramp coming toward it) or with another Major Hwy. A ramp that
      // only goes the other way is passed. The segments walked on the way to a fitting ramp are the +1 segments. Nothing beyond that ramp gets +1, and a frontage road that only
      // runs beside a Major Hwy without a ramp gets none.
      const touchesOutside = (n, types) => (nodeSegs.get(n) || []).some((o) => !frIds.has(o.id) && types.includes(o.roadType));
      // A ramp counts only when it really leads to a Freeway (through up to 4 connected ramp segments) and only in the direction it flows:
      // an off-ramp flows toward the frontage junction (Freeway > Ramp > Frontage > Major Hwy), an on-ramp flows away from it (Major Hwy > Frontage > Ramp > Freeway).
      const nodePos = new Map();
      for (const sg of all) { const c = sg.geometry && sg.geometry.coordinates; if (c && c.length) { nodePos.set(sg.fromNodeId, c[0]); nodePos.set(sg.toNodeId, c[c.length - 1]); } }
      const lb = opts.loaded;
      const beyond = (n) => { const p = lb && nodePos.get(n); return !!p && (p[0] < lb[0] || p[0] > lb[2] || p[1] < lb[1] || p[1] > lb[3]); };
      // The SDK reports a two-way segment as isTwoWay with isAtoB and isBtoA both false, so direction tests must include it.
      const goesAB = (s) => s.isTwoWay || s.isAtoB, goesBA = (s) => s.isTwoWay || s.isBtoA;
      const allows = (sg, a, b) => (sg.fromNodeId === a && sg.toNodeId === b && goesAB(sg)) || (sg.fromNodeId === b && sg.toNodeId === a && goesBA(sg));
      // open = false: only what the loaded map proves. open = true: assume anything could lie past the edge of the loaded map.
      const walkPlus = (open) => {
        const off = (n) => open && beyond(n);
        const reachesFreeway = (first, n) => {
          const seen = new Set([first.id]);
          let level = [{ sg: first, from: n }];
          for (let depth = 0; depth < 4 && level.length; depth++) {
            const next = [];
            for (const { sg, from } of level) {
              const far = sg.fromNodeId === from ? sg.toNodeId : sg.fromNodeId;
              const around = nodeSegs.get(far) || [];
              if (off(far) || around.some((o) => o.roadType === 3)) return true;
              for (const o of around) if (o.roadType === 4 && !seen.has(o.id)) { seen.add(o.id); next.push({ sg: o, from: far }); }
            }
            level = next;
          }
          return false;
        };
        const rampCache = new Map();
        const rampAt = (n) => {
          let r = rampCache.get(n);
          if (r) return r;
          r = { off: off(n), on: off(n) };
          for (const o of nodeSegs.get(n) || []) {
            if (frIds.has(o.id) || o.roadType !== 4) continue;
            const toward = (o.toNodeId === n && goesAB(o)) || (o.fromNodeId === n && goesBA(o));
            const away = (o.fromNodeId === n && goesAB(o)) || (o.toNodeId === n && goesBA(o));
            if ((toward || away) && reachesFreeway(o, n)) { if (toward) r.off = true; if (away) r.on = true; }
          }
          rampCache.set(n, r);
          return r;
        };
        const found = new Set();
        for (const members of runs) {
          const byNode = new Map();
          for (const sg of members) for (const n of [sg.fromNodeId, sg.toNodeId]) { let l = byNode.get(n); if (!l) { l = []; byNode.set(n, l); } l.push(sg); }
          const isMajor = (n) => off(n) || touchesOutside(n, [6]);
          for (const start of byNode.keys()) {
            if (!isMajor(start)) continue;
            for (const mode of ['off', 'on']) {   // off: traffic runs ramp > frontage > Major Hwy; on: Major Hwy > frontage > ramp
              const preds = new Map([[start, []]]), q = [start], hits = [];
              while (q.length) {
                const n = q.shift();
                if (n !== start && (rampAt(n)[mode] || isMajor(n))) { if (rampAt(n)[mode]) hits.push(n); continue; }
                for (const sg of byNode.get(n) || []) {
                  const o = sg.fromNodeId === n ? sg.toNodeId : sg.fromNodeId;
                  if (o === n) continue;
                  if (!(mode === 'off' ? allows(sg, o, n) : allows(sg, n, o))) continue;
                  if (!preds.has(o)) { preds.set(o, []); q.push(o); }
                  if (!preds.get(o).some((p) => p.sg === sg)) preds.get(o).push({ n, sg });
                }
              }
              const seen = new Set(), st = [...hits];
              while (st.length) { const n = st.pop(); if (seen.has(n)) continue; seen.add(n); for (const p of preds.get(n) || []) { found.add(p.sg.id); st.push(p.n); } }
            }
          }
        }
        return found;
      };
      const plus = walkPlus(false), unsure = new Set();
      if (lb) for (const id of walkPlus(true)) if (!plus.has(id)) unsure.add(id);
      const known = opts.known;
      if (known) for (const id of [...unsure]) {
        if (known.plus.has(id)) { plus.add(id); unsure.delete(id); } else if (known.sure.has(id)) unsure.delete(id);
      }
      for (const h of frHits) {
        const needType = h.seg.roadType !== 7, needRoute = plus.has(h.seg.id) && h.seg.routingRoadType !== 6;
        if (needType || needRoute) mism.push({ seg: h.seg, exp: 7, fr: true, needType, needRoute, route: h.route });
        // Existing +1 that the rule does not call for: offered as a clean-up (set back to Unchanged), pre-checked.
        else if (h.seg.routingRoadType != null && !plus.has(h.seg.id) && !unsure.has(h.seg.id)) mism.push({ seg: h.seg, exp: 7, fr: true, over: true, route: h.route });
      }
    return { mism, frHits, plus, unsure, checked };
  }

  // ---------- scan ----------
  async function scan() {
    if (applying || minimized) return;
    if (scanning) { rescan = true; return; }
    scanning = true;
    const my = epoch, t0 = performance.now();
    try {
      const zoom = await sdk.Map.getZoomLevel();
      if (zoom < (sweep.clearing || sweep.review ? SWEEP_ZOOM : MIN_ZOOM)) { groups = []; clearLayer(); setStatus('idle', 'Zoom in to level ' + MIN_ZOOM + ' or closer to check functional class.'); renderPanel(); return; }
      setBusy(true);
      const ext = await sdk.Map.getMapExtent();
      const vis = visibleOf(ext, zoom);   // drop the part of the extent that lies past the pane's right edge
      const all = wSegmentsFast() || await sdk.DataModel.Segments.getAll();
      // A long segment can start outside the view and run into it: load TxDOT for the whole of every segment that touches the view
      // (at most 0.03 degrees, about 3 km, past the edge), so it is compared along its full length.
      const load = ext.slice(), LIM = 0.03;
      for (const sg of all) {
        if (!sg.geometry) continue;
        let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
        for (const [x, y] of sg.geometry.coordinates) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        if (x1 < ext[0] || x0 > ext[2] || y1 < ext[1] || y0 > ext[3]) continue;
        load[0] = Math.min(load[0], Math.max(x0, ext[0] - LIM)); load[1] = Math.min(load[1], Math.max(y0, ext[1] - LIM));
        load[2] = Math.max(load[2], Math.min(x1, ext[2] + LIM)); load[3] = Math.max(load[3], Math.min(y1, ext[3] + LIM));
      }
      const data = await loadTx(load);
      let res = await analyzeSegments(all, data, wSegNameFast, { loaded: ext, vis });
      const open = res.unsure.size ? res.frHits.filter((h) => res.unsure.has(h.seg.id)).map((h) => h.seg).filter((sg) => {
        const m = midOf(sg);
        if ((sweep.clearing || sweep.review) && !(sweep.found.has(sg.id) || sweep.add.has(sg.id))) return false;
        return m[0] >= ext[0] && m[0] <= ext[2] && m[1] >= ext[1] && m[1] <= ext[3];
      }) : [];
      if (open.length && (sweep.clearing || sweep.review)) {
        res = await analyzeSegments(all, data, wSegNameFast, { loaded: ext, vis, known: await resolveOpen(open) });
      }
      const applyScanResult = async (curRes) => {
        const { mism, frHits, plus, checked } = curRes;
        lastScan = { at: new Date().toISOString(), zoom, ext, load, vis, dataBbox: data.bbox, dataAgeSec: Math.round((Date.now() - data.ts) / 1000), mainLines: data.lines.length, frontageLines: data.fr.lines.length, truncated: !!data.truncated, loaded: all.length, compared: checked, frontageHits: frHits.map((h) => h.seg.id), plusIds: [...plus], mismatches: mism.map((m) => m.seg.id) };
        const inView = (sg) => {
          let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
          for (const [x, y] of sg.geometry.coordinates) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
          return x1 >= vis[0] && x0 <= vis[2] && y1 >= vis[1] && y0 <= vis[3];
        };
        const visible = mism.filter((q) => inView(q.seg));
        const visNames = await Promise.all(visible.map((q) => wSegNameFast(q.seg)));
        const built = new Map();
        for (let i = 0; i < visible.length; i++) {
          const m = visible[i], name = visNames[i];
          if (/turnaround/i.test(name)) continue;
          const key = [m.over ? 'OVER' : m.fr ? 'FR' : m.div ? 'DIV' : 'MAIN', m.route, m.seg.roadType, m.exp, m.fr ? m.needRoute : '', name].join('|');
          let g = built.get(key);
          if (!g) { g = { key, name, route: m.route, cur: m.seg.roadType, exp: m.exp, fr: !!m.fr, over: !!m.over, div: !!m.div, needType: !!m.needType, needRoute: !!m.needRoute, segs: [], length: 0, checked: !m.div && (m.over || !m.fr || !m.needType), locked: true }; built.set(key, g); }
          g.segs.push(m.seg); g.length += m.seg.length || 0;
          if ((m.seg.lockRank || 0) <= userRank) g.locked = false;
        }
        if (my !== epoch) { rescan = true; return false; } // an apply happened while scanning; this result is stale
        const old = new Map(groups.map((g) => [g.key, g.checked]));
        groups = [...built.values()].sort((a, b) => (a.route + a.name).localeCompare(b.route + b.name));
        groups.forEach((g) => { if (g.locked) g.checked = false; else if (old.has(g.key)) g.checked = old.get(g.key); });
        drawLayer();
        const segCount = groups.reduce((n, g) => n + g.segs.length, 0);
        if (groups.length) setStatus('amber', groups.length + ' road' + (groups.length === 1 ? '' : 's') + ' with a different class than TxDOT (' + segCount + ' segments)');
        else if (checked > 0 && !data.truncated) setStatus('green', 'No differences from TxDOT in this view (' + checked + ' segments compared).');   // green: the whole view was checked and all is well
        else setStatus('idle', 'Nothing to compare with TxDOT in this view' + (data.truncated ? ' (TxDOT data was cut off, zoom in)' : '') + '.');
        if (data.truncated) statusText += ' TxDOT returned its maximum record count; zoom in for full coverage.';
        renderPanel();
        return true;
      };
      if (!(await applyScanResult(res))) return;
      if (open.length && !(sweep.clearing || sweep.review)) {
        resolveOpen(open).then(async (known) => {
          if (my !== epoch || scanning || (!known.plus.size && !known.sure.size)) return;
          const res2 = await analyzeSegments(all, data, wSegNameFast, { loaded: ext, vis, known });
          if (my === epoch && !scanning) await applyScanResult(res2);
        }).catch(() => {});
      }
      if (store.get('debug', false)) log('scan ms', Math.round(performance.now() - t0), 'compared', res.checked);
    } catch (e) {
      console.error('[' + SCRIPT_NAME + ']', e);
      groups = []; clearLayer(); setStatus('red', 'Error: ' + (e && e.message ? e.message : e)); renderPanel();
    } finally {
      scanning = false; setBusy(false);
      if (rescan) { rescan = false; schedule(300); }
    }
  }
  // Waits for the map to settle, but never longer than MAX_WAIT_MS from the first change: WME fires "data loaded" over and over while it loads a
  // newly revealed area, and restarting the wait each time used to hold the scan back for many seconds after a pan.
  const MAX_WAIT_MS = 1200;
  let pendingSince = 0;
  function schedule(ms) {
    if (sweep.suspend) return;   // the sweep's clearing runs its own scans
    const now = Date.now();
    if (!pendingSince) pendingSince = now;
    let wait = ms === undefined ? 450 : ms;
    const left = MAX_WAIT_MS - (now - pendingSince);
    if (wait > left) wait = Math.max(0, left);
    clearTimeout(timer);
    timer = setTimeout(() => { pendingSince = 0; scan(); }, wait);
  }
  function mapChanged() { if (minimized) return; if (!applying && !scanning) setBusy(true); schedule(); }   // grey pulse as soon as the map moves, so a pending scan is visible

  // ---------- layer ----------
  function drawLayer() {
    clearLayer();
    const features = [];
    groups.forEach((g) => g.segs.forEach((s) => features.push({ type: 'Feature', id: 'fca' + s.id, geometry: s.geometry, properties: { color: g.over ? OVER_COLOR : g.fr ? FR_COLOR : (TYPE_COLOR[g.exp] || '#ff0000'), kind: g.fr ? 'fr' : g.exp === 6 ? 'major' : 'main' } })));
    if (features.length) sdk.Map.addFeaturesToLayer({ layerName: LAYER_NAME, features });
  }
  function clearLayer() { try { Promise.resolve(sdk.Map.removeAllFeaturesFromLayer({ layerName: LAYER_NAME })).catch(() => {}); } catch (e) { /* ignore */ } }   // the layer may not exist yet when the UI starts minimized
  function setupLayer() {
    sdk.Map.addLayer({
      layerName: LAYER_NAME,
      styleContext: { getColor: ({ feature }) => feature.properties.color },
      styleRules: [
        { predicate: (p) => p && p.kind === 'fr', style: { strokeColor: '${getColor}', strokeWidth: 8, strokeOpacity: 0.85, strokeDashstyle: 'dash' } },
        { predicate: (p) => p && p.kind === 'major', style: { strokeColor: '${getColor}', strokeWidth: 10, strokeOpacity: 0.95, strokeDashstyle: 'dash' } },
        { predicate: (p) => !(p && (p.kind === 'fr' || p.kind === 'major')), style: { strokeColor: '${getColor}', strokeWidth: 10, strokeOpacity: 0.7 } },
      ],
    });
    const on = store.get('layer', true);
    sdk.LayerSwitcher.addLayerCheckbox({ name: LAYER_NAME, isChecked: on });
    sdk.Map.setLayerVisibility({ layerName: LAYER_NAME, visibility: on });
    sdk.Events.on({
      eventName: 'wme-layer-checkbox-toggled',
      eventHandler: (p) => { if (p && p.name === LAYER_NAME) { store.set('layer', !!p.checked); sdk.Map.setLayerVisibility({ layerName: LAYER_NAME, visibility: !!p.checked }); } },
    });
  }

  // ---------- hover flash ----------
  // Hovering a row in the list flashes that row's segments on the map (same color, wide and solid, then thin and faint).
  // It uses its own layer that is always visible, so it also works while the FC Assist layer checkbox is off.
  // SDK calls are awaited in order; un-awaited addLayer / addFeatures calls can race.
  async function setupHoverLayer() {
    await sdk.Map.addLayer({
      layerName: HOVER_LAYER,
      styleContext: { getColor: ({ feature }) => feature.properties.color },
      styleRules: [
        { predicate: (p) => p.phase === 1, style: { strokeColor: '${getColor}', strokeWidth: 15, strokeOpacity: 0.95 } },
        { predicate: (p) => p.phase === 0, style: { strokeColor: '${getColor}', strokeWidth: 9, strokeOpacity: 0.6 } },
      ],
    });
    await sdk.Map.setLayerVisibility({ layerName: HOVER_LAYER, visibility: true });
  }
  async function drawHover() {
    if (!hoverGroup || hoverBusy) return;
    hoverBusy = true;
    try {
      const g = hoverGroup, color = g.over ? OVER_COLOR : g.fr ? FR_COLOR : (TYPE_COLOR[g.exp] || '#ff0000');
      const features = g.segs.map((sg) => ({ type: 'Feature', id: 'fch' + (++hoverSeq), geometry: sg.geometry, properties: { color, phase: hoverPhase } }));
      await sdk.Map.removeAllFeaturesFromLayer({ layerName: HOVER_LAYER });
      if (hoverGroup === g) await sdk.Map.addFeaturesToLayer({ layerName: HOVER_LAYER, features });
    } catch (e) { /* ignore */ } finally { hoverBusy = false; }
  }
  function hoverStart(g) {
    hoverStop();
    hoverGroup = g; hoverPhase = 1; drawHover();
    hoverTimer = setInterval(() => { hoverPhase = hoverPhase ? 0 : 1; drawHover(); }, 450);
  }
  function hoverStop() {
    clearInterval(hoverTimer); hoverTimer = null;
    if (hoverGroup) { hoverGroup = null; try { sdk.Map.removeAllFeaturesFromLayer({ layerName: HOVER_LAYER }); } catch (e) { /* ignore */ } }
  }

  // ---------- apply ----------
  // The SDK cannot clear a routing preference (null is refused), so outside the fast path it is set back to "Unchanged" the way an editor does it: select the segment(s)
  // and press the middle chip of "Routing road type" in the edit panel. The result is checked in the data model.
  // TEMPORARY fast path (remove after WME drops W, 5 Jan 2027): while W still exists, UpdateObject (batched via MultiAction) applies routingRoadType
  // changes (null to clear, 6 to add) in a single edit with no selecting or clicking. Any segment not read back as updated falls through below.
  let updateObjectCls, multiActionCls;
  async function applyRoutingBatchFast(entries) {
    const updated = new Set();
    if (!entries.length) return updated;
    try {
      const w = window.W;
      if (!w || !w.model || !w.model.segments || !w.model.actionManager || typeof window.require !== 'function') return updated;
      if (updateObjectCls === undefined) { try { updateObjectCls = window.require('Waze/Action/UpdateObject'); } catch (e) { updateObjectCls = null; } }
      if (multiActionCls === undefined) { try { multiActionCls = window.require('Waze/Action/MultiAction'); } catch (e) { multiActionCls = null; } }
      if (!updateObjectCls) return updated;
      const actions = [], valid = [];
      for (const { id, value } of entries) {
        const seg = w.model.segments.getObjectById(id);
        if (seg) { actions.push(new updateObjectCls(seg, { routingRoadType: value })); valid.push({ id, value }); }
      }
      if (!actions.length) return updated;
      if (actions.length === 1) w.model.actionManager.add(actions[0]);
      else if (multiActionCls) w.model.actionManager.add(new multiActionCls(actions));
      else for (const a of actions) w.model.actionManager.add(a);
      if (w && w.model && w.model.segments) {
        for (const { id, value } of valid) {
          const g = w.model.segments.getObjectById(id);
          const cur = g && g.attributes ? g.attributes.routingRoadType : undefined;
          if (g && (value === null ? cur == null : cur === value)) updated.add(id);
        }
      } else {
        await Promise.all(valid.map(async ({ id, value }) => {
          const g = await sdk.DataModel.Segments.getById({ segmentId: id });
          if (g && (value === null ? g.routingRoadType == null : g.routingRoadType === value)) updated.add(id);
        }));
      }
    } catch (e) { /* fall through to the slower way */ }
    return updated;
  }
  function findRoutingUnchangedChip() {
    const root = document.querySelector('#segment-edit-general');
    if (!root) return null;
    const sels = [...root.querySelectorAll('wz-chip-select')].filter((c) => c.querySelectorAll('wz-checkable-chip').length === 3);
    const pick = sels.find((c) => /unchanged/i.test(c.querySelectorAll('wz-checkable-chip')[1].textContent)) ||
      sels.find((c) => /rout/i.test((c.closest('.form-group') || c.parentElement || {}).textContent || ''));
    return pick ? pick.querySelectorAll('wz-checkable-chip')[1] : null;
  }
  async function waitClearedIds(ids) {
    const cleared = new Set();
    for (let i = 0; i < 15 && cleared.size < ids.length; i++) {
      await sleep(100);
      await Promise.all(ids.filter((id) => !cleared.has(id)).map(async (id) => {
        const g = await sdk.DataModel.Segments.getById({ segmentId: id });
        if (g && g.routingRoadType == null) cleared.add(id);
      }));
    }
    return cleared;
  }
  async function clearPlusOneBatchDom(ids) {
    const cleared = new Set();
    if (!ids.length) return cleared;
    await sdk.Editing.setSelection({ selection: { ids, objectType: 'segment' } });
    let chip = null;
    for (let i = 0; i < 25 && !chip; i++) {
      await sleep(100);
      chip = findRoutingUnchangedChip();
    }
    if (chip) {
      chip.click();
      for (const id of await waitClearedIds(ids)) cleared.add(id);
    }
    return cleared;
  }
  async function clearPlusOneDomFallback(ids, shouldStop) {
    const cleared = new Set();
    let left = [...new Set(ids)];
    if (!left.length || (shouldStop && shouldStop())) return cleared;
    if (left.length > 1) {
      for (const id of await clearPlusOneBatchDom(left)) cleared.add(id);
      left = left.filter((id) => !cleared.has(id));
    }
    for (const id of left) {
      if (shouldStop && shouldStop()) break;
      for (const ok of await clearPlusOneBatchDom([id])) cleared.add(ok);
    }
    return cleared;
  }
  async function clearPlusOneBatch(ids, shouldStop) {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Set();
    const cleared = await applyRoutingBatchFast(unique.map((id) => ({ id, value: null })));
    const left = unique.filter((id) => !cleared.has(id));
    if (!left.length || (shouldStop && shouldStop())) return cleared;
    for (const id of await clearPlusOneDomFallback(left, shouldStop)) cleared.add(id);
    return cleared;
  }

  async function applyChecked() {
    const chosen = groups.filter((g) => g.checked && !g.locked);
    if (!chosen.length || applying) return;
    applying = true; epoch++; renderPanel();
    const pressedAt = Date.now();
    ui.applyBtn.classList.add('wsfa-pressed');   // stays pushed in while the fix runs
    let fixed = 0, skipped = 0, failed = 0;
    const allSegs = chosen.flatMap((g) => g.segs.map((s) => ({ g, s })));
    const perms = await Promise.all(allSegs.map(({ s }) => sdk.DataModel.Segments.hasPermissions({ segmentId: s.id }).catch(() => false)));
    const overIds = [], updates = [];
    for (let i = 0; i < allSegs.length; i++) {
      if (!perms[i]) { skipped++; continue; }
      const { g, s } = allSegs[i];
      if (g.over) { overIds.push(s.id); continue; }
      const upd = { segmentId: s.id };
      if (g.fr) { if (s.roadType !== 7) upd.roadType = 7; if (g.needRoute && s.routingRoadType !== 6) upd.routingRoadType = 6; } else upd.roadType = g.exp;
      if (upd.roadType !== undefined) {
        const want = LOCK_BY_TYPE[upd.roadType];
        if (want !== undefined) { const target = Math.min(want, userRank); if ((s.lockRank || 0) !== target) upd.lockRank = target; }
      }
      updates.push(upd);
    }
    if (updates.length) {
      await Promise.all(updates.map(async (upd) => {
        try { await sdk.DataModel.Segments.updateSegment(upd); fixed++; }
        catch (e) { failed++; console.error('[' + SCRIPT_NAME + ']', upd.segmentId, e); }
      }));
    }
    if (overIds.length) {
      const cleared = await clearPlusOneBatch(overIds);
      fixed += cleared.size;
      failed += overIds.length - cleared.size;
    }
    applying = false; epoch++;
    notice = 'Changed ' + fixed + ' segment' + (fixed === 1 ? '' : 's') + (skipped ? ', skipped ' + skipped + ' (locked)' : '') + (failed ? ', ' + failed + ' failed' : '') + '. Review and save in WME.';
    groups = groups.filter((g) => !chosen.includes(g));
    drawLayer();
    setStatus(groups.length ? 'amber' : 'green', groups.length ? groups.length + ' road' + (groups.length === 1 ? '' : 's') + ' still different from TxDOT' : 'No differences from TxDOT in this view.');
    renderPanel();
    const held = Date.now() - pressedAt;
    if (held < 700) await sleep(700 - held);   // keep the pushed-in look long enough to see
    ui.applyBtn.classList.remove('wsfa-pressed');
    ui.panel.classList.remove('wsfa-open'); hoverStop(); // close the panel once the fix is applied
    schedule(1500);
  }
  // WME's map canvas starts at the left edge of the map pane but can be wider than the pane, so the SDK extent then reaches past the pane's
  // right edge (checked with test lines drawn at known extent positions). The extent's width in screen pixels is worked out from the zoom
  // (360 / (256 * 2^zoom) degrees per pixel); whatever it reaches beyond the pane's width is off screen on the right.
  function degPerPx(zoom) { return 1.40625 / Math.pow(2, zoom); }
  function overflowPx(e, zoom) {
    const pane = document.querySelector('#WazeMap') || document.querySelector('#map');
    if (!pane) return 0;
    const r = pane.getBoundingClientRect(), canvasW = (e[2] - e[0]) / degPerPx(zoom);
    return Math.max(0, Math.min(canvasW - (r.right - r.left), canvasW * 0.6));
  }
  function visibleOf(e, zoom) { return [e[0], e[1], e[2] - overflowPx(e, zoom) * degPerPx(zoom), e[3]]; }
  async function goTo(g) {
    try {
      const ids = g.segs.slice(0, 100).map((s) => s.id);
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      g.segs.forEach((s) => s.geometry.coordinates.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
      await sdk.Map.centerMapOnGeometry({ geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] } });
      await sleep(250);
      const e = await sdk.Map.getMapExtent(), c = await sdk.Map.getMapCenter(), z = await sdk.Map.getZoomLevel(), over = overflowPx(e, z);
      if (over >= 20) {   // the map's centre is right of the visible pane's centre: shift so the road sits in the middle of what is on screen
        await sdk.Map.setMapCenter({ lonLat: { lon: c.lon + degPerPx(z) * over / 2, lat: c.lat } });
      }
      await sdk.Editing.setSelection({ selection: { ids, objectType: 'segment' } });
    } catch (e) { console.error('[' + SCRIPT_NAME + ']', e); }
  }

  // ---------- UI ----------
  const CSS = `
    .wsfa-bar{position:fixed;z-index:999990;display:flex;align-items:center;gap:4px;padding:3px 6px 3px 2px;background:#fff;border-radius:10px;box-shadow:0 3px 12px rgba(0,0,0,.35);color:#333;user-select:none;font:13px/1.3 "Rubik","Helvetica Neue",Arial,sans-serif}
    .wsfa-bar.wsfa-hidden{display:none}
    .wsfa-grip{cursor:grab;padding:4px;color:#999;font-size:16px;line-height:1;touch-action:none}
    .wsfa-grip:active{cursor:grabbing}
    .wsfa-status{position:relative;width:34px;height:34px;padding:0;border-radius:50%;border:2px solid #c4c8cc;background:#fff;color:#6b7280;display:flex;align-items:center;justify-content:center;cursor:pointer}
    .wsfa-status.amber{border-color:#f29900;color:#c77700;animation:wsfa-pulse 1.6s ease-out infinite}
    .wsfa-status.red{border-color:#d93025;color:#d93025}
    .wsfa-status.green{border-color:#1e8e3e;color:#1e8e3e}
    .wsfa-status.scanning,.wsfa-fab.scanning{border-color:#5f6c7b;color:#5f6c7b;animation:wsfa-scan 1.2s ease-out infinite}
    .wsfa-badge{position:absolute;top:-6px;right:-6px;min-width:16px;height:16px;padding:0 3px;border-radius:8px;box-sizing:border-box;background:#d93025;color:#fff;font-size:11px;line-height:16px;text-align:center;display:none}
    .wsfa-badge.on{display:block}
    .wsfa-min{border:0;background:transparent;font-size:18px;line-height:1;padding:2px 6px;cursor:pointer;color:#666}
    .wsfa-fab{position:relative;width:40px;height:40px;border-radius:50%;background:#fff;color:#6b7280;box-shadow:0 1px 4px rgba(0,0,0,.3);display:none;align-items:center;justify-content:center;cursor:pointer;margin-top:8px}
    .wsfa-fab.show{display:flex}
    .wsfa-fab.floating{position:fixed;right:12px;top:66%;z-index:999990}
    .wsfa-fab.amber{color:#c77700}
    .wsfa-fab.red{color:#d93025}
    .wsfa-fab.green{color:#1e8e3e}
    .wsfa-panel{position:absolute;top:calc(100% + 6px);left:0;width:340px;display:none;background:#fff;border:1px solid #dadce0;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.35);padding:8px;cursor:default}
    .wsfa-panel.wsfa-open{display:block}
    .wsfa-sweep{margin-top:10px;padding-top:8px;border-top:1px solid #dadce0}
    .wsfa-swhead{font-weight:600;margin-bottom:4px}
    .wsfa-notice{color:#137333;font-weight:600;margin-bottom:4px}
    .wsfa-summary{font-weight:600;margin-bottom:6px}
    .wsfa-list{max-height:42vh;overflow:auto;border-top:1px solid #e3e8ec}
    .wsfa-row{display:flex;gap:6px;align-items:flex-start;padding:5px 2px;border-bottom:1px solid #eef1f3}
    .wsfa-row input{margin-top:3px}
    .wsfa-sw{flex:none;width:6px;align-self:stretch;border-radius:3px;min-height:26px}
    .wsfa-txt{flex:1;min-width:0}
    .wsfa-sub{color:#5f6368;font-size:12px}
    .wsfa-note{color:#8a5b00;font-size:12px}
    .wsfa-row a{color:#0b66c3;cursor:pointer;text-decoration:underline;white-space:nowrap}
    .wsfa-row.wsfa-locked{opacity:.6}
    .wsfa-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .wsfa-actions button{border:1px solid #dadce0;background:#f4f6f8;border-radius:4px;padding:3px 8px;cursor:pointer}
    .wsfa-actions .wsfa-primary{margin-left:auto;background:#1a73e8;border-color:#1a73e8;color:#fff;font-weight:600}
    .wsfa-actions button:disabled{opacity:.5;cursor:default}
    .wsfa-status,.wsfa-min,.wsfa-fab,.wsfa-actions button{transition:box-shadow .08s,transform .08s}
    .wsfa-status:hover,.wsfa-fab:hover{box-shadow:0 2px 6px rgba(0,0,0,.35)}
    .wsfa-min:hover{background:#eef1f3;border-radius:4px}
    .wsfa-actions button:not(:disabled):hover{box-shadow:0 1px 4px rgba(0,0,0,.3)}
    .wsfa-status:active,.wsfa-fab:active,.wsfa-min:active,.wsfa-actions button:not(:disabled):active,.wsfa-actions .wsfa-pressed{box-shadow:inset 0 3px 7px rgba(0,0,0,.6)!important;transform:translateY(1px);filter:brightness(.85)}
    @keyframes wsfa-scan{0%{box-shadow:0 0 0 0 rgba(95,108,123,.55)}100%{box-shadow:0 0 0 9px rgba(95,108,123,0)}}
    @keyframes wsfa-pulse{0%{box-shadow:0 0 0 0 rgba(242,153,0,.5)}70%,100%{box-shadow:0 0 0 7px rgba(242,153,0,0)}}
  `;
  function iconSvg(w) {
    return '<svg viewBox="0 0 24 24" width="' + w + '" height="' + w + '" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 20L9 4" stroke-width="2"/><path d="M20 20L15 4" stroke-width="2"/><path d="M12 6v2M12 11v2M12 16v2" stroke-width="2"/></svg>';
  }
  // Segment length (meters) shown in feet, or miles from 0.1 mi up.
  function fmtLen(m) { const ft = m * 3.28084; return ft >= 528 ? (ft / 5280).toFixed(2) + ' mi' : Math.round(ft) + ' ft'; }
  function setStatus(state, text) { statusState = state; statusText = text; }
  // Grey pulse (like Place Assist) while TxDOT data is checked; the amber pulse is kept for results.
  function setBusy(on) { if (ui.status) { ui.status.classList.toggle('scanning', on); ui.fab.classList.toggle('scanning', on); } }

  function placeBar(left, top) {
    const l = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - 60)), t = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - 50));
    ui.bar.style.left = l + 'px'; ui.bar.style.top = t + 'px';
  }
  function setMinimized(min) {
    const was = minimized;
    minimized = !!min;
    ui.bar.classList.toggle('wsfa-hidden', min); ui.fab.classList.toggle('show', min); store.set('minimized', min);
    if (min) {
      ui.panel.classList.remove('wsfa-open'); hoverStop();
      // Minimized means off: no scanning, no TxDOT requests, no highlights. A scan that is still running is discarded (epoch) and a pending one cancelled.
      clearTimeout(timer); pendingSince = 0; rescan = false; epoch++;
      groups = []; clearLayer(); setBusy(false); statusState = 'idle'; statusText = 'Minimized: scanning is paused.'; renderPanel();
    } else if (was) schedule(50);   // restored: scan the current view right away
  }
  function togglePanel(force) {
    const open = force !== undefined ? force : !ui.panel.classList.contains('wsfa-open');
    ui.panel.classList.toggle('wsfa-open', open);
    if (open) schedule(50); else hoverStop();
  }

  function renderPanel() {
    if (!ui.bar) return;
    hoverStop(); // the rows are rebuilt below
    const n = groups.reduce((k, g) => k + g.segs.length, 0); // badge counts segments that need updating
    ['amber', 'red', 'green'].forEach((c) => { ui.status.classList.toggle(c, statusState === c); ui.fab.classList.toggle(c, statusState === c); });
    [ui.badge, ui.fabBadge].forEach((b) => { b.textContent = n > 999 ? '999+' : String(n); b.classList.toggle('on', n > 0); });
    ui.status.title = statusText || SCRIPT_NAME;
    ui.notice.textContent = notice; ui.notice.style.display = notice ? 'block' : 'none';
    ui.summary.textContent = applying ? 'Applying changes...' : statusText;
    ui.list.textContent = '';
    groups.forEach((g) => {
      const row = el('div', 'wsfa-row' + (g.locked ? ' wsfa-locked' : ''));
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = g.checked; cb.disabled = g.locked || applying;
      cb.addEventListener('change', () => { g.checked = cb.checked; updateApplyBtn(); });
      const sw = el('span', 'wsfa-sw'); sw.style.background = g.over ? OVER_COLOR : g.fr ? FR_COLOR : (TYPE_COLOR[g.exp] || '#ff0000');
      const txt = el('div', 'wsfa-txt');
      txt.appendChild(el('div', '', (g.name || '(no name)') + (g.route.trim() ? '  ·  ' + g.route.trim() : '')));
      const what = g.over ? 'Routing +1 not called for here (set back to Unchanged)' : g.fr ? 'Frontage: ' + (g.needType ? TYPE_NAME[g.cur] + ' → Minor Hwy' : 'Minor Hwy') + (g.needRoute ? ', routing +1' : '') : TYPE_NAME[g.cur] + ' → ' + TYPE_NAME[g.exp] + (g.div ? ' (divided hwy)' : '');
      txt.appendChild(el('div', 'wsfa-sub', what + '  ·  ' + g.segs.length + ' seg' + (g.segs.length === 1 ? '' : 's') + '  ·  ' + fmtLen(g.length)));
      if (g.locked) txt.appendChild(el('div', 'wsfa-note', 'Locked above your rank'));
      row.addEventListener('mouseenter', () => hoverStart(g)); row.addEventListener('mouseleave', hoverStop);
      const go = el('a', '', 'Go'); go.addEventListener('click', () => goTo(g));
      row.append(cb, sw, txt, go); ui.list.appendChild(row);
    });
    updateApplyBtn();
  }
  function updateApplyBtn() {
    if (sweep.review) sweepRender();
    const c = groups.filter((g) => g.checked && !g.locked).reduce((k, g) => k + g.segs.length, 0);
    ui.applyBtn.textContent = applying ? 'Fixing…' : 'Fix checked (' + c + ')';
    ui.applyBtn.disabled = !c || applying;
  }

  function buildUi() {
    const style = el('style'); style.id = 'wsfa-style'; style.textContent = CSS; document.head.appendChild(style);
    ui.bar = el('div', 'wsfa-bar');
    ui.grip = el('span', 'wsfa-grip', '⋮'); ui.grip.title = 'Drag to move';
    ui.status = el('button', 'wsfa-status'); ui.status.type = 'button'; ui.status.innerHTML = iconSvg(20); // static markup only
    ui.badge = el('span', 'wsfa-badge'); ui.status.appendChild(ui.badge);
    ui.minBtn = el('button', 'wsfa-min', '−'); ui.minBtn.type = 'button'; ui.minBtn.title = 'Minimize to an icon in the stack of buttons on the right of the map';
    ui.panel = el('div', 'wsfa-panel'); ui.notice = el('div', 'wsfa-notice'); ui.summary = el('div', 'wsfa-summary'); ui.list = el('div', 'wsfa-list');
    const actions = el('div', 'wsfa-actions');
    const allBtn = el('button', '', 'All'), noneBtn = el('button', '', 'None'), rescanBtn = el('button', '', 'Rescan');
    ui.applyBtn = el('button', 'wsfa-primary', 'Fix checked (0)');
    [allBtn, noneBtn, rescanBtn, ui.applyBtn].forEach((b) => { b.type = 'button'; });
    allBtn.addEventListener('click', () => { groups.forEach((g) => { if (!g.locked) g.checked = true; }); renderPanel(); });
    noneBtn.addEventListener('click', () => { groups.forEach((g) => { g.checked = false; }); renderPanel(); });
    rescanBtn.addEventListener('click', () => { txCache.length = 0; wideCache.clear(); notice = ''; schedule(10); });
    ui.applyBtn.addEventListener('click', applyChecked);
    actions.append(allBtn, noneBtn, rescanBtn, ui.applyBtn);
    const swBox = el('div', 'wsfa-sweep'), swHead = el('div', 'wsfa-swhead', 'Area sweep (remove extra +1, add missing +1)');
    ui.swText = el('div', 'wsfa-sub');
    const swActs = el('div', 'wsfa-actions');
    ui.swStart = el('button', '', 'Start sweep'); ui.swClear = el('button', 'wsfa-primary', 'Review next spot'); ui.swSkip = el('button', '', 'Skip'); ui.swReset = el('button', '', 'Reset');
    [ui.swStart, ui.swClear, ui.swSkip, ui.swReset].forEach((b) => { b.type = 'button'; });
    const swAutoL = el('label', 'wsfa-sub'); ui.swAuto = el('input'); ui.swAuto.type = 'checkbox'; ui.swAuto.checked = !!store.get('swAuto', false);
    ui.swAuto.addEventListener('change', () => {
      store.set('swAuto', ui.swAuto.checked);
      if (ui.swAuto.checked && sweep.review) {
        sweep.review = null;
        sweep.text = '';
        sdk.Map.setLayerVisibility({ layerName: LAYER_NAME, visibility: store.get('layer', true) });
      }
      sweepRender();
    });
    swAutoL.append(ui.swAuto, document.createTextNode(' Fix automatically without preview (saves every ' + AUTO_BATCH + ')'));
    ui.swStart.addEventListener('click', () => { if (sweep.running) { sweep.stop = true; sweepSay('Pausing…'); } else sweepRun(); });
    ui.swClear.addEventListener('click', () => {
      if (sweep.clearing) sweep.stop = true;
      else if (sweep.review) sweepApprove();
      else if (ui.swAuto.checked) sweepClear();
      else sweepReview();
    });
    ui.swSkip.addEventListener('click', sweepSkip);
    ui.swReset.addEventListener('click', () => { sweep.review = null; sweep.passed = 0; sweep.cells = []; sweep.idx = 0; sweep.found = new Map(); sweep.add = new Map(); sweep.skipped = 0; sweep.failed = 0; sweep.cleared = 0; sweep.added = 0; sweep.text = ''; store.set('sweep', null); sweepRender(); });
    swActs.append(ui.swStart, ui.swReset, ui.swSkip, ui.swClear);
    const histBox = el('div', 'wsfa-sweep');
    const histRow = el('div', 'wsfa-actions');
    const histLbl = el('span', 'wsfa-sub', 'Days:');
    histLbl.style.margin = '0';
    ui.histDays = el('input'); ui.histDays.type = 'number'; ui.histDays.min = '1'; ui.histDays.max = '365'; ui.histDays.value = String(store.get('histDays', 30));
    ui.histDays.style.cssText = 'width:56px;padding:3px 6px;border:1px solid #dadce0;border-radius:6px;font-size:12px;';
    ui.histDays.addEventListener('change', () => store.set('histDays', Math.max(1, Math.min(365, parseInt(ui.histDays.value, 10) || 30))));
    ui.histBtn = el('button', '', 'Count my FC edits'); ui.histBtn.type = 'button';
    ui.histBtn.addEventListener('click', () => { if (histRun.running) { histRun.stop = true; ui.histText.textContent = 'Stopping…'; } else countMyFcEdits(); });
    ui.histText = el('div', 'wsfa-sub', 'Counts segments you updated for FC (+1 or road type) in your Texas sweep area.');
    histRow.append(histLbl, ui.histDays, ui.histBtn);
    histBox.append(histRow, ui.histText);
    swBox.append(swHead, ui.swText, swAutoL, swActs);
    ui.panel.append(ui.notice, ui.summary, ui.list, actions, swBox, histBox);
    sweepLoad(); sweepRender();
    ui.bar.append(ui.grip, ui.status, ui.minBtn, ui.panel);
    document.body.appendChild(ui.bar);

    ui.fab = el('div', 'wsfa-fab'); ui.fab.setAttribute('role', 'button'); ui.fab.title = SCRIPT_NAME; ui.fab.innerHTML = iconSvg(22); // static markup only
    ui.fabBadge = el('span', 'wsfa-badge'); ui.fab.appendChild(ui.fabBadge);
    const ensureFab = () => {
      const stack = document.querySelector('.overlay-buttons-container.top');
      if (stack) {
        if (ui.fab.parentElement !== stack) { ui.fab.classList.remove('floating'); stack.appendChild(ui.fab); }
      } else if (!ui.fab.isConnected) {
        ui.fab.classList.add('floating'); document.body.appendChild(ui.fab);
      }
    };
    ensureFab();
    new MutationObserver(() => { if (!ui.fab.isConnected || (ui.fab.classList.contains('floating') && document.querySelector('.overlay-buttons-container.top'))) ensureFab(); })
      .observe(document.body, { childList: true, subtree: true });

    const pos = store.get('pos', { left: Math.max(0, window.innerWidth - 420), top: 46 });
    placeBar(pos.left, pos.top);
    setMinimized(!!store.get('minimized', false));
    ui.status.addEventListener('click', () => togglePanel());
    ui.minBtn.addEventListener('click', () => setMinimized(true));
    ui.fab.addEventListener('click', () => { setMinimized(false); togglePanel(true); });
    let drag = null;
    ui.grip.addEventListener('pointerdown', (e) => { drag = { dx: e.clientX - ui.bar.offsetLeft, dy: e.clientY - ui.bar.offsetTop }; ui.grip.setPointerCapture(e.pointerId); });
    ui.grip.addEventListener('pointermove', (e) => { if (drag) placeBar(e.clientX - drag.dx, e.clientY - drag.dy); });
    ui.grip.addEventListener('pointerup', () => { if (drag) { drag = null; store.set('pos', { left: ui.bar.offsetLeft, top: ui.bar.offsetTop }); } });
    setStatus('idle', 'Zoom to level ' + MIN_ZOOM + ' or closer to compare with TxDOT.');
    renderPanel();
  }


  // ---------- area sweep ----------
  // Walks your whole edit area without moving the map: WME's own data feed gives each map box with its segments and routing flags, the same
  // check as the live scan runs on it, and every +1 the rule does not call for is collected. Clearing then visits them, a batch at a time.
  const SW_CELL_W = 0.04, SW_CELL_H = 0.03, SW_MARGIN = 0.006, WIDE_MARGINS = [0.03, 0.08], SW_CONC = 6, SWEEP_ZOOM = 14, AUTO_BATCH = 150;   // WME loads every road type the +1 rule uses at 14, and each stop covers four times the area of 15
  const sweep = { areas: [], running: false, stop: false, clearing: false, cells: [], idx: 0, found: new Map(), add: new Map(), added: 0, review: null, auto: false, ready: 0, note: '', passed: 0, skipped: 0, failed: 0, cleared: 0, text: '', suspend: false };
  // The sweep covers the signed-in editor's own area (sweep.areas, smallest first). WME only hands scripts the part of that area that is on
  // screen, so the full outlines come from the map data feed, which returns every managed area that touches a box, whole.
  const AREA_PROBES = [[-98.49, 29.42], [-95.37, 29.76], [-96.8, 32.78], [-97.74, 30.27], [-101.85, 33.58], [-101.83, 35.2], [-106.44, 31.77], [-97.4, 27.8],
    [-98.23, 26.2], [-95.3, 32.35], [-102.08, 32.0], [-99.49, 27.53], [-94.1, 30.08], [-100.9, 29.36], [-103.5, 30.3], [-99.73, 32.45]];
  const DRIVE_HALF = 0.5;   // degrees around the map centre that are swept for an editor with no managed area
  const TEXAS_BOX = [[[-106.7, 25.8], [-93.5, 25.8], [-93.5, 36.6], [-106.7, 36.6], [-106.7, 25.8]]];
  const polysOf = (g) => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  function inPoly(rings, x, y) {   // even-odd over all rings, so holes are left out
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  const areaOf = (x, y) => sweep.areas.findIndex((a) => a.polys.some((rings) => inPoly(rings, x, y)));
  const polySize = (rings) => Math.abs(rings[0].reduce((s, p, i, r) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  async function areaFeed(x, y, half) {
    const bbox = [x - half, y - half, x + half, y + half].map((v) => v.toFixed(4)).join(',');
    const res = await fetch(location.origin + '/Descartes/app/Features?language=en&managedAreas=true&userAreas=true&bbox=' + bbox, { credentials: 'include' });
    if (!res.ok) throw new Error('could not read your editable area (HTTP ' + res.status + ')');
    return res.json();
  }
  async function driveTileFeed(bb) {
    const url = location.origin + '/Descartes/app/Features?language=en&editableAreas=true&roadTypes=3&bbox=' + bb.map((v) => v.toFixed(4)).join(',');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { credentials: 'include' });
        if (res.ok) return await res.json();
      } catch (e) { /* retry */ }
      await sleep(400);
    }
    return null;
  }
  // Managed areas first (smallest first, so home turf is done before a statewide area), followed by your drive areas in Texas.
  // A country manager without a managed area gets all of Texas.
  const inTexasBox = (rings) => rings[0] && rings[0].some(([x, y]) => x >= TEXAS_BOX[0][0][0] && x <= TEXAS_BOX[0][2][0] && y >= TEXAS_BOX[0][0][1] && y <= TEXAS_BOX[0][2][1]);
  async function sweepFindAreas(center) {
    const info = await sdk.State.getUserInfo();
    const want = new Set(((info && info.managedAreas) || []).map((a) => String(a.id)));
    const found = new Map();
    if (want.size) {
      for (const [x, y] of [[center.lon, center.lat], ...AREA_PROBES]) {
        const j = await areaFeed(x, y, 0.02);
        for (const a of (j.managedAreas && j.managedAreas.objects) || []) {
          if (want.has(String(a.id))) found.set(String(a.id), { name: a.name, polys: polysOf(a.geometry) });
        }
        if (found.size === want.size) break;
      }
    }
    let areas = [...found.values()].filter((a) => a.polys.length).sort((a, b) => a.polys.reduce((s, r) => s + polySize(r), 0) - b.polys.reduce((s, r) => s + polySize(r), 0));
    if (!areas.length && info && info.isCountryManager) areas = [{ name: 'all of Texas', polys: [TEXAS_BOX] }];
    if (!(areas.length === 1 && areas[0].name === 'all of Texas')) {
      const tx0 = TEXAS_BOX[0][0][0], ty0 = TEXAS_BOX[0][0][1], tx1 = TEXAS_BOX[0][2][0], ty1 = TEXAS_BOX[0][2][1];
      const tiles = new Map(), step = DRIVE_HALF;
      for (const ea of (info && info.editableAreas) || []) {
        if (ea.type !== 'drive' || !ea.geometry || !ea.geometry.coordinates || !ea.geometry.coordinates[0]) continue;
        let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
        for (const [x, y] of ea.geometry.coordinates[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        const bx0 = Math.max(x0, tx0), by0 = Math.max(y0, ty0), bx1 = Math.min(x1, tx1), by1 = Math.min(y1, ty1);
        if (bx0 >= bx1 || by0 >= by1) continue;
        for (let ix = Math.floor(bx0 / step); ix <= Math.floor((bx1 - 1e-9) / step); ix++) {
          for (let iy = Math.floor(by0 / step); iy <= Math.floor((by1 - 1e-9) / step); iy++) {
            const k = ix + ',' + iy;
            if (!tiles.has(k)) tiles.set(k, [Math.max(tx0, ix * step), Math.max(ty0, iy * step), Math.min(tx1, (ix + 1) * step), Math.min(ty1, (iy + 1) * step)]);
          }
        }
      }
      const queue = [...tiles.values()], drivePolys = [];
      await Promise.all(Array.from({ length: Math.min(4, queue.length || 1) }, async () => {
        while (queue.length) {
          const j = await driveTileFeed(queue.shift());
          for (const a of (j && j.userAreas && j.userAreas.objects) || []) {
            if (String(a.id || '').endsWith('-managed')) continue;
            for (const rings of polysOf(a.geometry)) if (inTexasBox(rings)) drivePolys.push(rings);
          }
        }
      }));
      if (!drivePolys.length && !areas.length) {
        const j = await areaFeed(center.lon, center.lat, DRIVE_HALF);
        for (const a of (j.userAreas && j.userAreas.objects) || []) {
          for (const rings of polysOf(a.geometry)) if (inTexasBox(rings)) drivePolys.push(rings);
        }
      }
      if (drivePolys.length) areas.push({ name: 'your drive area(s) in Texas', polys: drivePolys });
    }
    if (!areas.length) throw new Error('no editable area found for you here. Move the map into your area and press Start sweep again.');
    return areas;
  }
  function sweepSave() { store.set('sweep', { areas: sweep.areas, cells: sweep.cells, idx: sweep.idx, found: [...sweep.found].map(([id, v]) => [id, v.x, v.y]), add: [...sweep.add].map(([id, v]) => [id, v.x, v.y]), skipped: sweep.skipped, passed: sweep.passed, failed: sweep.failed, cleared: sweep.cleared, added: sweep.added }); }
  function sweepLoad() {
    const v = store.get('sweep', null);
    if (!v || !Array.isArray(v.cells)) return;
    sweep.areas = v.areas || []; sweep.cells = v.cells; sweep.idx = v.idx || 0; sweep.skipped = v.skipped || 0; sweep.passed = v.passed || 0; sweep.failed = v.failed || 0; sweep.cleared = v.cleared || 0; sweep.added = v.added || 0;
    sweep.found = new Map((v.found || []).map((f) => [f[0], { x: f[1], y: f[2] }]));
    sweep.add = new Map((v.add || []).map((f) => [f[0], { x: f[1], y: f[2] }]));
  }
  function sweepText() {
    if (sweep.text) return sweep.text;
    if (!sweep.cells.length) return 'Not started. A sweep reads your own editable area in Texas, managed areas first (a long job, you can pause it and carry on later).';
    return (sweep.areas.length ? sweep.areas.map((a) => a.name).join(', then ') + '  ·  ' : '') + 'Map boxes ' + sweep.idx + ' of ' + sweep.cells.length + '  ·  extra +1: ' + sweep.found.size + '  ·  missing +1: ' + sweep.add.size + (sweep.cleared ? '  ·  removed: ' + sweep.cleared : '') + (sweep.added ? '  ·  added: ' + sweep.added : '') + (sweep.failed ? '  ·  failed boxes: ' + sweep.failed : '');
  }
  const sweepTodo = () => new Map([...sweep.found, ...sweep.add]);
  const todoSize = () => sweep.found.size + sweep.add.size;
  const sweepDelete = (id) => { const a = sweep.found.delete(id), b = sweep.add.delete(id); return a || b; };
  // The rows the area sweep may fix on its own: extra +1 to remove, and frontage that is already Minor Hwy and only lacks +1.
  const isSweepRow = (g) => !g.locked && (g.over || (g.fr && g.needRoute && !g.needType));
  // Removes or adds +1 on these segments. Returns the ids that were changed.
  async function sweepFix(ids, adds, shouldStop) {
    const unique = [...new Set(ids)];
    const w = window.W;
    let allowed;
    if (w && w.model && w.model.segments) {
      allowed = [];
      for (const id of unique) {
        const sg = w.model.segments.getObjectById(id);
        if (!sg) continue;
        if (typeof sg.arePropertiesEditable === 'function') { if (sg.arePropertiesEditable()) allowed.push(id); }
        else if (await sdk.DataModel.Segments.hasPermissions({ segmentId: id }).catch(() => false)) allowed.push(id);
      }
    } else {
      const perms = await Promise.all(unique.map((id) =>
        sdk.DataModel.Segments.hasPermissions({ segmentId: id }).catch((e) => { console.error('[' + SCRIPT_NAME + ']', id, e); return false; })
      ));
      allowed = unique.filter((_, i) => perms[i]);   // never touch a segment you cannot edit
    }
    const remIds = allowed.filter((id) => !adds.has(id)), toAdd = allowed.filter((id) => adds.has(id));
    if (shouldStop && shouldStop()) return new Set();
    // Until 5 Jan 2027, both removals (null) and additions (6) go in one MultiAction; after that, removals fall back to DOM and additions use parallel SDK updates.
    const entries = remIds.map((id) => ({ id, value: null })).concat(toAdd.map((id) => ({ id, value: 6 })));
    const done = await applyRoutingBatchFast(entries);
    if (shouldStop && shouldStop()) return done;
    const remLeft = remIds.filter((id) => !done.has(id));
    const addLeft = toAdd.filter((id) => !done.has(id));
    if (remLeft.length) for (const id of await clearPlusOneDomFallback(remLeft, shouldStop)) done.add(id);
    if (addLeft.length && !(shouldStop && shouldStop())) {
      await Promise.all(addLeft.map(async (id) => {
        try { await sdk.DataModel.Segments.updateSegment({ segmentId: id, routingRoadType: 6 }); done.add(id); }
        catch (e) { console.error('[' + SCRIPT_NAME + ']', id, e); }
      }));
    }
    return done;
  }
  function sweepCount(id) { if (sweep.add.has(id)) sweep.added++; else sweep.cleared++; sweepDelete(id); }
  function sweepRender() {
    if (!ui.swText) return;
    ui.swText.textContent = sweepText();
    ui.swStart.textContent = sweep.running ? 'Pause' : sweep.idx > 0 && sweep.idx < sweep.cells.length ? 'Resume sweep' : 'Start sweep';
    ui.swStart.disabled = sweep.clearing;
    const left = todoSize(), rv = sweep.review;
    ui.swClear.textContent = sweep.clearing ? (sweep.auto ? 'Pause' : 'Stop') : rv ? 'Fix these (' + reviewIds().length + ')' : ui.swAuto.checked ? 'Auto-fix ' + left : 'Review next spot (' + left + ' left)';
    ui.swClear.disabled = sweep.running || (!sweep.clearing && !rv && !left);
    ui.swSkip.style.display = rv && !sweep.clearing ? '' : 'none';
    ui.swReset.disabled = sweep.running || sweep.clearing;
  }
  function sweepSay(t) { sweep.text = t; sweepRender(); }
  // Map boxes that hold a frontage road: every TxDOT frontage roadbed in your area, bucketed into boxes. Boxes are ordered by area (managed
  // areas, smallest first), then by distance from where the map was when the sweep started.
  async function sweepBuildCells(center) {
    let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
    for (const a of sweep.areas) for (const rings of a.polys) for (const [x, y] of rings[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(x0, TEXAS_BOX[0][0][0]); y0 = Math.max(y0, TEXAS_BOX[0][0][1]); x1 = Math.min(x1, TEXAS_BOX[0][2][0]); y1 = Math.min(y1, TEXAS_BOX[0][2][1]);
    if (x0 >= x1 || y0 >= y1) throw new Error('your area is not in Texas. This script only has Texas data.');
    const keys = new Map();   // box -> index of the first area it belongs to
    let offset = 0;
    for (let page = 0; page < 12; page++) {
      const p = new URLSearchParams({
        f: 'json', where: "RDBD_TYPE LIKE 'A%' OR RDBD_TYPE LIKE 'X%'", geometry: [x0, y0, x1, y1].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326',
        spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID', returnGeometry: 'true', maxAllowableOffset: '0.0003', geometryPrecision: '5',
        resultOffset: String(offset), resultRecordCount: '1000', orderByFields: 'OBJECTID',
      });
      const res = await fetch(TX_URL + '?' + p.toString());
      if (!res.ok) throw new Error('TxDOT service HTTP ' + res.status);
      const j = await res.json();
      if (j.error) throw new Error('TxDOT service: ' + (j.error.message || 'error'));
      const f = j.features || [];
      for (const ft of f) for (const path of ft.geometry.paths) {
        for (let i = 0; i < path.length; i++) {
          const a = path[i], b = path[i + 1] || a, n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 0.01));
          for (let k = 0; k < n; k++) {
            const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n;
            const n2 = areaOf(x, y), key = Math.floor(x / SW_CELL_W) + ',' + Math.floor(y / SW_CELL_H);
            if (n2 >= 0 && !(keys.get(key) <= n2)) keys.set(key, n2);
          }
        }
      }
      if (!j.exceededTransferLimit) break;
      offset += f.length;
    }
    const kx = Math.cos(center.lat * Math.PI / 180);
    return [...keys].map(([k, pri]) => {
      const [ix, iy] = k.split(',').map(Number), x = +(ix * SW_CELL_W).toFixed(4), y = +(iy * SW_CELL_H).toFixed(4);
      return { pri, d: Math.hypot((x - center.lon) * kx, y - center.lat), cell: [x, y] };
    }).sort((a, b) => a.pri - b.pri || a.d - b.d).map((c) => c.cell);
  }
  async function sweepFeatures(bb, roadTypes) {
    const url = location.origin + '/Descartes/app/Features?language=en&mapComments=false&problemFilter=0&roadTypes=' + (roadTypes || '1,2,3,4,6,7,8,17,20,22') + '&bbox=' + bb.map((v) => v.toFixed(5)).join(',');
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 90000);
      try {
        const res = await fetch(url, { credentials: 'include', signal: ctl.signal });
        if (res.ok) return await res.json();
      } catch (e) { /* retry */ } finally { clearTimeout(t); }
      await sleep(1500);
    }
    return null;
  }
  const midOf = (sg) => sg.geometry.coordinates[Math.floor(sg.geometry.coordinates.length / 2)];
  const inBox = (p, b) => p[0] >= b[0] && p[0] < b[2] && p[1] >= b[1] && p[1] < b[3];
  const grow = (b, m) => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  // Reads one box from WME's data feed (saved data) and runs the check on it. null if the box could not be read.
  async function analyzeBox(bb) {
    const j = await sweepFeatures(bb);
    if (!j || !j.segments || !j.segments.objects) return null;
    const names = new Map(((j.streets && j.streets.objects) || []).map((s) => [s.id, s.name || '']));
    const all = j.segments.objects.map((o) => ({
      id: o.id, roadType: o.roadType, routingRoadType: o.routingRoadType, lockRank: o.lockRank, fromNodeId: o.fromNodeID, toNodeId: o.toNodeID,
      isAtoB: !!o.fwdDirection, isBtoA: !!o.revDirection, geometry: o.geometry, length: o.length, primaryStreetId: o.primaryStreetID,
      alternateStreetIds: (o.streetIDs || []).filter((i) => i !== o.primaryStreetID),
    })).filter((s) => s.geometry && s.geometry.coordinates && s.geometry.coordinates.length > 1);
    const nameOf = async (sg) => names.get(sg.primaryStreetId) || (sg.alternateStreetIds || []).map((i) => names.get(i)).find(Boolean) || '';
    const data = await loadTx(bb);
    if (data.truncated) return null;
    return analyzeSegments(all, data, nameOf, { loaded: bb, frOnly: true });
  }
  // Settles segments whose frontage run leaves the loaded map, by reading wider and wider around them (about 3 km, then 8 km). A ramp or
  // Major Hwy found that way counts; whatever is still open afterwards is left as it is.
  const wideCache = new Map();   // segment id -> { ts, v: 'plus' | 'sure' | 'open' }
  async function resolveOpen(segs) {
    const known = { plus: new Set(), sure: new Set() }, cells = new Map();
    for (const sg of segs) {
      const c = wideCache.get(sg.id);
      if (c && Date.now() - c.ts < CACHE_MS) { if (known[c.v]) known[c.v].add(sg.id); continue; }
      const m = midOf(sg), ix = Math.floor(m[0] / SW_CELL_W), iy = Math.floor(m[1] / SW_CELL_H), k = ix + ',' + iy;
      let cell = cells.get(k);
      if (!cell) { cell = { bb: [ix * SW_CELL_W, iy * SW_CELL_H, (ix + 1) * SW_CELL_W, (iy + 1) * SW_CELL_H], ids: new Set() }; cells.set(k, cell); }
      cell.ids.add(sg.id);
    }
    const queue = [...cells.values()];
    const one = async (cell) => {
      let read = true;
      for (const margin of WIDE_MARGINS) {
        const r = await analyzeBox(grow(cell.bb, margin));
        if (!r) { read = false; break; }
        const judged = new Set(r.frHits.map((h) => h.seg.id));
        for (const id of cell.ids) {
          if (!judged.has(id) || (!r.plus.has(id) && r.unsure.has(id))) continue;
          const v = r.plus.has(id) ? 'plus' : 'sure';
          known[v].add(id); wideCache.set(id, { ts: Date.now(), v }); cell.ids.delete(id);
        }
        if (!cell.ids.size) break;
      }
      if (read) for (const id of cell.ids) wideCache.set(id, { ts: Date.now(), v: 'open' });
    };
    await Promise.all(Array.from({ length: SW_CONC }, async () => { while (queue.length) await one(queue.shift()); }));
    return known;
  }
  async function sweepCell(cell) {
    const [cx, cy] = cell, box = [cx, cy, cx + SW_CELL_W, cy + SW_CELL_H];
    const r = await analyzeBox(grow(box, SW_MARGIN));
    if (!r) return false;
    const mine = r.frHits.map((h) => h.seg).filter((sg) => inBox(midOf(sg), box));   // judged only in the box the segment lies in
    const open = mine.filter((sg) => r.unsure.has(sg.id));
    const known = open.length ? await resolveOpen(open) : { plus: new Set(), sure: new Set() };
    for (const sg of mine) {
      if (sg.roadType !== 7) continue;
      const plus = r.plus.has(sg.id) || known.plus.has(sg.id), unsure = !plus && r.unsure.has(sg.id) && !known.sure.has(sg.id);
      const [x, y] = midOf(sg);
      if (sweep.areas.length && areaOf(x, y) < 0) continue;   // outside your area
      if (plus && sg.routingRoadType !== 6) sweep.add.set(sg.id, { x, y });
      else if (!plus && !unsure && sg.routingRoadType != null) sweep.found.set(sg.id, { x, y });
    }
    return true;
  }
  async function sweepRun() {
    if (sweep.running || sweep.clearing) return;
    sweep.running = true; sweep.stop = false;
    try {
      if (!sweep.cells.length || sweep.idx >= sweep.cells.length) {
        const center = await sdk.Map.getMapCenter();
        sweepSay('Reading your editable area…');
        sweep.areas = await sweepFindAreas(center);
        sweepSay('Finding the map boxes with frontage roads…');
        sweep.cells = await sweepBuildCells(center); sweep.idx = 0; sweep.found = new Map(); sweep.add = new Map(); sweep.failed = 0; sweep.skipped = 0; sweep.passed = 0; sweep.cleared = 0; sweep.added = 0; sweep.review = null;
      }
      sweep.text = '';
      let next = sweep.idx;
      const worker = async () => {
        while (!sweep.stop && next < sweep.cells.length) {
          const i = next++;
          let ok = false;
          try { ok = await sweepCell(sweep.cells[i]); } catch (e) { console.error('[' + SCRIPT_NAME + '] sweep box', i, e); }
          if (!ok) sweep.failed++;
          sweep.idx = Math.max(sweep.idx, i + 1);
          sweepRender();
          if (i % 5 === 0) sweepSave();
        }
      };
      await Promise.all(Array.from({ length: SW_CONC }, worker));
      // when paused, boxes in flight have finished; a box a worker took but a pause skipped past is simply redone on resume
      if (sweep.stop) sweep.idx = Math.min(sweep.idx, next);
      sweepSave();
      sweepSay(sweep.stop ? '' : 'Sweep done: ' + sweep.found.size + ' segments with +1 the rule does not call for, ' + sweep.add.size + ' missing +1' + (sweep.failed ? ' (' + sweep.failed + ' boxes failed, run the sweep again to retry them)' : '') + '.');
    } catch (e) { console.error('[' + SCRIPT_NAME + ']', e); sweepSay('Sweep stopped: ' + (e && e.message ? e.message : e)); }
    sweep.running = false; sweepRender();
    if (!sweep.stop && ui.swAuto && ui.swAuto.checked && todoSize()) sweepClear();
  }
  async function sweepScanNow() {
    for (let i = 0; i < 100 && scanning; i++) await sleep(100);
    await scan();
    for (let i = 0; i < 150 && scanning; i++) await sleep(100);
  }
  // Sets the zoom and returns the next spot: a map view's worth of listed segments.
  // In auto-fix mode, prefers segments already inside the current extent (avoiding a pan/wait), or otherwise the nearest cluster.
  async function sweepNextSpot(auto) {
    const list = sweepTodo(), zoom = SWEEP_ZOOM;
    if (!list.size) return null;
    if ((await sdk.Map.getZoomLevel()) !== zoom) await sdk.Map.setZoomLevel({ zoomLevel: zoom });
    const e = await sdk.Map.getMapExtent();
    if (auto) {
      const padX = (e[2] - e[0]) * 0.05, padY = (e[3] - e[1]) * 0.05;
      const inIds = [];
      for (const [id, v] of list) {
        if (v.x >= e[0] + padX && v.x <= e[2] - padX && v.y >= e[1] + padY && v.y <= e[3] - padY) inIds.push(id);
      }
      if (inIds.length) return { ids: inIds, x: (e[0] + e[2]) / 2, y: (e[1] + e[3]) / 2, ext: e, inView: true };
    }
    const hw = Math.max(0.005, (e[2] - e[0] - (auto ? 0 : overflowPx(e, zoom) * degPerPx(zoom))) * (auto ? 0.42 : 0.35));
    const hh = Math.max(0.004, (e[3] - e[1]) * (auto ? 0.42 : 0.35));
    let first = list.values().next().value;
    if (auto) {
      const cx = (e[0] + e[2]) / 2, cy = (e[1] + e[3]) / 2, kx = Math.cos(cy * Math.PI / 180);
      let bestD = Infinity;
      for (const v of list.values()) {
        const d = Math.hypot((v.x - cx) * kx, v.y - cy);
        if (d < bestD) { bestD = d; first = v; }
      }
    }
    const ids = []; let x0 = first.x, x1 = first.x, y0 = first.y, y1 = first.y;
    for (const [id, v] of list) {
      if (Math.abs(v.x - first.x) > hw || Math.abs(v.y - first.y) > hh) continue;
      ids.push(id); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    return { ids, x: (x0 + x1) / 2, y: (y0 + y1) / 2, ext: e, inView: false };
  }
  const OL_HALF = 20037508.342789244;
  function wSegmentsFast() {
    const w = window.W;
    if (!w || !w.model || !w.model.segments || !w.model.segments.objects) return null;
    const raw = w.model.segments.getObjectArray(), out = [];
    for (const s of raw) {
      const a = s && s.attributes;
      if (!a) continue;
      let g = a.geoJSONGeometry;
      if (!g || !g.coordinates || g.coordinates.length < 2) {
        const ol = typeof s.getOLGeometry === 'function' ? s.getOLGeometry() : null;
        const pts = ol && ol.components;
        if (!pts || pts.length < 2) continue;
        const coords = [];
        for (const p of pts) {
          coords.push([(p.x / OL_HALF) * 180, (Math.atan(Math.exp((p.y / OL_HALF) * Math.PI)) * 360 / Math.PI) - 90]);
        }
        g = { type: 'LineString', coordinates: coords };
      }
      out.push({
        id: a.id, roadType: a.roadType, routingRoadType: a.routingRoadType, lockRank: a.lockRank,
        fromNodeId: a.fromNodeID, toNodeId: a.toNodeID, isTwoWay: !!(a.fwdDirection && a.revDirection),
        isAtoB: !!a.fwdDirection, isBtoA: !!a.revDirection, geometry: g, length: a.length,
        primaryStreetId: a.primaryStreetID, alternateStreetIds: (a.streetIDs || []).filter((i) => i !== a.primaryStreetID),
      });
    }
    return out;
  }
  function wSegNameFast(seg) {
    const st = window.W && window.W.model && window.W.model.streets;
    if (!st) return segName(seg);
    const get = (id) => { if (id == null) return ''; const o = st.getObjectById(id); return (o && o.attributes && o.attributes.name) || ''; };
    let n = get(seg.primaryStreetId);
    if (!n) for (const id of seg.alternateStreetIds || []) { n = get(id); if (n) break; }
    return n;
  }
  // Waits until the spot's segments are loaded and the loaded count has stopped changing, so the scan never runs on a half-loaded map.
  // A few segments may no longer exist, so missing segments are accepted after a quiet spell.
  async function sweepWaitLoaded(ids) {
    const t0 = performance.now(), wSegs = window.W && window.W.model && window.W.model.segments;
    let last = -1, since = t0;
    while (!sweep.stop) {
      await sleep(120);
      const now = performance.now();
      if (wSegs && wSegs.objects) {
        const count = Object.keys(wSegs.objects).length;
        if (count !== last) { last = count; since = now; }
        else if (now - since >= 250 && now - t0 >= 300) {
          let got = 0;
          for (const id of ids) if (wSegs.getObjectById(id)) got++;
          if (got === ids.length) return true;
          if (got >= ids.length * 0.9 && now - since >= 1800 && now - t0 >= 3000) return true;
          if (count > 0 && now - since >= 3500 && now - t0 >= 5000) return true;
        }
      } else {
        const all = await sdk.DataModel.Segments.getAll();
        if (all.length !== last) { last = all.length; since = now; }
        else if (now - since >= 400 && now - t0 >= 500) {
          const have = new Set(all.map((sg) => sg.id)), got = ids.filter((id) => have.has(id)).length;
          if (got === ids.length) return true;
          if (got >= ids.length * 0.9 && now - since >= 2000 && now - t0 >= 3500) return true;
          if (all.length > 0 && now - since >= 4000 && now - t0 >= 6000) return true;
        }
      }
      if (now - t0 > 90000) throw new Error('the map did not finish loading. Nothing was changed; press the button again.');
    }
    return false;
  }
  // Goes to a spot, runs the live scan there and returns the purple rows it lists.
  async function sweepVisit(spot) {
    const e = spot.ext || await sdk.Map.getMapExtent();
    await sdk.Map.setMapCenter({ lonLat: { lon: spot.x + degPerPx(SWEEP_ZOOM) * overflowPx(e, SWEEP_ZOOM) / 2, lat: spot.y } });
    if (!(await sweepWaitLoaded(spot.ids))) return null;   // stopped while loading
    await sweepScanNow();
    if (statusState === 'red') throw new Error(statusText);   // a failed scan must not drop anything
    return groups.filter(isSweepRow);
  }
  // Lightweight spot visit for auto-fix: uses direct W.model access, skips panning when already in view, and skips non-frontage checks, layer drawing, and panel rendering.
  async function sweepVisitAuto(spot) {
    const wSegs = window.W && window.W.model && window.W.model.segments;
    let ready = false;
    if (spot.inView) {
      if (wSegs && wSegs.getObjectById) ready = spot.ids.every((id) => !!wSegs.getObjectById(id));
      else { const all0 = await sdk.DataModel.Segments.getAll(); const have = new Set(all0.map((sg) => sg.id)); ready = spot.ids.every((id) => have.has(id)); }
    }
    if (!ready) {
      if (!spot.inView) await sdk.Map.setMapCenter({ lonLat: { lon: spot.x, lat: spot.y } });
      if (!(await sweepWaitLoaded(spot.ids))) return null;
    }
    const all = wSegmentsFast() || await sdk.DataModel.Segments.getAll();
    const ext = await sdk.Map.getMapExtent();
    const load = ext.slice(), LIM = 0.03;
    for (const sg of all) {
      if (!sg.geometry) continue;
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      for (const [x, y] of sg.geometry.coordinates) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 < ext[0] || x0 > ext[2] || y1 < ext[1] || y0 > ext[3]) continue;
      load[0] = Math.min(load[0], Math.max(x0, ext[0] - LIM)); load[1] = Math.min(load[1], Math.max(y0, ext[1] - LIM));
      load[2] = Math.max(load[2], Math.min(x1, ext[2] + LIM)); load[3] = Math.max(load[3], Math.min(y1, ext[3] + LIM));
    }
    const data = await loadTx(load);
    let res = await analyzeSegments(all, data, wSegNameFast, { loaded: ext, frOnly: true });
    const wantSet = new Set(spot.ids);
    if (res.unsure.size) {
      const open = res.frHits.filter((h) => res.unsure.has(h.seg.id) && wantSet.has(h.seg.id)).map((h) => h.seg);
      if (open.length) res = await analyzeSegments(all, data, wSegNameFast, { loaded: ext, known: await resolveOpen(open), frOnly: true });
    }
    const adds = [], live = [];
    for (const m of res.mism) {
      const id = m.seg.id;
      if (!wantSet.has(id)) continue;
      if ((m.seg.lockRank || 0) > userRank) continue;
      if (!(m.over || (m.fr && m.needRoute && !m.needType))) continue;
      if (/turnaround/i.test(await wSegNameFast(m.seg))) continue;
      if (m.over && sweep.found.has(id)) live.push(id);
      else if (!m.over && m.fr && sweep.add.has(id)) { adds.push(id); live.push(id); }
    }
    return { adds: new Set(adds), live: new Set(live) };
  }
  // Takes the spot's segments the live scan did not list (or that are locked above your rank, or failed to clear) off the list and counts them.
  function sweepDropUnlisted(spot, done) {
    for (const id of spot.ids) if (!done.has(id) && sweepDelete(id)) sweep.skipped++;
  }
  // What "Clear these" would clear: the previewed segments, less any row you have unchecked in the list.
  function reviewIds() {
    if (!sweep.review) return [];
    const off = new Set();
    for (const g of groups) if ((g.over || g.fr) && !g.checked) for (const sg of g.segs) off.add(sg.id);
    return sweep.review.ids.filter((id) => !off.has(id));
  }
  function sweepTally() {
    return 'Removed ' + sweep.cleared + ', added ' + sweep.added + ', ' + todoSize() + ' to go' + (sweep.passed ? ', ' + sweep.passed + ' you skipped' : '') + (sweep.skipped ? ', ' + sweep.skipped + ' left alone by the live check' : '') + '.';
  }
  // Preview: show the next spot's purple segments and wait for "Clear these" or "Skip".
  async function sweepReview() {
    if (sweep.clearing || sweep.running) return;
    if (minimized) { sweepSay('Open FC Assist from its icon first.'); return; }
    sweep.clearing = true; sweep.stop = false; sweep.suspend = true; applying = false; sweep.review = null;
    try {
      let spot;
      while (!sweep.stop && !sweep.review && (spot = await sweepNextSpot())) {
        sweepSay('Going to the next spot…');
        const rows = await sweepVisit(spot);
        if (!rows) break;
        // a row is offered only where the sweep and the live check agree on which way it goes
        const pick = (list, f) => rows.filter(f).flatMap((g) => g.segs.map((sg) => sg.id)).filter((id) => list.has(id));
        const adds = pick(sweep.add, (g) => !g.over), ids = pick(sweep.found, (g) => g.over).concat(adds);
        sweepDropUnlisted(spot, new Set(ids));
        if (ids.length) sweep.review = { spot, ids, adds: new Set(adds) };
        sweepSave();
      }
      if (sweep.review) {
        await sdk.Map.setLayerVisibility({ layerName: LAYER_NAME, visibility: true });
        sweep.ready = Date.now() + 700;   // a double click on the last "Clear these" must not approve a spot you have not seen
        let unsaved = 0;
        try { unsaved = await sdk.Editing.getUnsavedChangesCount(); } catch (e) { /* ignore */ }
        sweepSay(sweep.note + 'Check the map: purple rows lose +1, orange rows get it (hover a row to flash it). Uncheck a row to leave it. ' + sweepTally() + (unsaved ? ' ' + unsaved + ' unsaved.' : ''));
        sweep.note = '';
      } else sweepSay((sweep.stop ? 'Stopped. ' : 'Nothing left to review. ') + sweepTally());
    } catch (e) { console.error('[' + SCRIPT_NAME + ']', e); sweepSay('Review stopped: ' + (e && e.message ? e.message : e)); }
    sweep.clearing = false; sweep.suspend = false; sweepRender();
  }
  // Removes the previewed spot from the list without changing anything.
  function reviewDone() {
    for (const id of sweep.review.spot.ids.concat(sweep.review.ids)) if (sweepDelete(id)) sweep.passed++;
    sweep.review = null;
    sdk.Map.setLayerVisibility({ layerName: LAYER_NAME, visibility: store.get('layer', true) });
    sweepSave();
  }
  function sweepSkip() {
    if (sweep.clearing || !sweep.review) return;
    reviewDone();
    sweepReview();
  }
  async function sweepApprove() {
    if (sweep.clearing || !sweep.review || Date.now() < sweep.ready) return;
    sweep.clearing = true; sweep.stop = false; sweep.suspend = true; sweepRender();
    let failed = 0;
    try {
      const ids = reviewIds();
      const changed = await sweepFix(ids, sweep.review.adds, () => sweep.stop);
      for (const id of ids) {
        if (changed.has(id)) sweepCount(id); else failed++;
      }
      if (!sweep.stop) reviewDone();   // unchecked and failed segments count as skipped
      sweepSave();
    } catch (e) { console.error('[' + SCRIPT_NAME + ']', e); sweepSay('Clearing stopped: ' + (e && e.message ? e.message : e)); failed = -1; }
    const stopped = sweep.stop;
    sweep.clearing = false; sweep.suspend = false; sweepRender(); schedule(50);
    if (failed < 0) return;
    const trouble = failed ? failed + ' could not be changed. ' : '';
    if (stopped) sweepSay('Stopped. ' + trouble + sweepTally());
    else if (todoSize()) { if (ui.swAuto && ui.swAuto.checked) { sweepClear(); return; } sweep.note = trouble; await sweepReview(); }   // straight on to the next spot
    else sweepSay(trouble + 'All done. ' + sweepTally() + ' Save in WME when you are happy.');
  }
  // Saves the current batch. save() settles whether or not it worked, so the unsaved count is what says it did.
  async function sweepSaveEdits() {
    sweepSay('Saving…');
    await sdk.Editing.save();
    for (let i = 0; i < 240; i++) {
      if ((await sdk.Editing.getUnsavedChangesCount()) === 0) return;
      await sleep(250);
    }
    throw new Error('the save did not go through. Check WME, save or undo, then press the button again.');
  }
  // Automatic: visit spot after spot, clear AUTO_BATCH segments, save, and carry on until paused. Nobody previews these, so a segment is
  // cleared only when BOTH the sweep and the live scan at that spot say its +1 is not called for. Nothing is saved after a Pause or an error.
  async function sweepClear() {
    if (sweep.clearing || sweep.running) return;
    if (minimized) { sweepSay('Open FC Assist from its icon first (it does not clear while minimized).'); return; }
    sweep.clearing = true; sweep.auto = true; sweep.stop = false; sweep.suspend = true; applying = false; sweep.review = null; sweepRender();
    let done = 0, saved = 0, unsaved = 0;
    try {
      // Saving saves everything, so start clean and stop if an edit that is not part of the batch turns up.
      if ((await sdk.Editing.getUnsavedChangesCount()) > 0) throw new Error('you have unsaved edits. Save or undo them first, because this saves as it goes.');
      const onlyMine = async () => {
        if ((await sdk.Editing.getUnsavedChangesCount()) !== unsaved) throw new Error('the unsaved edits changed outside this run, so nothing more was saved. Review and save in WME yourself.');
      };
      const save = async () => {
        await onlyMine();
        if (unsaved) { await sweepSaveEdits(); saved += done; done = 0; unsaved = 0; }
      };
      let spot;
      while (!sweep.stop && (spot = await sweepNextSpot(true))) {   // worked out afresh each time, so places already cleared are not visited again
        sweepSay('Fixing: ' + todoSize() + ' left, ' + done + ' of ' + AUTO_BATCH + ' this batch, ' + saved + ' saved…');
        const res = await sweepVisitAuto(spot);
        if (!res || minimized) break;
        const { adds, live } = res;
        const targets = [...live].slice(0, AUTO_BATCH - done);
        await onlyMine();
        const changed = await sweepFix(targets, adds, () => sweep.stop);
        unsaved = await sdk.Editing.getUnsavedChangesCount();
        done += changed.size;
        for (const id of changed) sweepCount(id);
        if (!sweep.stop) {
          for (const id of targets) if (!changed.has(id) && sweepDelete(id)) sweep.skipped++;
          sweepDropUnlisted(spot, live);
        }
        sweepSave(); sweepRender();
        if (!sweep.stop && done >= AUTO_BATCH) await save();
      }
      if (!sweep.stop && !minimized) await save();   // the last, partial batch
      sweepSay((sweep.stop || minimized ? 'Paused. ' : 'All done. ') + saved + ' saved this run' + (done ? ', ' + done + ' not saved yet (save in WME)' : '') + '. ' + sweepTally());
    } catch (e) { console.error('[' + SCRIPT_NAME + ']', e); sweepSay('Auto-fix stopped: ' + (e && e.message ? e.message : e) + ' (' + saved + ' saved this run.)'); }
    sweep.clearing = false; sweep.auto = false; sweep.suspend = false; sweepRender(); schedule(50);
  }

  // ---------- recent FC edit counter ----------
  const histRun = { running: false, stop: false };
  async function fetchSegHistory(segId) {
    const url = location.origin + '/Descartes/app/ElementHistory?objectID=' + encodeURIComponent(segId) + '&objectType=segment';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (res.ok) return await res.json();
      } catch (e) { /* retry */ }
      await sleep(300);
    }
    return null;
  }
  async function countMyFcEdits() {
    if (histRun.running) return;
    histRun.running = true; histRun.stop = false;
    ui.histBtn.textContent = 'Stop';
    try {
      const days = Math.max(1, Math.min(365, parseInt(ui.histDays.value, 10) || 30));
      ui.histDays.value = String(days);
      store.set('histDays', days);
      const cutoff = Date.now() - days * 86400000;
      const info = await sdk.State.getUserInfo();
      const myName = String((info && info.userName) || '').toLowerCase();
      let myId = (window.W && window.W.loginManager && window.W.loginManager.user && window.W.loginManager.user.id) ?? (info && info.id) ?? null;
      let areas = sweep.areas, cells = sweep.cells;
      if (!cells.length) {
        const center = await sdk.Map.getMapCenter();
        ui.histText.textContent = 'Reading your Texas editable area…';
        areas = await sweepFindAreas(center);
        ui.histText.textContent = 'Finding map boxes…';
        cells = await sweepBuildCells(center);
      }
      const inAreas = (x, y) => !areas.length || areas.some((a) => a.polys.some((rings) => inPoly(rings, x, y)));
      const bw = SW_CELL_W * 2, bh = SW_CELL_H * 2, bigMap = new Map();
      for (const [cx, cy] of cells) {
        const bx = Math.floor((cx + 1e-6) / bw), by = Math.floor((cy + 1e-6) / bh), k = bx + ',' + by;
        if (!bigMap.has(k)) bigMap.set(k, [+(bx * bw).toFixed(4), +(by * bh).toFixed(4), +((bx + 1) * bw).toFixed(4), +((by + 1) * bh).toFixed(4)]);
      }
      const boxes = [...bigMap.values()];
      const cands = new Map();
      let boxIdx = 0, boxDone = 0, boxFailed = 0;
      ui.histText.textContent = 'Scanning 0 of ' + boxes.length + ' boxes…';
      await Promise.all(Array.from({ length: 8 }, async () => {
        while (!histRun.stop && boxIdx < boxes.length) {
          const box = boxes[boxIdx++];
          const j = await sweepFeatures(box, '1,2,3,6,7');
          if (!j || !j.segments || !j.segments.objects) { boxFailed++; }
          else {
            if (myId == null && j.users && j.users.objects) {
              const u = j.users.objects.find((x) => myName && String(x.userName || '').toLowerCase() === myName);
              if (u) myId = u.id;
            }
            for (const o of j.segments.objects) {
              if (SKIP_TYPES.has(o.roadType) || !o.geometry || !o.geometry.coordinates || o.geometry.coordinates.length < 2) continue;
              if ((o.updatedOn || 0) < cutoff) continue;
              if (myId != null && o.updatedBy !== myId) continue;
              const m = o.geometry.coordinates[Math.floor(o.geometry.coordinates.length / 2)];
              if (!inBox(m, box) || !inAreas(m[0], m[1])) continue;
              if (!cands.has(o.id)) cands.set(o.id, o.length || 0);
            }
          }
          boxDone++;
          if (boxDone % 4 === 0 || boxDone === boxes.length) {
            ui.histText.textContent = 'Scanning boxes: ' + boxDone + ' of ' + boxes.length + ' (' + cands.size + ' of your segments)…';
          }
        }
      }));
      if (histRun.stop) { ui.histText.textContent = 'Stopped during box scan (' + cands.size + ' of your segments found so far).'; return; }
      const list = [...cands.entries()];
      let segIdx = 0, segDone = 0, segFailed = 0, segCount = 0, remCount = 0, addCount = 0, typeCount = 0, totalMeters = 0;
      ui.histText.textContent = 'Checking history: 0 of ' + list.length + '…';
      await Promise.all(Array.from({ length: 12 }, async () => {
        while (!histRun.stop && segIdx < list.length) {
          const [id, len] = list[segIdx++];
          const j = await fetchSegHistory(id);
          if (!j) { segFailed++; }
          else {
            const u = ((j.users && j.users.objects) || []).find((x) => (myId != null && x.id === myId) || (myName && String(x.userName || '').toLowerCase() === myName));
            if (u) {
              let didRem = false, didAdd = false, didOtherRoute = false, didType = false;
              for (const t of (j.transactions && j.transactions.objects) || []) {
                if (t.userID !== u.id || t.date < cutoff) continue;
                for (const o of t.objects || []) {
                  if (String(o.objectID) !== String(id) || !o.oldValue || !o.newValue) continue;
                  const ov = o.oldValue.routingRoadType ?? null, nv = o.newValue.routingRoadType ?? null;
                  if (ov !== nv) {
                    if (nv == null && ov != null) didRem = true;
                    else if (nv === 6) didAdd = true;
                    else didOtherRoute = true;
                  }
                  const ort = o.oldValue.roadType ?? null, nrt = o.newValue.roadType ?? null;
                  if (ort !== nrt) didType = true;
                }
              }
              if (didRem || didAdd || didOtherRoute || didType) {
                segCount++;
                totalMeters += len;
                if (didRem) remCount++;
                if (didAdd) addCount++;
                if (didType) typeCount++;
              }
            }
          }
          segDone++;
          if (segDone % 10 === 0 || segDone === list.length) {
            ui.histText.textContent = 'Checking history: ' + segDone + ' of ' + list.length + ' (' + segCount + ' FC edits found)…';
          }
        }
      }));
      const miles = (totalMeters / 1609.344).toFixed(1);
      const prefix = histRun.stop ? 'Stopped (' + segDone + '/' + list.length + ' checked): ' : 'Last ' + days + ' days: ';
      const warns = (boxFailed ? ' · ' + boxFailed + ' box(es) failed' : '') + (segFailed ? ' · ' + segFailed + ' segment(s) unreadable' : '');
      ui.histText.textContent = prefix + segCount.toLocaleString() + ' segments (' + miles + ' mi) — ' + remCount.toLocaleString() + ' removed +1, ' + addCount.toLocaleString() + ' added +1, ' + typeCount.toLocaleString() + ' road type' + warns + '.';
    } catch (e) {
      console.error('[' + SCRIPT_NAME + ']', e);
      ui.histText.textContent = 'Count stopped: ' + (e && e.message ? e.message : e);
    } finally {
      histRun.running = false;
      ui.histBtn.textContent = 'Count my FC edits';
    }
  }

  // ---------- init ----------
  // Hook for other scripts (WME Segment Suggestion Assist): the road type TxDOT says a line should be, from its geometry alone.
  // Returns { roadType, lockRank, route, fc, frontage, note } or null when no TxDOT line lies along it. Read-only.
  async function expectedForGeometry(coords, opts) {   // opts.tol (metres, at most 35): also find a line that runs alongside, e.g. for the carriageway of a divided road
    if (!sdk || !coords || coords.length < 2) return null;
    const xs = coords.map((c) => c[0]), ys = coords.map((c) => c[1]);
    const data = await loadTx([Math.min(...xs) - 0.0005, Math.min(...ys) - 0.0005, Math.max(...xs) + 0.0005, Math.max(...ys) + 0.0005]);
    const pseudo = { geometry: { coordinates: coords } };
    const tol = opts && opts.tol > TOL_M ? Math.min(opts.tol, 35) : TOL_M;
    const a = matchSegment(pseudo, data, tol);
    const route = (x) => (x.RTE_PRFX || '') + ' ' + (parseInt(x.RTE_NBR, 10) || x.RTE_NBR || '');
    if (a) {
      const fc = expectedFc(a), roadType = FC_TO_TYPE[fc];
      if (!roadType) return null;
      return { roadType, lockRank: LOCK_BY_TYPE[roadType], route: route(a), fc, frontage: false, note: fc === 2 ? 'TxDOT FC 2 may be a Freeway or Major Highway; Major Highway given.' : '' };
    }
    const f = data.fr && data.fr.lines.length ? matchSegment(pseudo, data.fr, tol) : null;
    if (f) return { roadType: 7, lockRank: LOCK_BY_TYPE[7], route: route(f), fc: null, frontage: true, note: 'Frontage road: Minor Highway; routing one type higher only if it touches a ramp, Freeway or Major Highway.' };
    return null;
  }
  // Read-only diagnostics: what the last scan did, and what it decided for the given segment ids. Run in the console: await WmeSegmentFcAssist.explain([id, id])
  async function explain(ids) {
    const out = { version: VERSION, lastScan: lastScan && Object.assign({}, lastScan, { frontageHits: lastScan.frontageHits.length, plusIds: lastScan.plusIds.length, mismatches: lastScan.mismatches.length }), segments: {} };
    for (const id of ids || []) {
      const seg = await sdk.DataModel.Segments.getById({ segmentId: id });
      if (!seg) { out.segments[id] = 'not loaded'; continue; }
      const c = seg.geometry.coordinates, d = { roadType: seg.roadType, routing: seg.routingRoadType, lock: seg.lockRank };
      if (lastScan) {
        const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), bx = lastScan.dataBbox, v = lastScan.vis;
        d.insideTxArea = Math.max(...xs) >= bx[0] && Math.min(...xs) <= bx[2] && Math.max(...ys) >= bx[1] && Math.min(...ys) <= bx[3];
        d.insideVisible = Math.max(...xs) >= v[0] && Math.min(...xs) <= v[2] && Math.max(...ys) >= v[1] && Math.min(...ys) <= v[3];
        d.frontageHit = lastScan.frontageHits.includes(id); d.listedAsMismatch = lastScan.mismatches.includes(id); d.plusRule = lastScan.plusIds.includes(id);
      }
      if (cache) { const m = matchSegment(seg, cache), f = cache.fr.lines.length ? matchSegment(seg, cache.fr) : null; d.mainMatch = m ? (m.RTE_PRFX + ' ' + m.RTE_NBR + ' ' + m.RDBD_TYPE + ' FC' + m.F_SYSTEM) : null; d.frontageMatch = f ? (f.RTE_PRFX + ' ' + f.RTE_NBR + ' ' + f.RDBD_TYPE + ' FC' + f.F_SYSTEM) : null; }
      out.segments[id] = d;
    }
    return out;
  }
  window.WmeSegmentFcAssist = Object.freeze({ apiVersion: 1, expectedForGeometry, explain });

  async function init() {
    if (!document.body) await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
    buildUi();
    setStatus('idle', 'Waiting for WME SDK…');
    if (window.SDK_INITIALIZED) await Promise.race([window.SDK_INITIALIZED, sleep(20000)]);
    for (let i = 0; i < 40 && typeof window.getWmeSdk !== 'function'; i++) await sleep(250);
    if (typeof window.getWmeSdk !== 'function') { setStatus('red', 'WME SDK not found on this page.'); return; }
    try {
      sdk = window.getWmeSdk({ scriptId: SCRIPT_ID, scriptName: SCRIPT_NAME, mode: 'async' });
    } catch (e) {
      console.error('[' + SCRIPT_NAME + ']', e);
      setStatus('red', 'Could not start SDK (check for duplicate FC Assist scripts in Tampermonkey).');
      return;
    }
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) { try { ready = await sdk.State.isReady(); } catch (e) { /* not yet */ } if (!ready) await sleep(500); }
    if (!ready) { console.error('[' + SCRIPT_NAME + '] WME did not become ready'); setStatus('red', 'WME did not become ready.'); return; }
    try { const info = await sdk.State.getUserInfo(); userRank = (info && info.rank) || 0; } catch (e) { userRank = 0; }
    setStatus('idle', 'Zoom to level ' + MIN_ZOOM + ' or closer to compare with TxDOT.');
    setupLayer();
    try { await setupHoverLayer(); } catch (e) { console.error('[' + SCRIPT_NAME + '] hover layer', e); }
    sdk.Events.on({ eventName: 'wme-map-move-end', eventHandler: mapChanged });
    sdk.Events.on({ eventName: 'wme-map-data-loaded', eventHandler: mapChanged });
    schedule(500);
    log('v' + VERSION + ' ready');
  }
  init().catch((e) => console.error('[' + SCRIPT_NAME + ']', e));
})();
