// ==UserScript==
// @name         WME Locksmith Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.18.02
// @description  Companion to WME Locksmith: builds ready-to-paste Discord relock posts, one per lock level above your own, and can relock the rest for you. Never saves.
// @author       TxAgBQ
// @license      MIT
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/user/editor*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Locksmith-Assist/WME-Locksmith-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Locksmith-Assist/WME-Locksmith-Assist.user.js
// ==/UserScript==

/*
 * Idea and inspiration: 100% Mikepedia.
 * Thanks to the WME Locksmith scripters (SkiDooGuy, JustinS83, Blaine "herrchin" Kahle and jm6087), whose script
 * makes all of this possible.
 *
 * How it works (WME SDK only; Locksmith itself is not modified):
 * When you open the panel it presses Locksmith's Scan, then presses Locksmith's Lock All as a "dry run":
 * while that click runs, the SDK's updateSegment only records what Locksmith wanted to do and changes nothing.
 * Segments change only when you press a Relock or Lower button, and nothing is ever saved.
 * Test area: segments in the city Jm6087TestBed treat every user as an L2. Everywhere else your own rank is used.
 */
(async function () {
    'use strict';

    const NAME = 'WME Locksmith Assist';
    const VERSION = (typeof GM_info !== 'undefined' && GM_info.script.version) || '';
    const ICON = 'data:image/jpeg;base64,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';
    const IDS = { scan: 'ls-Maual-Scan-Activate', lockAll: 'ls-Lock-All-Submit', rank: 'lsEnableIgnoreRank' };
    const STANDARDS = ['Street', 'PS', 'MinH', 'MajH', 'Rmp', 'Fwy'].map((n) => 'lsLock' + n + 'Select');
    const LEVELS = [1, 2, 3, 4, 5, 6];
    const TEST_AREA = { city: 'jm6087testbed', level: 2 };
    // roadType: [label, background, text] matching WME's road type buttons
    const TYPES = {
        1: ['St', '#ffffeb'], 2: ['PS', '#f0ea58'], 3: ['Fwy', '#c577d2'], 4: ['Rmp', '#b3bfb3'], 6: ['MH', '#45b8d1'],
        7: ['mH', '#69bf88'], 8: ['OR', '#e0d5c1'], 17: ['PR', '#beba6c'], 18: ['RR', '#c62925', '#fff'], 19: ['Rwy', '#fff'],
        20: ['PLR', '#ababab'], 22: ['Alley', '#e0e0e0'],
    };
    const FLASH = { red: '#ff0000', aqua: '#00ffff' };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    const store = {
        get(key, fallback) {
            try {
                const v = localStorage.getItem('wlapp.' + key);
                return v === null ? fallback : JSON.parse(v);
            } catch (e) { return fallback; }
        },
        set(key, value) {
            try { localStorage.setItem('wlapp.' + key, JSON.stringify(value)); } catch (e) { /* storage can be unavailable */ }
        },
    };
    const settings = { wrap: store.get('wrap', true), city: store.get('city', true), codes: store.get('codes', {}) };
    const code = (level) => (settings.codes[level] ?? ':lock' + level + ':');

    while (!window.SDK_INITIALIZED) await sleep(200);
    await window.SDK_INITIALIZED;
    const sdk = window.getWmeSdk({ scriptId: 'wme-locksmith-assist', scriptName: NAME, mode: 'async' });
    if (!(await sdk.State.isReady())) await sdk.Events.once({ eventName: 'wme-ready' });

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    const lockSvg = (level, size, color = '#c8102e') => '<svg viewBox="0 0 24 26" width="' + size + '" height="' + Math.round(size * 26 / 24) + '" aria-hidden="true">' +
        '<path d="M6.5 12V8a5.5 5.5 0 0 1 11 0v4" fill="none" stroke="' + color + '" stroke-width="3"/>' +
        '<rect x="2" y="11" width="20" height="14" rx="3" fill="' + color + '"/>' +
        (level ? '<text x="12" y="22.5" text-anchor="middle" font-size="12" font-weight="700" font-family="Arial" fill="#fff">' + Number(level) + '</text>' : '') +
        '</svg>';

    const APP_IMG = '<img class="wlsa-icon" alt="" draggable="false" src="' + ICON + '">';

    const CSS = `
    .wlsa-ui{font:13px/1.35 "Rubik","Helvetica Neue",Arial,sans-serif;color:#202124}
    .wlsa-bar{position:fixed;z-index:999991;display:flex;align-items:center;gap:4px;padding:3px 6px 3px 2px;background:#fff;
      border-radius:10px;box-shadow:0 3px 12px rgba(0,0,0,.35);user-select:none}
    .wlsa-hidden{display:none!important}
    .wlsa-grip{cursor:grab;padding:4px;color:#999;font-size:16px;line-height:1;touch-action:none}
    .wlsa-main,.wlsa-fab{position:relative;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;background:#fff}
    .wlsa-main{width:34px;height:34px;border:0;border-radius:9px}
    .wlsa-fab{width:40px;height:40px;border-radius:10px;border:0;box-shadow:0 2px 6px rgba(0,0,0,.3)}
    .wlsa-fab.floating{position:fixed;right:12px;top:65%;z-index:999991}
    .wlsa-badge{position:absolute;top:-6px;right:-6px;min-width:16px;height:16px;padding:0 3px;box-sizing:border-box;border-radius:8px;
      background:#202124;color:#fff;font-size:10px;font-weight:700;line-height:16px;text-align:center}
    .wlsa-badge:empty{display:none}
    .wlsa-icon{width:100%;height:100%;border-radius:10px;display:block;pointer-events:none}
    .wlsa-x{border:0;background:none;cursor:pointer;font-size:17px;line-height:1;color:#666;padding:3px 7px;border-radius:4px}
    .wlsa-pop{position:fixed;z-index:999992;width:290px;max-height:70vh;overflow:auto;background:#fff;border-radius:12px;
      box-shadow:0 6px 24px rgba(0,0,0,.35)}
    .wlsa-head{display:flex;align-items:center;gap:6px;padding:8px 8px 8px 12px;border-bottom:1px solid #e3e6e8;font-weight:600}
    .wlsa-head span{flex:1}
    .wlsa-row{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid #f0f1f2}
    .wlsa-row span{flex:1}
    .wlsa-row small{display:flex;flex-wrap:wrap;align-items:center;gap:3px 8px;margin-top:3px;color:#5f6368}
    .wlsa-row .wlsa-type{display:inline-flex;align-items:center;gap:3px;flex:none}
    .wlsa-chip{box-sizing:border-box;min-width:30px;padding:0 6px;border:1px solid rgba(0,0,0,.45);border-radius:10px;color:#000;
      font-size:11px;font-weight:700;line-height:17px;text-align:center}
    .wlsa-copy{border:1px solid #1a73e8;background:#1a73e8;color:#fff;border-radius:16px;padding:5px 14px;cursor:pointer;font-weight:600;min-width:86px}
    .wlsa-copy.done{background:#1e8e3e;border-color:#1e8e3e}
    .wlsa-msg{padding:10px 12px}
    .wlsa-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid #e3e6e8}
    .wlsa-top .wlsa-check{margin:0}
    .wlsa-msg.grey{color:#5f6368}.wlsa-msg.green{color:#1e7e34}.wlsa-msg.orange{color:#b06000}.wlsa-msg.red{color:#c5221f}
    .wlsa-main,.wlsa-fab,.wlsa-x,.wlsa-copy{transition:box-shadow .08s,transform .08s}
    .wlsa-main:hover,.wlsa-copy:hover{box-shadow:0 2px 6px rgba(0,0,0,.35)}
    .wlsa-main:active,.wlsa-fab:active,.wlsa-x:active,.wlsa-copy:active,.wlsa-pressed{box-shadow:inset 0 3px 7px rgba(0,0,0,.55)!important;transform:translateY(1px)}
    .wlsa-tab{padding:2px 0}
    .wlsa-title{display:flex;flex-direction:column;align-items:center;gap:6px;margin-bottom:12px;text-align:center}
    .wlsa-title img{width:96px;height:96px;border-radius:20px;box-shadow:0 2px 8px rgba(0,0,0,.3)}
    .wlsa-title b{display:block;font-size:14px}
    .wlsa-title small{color:#5f6368}
    .wlsa-title em{display:block;margin-top:2px;font-size:12px;color:#1a73e8}
    .wlsa-card{border:1px solid #e0e3e6;border-radius:10px;padding:8px 10px;margin-bottom:10px}
    .wlsa-card h4{margin:0 0 6px;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:#5f6368}
    .wlsa-check{display:flex;gap:8px;align-items:center;margin:5px 0;font-weight:400;cursor:pointer}
    .wlsa-check input{margin:0}
    .wlsa-code{display:flex;gap:8px;align-items:center;margin:4px 0}
    .wlsa-code input{flex:1;min-width:0;border:1px solid #c4c8cc;border-radius:6px;padding:3px 7px}
    .wlsa-note{font-size:11px;color:#5f6368;margin:0 0 2px 22px}
    .wlsa-nopopup{display:none!important}
    `;

    // ---------- Locksmith ----------
    const byId = (id) => document.getElementById(id);
    const locksmithReady = () => !!byId(IDS.lockAll) && !!byId(IDS.scan) &&
        STANDARDS.every((id) => { const s = byId(id); return !!s && s.value !== '' && s.value !== 'Auto'; });
    const total = (selector) => [...document.querySelectorAll(selector)].reduce((n, e) => n + (parseInt(e.textContent, 10) || 0), 0);
    const underCount = () => total('.ls-Seg-Quantity-Low');
    const overCount = () => total('.ls-Seg-Quantity-High');

    // Hide Locksmith's Lock All result popup, whichever button was used. Its other messages still show.
    function watchPopups() {
        new MutationObserver(() => {
            document.querySelectorAll('.toast-wazedev:not(.wlsa-nopopup)').forEach((t) => {
                if (/Locked \d+ segments|No segments out of standards/.test(t.textContent)) t.classList.add('wlsa-nopopup');
            });
        }).observe(document.body, { childList: true, subtree: true });
    }

    // Returns every segment Locksmith's Lock All would raise or lower. Writes nothing.
    async function dryRun(lockAllWorks) {
        const P = Object.getPrototypeOf(sdk.DataModel.Segments);
        const orig = { getAll: P.getAll, update: P.updateSegment, perm: P.hasPermissions };
        const unsavedBefore = await sdk.Editing.getUnsavedChangesCount();

        // 1. Scan, and prove that Locksmith's SDK calls pass through the methods we are about to replace.
        let hooked = 0;
        P.getAll = function (...a) { hooked++; return orig.getAll.apply(this, a); };
        try { byId(IDS.scan).click(); } finally { P.getAll = orig.getAll; }
        if (!hooked && !lockAllWorks) return []; // Locksmith's scan may be off for L1 and L2
        if (!hooked) throw new Error("Couldn't hook into Locksmith, so nothing was run. Press Locksmith's Scan and try again.");

        // 2. Lock All with writes blocked. click() runs Locksmith's handler to completion before it returns.
        const wanted = new Map();
        P.updateSegment = function (a) { if (a && a.lockRank !== undefined) wanted.set(a.segmentId, a.lockRank + 1); };
        P.hasPermissions = function () { return true; }; // so segments above your rank are listed too
        try {
            byId(IDS.lockAll).click();
        } finally {
            P.updateSegment = orig.update;
            P.hasPermissions = orig.perm;
        }
        await sleep(400);
        byId(IDS.scan).click(); // Locksmith thinks it locked them, so rescan to restore its counts and highlights

        if ((await sdk.Editing.getUnsavedChangesCount()) !== unsavedBefore) {
            throw new Error('Your unsaved edit count changed during the check. Use WME Undo before saving.');
        }
        const list = [];
        for (const [id, level] of wanted) {
            const seg = await sdk.DataModel.Segments.getById({ segmentId: id });
            const current = seg ? (seg.lockRank ?? 0) + 1 : 0;
            if (seg && level !== current) list.push({ id, level, current, seg });
        }
        return list;
    }


    // Locksmith's Lock All never plans a lock above the editor's own level: it caps the target at your level and skips
    // anything already locked higher. Those are exactly the segments you need to ask someone else to relock, so work
    // them out here from Locksmith's own standards dropdowns, the same values you see in its panel. Locksmith's Lock All
    // is switched off below L3, so for L1 and L2 editors this covers every segment that needs a higher lock.
    const STANDARD_BY_TYPE = { 1: 'lsLockStreetSelect', 2: 'lsLockPSSelect', 7: 'lsLockMinHSelect', 6: 'lsLockMajHSelect', 4: 'lsLockRmpSelect', 3: 'lsLockFwySelect' };

    async function needLocks(aboveLevel, known) {
        const standard = {};
        for (const [type, id] of Object.entries(STANDARD_BY_TYPE)) {
            const n = parseInt(byId(id)?.value, 10);
            if (n) standard[type] = n;
        }
        const [west, south, east, north] = await sdk.Map.getMapExtent();
        const found = [];
        for (const seg of await sdk.DataModel.Segments.getAll()) {
            const level = standard[seg.roadType];
            if (!level || level <= aboveLevel || seg.primaryStreetId == null || seg.hasClosures) continue;
            const current = (seg.lockRank ?? 0) + 1;
            if (current >= level) continue;
            const points = seg.geometry?.coordinates || [];
            if (!points.some(([x, y]) => x >= west && x <= east && y >= south && y <= north)) continue;
            const was = known.get(seg.id);
            if (was && was.level >= level) continue;
            found.push({ id: seg.id, level, current, seg });
        }
        return found;
    }

    // ---------- Posts ----------
    function permalink(items) {
        const points = items.flatMap((i) => i.seg.geometry.coordinates);
        const lons = points.map((p) => p[0]);
        const lats = points.map((p) => p[1]);
        const mid = (v) => (Math.min(...v) + Math.max(...v)) / 2;
        const span = Math.max(Math.max(...lons) - Math.min(...lons), (Math.max(...lats) - Math.min(...lats)) * 2, 0.0005);
        const zoom = Math.max(15, Math.min(18, Math.floor(Math.log2(360 * 900 / (256 * span)))));
        const env = new URLSearchParams(location.search).get('env') || 'usa';
        return 'https://www.waze.com/editor?env=' + encodeURIComponent(env) + '&lat=' + mid(lats).toFixed(5) +
            '&lon=' + mid(lons).toFixed(5) + '&zoomLevel=' + zoom + '&segments=' + items.map((i) => i.id).join(',');
    }

    async function cityName(items) {
        for (const item of items) {
            try {
                const address = await sdk.DataModel.Segments.getAddress({ segmentId: item.id });
                if (address?.city?.name) return address.city.name;
            } catch (e) { /* a segment without an address just has no city */ }
        }
        return '';
    }

    const postText = (level, city, link) => [code(level), city, settings.wrap ? '<' + link + '>' : link].filter(Boolean).join(' ');

    async function copy(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch (e) {
            const area = el('textarea');
            area.value = text;
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            area.remove();
            if (!ok) throw e;
        }
    }

    // ---------- Flashing the segments of the row under the mouse ----------
    let flashTimer = null;
    const flashLayer = (color) => 'wlsa-flash-' + color;

    async function buildLayers() {
        for (const [color, hex] of Object.entries(FLASH)) {
            await sdk.Map.addLayer({
                layerName: flashLayer(color),
                styleRules: [{ style: { strokeColor: hex, strokeWidth: 18, strokeOpacity: 0.85, strokeLinecap: 'round' } }],
            });
        }
    }

    async function stopFlash() {
        clearInterval(flashTimer);
        flashTimer = null;
        for (const color of Object.keys(FLASH)) await sdk.Map.removeAllFeaturesFromLayer({ layerName: flashLayer(color) });
    }

    let flashRun = 0;
    async function flash(items, color) {
        const run = ++flashRun;
        await stopFlash();
        if (run !== flashRun || !items) return;
        const layerName = flashLayer(color);
        await sdk.Map.addFeaturesToLayer({
            layerName,
            features: items.map((i) => ({ type: 'Feature', id: 'wlsa-' + i.id, geometry: i.seg.geometry, properties: {} })),
        });
        await sdk.Map.setLayerVisibility({ layerName, visibility: true });
        if (run !== flashRun) return;
        let on = true;
        clearInterval(flashTimer);
        flashTimer = setInterval(() => {
            on = !on;
            sdk.Map.setLayerVisibility({ layerName, visibility: on });
        }, 300);
    }

    // ---------- Floating button and drop-down panel ----------
    const ui = {};
    let busy = false;

    function placeBar(left, top) {
        const maxLeft = Math.max(0, window.innerWidth - (ui.bar.offsetWidth || 90));
        const maxTop = Math.max(0, window.innerHeight - 44);
        ui.bar.style.left = Math.max(0, Math.min(left, maxLeft)) + 'px';
        ui.bar.style.top = Math.max(0, Math.min(top, maxTop)) + 'px';
        placePop();
    }

    // Under the button; above it or shifted sideways when that would leave the screen.
    function placePop() {
        if (ui.pop.classList.contains('wlsa-hidden')) return;
        const bar = ui.bar.getBoundingClientRect();
        const h = ui.pop.offsetHeight;
        const w = ui.pop.offsetWidth;
        let top = bar.bottom + 6;
        if (top + h > window.innerHeight && bar.top - h - 6 >= 0) top = bar.top - h - 6;
        ui.pop.style.top = Math.max(0, Math.min(top, window.innerHeight - h)) + 'px';
        ui.pop.style.left = Math.max(0, Math.min(bar.left, window.innerWidth - w - 4)) + 'px';
    }

    function message(text, color) {
        ui.body.appendChild(el('div', 'wlsa-msg ' + color, text));
        placePop();
    }

    // A count and a road type button for each type in the row. Overlocked rows also show the current lock.
    function typeChips(items, showCurrent) {
        const groups = new Map();
        for (const i of items) {
            const current = showCurrent ? i.current : 0;
            const key = i.seg.roadType + ':' + current;
            const g = groups.get(key) || { type: i.seg.roadType, current, count: 0 };
            g.count++;
            groups.set(key, g);
        }
        const box = el('small');
        for (const { type, current, count } of groups.values()) {
            const [name, background, color] = TYPES[type] || ['Other', '#fff'];
            const chip = el('span', 'wlsa-chip', name);
            chip.style.background = background;
            if (color) chip.style.color = color;
            const group = el('span', 'wlsa-type', String(count));
            group.appendChild(chip);
            if (current) {
                const lock = el('i');
                lock.innerHTML = lockSvg(current, 18, '#00a3b4'); // static markup and a number
                lock.title = 'Locked at L' + current + ' now';
                group.appendChild(lock);
            }
            box.appendChild(group);
        }
        return box;
    }

    function addRow(items, color, iconLevel, title, buttonText, onClick) {
        const row = el('div', 'wlsa-row');
        const icon = el('i');
        icon.innerHTML = lockSvg(iconLevel, 26, FLASH[color] === FLASH.aqua ? '#00a3b4' : '#c8102e'); // static markup
        const label = el('span', '', title);
        label.appendChild(typeChips(items, color === 'aqua'));
        row.append(icon, label);
        if (buttonText) {
            const b = el('button', 'wlsa-copy', buttonText);
            b.type = 'button';
            b.addEventListener('click', () => onClick(b));
            row.appendChild(b);
        }
        row.addEventListener('mouseenter', () => flash(items, color));
        row.addEventListener('mouseleave', () => flash(null));
        ui.body.appendChild(row);
    }

    async function copyFrom(button, text) {
        try {
            await copy(text);
            button.textContent = 'Copied ✓';
            button.classList.add('done');
        } catch (e) { button.textContent = 'Failed'; }
    }

    // Changes the locks the way Locksmith would. Never saves.
    async function applyLocks(items) {
        if (busy) return;
        busy = true;
        let done = 0;
        let failed = 0;
        try {
            await flash(null);
            for (const item of items) {
                try {
                    if (!(await sdk.DataModel.Segments.hasPermissions({ segmentId: item.id }))) { failed++; continue; }
                    await sdk.DataModel.Segments.updateSegment({ segmentId: item.id, lockRank: item.level - 1 });
                    done++;
                } catch (e) {
                    console.warn('[' + NAME + ']', item.id, e);
                    failed++;
                }
            }
        } finally {
            busy = false;
        }
        await refresh('Changed ' + done + (done === 1 ? ' segment' : ' segments') + '. Not saved yet: check the map, then Save or Undo.' +
            (failed ? ' ' + failed + " couldn't be changed." : ''));
    }

    async function refresh(notice) {
        if (busy) return;
        busy = true;
        ui.pop.classList.remove('wlsa-hidden');
        flash(null);
        ui.body.textContent = '';
        try {
            if (!locksmithReady()) {
                message('Waiting for Locksmith and its standards (no dropdown may say Auto).', 'orange');
                return;
            }
            message('Checking…', 'grey');
            const rank = (await sdk.State.getUserInfo()).rank;
            const ownLevel = window.__wlsaTestLevel || rank + 1;
            const lockAllWorks = rank >= 2; // Locksmith turns Lock All on for L3 and up
            const all = await dryRun(lockAllWorks);
            // Add what Lock All skipped because it is above your level, and fix the level of anything it capped at yours
            const extra = await needLocks(lockAllWorks ? ownLevel : 0, new Map(all.map((i) => [i.id, i])));
            for (const item of extra) {
                const known = all.find((i) => i.id === item.id);
                if (known) known.level = item.level; else all.push(item);
            }
            for (const item of all) item.city = await cityName([item]);
            // One segment in the test city puts the whole check in test mode, so segments with no city (ramps) count too.
            const testing = all.some((i) => i.city.toLowerCase() === TEST_AREA.city);
            const myLevel = testing ? TEST_AREA.level : ownLevel;
            const raise = all.filter((i) => i.level > i.current);
            const lower = all.filter((i) => i.level < i.current);
            const above = raise.filter((i) => i.level > myLevel);
            const mine = raise.filter((i) => i.level <= myLevel);
            const areaCity = all.find((i) => i.city)?.city || '';
            ui.body.textContent = '';
            // Options for the Discord posts, above everything else
            const posts = []; // {level, city, link} for every row with a Copy button, in panel order
            const top = el('div', 'wlsa-top');
            top.appendChild(checkRow('Include city', settings.city, (input) => {
                settings.city = input.checked;
                store.set('city', settings.city);
            }).label);
            ui.body.appendChild(top);
            if (typeof notice === 'string') message(notice, 'green');
            if (testing) message('Test area: treating you as L' + TEST_AREA.level + ' here.', 'grey');
            const box = byId(IDS.rank);
            if (box && !box.checked && ownLevel < 6) {
                message('"Detect segments above my rank" is off, so higher locks may be missing.', 'orange');
            }
            // A row whose button copies a Discord post asking for these segments to be locked to this level
            const copyRow = (items, color, level, prefix) => {
                const city = items.find((i) => i.city)?.city || areaCity;
                const link = permalink(items);
                posts.push({ level, city, link });
                addRow(items, color, level, prefix + (city || 'No city'), 'Copy',
                    (b) => copyFrom(b, postText(level, settings.city ? city : '', link)));
            };
            const at = (list, level) => list.filter((i) => i.level === level);
            // Overlocked first. You can lower it only if its current lock is within your level.
            for (const level of LEVELS) {
                const items = at(lower, level);
                const fix = items.filter((i) => i.current <= myLevel);
                const ask = items.filter((i) => i.current > myLevel);
                if (fix.length) addRow(fix, 'aqua', level, 'Overlocked', 'Lower ' + fix.length, () => applyLocks(fix));
                if (ask.length) copyRow(ask, 'aqua', level, 'Overlocked: ');
            }
            // Then what you can relock yourself
            for (const level of LEVELS) {
                const fix = at(mine, level);
                if (fix.length) addRow(fix, 'red', level, 'You can relock', 'Relock ' + fix.length, () => applyLocks(fix));
            }
            // Then what needs someone with a higher level
            for (const level of LEVELS) {
                const items = at(above, level);
                if (items.length) copyRow(items, 'red', level, '');
            }
            if (posts.length > 1) {
                const everything = el('button', 'wlsa-copy', 'Copy all');
                everything.type = 'button';
                everything.addEventListener('click', () => {
                    // One message: the city once on top, then a line for each level
                    const lines = posts.map((p) => postText(p.level, '', p.link));
                    const city = posts.find((p) => p.city)?.city;
                    if (settings.city && city) lines.unshift(city);
                    copyFrom(everything, lines.join('\n'));
                });
                top.appendChild(everything);
            }
            const needing = all.filter((i) => i.level > i.current).length;
            if (underCount() && needing !== underCount()) {
                message('Locksmith counts ' + underCount() + ' needing a higher lock but ' + needing + ' are listed. Segments with unusual standards (unpaved, one-way, toll or city areas) may differ.', 'orange');
            }
            if (!all.length) message('Nothing on screen needs relocking.', 'green');
            if (underCount() >= 150) message('Locksmith stops at 150, so scan again after these are fixed.', 'orange');
            placePop();
        } catch (e) {
            console.warn('[' + NAME + ']', e);
            ui.body.textContent = '';
            message(e.message || String(e), 'red');
        } finally {
            busy = false;
        }
    }

    function closePop() {
        ui.pop.classList.add('wlsa-hidden');
        flash(null);
    }

    function setMinimized(flag) {
        ui.bar.classList.toggle('wlsa-hidden', flag);
        ui.fab.classList.toggle('wlsa-hidden', !flag);
        if (flag) closePop();
        store.set('minimized', flag);
        if (!flag) placeBar(ui.bar.offsetLeft, ui.bar.offsetTop);
    }

    function button(className, html, title) {
        const b = el('button', className);
        b.type = 'button';
        b.innerHTML = html; // static markup only
        b.title = title;
        return b;
    }

    function buildFloating() {
        ui.bar = el('div', 'wlsa-ui wlsa-bar');
        const grip = el('span', 'wlsa-grip', '⋮');
        grip.title = 'Drag to move';
        const main = button('wlsa-main', APP_IMG + '<span class="wlsa-badge"></span>', NAME);
        const min = button('wlsa-x', '−', 'Minimize to the right side');
        ui.bar.append(grip, main, min);

        ui.pop = el('div', 'wlsa-ui wlsa-pop wlsa-hidden');
        const head = el('div', 'wlsa-head');
        const again = button('wlsa-x', '↻', 'Check again');
        const close = button('wlsa-x', '×', 'Close');
        head.append(el('span', '', 'Relock needed'), again, close);
        ui.body = el('div');
        ui.pop.append(head, ui.body);

        ui.fab = button('wlsa-ui wlsa-fab wlsa-hidden', APP_IMG + '<span class="wlsa-badge"></span>', NAME);
        document.body.append(ui.bar, ui.pop);
        const stack = document.querySelector('.overlay-buttons-container.top');
        if (stack) stack.appendChild(ui.fab);
        else { ui.fab.classList.add('floating'); document.body.appendChild(ui.fab); }

        const pos = store.get('pos', { left: Math.max(0, window.innerWidth - 560), top: 48 });
        placeBar(pos.left, pos.top);
        setMinimized(!!store.get('minimized', false));

        main.addEventListener('click', () => {
            if (ui.pop.classList.contains('wlsa-hidden')) refresh();
            else closePop();
        });
        again.addEventListener('click', () => refresh());
        close.addEventListener('click', closePop);
        min.addEventListener('click', () => setMinimized(true));
        ui.fab.addEventListener('click', () => setMinimized(false));

        let start = null;
        grip.addEventListener('mousedown', (e) => {
            start = { x: e.clientX, y: e.clientY, left: ui.bar.offsetLeft, top: ui.bar.offsetTop };
            e.preventDefault();
        });
        document.addEventListener('mousemove', (e) => {
            if (start) placeBar(start.left + e.clientX - start.x, start.top + e.clientY - start.y);
        });
        document.addEventListener('mouseup', () => {
            if (!start) return;
            start = null;
            store.set('pos', { left: ui.bar.offsetLeft, top: ui.bar.offsetTop });
        });
        window.addEventListener('resize', () => {
            if (!ui.bar.classList.contains('wlsa-hidden')) placeBar(ui.bar.offsetLeft, ui.bar.offsetTop);
        });
        // Badge: every segment Locksmith says needs adjusting, under-locked and over-locked.
        setInterval(() => {
            const n = locksmithReady() ? underCount() + overCount() : 0;
            for (const node of [main, ui.fab]) {
                const badge = node.querySelector('.wlsa-badge');
                if (badge.textContent !== String(n || '')) badge.textContent = String(n || '');
            }
        }, 700);
    }

    // ---------- Settings tab ----------
    function checkRow(text, checked, onChange) {
        const label = el('label', 'wlsa-check');
        const input = el('input');
        input.type = 'checkbox';
        input.checked = checked;
        input.addEventListener('change', () => onChange(input));
        label.append(input, document.createTextNode(text));
        return { label, input };
    }

    function card(title) {
        const c = el('div', 'wlsa-card');
        c.appendChild(el('h4', '', title));
        return c;
    }

    async function buildTab() {
        const { tabLabel, tabPane } = await sdk.Sidebar.registerScriptTab();
        const img = el('img');
        img.src = ICON;
        img.alt = 'Locksmith Assist';
        img.style.cssText = 'width:20px;height:20px;border-radius:5px;vertical-align:middle';
        tabLabel.appendChild(img);
        tabLabel.title = NAME;

        const root = el('div', 'wlsa-ui wlsa-tab');
        const title = el('div', 'wlsa-title');
        const big = el('img');
        big.src = ICON;
        big.alt = '';
        const text = el('div');
        text.append(el('b', '', NAME), el('small', '', 'v' + VERSION), el('em', '', 'Inspired by Mikepedia'));
        title.append(big, text);

        const scan = card('Scan');
        const rank = checkRow('Detect segments above my rank', !!byId(IDS.rank)?.checked, (input) => {
            const box = byId(IDS.rank);
            if (!box) { input.checked = false; return; }
            if (box.checked !== input.checked) box.click();
        });
        scan.appendChild(rank.label);
        // Mirror the other way too. Locksmith may also set its box without an event, so poll as well.
        setInterval(() => {
            const box = byId(IDS.rank);
            rank.input.disabled = !box;
            if (box) rank.input.checked = box.checked;
        }, 500);

        const post = card('Discord post');
        post.appendChild(checkRow('Wrap links in < > (no preview)', settings.wrap, (input) => {
            settings.wrap = input.checked;
            store.set('wrap', settings.wrap);
        }).label);

        post.appendChild(el('div', 'wlsa-note', 'Untick if you use Discord Paste Links without Embeds.'));

        const codes = card('Emoji code for each level');
        for (const level of LEVELS) {
            const row = el('div', 'wlsa-code');
            const icon = el('i');
            icon.innerHTML = lockSvg(level, 20);
            const input = el('input');
            input.type = 'text';
            input.value = code(level);
            input.addEventListener('input', () => {
                settings.codes[level] = input.value.trim();
                store.set('codes', settings.codes);
            });
            row.append(icon, input);
            codes.appendChild(row);
        }
        const thanks = card('Thanks');
        thanks.append(
            el('div', '', 'Idea and inspiration: 100% Mikepedia.'),
            el('div', '', 'Built on WME Locksmith by SkiDooGuy, JustinS83, Blaine "herrchin" Kahle and jm6087. Their script makes all of this possible.'),
        );
        root.append(title, scan, post, codes, thanks);
        tabPane.appendChild(root);
    }

    const style = el('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    watchPopups();
    await buildLayers();
    buildFloating();
    await buildTab();
})();
