// ==UserScript==
// @name         WME Google Places Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.06.01
// @description  Plots Google Maps pins, driving navigation points, parking points, entrances, and road-snap lines in WME, with free LiveMap search, persistent pin sets, and automated Google Maps arrival-feedback reporting. Display only: WME map data is never modified.
// @author       TxAgBQ
// @license      MIT
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @match        https://www.google.com/maps/dir/*
// @exclude      https://www.waze.com/*user/*editor/*
// @exclude      https://beta.waze.com/*user/*editor/*
// @exclude      https://www.waze.com/editor/sdk/*
// @exclude      https://beta.waze.com/editor/sdk/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      places.googleapis.com
// @connect      geocode.googleapis.com
// @connect      www.waze.com
// @connect      beta.waze.com
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Google-Places-Assist/WME-Google-Places-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Google-Places-Assist/WME-Google-Places-Assist.user.js
// ==/UserScript==

(function () {
    'use strict';

    const SCRIPT_ID = 'wme-google-places-assist';
    const SCRIPT_NAME = 'WME Google Places Assist';
    const SCRIPT_VERSION = '2026.12.06.01';
    const REPORT_HASH_KEY = 'wme_gpa_report';

    // =========================================================================
    // PART A: Google Maps Directions Helper (runs ONLY when launched from WME)
    // =========================================================================
    if (location.hostname === 'www.google.com' && location.pathname.startsWith('/maps/dir')) {
        runGoogleMapsReportHelper();
        return;
    }

    function runGoogleMapsReportHelper() {
        const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
        const rawPayload = hashParams.get(REPORT_HASH_KEY);
        if (!rawPayload) return;

        let info = null;
        try {
            info = JSON.parse(decodeURIComponent(rawPayload));
        } catch (_) {
            return;
        }
        if (!info) return;

        // Clean hash so refreshing Google Maps does not re-trigger automation unexpectedly
        try {
            history.replaceState(null, '', location.pathname + location.search);
        } catch (_) {}

        const banner = document.createElement('div');
        banner.style.cssText = [
            'position:fixed',
            'top:12px',
            'left:50%',
            'transform:translateX(-50%)',
            'z-index:2147483647',
            'background:#10192b',
            'color:#e7ecf3',
            'border:2px solid #f4c95d',
            'border-radius:10px',
            'padding:10px 14px',
            'max-width:600px',
            'width:calc(100vw - 40px)',
            'box-shadow:0 6px 20px rgba(0,0,0,0.45)',
            'font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif'
        ].join(';');

        const header = document.createElement('div');
        header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px';
        const title = document.createElement('b');
        title.style.color = '#f4c95d';
        title.textContent = `WME Routing Report Helper · ${info.name || 'Google Place'}`;
        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = 'background:transparent;border:0;color:#93a1bd;font-size:15px;cursor:pointer;padding:2px 6px';
        closeBtn.onclick = () => banner.remove();
        header.append(title, closeBtn);

        const stepStatus = document.createElement('div');
        stepStatus.style.cssText = 'font-size:12px;color:#b8c7e0;margin-bottom:8px';
        stepStatus.textContent = 'Step 1/4: Waiting for Google Maps driving route to load...';

        const noteBox = document.createElement('textarea');
        noteBox.rows = 3;
        noteBox.value = info.note || '';
        noteBox.style.cssText = [
            'width:100%',
            'box-sizing:border-box',
            'background:#17233b',
            'color:#fff',
            'border:1px solid #35476e',
            'border-radius:6px',
            'padding:6px 8px',
            'font:12px Consolas,monospace',
            'resize:vertical'
        ].join(';');

        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:8px';

        const copyBtn = document.createElement('button');
        copyBtn.textContent = 'Copy Note to Clipboard';
        copyBtn.style.cssText = 'background:#f4c95d;color:#10192b;border:0;border-radius:6px;padding:6px 12px;font-weight:700;cursor:pointer';
        copyBtn.onclick = async () => {
            try {
                await navigator.clipboard.writeText(noteBox.value);
                copyBtn.textContent = 'Copied!';
                setTimeout(() => { copyBtn.textContent = 'Copy Note to Clipboard'; }, 1400);
            } catch (_) {
                noteBox.select();
            }
        };

        const retryBtn = document.createElement('button');
        retryBtn.textContent = 'Re-run Auto-Click Steps';
        retryBtn.style.cssText = 'background:#263352;color:#e7ecf3;border:0;border-radius:6px;padding:6px 10px;font-weight:600;cursor:pointer';

        btnRow.append(copyBtn, retryBtn);
        banner.append(header, stepStatus, noteBox, btnRow);
        document.body.appendChild(banner);

        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const waitForEl = async (finder, timeoutMs = 8000) => {
            const end = Date.now() + timeoutMs;
            while (Date.now() < end) {
                const found = finder();
                if (found) return found;
                await sleep(250);
            }
            return null;
        };

        function isVisibleEl(node) {
            if (!node) return false;
            const r = node.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        }

        function clickElement(node) {
            if (!node) return false;
            node.scrollIntoView({ block: 'center', inline: 'nearest' });
            node.click();
            return true;
        }

        // Closes Google's right-side "Send feedback to Google" (aloha_frame) drawer if it ever opened
        function closeRightSideFeedbackPanel() {
            let closed = false;
            const frames = [...document.querySelectorAll('iframe[src*="aloha_frame"], iframe[src*="tools/feedback"]')];
            for (const f of frames) {
                try {
                    const closeInside = f.contentDocument?.querySelector(
                        'button[aria-label="Close"], button[aria-label*="Close" i], [role="button"][aria-label*="Close" i]'
                    );
                    if (closeInside) {
                        closeInside.click();
                        closed = true;
                    }
                } catch (_) {}
                if (isVisibleEl(f)) {
                    const parent = f.parentElement;
                    if (parent && parent !== document.body && parent.childElementCount === 1) {
                        parent.remove();
                    } else {
                        f.remove();
                    }
                    closed = true;
                }
            }
            return closed;
        }

        function setInputValueNative(inputEl, text) {
            const proto = inputEl.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            const desc = Object.getOwnPropertyDescriptor(proto, 'value');
            if (desc && desc.set) {
                desc.set.call(inputEl, text);
            } else {
                inputEl.value = text;
            }
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
            inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        }

        async function runAutoSteps() {
            // Copy note right away so Ctrl+V is ready
            try { await navigator.clipboard.writeText(noteBox.value); } catch (_) {}
            closeRightSideFeedbackPanel();

            // 1. Open route "Details" and WAIT until the turn-by-turn Details view (Back arrow) is genuinely active.
            // Clicking "Send Product Feedback" before Details finishes opening triggers the right-side "Send feedback to Google" panel!
            stepStatus.textContent = 'Step 1/4: Opening route Details...';
            const startWait = Date.now();
            const routeAction = await waitForEl(() => {
                const backBtn = document.querySelector('button[aria-label="Back"]');
                if (isVisibleEl(backBtn)) return { type: 'already_in_details', el: backBtn };

                const detailsBtn = [...document.querySelectorAll('button, [role="button"], span')].find((node) => {
                    return (node.textContent || '').trim() === 'Details' && isVisibleEl(node);
                });
                if (detailsBtn) return { type: 'click_details', el: detailsBtn.closest('button, [role="button"]') || detailsBtn };

                // Fallback for single-route results after initial route render
                if (Date.now() - startWait > 4000) {
                    const firstTrip = document.querySelector('[data-trip-index="0"]');
                    if (isVisibleEl(firstTrip)) return { type: 'click_trip', el: firstTrip };
                }
                return null;
            }, 15000);

            if (routeAction && routeAction.type !== 'already_in_details') {
                clickElement(routeAction.el);
            }

            // Confirm Details turn-by-turn view is mounted before touching Send Product Feedback
            const inDetailsView = await waitForEl(() => {
                const backBtn = document.querySelector('button[aria-label="Back"]');
                return isVisibleEl(backBtn) ? backBtn : null;
            }, 8000);

            if (!inDetailsView) {
                stepStatus.textContent = 'Click "Details" on the route on the left, then click "Re-run Auto-Click Steps".';
                return;
            }

            // Let Google Maps finish transitioning internal view state into DirectionsDetails
            await sleep(900);
            closeRightSideFeedbackPanel();

            // 2. In plain text at the bottom right of the map, click "Send Product Feedback"
            stepStatus.textContent = 'Step 2/4: Activating step flags via "Send Product Feedback"...';
            const findFeedbackBtn = () => {
                return [...document.querySelectorAll('button, a, [role="button"]')].find((node) => {
                    const t = (node.textContent || '').trim().toLowerCase();
                    return (t === 'send product feedback' || t === 'send feedback') && isVisibleEl(node);
                });
            };

            const feedbackBtn = await waitForEl(findFeedbackBtn, 5000);
            if (feedbackBtn) {
                clickElement(feedbackBtn);
            }

            // 3. Wait for "Flag this step" buttons (and if Google's right-side panel opened mid-transition, close it & retry once)
            stepStatus.textContent = 'Step 3/4: Flagging the final arrival step...';
            const findStepFlags = () => {
                const allFlags = [
                    ...document.querySelectorAll(
                        'button[aria-label="Flag this step"], button[aria-label*="Flag this step" i], button[aria-label*="Report a problem" i], [data-tooltip*="Flag this step" i]'
                    )
                ];
                return allFlags.length ? allFlags : null;
            };

            let flags = await waitForEl(findStepFlags, 3500);
            if (!flags && closeRightSideFeedbackPanel()) {
                await sleep(900);
                const retryFb = findFeedbackBtn();
                if (retryFb) clickElement(retryFb);
                flags = await waitForEl(findStepFlags, 3500);
            }
            closeRightSideFeedbackPanel();

            if (flags && flags.length) {
                let visibleFlags = flags.filter(isVisibleEl);
                // Google Help tip: expand collapsed step groups on the left if the final step is collapsed
                if (!visibleFlags.length || !isVisibleEl(flags[flags.length - 1])) {
                    const expanders = [...document.querySelectorAll('button[aria-expanded="false"]')].filter(
                        (b) => isVisibleEl(b) && b.getBoundingClientRect().left < 500
                    );
                    for (const exp of expanders) clickElement(exp);
                    if (expanders.length) await sleep(450);
                    flags = findStepFlags() || flags;
                    visibleFlags = flags.filter(isVisibleEl);
                }

                const lastFlag = visibleFlags.length ? visibleFlags[visibleFlags.length - 1] : flags[flags.length - 1];
                clickElement(lastFlag);
                await sleep(700);

                // 4. Select "Other problems with this step" and pre-fill the note
                stepStatus.textContent = 'Step 4/4: Selecting "Other problems with this step"...';
                const otherRadio = await waitForEl(() => {
                    const labels = [...document.querySelectorAll('label, [role="radio"], span, div')];
                    return labels.find((node) => {
                        const t = (node.textContent || '').trim().toLowerCase();
                        return t.startsWith('other problems with this step') && isVisibleEl(node);
                    });
                }, 4000);

                if (otherRadio) {
                    clickElement(otherRadio.closest('label, [role="radio"]') || otherRadio);
                    await sleep(450);

                    const gInput = await waitForEl(() => {
                        return [...document.querySelectorAll('input[type="text"], textarea')].find(
                            (node) =>
                                node !== noteBox &&
                                isVisibleEl(node) &&
                                /note|optional|describe/i.test((node.placeholder || '') + ' ' + (node.getAttribute('aria-label') || ''))
                        );
                    }, 2500);

                    if (gInput) {
                        gInput.focus();
                        setInputValueNative(gInput, noteBox.value);
                        stepStatus.textContent = '✅ Ready! Review the pre-filled note on the left and click Submit.';
                        return;
                    }
                }
                stepStatus.textContent = 'Almost done: Click "Other problems with this step", press Ctrl+V (already copied!), and click Submit.';
                return;
            }

            stepStatus.textContent = 'Manual finish: 1) Click "Details" (left) -> 2) Click "Send Product Feedback" (bottom-right) -> 3) Click last flag -> "Other problems" -> Ctrl+V!';
        }

        retryBtn.onclick = () => runAutoSteps();
        setTimeout(runAutoSteps, 1200);
    }

    // =========================================================================
    // PART B: Inside Waze Map Editor (100% Async WME SDK — Zero W / OpenLayers)
    // =========================================================================
    const PIN_LAYER = SCRIPT_ID + '-pins';
    const LINE_LAYER = SCRIPT_ID + '-lines';
    const FLASH_LAYER = SCRIPT_ID + '-flash';
    const SETS_KEY = SCRIPT_ID + '-sets-v1';
    const SETTINGS_KEY = SCRIPT_ID + '-settings-v1';
    const LEGACY_SETTINGS_KEY = 'wme_google_navpoints_settings_v1';
    const LAYER_CHECKBOX_NAME = 'Google NavPoints';
    const CLONE_STRIP_ID = 'wme-place-clone-assist';
    const GP_PANEL_BTN_ID = SCRIPT_ID + '-gp-btn';
    const GP_COMPACT_STYLE_ID = SCRIPT_ID + '-gp-compact-css';
    const DROP_CURSOR_STYLE_ID = SCRIPT_ID + '-drop-cursor-css';
    const COMBINE_PX = 24;
    const JUMP_ZOOM = 18;
    const DEFAULT_MONTHLY_CAP = 4500;

    const UI_COLORS = {
        green: '#2e7d32',
        yellow: '#f9a825',
        red: '#c62828',
        grey: '#616161',
        blue: '#0099ff'
    };

    // Exact Coordinates-Assist teardrop palette + Walk-only ('walk') & Suggested Spot ('suggested')
    const PIN_TYPES = {
        pin:       { code: 'G',  color: '',        ink: '#222', re: /\bpin\b/ },
        navpoint:  { code: 'N',  color: '#FFE53B', ink: '#111', re: /\bnav(?:igation)?[\s-]*(?:point|pt)\b/ },
        parking:   { code: 'PK', color: '#085041', ink: '#fff', re: /\bparking|\b(?:pkg|pk)(?=\s*#?\d|\b)/ },
        entrance:  { code: 'E',  color: '#27500A', ink: '#fff', re: /\b(?:entrance|entry|enterance)|\bent\b/ },
        suggested: { code: 'SP', color: '#00A843', ink: '#fff', re: null },
        walk:      { code: 'W',  color: '#6A1B9A', ink: '#fff', re: /\bwalk\b/ },
        house:     { code: 'H',  color: '#185FA5', ink: '#fff', re: /\b(?:house|home|residence)\b/ },
        barn:      { code: 'B',  color: '#712B13', ink: '#fff', re: /\bbarn\b/ },
        gate:      { code: 'G',  color: '#3C3489', ink: '#fff', re: /\bgate\b/ },
        driveway:  { code: 'D',  color: '#444441', ink: '#fff', re: /\b(?:drive\s?way|drwy|dwy)/ },
        stop:      { code: 'SP', color: '#993556', ink: '#fff', re: /\bstop(?:ping)?[\s-]*(?:point|pt)\b|\bsp(?=\s*#?\d|\b)/ },
        other:     { code: '',   color: '#757575', ink: '#fff', re: null }
    };

    const ROAD_TYPE_LABELS = {
        1: 'Street (Residential)',
        2: 'Primary Street',
        3: 'Freeway',
        4: 'Ramp',
        5: 'Walking Trail',
        6: 'Major Highway',
        7: 'Minor Highway',
        8: 'Off-road / Unpaved',
        17: 'Private Road',
        20: 'Parking Lot Road',
        21: 'Service Road',
        22: 'Alley'
    };

    const COMMERCIAL_TYPES = new Set([
        'store', 'home_improvement_store', 'supermarket', 'shopping_mall',
        'restaurant', 'fast_food_restaurant', 'gas_station', 'department_store',
        'pharmacy', 'bank', 'hardware_store', 'auto_parts_store', 'car_dealer'
    ]);

    const currentMonthKey = () => {
        const now = new Date();
        return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    };

    let sdk = null;
    const sets = [];
    let nextSetId = 1;
    let nextPointId = 1;
    let layerOn = true;
    let showAllLines = false;
    let clickedLinePointId = null;
    let hoveredPoint = null;
    let flashTimer = null;
    let drawSeq = 0;
    let lineSeq = 0;
    let lastZoom = null;
    let mapViewportEl = null;
    let floatingPinEl = null;
    let dropDownPt = null;
    const wizard = {
        open: false,
        setId: null,
        badPointId: null,
        droppingPin: false,
        noteDirty: false,
        customNote: ''
    };
    const pinGroups = new Map(); // featureId -> [pointId, ...]
    const liveMapCache = new Map();
    let liveMapTimer = null;
    let liveMapInflight = null;
    const ui = {};

    const Settings = {
        apiKey: '',
        useDestinationsApi: true,
        googlePanelButton: true,
        compactGooglePanel: true,
        includeWalkPoints: true,
        monthlyCap: DEFAULT_MONTHLY_CAP,
        usageMonth: currentMonthKey(),
        usageCount: 0
    };

    // =========================================================================
    // 1. Storage Helpers (carries over earlier key if already entered)
    // =========================================================================
    function readStore(key) {
        try {
            if (typeof GM_getValue === 'function') {
                const v = GM_getValue(key, null);
                if (v != null) return typeof v === 'string' ? JSON.parse(v) : v;
            }
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function writeStore(key, val) {
        const str = JSON.stringify(val);
        try {
            if (typeof GM_setValue === 'function') GM_setValue(key, str);
            localStorage.setItem(key, str);
        } catch (err) {
            console.warn(`[${SCRIPT_NAME}] Storage warning:`, err);
        }
    }

    function loadSettingsAndSets() {
        const legacy = readStore(LEGACY_SETTINGS_KEY);
        if (legacy && legacy.apiKey && !Settings.apiKey) {
            Settings.apiKey = legacy.apiKey;
            if (typeof legacy.usageCount === 'number') Settings.usageCount = legacy.usageCount;
            if (legacy.usageMonth) Settings.usageMonth = legacy.usageMonth;
        }
        const saved = readStore(SETTINGS_KEY);
        if (saved) Object.assign(Settings, saved);

        if (Settings.usageMonth !== currentMonthKey()) {
            Settings.usageMonth = currentMonthKey();
            Settings.usageCount = 0;
            saveSettings();
        }

        const savedSets = readStore(SETS_KEY);
        if (Array.isArray(savedSets)) {
            for (const s of savedSets) {
                const pts = (s.points || []).filter(
                    (p) => PIN_TYPES[p.type] && Number.isFinite(p.lat) && Number.isFinite(p.lon)
                );
                if (!pts.length) continue;
                sets.push({
                    id: s.id,
                    name: s.name || '',
                    placeId: s.placeId || '',
                    address: s.address || '',
                    placeTypes: s.placeTypes || [],
                    points: pts
                });
                nextSetId = Math.max(nextSetId, s.id + 1);
                for (const p of pts) nextPointId = Math.max(nextPointId, p.id + 1);
            }
        }
    }

    function saveSettings() {
        writeStore(SETTINGS_KEY, Settings);
        updateQuotaLabel();
        applyGooglePanelCompactCss();
    }

    function saveSets() {
        writeStore(SETS_KEY, sets);
    }

    function recordApiCall(n = 1) {
        if (Settings.usageMonth !== currentMonthKey()) {
            Settings.usageMonth = currentMonthKey();
            Settings.usageCount = 0;
        }
        Settings.usageCount += n;
        saveSettings();
    }

    function ensureQuotaAvailable(needed = 1) {
        if (Settings.usageMonth !== currentMonthKey()) {
            Settings.usageMonth = currentMonthKey();
            Settings.usageCount = 0;
        }
        if (Settings.usageCount + needed > Settings.monthlyCap) {
            throw new Error(`Monthly safety cap reached (${Settings.usageCount}/${Settings.monthlyCap}). Adjust cap under ⚙ if needed.`);
        }
    }

    // =========================================================================
    // 2. Teardrop SVG Icons & Dropdown Pin Icons
    // =========================================================================
    const TEARDROP_PATH = 'M24 60C20 48 3 37 3 23a21 21 0 1 1 42 0C45 37 28 48 24 60Z';
    const iconCache = {};

    function pinIcon(type, code) {
        const spec = PIN_TYPES[type] || PIN_TYPES.other;
        const label = code ?? spec.code;
        const key = `${type}:${label}`;
        if (iconCache[key]) return iconCache[key];

        let body;
        if (type === 'pin') {
            const stripes = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#1E88E5', '#8E24AA']
                .map((c, i) => `<rect y="${i * 10}" width="48" height="10" fill="${c}"/>`)
                .join('');
            body =
                `<clipPath id="c"><path d="${TEARDROP_PATH}"/></clipPath><g clip-path="url(#c)">${stripes}</g>` +
                `<path d="${TEARDROP_PATH}" fill="none" stroke="#fff" stroke-width="3"/><circle cx="24" cy="23" r="13" fill="#fff"/>` +
                `<text x="24" y="30" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="bold" fill="#222">G</text>`;
        } else {
            const fontSize = String(label).length > 2 ? 15 : 20;
            body =
                `<path d="${TEARDROP_PATH}" fill="${spec.color}" stroke="#fff" stroke-width="3"/>` +
                `<text x="24" y="30" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="bold" fill="${spec.ink || '#fff'}">${label}</text>`;
        }
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="48" viewBox="0 0 48 64">${body}</svg>`;
        return (iconCache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    }

    function googleMapsOfficialPinSvg() {
        if (iconCache['official:gmaps']) return iconCache['official:gmaps'];
        const svg =
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 92.3 132.3">' +
            '<path fill="#1a73e8" d="M60.2 2.2C55.8.8 51 0 46.1 0 32 0 19.3 6.4 10.8 16.5l21.8 18.3L60.2 2.2z"/>' +
            '<path fill="#ea4335" d="M10.8 16.5C4.1 24.5 0 34.9 0 46.1c0 8.7 1.7 15.7 4.6 22l28-33.3-21.8-18.3z"/>' +
            '<path fill="#4285f4" d="M46.2 28.5c9.8 0 17.7 7.9 17.7 17.7 0 4.3-1.6 8.3-4.2 11.4 0 0 13.9-16.6 27.5-32.7-5.6-10.8-15.3-19-27-22.7L32.6 34.8c3.3-3.8 8.1-6.3 13.6-6.3"/>' +
            '<path fill="#fbbc04" d="M46.2 63.8c-9.8 0-17.7-7.9-17.7-17.7 0-4.3 1.5-8.3 4.1-11.3l-28 33.3c4.8 10.6 12.8 19.2 21 29.9l34.1-40.5c-3.3 3.9-8.1 6.3-13.5 6.3"/>' +
            '<path fill="#34a853" d="M59.1 109.2c15.4-24.1 33.3-35 33.3-63 0-7.7-1.9-14.9-5.2-21.3L25.6 98c2.6 3.4 5.3 7.3 7.9 11.3 9.4 14.5 6.8 23.1 12.8 23.1s3.4-8.7 12.8-23.2"/>' +
            '</svg>';
        return (iconCache['official:gmaps'] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    }

    function searchSourceBadgeSvg(isGoogle) {
        const key = isGoogle ? 'src:g' : 'src:w';
        if (iconCache[key]) return iconCache[key];
        const outline = 'M12 0C5.4 0 0 5.3 0 11.8 0 20.5 12 32 12 32s12-11.5 12-20.2C24 5.3 18.6 0 12 0z';
        const body = isGoogle
            ? `<clipPath id="p"><path d="${outline}"/></clipPath><g clip-path="url(#p)"><g transform="rotate(-45 12 16)">` +
              `<rect x="-30" y="-6.5" width="84" height="15.5" fill="#EA4335"/>` +
              `<rect x="-30" y="8.5" width="84" height="15.5" fill="#FBBC04"/>` +
              `<rect x="-30" y="23.5" width="84" height="15.5" fill="#4285F4"/>` +
              `</g></g><path d="${outline}" fill="none" stroke="#4A3A6B" stroke-width="1"/>` +
              `<circle cx="12" cy="11.8" r="4.8" fill="none" stroke="#fff" stroke-width="2.4"/>`
            : `<path d="${outline}" fill="#66C3F3" stroke="#2B7BB0" stroke-width="1"/>` +
              `<circle cx="12" cy="11.8" r="4.6" fill="#fff"/>`;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="24" viewBox="-2 -1 28 34">${body}</svg>`;
        return (iconCache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    }

    // =========================================================================
    // 3. Free Waze LiveMap Autocomplete Search ($0 Quota!)
    // =========================================================================
    function geoEnvFor(c) {
        if (c.lat >= 29 && c.lat <= 34 && c.lon >= 34 && c.lon <= 36) return 'il';
        if (c.lon <= -50 && c.lat >= 18) return 'na';
        return 'row';
    }

    function haversineMeters(lat1, lon1, lat2, lon2) {
        const rad = (d) => (d * Math.PI) / 180;
        const dLat = rad(lat2 - lat1);
        const dLon = rad(lon2 - lon1);
        const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    function formatMilesOrKm(meters, useMiles) {
        if (!Number.isFinite(meters)) return '';
        if (useMiles) {
            const feet = meters * 3.28084;
            if (feet < 1000) return `${Math.round(feet)} ft`;
            const mi = meters / 1609.344;
            return (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + ' mi';
        }
        return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
    }

    async function fetchLiveMapAutocomplete(query, center) {
        const cleanQ = query.trim();
        if (cleanQ.length < 2) return [];
        if (/^ChIJ[A-Za-z0-9_-]{10,}$/.test(cleanQ) || /^https?:\/\//i.test(cleanQ)) {
            return [];
        }

        const env = geoEnvFor(center);
        const useMiles = env === 'na';
        const qLow = cleanQ.toLowerCase();
        const cacheKey = `${qLow}|${env}|${center.lat.toFixed(3)},${center.lon.toFixed(3)}`;
        let lmRows = null;
        const cached = liveMapCache.get(cacheKey);
        if (cached && Date.now() - cached.t < 60000) {
            lmRows = cached.rows.map((x) => ({ ...x }));
        } else {
            const url =
                `${location.origin}/live-map/api/autocomplete/?q=${encodeURIComponent(cleanQ)}` +
                `&exp=8%2C10%2C12&geo-env=${env}&sll=${center.lat}%2C${center.lon}&lang=en`;

            lmRows = await new Promise((resolve) => {
                if (liveMapInflight && liveMapInflight.abort) {
                    try { liveMapInflight.abort(); } catch (_) {}
                }
                liveMapInflight = GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    timeout: 1500,
                    headers: { Accept: 'application/json' },
                    onload: (r) => {
                        if (r.status !== 200) return resolve([]);
                        try {
                            const raw = JSON.parse(r.responseText);
                            const parsed = (Array.isArray(raw) ? raw : [])
                                .map((item) => {
                                    const vid = String(item?.venueId || '');
                                    const isGoogle = vid.startsWith('googlePlaces.');
                                    const lat = Number(item?.latLng?.lat);
                                    const lon = Number(item?.latLng?.lng);
                                    const distM = Number.isFinite(lat) && Number.isFinite(lon)
                                        ? haversineMeters(center.lat, center.lon, lat, lon)
                                        : Infinity;
                                    return {
                                        name: String(item?.name || item?.cleanName || '').trim(),
                                        address: String(item?.address || '').trim(),
                                        venueId: vid,
                                        googlePlaceId: isGoogle ? vid.slice('googlePlaces.'.length) : '',
                                        isGoogle,
                                        lat,
                                        lon,
                                        distM,
                                        distText: formatMilesOrKm(distM, useMiles)
                                    };
                                })
                                .filter((x) => x.name && x.venueId && Number.isFinite(x.lat) && Number.isFinite(x.lon));

                            if (parsed.length) {
                                if (liveMapCache.size > 40) liveMapCache.delete(liveMapCache.keys().next().value);
                                liveMapCache.set(cacheKey, { t: Date.now(), rows: parsed });
                            }
                            resolve(parsed);
                        } catch (_) {
                            resolve([]);
                        }
                    },
                    onerror: () => resolve([]),
                    ontimeout: () => resolve([]),
                    onabort: () => resolve([])
                });
            });
        }

        // Cross-check loaded WME Venues so linked Google Places hidden/deduplicated by LiveMap ALWAYS show up!
        try {
            const loadedVenues = (await sdk.DataModel.Venues.getAll()) || [];
            const seenGoogleIds = new Set(lmRows.filter((r) => r.googlePlaceId).map((r) => r.googlePlaceId));

            for (const v of loadedVenues) {
                const vName = String(v?.name || '').trim();
                const extIds = (v?.externalProviderIds || [])
                    .map((x) => (typeof x === 'string' ? x : x?.id || x?.providerId || x?.uuid || ''))
                    .filter((id) => /^ChIJ/.test(id));
                if (!extIds.length) continue;

                // Compute centroid of WME venue
                let vLat = null, vLon = null;
                if (v.geometry?.type === 'Point' && Array.isArray(v.geometry.coordinates)) {
                    [vLon, vLat] = v.geometry.coordinates;
                } else if (v.geometry?.type === 'Polygon' && Array.isArray(v.geometry.coordinates?.[0])) {
                    const ring = v.geometry.coordinates[0];
                    const n = ring.length > 1 ? ring.length - 1 : ring.length;
                    if (n > 0) {
                        vLon = ring.slice(0, n).reduce((s, c) => s + c[0], 0) / n;
                        vLat = ring.slice(0, n).reduce((s, c) => s + c[1], 0) / n;
                    }
                }
                if (!Number.isFinite(vLat) || !Number.isFinite(vLon)) continue;

                const matchesQuery =
                    vName.toLowerCase().includes(qLow) ||
                    (v.aliases || []).some((a) => String(a).toLowerCase().includes(qLow));

                // Also link any matching Waze row from LiveMap
                for (const row of lmRows) {
                    if (!row.isGoogle && (String(row.venueId) === String(v.id) || (row.name.toLowerCase() === vName.toLowerCase() && haversineMeters(row.lat, row.lon, vLat, vLon) < 200))) {
                        row.linkedGoogleId = extIds[0];
                    }
                }

                if (matchesQuery) {
                    for (const gid of extIds) {
                        if (seenGoogleIds.has(gid)) continue;
                        seenGoogleIds.add(gid);
                        const distM = haversineMeters(center.lat, center.lon, vLat, vLon);
                        lmRows.push({
                            name: vName || gid,
                            address: 'Linked Google Place on screen',
                            venueId: 'googlePlaces.' + gid,
                            googlePlaceId: gid,
                            isGoogle: true,
                            lat: vLat,
                            lon: vLon,
                            distM,
                            distText: formatMilesOrKm(distM, useMiles)
                        });
                    }
                }
            }
        } catch (_) {}

        // Always sort strictly by distance from current map center (closest first)!
        lmRows.sort((a, b) => a.distM - b.distM);
        return lmRows.slice(0, 15);
    }

    // =========================================================================
    // 4. Google Places API (New) + Geocoding v4 Destinations Client
    // =========================================================================
    function gmJsonRequest({ method, url, headers, body }) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method,
                url,
                headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
                data: body ? JSON.stringify(body) : undefined,
                onload: (res) => {
                    let data = {};
                    try {
                        data = res.responseText ? JSON.parse(res.responseText) : {};
                    } catch (_) {
                        return reject(new Error(`Invalid JSON from Google API (HTTP ${res.status})`));
                    }
                    if (res.status === 429) {
                        return reject(new Error('API key hit its daily/minute quota limit. Demo keys reset daily; full keys allow 5,000+/mo.'));
                    }
                    if (res.status >= 200 && res.status < 300) {
                        resolve(data);
                    } else {
                        reject(new Error(data?.error?.message || `Google API HTTP ${res.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error reaching Google Maps API'))
            });
        });
    }

    function normCoord(loc) {
        if (!loc) return null;
        const lat = loc.latitude ?? loc.lat;
        const lon = loc.longitude ?? loc.lng ?? loc.lon;
        return typeof lat === 'number' && typeof lon === 'number' ? { lat, lon } : null;
    }

    function formatModesNice(modes) {
        if (!Array.isArray(modes) || !modes.length) return '';
        return modes
            .map((m) => (m === 'DRIVE' ? 'Drive' : m === 'WALK' ? 'Walk' : m.charAt(0) + m.slice(1).toLowerCase()))
            .join(', ');
    }

    function extractRawGooglePoints(rawObj) {
        const navs = [];
        const ents = [];

        for (const np of rawObj?.navigationPoints || []) {
            const pt = normCoord(np.location);
            if (!pt) continue;
            const modes = Array.isArray(np.travelModes) ? np.travelModes : [];
            const usages = Array.isArray(np.usages)
                ? np.usages
                : Array.isArray(np.usage)
                    ? np.usage
                    : [];
            const hasDrive = modes.length === 0 || modes.includes('DRIVE');
            const isWalkOnly = !hasDrive && modes.includes('WALK');
            const isParking = usages.includes('PARKING');
            const subName = typeof np.displayName === 'string' ? np.displayName : np.displayName?.text || '';
            const roadName = np.roadName || np.road_name || '';

            navs.push({
                lat: pt.lat,
                lon: pt.lon,
                modes,
                usages,
                isWalkOnly,
                isParking,
                subName: subName.trim(),
                roadName: roadName.trim()
            });
        }

        for (const ent of rawObj?.entrances || []) {
            const pt = normCoord(ent.location);
            if (!pt) continue;
            const tags = Array.isArray(ent.tags) ? ent.tags : [];
            ents.push({
                lat: pt.lat,
                lon: pt.lon,
                preferred: tags.includes('PREFERRED') || Boolean(ent.preferred)
            });
        }

        return { navs, ents };
    }

    function mergeRawNavPoints(list) {
        const out = [];
        for (const item of list) {
            const existing = out.find((x) => haversineMeters(x.lat, x.lon, item.lat, item.lon) < 1.2);
            if (!existing) {
                out.push({ ...item });
            } else {
                if (!existing.subName && item.subName) existing.subName = item.subName;
                if (!existing.roadName && item.roadName) existing.roadName = item.roadName;
                if (!existing.usages.length && item.usages.length) existing.usages = item.usages;
                if (!existing.modes.length && item.modes.length) existing.modes = item.modes;
                existing.isWalkOnly = !existing.modes.includes('DRIVE') && existing.modes.includes('WALK');
                existing.isParking = existing.usages.includes('PARKING');
            }
        }
        return out;
    }

    function mergeRawEntrances(list) {
        const out = [];
        for (const item of list) {
            const existing = out.find((x) => haversineMeters(x.lat, x.lon, item.lat, item.lon) < 1.2);
            if (!existing) out.push({ ...item });
            else if (item.preferred) existing.preferred = true;
        }
        return out;
    }

    // Converts a Google Place / Destination record into an ordered Set of teardrop pins:
    // Order: G (Pin) -> N1.. (Drive NavPoint) -> PK1.. (Drive Parking) -> E1.. (Entrance) -> W1.. (Walk-only, hidden by default)
    function buildOrderedPinList(record) {
        const pts = [];

        if (record.rooftop) {
            pts.push({
                id: nextPointId++,
                type: 'pin',
                code: 'G',
                label: 'Google Pin',
                lat: record.rooftop.lat,
                lon: record.rooftop.lon,
                hidden: false
            });
        }

        const driveNavs = record.navs.filter((n) => !n.isWalkOnly && !n.isParking);
        const driveParks = record.navs.filter((n) => !n.isWalkOnly && n.isParking);
        const walkOnly = record.navs.filter((n) => n.isWalkOnly);

        driveNavs.forEach((n, idx) => {
            const num = idx + 1;
            const details = [
                n.subName,
                n.roadName ? `on ${n.roadName}` : '',
                formatModesNice(n.modes) || 'Drive'
            ].filter(Boolean);
            pts.push({
                id: nextPointId++,
                type: 'navpoint',
                code: `N${num}`,
                label: `NavPoint ${num}` + (details.length ? ` · ${details.join(' · ')}` : ''),
                lat: n.lat,
                lon: n.lon,
                roadName: n.roadName || '',
                hidden: false
            });
        });

        driveParks.forEach((n, idx) => {
            const num = idx + 1;
            const details = [
                n.subName,
                n.roadName ? `on ${n.roadName}` : '',
                formatModesNice(n.modes)
            ].filter(Boolean);
            pts.push({
                id: nextPointId++,
                type: 'parking',
                code: `PK${num}`,
                label: `Parking ${num}` + (details.length ? ` · ${details.join(' · ')}` : ''),
                lat: n.lat,
                lon: n.lon,
                roadName: n.roadName || '',
                hidden: false
            });
        });

        record.ents.forEach((e, idx) => {
            const num = idx + 1;
            pts.push({
                id: nextPointId++,
                type: 'entrance',
                code: `E${num}`,
                label: `Entrance ${num}${e.preferred ? ' · Preferred' : ''}`,
                lat: e.lat,
                lon: e.lon,
                hidden: false
            });
        });

        if (Settings.includeWalkPoints) {
            walkOnly.forEach((n, idx) => {
                const num = idx + 1;
                const details = [
                    n.subName,
                    n.isParking ? 'Parking (Walk only)' : 'Walk only'
                ].filter(Boolean);
                pts.push({
                    id: nextPointId++,
                    type: 'walk',
                    code: `W${num}`,
                    label: `Walk ${num} · ${details.join(' · ')}`,
                    lat: n.lat,
                    lon: n.lon,
                    hidden: true // Unchecked by default so Walk-only points never clutter car routing
                });
            });
        }

        return pts;
    }

    async function enrichRecordWithDestinations(record, queryBody) {
        if (!Settings.useDestinationsApi) return;
        try {
            ensureQuotaAvailable(1);
            recordApiCall(1);
            const resp = await gmJsonRequest({
                method: 'POST',
                url: 'https://geocode.googleapis.com/v4/geocode/destinations',
                headers: {
                    'X-Goog-Api-Key': Settings.apiKey.trim(),
                    'X-Goog-FieldMask': '*'
                },
                body: queryBody
            });

            for (const d of resp?.destinations || []) {
                if (!record.rooftop && d?.primary?.location) {
                    record.rooftop = normCoord(d.primary.location);
                }
                if (!record.name && d?.primary?.displayName?.text) {
                    record.name = d.primary.displayName.text;
                }
                if (!record.address && d?.primary?.formattedAddress) {
                    record.address = d.primary.formattedAddress;
                }
                if (!record.placeId && d?.primary?.place) {
                    record.placeId = String(d.primary.place).replace(/^places\//, '');
                }
                const ext = extractRawGooglePoints(d);
                record.navs = mergeRawNavPoints([...record.navs, ...ext.navs]);
                record.ents = mergeRawEntrances([...record.ents, ...ext.ents]);
            }
        } catch (err) {
            console.info(`[${SCRIPT_NAME}] Geocoding v4 enrichment skipped:`, err.message);
        }
    }

    async function lookupGooglePlaceById(placeId) {
        if (!Settings.apiKey.trim()) {
            openGearPanel(true);
            throw new Error('Save your Google API key (or free Demo Key) under ⚙ first.');
        }
        const cleanId = String(placeId).replace(/^googlePlaces\./, '').replace(/^places\//, '').trim();
        ensureQuotaAvailable(1);
        recordApiCall(1);

        const p = await gmJsonRequest({
            method: 'GET',
            url: `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanId)}`,
            headers: {
                'X-Goog-Api-Key': Settings.apiKey.trim(),
                'X-Goog-FieldMask': 'id,displayName,formattedAddress,location,types,entrances,navigationPoints'
            }
        });

        const ext = extractRawGooglePoints(p);
        const record = {
            placeId: p?.id || cleanId,
            name: p?.displayName?.text || p?.formattedAddress || cleanId,
            address: p?.formattedAddress || '',
            rooftop: normCoord(p?.location),
            types: p?.types || [],
            navs: mergeRawNavPoints(ext.navs),
            ents: mergeRawEntrances(ext.ents)
        };

        await enrichRecordWithDestinations(record, { place: `places/${record.placeId}` });
        return record;
    }

    async function lookupGoogleByAddressOrText(query, center) {
        if (!Settings.apiKey.trim()) {
            openGearPanel(true);
            throw new Error('Save your Google API key (or free Demo Key) under ⚙ first.');
        }

        // First try Geocoding v4 Destinations for street addresses if enabled, else Places Text Search
        ensureQuotaAvailable(1);
        recordApiCall(1);

        const body = { textQuery: query, maxResultCount: 1 };
        if (center && Number.isFinite(center.lat) && Number.isFinite(center.lon)) {
            body.locationBias = {
                circle: {
                    center: { latitude: center.lat, longitude: center.lon },
                    radius: 25000.0
                }
            };
        }

        const resp = await gmJsonRequest({
            method: 'POST',
            url: 'https://places.googleapis.com/v1/places:searchText',
            headers: {
                'X-Goog-Api-Key': Settings.apiKey.trim(),
                'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.entrances,places.navigationPoints'
            },
            body
        });

        const first = resp?.places?.[0];
        if (first) {
            const ext = extractRawGooglePoints(first);
            const record = {
                placeId: first.id || '',
                name: first?.displayName?.text || first?.formattedAddress || query,
                address: first?.formattedAddress || '',
                rooftop: normCoord(first?.location),
                types: first?.types || [],
                navs: mergeRawNavPoints(ext.navs),
                ents: mergeRawEntrances(ext.ents)
            };
            if (record.placeId) {
                await enrichRecordWithDestinations(record, { place: `places/${record.placeId}` });
            } else {
                await enrichRecordWithDestinations(record, { addressQuery: { addressQuery: query } });
            }
            return record;
        }

        // Fallback purely to Geocoding v4 Destinations
        const fallback = {
            placeId: '',
            name: query,
            address: query,
            rooftop: null,
            types: [],
            navs: [],
            ents: []
        };
        await enrichRecordWithDestinations(fallback, { addressQuery: { addressQuery: query } });
        if (!fallback.rooftop && !fallback.navs.length) {
            throw new Error('No matching Google Place or address found.');
        }
        return fallback;
    }

    // =========================================================================
    // 5. Manual Coordinate Block Parser (100% Compatible with Coordinates Assist)
    // =========================================================================
    const COORD_NUM = '(-?\\d{1,3}\\.\\d{3,})';
    const COORD_RE = new RegExp(
        '(?:\\b([NSEW])\\s*)?(?<![\\d.])' + COORD_NUM + '(?:\\s*°)?(?:\\s*([NSEW])\\b)?[\\s,;/|&]+(?:\\b([NSEW])\\s*)?' + COORD_NUM + '(?:\\s*°)?(?:[ \\t]*([NSEW])\\b)?',
        'gi'
    );

    function classifyManualLabel(label) {
        const low = label.toLowerCase();
        let best = null;
        for (const [type, spec] of Object.entries(PIN_TYPES)) {
            if (!spec.re) continue;
            const g = new RegExp(spec.re.source, 'g');
            let m;
            while ((m = g.exec(low))) {
                if (!best || m.index >= best.index) {
                    best = { type, index: m.index, end: m.index + m[0].length };
                }
            }
        }
        if (!best) return { type: 'other', n: null };
        const n = low.slice(best.end).match(/^[a-z]*\s*(?:#|no\.?\s*)?\s*(\d{1,2})\b/);
        return { type: best.type, n: n ? Number(n[1]) : null };
    }

    const cleanLineText = (s) =>
        s
            .replace(/https?:\/\/\S+/gi, ' ')
            .replace(/^[\s\-*•>.,;:)\]}|]+/, '')
            .replace(/^\d{1,2}[.)]\s+/, '')
            .replace(/[\s\-–—=:,;@([{|]+$/, '')
            .replace(/\s+/g, ' ')
            .trim();

    function pickBestLabelLine(lines, fromEnd) {
        const list = lines.map(cleanLineText).filter(Boolean);
        if (fromEnd) list.reverse();
        return list.find((l) => classifyManualLabel(l).type !== 'other') || list[0] || '';
    }

    function parseManualCoordsBlock(raw) {
        const names = [];
        const body = String(raw)
            .replace(/\r/g, '')
            .replace(/^[ \t]*(?:place[ \t]+)?name[ \t]*:[ \t]*(.*)(?:\n|$)/gim, (line, value) => {
                if (/\d\.\d{3}/.test(value)) return line;
                if (value.trim()) names.push(value.trim().replace(/\s+/g, ' ').slice(0, 60));
                return '';
            });
        const text = body
            .replace(/[−–](?=\d)/g, '-')
            .replace(/\b(?:latitude|longitude|lat|lon|lng|long)\b\s*[:=]\s*(?=[-\d])/gi, '');

        const hits = [...text.matchAll(COORD_RE)];
        const gaps = [];
        let at = 0;
        for (const h of hits) {
            gaps.push(text.slice(at, h.index));
            at = h.index + h[0].length;
        }
        gaps.push(text.slice(at));
        const labelsFollow = hits.length > 0 && !cleanLineText(gaps[0]) && !!cleanLineText(gaps[gaps.length - 1]);

        const points = [];
        const warnings = [];
        hits.forEach((h, i) => {
            let label;
            if (labelsFollow) {
                label = pickBestLabelLine(gaps[i + 1].split('\n'), false);
            } else {
                let lines = gaps[i].split('\n');
                if (i > 0 && lines.length > 1) lines = lines.slice(1);
                label = pickBestLabelLine(lines, true);
            }
            let lat = Number(h[2]);
            let lon = Number(h[5]);
            const letters = [h[1], h[3], h[4], h[6]].filter(Boolean).join('').toUpperCase();
            const nm = label || 'point ' + (i + 1);
            if (Math.abs(lat) > 72 && Math.abs(lon) <= 72) {
                [lat, lon] = [lon, lat];
                warnings.push(`${nm}: swapped lat/lon fixed.`);
            }
            if (letters.includes('W')) lon = -Math.abs(lon);
            else if (lon > 60 && !letters.includes('E')) {
                lon = -lon;
                warnings.push(`${nm}: added missing minus on longitude.`);
            }
            if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
            const c = label ? classifyManualLabel(label) : { type: hits.length === 1 ? 'pin' : 'other', n: null };
            points.push({
                label: label || (c.type === 'pin' ? 'Google Pin' : 'Point ' + (i + 1)),
                type: c.type,
                n: c.n,
                lat,
                lon
            });
        });

        const used = {};
        points.forEach((p) => {
            if (p.n !== null) (used[p.type] = used[p.type] || new Set()).add(p.n);
        });
        let others = 0;
        points.forEach((p) => {
            if (p.type === 'pin') {
                p.code = PIN_TYPES.pin.code;
                return;
            }
            if (p.type === 'other') {
                p.code = String(++others);
                return;
            }
            if (p.n === null) {
                const s = (used[p.type] = used[p.type] || new Set());
                let n = 1;
                while (s.has(n)) n++;
                s.add(n);
                p.n = n;
            }
            p.code = PIN_TYPES[p.type].code + p.n;
        });

        return { name: names[0] || '', points, warnings };
    }

    // =========================================================================
    // 6. Closest Drivable WME Road & Aquamarine (#00E5DD) Snap Line
    // =========================================================================
    const visiblePoints = () => sets.flatMap((s) => s.points.filter((p) => !p.hidden));

    async function closestDrivableRoad(p) {
        const mLat = 111320;
        const mLon = mLat * Math.cos((p.lat * Math.PI) / 180);
        let best = null;

        const segments = (await sdk.DataModel.Segments.getAll()) || [];
        for (const seg of segments) {
            if (seg.isDrivable === false) continue;
            const c = seg?.geometry?.coordinates;
            if (!Array.isArray(c) || c.length < 2) continue;

            for (let i = 1; i < c.length; i++) {
                const ax = (c[i - 1][0] - p.lon) * mLon;
                const ay = (c[i - 1][1] - p.lat) * mLat;
                const dx = (c[i][0] - p.lon) * mLon - ax;
                const dy = (c[i][1] - p.lat) * mLat - ay;
                const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
                const x = ax + t * dx;
                const y = ay + t * dy;
                const d = Math.hypot(x, y);
                if (!best || d < best.d) {
                    best = {
                        d,
                        coords: [p.lon + x / mLon, p.lat + y / mLat],
                        seg
                    };
                }
            }
        }

        if (!best) return null;

        let streetName = '(Unnamed road)';
        if (best.seg.primaryStreetId != null && sdk.DataModel.Streets?.getById) {
            try {
                const st = await sdk.DataModel.Streets.getById({ streetId: best.seg.primaryStreetId });
                if (st?.name) streetName = st.name;
            } catch (_) {}
        }

        return {
            distanceMeters: best.d,
            coords: best.coords,
            roadType: best.seg.roadType,
            roadTypeLabel: ROAD_TYPE_LABELS[best.seg.roadType] || `Type ${best.seg.roadType}`,
            streetName
        };
    }

    // Primary routing target for each set: N1 (Drive NavPoint) -> else PK1 (Drive Parking) -> else G (Pin)
    function getPrimaryRoutePointForSet(s) {
        const vis = (s.points || []).filter((p) => !p.hidden);
        return (
            vis.find((p) => p.type === 'navpoint') ||
            vis.find((p) => p.type === 'parking') ||
            vis.find((p) => p.type === 'pin') ||
            null
        );
    }

    async function drawRoadSnapLines() {
        const seq = ++lineSeq;
        if (!layerOn) {
            await sdk.Map.removeAllFeaturesFromLayer({ layerName: LINE_LAYER });
            return;
        }

        const targetMap = new Map();
        if (showAllLines) {
            for (const p of visiblePoints()) targetMap.set(p.id, p);
        } else {
            // Always draw the aquamarine nav line for each visible set's primary routing target (e.g. N1)
            // and for any Suggested Navigation Point (SP)
            for (const s of sets) {
                const primary = getPrimaryRoutePointForSet(s);
                if (primary) targetMap.set(primary.id, primary);
                const sp = s.points.find((p) => p.type === 'suggested' && !p.hidden);
                if (sp) targetMap.set(sp.id, sp);
            }
            const extraPt = hoveredPoint || visiblePoints().find((x) => x.id === clickedLinePointId) || null;
            if (!hoveredPoint && !extraPt) clickedLinePointId = null;
            if (extraPt) targetMap.set(extraPt.id, extraPt);
        }

        const targets = [...targetMap.values()];

        const features = [];
        for (const pt of targets) {
            const snap = await closestDrivableRoad(pt);
            if (seq !== lineSeq) return;
            if (!snap) continue;
            pt._snap = snap;
            features.push({
                type: 'Feature',
                id: `${LINE_LAYER}-${pt.id}`,
                geometry: {
                    type: 'LineString',
                    coordinates: [[pt.lon, pt.lat], snap.coords]
                },
                properties: {}
            });
        }

        if (seq !== lineSeq) return;
        await sdk.Map.removeAllFeaturesFromLayer({ layerName: LINE_LAYER });
        if (features.length) {
            await sdk.Map.addFeaturesToLayer({ layerName: LINE_LAYER, features });
        }
    }

    function flashPoint(p) {
        unflashPoint();
        hoveredPoint = p;
        let on = false;
        const blink = async () => {
            on = !on;
            await sdk.Map.removeAllFeaturesFromLayer({ layerName: FLASH_LAYER });
            if (!on || !hoveredPoint) return;
            await sdk.Map.addFeatureToLayer({
                layerName: FLASH_LAYER,
                feature: {
                    type: 'Feature',
                    id: FLASH_LAYER + '-1',
                    geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
                    properties: { icon: pinIcon(p.type, p.code) }
                }
            });
        };
        blink();
        flashTimer = setInterval(blink, 320);
        drawRoadSnapLines();
    }

    function unflashPoint() {
        if (!hoveredPoint) return;
        clearInterval(flashTimer);
        flashTimer = null;
        hoveredPoint = null;
        sdk.Map.removeAllFeaturesFromLayer({ layerName: FLASH_LAYER });
        drawRoadSnapLines();
    }

    async function drawPins() {
        const seq = ++drawSeq;
        const vis = visiblePoints();
        const groups = [];

        for (const p of vis) {
            const px = await sdk.Map.getPixelFromLonLat({ lonLat: { lon: p.lon, lat: p.lat } });
            const g = groups.find((x) => Math.hypot(x.px.x - px.x, x.px.y - px.y) < COMBINE_PX);
            if (g) g.points.push(p);
            else groups.push({ px, points: [p] });
        }

        if (seq !== drawSeq) return;
        await sdk.Map.removeAllFeaturesFromLayer({ layerName: PIN_LAYER });
        pinGroups.clear();
        groups.forEach((g) => pinGroups.set(`${SCRIPT_ID}-pt-${g.points[0].id}`, g.points.map((p) => p.id)));

        await drawRoadSnapLines();
        if (!groups.length) return;

        await sdk.Map.addFeaturesToLayer({
            layerName: PIN_LAYER,
            features: groups.map((g) => {
                const first = g.points[0];
                let text = '';
                if (g.points.length > 1) text = g.points.map((p) => p.code).join(', ');
                else if (first.type === 'other') text = first.label.slice(0, 24);
                return {
                    type: 'Feature',
                    id: `${SCRIPT_ID}-pt-${first.id}`,
                    geometry: { type: 'Point', coordinates: [first.lon, first.lat] },
                    properties: { icon: pinIcon(first.type, first.code), text }
                };
            })
        });
    }

    function onMapFeatureClicked(featureId) {
        const ids = pinGroups.get(featureId);
        if (!ids) return;
        const nextIdx = ids.indexOf(clickedLinePointId) + 1;
        clickedLinePointId = nextIdx < ids.length ? ids[nextIdx] : null;
        drawRoadSnapLines();
    }

    async function setLayerVisible(on) {
        layerOn = on;
        await sdk.Map.setLayerVisibility({ layerName: PIN_LAYER, visibility: on });
        await sdk.Map.setLayerVisibility({ layerName: LINE_LAYER, visibility: on });
        await sdk.Map.setLayerVisibility({ layerName: FLASH_LAYER, visibility: on });
        if (ui.showPinsCb) ui.showPinsCb.checked = on;
        if (ui.googleMenuCb) {
            ui.googleMenuCb.checked = on;
            ui.googleMenuCb.toggleAttribute('checked', on);
        }
        try {
            await sdk.LayerSwitcher.setLayerCheckboxChecked({ name: LAYER_CHECKBOX_NAME, isChecked: on });
        } catch (_) {}
        if (on) await drawPins();
    }

    async function fitPointsOnScreen(points) {
        const activePts = points.filter((p) => !p.hidden);
        const list = activePts.length ? activePts : points;
        if (!list.length) return;
        const lons = list.map((p) => p.lon);
        const lats = list.map((p) => p.lat);
        const minLon = Math.min(...lons), maxLon = Math.max(...lons);
        const minLat = Math.min(...lats), maxLat = Math.max(...lats);
        const center = { lon: (minLon + maxLon) / 2, lat: (minLat + maxLat) / 2 };
        const span = Math.max(maxLon - minLon, maxLat - minLat);
        const zoom =
            span < 0.0028 ? 18 :
            span < 0.0056 ? 17 :
            span < 0.0112 ? 16 : 15;
        await sdk.Map.setMapCenter({ lonLat: center, zoomLevel: zoom });
    }

    // =========================================================================
    // 7. Guided Bottom Report Wizard & Google Maps Driving Report Launcher
    // =========================================================================
    function getDefaultBadPoint(s) {
        if (!s?.points?.length) return null;
        return (
            s.points.find((p) => p.type === 'navpoint') ||
            s.points.find((p) => p.type === 'parking') ||
            s.points.find((p) => p.type === 'walk') ||
            s.points.find((p) => p.type === 'pin') ||
            s.points[0]
        );
    }

    function getSetRepresentativeCoord(s) {
        const pt = getDefaultBadPoint(s);
        return pt ? { lat: pt.lat, lon: pt.lon } : null;
    }

    function describeGooglePointForReport(pt) {
        if (!pt) return { fullName: 'Navigation Point', officialTerm: 'navigation point' };
        const numMatch = String(pt.code || pt.label || '').match(/(\d+)/);
        const numSuffix = numMatch ? ` ${numMatch[1]}` : '';
        switch (pt.type) {
            case 'navpoint':
                return { fullName: `Navigation Point${numSuffix}`, officialTerm: 'navigation point' };
            case 'parking':
                return { fullName: `Parking Navigation Point${numSuffix}`, officialTerm: 'navigation point' };
            case 'walk':
                return { fullName: `Walking Navigation Point${numSuffix}`, officialTerm: 'navigation point' };
            case 'entrance':
                return { fullName: `Entrance${numSuffix}`, officialTerm: 'entrance' };
            case 'pin':
                return { fullName: 'Map Pin', officialTerm: 'map pin' };
            default:
                return { fullName: pt.label || 'Navigation Point', officialTerm: 'navigation point' };
        }
    }

    function buildFixNote(s, badPt) {
        const chosenBad = badPt || getDefaultBadPoint(s);
        const suggested = s?.points?.find((p) => p.type === 'suggested');
        const title = s?.name || 'this place';
        const placeRef = s?.placeId ? `${title} (Place ID: ${s.placeId})` : title;
        const { fullName, officialTerm } = describeGooglePointForReport(chosenBad);

        if (suggested && chosenBad) {
            return (
                `Driving directions for ${placeRef} currently route to ${fullName} at (${chosenBad.lat.toFixed(6)}, ${chosenBad.lon.toFixed(6)}). ` +
                `Please move this ${officialTerm} to (${suggested.lat.toFixed(6)}, ${suggested.lon.toFixed(6)}) where vehicles need to be routed.`
            );
        }
        if (suggested) {
            return (
                `Driving directions for ${placeRef} route to the wrong location. ` +
                `Please set the navigation point to (${suggested.lat.toFixed(6)}, ${suggested.lon.toFixed(6)}) where vehicles need to be routed.`
            );
        }
        if (chosenBad) {
            return (
                `Driving directions for ${placeRef} currently route to ${fullName} at (${chosenBad.lat.toFixed(6)}, ${chosenBad.lon.toFixed(6)}), which is the wrong location. ` +
                `Please move this ${officialTerm} to the main entrance where vehicles need to be routed.`
            );
        }
        return `Driving directions for ${placeRef} need their navigation point updated to where vehicles need to be routed.`;
    }

    function launchGoogleMapsReport(s, badPt, finalNote) {
        const refPt = badPt || getDefaultBadPoint(s);
        if (!refPt) return;

        // ~0.45 mi offset ensures Google Maps stays strictly in DRIVING mode
        const origLat = (refPt.lat - 0.0055).toFixed(6);
        const origLon = (refPt.lon - 0.0055).toFixed(6);
        const destName = s.name || s.address || `${refPt.lat},${refPt.lon}`;

        const params = new URLSearchParams({
            api: '1',
            origin: `${origLat},${origLon}`,
            destination: destName,
            travelmode: 'driving'
        });
        if (s.placeId) {
            params.set('destination_place_id', s.placeId);
        }

        const note = (finalNote || '').trim() || buildFixNote(s, refPt);
        try { navigator.clipboard.writeText(note); } catch (_) {}

        const payload = encodeURIComponent(JSON.stringify({
            name: s.name || '',
            placeId: s.placeId || '',
            note
        }));

        const url = `https://www.google.com/maps/dir/?${params.toString()}#${REPORT_HASH_KEY}=${payload}`;
        window.open(url, '_blank', 'noopener');
        setStatus('Copied report note & opened Google Maps Driving route!', 'green');
    }

    async function openReportWizard() {
        if (!sets.length) {
            setStatus('Plot a Google Place first before reporting bad routing.', 'yellow');
            return;
        }

        const center = await sdk.Map.getMapCenter();
        const selectedGid = await getSelectedGooglePlaceId();
        const selectedVenue = await getSelectedWazeVenue();

        let bestSet = null;
        if (selectedGid) {
            bestSet = sets.find((s) => s.placeId === selectedGid) || null;
        }
        if (!bestSet && selectedVenue?.extIds?.length) {
            bestSet = sets.find((s) => selectedVenue.extIds.includes(s.placeId)) || null;
        }
        if (!bestSet) {
            let bestDist = Infinity;
            for (const s of sets) {
                const c = getSetRepresentativeCoord(s);
                if (!c) continue;
                const d = haversineMeters(center.lat, center.lon, c.lat, c.lon);
                if (d < bestDist) {
                    bestDist = d;
                    bestSet = s;
                }
            }
        }
        bestSet = bestSet || sets[0];

        wizard.open = true;
        wizard.setId = bestSet.id;
        const badPt = getDefaultBadPoint(bestSet);
        wizard.badPointId = badPt ? badPt.id : null;
        wizard.droppingPin = !bestSet.points.some((p) => p.type === 'suggested');
        wizard.noteDirty = false;
        wizard.customNote = '';

        syncFloatingSpPinCursor();
        await renderReportFooter();
    }

    function closeReportWizard() {
        wizard.open = false;
        wizard.droppingPin = false;
        syncFloatingSpPinCursor();
        renderReportFooter();
    }

    function ensureFloatingPinEl() {
        if (floatingPinEl && document.body.contains(floatingPinEl)) return floatingPinEl;
        floatingPinEl = el(
            'div',
            'display:none;position:fixed;left:0;top:0;width:36px;height:48px;pointer-events:none;z-index:999999;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.42))'
        );
        const img = el('img', 'width:36px;height:48px;display:block');
        img.src = pinIcon('suggested', 'SP');
        img.alt = 'SP';
        floatingPinEl.appendChild(img);
        document.body.appendChild(floatingPinEl);
        return floatingPinEl;
    }

    function syncFloatingSpPinCursor() {
        const active = Boolean(wizard.open && wizard.droppingPin);
        let styleEl = document.getElementById(DROP_CURSOR_STYLE_ID);
        if (active) {
            if (!styleEl) {
                styleEl = document.createElement('style');
                styleEl.id = DROP_CURSOR_STYLE_ID;
                styleEl.textContent = '#map, #map * { cursor: crosshair !important; }';
                document.head.appendChild(styleEl);
            }
            ensureFloatingPinEl();
        } else {
            if (styleEl) styleEl.remove();
            if (floatingPinEl) floatingPinEl.style.display = 'none';
        }
    }

    function isMapCanvasTarget(target) {
        const mapRoot = mapViewportEl || document.getElementById('map');
        if (!mapRoot || !target || !mapRoot.contains(target)) return false;
        if (target.closest && target.closest('button, wz-button, a, input, textarea, select')) return false;
        return true;
    }

    function handleDocumentMouseMoveForSpCursor(e) {
        if (!wizard.open || !wizard.droppingPin) {
            if (floatingPinEl && floatingPinEl.style.display !== 'none') {
                floatingPinEl.style.display = 'none';
            }
            return;
        }
        const pinEl = ensureFloatingPinEl();
        if (!isMapCanvasTarget(e.target)) {
            pinEl.style.display = 'none';
            return;
        }
        // Align teardrop point tip (x=18, y=45 in 36x48 icon) right onto cursor tip
        pinEl.style.left = `${e.clientX - 18}px`;
        pinEl.style.top = `${e.clientY - 45}px`;
        pinEl.style.display = 'block';
    }

    async function placeSuggestedSpotAtClientXY(clientX, clientY) {
        if (!wizard.open || !sdk) return;
        const mapRoot = mapViewportEl || document.getElementById('map');
        if (!mapRoot) return;

        const targetSet = sets.find((x) => x.id === wizard.setId) || sets[0];
        if (!targetSet) return;

        let coord = null;
        try {
            coord = await sdk.Map.getLonLatFromPixel({ x: clientX, y: clientY });
        } catch (_) {
            try {
                const rect = mapRoot.getBoundingClientRect();
                coord = await sdk.Map.getLonLatFromMapPixel({
                    x: clientX - rect.left,
                    y: clientY - rect.top
                });
            } catch (_) {}
        }
        if (!coord || typeof coord.lat !== 'number' || typeof coord.lon !== 'number') return;

        let sp = targetSet.points.find((p) => p.type === 'suggested');
        if (sp) {
            sp.lat = coord.lat;
            sp.lon = coord.lon;
            sp.hidden = false;
        } else {
            sp = {
                id: nextPointId++,
                type: 'suggested',
                code: 'SP',
                label: 'Suggested Navigation Point',
                lat: coord.lat,
                lon: coord.lon,
                hidden: false
            };
            targetSet.points.push(sp);
        }

        wizard.droppingPin = false;
        syncFloatingSpPinCursor();

        sp._snap = await closestDrivableRoad(sp);
        wizard.noteDirty = false;
        if (!layerOn) await setLayerVisible(true);
        await drawPins();
        renderSetsList();
        setStatus(`Dropped SP (${coord.lat.toFixed(6)}, ${coord.lon.toFixed(6)}) — review note below & click Open Google Maps!`, 'green');
    }

    function handleMapClickToDropSp(e) {
        if (!wizard.open || !wizard.droppingPin || e.button !== 0) return;
        if (!isMapCanvasTarget(e.target)) return;
        if (dropDownPt && Math.hypot(e.clientX - dropDownPt.x, e.clientY - dropDownPt.y) > 6) {
            // User dragged to pan the map; keep pin floating on cursor
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        placeSuggestedSpotAtClientXY(e.clientX, e.clientY);
    }

    function handleMapRightClickForSuggestedSpot(e) {
        if (!wizard.open || !sdk) return;
        if (!isMapCanvasTarget(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        placeSuggestedSpotAtClientXY(e.clientX, e.clientY);
    }

    // =========================================================================
    // 8. Native Google Place Panel Button + Compact CSS + Map Layers Checkbox
    // =========================================================================
    function applyGooglePanelCompactCss() {
        let styleEl = document.getElementById(GP_COMPACT_STYLE_ID);
        if (!Settings.compactGooglePanel) {
            if (styleEl) styleEl.remove();
            return;
        }
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = GP_COMPACT_STYLE_ID;
            styleEl.textContent = `
                /* Tighten clunky spacing inside WME's selected Google Place edit panel */
                #edit-panel .google-place-edit, #edit-panel [class*="google-place"] {
                    gap: 6px !important;
                }
                #edit-panel wz-text-input[name^="name-Spanish"]:not([value*="a"]):not([value*="e"]):not([value*="i"]):not([value*="o"]):not([value*="u"]) {
                    margin-bottom: 2px !important;
                }
                #edit-panel .form-group {
                    margin-bottom: 8px !important;
                }
            `;
            document.head.appendChild(styleEl);
        }
    }

    async function getSelectedGooglePlaceId() {
        try {
            const s = await sdk.Editing.getSelection();
            return s && s.objectType === 'googlePlace' && s.ids?.length ? String(s.ids[0]) : null;
        } catch (_) {
            return null;
        }
    }

    async function getSelectedWazeVenue() {
        try {
            const s = await sdk.Editing.getSelection();
            if (!s || String(s.objectType).toLowerCase() !== 'venue' || !s.ids?.length) return null;
            const venue = await sdk.DataModel.Venues.getById({ venueId: String(s.ids[0]) });
            if (!venue) return null;
            const extIds = (venue.externalProviderIds || [])
                .map((x) => (typeof x === 'string' ? x : x?.id || x?.providerId || x?.uuid || ''))
                .filter(Boolean);
            return { name: venue.name || '(Unnamed Waze Place)', extIds };
        } catch (_) {
            return null;
        }
    }

    async function getActivePanelGooglePlaceId() {
        const directGid = await getSelectedGooglePlaceId();
        if (directGid) return directGid;
        const venue = await getSelectedWazeVenue();
        const linkedGid = (venue?.extIds || []).find((id) => /^ChIJ/.test(id));
        return linkedGid || null;
    }

    let syncingGpBtn = false;
    async function syncGooglePlacePanelButton() {
        if (syncingGpBtn) return;
        syncingGpBtn = true;
        try {
            const panel = document.querySelector('#edit-panel');
            let btnWrap = document.getElementById(GP_PANEL_BTN_ID);
            const gPlaceId = await getActivePanelGooglePlaceId();

            if (!panel || !Settings.googlePanelButton || !gPlaceId) {
                if (btnWrap) btnWrap.remove();
                return;
            }

            // Hide empty non-English language inputs dynamically inside #edit-panel when compact mode is active
            if (Settings.compactGooglePanel) {
                panel.querySelectorAll('wz-text-input[name^="name-"]').forEach((inp) => {
                    const nm = inp.getAttribute('name') || '';
                    if (!/^name-English/i.test(nm) && !(inp.value || '').trim()) {
                        const row = inp.closest('.form-group') || inp.parentElement;
                        if (row && !row.dataset.gpaCollapsed) {
                            row.style.display = 'none';
                            row.dataset.gpaCollapsed = '1';
                        }
                    }
                });
            }

            if (!btnWrap || !panel.contains(btnWrap)) {
                if (btnWrap) btnWrap.remove();
                btnWrap = el('div', 'display:flex;align-items:stretch;gap:6px');
                btnWrap.id = GP_PANEL_BTN_ID;

                const mainBtn = el('button');
                mainBtn.type = 'button';
                const img = el('img', 'width:12px;height:17px;flex-shrink:0;pointer-events:none');
                img.src = googleMapsOfficialPinSvg();
                img.alt = '';
                const labelSpan = el('span', 'pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis');
                mainBtn.append(img, labelSpan);

                const clearOtherBtn = el('button', '', 'Clear all');
                clearOtherBtn.type = 'button';
                clearOtherBtn.title = 'Remove all plotted Google NavPoint pins from map';

                const shadowUp = '0 1px 3px rgba(0,0,0,.2)';
                const applyPressEffect = (btn) => {
                    btn.addEventListener('mousedown', () => {
                        btn.style.boxShadow = 'inset 0 2px 5px rgba(0,0,0,.3)';
                        btn.style.transform = 'translateY(1px)';
                    });
                    const reset = () => {
                        btn.style.boxShadow = shadowUp;
                        btn.style.transform = '';
                    };
                    btn.addEventListener('mouseup', reset);
                    btn.addEventListener('mouseleave', reset);
                };
                applyPressEffect(mainBtn);
                applyPressEffect(clearOtherBtn);

                mainBtn.addEventListener('click', async () => {
                    const pid = await getActivePanelGooglePlaceId();
                    if (!pid || mainBtn.disabled) return;
                    const existingIdx = sets.findIndex((s) => s.placeId === pid);
                    if (existingIdx >= 0) {
                        sets.splice(existingIdx, 1);
                        if (!sets.length) {
                            wizard.open = false;
                            wizard.droppingPin = false;
                            syncFloatingSpPinCursor();
                        }
                        renderSetsList();
                        await drawPins();
                        return;
                    }
                    mainBtn.disabled = true;
                    mainBtn.style.opacity = '0.75';
                    labelSpan.textContent = 'Plotting NavPoints...';
                    try {
                        await plotGooglePlaceIdAndSaveSet(pid, true);
                    } finally {
                        mainBtn.disabled = false;
                        mainBtn.style.opacity = '1';
                        syncGooglePlacePanelButton();
                    }
                });

                clearOtherBtn.addEventListener('click', async () => {
                    sets.length = 0;
                    wizard.open = false;
                    wizard.droppingPin = false;
                    syncFloatingSpPinCursor();
                    renderSetsList();
                    await drawPins();
                });

                btnWrap._mainBtn = mainBtn;
                btnWrap._labelSpan = labelSpan;
                btnWrap._clearOtherBtn = clearOtherBtn;
                btnWrap.append(mainBtn, clearOtherBtn);
            }

            // Refresh active state (Plot vs active Remove + optional Clear all for other sets)
            if (btnWrap._mainBtn && !btnWrap._mainBtn.disabled) {
                const isThisPlotted = sets.some((s) => s.placeId === gPlaceId);
                const otherPlottedCount = sets.filter((s) => s.placeId !== gPlaceId).length;
                const shadowUp = '0 1px 3px rgba(0,0,0,.2)';
                const baseCss =
                    'flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 8px;border-radius:6px;' +
                    'font-family:Rubik,sans-serif;font-size:12px;line-height:1.2;cursor:pointer;box-shadow:' + shadowUp;

                if (isThisPlotted) {
                    btnWrap._labelSpan.textContent = 'Remove Google NavPoints';
                    btnWrap._mainBtn.style.cssText =
                        baseCss + ';border:1px solid #d32f2f;background:#fdeaea;color:#b71c1c;font-weight:500';
                } else {
                    btnWrap._labelSpan.textContent = 'Plot Google NavPoints in WME';
                    btnWrap._mainBtn.style.cssText =
                        baseCss + ';border:1px solid rgb(0,153,255);background:rgb(240,248,255);color:rgb(16,25,43);font-weight:400';
                }

                if (otherPlottedCount > 0) {
                    btnWrap._clearOtherBtn.textContent = isThisPlotted ? 'Clear all' : `Clear (${sets.length})`;
                    btnWrap._clearOtherBtn.style.cssText =
                        'display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;white-space:nowrap;padding:6px 8px;border-radius:6px;' +
                        'border:1px solid #d32f2f;background:#fdeaea;color:#b71c1c;font-family:Rubik,sans-serif;font-size:11px;font-weight:500;line-height:1.2;cursor:pointer;box-shadow:' +
                        shadowUp;
                } else {
                    btnWrap._clearOtherBtn.style.display = 'none';
                }
            }

            const cloneStrip = document.getElementById(CLONE_STRIP_ID);
            if (cloneStrip && panel.contains(cloneStrip)) {
                if (btnWrap.parentElement !== cloneStrip) {
                    btnWrap.style.margin = '6px 0 0';
                    btnWrap.style.padding = '0';
                    cloneStrip.append(btnWrap);
                }
            } else if (btnWrap.parentElement !== panel) {
                btnWrap.style.margin = '0';
                btnWrap.style.padding = '6px 16px';
                panel.append(btnWrap);
            }
        } finally {
            syncingGpBtn = false;
        }
    }

    // Injects a native <wz-checkbox> directly underneath WME's "Google Places -> Place names" layer menu
    function syncGooglePlacesLayerMenuCheckbox() {
        if (document.getElementById(SCRIPT_ID + '-layer-subcb')) return;
        const wzRef = [...document.querySelectorAll('wz-checkbox')].find((c) =>
            (c.textContent || '').replace(/\s+/g, ' ').trim().startsWith('Place names')
        );
        if (!wzRef) return;

        const wzCb = document.createElement('wz-checkbox');
        wzCb.id = SCRIPT_ID + '-layer-subcb';
        if (wzRef.className) wzCb.className = wzRef.className;
        wzCb.checked = layerOn;
        if (layerOn) wzCb.setAttribute('checked', '');
        wzCb.style.fontWeight = '400';
        wzCb.textContent = 'NavPoints';
        wzCb.addEventListener('change', (e) => {
            const next = typeof e.target?.checked === 'boolean' ? e.target.checked : !layerOn;
            setLayerVisible(next);
        });
        ui.googleMenuCb = wzCb;

        const rowParent = wzRef.parentElement;
        if (rowParent && rowParent.parentElement && rowParent.querySelectorAll('wz-checkbox').length === 1) {
            const rowClone = document.createElement(rowParent.tagName);
            rowClone.className = rowParent.className;
            rowClone.style.cssText = rowParent.style.cssText;
            rowClone.appendChild(wzCb);
            rowParent.after(rowClone);
        } else {
            wzCb.style.display = 'block';
            wzCb.style.marginTop = '6px';
            wzRef.after(wzCb);
        }
    }

    // =========================================================================
    // 9. Plotting Orchestration & Set Management
    // =========================================================================
    async function addOrReplaceSetFromRecord(record) {
        const points = buildOrderedPinList(record);
        if (!points.length) {
            setStatus('Google returned neither a pin nor NavPoints for this place.', 'yellow');
            return;
        }

        // Compute closest road snap info up front so residential warnings show immediately in the list
        for (const pt of points) {
            if (pt.type === 'navpoint' || pt.type === 'parking') {
                pt._snap = await closestDrivableRoad(pt);
            }
        }

        // Replace existing set if same Google Place ID already plotted
        const existingIdx = record.placeId ? sets.findIndex((s) => s.placeId === record.placeId) : -1;
        const newSet = {
            id: existingIdx >= 0 ? sets[existingIdx].id : nextSetId++,
            name: record.name || 'Google Place',
            placeId: record.placeId || '',
            address: record.address || '',
            placeTypes: record.types || [],
            points
        };

        if (existingIdx >= 0) sets.splice(existingIdx, 1, newSet);
        else sets.unshift(newSet);

        if (!layerOn) await setLayerVisible(true);
        renderSetsList();
        await fitPointsOnScreen(points);
        await drawPins();

        const driveCnt = points.filter((p) => p.type === 'navpoint' || p.type === 'parking').length;
        const walkCnt = points.filter((p) => p.type === 'walk').length;
        const summaryMsg = `Plotted "${newSet.name}": ${driveCnt} driving/parking, ${walkCnt} walk-only${walkCnt ? ' (hidden)' : ''}.`;
        setStatus(summaryMsg, 'green');
        showToast(summaryMsg, 'green', true);
    }

    async function plotGooglePlaceIdAndSaveSet(placeId, fromPanel = false) {
        try {
            setStatus('Looking up Google NavPoints...', 'blue');
            if (fromPanel) showToast('Fetching Google NavPoints...', 'blue', false);
            const record = await lookupGooglePlaceById(placeId);
            await addOrReplaceSetFromRecord(record);
        } catch (err) {
            setStatus(err.message, 'red');
            showToast(err.message, 'red', true);
        }
    }

    async function runSmartQuery(rawInput) {
        const q = String(rawInput || '').trim();
        if (!q) {
            setStatus('Type a place/address, or paste a Place ID or WME permalink.', 'yellow');
            return;
        }
        hideAutocompleteDropdown();

        // 1. WME Permalink with ?googlePlaces=ChIJ...
        try {
            const u = new URL(q);
            const gp = u.searchParams.get('googlePlaces');
            if (gp) {
                await plotGooglePlaceIdAndSaveSet(gp.split(',')[0].trim());
                return;
            }
        } catch (_) {}

        // 2. Raw Google Place ID (ChIJ...)
        const pidMatch = q.match(/^ChIJ[A-Za-z0-9_-]{10,}$/);
        if (pidMatch) {
            await plotGooglePlaceIdAndSaveSet(pidMatch[0]);
            return;
        }

        // 3. Address or Text Search
        try {
            setStatus(`Looking up "${q}"...`, 'blue');
            const center = await sdk.Map.getMapCenter();
            const record = await lookupGoogleByAddressOrText(q, center);
            await addOrReplaceSetFromRecord(record);
        } catch (err) {
            setStatus(err.message, 'red');
        }
    }

    // =========================================================================
    // 10. Sidebar Tab UI (Clean Layout, ⚙ Gear Settings, Persistent Sets)
    // =========================================================================
    function el(tag, css, text) {
        const node = document.createElement(tag);
        if (css) node.style.cssText = css;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function makeBtn(text, bg, onClick, small = false) {
        const shadowUp = '0 2px 5px rgba(0,0,0,.28)';
        const b = el(
            'button',
            `border:0;border-radius:6px;background:${bg};color:#fff;font-weight:700;cursor:pointer;white-space:nowrap;flex-shrink:0;line-height:1.2;box-shadow:${shadowUp};` +
                (small ? 'padding:4px 8px;font-size:11px' : 'padding:7px 11px;font-size:12px'),
            text
        );
        b.type = 'button';
        b.addEventListener('mousedown', () => { b.style.transform = 'translateY(1px)'; });
        b.addEventListener('mouseup', () => { b.style.transform = ''; });
        b.addEventListener('mouseleave', () => { b.style.transform = ''; });
        b.addEventListener('click', onClick);
        return b;
    }

    function showToast(text, colorKey = 'blue', showOpenTabBtn = false) {
        let t = document.getElementById(SCRIPT_ID + '-toast');
        if (!t) {
            t = el(
                'div',
                'position:fixed;top:68px;left:50%;transform:translateX(-50%);z-index:10001;max-width:560px;padding:8px 14px;border-radius:7px;font:600 12px sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.38);display:flex;align-items:center;gap:10px'
            );
            t.id = SCRIPT_ID + '-toast';
            document.body.appendChild(t);
        }
        t.style.background = UI_COLORS[colorKey] || UI_COLORS.blue;
        t.style.color = colorKey === 'yellow' ? '#111' : '#fff';
        t.textContent = '';
        const span = el('span', 'cursor:pointer', text);
        span.onclick = () => t.remove();
        t.appendChild(span);

        if (showOpenTabBtn && ui.tabLabel) {
            const openBtn = el(
                'button',
                'background:rgba(255,255,255,0.22);color:inherit;border:1px solid rgba(255,255,255,0.6);border-radius:4px;padding:2px 7px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap',
                'Open List'
            );
            openBtn.onclick = () => {
                ui.tabLabel.click();
                t.remove();
            };
            t.appendChild(openBtn);
        }

        clearTimeout(t._timer);
        t._timer = setTimeout(() => t.remove(), colorKey === 'red' ? 9000 : 4500);
    }

    function setStatus(text, colorKey = 'grey') {
        if (!ui.status) return;
        ui.status.textContent = text;
        ui.status.style.display = text ? 'block' : 'none';
        ui.status.style.background = UI_COLORS[colorKey] || UI_COLORS.grey;
        ui.status.style.color = colorKey === 'yellow' ? '#111' : '#fff';
    }

    function updateQuotaLabel() {
        if (!ui.quotaLabel) return;
        ui.quotaLabel.textContent = `API Calls (${Settings.usageMonth}): ${Settings.usageCount} / ${Settings.monthlyCap}`;
    }

    function openGearPanel(open) {
        if (!ui.gearBox || !ui.gearBtn) return;
        ui.gearBox.style.display = open ? 'block' : 'none';
        ui.gearBtn.style.background = open ? UI_COLORS.blue : UI_COLORS.grey;
    }

    function hideAutocompleteDropdown() {
        if (ui.acList) {
            ui.acList.style.display = 'none';
            ui.acList.textContent = '';
        }
    }

    async function onSearchInputTyped() {
        const val = ui.searchInput.value.trim();
        clearTimeout(liveMapTimer);
        if (val.length < 2 || /^ChIJ[A-Za-z0-9_-]{10,}$/.test(val) || /^https?:\/\//i.test(val)) {
            hideAutocompleteDropdown();
            return;
        }

        liveMapTimer = setTimeout(async () => {
            const center = await sdk.Map.getMapCenter();
            const rows = await fetchLiveMapAutocomplete(val, center);
            if (!rows.length || ui.searchInput.value.trim() !== val) {
                hideAutocompleteDropdown();
                return;
            }

            ui.acList.textContent = '';
            for (const r of rows) {
                const item = el(
                    'div',
                    'display:flex;align-items:center;gap:8px;padding:6px 8px;cursor:pointer;border-bottom:1px solid rgba(128,128,128,0.18)'
                );
                item.addEventListener('mouseenter', () => { item.style.background = 'rgba(0,153,255,0.10)'; });
                item.addEventListener('mouseleave', () => { item.style.background = ''; });

                const badge = el('img', 'width:18px;height:22px;flex-shrink:0');
                badge.src = searchSourceBadgeSvg(r.isGoogle);
                badge.title = r.isGoogle
                    ? 'Google Maps Place (click to plot NavPoints)'
                    : r.linkedGoogleId
                        ? 'Waze Place linked to Google (click to plot linked Google NavPoints)'
                        : 'Waze Place ($0 — click to center)';

                const textCol = el('div', 'flex:1;min-width:0');
                const topRow = el('div', 'display:flex;justify-content:space-between;align-items:baseline;gap:6px');
                const topLine = el('div', 'font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', r.name);
                const distBadge = el('span', 'font-size:10px;color:#555;font-weight:600;flex-shrink:0', r.distText);
                topRow.append(topLine, distBadge);

                const srcTag = r.isGoogle ? 'Google' : r.linkedGoogleId ? 'Waze (linked)' : 'Waze';
                const subParts = [srcTag, r.address].filter(Boolean);
                const subLine = el('div', 'font-size:11px;color:#777;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', subParts.join(' · '));
                textCol.append(topRow, subLine);

                item.append(badge, textCol);
                item.addEventListener('click', async () => {
                    hideAutocompleteDropdown();
                    ui.searchInput.value = r.name;
                    if (r.isGoogle && r.googlePlaceId) {
                        await plotGooglePlaceIdAndSaveSet(r.googlePlaceId);
                    } else if (r.linkedGoogleId) {
                        await plotGooglePlaceIdAndSaveSet(r.linkedGoogleId);
                    } else {
                        const z = Math.max(await sdk.Map.getZoomLevel(), 18);
                        await sdk.Map.setMapCenter({ lonLat: { lon: r.lon, lat: r.lat }, zoomLevel: z });
                        setStatus(`Centered on unlinked Waze Place "${r.name}" (click Plot to search Google API).`, 'grey');
                    }
                });
                ui.acList.appendChild(item);
            }

            // Always include a direct Google API search fallback at the bottom of the dropdown
            const directItem = el(
                'div',
                'padding:6px 8px;cursor:pointer;font-size:11px;font-weight:600;color:#0099ff;text-align:center;background:rgba(0,153,255,0.05)'
            );
            directItem.textContent = `Search Google Places API directly for "${val}" (1 call)`;
            directItem.onclick = () => runSmartQuery(val);
            ui.acList.appendChild(directItem);

            ui.acList.style.display = 'block';
        }, 220);
    }

    async function refreshSelectedSelectionBanner() {
        if (!ui.selectionBar) return;
        const gId = await getSelectedGooglePlaceId();
        if (gId) {
            ui.selectionBar.style.display = 'block';
            ui.selectionBar.textContent = '';
            const b = makeBtn('Plot Selected Google Place (' + gId.slice(0, 12) + '...)', UI_COLORS.blue, () => plotGooglePlaceIdAndSaveSet(gId));
            b.style.width = '100%';
            ui.selectionBar.appendChild(b);
            return;
        }

        const venue = await getSelectedWazeVenue();
        if (venue && venue.extIds.length) {
            ui.selectionBar.style.display = 'block';
            ui.selectionBar.textContent = '';
            const b = makeBtn(`Plot Linked Google ID for "${venue.name.slice(0, 22)}"`, UI_COLORS.blue, () => plotGooglePlaceIdAndSaveSet(venue.extIds[0]));
            b.style.width = '100%';
            ui.selectionBar.appendChild(b);
            return;
        }

        ui.selectionBar.style.display = 'none';
        ui.selectionBar.textContent = '';
    }

    function makeEditableSetTitle(s) {
        const visCount = s.points.filter((p) => !p.hidden).length;
        const title = el(
            'b',
            'flex:1;cursor:text;overflow-wrap:anywhere;font-size:12px',
            `${s.name || 'Set ' + s.id} (${visCount}/${s.points.length}) ✎`
        );
        title.title = 'Click to rename set';
        title.onclick = () => {
            const inp = el('input', 'flex:1;min-width:0;font-weight:700;font-size:12px');
            inp.type = 'text';
            inp.value = s.name || '';
            let finished = false;
            const finish = (keep) => {
                if (finished) return;
                finished = true;
                if (keep) s.name = inp.value.trim();
                renderSetsList();
            };
            inp.addEventListener('keydown', (e) => {
                e.stopPropagation();
                if (e.key === 'Enter') finish(true);
                else if (e.key === 'Escape') finish(false);
            });
            inp.addEventListener('blur', () => finish(true));
            title.replaceWith(inp);
            inp.focus();
        };
        return title;
    }

    function renderSetsList() {
        unflashPoint();
        saveSets();
        if (!ui.setsContainer) return;
        ui.setsContainer.textContent = '';

        for (const s of sets) {
            const card = el(
                'div',
                'border:1px solid rgba(128,128,128,0.28);border-radius:8px;padding:7px 8px;margin-top:8px;background:var(--background_default,#fff)'
            );

            const head = el('div', 'display:flex;align-items:center;gap:6px;border-bottom:1px solid rgba(128,128,128,0.2);padding-bottom:5px');
            const allCb = el('input', 'margin:0;cursor:pointer');
            allCb.type = 'checkbox';
            allCb.title = 'Show or hide all pins in this set';
            allCb.checked = s.points.some((p) => !p.hidden);
            allCb.onchange = () => {
                s.points.forEach((p) => { p.hidden = !allCb.checked; });
                renderSetsList();
                drawPins();
            };

            const fitSetBtn = makeBtn('Fit', UI_COLORS.grey, () => fitPointsOnScreen(s.points), true);
            const delSetBtn = makeBtn('Delete', UI_COLORS.grey, () => {
                sets.splice(sets.indexOf(s), 1);
                renderSetsList();
                drawPins();
            }, true);

            head.append(allCb, makeEditableSetTitle(s), fitSetBtn, delSetBtn);
            card.appendChild(head);

            const isCommercial = (s.placeTypes || []).some((t) => COMMERCIAL_TYPES.has(t));

            for (const p of s.points) {
                const row = el('div', 'display:flex;align-items:center;gap:6px;padding:4px 0;border-top:1px dashed rgba(128,128,128,0.12)');
                row.dataset.pointId = String(p.id);

                const cb = el('input', 'margin:0;cursor:pointer');
                cb.type = 'checkbox';
                cb.checked = !p.hidden;
                cb.onchange = () => {
                    p.hidden = !cb.checked;
                    renderSetsList();
                    drawPins();
                };

                const img = el('img', 'width:18px;height:24px;flex-shrink:0;cursor:pointer');
                img.src = pinIcon(p.type, p.code);

                const infoCol = el('div', 'flex:1;min-width:0;cursor:pointer');
                const mainLabel = el('div', 'font-size:12px;overflow-wrap:anywhere', p.label);
                infoCol.appendChild(mainLabel);

                if (p._snap) {
                    const trap = isCommercial && (p.type === 'navpoint' || p.type === 'parking') && p._snap.roadType === 1;
                    const snapText = `→ ${p._snap.streetName} (${formatMilesOrKm(p._snap.distanceMeters, true)})` +
                        (trap ? ' ⚠ Residential snap!' : '');
                    const snapLine = el(
                        'div',
                        `font-size:10px;color:${trap ? UI_COLORS.red : '#666'};font-weight:${trap ? '700' : '400'}`,
                        snapText
                    );
                    infoCol.appendChild(snapLine);
                }

                const jumpToPin = async () => {
                    p.hidden = false;
                    if (!layerOn) await setLayerVisible(true);
                    const curZ = await sdk.Map.getZoomLevel();
                    await sdk.Map.setMapCenter({ lonLat: { lon: p.lon, lat: p.lat }, zoomLevel: Math.max(curZ || JUMP_ZOOM, JUMP_ZOOM) });
                    clickedLinePointId = p.id;
                    renderSetsList();
                    await drawPins();
                };
                img.onclick = jumpToPin;
                infoCol.onclick = jumpToPin;
                infoCol.title = `Click to zoom (${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}) · Hover to flash pin & show road snap line`;

                for (const hoverTarget of [img, infoCol]) {
                    hoverTarget.addEventListener('mouseenter', () => flashPoint(p));
                    hoverTarget.addEventListener('mouseleave', unflashPoint);
                }

                const copyBtn = makeBtn('Copy', UI_COLORS.grey, async () => {
                    try {
                        await navigator.clipboard.writeText(`${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`);
                        copyBtn.textContent = '✓';
                        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1000);
                    } catch (_) {}
                }, true);

                const delBtn = makeBtn('✕', UI_COLORS.grey, () => {
                    s.points.splice(s.points.indexOf(p), 1);
                    if (!s.points.length) sets.splice(sets.indexOf(s), 1);
                    renderSetsList();
                    drawPins();
                }, true);

                row.append(cb, img, infoCol, copyBtn, delBtn);
                card.appendChild(row);
            }

            ui.setsContainer.appendChild(card);
        }
        renderReportFooter();
        syncGooglePlacePanelButton();
    }

    async function renderReportFooter() {
        if (!ui.reportFooter) return;
        ui.reportFooter.textContent = '';

        if (!sets.length) {
            wizard.open = false;
            wizard.droppingPin = false;
            syncFloatingSpPinCursor();
            return;
        }

        // Resting state: one subtle, quiet button at the very bottom
        if (!wizard.open) {
            const quietBtn = el(
                'button',
                'width:100%;margin-top:10px;padding:6px 10px;border-radius:6px;border:1px solid rgba(128,128,128,0.35);background:transparent;color:var(--content_default,#555);font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap',
                'Report Bad Google NavPoint'
            );
            quietBtn.type = 'button';
            quietBtn.addEventListener('mouseenter', () => { quietBtn.style.background = 'rgba(128,128,128,0.08)'; });
            quietBtn.addEventListener('mouseleave', () => { quietBtn.style.background = 'transparent'; });
            quietBtn.onclick = () => openReportWizard();
            ui.reportFooter.appendChild(quietBtn);
            return;
        }

        // Active guided report box
        let activeSet = sets.find((s) => s.id === wizard.setId) || sets[0];
        wizard.setId = activeSet.id;

        const center = sdk ? await sdk.Map.getMapCenter() : null;
        const envMiles = center ? geoEnvFor(center) === 'na' : true;
        const repCoord = getSetRepresentativeCoord(activeSet);
        const activeDistM = center && repCoord ? haversineMeters(center.lat, center.lon, repCoord.lat, repCoord.lon) : 0;

        const candidateBadPts = activeSet.points.filter((p) => p.type !== 'suggested');
        let activeBadPt = candidateBadPts.find((p) => p.id === wizard.badPointId) || getDefaultBadPoint(activeSet);
        wizard.badPointId = activeBadPt ? activeBadPt.id : null;

        const spPt = activeSet.points.find((p) => p.type === 'suggested') || null;

        const box = el(
            'div',
            'margin-top:10px;padding:9px;border-radius:8px;border:1px solid rgba(26,115,232,0.45);background:var(--background_default,#f8faff);font-size:11px'
        );

        const titleRow = el('div', 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px');
        titleRow.append(
            el('b', 'font-size:12px', 'Report Bad Google NavPoint'),
            el('span', 'cursor:pointer;color:#777;font-size:13px;padding:0 4px', '✕')
        );
        titleRow.lastChild.onclick = closeReportWizard;
        box.appendChild(titleRow);

        if (activeDistM > 1000) {
            box.appendChild(
                el(
                    'div',
                    'padding:5px 7px;margin-bottom:6px;border-radius:5px;background:rgba(249,168,37,0.2);color:#8c5800;font-weight:600',
                    `⚠ "${activeSet.name}" is ${formatMilesOrKm(activeDistM, envMiles)} from your current map view. Confirm below:`
                )
            );
        }

        // Step 1: Confirm Place
        box.appendChild(el('div', 'font-weight:600;margin-bottom:2px', '1. Place being reported:'));
        const setSelect = el('select', 'width:100%;padding:4px 6px;border-radius:5px;border:1px solid #bbb;font-size:11px;margin-bottom:6px');
        for (const s of sets) {
            const c = getSetRepresentativeCoord(s);
            const dTxt = center && c ? ` (${formatMilesOrKm(haversineMeters(center.lat, center.lon, c.lat, c.lon), envMiles)})` : '';
            const opt = el('option', '', `${s.name || 'Set ' + s.id}${dTxt}`);
            opt.value = String(s.id);
            if (s.id === activeSet.id) opt.selected = true;
            setSelect.appendChild(opt);
        }
        setSelect.onchange = () => {
            wizard.setId = Number(setSelect.value);
            const chosen = sets.find((x) => x.id === wizard.setId) || sets[0];
            const defPt = getDefaultBadPoint(chosen);
            wizard.badPointId = defPt ? defPt.id : null;
            wizard.droppingPin = !chosen.points.some((p) => p.type === 'suggested');
            wizard.noteDirty = false;
            syncFloatingSpPinCursor();
            renderReportFooter();
        };
        box.appendChild(setSelect);

        // Step 1b: Which point is wrong
        if (candidateBadPts.length > 1) {
            box.appendChild(el('div', 'font-weight:600;margin-bottom:2px', 'Which Google point is wrong?'));
            const ptSelect = el('select', 'width:100%;padding:4px 6px;border-radius:5px;border:1px solid #bbb;font-size:11px;margin-bottom:6px');
            for (const p of candidateBadPts) {
                const { fullName } = describeGooglePointForReport(p);
                const opt = el('option', '', `${fullName} (${p.code})`);
                opt.value = String(p.id);
                if (activeBadPt && p.id === activeBadPt.id) opt.selected = true;
                ptSelect.appendChild(opt);
            }
            ptSelect.onchange = () => {
                wizard.badPointId = Number(ptSelect.value);
                wizard.noteDirty = false;
                const chosenPt = candidateBadPts.find((p) => p.id === wizard.badPointId);
                if (chosenPt) flashPoint(chosenPt);
                renderReportFooter();
            };
            box.appendChild(ptSelect);
        }

        // Step 2: Visual SP pin header + Click-to-drop floating cursor pin
        const step2Hdr = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin:2px 0 4px');
        const step2TitleLeft = el('div', 'display:flex;align-items:center;gap:5px;min-width:0');
        const step2PinIcon = el('img', 'width:15px;height:20px;flex-shrink:0');
        step2PinIcon.src = pinIcon('suggested', 'SP');
        step2PinIcon.alt = 'SP';
        step2TitleLeft.append(step2PinIcon, el('span', 'font-weight:600', '2. Suggested Navigation Point:'));
        step2Hdr.appendChild(step2TitleLeft);

        const step2Actions = el('div', 'display:flex;align-items:center;gap:8px;flex-shrink:0');
        if (wizard.droppingPin) {
            const cancelDropLink = el('span', 'color:#666;cursor:pointer;font-weight:600;white-space:nowrap', spPt ? 'Cancel move' : 'Skip');
            cancelDropLink.onclick = () => {
                wizard.droppingPin = false;
                syncFloatingSpPinCursor();
                renderReportFooter();
            };
            step2Actions.appendChild(cancelDropLink);
        } else {
            const moveSpLink = el('span', 'color:#00897b;cursor:pointer;font-weight:600;white-space:nowrap', spPt ? 'Move pin' : 'Drop pin');
            moveSpLink.onclick = () => {
                wizard.droppingPin = true;
                syncFloatingSpPinCursor();
                renderReportFooter();
            };
            step2Actions.appendChild(moveSpLink);

            if (spPt) {
                const clearSpLink = el('span', 'color:#888;cursor:pointer;font-weight:600;white-space:nowrap', 'Clear');
                clearSpLink.onclick = async () => {
                    activeSet.points.splice(activeSet.points.indexOf(spPt), 1);
                    wizard.droppingPin = true;
                    wizard.noteDirty = false;
                    syncFloatingSpPinCursor();
                    await drawPins();
                    renderSetsList();
                };
                step2Actions.appendChild(clearSpLink);
            }
        }
        step2Hdr.appendChild(step2Actions);
        box.appendChild(step2Hdr);

        if (wizard.droppingPin) {
            box.appendChild(
                el(
                    'div',
                    'padding:6px 8px;margin-bottom:7px;border-radius:6px;border:1px dashed #00A843;background:rgba(0,168,67,0.08);color:#0b6b32;font-weight:600;line-height:1.35',
                    'Move cursor over the WME map and click to drop the SP pin where vehicles need to be routed (drag to pan, Esc to cancel).'
                )
            );
        } else if (spPt) {
            const snapInfo = spPt._snap?.streetName ? ` → ${spPt._snap.streetName}` : '';
            const spBox = el(
                'div',
                'padding:6px 8px;margin-bottom:7px;border-radius:6px;border:1px solid rgba(0,168,67,0.45);background:rgba(0,168,67,0.07);line-height:1.35'
            );
            spBox.append(
                el('div', 'font-weight:600;color:#0b6b32', `SP: ${spPt.lat.toFixed(6)}, ${spPt.lon.toFixed(6)}${snapInfo}`),
                el('div', 'font-size:10px;color:#555;margin-top:2px', 'Click "Move pin" (or right-click on the map) to reposition it.')
            );
            box.appendChild(spBox);
        } else {
            box.appendChild(
                el(
                    'div',
                    'padding:6px 8px;margin-bottom:7px;border-radius:6px;border:1px solid rgba(128,128,128,0.3);background:rgba(128,128,128,0.05);color:#666;line-height:1.35',
                    'No SP pin placed. Click "Drop pin" above to place one on the map.'
                )
            );
        }

        // Step 3: Auto-fitting editable note & Launch button
        box.appendChild(el('div', 'font-weight:600;margin-bottom:2px', '3. Note for Google (auto-copied & filled):'));
        const noteArea = el(
            'textarea',
            'width:100%;min-height:76px;max-height:240px;overflow-y:hidden;resize:vertical;box-sizing:border-box;padding:6px 7px;border-radius:5px;border:1px solid #bbb;font-size:11px;line-height:1.4;margin-bottom:7px'
        );
        noteArea.value = wizard.noteDirty ? wizard.customNote : buildFixNote(activeSet, activeBadPt);
        const autoFitNoteArea = () => {
            noteArea.style.height = 'auto';
            const needed = Math.max(76, noteArea.scrollHeight + 2);
            if (needed <= 240) {
                noteArea.style.height = `${needed}px`;
                noteArea.style.overflowY = 'hidden';
            } else {
                noteArea.style.height = '240px';
                noteArea.style.overflowY = 'auto';
            }
        };
        noteArea.addEventListener('keydown', (e) => e.stopPropagation());
        noteArea.addEventListener('input', () => {
            wizard.noteDirty = true;
            wizard.customNote = noteArea.value;
            autoFitNoteArea();
        });
        box.appendChild(noteArea);

        const bottomBtns = el('div', 'display:flex;gap:6px');
        const goBtn = makeBtn('Open Google Maps & Report ↗', '#1a73e8', () => {
            launchGoogleMapsReport(activeSet, activeBadPt, noteArea.value);
            closeReportWizard();
        }, true);
        goBtn.style.flex = '1';
        goBtn.style.padding = '6px 8px';

        const cancelBtn = makeBtn('Cancel', UI_COLORS.grey, closeReportWizard, true);
        cancelBtn.style.padding = '6px 10px';

        bottomBtns.append(goBtn, cancelBtn);
        box.appendChild(bottomBtns);
        ui.reportFooter.appendChild(box);
        autoFitNoteArea();
        requestAnimationFrame(autoFitNoteArea);
    }

    async function buildSidebarTab() {
        const { tabLabel, tabPane } = await sdk.Sidebar.registerScriptTab();
        ui.tabLabel = tabLabel;
        const tabIcon = el('img', 'width:15px;height:21px;display:block;margin:0 auto');
        tabIcon.src = googleMapsOfficialPinSvg();
        tabIcon.alt = SCRIPT_NAME;
        tabLabel.replaceChildren(tabIcon);
        tabLabel.title = SCRIPT_NAME;
        tabPane.style.padding = '10px';

        // Header Row with Gear Icon
        const headerRow = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:6px');
        headerRow.appendChild(el('b', 'font-size:14px', SCRIPT_NAME));
        ui.gearBtn = makeBtn('⚙', UI_COLORS.grey, () => {
            openGearPanel(ui.gearBox.style.display === 'none');
        }, true);
        ui.gearBtn.style.fontSize = '15px';
        ui.gearBtn.title = 'API Key & Settings';
        headerRow.appendChild(ui.gearBtn);

        const subTitle = el('div', 'font-size:11px;color:#777;margin:2px 0 8px', `v${SCRIPT_VERSION} · TxAgBQ · pins saved until cleared`);

        // Hidden Gear Settings Panel
        ui.gearBox = el('div', 'display:none;border:1px solid rgba(128,128,128,0.35);border-radius:8px;padding:9px;margin-bottom:8px;background:var(--background_default,#f8f9fa)');
        const demoHelp = el('div', 'font-size:11px;margin-bottom:6px');
        demoHelp.innerHTML =
            `<b>Google API Key:</b> Need a quick key with no credit card? ` +
            `<a href="https://developers.google.com/maps/documentation/javascript/demo-key" target="_blank" rel="noopener noreferrer" style="color:#0099ff;font-weight:600;">Get a Google Demo Key ↗</a>`;

        const keyRow = el('div', 'display:flex;gap:5px;margin-bottom:8px');
        const keyInput = el('input', 'flex:1;min-width:0;padding:5px 7px;border-radius:5px;border:1px solid #bbb;font-size:12px');
        keyInput.type = 'password';
        keyInput.placeholder = 'AIzaSy...';
        keyInput.value = Settings.apiKey;
        keyInput.addEventListener('keydown', (e) => e.stopPropagation());
        const saveKeyBtn = makeBtn('Save', UI_COLORS.blue, () => {
            Settings.apiKey = keyInput.value.trim();
            saveSettings();
            openGearPanel(false);
            setStatus(Settings.apiKey ? 'API key saved in this browser.' : 'API key cleared.', 'green');
        }, true);
        keyRow.append(keyInput, saveKeyBtn);

        const makeGearToggle = (labelTxt, prop) => {
            const lbl = el('label', 'display:flex;align-items:flex-start;gap:6px;font-size:11px;margin:5px 0;cursor:pointer');
            const c = el('input', 'margin:2px 0 0;cursor:pointer');
            c.type = 'checkbox';
            c.checked = Boolean(Settings[prop]);
            c.onchange = () => {
                Settings[prop] = c.checked;
                saveSettings();
                syncGooglePlacePanelButton();
            };
            lbl.append(c, document.createTextNode(labelTxt));
            return lbl;
        };

        const capRow = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:6px;font-size:11px');
        capRow.appendChild(document.createTextNode('Monthly safety cap:'));
        const capInput = el('input', 'width:75px;padding:3px 6px;border-radius:4px;border:1px solid #bbb;font-size:11px');
        capInput.type = 'number';
        capInput.value = String(Settings.monthlyCap);
        capInput.addEventListener('keydown', (e) => e.stopPropagation());
        capInput.onchange = () => {
            const v = parseInt(capInput.value, 10);
            if (Number.isFinite(v) && v >= 20) {
                Settings.monthlyCap = v;
                saveSettings();
            }
        };
        capRow.appendChild(capInput);

        ui.quotaLabel = el('div', 'font-size:11px;color:#666;margin-top:5px');
        ui.gearBox.append(
            demoHelp,
            keyRow,
            makeGearToggle('Enrich with Geocoding v4 Destinations (addresses & road names)', 'useDestinationsApi'),
            makeGearToggle('Add "Plot Google NavPoints" button to WME Google Place panel', 'googlePanelButton'),
            makeGearToggle('Compact empty language fields on WME Google Place panel', 'compactGooglePanel'),
            makeGearToggle('Include Walk-only points at bottom of set (unchecked by default)', 'includeWalkPoints'),
            capRow,
            ui.quotaLabel
        );
        updateQuotaLabel();
        if (!Settings.apiKey) openGearPanel(true);

        // Layer & Road-Snap Quick Toggles
        const togglesBar = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-size:12px');
        const showPinsLbl = el('label', 'display:flex;align-items:center;gap:5px;cursor:pointer');
        ui.showPinsCb = el('input', 'margin:0;cursor:pointer');
        ui.showPinsCb.type = 'checkbox';
        ui.showPinsCb.checked = layerOn;
        ui.showPinsCb.onchange = () => setLayerVisible(ui.showPinsCb.checked);
        showPinsLbl.append(ui.showPinsCb, document.createTextNode('Show pins'));

        const allLinesLbl = el('label', 'display:flex;align-items:center;gap:5px;cursor:pointer');
        allLinesLbl.title = 'Draws aquamarine lines from all visible pins to their closest drivable WME road';
        const allLinesCb = el('input', 'margin:0;cursor:pointer');
        allLinesCb.type = 'checkbox';
        allLinesCb.checked = showAllLines;
        allLinesCb.onchange = () => {
            showAllLines = allLinesCb.checked;
            drawRoadSnapLines();
        };
        allLinesLbl.append(allLinesCb, document.createTextNode('All road lines'));

        const clearAllBtn = makeBtn('Clear all', UI_COLORS.grey, () => {
            sets.length = 0;
            wizard.open = false;
            wizard.droppingPin = false;
            syncFloatingSpPinCursor();
            setStatus('', 'grey');
            renderSetsList();
            drawPins();
        }, true);
        togglesBar.append(showPinsLbl, allLinesLbl, clearAllBtn);

        // Selected WME / Google Place Quick Banner
        ui.selectionBar = el('div', 'display:none;margin-bottom:8px');

        // Free LiveMap Search + Place ID / Permalink Box
        const searchWrap = el('div', 'position:relative;margin-bottom:6px');
        const searchRow = el('div', 'display:flex;gap:5px');
        ui.searchInput = el('input', 'flex:1;min-width:0;padding:6px 8px;border-radius:6px;border:1px solid rgba(128,128,128,0.45);font-size:12px');
        ui.searchInput.placeholder = 'Search place (free) or paste ChIJ... / address';
        ui.searchInput.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                runSmartQuery(ui.searchInput.value);
            } else if (e.key === 'Escape') {
                hideAutocompleteDropdown();
            }
        });
        ui.searchInput.addEventListener('input', onSearchInputTyped);
        const plotSearchBtn = makeBtn('Plot', UI_COLORS.blue, () => runSmartQuery(ui.searchInput.value));
        searchRow.append(ui.searchInput, plotSearchBtn);

        ui.acList = el(
            'div',
            'display:none;position:absolute;left:0;right:0;top:100%;z-index:9999;background:var(--background_default,#fff);border:1px solid rgba(128,128,128,0.4);border-radius:6px;margin-top:2px;max-height:260px;overflow-y:auto;box-shadow:0 4px 12px rgba(0,0,0,0.25)'
        );
        searchWrap.append(searchRow, ui.acList);
        document.addEventListener('click', (e) => {
            if (!searchWrap.contains(e.target)) hideAutocompleteDropdown();
        });

        // Collapsible Manual Coordinate Paste (from Coordinates Assist)
        const manualDetails = el('details', 'margin-bottom:6px;font-size:11px');
        const manualSummary = el('summary', 'cursor:pointer;color:#666;font-weight:600', 'Paste coordinates manually (URs / raw coords)');
        const manualBox = el('textarea', 'width:100%;height:90px;box-sizing:border-box;font-size:11px;margin-top:5px;border-radius:6px;border:1px solid #bbb;padding:5px');
        manualBox.placeholder = 'Name: Optional Set Name\nPin\n29.799480, -98.709377\nParking 1\n29.799605, -98.708905';
        manualBox.addEventListener('keydown', (e) => e.stopPropagation());
        const plotManualBtn = makeBtn('Plot Pasted Coordinates', UI_COLORS.blue, async () => {
            const { name, points, warnings } = parseManualCoordsBlock(manualBox.value);
            if (!points.length) {
                setStatus('No valid coordinates found in pasted text.', 'red');
                return;
            }
            const newSet = {
                id: nextSetId++,
                name: name || `Pasted Set ${nextSetId - 1}`,
                placeId: '',
                address: '',
                placeTypes: [],
                points: points.map((p) => ({ ...p, id: nextPointId++, hidden: false }))
            };
            sets.unshift(newSet);
            manualBox.value = '';
            manualDetails.open = false;
            if (!layerOn) await setLayerVisible(true);
            renderSetsList();
            await fitPointsOnScreen(newSet.points);
            await drawPins();
            setStatus(
                `Plotted ${newSet.points.length} pasted point(s).` + (warnings.length ? ` (${warnings[0]})` : ''),
                warnings.length ? 'yellow' : 'green'
            );
        }, true);
        plotManualBtn.style.marginTop = '5px';
        plotManualBtn.style.width = '100%';
        manualDetails.append(manualSummary, manualBox, plotManualBtn);

        ui.status = el('div', 'display:none;padding:6px 8px;border-radius:6px;font-size:11px;font-weight:600;margin:6px 0');
        ui.setsContainer = el('div');
        ui.reportFooter = el('div');

        tabPane.append(headerRow, subTitle, ui.gearBox, togglesBar, ui.selectionBar, searchWrap, manualDetails, ui.status, ui.setsContainer, ui.reportFooter);
    }

    // =========================================================================
    // 11. Initialization
    // =========================================================================
    async function initWme() {
        const pageWin = 'unsafeWindow' in window ? window.unsafeWindow : window;
        await pageWin.SDK_INITIALIZED;
        sdk = await pageWin.getWmeSdk({
            scriptId: SCRIPT_ID,
            scriptName: SCRIPT_NAME,
            mode: 'async'
        });

        if (!(await sdk.State.isReady())) {
            await sdk.Events.once({ eventName: 'wme-ready' });
        }

        loadSettingsAndSets();
        applyGooglePanelCompactCss();
        try {
            mapViewportEl = await sdk.Map.getMapViewportElement();
        } catch (_) {
            mapViewportEl = document.getElementById('map');
        }

        // 1. Aquamarine (#00E5DD) closest-road snap line layer (underneath pins)
        await sdk.Map.addLayer({
            layerName: LINE_LAYER,
            styleRules: [
                {
                    style: {
                        strokeColor: '#00E5DD',
                        strokeWidth: 3,
                        strokeOpacity: 0.95,
                        strokeDashstyle: 'dash'
                    }
                }
            ]
        });

        // 2. Teardrop pins layer
        await sdk.Map.addLayer({
            layerName: PIN_LAYER,
            styleContext: {
                icon: ({ feature }) => feature?.properties?.icon || '',
                text: ({ feature }) => feature?.properties?.text || ''
            },
            styleRules: [
                {
                    style: {
                        externalGraphic: '${icon}',
                        graphicWidth: 36,
                        graphicHeight: 48,
                        graphicXOffset: -18,
                        graphicYOffset: -45,
                        graphicOpacity: 1,
                        label: '${text}',
                        labelYOffset: -12,
                        fontColor: '#111',
                        fontSize: '13px',
                        fontWeight: 'bold',
                        labelOutlineColor: '#fff',
                        labelOutlineWidth: 4
                    }
                }
            ]
        });

        // 3. 2x Hover-enlarge flash layer on top
        await sdk.Map.addLayer({
            layerName: FLASH_LAYER,
            styleContext: {
                icon: ({ feature }) => feature?.properties?.icon || ''
            },
            styleRules: [
                {
                    style: {
                        externalGraphic: '${icon}',
                        graphicWidth: 72,
                        graphicHeight: 96,
                        graphicXOffset: -36,
                        graphicYOffset: -90,
                        graphicOpacity: 1
                    }
                }
            ]
        });

        sdk.Events.trackLayerEvents({ layerName: PIN_LAYER });
        sdk.Events.on({
            eventName: 'wme-layer-feature-clicked',
            eventHandler: (e) => {
                if (e.layerName === PIN_LAYER) onMapFeatureClicked(String(e.featureId));
            }
        });
        sdk.Events.on({
            eventName: 'wme-layer-feature-mouse-enter',
            eventHandler: (e) => {
                if (e.layerName !== PIN_LAYER) return;
                const ids = pinGroups.get(String(e.featureId));
                if (!ids?.length) return;
                const pt = visiblePoints().find((p) => p.id === ids[0]);
                if (pt) flashPoint(pt);
            }
        });
        sdk.Events.on({
            eventName: 'wme-layer-feature-mouse-leave',
            eventHandler: (e) => {
                if (e.layerName === PIN_LAYER) unflashPoint();
            }
        });

        document.addEventListener('mousemove', (e) => {
            handleDocumentMouseMoveForSpCursor(e);
        }, { passive: true });
        document.addEventListener('mousedown', (e) => {
            if (e.button === 0 && isMapCanvasTarget(e.target)) {
                dropDownPt = { x: e.clientX, y: e.clientY };
            } else {
                dropDownPt = null;
            }
        }, true);
        document.addEventListener('click', (e) => {
            handleMapClickToDropSp(e);
        }, true);
        document.addEventListener('contextmenu', (e) => {
            handleMapRightClickForSuggestedSpot(e);
        }, true);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && wizard.open && wizard.droppingPin) {
                wizard.droppingPin = false;
                syncFloatingSpPinCursor();
                renderReportFooter();
            }
        }, true);

        await sdk.LayerSwitcher.addLayerCheckbox({ name: LAYER_CHECKBOX_NAME });
        sdk.Events.on({
            eventName: 'wme-layer-checkbox-toggled',
            eventHandler: (e) => {
                if (e.name === LAYER_CHECKBOX_NAME) setLayerVisible(e.checked);
            }
        });

        sdk.Events.on({
            eventName: 'wme-map-move-end',
            eventHandler: async () => {
                const z = await sdk.Map.getZoomLevel();
                if (z !== lastZoom) {
                    lastZoom = z;
                    await drawPins();
                } else if (sets.length) {
                    await drawRoadSnapLines();
                }
            }
        });

        sdk.Events.on({
            eventName: 'wme-selection-changed',
            eventHandler: () => {
                refreshSelectedSelectionBanner();
                syncGooglePlacePanelButton();
            }
        });

        await buildSidebarTab();
        renderSetsList();
        await refreshSelectedSelectionBanner();
        await setLayerVisible(true);

        setInterval(() => {
            syncGooglePlacePanelButton();
            syncGooglePlacesLayerMenuCheckbox();
        }, 800);

        console.log(`[${SCRIPT_NAME}] v${SCRIPT_VERSION} ready.`);
    }

    initWme().catch((err) => console.error(`[${SCRIPT_NAME}] Init error:`, err));
})();
