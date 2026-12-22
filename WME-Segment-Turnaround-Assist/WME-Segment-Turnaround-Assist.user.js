// ==UserScript==
// @name         WME Segment Turnaround Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.21.05
// @description  Finds segments named "Turnaround" and matches them to the frontage road (road type, lock, +1 routing). Review a checklist, apply, then save in WME yourself.
// @author       TxAgBQ
// @license      MIT
// @homepageURL  https://greasyfork.org/en/scripts/604417-wme-segment-turnaround-assist
// @updateURL    https://update.greasyfork.org/scripts/604417/WME%20Segment%20Turnaround%20Assist.meta.js
// @downloadURL  https://update.greasyfork.org/scripts/604417/WME%20Segment%20Turnaround%20Assist.user.js
// @supportURL   https://greasyfork.org/en/scripts/604417-wme-segment-turnaround-assist/feedback
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/user/editor*
// @exclude      https://beta.waze.com/user/editor*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/* global getWmeSdk, SDK_INITIALIZED, GM_info */

/*
 * WME Segment Turnaround Assist
 *
 * What it does
 *   - Looks at segments in the visible part of the map whose primary street is "Turnaround" or, for now, ends in " Turnaround" (any state).
 *     Several Turnaround segments in a row are handled as ONE turnaround (one row, one checkbox).
 *   - The frontage road is the NAMED segments at the two outer ends of the turnaround. Names may differ
 *     per end (I-10 W Frontage Rd / I-10 E Frontage Rd, Grand Pkwy, ...). Unnamed segments there are
 *     at grade connectors and are ignored.
 *   - All of those frontage segments must be the same highway type (Minor or Major Highway).
 *     Anything else is listed as "needs review" and never changed.
 *   - A turnaround needs fixing when its road type differs from the frontage road, its lock is
 *     below the lock goal, or its routing differs from the +1 routing that every named frontage segment shares.
 *   - Lock goal is L5, or the editor's own maximum rank if that is lower. It never lowers a lock.
 *   - Outside the project scope (no left | left) the lock is still checked: Street L1, Primary Street L2,
 *     Minor Hwy L3, Major Hwy L4, Ramp L4, Freeway L5 at least.
 *   - Speed limit, in or out of scope: when every segment into the turnaround and every segment out of it have the
 *     same limit, the turnaround gets it. A Ramp turnaround carries none: an existing
 *     one is cleared, in or out of scope, a put-back to Ramp included.
 *   - Apply changes the checked rows only, then closes the list. It does NOT save; you save in WME.
 *
 * Look and feel copies WME Place Assist / WME Segment Importer: a draggable top-bar card with a
 * round status button, and when minimized a round icon in the right-hand stack of map buttons.
 *
 * SDK notes (all verified in the console before writing this)
 *   - Uses getWmeSdk({ ..., mode: 'async' }) only. No W.*, no OpenLayers, no sync mode.
 *   - Lock ranks are zero-based in the SDK: lockRank 2 = L3, 3 = L4, 4 = L5.
 *   - updateSegment throws "Failed to update segment" when nothing would change, and
 *     routingRoadType cannot be set to null, so only changed fields are ever sent.
 *   - Segments.getConnectedSegments is direction aware, so neighbors come from
 *     Nodes.getById(...).connectedSegmentIds on both ends instead.
 */

(function () {
    'use strict';

    const SCRIPT_ID = 'wme-segment-turnaround-assist';
    const SCRIPT_NAME = 'WME Segment Turnaround Assist';
    // Read from the @version header so there is nothing to keep in sync. GM_info is present with @grant none in
    // Tampermonkey; other managers may not provide it, so fall back to a plain label.
    const VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || 'unknown';
    const LOG = '[WSTA]';

    const CFG = {
        streetName: 'turnaround',       // compared case-insensitively against the primary street name
        // TEMPORARY for the Texas turnaround sheet: also names ending in it ("to Turnaround", "US-181 Turnaround").
        // Set back to false once the sheet is complete.
        endsWithName: true,
        typeNames: { 1: 'Street', 2: 'Primary Street', 3: 'Freeway', 4: 'Ramp', 6: 'Major Hwy', 7: 'Minor Hwy' },
        // Types we copy, lowest first. When the two ends differ, the lowest one wins
        // (Minor Hwy into a Ramp makes the turnaround a Ramp).
        typeOrder: [4, 7, 6],
        uTurnOpCode: 'UTURN',
        minScanZoom: 16,                // zoomed out further than this the map does not load everything a check needs, so nothing is checked
        turnMinZoom: 17,                // turn arrows (needed to set a turn instruction) only exist from this zoom
        maxQuietAngle: 45.5,            // degrees: a turn sharper than this gets a spoken instruction when left on "Waze selected"
        // left | left alternative search. maxCross: the road driven between the first left and the last left must be
        // this short (a cross street over or under the highway), otherwise it is a trip round the block, not an
        // "immediate" left | left. leftMin: a turn this far left or more counts as one of the lefts.
        // maxMeters: how far the search goes. A route whose first left is within longFirstLeft may run on to longMeters
        // (a long frontage road back after the second left).
        leftLeft: { maxMeters: 800, longMeters: 1200, longFirstLeft: 525, maxDepth: 16, maxVisits: 15000, minTotal: -245, maxTotal: -115, maxCross: 550, leftMin: -15 },
                   // instruction the turn into a turnaround should carry
        tailMaxSegments: 2,             // up to this many plain-node continuation segments are added to each chain
        tailMaxMeters: 300,             // and only if each one is this short or shorter
        rampType: 4,
        streetType: 1,                  // street to street turnarounds are fine as they are
        primaryStreetType: 2,           // Primary Street to Primary Street turnarounds are matched to Primary Street (L5)
        targetLockRank: 4,              // zero-based: 4 = L5. Capped to the editor's own rank.
        rescanDelayMs: 500,
        noteMs: 20000,                  // how long the "Applied..." note stays in the button tooltip
    };

    // ---------- small helpers ----------
    const store = {
        get(key, fallback) {
            try {
                const v = localStorage.getItem('wsta.' + key);
                return v === null ? fallback : JSON.parse(v);
            } catch (e) { return fallback; }
        },
        set(key, value) {
            try { localStorage.setItem('wsta.' + key, JSON.stringify(value)); } catch (e) { /* storage can be unavailable */ }
        },
    };

    const typeName = (t) => CFG.typeNames[t] || ('type ' + t);

    // The U-turn instruction a turnaround's single enabled entry turn should carry (a Ramp type turnaround, for example, must not
    // be left on "Waze selected", which can say "exit left"). Returns [] when it has one already, or when the entry is unclear.
    async function uTurnFixesFor(members, idSet, namedIds) {
        const entry = [];
        for (const m of members) {
            for (const t of await sdk.DataModel.Turns.getTurnsToSegment({ segmentId: m.id })) {
                if (idSet.has(t.fromSegmentId) || !t.isAllowed || !namedIds.has(t.fromSegmentId)) continue;
                const feeder = await sdk.DataModel.Segments.getById({ segmentId: t.fromSegmentId });
                const shared = feeder && [m.fromNodeId, m.toNodeId].find((n) => n === feeder.fromNodeId || n === feeder.toNodeId);
                const legal = (m.isAtoB && m.isBtoA) || (m.isAtoB && shared === m.fromNodeId) || (m.isBtoA && shared === m.toNodeId);
                if (legal) entry.push(t);
            }
        }
        if (entry.some((t) => t.instructionOpCode === CFG.uTurnOpCode) || entry.length !== 1) return [];
        return [{ turnId: entry[0].id, fromSegmentId: entry[0].fromSegmentId, opCode: CFG.uTurnOpCode, label: 'Turn: U-turn' }];
    }

    // ---------- history: how a turnaround looked before the review began ----------
    // Leadership only wants turnarounds changed when a left | left follows them. Anything mapped some other way for ages is left
    // alone. Anything an editor changed on or after this date (guidance came out a few days after 1 Nov 2026) and that has no
    // left | left can be put back the way it was on that date.
    const STD_LOCK = { 1: 0, 2: 1 };   // lock ranks (zero-based): Street L1, Primary Street L2
    // Lowest lock for a turnaround OUTSIDE the project scope (zero-based): Street L1, Primary Street L2, Minor Hwy L3,
    // Major Hwy L4, Ramp L4, Freeway L5. Turnarounds inside the scope (upgraded) get L5, see lockGoal.
    const MIN_LOCK = { 1: 0, 2: 1, 3: 4, 4: 3, 6: 3, 7: 2 };
    const minLock = (type) => (MIN_LOCK[type] === undefined ? undefined : Math.min(MIN_LOCK[type], userRank));   // never above your own rank
    let meName = '';
    const HIST_CUTOFF = Date.UTC(2026, 10, 1);
    const histCache = new Map();
    async function sinceCutoff(segId) {
        const hit = histCache.get(segId);
        if (hit && Date.now() - hit.at < 300000) return hit.v;
        let v = null;
        try {
            const r = await fetch('/Descartes/app/ElementHistory?objectID=' + segId + '&objectType=segment', { credentials: 'include' });
            if (r.ok) {
                const j = await r.json();
                const users = {};
                ((j.users && j.users.objects) || []).forEach((u) => { users[u.id] = u.userName; });
                const txs = ((j.transactions && j.transactions.objects) || []).filter((t) => t.date >= HIST_CUTOFF).sort((a, b) => a.date - b.date);
                const base = {}, last = {};
                for (const t of txs) {
                    for (const o of (t.objects || [])) {
                        if (String(o.objectID) !== String(segId) || !o.oldValue || !o.newValue) continue;
                        for (const [k, f] of [['roadType', 'type'], ['lockRank', 'lock'], ['routingRoadType', 'route']]) {
                            if ((o.oldValue[k] ?? null) !== (o.newValue[k] ?? null)) last[f] = users[t.userID] || '?';   // who touched this field most recently
                            if (!(f in base) && (o.oldValue[k] ?? null) !== (o.newValue[k] ?? null)) {
                                base[f] = o.oldValue[k] ?? null;
                                if (!base.by) { base.by = users[t.userID] || '?'; base.on = new Date(t.date).toISOString().slice(0, 10); }
                            }
                        }
                    }
                }
                // Every editor's change counts, yours too: a change of yours since 1 Nov is not assumed to be right.
                v = ('type' in base || 'lock' in base || 'route' in base) ? base : null;
            }
        } catch (e) { v = null; }
        histCache.set(segId, { at: Date.now(), v });
        return v;
    }
    // Road type as a small coloured pill, like WME's own road type picker
    const PILLS = { 1: ['St', '#fffdf0', '#c9c6a8'], 2: ['PS', '#f0e24b'], 3: ['Fwy', '#c279d1'], 4: ['Rmp', '#a9b8aa'], 6: ['MH', '#36a8d4'], 7: ['mH', '#6bc48e'], 17: ['PR', '#b9b26c'], 18: ['RR', '#d02a2a', null, '#fff'], 20: ['PLR', '#a8a8a8'] };
    function slot(content, cls) {
        const n = el('span', 'wsta-slot ' + cls);
        if (typeof content === 'string') n.textContent = content; else if (content) n.append(content);
        return n;
    }
    // Speed limit as a small US style sign (white, black border, SPEED LIMIT over the number)
    // "remove +1": the +1 inside a red no sign
    function noPlus() {
        const n = el('span', 'wsta-noplus');
        n.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" role="img" aria-label="remove +1" style="display:block;margin-left:-2px"><circle cx="12" cy="12" r="10.3" fill="none" stroke="#e00000" stroke-width="2.4"/><text x="12" y="15.6" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="11" fill="#000">+1</text><path d="M5.2 5.2 18.8 18.8" stroke="#e00000" stroke-width="2.4" stroke-linecap="round"/></svg>';
        return n;
    }
    // Lock level as a small coloured square (L1 to L6)
    const LOCK_COLORS = {1:'#1fa38b',2:'#74a9ee',3:'#f2b600',4:'#4a2f12',5:'#a371d6',6:'#d23232'};
    function lockChip(v) {
        const num = Number(String(v).replace(/\D/g, ''));
        const n = el('span', 'wsta-lock', 'L' + num);
        n.style.background = LOCK_COLORS[num] || '#888';
        return n;
    }
    function slSign(v) {
        const num = String(v).replace(/\D/g, '');
        const n = el('span', 'wsta-sign');
        n.append(el('span', 'wsta-sign-t', 'SPEED LIMIT'), el('span', 'wsta-sign-n', num));
        return n;
    }
    function typePill(t) {
        const p = PILLS[t] || ['?', '#e0e0e0'];
        const n = el('span', 'wsta-pill', p[0]);
        n.style.background = p[1];
        if (p[2]) n.style.borderColor = p[2];
        if (p[3]) n.style.color = p[3];
        return n;
    }

    let sdk = null;
    let slClearOk = true;               // set false if WME refuses to clear a speed limit, so a ramp is not offered a change that cannot be made
    let turnStreetIds = new Set();
    let userRank = 0;
    let results = [];
    let excluded = new Set(store.get('excluded', []));
    let updateSL = !!store.get('updateSL', true); // setting: copy the speed limit onto turnarounds
    let activeKey = null; // row whose link was last clicked (shown highlighted)
    const revertSeen = new Set();
    const forced = new Set(); // review rows the user chose to override (not remembered)
    const picked = (r) => (r.status === 'fix' && !excluded.has(r.key)) || (r.overridable && forced.has(r.key));
    let scanning = false;
    let dirty = false;
    let scanTimer = null;
    let applying = false;
    let note = { text: '', until: 0 };
    const ui = {};

    // ---------- SDK start-up ----------
    function waitForSdk() {
        return new Promise((resolve) => {
            const ready = () => {
                if (window.getWmeSdk && window.SDK_INITIALIZED) {
                    window.SDK_INITIALIZED.then(resolve);
                    return true;
                }
                return false;
            };
            if (ready()) return;
            const timer = setInterval(() => { if (ready()) clearInterval(timer); }, 250);
        });
    }

    async function init() {
        await waitForSdk();
        sdk = window.getWmeSdk({ scriptId: SCRIPT_ID, scriptName: SCRIPT_NAME, mode: 'async' });
        try { await sdk.Events.waitForWmeReady(); } catch (e) { console.warn(LOG, 'waitForWmeReady failed', e); }
        buildUi();
        try { await setupHoverLayer(); } catch (e) { console.warn(LOG, 'hover layer failed', e); }
        registerEvents();
        listenForCompanions();
        scheduleScan(300);
        emit('ready', { version: VERSION });
        console.log(LOG, SCRIPT_NAME + ' v' + VERSION + ' loaded');
    }


    // ---------- hover flash ----------
    // Hovering a row flashes that turnaround's segments on the map (wide and solid, then thin and faint).
    // Calls are awaited in order, because un-awaited addLayer / addFeatures calls can race.
    const HOVER_LAYER = 'Turnaround Assist hover';
    let hoverRow = null, hoverTimer = null, hoverPhase = 1, hoverBusy = false, hoverSeq = 0;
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
        if (!hoverRow || hoverBusy) return;
        hoverBusy = true;
        try {
            const r = hoverRow;
            const color = r.status === 'review' ? '#f39c12' : '#1a73e8';
            const features = [];
            for (const id of r.ids) {
                const seg = await sdk.DataModel.Segments.getById({ segmentId: id });
                if (seg && seg.geometry) features.push({ type: 'Feature', id: 'wsth' + (++hoverSeq), geometry: seg.geometry, properties: { color, phase: hoverPhase } });
            }
            await sdk.Map.removeAllFeaturesFromLayer({ layerName: HOVER_LAYER });
            if (hoverRow === r) await sdk.Map.addFeaturesToLayer({ layerName: HOVER_LAYER, features });
        } catch (e) { /* ignore */ } finally { hoverBusy = false; }
    }
    function hoverStart(r) {
        hoverStop();
        hoverRow = r; hoverPhase = 1; drawHover();
        hoverTimer = setInterval(() => { hoverPhase = hoverPhase ? 0 : 1; drawHover(); }, 450);
    }
    function hoverStop() {
        clearInterval(hoverTimer); hoverTimer = null;
        if (hoverRow) { hoverRow = null; try { sdk.Map.removeAllFeaturesFromLayer({ layerName: HOVER_LAYER }); } catch (e) { /* ignore */ } }
    }

    // ---------- hooks for companion scripts (none of this changes anything by itself) ----------
    // Plain DOM events on document, details as JSON text, so a companion running in Tampermonkey's sandbox can use them.
    //   out: wsta:scanned  {groups:[{ids,status,info,revert}]}   after every scan of the view
    //   in:  wsta:apply-ids {ids}  applies just that turnaround if it is a plain fix
    //        wsta:focus   {ids}                                       a segment number was clicked in the panel
    //        wsta:applied  {groups:[[ids],...]}                  after Apply changed turnarounds (not saved yet)
    //   in:  wsta:scan-now, wsta:open-panel, wsta:close-panel, wsta:hold-open {on:true|false} (keeps the list open after Apply)
    let holdOpen = false;
    function emit(name, detail) {
        try { document.dispatchEvent(new CustomEvent('wsta:' + name, { detail: JSON.stringify(detail) })); } catch (e) { /* ignore */ }
    }
    function listenForCompanions() {
        const read = (e) => { try { return JSON.parse(e.detail); } catch (x) { return {}; } };
        document.addEventListener('wsta:scan-now', () => scheduleScan(0));
        document.addEventListener('wsta:open-panel', () => { if (ui.panel) ui.panel.classList.add('wsta-open'); });
        document.addEventListener('wsta:close-panel', () => closePanel());
        document.addEventListener('wsta:apply-ids', (e) => {
            const d = read(e), ids = (d.ids || []).map(String);
            const mode = ['apply', 'upgrade', 'putback'].includes(d.mode) ? d.mode : undefined;
            applyChecked(ids, mode).catch((x) => { console.warn(LOG, 'apply-ids failed', x); emit('apply-failed', { ids, note: String((x && x.message) || x) }); });
        });
        document.addEventListener('wsta:hold-open', (e) => { holdOpen = !!read(e).on; });
    }

    function registerEvents() {
        const names = [
            'wme-map-move-end',
            'wme-map-zoom-changed',
            'wme-map-data-loaded',
            'wme-after-edit',
            'wme-after-undo',
            'wme-save-finished',
        ];
        for (const eventName of names) {
            try {
                sdk.Events.on({ eventName, eventHandler: () => scheduleScan() });
            } catch (e) {
                console.warn(LOG, 'could not register', eventName, e);
            }
        }
    }

    // ---------- scanning ----------
    // Green icon = finished looking and everything in view is fine. Any new scan (map moved, edit made) clears it until it is done.
    let tooFar = false;                 // zoomed out past CFG.minScanZoom: no checking, just a note
    let scanQueued = false, allGood = false, closeCleanUntil = 0;   // closeCleanUntil: after Apply, close the panel once a scan finds nothing left to do
    function paintDone() {
        for (const b of [ui && ui.status, ui && ui.fab]) if (b) b.classList.toggle('green', allGood && !scanning && !scanQueued && !dirty);
    }
    function scheduleScan(delay) {
        scanQueued = true; paintDone();
        clearTimeout(scanTimer);
        scanTimer = setTimeout(runScan, delay === undefined ? CFG.rescanDelayMs : delay);
    }

    async function runScan() {
        scanQueued = false;
        if (applying) return;               // the list stays as you ticked it while changes are being applied (one rescan follows when it is done)
        if (scanning) { dirty = true; return; }
        scanning = true; paintDone();
        try {
            tooFar = (await sdk.Map.getZoomLevel()) < CFG.minScanZoom;
            results = tooFar ? [] : (await scan()).filter((r) => !r.quiet);
            render();
            if (tooFar) return;
            if (closeCleanUntil) { if (Date.now() > closeCleanUntil) closeCleanUntil = 0; else if (allGood) { closeCleanUntil = 0; closePanel(); } }
            // a lock-only fix outside the project scope is reported as "left as is", so a companion never counts it as a change
            emit('scanned', { groups: results.map((r) => (r.lockOnly
                ? { ids: r.ids, status: 'review', info: true, revert: false, chg: [], cur: r.cur || null, want: [], note: 'Outside the project scope due to no left | left\nLeft as is' }
                : { ids: r.ids, status: r.status, info: !!r.info, revert: !!r.revert, chg: r.chg || [], cur: r.cur || null, want: r.want || [], note: r.note || '' })) });
        } catch (e) {
            console.error(LOG, 'scan failed', e);
        } finally {
            scanning = false;
            if (dirty) { dirty = false; scheduleScan(); } else paintDone();
        }
    }

    function boxIntersects(geometry, ext) {
        if (!geometry || !Array.isArray(geometry.coordinates) || !Array.isArray(ext) || ext.length < 4) return true;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const c of geometry.coordinates) {
            if (c[0] < minX) minX = c[0];
            if (c[0] > maxX) maxX = c[0];
            if (c[1] < minY) minY = c[1];
            if (c[1] > maxY) maxY = c[1];
        }
        return !(maxX < ext[0] || minX > ext[2] || maxY < ext[1] || minY > ext[3]);
    }

    // The area you can actually see. Map.getMapExtent() runs about a sidebar-width past the right edge of the
    // screen, so it would list turnarounds that are off screen. Use the viewport element's real corners instead.
    async function visibleBox() {
        try {
            const r = (await sdk.Map.getMapViewportElement()).getBoundingClientRect();
            const tl = await sdk.Map.getLonLatFromPixel({ x: Math.max(r.left, 0), y: Math.max(r.top, 0) });
            const br = await sdk.Map.getLonLatFromPixel({ x: Math.min(r.right, window.innerWidth), y: Math.min(r.bottom, window.innerHeight) });
            return [tl.lon, br.lat, br.lon, tl.lat]; // [minLon, minLat, maxLon, maxLat]
        } catch (e) {
            console.warn(LOG, 'visibleBox fallback to getMapExtent', e);
            return sdk.Map.getMapExtent();
        }
    }

    // Street names are cached for one scan / one apply so we do not ask the SDK twice.
    const nameCache = new Map();
    async function streetNameOf(seg) {
        const sid = seg.primaryStreetId;
        if (sid === null || sid === undefined) return '';
        if (!nameCache.has(sid)) {
            const st = await sdk.DataModel.Streets.getById({ streetId: sid });
            nameCache.set(sid, st && st.name ? st.name.trim() : '');
        }
        return nameCache.get(sid);
    }

    // A turnaround can be several Turnaround segments in a row. Collect the whole chain.
    async function collectChain(seed, seen) {
        const members = [];
        const queue = [seed];
        seen.add(seed.id);
        while (queue.length) {
            const seg = queue.shift();
            members.push(seg);
            for (const key of ['fromNodeId', 'toNodeId']) {
                const node = await sdk.DataModel.Nodes.getById({ nodeId: seg[key] });
                for (const sid of (node && node.connectedSegmentIds) || []) {
                    if (seen.has(sid)) continue;
                    const other = await sdk.DataModel.Segments.getById({ segmentId: sid });
                    if (other && turnStreetIds.has(other.primaryStreetId)) {
                        seen.add(sid);
                        queue.push(other);
                    }
                }
            }
        }
        // A Turnaround can end at a plain node (nothing else attached) and carry on as a segment that has the
        // road's own name, one-way the same way, up to the next junction. That piece is part of the turnaround too
        // (it is what the user would otherwise have to fix by hand), so it joins the chain.
        for (let pass = 0; pass < CFG.tailMaxSegments; pass++) {
            const touch = new Map();
            for (const m of members) for (const k of ['fromNodeId', 'toNodeId']) touch.set(m[k], (touch.get(m[k]) || 0) + 1);
            let added = false;
            for (const [nodeId, count] of touch) {
                if (count !== 1) continue;
                const node = await sdk.DataModel.Nodes.getById({ nodeId });
                const near = (node && node.connectedSegmentIds) || [];
                if (near.length !== 2) continue; // a junction: the turnaround ends here
                const mem = members.find((m) => m.fromNodeId === nodeId || m.toNodeId === nodeId);
                const other = await sdk.DataModel.Segments.getById({ segmentId: near.find((i) => i !== mem.id) });
                if (!other || !other.geometry || seen.has(other.id)) continue;
                if (mem.isAtoB === mem.isBtoA || other.isAtoB === other.isBtoA) continue; // both must be one-way
                if (segLength(other) > CFG.tailMaxMeters) continue;
                const memFlowsIn = (mem.isAtoB && mem.toNodeId === nodeId) || (mem.isBtoA && mem.fromNodeId === nodeId);
                const otherLeaves = (other.isAtoB && other.fromNodeId === nodeId) || (other.isBtoA && other.toNodeId === nodeId);
                if (memFlowsIn !== otherLeaves) continue; // traffic has to carry straight on through the node
                seen.add(other.id);
                members.push(other);
                added = true;
            }
            if (!added) break;
        }
        members.sort((a, b) => a.id - b.id);
        return members;
    }

    async function loadMembers(ids) {
        const list = [];
        for (const id of ids) {
            const s = await sdk.DataModel.Segments.getById({ segmentId: id });
            if (!s) return null;
            list.push(s);
        }
        return list;
    }

    const isTurnName = (name) => { const n = name.trim().toLowerCase(); return n === CFG.streetName || (CFG.endsWithName && n.endsWith(' ' + CFG.streetName)); };

    async function scan() {
        nameCache.clear();
        const streets = await sdk.DataModel.Streets.getAll();
        turnStreetIds = new Set(
            streets.filter((s) => s && s.name && isTurnName(s.name)).map((s) => s.id)
        );
        if (!turnStreetIds.size) return [];

        const me = await sdk.State.getUserInfo();
        userRank = me && typeof me.rank === 'number' ? me.rank : 0;
        meName = me && me.userName ? String(me.userName) : meName;

        const ext = await visibleBox();
        const segments = await sdk.DataModel.Segments.getAll();
        const seen = new Set();
        const found = [];
        for (const seed of segments) {
            if (!turnStreetIds.has(seed.primaryStreetId) || seen.has(seed.id)) continue;
            if (!boxIntersects(seed.geometry, ext)) continue;
            const members = await collectChain(seed, seen);
            found.push(await evaluateGroup(members));
        }
        const order = { fix: 0, review: 1, ok: 2 };
        found.sort((a, b) => order[a.status] - order[b.status] || a.key - b.key);
        return found;
    }


    // ---------- left | left alternative ----------
    // From a segment that feeds the turnaround, follow legal turns (never through the turnaround) looking for a
    // route that gets back onto the segment the turnaround exits onto, within a short distance, whose turns add up
    // to about a 180 degree left. That is the "left | left" Waze could route instead of using the turnaround.
    const RAD = Math.PI / 180;
    function geoBearing(a, b) {
        const y = Math.sin((b[0] - a[0]) * RAD) * Math.cos(b[1] * RAD);
        const x = Math.cos(a[1] * RAD) * Math.sin(b[1] * RAD) - Math.sin(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.cos((b[0] - a[0]) * RAD);
        return (Math.atan2(y, x) / RAD + 360) % 360;
    }
    function geoDist(a, b) {
        const dl = (b[1] - a[1]) * RAD, dn = (b[0] - a[0]) * RAD;
        const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dn / 2) ** 2;
        return 2 * 6371000 * Math.asin(Math.sqrt(h));
    }
    function segLength(seg) {
        const c = seg.geometry.coordinates;
        let d = 0;
        for (let i = 1; i < c.length; i++) d += geoDist(c[i - 1], c[i]);
        return d;
    }
    const arriveBearing = (seg, n) => { const c = seg.geometry.coordinates; return seg.toNodeId === n ? geoBearing(c[c.length - 2], c[c.length - 1]) : geoBearing(c[1], c[0]); };
    const leaveBearing = (seg, n) => { const c = seg.geometry.coordinates; return seg.fromNodeId === n ? geoBearing(c[0], c[1]) : geoBearing(c[c.length - 1], c[c.length - 2]); };
    // Signed turn between two segments at their shared node: negative = left, positive = right.
    function signedTurn(a, b) {
        const n = [a.fromNodeId, a.toNodeId].find((x) => x === b.fromNodeId || x === b.toNodeId);
        if (n === undefined) return null;
        return ((leaveBearing(b, n) - arriveBearing(a, n) + 540) % 360) - 180;
    }
    // A turn through a junction box skips the segments inside the box: WME gives it as one turn from the entry segment to the exit
    // segment with the inside segments listed in segmentPath. Walk the whole chain so its lefts and its length are counted
    // (two segments that share no node had no angle, so these routes used to be invisible to the search).
    async function expandTurn(cur, t, blockedIds, get) {
        const mids = (t.segmentPath || []).map((p) => (p && typeof p === 'object' ? (p.segmentId ?? p.id) : p));
        if (mids.some((id) => blockedIds.has(id))) return null;
        const chain = [cur];
        for (const id of mids) chain.push(await get(id));
        chain.push(await get(t.toSegmentId));
        let cum = 0, off = 0;
        const lefts = [];   // [distance along the chain, segment the left turns onto]
        for (let i = 1; i < chain.length; i++) {
            const a = chain[i - 1], b = chain[i];
            if (!a || !b || !a.geometry || !b.geometry) return null;
            const tr = signedTurn(a, b);
            if (tr === null) return null;
            cum += tr;
            if (tr <= CFG.leftLeft.leftMin) lefts.push([off, b.id]);
            if (i < chain.length - 1) off += segLength(b);
        }
        return { cum, off, lefts, mids };
    }
    async function findLeftLeft(feederIds, exitIds, blockedIds) {
        const L = CFG.leftLeft;
        const cache = new Map();
        const get = async (id) => {
            if (!cache.has(id)) cache.set(id, await sdk.DataModel.Segments.getById({ segmentId: id }));
            return cache.get(id);
        };
        // Nearest routes first. A segment reached again with about the same accumulated turn is not explored twice,
        // otherwise the many ways around a busy interchange use up the search before the real route is reached.
        const seen = new Set();
        const frontier = [];
        for (const id of feederIds) {
            const f = await get(id);
            if (f && f.geometry) frontier.push({ seg: f, dist: 0, cum: 0, depth: 0, firstLeft: null, firstLeftId: null });
        }
        let visits = 0;
        while (frontier.length && visits < L.maxVisits) {
            frontier.sort((a, b) => a.dist - b.dist);
            const cur = frontier.shift();
            visits++;
            if (cur.depth >= L.maxDepth) continue;
            for (const t of await sdk.DataModel.Turns.getTurnsFromSegment({ segmentId: cur.seg.id })) {
                if (!t.isAllowed || blockedIds.has(t.toSegmentId)) continue;
                const next = await get(t.toSegmentId);
                if (!next || !next.geometry) continue;
                const ex = await expandTurn(cur.seg, t, blockedIds, get);
                if (!ex) continue;
                const cum = cur.cum + ex.cum;
                // Where along the route the lefts happen (end of the segment we are leaving, plus any segments inside a junction box).
                // The distance from the first left to the last left is the cross street between them; it only grows, so too long = drop it.
                let firstLeft = cur.firstLeft, firstLeftId = cur.firstLeftId, span = cur.lastSpan || 0;
                for (const [off, onto] of ex.lefts) {
                    const at = cur.dist + off;
                    if (firstLeft === null) { firstLeft = at; firstLeftId = onto; }   // firstLeftId: the segment the first left turns onto
                    span = at - firstLeft;
                }
                if (span > L.maxCross) continue;
                // The segment the turnaround exits onto is where the routes meet again, so its own length does not count.
                const nearLeft = firstLeft !== null && firstLeft <= L.longFirstLeft;
                if (exitIds.has(next.id)) {
                    if (cum >= L.minTotal && cum <= L.maxTotal && (cur.dist <= L.maxMeters || nearLeft)) return { firstLeftId };
                    continue;
                }
                const dist = cur.dist + ex.off + segLength(next);
                if (dist > (nearLeft ? L.longMeters : L.maxMeters)) continue;
                const key = next.id + '|' + Math.round(cum / 20) + (nearLeft ? '|n' : '');   // span is not part of the key: with it, busy interchanges used up the visit budget before reaching a route 570 m away
                if (seen.has(key)) continue;
                seen.add(key);
                frontier.push({ seg: next, dist, cum, depth: cur.depth + 1, firstLeft, firstLeftId, lastSpan: span });
            }
        }
        return false;
    }

    // ---------- the rules ----------
    function review(res, text) {
        res.status = 'review';
        res.note = text;
        return res;
    }

    // Turn angle (degrees, 0 = straight on) worked out from the two segments' geometry at the shared node.
    // The SDK does not expose the angle WME itself uses, so this is an estimate from the last/first leg.
    function legBearing(coords, atEnd) {
        const n = coords.length;
        const [a, b] = atEnd ? [coords[n - 2], coords[n - 1]] : [coords[0], coords[1]];
        return Math.atan2((b[0] - a[0]) * Math.cos(b[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI;
    }
    async function turnAngle(t) {
        const from = await sdk.DataModel.Segments.getById({ segmentId: t.fromSegmentId });
        const to = await sdk.DataModel.Segments.getById({ segmentId: t.toSegmentId });
        if (!from || !to) return null;
        const inHeading = legBearing(from.geometry.coordinates, t.fromSegmentFwd) + (t.fromSegmentFwd ? 0 : 180);
        const outHeading = legBearing(to.geometry.coordinates, !t.toSegmentFwd) + (t.toSegmentFwd ? 0 : 180);
        return ((outHeading - inHeading + 540) % 360) - 180;
    }

    // One result per turnaround (a single segment, or a chain of Turnaround segments).
    // ---------- speed limit ----------
    // In or out of the project scope: if every segment into the turnaround and every segment out of it have the same
    // speed limit (in the direction of travel), the turnaround gets that exact value. If they differ, or any has none,
    // it is left alone. A Ramp carries no speed limit, so none is copied onto one. Returns only what has to change.
    async function slChanges(members) {
        if (!updateSL || !members.every((m) => m.isAtoB !== m.isBtoA)) return [];   // one-way only
        const idSet = new Set(members.map((m) => m.id));
        const ins = [], outs = [];
        for (const m of members) {
            // a one-way turnaround is entered at its start and left at its end
            const start = m.isAtoB ? m.fromNodeId : m.toNodeId;
            const end = m.isAtoB ? m.toNodeId : m.fromNodeId;
            for (const [node, turns, key, list] of [
                [start, await sdk.DataModel.Turns.getTurnsToSegment({ segmentId: m.id }), 'fromSegmentId', ins],
                [end, await sdk.DataModel.Turns.getTurnsFromSegment({ segmentId: m.id }), 'toSegmentId', outs],
            ]) {
                for (const t of turns) {
                    if (!t.isAllowed || idSet.has(t[key])) continue;
                    const seg = await sdk.DataModel.Segments.getById({ segmentId: t[key] });
                    if (!seg) return [];                                            // not loaded: do not guess
                    if (seg.fromNodeId !== node && seg.toNodeId !== node) continue;
                    const towardNode = list === ins;
                    list.push((seg.toNodeId === node) === towardNode ? seg.fwdSpeedLimit : seg.revSpeedLimit);
                }
            }
        }
        const all = [...ins, ...outs];
        if (!ins.length || !outs.length || all.some((v) => !v) || new Set(all).size !== 1) return [];
        const out = [];
        for (const m of members) {
            const field = m.isAtoB ? 'fwdSpeedLimit' : 'revSpeedLimit';
            if (m[field] !== all[0]) out.push({ id: m.id, changes: { [field]: all[0] } });
        }
        return out;
    }
    // A Ramp turnaround carries no speed limit, in or out of scope: clear what is set on each segment that is, or is
    // about to be, a Ramp. typeOf gives the type the segment will have.
    function rampClears(members, typeOf) {
        if (!updateSL || !slClearOk) return [];
        const out = [];
        for (const m of members) {
            if (typeOf(m) !== CFG.rampType) continue;
            const changes = {};
            for (const k of ['fwdSpeedLimit', 'revSpeedLimit']) if (m[k]) changes[k] = null;
            if (Object.keys(changes).length) out.push({ id: m.id, changes });
        }
        return out;
    }
    // adds the changes in extra to list, one entry per segment
    function mergeChanges(list, extra) {
        for (const e of extra) {
            const p = list.find((x) => x.id === e.id);
            if (p) Object.assign(p.changes, e.changes); else list.push({ id: e.id, changes: { ...e.changes } });
        }
        return list;
    }
    const speedOf = (list) => { for (const p of list) { const v = p.changes.fwdSpeedLimit || p.changes.revSpeedLimit; if (v) return v; } return null; };
    const mph = (kmh) => Math.round(kmh / 1.609344);
    // only locks and speed limits: not a project change, so a companion is not told about it
    const isMinorOnly = (list) => list.every((p) => Object.keys(p.changes).every((k) => ['lockRank', 'fwdSpeedLimit', 'revSpeedLimit'].includes(k)));

    // A turnaround with nothing to copy is outside the scope: only a low lock and the speed limit are fixed. null = neither.
    async function lowLockFix(res, members, why) {
        const ups = [];
        for (const seg of members) {
            const min = minLock(seg.roadType);
            if (min !== undefined && seg.lockRank < min) ups.push({ id: seg.id, changes: { lockRank: min } });
        }
        const locks = ups.map((p) => p.changes.lockRank);
        const isRamp = members.some((m) => m.roadType === CFG.rampType);
        const sl = isRamp ? rampClears(members, (m) => m.roadType) : await slChanges(members);
        mergeChanges(ups, sl);
        if (!ups.length) return null;
        for (const p of ups) if (!(await sdk.DataModel.Segments.hasPermissions({ segmentId: p.id }))) return review(res, "Can't edit (locked or outside area)");
        res.perSegment = ups;
        res.turnFixes = [];
        res.lockOnly = true;
        res.chg = [];
        res.want = [];
        const parts = [];
        if (locks.length) {
            const lock = 'L' + (Math.max(...locks) + 1);
            res.chg.push('lock'); res.want.push({ k: 'lock', v: lock }); parts.push('Lock: ' + lock);
        }
        if (sl.length) {
            res.speedLimit = speedOf(sl);
            res.slClear = isRamp;
            res.chg.push('sl:' + (isRamp ? 'none' : mph(res.speedLimit)));
            res.want.push({ k: 'sl', v: isRamp ? 'none' : 'SL ' + mph(res.speedLimit) });
            parts.push('Speed limit: ' + (isRamp ? 'none' : mph(res.speedLimit) + ' mph'));
        }
        res.summary = (members.length > 1 ? members.length + ' segments · ' : '') + parts.join(' · ') + ' · ' + why;
        res.status = 'fix';
        return res;
    }

    async function evaluateGroup(members, force) {
        const ids = members.map((m) => m.id);
        const res = { key: Math.min(...ids), ids, status: 'ok', note: '', perSegment: [], summary: '' };
        {   // what it looks like now (first segment of the chain), for the simple state line in the panel
            const m0 = members[0] || {};
            const kmh = m0.isAtoB === false && m0.isBtoA ? m0.revSpeedLimit : (m0.fwdSpeedLimit || m0.revSpeedLimit);
            res.cur = {
                type: m0.roadType,
                plus: m0.routingRoadType !== null && m0.routingRoadType !== undefined && m0.routingRoadType !== m0.roadType,
                sl: kmh ? Math.round(kmh / 1.609344) : null,
                lock: typeof m0.lockRank === 'number' ? m0.lockRank + 1 : null,
            };
        }

        // The two outer ends of the chain: nodes touched by exactly one segment of the chain.
        const touch = new Map();
        for (const m of members) {
            for (const k of ['fromNodeId', 'toNodeId']) touch.set(m[k], (touch.get(m[k]) || 0) + 1);
        }
        const endNodes = [...touch].filter(([, count]) => count === 1).map(([nodeId]) => nodeId);
        if (endNodes.length < 2) return review(res, 'Could not find two ends for this turnaround.');

        // Frontage road = NAMED segments at the outer ends. Unnamed ones are at grade connectors; ignore them.
        const idSet = new Set(ids);
        const neighbors = [];
        const endHasUsable = [];
        const namedIds = new Set(); // named frontage/ramp segments feeding the turnaround
        const unnamedOnly = []; // ends with connectors but no named road
        const fallback = [];    // all neighbors, used only when no end has a named road
        const psEndSegs = [];   // Primary Streets at an end that has no ramp / Minor / Major (that end's road is a Primary Street)
        for (const nodeId of endNodes) {
            const node = await sdk.DataModel.Nodes.getById({ nodeId });
            const here = [];
            const everyone = []; // named and unnamed neighbours at this end
            let anyHere = false;
            for (const sid of (node && node.connectedSegmentIds) || []) {
                if (idSet.has(sid)) continue;
                const other = await sdk.DataModel.Segments.getById({ segmentId: sid });
                if (!other) return review(res, 'Not fully loaded, pan to rescan');
                if (turnStreetIds.has(other.primaryStreetId)) continue;
                everyone.push(other);
                anyHere = true;
                if (!(await streetNameOf(other))) continue;
                here.push(other);
                namedIds.add(other.id);
            }
            if (!here.length) {
                if (!anyHere) return review(res, 'Nothing connected at one end');
                unnamedOnly.push(nodeId);
            }
            // A ramp that branches off the frontage road at this end ("to Loop 1 S") does not decide the type
            // when a Minor/Major Highway is there too. Ramps only count at an end that has nothing else usable.
            // Unnamed connectors count for this test too, so an unnamed Minor Hwy beside a ramp still wins.
            const hasHighway = everyone.some((n) => CFG.typeOrder.includes(n.roadType) && n.roadType !== CFG.rampType);
            const kept = hasHighway ? here.filter((n) => n.roadType !== CFG.rampType) : here;
            fallback.push(...(hasHighway ? everyone.filter((n) => n.roadType !== CFG.rampType) : everyone));
            neighbors.push(...kept);
            endHasUsable.push(kept.some((n) => CFG.typeOrder.includes(n.roadType)));
            if (!endHasUsable[endHasUsable.length - 1]) psEndSegs.push(...kept.filter((n) => n.roadType === CFG.primaryStreetType));
        }

        // No named road at either end (only unnamed connectors): use those, but only as an override.
        if (!neighbors.length) neighbors.push(...fallback);
        const allTypes = new Set(neighbors.map((n) => n.roadType));
        if (allTypes.size === 1 && allTypes.has(CFG.streetType)) {
            const low = await lowLockFix(res, members, 'street to street, type not changed');
            if (low) return low;
            res.summary = 'Street to street, left as is';
            return res;
        }
        // Primary Street on every side: the turnaround becomes a Primary Street too.
        const primaryOnly = allTypes.size === 1 && allTypes.has(CFG.primaryStreetType);
        // Otherwise only Ramp / Minor / Major segments count as the road to copy. Anything else at an end
        // (a cross street such as Uhland Rd meeting the frontage road) is ignored.
        const usable = primaryOnly ? neighbors : neighbors.filter((n) => CFG.typeOrder.includes(n.roadType));
        // Ends that disagree (a Minor/Major Hwy at one end, a Primary Street at the other) make this act like an at grade
        // connector, not a turnaround: the lowest type wins (the Primary Street) and no left | left is needed for it.
        let agc = !primaryOnly && usable.length > 0 && psEndSegs.length > 0;
        if (agc) usable.push(...psEndSegs);
        if (!usable.length) {
            return (await lowLockFix(res, members, 'no ramp or highway at either end')) || review(res, 'No ramp or highway at either end');
        }
        // One end with nothing usable (for example a Street): can be applied, but only as an override.
        const noNamedEnd = unnamedOnly.length === endNodes.length;      // only unnamed connectors at every end
        const override = noNamedEnd;   // an end with nothing usable is fine as long as the other end has a Ramp/Minor/Major to copy
        const types = new Set(usable.map((n) => n.roadType));
        // Lowest type among the usable neighbors at both ends.
        let targetType = primaryOnly ? CFG.primaryStreetType : (agc ? [CFG.rampType, CFG.primaryStreetType, 7, 6] : CFG.typeOrder).find((t) => types.has(t));

        // Left | left check: the type only has to match the frontage road when Waze could otherwise route a
        // left, then a left, instead of using the turnaround.
        const feederSet = new Set();
        const exitSet = new Set();
        for (const m of members) {
            for (const t of await sdk.DataModel.Turns.getTurnsToSegment({ segmentId: m.id })) {
                if (t.isAllowed && !idSet.has(t.fromSegmentId)) feederSet.add(t.fromSegmentId);
            }
            for (const t of await sdk.DataModel.Turns.getTurnsFromSegment({ segmentId: m.id })) {
                if (t.isAllowed && !idSet.has(t.toSegmentId)) exitSet.add(t.toSegmentId);
            }
        }
        // Every segment that feeds the turnaround and every segment it exits onto is a Ramp: it is a ramp connector, so it stays a
        // Ramp whatever frontage road is at the ends (the ramps decide, not the road they branch from). No left | left needed.
        if (feederSet.size && exitSet.size) {
            let allRamps = true;
            for (const sid of [...feederSet, ...exitSet]) {
                const o = await sdk.DataModel.Segments.getById({ segmentId: sid });
                if (!o || o.roadType !== CFG.rampType) { allRamps = false; break; }
            }
            if (allRamps) { targetType = CFG.rampType; agc = true; }
        }
        // The turnaround is only the first piece of a crossover: it exits onto a connector ("to Loop 1604 E", or a ramp) that then
        // joins the other frontage road (a diverging diamond, for example). That connector IS the left | left, so this acts like an
        // at grade connector: type, +1, speed limit and lock stay as they are and it is never offered back as a Street.
        if (!agc && feederSet.size && exitSet.size) {
            for (const sid of exitSet) {
                const o = await sdk.DataModel.Segments.getById({ segmentId: sid });
                if (!o) continue;
                const nm = (await streetNameOf(o)) || '';
                if (o.roadType === CFG.rampType || (/^to\s/i.test(nm) && o.roadType !== CFG.streetType)) { agc = true; break; }
            }
        }
        const leftLeft = feederSet.size && exitSet.size ? await findLeftLeft(feederSet, exitSet, idSet) : false;
        // Mixed road types at the two ends (for example Minor Hwy / Ramp) are no longer a review: the lowest type wins, as set in typeOrder.
        // The search ran and found no immediate left | left: leadership says these turnarounds are not to be touched,
        // so nothing at all is changed (not even the U-turn prompt). The row is only listed so it is not a surprise.
        if (force === 'putback' || (force !== 'upgrade' && !agc && feederSet.size && exitSet.size && !leftLeft)) {
            // Only turnarounds an editor changed since 1 Nov 2026 are offered back, and only to how they were on that date.
            // One mapped some other way "forever" is left alone. Only done when the user ticks the row's box (an override row).
            const revert = [];
            const lockUps = [];                           // locks below the minimum: raised whether or not anything is put back
            let first = null;
            for (const seg of members) {
                const b = await sinceCutoff(seg.id);
                if (!b) {
                    const min = minLock(seg.roadType);
                    if (min !== undefined && seg.lockRank < min) lockUps.push({ id: seg.id, changes: { lockRank: min } });
                    continue;
                }
                const changes = {};
                if ('type' in b && b.type !== null && b.type !== seg.roadType) changes.roadType = b.type;
                const t = changes.roadType !== undefined ? changes.roadType : seg.roadType;
                // Lock: a put-back lowers only a Street (to L1) or a Primary Street (to L2). Any other type keeps its lock, whatever
                // it was on 1 Nov. A lock below the minimum is raised, which is not part of putting anything back.
                if (STD_LOCK[t] !== undefined && (changes.roadType !== undefined || 'lock' in b) && seg.lockRank > STD_LOCK[t]) changes.lockRank = STD_LOCK[t];
                const min = minLock(t);
                if (min !== undefined && changes.lockRank === undefined && seg.lockRank < min) lockUps.push({ id: seg.id, changes: { lockRank: min } });
                // Routing only follows the road type when it is empty (null). Send it only when it truly has to change:
                // WME refuses a routing type that does not match the segment while the type is changing with it.
                const eff = seg.routingRoadType ?? t;
                const wantRoute = 'route' in b ? (b.route ?? t) : eff;
                if (wantRoute !== eff) changes.routingRoadType = wantRoute;
                if (Object.keys(changes).length) { revert.push({ id: seg.id, changes }); if (!first) first = { b, changes }; }
            }
            if (revert.length) {                          // something is put back: the lock raises go with it
                for (const u of lockUps) {
                    const p = revert.find((x) => x.id === u.id);
                    if (p) p.changes.lockRank = u.changes.lockRank; else revert.push(u);
                }
            }
            // Going back to (or already) a Ramp: its entry turn must carry a U-turn instruction
            const endsRamp = members.every((m) => { const p = revert.find((x) => x.id === m.id); return (p && p.changes.roadType !== undefined ? p.changes.roadType : m.roadType) === CFG.rampType; });
            const uFix = endsRamp ? await uTurnFixesFor(members, idSet, namedIds) : [];
            // Speed limit applies here too, judged on what each segment will be (never onto a Ramp)
            const typeAfter = (m) => { const p = revert.find((x) => x.id === m.id); return p && p.changes.roadType !== undefined ? p.changes.roadType : m.roadType; };
            const willBeRamp = members.some((m) => typeAfter(m) === CFG.rampType);
            const sl = willBeRamp ? rampClears(members, typeAfter) : await slChanges(members);
            const slSpeed = speedOf(sl);
            const slValue = willBeRamp ? 'none' : slSpeed && mph(slSpeed);
            const slWant = willBeRamp ? 'none' : 'SL ' + slValue;
            const slText = sl.length ? 'Speed limit: ' + (willBeRamp ? 'none' : slValue + ' mph') : '';
            const lockRanks = lockUps.map((p) => p.changes.lockRank);
            if (sl.length) {
                res.speedLimit = slSpeed;
                res.slClear = willBeRamp;
                mergeChanges(revert.length ? revert : lockUps, sl);
            }
            if (!revert.length && lockUps.length && force !== 'putback') {
                for (const p of lockUps) if (!(await sdk.DataModel.Segments.hasPermissions({ segmentId: p.id }))) return review(res, "Can't edit (locked or outside area)");
                const lock = lockRanks.length ? 'L' + (Math.max(...lockRanks) + 1) : '';
                res.perSegment = lockUps;
                res.turnFixes = uFix;
                res.lockOnly = !uFix.length;              // a companion (the Queue) is not told: a lock fix is not a project change
                res.chg = [];
                res.want = [];
                if (lock) { res.chg.push('lock'); res.want.push({ k: 'lock', v: lock }); }
                if (sl.length) { res.chg.push('sl:' + slValue); res.want.push({ k: 'sl', v: slWant }); }
                if (uFix.length) res.chg.push('turn');
                if (uFix.length) res.want.push({ k: 'turn', v: 'Turn: U-turn' });
                res.summary = (ids.length > 1 ? ids.length + ' segments · ' : '') + [lock ? 'Lock: ' + lock : '', slText, uFix.length ? 'Turn: U-turn' : ''].filter(Boolean).join(' · ') + ' · no left | left, type not changed';
                res.status = 'fix';
                return res;
            }
            if (!revert.length && !uFix.length && force === 'putback') return review(res, 'The history shows nothing since 1 Nov to put back. Change it by hand');
            if (!revert.length && uFix.length) {
                for (const m of members) if (!(await sdk.DataModel.Segments.hasPermissions({ segmentId: m.id }))) return review(res, "Can't edit (locked or outside area)");
                res.perSegment = [];
                res.turnFixes = uFix;
                res.chg = ['turn'];
                res.want = [{ k: 'turn', v: 'Turn: U-turn' }];
                res.summary = (ids.length > 1 ? ids.length + ' segments · ' : '') + 'Ramp turnaround: Turn: U-turn';
                res.status = 'fix';
                return res;
            }
            if (!revert.length) {
                res.info = true; // nothing to do and nothing wrong: listed, but it does not count or turn the icon red
                res.noChange = true;
                return review(res, 'Outside the project scope due to no left | left\nLeft as is');
            }
            const backText = (first.changes.roadType !== undefined ? ' to ' + typeName(first.changes.roadType) : '') + (first.changes.lockRank !== undefined ? ', L' + (first.changes.lockRank + 1) : '');
            if (!force) {
                res.status = 'review';
                res.overridable = true;
                res.revert = true;
                res.note = 'Outside the project scope due to no left | left\nChanged ' + first.b.on + ' by ' + first.b.by + '\nRevert to prior configuration';
                res.want = [];
                if (first.changes.roadType !== undefined) res.want.push({ k: 'type', v: first.changes.roadType });
                if (first.changes.lockRank !== undefined) res.want.push({ k: 'lock', v: 'L' + (first.changes.lockRank + 1) });
                if (sl.length) res.want.push({ k: 'sl', v: slWant });
                for (const f of uFix) res.want.push({ k: 'turn', v: f.label });
                res.reason = 'No left | left';
                return res;
            }
            for (const p of revert) {
                if (!(await sdk.DataModel.Segments.hasPermissions({ segmentId: p.id }))) return review(res, "Can't edit (locked or outside area)");
            }
            res.perSegment = revert;
            res.turnFixes = uFix;
            res.revert = true;
            res.chg = uFix.length ? ['rev', 'turn'] : ['rev'];
            if (sl.length) res.chg.push('sl:' + slValue);
            res.summary = (ids.length > 1 ? ids.length + ' segments · ' : '') + 'Revert:' + backText + ' as of 1 Nov (no immediate left | left)' + (slText ? ' · ' + slText : '');
            res.status = 'fix';
            return res;
        }

        // Lock goal: L5, or this editor's own maximum if lower.
        const lockGoal = Math.min(CFG.targetLockRank, userRank);

        // +1 routing. For a turnaround that becomes a Minor Highway (frontage road): it gets +1 to Major Highway only when the
        // Minor Highway segments that feed it have +1 AND the first left of the left | left (which can be several turns later)
        // turns onto a Major Highway. Otherwise it should have no +1. The SDK cannot clear a +1 (null is refused), so "no +1"
        // means routing equal to the road's own type. Other turnaround types keep the old rule (copy the frontage's +1 when
        // every named frontage segment has the same one).
        const MAJOR = 6;
        let targetRoute = null;
        let copyRoute = false;
        const up = force === 'upgrade';               // you chose to upgrade it although there is no left | left
        if (up && targetType === CFG.streetType) return review(res, 'The roads at its ends give nothing to upgrade to. Change it by hand');
        if (up && !leftLeft && !agc && targetType === 7) {
            targetRoute = targetType; copyRoute = true;        // no left | left means no +1
        } else if (leftLeft && targetType === 7) {
            const feeders = [];
            for (const fid of feederSet) { const f = await sdk.DataModel.Segments.getById({ segmentId: fid }); if (f) feeders.push(f); }
            const minorFeeders = feeders.filter((f) => f.roadType === 7);
            const feedersPlusOne = minorFeeders.length > 0 && minorFeeders.every((f) => f.routingRoadType === MAJOR);
            const leftSeg = leftLeft.firstLeftId ? await sdk.DataModel.Segments.getById({ segmentId: leftLeft.firstLeftId }) : null;
            const leftMajor = !!leftSeg && leftSeg.roadType === MAJOR;
            const wantPlusOne = feedersPlusOne && leftMajor;
            targetRoute = wantPlusOne ? MAJOR : targetType;
            copyRoute = true;
        } else if (agc) {
            targetRoute = null; copyRoute = false;      // routing is left alone on a connector between different road types
        } else {
            const routes = new Set(usable.map((n) => n.routingRoadType));
            targetRoute = routes.size === 1 ? [...routes][0] : null;
            copyRoute = targetRoute !== null && targetRoute !== undefined && targetRoute !== targetType;
        }

        res.noPlus = copyRoute && targetRoute === targetType;
        res.blankIds = members.filter(isBlankRoute).map((m) => m.id);
        for (const seg of members) {
            if (!leftLeft && !agc && !up) {      // no left | left: type and routing are left alone, a low lock is still raised
                const min = minLock(seg.roadType);
                if (min !== undefined && seg.lockRank < min) res.perSegment.push({ id: seg.id, changes: { lockRank: min } });
                continue;
            }
            const changes = {};
            if (seg.roadType !== targetType) changes.roadType = targetType;
            if (seg.lockRank < lockGoal) changes.lockRank = lockGoal;
            if (copyRoute) {
                // "no +1" is satisfied by nothing set or by routing equal to the road's own (new) type
                const have = seg.routingRoadType === null || seg.routingRoadType === undefined ? targetType : seg.routingRoadType;
                if (have !== targetRoute) changes.routingRoadType = targetRoute;
            }
            if (Object.keys(changes).length) res.perSegment.push({ id: seg.id, changes });
        }

        // The turn from the frontage road onto the turnaround (only the first segment of the chain has one)
        // should be allowed and carry the U-turn instruction. The SDK can read the instruction but updateTurn()
        // cannot change it, so the fix drives WME's own Turn menu (see setTurnInstruction).
        // If several frontage segments enter the turnaround, a turn that is already U-turn settles it; with none
        // set and more than one candidate the script cannot tell which one, so that is left for a hand fix.
        const entryTurns = [];
        let turnBlocked = false;
        for (const m of members) {
            const turns = await sdk.DataModel.Turns.getTurnsToSegment({ segmentId: m.id });
            for (const t of turns) {
                if (idSet.has(t.fromSegmentId)) continue;
                // A one-way turnaround can only be entered at its start. A turn at the far end goes against the
                // one-way direction, so it is never enabled and is not a real entry.
                const feeder = await sdk.DataModel.Segments.getById({ segmentId: t.fromSegmentId });
                const shared = feeder && [m.fromNodeId, m.toNodeId].find((n) => n === feeder.fromNodeId || n === feeder.toNodeId);
                const legal = (m.isAtoB && m.isBtoA) || (m.isAtoB && shared === m.fromNodeId) || (m.isBtoA && shared === m.toNodeId);
                if (!legal) continue;
                if (!namedIds.has(t.fromSegmentId)) continue;
                if (!t.isAllowed) { turnBlocked = true; continue; }
                entryTurns.push(t);
            }
        }
        const hasUTurn = entryTurns.some((t) => t.instructionOpCode === CFG.uTurnOpCode);
        const turnFixes = [];
        let turnAmbiguous = false;
        if (!hasUTurn && entryTurns.length === 1) turnFixes.push({ turnId: entryTurns[0].id, fromSegmentId: entryTurns[0].fromSegmentId, opCode: CFG.uTurnOpCode, label: 'Turn: U-turn' });
        else if (!hasUTurn && entryTurns.length > 1) turnAmbiguous = true;
        res.turnFixes = turnFixes;

        const clears = rampClears(members, (m) => (!leftLeft && !agc && !up ? m.roadType : targetType));
        if (clears.length) { mergeChanges(res.perSegment, clears); res.slClear = true; }
        const keepsRamp = !leftLeft && !agc && !up && members.some((m) => m.roadType === CFG.rampType);   // type not changed here
        if (targetType !== CFG.rampType && !keepsRamp) {
            const sl = await slChanges(members);
            if (sl.length) { mergeChanges(res.perSegment, sl); res.speedLimit = speedOf(sl); }
        }

        if (!res.perSegment.length && !turnFixes.length) {
            const turnIssues = [];
            if (!leftLeft && !agc && !up) turnIssues.push('Outside the project scope due to no left | left\nLeft as is');
            if (turnBlocked) turnIssues.push('Entry turn not enabled');
            if (turnAmbiguous) turnIssues.push('Several entry turns, none U-turn. Set by hand');
            if (turnIssues.length) return review(res, turnIssues.join(' '));
            res.summary = 'Already matches';
            return res;
        }

        const parts = [];
        const lockSet = Math.max(-1, ...res.perSegment.map((p) => (p.changes.lockRank === undefined ? -1 : p.changes.lockRank)));
        res.lockOnly = !leftLeft && !agc && !up && !turnFixes.length && isMinorOnly(res.perSegment);
        if (res.perSegment.some((p) => p.changes.roadType !== undefined)) parts.push('Type: ' + typeName(targetType));
        if (res.perSegment.some((p) => p.changes.lockRank !== undefined)) {
            parts.push('Lock: L' + (lockSet + 1) + (lockSet === userRank && userRank < CFG.targetLockRank ? ' (your max)' : ''));
        }
        if (res.perSegment.some((p) => p.changes.routingRoadType !== undefined)) parts.push(targetRoute === targetType ? 'Routing: remove +1' : 'Routing: +1 to ' + typeName(targetRoute));
        if (res.perSegment.some((p) => p.changes.fwdSpeedLimit !== undefined || p.changes.revSpeedLimit !== undefined)) parts.push(res.slClear ? 'Speed limit: none' : 'Speed limit: ' + Math.round(res.speedLimit / 1.609344) + ' mph');
        // Short tokens for the Queue list: type:<abbr>, lock, rt:+1 / rt:-1, sl:<mph>, turn
        const abbr = { 1: 'St', 2: 'PS', 4: 'Rp', 6: 'MH', 7: 'mH' };
        res.chg = [];
        if (res.perSegment.some((p) => p.changes.roadType !== undefined)) res.chg.push('type:' + (abbr[targetType] || '?'));
        if (res.perSegment.some((p) => p.changes.lockRank !== undefined)) res.chg.push('lock');
        if (res.perSegment.some((p) => p.changes.routingRoadType !== undefined)) res.chg.push(targetRoute === targetType ? 'rt:-1' : 'rt:+1');
        if (res.perSegment.some((p) => p.changes.fwdSpeedLimit !== undefined || p.changes.revSpeedLimit !== undefined)) res.chg.push('sl:' + (res.slClear ? 'none' : Math.round(res.speedLimit / 1.609344)));
        if (turnFixes.length) res.chg.push('turn');
        res.want = [];                                  // what Apply would change, for the green / amber line
        if (res.perSegment.some((p) => p.changes.roadType !== undefined)) res.want.push({ k: 'type', v: targetType });
        if (res.perSegment.some((p) => p.changes.routingRoadType !== undefined)) res.want.push({ k: 'plus', v: targetRoute === targetType ? 'remove +1' : '+1' });
        if (res.perSegment.some((p) => p.changes.fwdSpeedLimit !== undefined || p.changes.revSpeedLimit !== undefined)) res.want.push({ k: 'sl', v: res.slClear ? 'none' : 'SL ' + Math.round(res.speedLimit / 1.609344) });
        if (res.perSegment.some((p) => p.changes.lockRank !== undefined)) res.want.push({ k: 'lock', v: 'L' + (lockSet + 1) });
        for (const f of turnFixes) res.want.push({ k: 'turn', v: f.label });
        for (const f of turnFixes) parts.push(f.label);
        if (!leftLeft && !agc && !up) parts.push('no left | left, type not changed');
        // Not fixable by the script: shown so it is not forgotten.
        if (turnAmbiguous) parts.push('also set the U-turn by hand (several turns lead in)');
        if (turnBlocked) parts.push('turn onto it is not enabled');
        res.summary = (ids.length > 1 ? ids.length + ' segments · ' : '') + parts.join(' · ');

        // All or nothing: if any segment of the chain is not editable, flag the whole thing.
        for (const p of res.perSegment) {
            const allowed = await sdk.DataModel.Segments.hasPermissions({ segmentId: p.id });
            if (!allowed) return review(res, "Can't edit (locked or outside area)");
        }

        if (noNamedEnd && !force && res.perSegment.length) { res.quiet = true; res.status = 'review'; return res; }   // only unnamed connectors at every end: not worth a warning (one named end is enough to decide), left out of the list
        if (override && !force && res.perSegment.length) {
            const found = [...allTypes].map(typeName).join(' / ');
            res.status = 'review';
            res.overridable = true;
            res.note = (noNamedEnd ? 'No named road at either end, only unnamed connectors' : 'One end has no Ramp/Minor/Major Highway') + ' (found: ' + found + '). Would apply: ' + res.summary + '. Check the box to override.';
            return res;
        }
        res.status = 'fix';
        return res;
    }

    // ---------- turn instruction (driven through WME's own Turn menu) ----------
    // The SDK has no way to change a turn's instruction (updateTurn only does allow/restrict/guidance), so this
    // selects the incoming segment, hovers the turn arrow to open the Turn menu and sets its "Voice prompt".
    // The edit goes through WME itself, so it stays unsaved and undoable like any other change.
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    async function waitFor(fn, ms) {
        const end = Date.now() + ms;
        for (;;) {
            const v = fn();
            if (v) return v;
            if (Date.now() > end) return null;
            await sleep(80);
        }
    }
    function fireMouse(el, types) {
        const r = el.getBoundingClientRect();
        const o = { bubbles: true, cancelable: true, composed: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, view: window };
        for (const t of types) el.dispatchEvent(new MouseEvent(t, o));
    }
    const LEAVE = ['mouseout', 'mouseleave', 'pointerout', 'pointerleave'];
    const HOVER = ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove'];
    // A leftover Turn menu would belong to some other turn, so close any before opening ours.
    async function closeTurnMenus() {
        document.querySelectorAll('.arrow[data-id]').forEach((a) => fireMouse(a, LEAVE));
        return !!(await waitFor(() => !document.querySelector('#opcode-select'), 1500));
    }
    async function setTurnInstruction(turnId, fromSegmentId, opCode) {
        sdk.Editing.setSelection({ selection: { ids: [fromSegmentId], objectType: 'segment' } });
        // WME only draws turn arrows from zoom 17 up, and only near the view. So centre on the turn first, then
        // zoom in, then wait for its arrow (the view is put back after Apply).
        const arrowSel = '.arrow[data-id="' + turnId + '"]';
        let arrow = (await sdk.Map.getZoomLevel()) >= CFG.turnMinZoom ? await waitFor(() => document.querySelector(arrowSel), oneView ? 2500 : 800) : null;
        if (!arrow) {
            const turn = await sdk.DataModel.Turns.getById({ turnId });
            const a = await sdk.DataModel.Segments.getById({ segmentId: fromSegmentId });
            const b = turn && (await sdk.DataModel.Segments.getById({ segmentId: turn.toSegmentId }));
            const nodeId = a && b && [a.fromNodeId, a.toNodeId].find((n) => n === b.fromNodeId || n === b.toNodeId);
            const node = nodeId && (await sdk.DataModel.Nodes.getById({ nodeId }));
            if (node && node.geometry) {
                const [lon, lat] = node.geometry.coordinates;
                await sdk.Map.setMapCenter({ lonLat: { lon, lat } });
            }
            if ((await sdk.Map.getZoomLevel()) < CFG.turnMinZoom) await sdk.Map.setZoomLevel({ zoomLevel: CFG.turnMinZoom });
            await sleep(600);
            sdk.Editing.setSelection({ selection: { ids: [fromSegmentId], objectType: 'segment' } }); // reselect once the view settled
            arrow = await waitFor(() => document.querySelector(arrowSel), 5000);
        }
        if (!arrow) return false;
        // The map is still settling right after a move or zoom, so a first try can be missed. Retry a few times.
        for (let attempt = 0; attempt < 3; attempt++) {
            await sleep(attempt === 0 ? 500 : 800);
            const el = document.querySelector(arrowSel);
            if (!el || !(await closeTurnMenus())) continue;
            fireMouse(el, HOVER);
            const sel = await waitFor(() => document.querySelector('#opcode-select'), 3000);
            if (!sel) continue;
            sel.value = opCode;
            sel.dispatchEvent(new CustomEvent('change', { bubbles: true, composed: true, detail: { value: opCode } }));
            sel.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
            let ok = false;
            for (let i = 0; i < 25 && !ok; i++) {
                await sleep(120);
                const t = await sdk.DataModel.Turns.getById({ turnId });
                ok = !!t && t.instructionOpCode === opCode;
            }
            await closeTurnMenus();
            if (ok) return true;
        }
        return false;
    }

    // ---------- applying (never saves) ----------
    let oneView = false;      // true while several turnarounds are being worked from one zoomed-in view
    // Where to centre so that every one of these turnarounds is on screen at the turn-arrow zoom, or null if they do not all
    // fit (or nothing among them needs a turn set, so there is no zooming to save).
    async function sharedView(rows, mode, zoom) {
        if (rows.length < 2 || zoom >= CFG.turnMinZoom) return null;
        let turnsNeeded = 0;
        const pts = [];
        for (const row of rows) {
            const members = await loadMembers(row.ids);
            if (!members) return null;
            for (const m of members) pts.push(...m.geometry.coordinates);
            const res = await evaluateGroup(members, mode === 'upgrade' || mode === 'putback' ? mode : (mode === 'apply' && row.revert) || forced.has(row.key));
            if (res.status === 'fix') turnsNeeded += (res.turnFixes || []).length;
        }
        if (!turnsNeeded) return null;
        const lons = pts.map((c) => c[0]), lats = pts.map((c) => c[1]);
        const w = Math.min(...lons), e = Math.max(...lons), so = Math.min(...lats), n = Math.max(...lats);
        const ext = await sdk.Map.getMapExtent();                       // [west, south, east, north] at the zoom you are at
        const shrink = Math.pow(2, zoom - CFG.turnMinZoom);             // how much of that is left at the turn zoom
        const fits = e - w <= (ext[2] - ext[0]) * shrink * 0.8 && n - so <= (ext[3] - ext[1]) * shrink * 0.8;
        return fits ? { lon: (w + e) / 2, lat: (so + n) / 2 } : null;
    }
    // ---------- routing shown as "Unchanged" ----------
    // "No +1" is stored by the SDK as routing equal to the road's own type, which WME treats the same as empty but its edit panel
    // then shows NO button selected. The SDK refuses null, so a segment is set back to a true "Unchanged" the way an editor does it:
    // select it and press the middle chip of "Routing road type" in the edit panel. The result is read back from the data model.
    // Only routing that equals the road's own type is touched; a real +1 or -1 never is.
    function findRoutingUnchangedChip() {
        const root = document.querySelector('#segment-edit-general');
        if (!root) return null;
        const sels = [...root.querySelectorAll('wz-chip-select')].filter((c) => c.querySelectorAll('wz-checkable-chip').length === 3);
        const pick = sels.find((c) => /unchanged/i.test(c.querySelectorAll('wz-checkable-chip')[1].textContent)) ||
            sels.find((c) => /rout/i.test((c.closest('.form-group') || c.parentElement || {}).textContent || ''));
        return pick ? pick.querySelectorAll('wz-checkable-chip')[1] : null;
    }
    // TEMPORARY fast path (until WME drops W, due 5 Jan 2027 and it has slipped before): while W exists, UpdateObject with routingRoadType null
    // (batched in one MultiAction) clears every target segment in a single undoable edit, with no selecting or clicking. All guarded: any
    // segment not read back as empty falls through to the button press. Nothing here runs once W or its actions are gone.
    let updateObjectCls, multiActionCls;
    async function clearRoutingFast(list) {
        const cleared = new Set();
        try {
            const w = window.W;
            if (!w || !w.model || !w.model.segments || !w.model.actionManager || typeof window.require !== 'function') return cleared;
            if (updateObjectCls === undefined) { try { updateObjectCls = window.require('Waze/Action/UpdateObject'); } catch (e) { updateObjectCls = null; } }
            if (multiActionCls === undefined) { try { multiActionCls = window.require('Waze/Action/MultiAction'); } catch (e) { multiActionCls = null; } }
            if (!updateObjectCls) return cleared;
            const actions = [], valid = [];
            for (const id of list) {
                const seg = w.model.segments.getObjectById(id);
                if (seg) { actions.push(new updateObjectCls(seg, { routingRoadType: null })); valid.push(id); }
            }
            if (!actions.length) return cleared;
            if (actions.length === 1) w.model.actionManager.add(actions[0]);
            else if (multiActionCls) w.model.actionManager.add(new multiActionCls(actions));
            else for (const a of actions) w.model.actionManager.add(a);
            for (const id of valid) {
                const g = await sdk.DataModel.Segments.getById({ segmentId: id });
                if (g && (g.routingRoadType === null || g.routingRoadType === undefined)) cleared.add(id);
            }
        } catch (e) { /* the button press below takes over */ }
        return cleared;
    }
    async function clearRoutingDisplay(ids) {
        const want = [];
        for (const id of new Set(ids)) {
            const g = await sdk.DataModel.Segments.getById({ segmentId: id });
            if (g && g.routingRoadType !== null && g.routingRoadType !== undefined && g.routingRoadType === g.roadType
                && (await sdk.DataModel.Segments.hasPermissions({ segmentId: id }))) want.push(id);
        }
        if (!want.length) return 0;
        const cleared = await clearRoutingFast(want);
        if (cleared.size === want.length) return cleared.size;
        const press = async (list) => {
            await sdk.Editing.setSelection({ selection: { ids: list, objectType: 'segment' } });
            let chip = null;
            for (let i = 0; i < 30 && !chip; i++) { await sleep(100); chip = findRoutingUnchangedChip(); }
            if (!chip) return;
            chip.click();
            for (let i = 0; i < 20 && !list.every((id) => cleared.has(id)); i++) {
                await sleep(100);
                for (const id of list) {
                    if (cleared.has(id)) continue;
                    const g = await sdk.DataModel.Segments.getById({ segmentId: id });
                    if (g && (g.routingRoadType === null || g.routingRoadType === undefined)) cleared.add(id);
                }
            }
        };
        const left = want.filter((i) => !cleared.has(i));
        await press(left);
        for (const id of left.filter((i) => !cleared.has(i))) await press([id]);   // anything the group press missed, one at a time
        if (cleared.size < want.length) console.warn(LOG, 'routing display not cleared on', want.filter((i) => !cleared.has(i)));
        return cleared.size;
    }
    async function fixRoutingDisplay() {
        if (applying) return;
        const ids = results.filter((r) => r.status === 'ok' && r.noPlus).flatMap((r) => r.blankIds || []);
        if (!ids.length) return;
        if (!(await sdk.Editing.isEditingAllowed())) { setNote('Editing is not allowed right now.'); return; }
        applying = true; updateApplyButton();
        ui.blankBtn.classList.add('wsta-pressed');
        let n = 0;
        try { n = await clearRoutingDisplay(ids); } catch (e) { console.warn(LOG, 'routing display', e); }
        applying = false;
        ui.blankBtn.classList.remove('wsta-pressed');
        try { await sdk.Editing.clearSelection(); } catch (e) { /* ignore */ }
        setNote('Routing shown as Unchanged on ' + n + ' of ' + ids.length + ' segment(s). Not saved yet: save in WME.');
        scheduleScan(300);
    }
    // segments whose "no +1" is stored as routing equal to the road's own type (shown with no button selected)
    const isBlankRoute = (m) => m.routingRoadType !== null && m.routingRoadType !== undefined && m.routingRoadType === m.roadType;

    async function applyGroup(ids, force) {
        nameCache.clear();
        const members = await loadMembers(ids);
        if (!members) throw new Error('segment not loaded');
        const res = await evaluateGroup(members, force);
        if (res.status !== 'fix') return { skipped: true, note: res.status === 'ok' ? 'already matches' : res.note };

        for (const p of res.perSegment) {
            try {
                await sdk.DataModel.Segments.updateSegment({ segmentId: p.id, ...p.changes });
            } catch (e) {
                const rest = Object.fromEntries(Object.entries(p.changes).filter(([, v]) => v !== null));
                if (Object.keys(rest).length === Object.keys(p.changes).length) throw e;   // not a clear that failed
                slClearOk = false;                                                          // WME will not clear a speed limit: stop offering it
                console.warn(LOG, 'could not clear a speed limit', e);
                if (Object.keys(rest).length) await sdk.DataModel.Segments.updateSegment({ segmentId: p.id, ...rest });
            }
        }
        for (const t of res.turnFixes || []) {
            if (!(await setTurnInstruction(t.turnId, t.fromSegmentId, t.opCode))) {
                throw new Error('could not set the turn instruction on ' + t.turnId);
            }
        }

        if (res.noPlus || res.revert) {   // no +1 should read as Unchanged in the edit panel
            try { await clearRoutingDisplay(ids); } catch (e) { console.warn(LOG, 'could not set routing to Unchanged', e); }
        }

        // Verify; if a segment field did not stick, retry the leftovers one at a time.
        let again = await evaluateGroup(await loadMembers(ids), force);
        if (again.status === 'fix' && again.perSegment.length) {
            for (const p of again.perSegment) {
                for (const [field, value] of Object.entries(p.changes)) {
                    try { await sdk.DataModel.Segments.updateSegment({ segmentId: p.id, [field]: value }); } catch (e) { console.warn(LOG, p.id, field, e); }
                }
            }
            again = await evaluateGroup(await loadMembers(ids), force);
        }
        if (again.status === 'fix') throw new Error('could not apply: ' + again.summary);
        return { done: true, lockOnly: !!res.lockOnly, segments: res.perSegment.length, turns: (res.turnFixes || []).length };
    }

    async function applyChecked(only, mode) {
        // mode (from the Queue): 'apply' = the recommendation, a put-back included; 'upgrade' / 'putback' = your choice against it
        const fail = (note) => { if (mode) emit('apply-failed', { ids: only, note }); };
        if (applying) return fail('the Assist is still applying something else');
        // a companion (the Queue) can ask for one turnaround only: that row is applied if it is a plain fix, whatever is ticked
        const wanted = (r) => r.ids.some((i) => only.includes(String(i)));
        let rows = !Array.isArray(only) ? results.filter(picked) : results.filter((r) => wanted(r) && (r.status === 'fix' || (mode === 'apply' && r.revert)));
        if (mode === 'upgrade' || mode === 'putback') {
            const listed = results.find(wanted);
            const ids = listed ? listed.ids : only.map(Number);
            rows = [{ ids, key: listed ? listed.key : ids.join(','), revert: mode === 'putback' }];
        }
        if (!rows.length) return fail('the Assist has nothing it can apply on this one');
        if (!(await sdk.Editing.isEditingAllowed())) {
            setNote('Editing is not allowed right now.');
            return fail('editing is not allowed right now');
        }
        applying = true;
        updateApplyButton();
        const view = { zoom: await sdk.Map.getZoomLevel(), center: await sdk.Map.getMapCenter() };
        let done = 0;
        let segs = 0;
        let turns = 0;
        const problems = [];
        const appliedGroups = [];
        const revertedGroups = [];
        try {   // all on one screen at the turn zoom: go there once and stay until they are all done
            const center = await sharedView(rows, mode, view.zoom);
            if (center) {
                await sdk.Map.setMapCenter({ lonLat: center });
                await sdk.Map.setZoomLevel({ zoomLevel: CFG.turnMinZoom });
                await sleep(1500);
                oneView = true;
            }
        } catch (e) { console.warn(LOG, 'could not set one view for all of them', e); }
        for (const row of rows) {
            try {
                const r = await applyGroup(row.ids, mode === 'upgrade' || mode === 'putback' ? mode : (mode === 'apply' && row.revert) || forced.has(row.key));
                if (r.done) { done += 1; segs += r.segments; turns += r.turns || 0; if (!r.lockOnly) { appliedGroups.push(row.ids); if (row.revert) revertedGroups.push(row.ids); } } else problems.push(row.key + ': ' + r.note);
            } catch (e) {
                problems.push(row.key + ': ' + (e && e.message ? e.message : e));
            }
            try {   // setting a turn zooms in; go back to the view you were in so the next row sees everything that was loaded
                if (!oneView && (await sdk.Map.getZoomLevel()) !== view.zoom) { await sdk.Map.setZoomLevel({ zoomLevel: view.zoom }); await sdk.Map.setMapCenter({ lonLat: view.center }); await sleep(500); }
            } catch (e) { /* the final restore below tries again */ }
        }
        applying = false;
        oneView = false;
        try { // setting a turn may have zoomed in; put the view back
            if ((await sdk.Map.getZoomLevel()) !== view.zoom) await sdk.Map.setZoomLevel({ zoomLevel: view.zoom });
            await sdk.Map.setMapCenter({ lonLat: view.center });
        } catch (e) { console.warn(LOG, 'could not restore the view', e); }
        try { await sdk.Editing.clearSelection(); } catch (e) { console.warn(LOG, 'could not clear the selection', e); } // setting turns selects segments
        if (!holdOpen) closePanel(); // the list goes away once the changes are applied (a companion can ask to keep it open)
        if (done) { closeCleanUntil = Date.now() + 15000; emit('applied', { groups: appliedGroups, reverted: revertedGroups }); }
        else fail(problems.join('; ') || 'nothing was changed');
        let msg = 'Applied ' + done + ' of ' + rows.length + ' turnaround(s), ' + segs + ' segment(s)' + (turns ? ' and ' + turns + ' turn(s)' : '') + ' changed. Not saved yet: save in WME.';
        if (problems.length) {
            msg += ' Problems: ' + problems.join('; ');
            console.warn(LOG, 'problems', problems);
        }
        setNote(msg);
        scheduleScan(300);
    }

    // ---------- UI (modelled on WME Place Assist / Segment Importer) ----------
    // A U-turn sign: rounded sign edge, inner border, thick U arrow whose stem is on the right and
    // whose arrowhead points down on the left (a left-hand U-turn).
    function iconSvg(w, h) {
        return '<svg viewBox="0 0 22 24" width="' + w + '" height="' + h + '" fill="none" stroke="currentColor" ' +
            'stroke-linecap="butt" stroke-linejoin="round" aria-hidden="true">' +
            '<rect x="0.9" y="0.9" width="20.2" height="22.2" rx="3" stroke-width="1.6"/>' +
            '<rect x="3.4" y="3.4" width="15.2" height="17.2" rx="1.8" stroke-width="1.1"/>' +
            '<path d="M14.6 18.6V10.6A3.6 3.6 0 0 0 7.4 10.6V13.4" stroke-width="3"/>' +
            '<path d="M4.4 12.8H10.4L7.4 18.2Z" fill="currentColor" stroke="none"/></svg>';
    }

    const CSS = `
    .wsta-bar{position:fixed;z-index:999990;display:flex;align-items:center;gap:4px;padding:3px 6px 3px 2px;
      background:#fff;border-radius:10px;box-shadow:0 3px 12px rgba(0,0,0,.35);color:#333;user-select:none;
      font:13px/1.3 "Rubik","Helvetica Neue",Arial,sans-serif}
    .wsta-bar.wsta-hidden{display:none}
    .wsta-grip{cursor:grab;padding:4px;color:#999;font-size:16px;line-height:1;touch-action:none}
    .wsta-grip:active{cursor:grabbing}
    .wsta-status{position:relative;width:34px;height:34px;padding:0;border-radius:50%;border:2px solid #c4c8cc;
      background:#fff;color:#6b7280;display:flex;align-items:center;justify-content:center;cursor:pointer}
    .wsta-status.red{border-color:#d93025;color:#d93025;animation:wsta-pulse 1.6s ease-out infinite}
    .wsta-status.amber{border-color:#f29900;color:#c77700}
    .wsta-status.green{border-color:#1a7f37;color:#1a7f37}
    .wsta-badge{position:absolute;top:-6px;right:-6px;min-width:16px;height:16px;padding:0 3px;border-radius:8px;
      box-sizing:border-box;background:#d93025;color:#fff;font-size:10px;font-weight:700;line-height:16px;
      text-align:center;display:none}
    .wsta-badge.wsta-on{display:block}
    .wsta-badge.wsta-good{background:#1a7f37}
    .wsta-min{border:0;background:none;cursor:pointer;font-size:18px;line-height:1;color:#666;padding:2px 6px}
    .wsta-fab{position:relative;width:40px;height:40px;border-radius:50%;background:#fff;color:#6b7280;
      box-shadow:0 2px 6px rgba(0,0,0,.3);display:none;align-items:center;justify-content:center;cursor:pointer}
    .wsta-fab.show{display:flex}
    .wsta-fab.floating{position:fixed;right:12px;top:66%;z-index:999990}
    .wsta-fab.amber{color:#c77700}
    .wsta-fab.green{color:#1a7f37}
    .wsta-fab.red{color:#d93025}
    .wsta-panel{position:absolute;top:calc(100% + 6px);left:0;width:370px;display:none;background:#fff;
      border:1px solid #dadce0;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.35);padding:8px;cursor:default}
    .wsta-panel.wsta-open{display:block}
    .wsta-summary{font-weight:600;margin-bottom:6px}
    .wsta-opts{display:block;cursor:pointer;user-select:none;white-space:nowrap}
    .wsta-summary{padding-right:26px}
    .wsta-gear{position:absolute;top:6px;right:6px;width:22px;height:22px;padding:0;border:0;background:none;color:#666;cursor:pointer;border-radius:4px;display:flex;align-items:center;justify-content:center}
    .wsta-gear:hover{background:#eef1f3}
    .wsta-gear:active{box-shadow:inset 0 2px 4px rgba(0,0,0,.25);transform:translateY(1px)}
    .wsta-setbox{display:none;position:absolute;top:30px;right:6px;z-index:2;background:#fff;border:1px solid #dadce0;border-radius:6px;box-shadow:0 3px 10px rgba(0,0,0,.3);padding:6px 10px}
    .wsta-setbox.wsta-open{display:block}
    .wsta-list{max-height:42vh;overflow:auto;border-top:1px solid #e3e8ec}
    .wsta-row{display:flex;gap:6px;align-items:flex-start;padding:5px 2px;border-bottom:1px solid #eef1f3}
    .wsta-row input{margin-top:2px}
    .wsta-actions button.wsta-pressed{box-shadow:inset 0 2px 4px rgba(0,0,0,.3);transform:translateY(1px)}
    .wsta-row.wsta-active{background:#e8f0fe;box-shadow:inset 3px 0 0 #1a73e8}
    .wsta-row a{color:#0b66c3;cursor:pointer;text-decoration:underline;white-space:nowrap;flex:none;width:92px;overflow:hidden;text-overflow:ellipsis}
    .wsta-note{color:#8a5b00;white-space:pre-line}
    .wsta-green{white-space:pre-line}
    .wsta-why{color:#8a5b00;margin-top:1px}
    .wsta-why2{color:#8a5b00;font-size:10px;line-height:1.25}
    .wsta-green .wsta-why,.wsta-green .wsta-why2{color:#1a7f37}
    .wsta-text{flex:1;min-width:0}
    .wsta-state{display:flex;align-items:center;flex-wrap:wrap;color:#000;font-weight:600}
    .wsta-slot{display:inline-block;white-space:nowrap;flex:none;box-sizing:border-box;overflow:visible}
    .wsta-state,.wsta-want{flex-wrap:nowrap}.wsta-s-type{width:42px}.wsta-s-plus{width:62px}.wsta-s-sl{width:54px}.wsta-s-lock{width:30px}
    .wsta-sign{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:30px;background:#fff;color:#000;border:1.5px solid #000;border-radius:3px;line-height:1;vertical-align:middle}
    .wsta-sign-t{font-size:5px;font-weight:700;letter-spacing:0;white-space:normal;text-align:center;width:20px;line-height:5.5px}
    .wsta-sign-n{font-size:14px;font-weight:700;margin-top:1px}
    .wsta-turn{margin-left:8px}
    .wsta-chain{font-weight:normal;color:#666;font-size:11px}
    .wsta-want{display:flex;align-items:center;flex-wrap:wrap;margin-top:2px}
    .wsta-green{color:#1a7f37;font-weight:600}
    .wsta-lock{display:inline-block;box-sizing:border-box;min-width:24px;padding:0 4px;text-align:center;border-radius:4px;color:#fff;font-size:11px;font-weight:700;line-height:18px}
    .wsta-pill{display:inline-block;box-sizing:border-box;width:36px;text-align:center;padding:0;border-radius:12px;border:1px solid rgba(0,0,0,.25);font-size:11px;font-weight:700;line-height:18px;color:#222}
    .wsta-review .wsta-note{color:#8a5300}
    .wsta-actions{display:flex;gap:6px;margin-top:8px}
    .wsta-actions button{border:1px solid #dadce0;background:#f4f6f8;border-radius:4px;padding:3px 8px;cursor:pointer}
    .wsta-actions .wsta-primary{margin-left:auto;background:#1a73e8;border-color:#1a73e8;color:#fff;font-weight:600}
    .wsta-actions button:disabled{opacity:.5;cursor:default}
    .wsta-status,.wsta-min,.wsta-fab,.wsta-actions button{transition:box-shadow .08s,transform .08s}
    .wsta-status:hover,.wsta-fab:hover{box-shadow:0 2px 6px rgba(0,0,0,.35)}
    .wsta-min:hover{background:#eef1f3;border-radius:4px}
    .wsta-actions button:not(:disabled):hover{box-shadow:0 1px 4px rgba(0,0,0,.3)}
    .wsta-status:active,.wsta-fab:active,.wsta-min:active,.wsta-actions button:not(:disabled):active{
      box-shadow:inset 0 2px 5px rgba(0,0,0,.45)!important;transform:translateY(1px);animation:none}
    @keyframes wsta-pulse{0%{box-shadow:0 0 0 0 rgba(217,48,37,.5)}70%,100%{box-shadow:0 0 0 7px rgba(217,48,37,0)}}
    `;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function buildUi() {
        const style = el('style');
        style.id = 'wsta-style';
        style.textContent = CSS;
        document.head.appendChild(style);

        // Top-bar card: grip, round status button, minimize, drop-down list.
        ui.bar = el('div', 'wsta-bar');
        ui.grip = el('span', 'wsta-grip', '⋮');
        ui.grip.title = 'Drag to move';
        ui.status = el('button', 'wsta-status');
        ui.status.type = 'button';
        ui.status.innerHTML = iconSvg(18, 20); // static markup only
        ui.badge = el('span', 'wsta-badge');
        ui.status.appendChild(ui.badge);
        ui.minBtn = el('button', 'wsta-min', '−');
        ui.minBtn.type = 'button';
        ui.minBtn.title = 'Minimize to an icon in the stack of buttons on the right of the map';

        ui.panel = el('div', 'wsta-panel');
        ui.summary = el('div', 'wsta-summary');
        ui.list = el('div', 'wsta-list');
        const actions = el('div', 'wsta-actions');
        ui.allBtn = el('button', null, 'All');
        ui.noneBtn = el('button', null, 'None');
        ui.applyBtn = el('button', 'wsta-primary', 'Apply');
        ui.blankBtn = el('button', null, 'Fix routing display');
        ui.blankBtn.title = 'Routing is stored as no +1 but the edit panel shows no button selected. This presses Unchanged on those segments (nothing else changes, not saved).';
        ui.blankBtn.style.display = 'none';
        for (const b of [ui.allBtn, ui.noneBtn, ui.applyBtn, ui.blankBtn]) b.type = 'button';
        actions.append(ui.allBtn, ui.noneBtn, ui.blankBtn, ui.applyBtn);
        const opts = el('label', 'wsta-opts');
        ui.slBox = el('input');
        ui.slBox.type = 'checkbox';
        ui.slBox.checked = updateSL;
        opts.append(ui.slBox, document.createTextNode(' Update speed limits'));
        opts.title = 'When on, a turnaround gets the speed limit its inbound and outbound segments share, in or out of scope. When off, speed limits are never changed.';
        ui.slBox.addEventListener('change', () => {
            updateSL = ui.slBox.checked;
            store.set('updateSL', updateSL);
            scheduleScan(0);
        });
        // Settings gear at the top right of the panel: opens a small box with the one setting
        ui.gear = el('button', 'wsta-gear');
        ui.gear.type = 'button';
        ui.gear.title = 'Settings';
        ui.gear.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
        ui.setBox = el('div', 'wsta-setbox');
        ui.setBox.append(opts);
        ui.gear.addEventListener('click', () => ui.setBox.classList.toggle('wsta-open'));
        ui.panel.append(ui.gear, ui.setBox, ui.summary, ui.list, actions);

        ui.bar.append(ui.grip, ui.status, ui.minBtn, ui.panel);
        document.body.appendChild(ui.bar);

        // Minimized state: a round icon in WME's right-hand stack of map buttons (or floating if not found).
        ui.fab = el('div', 'wsta-fab');
        ui.fab.setAttribute('role', 'button');
        ui.fab.innerHTML = iconSvg(22, 24);
        ui.fabBadge = el('span', 'wsta-badge');
        ui.fab.appendChild(ui.fabBadge);
        const stack = document.querySelector('.overlay-buttons-container.top');
        if (stack) {
            stack.appendChild(ui.fab);
        } else {
            ui.fab.classList.add('floating');
            document.body.appendChild(ui.fab);
        }

        const pos = store.get('pos', { left: Math.max(0, window.innerWidth - 380), top: 0 });
        placeBar(pos.left, pos.top);
        setMinimized(!!store.get('minimized', false));

        ui.status.addEventListener('click', () => ui.panel.classList.toggle('wsta-open'));
        ui.fab.addEventListener('click', () => setMinimized(false));
        ui.minBtn.addEventListener('click', () => setMinimized(true));
        ui.allBtn.addEventListener('click', () => {
            excluded.clear(); persistExcluded();
            results.filter((r) => r.overridable && !r.revert).forEach((r) => forced.add(r.key)); // reverts are only ever ticked one by one
            render();
        });
        ui.noneBtn.addEventListener('click', () => {
            results.filter((r) => r.status === 'fix').forEach((r) => excluded.add(r.key));
            forced.clear();
            persistExcluded();
            render();
        });
        ui.applyBtn.addEventListener('click', applyChecked);
        ui.blankBtn.addEventListener('click', fixRoutingDisplay);
        enableDrag();
    }

    function setMinimized(flag) {
        closePanel();
        ui.bar.classList.toggle('wsta-hidden', flag);
        ui.fab.classList.toggle('show', flag);
        store.set('minimized', flag);
    }

    function closePanel() {
        if (ui.panel) ui.panel.classList.remove('wsta-open');
    }

    function placeBar(left, top) {
        const maxLeft = Math.max(0, window.innerWidth - (ui.bar.offsetWidth || 90));
        const maxTop = Math.max(0, window.innerHeight - 50);
        ui.bar.style.left = Math.max(0, Math.min(left, maxLeft)) + 'px';
        ui.bar.style.top = Math.max(0, Math.min(top, maxTop)) + 'px';
    }

    function enableDrag() {
        let start = null;
        ui.grip.addEventListener('mousedown', (e) => {
            start = { x: e.clientX, y: e.clientY, left: ui.bar.offsetLeft, top: ui.bar.offsetTop };
            e.preventDefault();
        });
        document.addEventListener('mousemove', (e) => {
            if (!start) return;
            placeBar(start.left + e.clientX - start.x, start.top + e.clientY - start.y);
        });
        document.addEventListener('mouseup', () => {
            if (!start) return;
            start = null;
            store.set('pos', { left: ui.bar.offsetLeft, top: ui.bar.offsetTop });
        });
    }

    function persistExcluded() {
        store.set('excluded', [...excluded].slice(-200));
    }

    function setNote(text) {
        note = { text, until: Date.now() + CFG.noteMs };
        renderTitles();
    }

    // Select the turnaround's segments and put them in the middle of the part of the map you can see
    // (the map's own center sits behind the sidebar, so a plain "center map" lands off to one side).
    async function showOnMap(ids) {
        try {
            await sdk.Editing.setSelection({ selection: { ids, objectType: 'segment' } });
            const members = await loadMembers(ids);
            if (!members) return;
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const m of members) {
                for (const c of m.geometry.coordinates) {
                    if (c[0] < minX) minX = c[0];
                    if (c[0] > maxX) maxX = c[0];
                    if (c[1] < minY) minY = c[1];
                    if (c[1] > maxY) maxY = c[1];
                }
            }
            const target = { lon: (minX + maxX) / 2, lat: (minY + maxY) / 2 };
            await sdk.Map.setMapCenter({ lonLat: target });
            const r = (await sdk.Map.getMapViewportElement()).getBoundingClientRect();
            const vis = { x: (r.left + Math.min(r.right, window.innerWidth)) / 2, y: (r.top + Math.min(r.bottom, window.innerHeight)) / 2 };
            const p = await sdk.Map.getPixelFromLonLat({ lonLat: target });
            const shifted = await sdk.Map.getLonLatFromPixel({ x: p.x + (p.x - vis.x), y: p.y + (p.y - vis.y) });
            await sdk.Map.setMapCenter({ lonLat: shifted });
        } catch (e) {
            console.warn(LOG, 'show on map failed', e);
        }
    }

    function updateApplyButton() {
        const n = results.filter(picked).length;
        ui.applyBtn.textContent = 'Apply';
        ui.applyBtn.disabled = applying || n === 0;
        const blank = results.filter((r) => r.status === 'ok' && r.noPlus).reduce((a, r) => a + (r.blankIds || []).length, 0);
        ui.blankBtn.style.display = blank ? '' : 'none';
        ui.blankBtn.textContent = 'Fix routing display (' + blank + ')';
        ui.blankBtn.disabled = applying;
    }

    function renderTitles() {
        if (!ui.bar) return;
        const fix = results.filter((r) => r.status === 'fix').length;
        const rev = results.filter((r) => r.status === 'review' && !r.info).length;
        let base;
        if (fix) base = fix + ' turnaround(s) need fixing' + (rev ? ' and ' + rev + ' to check' : '') + '. Click to review.';
        else if (rev) base = rev + ' turnaround(s) to check. Click to open.';
        else base = 'No turnaround segments need changing in view.' + (results.filter((r) => r.status === 'ok').length ? ' ' + results.filter((r) => r.status === 'ok').length + ' already match.' : '');
        const text = (note.text && Date.now() < note.until) ? note.text + ' | ' + base : base;
        ui.status.title = text;
        ui.fab.title = text;
    }

    function render() {
        if (!ui.bar) return;
        const fix = results.filter((r) => r.status === 'fix');
        const rev = results.filter((r) => r.status === 'review');
        const ok = results.filter((r) => r.status === 'ok');

        // Icon: red = something is known to be wrong, fix it (fix rows). Amber = worth a look (tick-to-apply and hand-check rows).
        // The number is both added up. Rows that are just "left alone" are listed but never count or colour the icon.
        const infoRows = rev.filter((r) => r.info);
        const check = rev.length - infoRows.length;
        const total = fix.length + check;
        // Nothing to fix or check: the number is how many are confirmed good (green badge) instead.
        const badgeText = total ? String(total) : (ok.length ? String(ok.length) : '');
        for (const b of [ui.badge, ui.fabBadge]) {
            b.textContent = badgeText;
            b.classList.toggle('wsta-on', badgeText !== '');
            b.classList.toggle('wsta-good', !total && ok.length > 0);
        }
        for (const b of [ui.status, ui.fab]) {
            b.classList.toggle('red', fix.length > 0);                   // known wrong, fix it
            b.classList.toggle('amber', fix.length === 0 && check > 0);  // worth a look
        }
        allGood = !tooFar && fix.length === 0 && check === 0;
        paintDone();
        renderTitles();

        if (tooFar) ui.summary.textContent = 'Zoom in to level ' + CFG.minScanZoom + ' or closer to check turnarounds'; else ui.summary.textContent = fix.length + ' to fix · ' + (rev.length - infoRows.length) + ' need review · ' +
            (infoRows.length ? infoRows.length + ' left alone · ' : '') + ok.length + ' already match';

        hoverStop(); // the rows are rebuilt, so a mouseleave would never arrive
        ui.list.textContent = '';
        for (const r of [...fix, ...rev]) {
            const row = el('div', 'wsta-row' + (r.status === 'review' ? ' wsta-review' : '') + (r.key === activeKey ? ' wsta-active' : ''));
            const box = el('input');
            box.type = 'checkbox';
            if (r.status === 'fix') {
                box.checked = !excluded.has(r.key);
                box.addEventListener('change', () => {
                    if (box.checked) excluded.delete(r.key); else excluded.add(r.key);
                    persistExcluded();
                    updateApplyButton();
                });
            } else if (r.overridable) {
                if (r.revert && !revertSeen.has(r.key)) { revertSeen.add(r.key); forced.add(r.key); }   // reverts start ticked, for rapid approval; untick to leave one
                box.checked = forced.has(r.key);
                box.addEventListener('change', () => {
                    if (box.checked) forced.add(r.key); else forced.delete(r.key);
                    updateApplyButton();
                });
            } else {
                box.disabled = true;
            }
            const link = el('a', null, r.ids.length > 1 ? r.ids[0] + ' +' + (r.ids.length - 1) : String(r.ids[0]));
            link.title = r.ids.length > 1 ? 'Show and select all ' + r.ids.length + ' segments of this turnaround (right-click to copy)' : 'Show and select this segment (right-click to copy the number)';
            link.addEventListener('click', () => {
                activeKey = r.key;
                emit('focus', { ids: r.ids });
                for (const x of ui.list.querySelectorAll('.wsta-row')) x.classList.remove('wsta-active');
                row.classList.add('wsta-active');
                showOnMap(r.ids);
            });
            const text = el('div', 'wsta-text');
            const cur = r.cur;
            if (cur) {
                const st = el('div', 'wsta-state');
                st.append(slot(typePill(cur.type), 'wsta-s-type'), slot(cur.plus ? '+1' : '', 'wsta-s-plus'), slot(cur.sl ? slSign(cur.sl) : '', 'wsta-s-sl'), slot(cur.lock ? lockChip(cur.lock) : '', 'wsta-s-lock'));
                if (r.ids.length > 1) st.append(el('span', 'wsta-chain', r.ids.length + ' seg'));
                text.append(st);
            }
            const want = el('div', r.status === 'fix' ? 'wsta-want wsta-green' : 'wsta-want wsta-note');
            if (r.status === 'fix' && r.want && r.want.length) {
                const by = (k) => r.want.find((w) => w.k === k);
                want.append(slot(by('type') ? typePill(by('type').v) : '', 'wsta-s-type'), slot(by('plus') ? (by('plus').v === 'remove +1' ? noPlus() : by('plus').v) : '', 'wsta-s-plus'),
                    slot(by('sl') ? (by('sl').v === 'none' ? 'no SL' : slSign(by('sl').v)) : '', 'wsta-s-sl'), slot(by('lock') ? lockChip(by('lock').v) : '', 'wsta-s-lock'));
                for (const w of r.want.filter((x) => x.k === 'turn')) want.append(el('span', 'wsta-turn', w.v));
            } else if (r.status === 'fix') {
                want.textContent = r.summary;
            } else if (r.noChange) {
                want.className = 'wsta-want wsta-green';                   // expected, nothing to do: green
                want.textContent = r.note;
            } else if (r.want && r.want.length) {                          // review row that shows what ticking the box would do
                const by = (k) => r.want.find((w) => w.k === k);
                want.append(slot(by('type') ? typePill(by('type').v) : '', 'wsta-s-type'), slot('', 'wsta-s-plus'), slot('', 'wsta-s-sl'), slot(by('lock') ? lockChip(by('lock').v) : '', 'wsta-s-lock'));
                if (r.reason && !String(r.note || '').includes('\n')) want.append(el('span', 'wsta-turn', r.reason));
            } else {
                want.textContent = r.note;
            }
            // Multi-line explanations: every line but the last is small (why, who changed it), the last is the recommendation
            const whyLines = (note) => { const ls = String(note).split('\n'); return [...ls.slice(0, -1).map((l) => el('div', 'wsta-why2', l)), el('div', 'wsta-why', ls[ls.length - 1])]; };
            if (r.noChange && String(r.note || '').includes('\n')) { want.textContent = ''; want.style.display = 'block'; want.append(...whyLines(r.note)); }
            text.append(want);
            if (r.status === 'review' && !r.noChange && r.want && r.want.length && String(r.note || '').includes('\n')) text.append(...whyLines(r.note));   // 'No left | left', then why it is left or put back, then who changed it
            link.addEventListener('contextmenu', (ev) => {   // right-click the number to copy it
                ev.preventDefault();
                const txt = r.ids.join(', ');
                const done = () => { link.title = 'Copied ' + txt; note.text = 'Copied ' + txt; note.until = Date.now() + 2500; renderTitles(); };
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => {});
                else { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (x) { /* ignore */ } t.remove(); }
            });
            row.dataset.ids = r.ids.join(',');
            row.append(box, link, text);
            row.addEventListener('mouseenter', () => hoverStart(r));
            row.addEventListener('mouseleave', hoverStop);
            ui.list.appendChild(row);
        }
        if (tooFar) ui.list.appendChild(el('div', 'wsta-row', 'Zoomed out too far. Zoom in to level ' + CFG.minScanZoom + ' or closer: the map does not load everything a check needs from here, so nothing is checked.'));
        else if (!fix.length && !rev.length) ui.list.appendChild(el('div', 'wsta-row', 'Nothing to change in this view.'));
        updateApplyButton();
    }

    init().catch((e) => console.error(LOG, 'init failed', e));
})();
