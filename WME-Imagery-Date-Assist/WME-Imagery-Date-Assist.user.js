// ==UserScript==
// @name         WME Imagery Date Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.17.02
// @description  Unified recency-and-quality-first overhead imagery timeline for WME using strictly legal sources (WME Google Satellite, WME PNEO, public-domain USGS/USDA NAIP, and open Copernicus Sentinel-2) on a movable bar or thin footer strip. Display only.
// @author       TxAgBQ
// @license      MIT
// @homepageURL  https://greasyfork.org/en/scripts/609422-wme-imagery-date-assist
// @supportURL   https://greasyfork.org/en/scripts/609422-wme-imagery-date-assist/feedback
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/*user/*editor/*
// @exclude      https://beta.waze.com/*user/*editor/*
// @exclude      https://www.waze.com/editor/sdk/*
// @exclude      https://beta.waze.com/editor/sdk/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      khmdb.google.com
// @connect      planetarycomputer.microsoft.com
// @run-at       document-end
// @updateURL    https://update.greasyfork.org/scripts/609422/WME%20Imagery%20Date%20Assist.meta.js
// @downloadURL  https://update.greasyfork.org/scripts/609422/WME%20Imagery%20Date%20Assist.user.js
// ==/UserScript==

(function () {
    'use strict';

    const SCRIPT_ID = 'wme-imagery-date-assist';
    const SCRIPT_NAME = 'WME Imagery Date Assist';
    const SCRIPT_VERSION = '2026.12.17.02';
    const LAYER_CHECKBOX_NAME = 'Imagery Date Assist';

    const USGS_OL_UNIQUE_NAME = '__wme_imagery_date_assist_usgs';
    const S2_OL_UNIQUE_NAME = '__wme_imagery_date_assist_s2';
    const CUSTOM_OL_UNIQUE_NAME = '__wme_imagery_date_assist_custom';

    const SETTINGS_KEY = 'wme_imagery_date_assist_settings_v2';
    const LEGACY_SETTINGS_KEY = 'wme_imagery_date_assist_settings_v1';

    const PC_STAC_SEARCH_URL = 'https://planetarycomputer.microsoft.com/api/stac/v1/search';
    const PC_MOSAIC_REGISTER_URL = 'https://planetarycomputer.microsoft.com/api/data/v1/mosaic/register';
    const PC_DATA_PREFIX = 'https://planetarycomputer.microsoft.com/api/data/v1';

    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const pageObj = (o) => (typeof cloneInto === 'function' ? cloneInto(o, pageWin) : o);

    let sdk = null;
    let usgsOlLayer = null;
    let s2OlLayer = null;
    let customOlLayer = null;
    let customOlMaxZoomBuilt = 0;
    let moveDebounceTimer = null;
    let suppressCheckboxEvent = false;
    let suppressExternalSync = false;
    let activeRequestId = 0;
    let openDropdownCleanup = null;
    const lastExternalVisByKey = new Map();

    // Spatial caches (~1.1km grid cell "lat2,lon2")
    const googleCaptureCache = new Map();
    const usgsNaipCache = new Map();
    const usgsMosaicPromiseByYear = new Map();
    const sentinel2Cache = new Map();
    const providerCapturesByGrid = new Map(); // gridKey -> Map(providerId -> Capture[])
    const lastKnownProviderCaptures = new Map(); // providerId -> { lat, lon, captures }
    const registeredProviders = new Map();    // providerId -> metadata
    let lastAppliedLayerKey = '';

    let geTmRootPromise = null;
    const gePacketCache = new Map();

    const defaultSettings = {
        barVisible: true,
        // placement: 'footer-strip' (pencil-thin inside .wz-map-ol-footer) | 'floating' (draggable on map)
        placement: 'footer-strip',
        // displayStyle: 'full' (timeline slider) | 'compact' (date + quality) | 'simple-toggle' (always latest, date + on/off only)
        displayStyle: 'full',
        // dockedRight: when true in 'floating' placement, minimizes into WME's right-side .overlay-buttons-container.top
        dockedRight: false,
        // Saved floating position in full-window coordinates (null = default flush top-right of map)
        floatLeftPx: null,
        floatTopPx: null,
        floatCoordSpace: 'window',
        // Optional free-dragged window position for the 40px minimized round button (null = docked in right column)
        fabFreeLeftPx: null,
        fabFreeTopPx: null,
        // Horizontal shift (px) for the bottom footer strip when dragged left/right
        stripOffsetPx: 0,
        // Priority mode: 'newest' | 'sharpest' | 'pneo' | 'map-overlays' | 'off' (off = default WME imagery only)
        mode: 'newest',
        simpleToggleActive: true,
        // Mode the power button returns to when switched back on
        lastOnMode: 'newest',
        opacity: 1.0,
        cleanFooterClutter: true,
        collapseUnderSatellite: false,
        collapseWmeAdditionalImagery: true,
        includeUsgsNaip: true,
        includeSentinel2: true,
        includeSentinelOnTimeline: false,
        passiveExternalLayers: true,
        activeExternalKey: '',
        customTileEnabled: false,
        customTileLabel: '',
        customTileUrl: '',
        customTileDateIso: '',
        customTileMaxZoom: 20
    };

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, '') || GM_getValue(LEGACY_SETTINGS_KEY, '');
            if (!raw) return { ...defaultSettings };
            const p = JSON.parse(raw);
            let migratedMode = typeof p.mode === 'string' ? p.mode : 'newest';
            if (migratedMode === 'manual') migratedMode = 'newest';
            if (migratedMode === 'wme-base') migratedMode = 'off';
            return {
                barVisible: p.barVisible !== undefined ? Boolean(p.barVisible) : true,
                placement: p.placement === 'floating' ? 'floating' : 'footer-strip',
                displayStyle: ['full', 'compact', 'simple-toggle'].includes(p.displayStyle) ? p.displayStyle : 'full',
                dockedRight: Boolean(p.dockedRight),
                floatLeftPx: typeof p.floatLeftPx === 'number' && Number.isFinite(p.floatLeftPx) ? p.floatLeftPx : null,
                floatTopPx: typeof p.floatTopPx === 'number' && Number.isFinite(p.floatTopPx) ? p.floatTopPx : null,
                floatCoordSpace: p.floatCoordSpace === 'window' ? 'window' : 'legacy-map',
                fabFreeLeftPx: typeof p.fabFreeLeftPx === 'number' && Number.isFinite(p.fabFreeLeftPx) ? p.fabFreeLeftPx : null,
                fabFreeTopPx: typeof p.fabFreeTopPx === 'number' && Number.isFinite(p.fabFreeTopPx) ? p.fabFreeTopPx : null,
                stripOffsetPx: typeof p.stripOffsetPx === 'number' && Number.isFinite(p.stripOffsetPx) ? Math.max(0, p.stripOffsetPx) : 0,
                mode: migratedMode,
                lastOnMode: typeof p.lastOnMode === 'string' && p.lastOnMode !== 'off' ? p.lastOnMode : 'newest',
                simpleToggleActive: p.simpleToggleActive !== undefined ? Boolean(p.simpleToggleActive) : true,
                opacity: typeof p.opacity === 'number' ? Math.min(1, Math.max(0.15, p.opacity)) : 1.0,
                cleanFooterClutter: p.cleanFooterClutter !== undefined ? Boolean(p.cleanFooterClutter) : true,
                collapseUnderSatellite: Boolean(p.collapseUnderSatellite),
                collapseWmeAdditionalImagery: p.collapseWmeAdditionalImagery !== undefined ? Boolean(p.collapseWmeAdditionalImagery) : true,
                includeUsgsNaip: p.includeUsgsNaip !== undefined ? Boolean(p.includeUsgsNaip) : true,
                includeSentinel2: p.includeSentinel2 !== undefined ? Boolean(p.includeSentinel2) : true,
                includeSentinelOnTimeline: Boolean(p.includeSentinelOnTimeline),
                passiveExternalLayers: p.passiveExternalLayers !== undefined ? Boolean(p.passiveExternalLayers) : true,
                activeExternalKey: typeof p.activeExternalKey === 'string' ? p.activeExternalKey : '',
                customTileEnabled: Boolean(p.customTileEnabled),
                customTileLabel: typeof p.customTileLabel === 'string' ? p.customTileLabel : '',
                customTileUrl: typeof p.customTileUrl === 'string' ? p.customTileUrl : '',
                customTileDateIso: typeof p.customTileDateIso === 'string' ? p.customTileDateIso : '',
                customTileMaxZoom: typeof p.customTileMaxZoom === 'number' ? Math.min(22, Math.max(14, Math.round(p.customTileMaxZoom))) : 20
            };
        } catch (_) {
            return { ...defaultSettings };
        }
    }

    const state = {
        ...loadSettings(),
        timeline: [],          // Merged chronological array of Capture items at current viewport
        selectedIndex: -1,     // Active index in state.timeline
        isHistoricalPin: false,// True when user manually scrubbed/stepped away from auto selection
        pinnedDateIso: null,   // Target date kept when panning while historical date is pinned
        sidebarSettingsOpen: false,
        overrideProviderId: '',
        lastEvaluatedGridKey: '',
        lastEvaluatedProvKey: '',
        loading: false,
        mapOverlaysDetected: false,
        lastCenter: null,
        lastZoom: 19
    };

    function saveSettings() {
        if (state.mode !== 'off') state.lastOnMode = state.mode;
        try {
            GM_setValue(SETTINGS_KEY, JSON.stringify({
                barVisible: state.barVisible,
                placement: state.placement,
                displayStyle: state.displayStyle,
                dockedRight: state.dockedRight,
                floatLeftPx: state.floatLeftPx,
                floatTopPx: state.floatTopPx,
                floatCoordSpace: 'window',
                fabFreeLeftPx: state.fabFreeLeftPx,
                fabFreeTopPx: state.fabFreeTopPx,
                stripOffsetPx: state.stripOffsetPx,
                mode: state.mode,
                lastOnMode: state.lastOnMode,
                simpleToggleActive: state.simpleToggleActive,
                opacity: state.opacity,
                cleanFooterClutter: state.cleanFooterClutter,
                collapseUnderSatellite: state.collapseUnderSatellite,
                collapseWmeAdditionalImagery: state.collapseWmeAdditionalImagery,
                includeUsgsNaip: state.includeUsgsNaip,
                includeSentinel2: state.includeSentinel2,
                includeSentinelOnTimeline: state.includeSentinelOnTimeline,
                passiveExternalLayers: state.passiveExternalLayers,
                activeExternalKey: state.activeExternalKey,
                customTileEnabled: state.customTileEnabled,
                customTileLabel: state.customTileLabel,
                customTileUrl: state.customTileUrl,
                customTileDateIso: state.customTileDateIso,
                customTileMaxZoom: state.customTileMaxZoom
            }));
        } catch (_) {}
    }

    // =========================================================================
    // Mode Definitions with Clear Plain-English Tooltips
    // =========================================================================
    const MODE_DEFINITIONS = [
        {
            value: 'newest',
            shortLabel: '\u2605 Auto: Newest',
            title: 'Always selects the strictly newest dated capture at the map center across enabled legal sources (WME Google, USGS/USDA NAIP, or companion aerial providers). Drag the slider or click \u25C0/\u25B6 to inspect older dates; click >| to return to Newest.'
        },
        {
            value: 'sharpest',
            shortLabel: '\u25C6 Best Quality',
            title: 'Prefers higher-resolution orthoimagery over lower-resolution passes even if a coarser pass is slightly newer.'
        },
        {
            value: 'pneo',
            shortLabel: 'WME PNEO',
            title: 'Activates Waze Additional Imagery (Waze-licensed Airbus/Maxar/Sentinel mosaic) and hides conflicting overlays.'
        },
        {
            value: 'sentinel-s2',
            shortLabel: 'Copernicus S2',
            title: 'Shows the latest cloud-free EU Copernicus Sentinel-2 pass (100% open legal license, flown every 3-5 days at 10m resolution) to spot brand-new highway corridors or construction grading.'
        },
        {
            value: 'map-overlays',
            shortLabel: 'Map Overlays',
            title: 'Hands display to the Map Overlays browser extension when already installed in your browser.',
            requiresExtension: true
        },
        {
            value: 'off',
            shortLabel: 'Imagery Off',
            title: 'Turns off all updated imagery overlays and shows only default Waze satellite imagery.'
        }
    ];

    // =========================================================================
    // Iconic SVGs (Historical Imagery Counter-Clockwise Globe & Google Earth)
    // =========================================================================
    function createHistoricalImagerySvg(px = 18) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('width', String(px));
        svg.setAttribute('height', String(px));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.style.display = 'block';
        svg.style.flexShrink = '0';

        // Counter-clockwise circular arrow around center globe (matches Google Earth Historical Imagery icon)
        const arc = document.createElementNS(ns, 'path');
        arc.setAttribute('d', 'M4.4 14.2A8.5 8.5 0 1 0 6.1 5.9L3.8 8.2');
        arc.setAttribute('fill', 'none');
        arc.setAttribute('stroke', 'currentColor');
        arc.setAttribute('stroke-width', '2.1');
        arc.setAttribute('stroke-linecap', 'round');
        arc.setAttribute('stroke-linejoin', 'round');

        const arrowHead = document.createElementNS(ns, 'path');
        arrowHead.setAttribute('d', 'M3.6 4.5v4.1h4.1');
        arrowHead.setAttribute('fill', 'none');
        arrowHead.setAttribute('stroke', 'currentColor');
        arrowHead.setAttribute('stroke-width', '2.1');
        arrowHead.setAttribute('stroke-linecap', 'round');
        arrowHead.setAttribute('stroke-linejoin', 'round');

        const globeOuter = document.createElementNS(ns, 'circle');
        globeOuter.setAttribute('cx', '12.3');
        globeOuter.setAttribute('cy', '12.1');
        globeOuter.setAttribute('r', '4.7');
        globeOuter.setAttribute('fill', 'none');
        globeOuter.setAttribute('stroke', 'currentColor');
        globeOuter.setAttribute('stroke-width', '1.6');

        const continent = document.createElementNS(ns, 'path');
        continent.setAttribute('d', 'M10.2 9.2c1.1.3 1.9 1.1 1.7 2.1-.2.9-1.2 1.2-1.1 2.2.1.7.9 1.2 1.8 1.5M13.8 9.5c-.6.7-.5 1.6.2 2.1.6.4 1.2.3 1.5.9');
        continent.setAttribute('fill', 'none');
        continent.setAttribute('stroke', 'currentColor');
        continent.setAttribute('stroke-width', '1.4');
        continent.setAttribute('stroke-linecap', 'round');

        svg.append(arc, arrowHead, globeOuter, continent);
        return svg;
    }

    function createGoogleEarthLogoSvg(px = 15) {
        const ns = 'http://www.w3.org/2000/svg';
        const uid = 'wida-ge-' + Math.random().toString(36).slice(2, 7);
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('width', String(px));
        svg.setAttribute('height', String(px));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.style.display = 'block';

        svg.innerHTML =
            `<defs>` +
            `<radialGradient id="${uid}-g" cx="35%" cy="28%" r="72%">` +
            `<stop offset="0%" stop-color="#76B1FF"/>` +
            `<stop offset="52%" stop-color="#1E68E6"/>` +
            `<stop offset="100%" stop-color="#0E3A8C"/>` +
            `</radialGradient>` +
            `<clipPath id="${uid}-c"><circle cx="12" cy="12" r="10.6"/></clipPath>` +
            `</defs>` +
            `<g clip-path="url(#${uid}-c)">` +
            `<circle cx="12" cy="12" r="10.6" fill="url(#${uid}-g)"/>` +
            `<path d="M0.5 6.4C4.2 3.2 9.4 4.1 13.8 7.5C17.8 10.6 20.6 12.1 24.2 11.2L24.2 14.3C19.8 15.3 16.3 13.5 12.1 10.1C8.3 7.1 4.1 6.3 0.5 9.2Z" fill="#F5F9FF"/>` +
            `<path d="M6.8 1.2C11.3 1.1 15.8 3.5 19.3 7.6C21.1 9.7 22.4 10.4 24 10.2L24 7.1C22.4 7.1 20.9 5.9 18.8 3.6C15.8 0.4 11.4 -0.4 6.8 1.2Z" fill="#E8F1FE"/>` +
            `<path d="M-0.4 14.6C2.8 13.1 6.4 14.4 9.5 17.2C12.5 19.8 16.4 19.9 21.6 17.3L21.2 20.2C15.6 22.8 10.9 22.5 7.2 19.4C4.7 17.3 2.1 16.7 -0.4 18.2Z" fill="#F5F9FF"/>` +
            `</g>` +
            `<circle cx="12" cy="12" r="10.6" fill="none" stroke="rgba(12,52,125,0.35)" stroke-width="0.7"/>`;
        return svg;
    }

    function createCopernicusSvg(px = 15) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('width', String(px));
        svg.setAttribute('height', String(px));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.style.display = 'block';
        svg.innerHTML =
            `<circle cx="12" cy="12" r="10.4" fill="#003399"/>` +
            `<circle cx="12.5" cy="12" r="6.2" fill="none" stroke="#FFCC00" stroke-width="1.8" stroke-dasharray="28 9"/>` +
            `<circle cx="17.6" cy="7.3" r="1.9" fill="#FFFFFF"/>` +
            `<text x="11.6" y="15.1" text-anchor="middle" fill="#FFFFFF" font-family="Arial,sans-serif" font-weight="700" font-size="7.8">S2</text>`;
        return svg;
    }

    // =========================================================================
    // HTTP, QuadKey, & Fixed-Width Date Formatting Helpers
    // =========================================================================
    function gmGetJson(url, timeoutMs = 10000) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                timeout: timeoutMs,
                headers: { Accept: 'application/json' },
                onload: (resp) => {
                    if (resp.status >= 200 && resp.status < 300) {
                        try {
                            resolve(JSON.parse(resp.responseText));
                        } catch (_) {
                            reject(new Error(`Invalid JSON (${resp.status})`));
                        }
                    } else {
                        reject(new Error(`HTTP ${resp.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Timeout'))
            });
        });
    }

    function gmPostJson(url, bodyObj, timeoutMs = 10000) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'POST',
                url,
                data: JSON.stringify(bodyObj),
                timeout: timeoutMs,
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },
                onload: (resp) => {
                    if (resp.status >= 200 && resp.status < 300) {
                        try {
                            resolve(JSON.parse(resp.responseText));
                        } catch (_) {
                            reject(new Error(`Invalid JSON (${resp.status})`));
                        }
                    } else {
                        reject(new Error(`HTTP ${resp.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Timeout'))
            });
        });
    }

    function gmHeadHeaders(url, timeoutMs = 8000) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'HEAD',
                url,
                timeout: timeoutMs,
                onload: (resp) => {
                    if (resp.status >= 200 && resp.status < 400) {
                        const hdrs = {};
                        const lines = String(resp.responseHeaders || '').split(/\r?\n/);
                        for (const line of lines) {
                            const idx = line.indexOf(':');
                            if (idx > 0) {
                                hdrs[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
                            }
                        }
                        resolve(hdrs);
                    } else {
                        reject(new Error(`HTTP ${resp.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Timeout'))
            });
        });
    }

    function gmGetBytes(url, timeoutMs = 10000) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                responseType: 'arraybuffer',
                timeout: timeoutMs,
                onload: (resp) => {
                    if (resp.status >= 200 && resp.status < 300 && resp.response) {
                        resolve(new Uint8Array(resp.response));
                    } else {
                        reject(new Error(`HTTP ${resp.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Timeout'))
            });
        });
    }

    function tileXYToQuadKey(x, y, z) {
        let qk = '';
        for (let i = z; i > 0; i--) {
            let digit = 0;
            const mask = 1 << (i - 1);
            if ((x & mask) !== 0) digit += 1;
            if ((y & mask) !== 0) digit += 2;
            qk += String(digit);
        }
        return qk;
    }

    function lonLatToTileXY(lon, lat, z) {
        const n = Math.pow(2, z);
        const x = Math.floor(((lon + 180) / 360) * n);
        const latRad = (lat * Math.PI) / 180;
        const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
        return { x, y };
    }

    const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    // Always fixed character length ("Nov 04, 2026") so date label width never shifts!
    function formatFixedPlainDate(dateIso) {
        if (!dateIso || typeof dateIso !== 'string') return 'Unknown Date';
        const parts = dateIso.split('-').map(Number);
        if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateIso;
        const mon = MONTH_SHORT[parts[1] - 1] || '---';
        const dd = String(parts[2]).padStart(2, '0');
        return `${mon} ${dd}, ${parts[0]}`;
    }

    function formatCompactAge(dateIso) {
        if (!dateIso) return { short: '', full: '', tier: 'neutral' };
        const parts = dateIso.split('-').map(Number);
        if (parts.length !== 3) return { short: '', full: '', tier: 'neutral' };
        const capMs = Date.UTC(parts[0], parts[1] - 1, parts[2]);
        const diffDays = Math.max(0, Math.round((Date.now() - capMs) / 86400000));
        const months = diffDays / 30.4375;

        let short, full;
        if (diffDays < 30) {
            short = `${diffDays}d`;
            full = `${diffDays} days old`;
        } else if (months < 12) {
            short = `${Math.round(months)}m`;
            full = `${Math.round(months)} months old`;
        } else {
            const yrs = (diffDays / 365.25).toFixed(1).replace(/\.0$/, '');
            short = `${yrs}y`;
            full = `${yrs} years old`;
        }

        let tier = 'fresh';
        if (months >= 18) tier = 'stale';
        else if (months >= 6) tier = 'moderate';
        return { short, full, tier, diffDays };
    }

    function formatResShort(resM) {
        if (typeof resM !== 'number' || !Number.isFinite(resM) || resM <= 0) return '';
        if (resM < 0.12) return `${Math.round(resM * 100)}cm`;
        if (resM < 1.0) return `${Math.round(resM * 100)}cm`;
        return `${resM.toFixed(1)}m`;
    }

    function parseYyyyMmDdToIso(raw) {
        const s = String(raw || '').trim();
        if (/^\d{8}$/.test(s)) {
            return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
        }
        const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (slash) {
            return `${slash[3]}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')}`;
        }
        return null;
    }

    function isoToUtcMs(dateIso) {
        const p = String(dateIso || '').split('-').map(Number);
        if (p.length !== 3) return 0;
        return Date.UTC(p[0], p[1] - 1, p[2]);
    }

    // =========================================================================
    // Default WME Google Satellite Capture Date Decoder (Keyhole Quadtree Metadata)
    // =========================================================================
    function readGeVarint(u8, pos) {
        let val = 0;
        let mult = 1;
        while (pos < u8.length) {
            const b = u8[pos++];
            val += (b & 0x7f) * mult;
            if ((b & 0x80) === 0) return [val, pos];
            mult *= 128;
        }
        return [val, pos];
    }

    function parseGeProto(u8, startPos = 0, stopOnEndGroup = false) {
        const out = {};
        let pos = startPos;
        while (pos < u8.length) {
            const [tag, nextPos] = readGeVarint(u8, pos);
            pos = nextPos;
            const fn = Math.floor(tag / 8);
            const wire = tag & 7;
            if (wire === 4) {
                if (stopOnEndGroup) return [out, pos];
                break;
            } else if (wire === 0) {
                const [v, p2] = readGeVarint(u8, pos);
                pos = p2;
                (out[fn] || (out[fn] = [])).push(v);
            } else if (wire === 2) {
                const [len, p2] = readGeVarint(u8, pos);
                pos = p2;
                (out[fn] || (out[fn] = [])).push(u8.subarray(pos, pos + len));
                pos += len;
            } else if (wire === 3) {
                const [grp, p2] = parseGeProto(u8, pos, true);
                pos = p2;
                (out[fn] || (out[fn] = [])).push(grp);
            } else if (wire === 5) {
                (out[fn] || (out[fn] = [])).push(u8.subarray(pos, pos + 4));
                pos += 4;
            } else if (wire === 1) {
                (out[fn] || (out[fn] = [])).push(u8.subarray(pos, pos + 8));
                pos += 8;
            } else {
                break;
            }
        }
        return stopOnEndGroup ? [out, pos] : out;
    }

    async function geDecodePacket(cipherU8, keyU8) {
        const buf = new Uint8Array(cipherU8.length);
        buf.set(cipherU8);
        let j = 16;
        for (let i = 0; i < buf.length; i++) {
            buf[i] ^= keyU8[j];
            j += 1;
            if ((j & 7) === 0) j += 16;
            if (j >= keyU8.length) j = (j + 8) % 24;
        }
        const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        if (buf.length < 10 || dv.getUint32(0, true) !== 0x7468dead) {
            throw new Error('Unexpected Keyhole header');
        }
        const compressed = buf.subarray(8);
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'));
        const ab = await new Response(stream).arrayBuffer();
        return new Uint8Array(ab);
    }

    function ensureGeTmRoot() {
        if (geTmRootPromise) return geTmRootPromise;
        geTmRootPromise = (async () => {
            const raw = await gmGetBytes('https://khmdb.google.com/dbRoot.v5?db=tm&hl=en&gl=us&output=proto', 10000);
            const fdb = parseGeProto(raw);
            const keyU8 = fdb[2] && fdb[2][0];
            const encDb = fdb[3] && fdb[3][0];
            if (!keyU8 || !encDb) throw new Error('Missing dbRoot fields');
            const dbPlain = await geDecodePacket(encDb, keyU8);
            const dbProto = parseGeProto(dbPlain);
            const verHolder = dbProto[13] && parseGeProto(dbProto[13][0]);
            const rootVer = verHolder && verHolder[1] && verHolder[1][0];
            if (!rootVer) throw new Error('Missing root version');
            return { keyU8, rootVer };
        })().catch((err) => {
            geTmRootPromise = null;
            throw err;
        });
        return geTmRootPromise;
    }

    function geSubindex(sub, isRoot) {
        const off = [0, 1, 5, 21];
        if (isRoot) {
            let v = 0;
            for (let i = 0; i < sub.length; i++) v = v * 4 + Number(sub[i]);
            return off[sub.length] + v;
        }
        if (!sub.length) return 0;
        const c0 = Number(sub[0]);
        let v = 0;
        for (let i = 1; i < sub.length; i++) v = v * 4 + Number(sub[i]);
        return 1 + c0 * 85 + off[sub.length - 1] + v;
    }

    function decodeGePackedDate(packed) {
        const y = packed >> 9;
        const m = (packed >> 5) & 0x0f;
        const d = packed & 0x1f;
        if (y < 1985 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    async function fetchGoogleDefaultCapture(lon, lat) {
        if (typeof DecompressionStream === 'undefined') return null;
        const gridKey = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
        if (googleCaptureCache.has(gridKey)) return googleCaptureCache.get(gridKey);

        let cap = null;
        try {
            const { keyU8, rootVer } = await ensureGeTmRoot();
            let x = (lon + 180) / 360;
            let y = (lat + 180) / 360;
            let qpath = '0';
            for (let i = 0; i < 19; i++) {
                x *= 2;
                y *= 2;
                const ix = Math.floor(x);
                const iy = Math.floor(y);
                x -= ix;
                y -= iy;
                qpath += (iy === 0 && ix === 0) ? '0' : ((iy === 0 && ix === 1) ? '1' : ((iy === 1 && ix === 1) ? '2' : '3'));
            }

            let curPrefix = '0';
            let curVer = rootVer;
            let isRoot = true;
            let pos = 1;
            let lastDatesLayer = null;

            while (pos <= qpath.length) {
                const pktKey = `${curPrefix}@${curVer}`;
                let nodesMap = gePacketCache.get(pktKey);
                if (!nodesMap) {
                    const url = `https://khmdb.google.com/flatfile?db=tm&qp-${curPrefix}-q.${curVer}`;
                    const cipher = await gmGetBytes(url, 8000);
                    const plain = await geDecodePacket(cipher, keyU8);
                    const pkt = parseGeProto(plain);
                    nodesMap = new Map();
                    for (const g of (pkt[2] || [])) {
                        const idx = g[3] && g[3][0];
                        const rawNode = g[4] && g[4][0];
                        if (typeof idx === 'number' && rawNode) {
                            nodesMap.set(idx, rawNode instanceof Uint8Array ? parseGeProto(rawNode) : rawNode);
                        }
                    }
                    if (gePacketCache.size > 150) gePacketCache.delete(gePacketCache.keys().next().value);
                    gePacketCache.set(pktKey, nodesMap);
                }

                const stepLen = isRoot ? 3 : 4;
                const rem = qpath.slice(pos, pos + stepLen);
                for (let l = 0; l <= rem.length; l++) {
                    const si = geSubindex(rem.slice(0, l), isRoot);
                    const nd = nodesMap.get(si);
                    if (nd && nd[3]) {
                        for (const lr of nd[3]) {
                            const lyr = lr instanceof Uint8Array ? parseGeProto(lr) : lr;
                            if (lyr[4] && lyr[4][0]) {
                                lastDatesLayer = lyr[4][0] instanceof Uint8Array ? parseGeProto(lyr[4][0]) : lyr[4][0];
                            }
                        }
                    }
                }

                const leafNode = nodesMap.get(geSubindex(rem, isRoot));
                if (rem.length < stepLen || !leafNode || !leafNode[2] || !leafNode[2][0]) break;
                curVer = leafNode[2][0];
                curPrefix += rem;
                pos += stepLen;
                isRoot = false;
            }

            if (lastDatesLayer && Array.isArray(lastDatesLayer[1])) {
                let defaultIso = null;
                let defaultProv = 0;
                let newestEarthIso = null;

                for (const dtRaw of lastDatesLayer[1]) {
                    const dt = dtRaw instanceof Uint8Array ? parseGeProto(dtRaw) : dtRaw;
                    const packed = dt[1] && dt[1][0];
                    const iso = typeof packed === 'number' ? decodeGePackedDate(packed) : null;
                    if (!iso) continue;
                    const prov = (dt[3] && dt[3][0]) || 0;
                    newestEarthIso = iso;
                    // Provider 255 (high-res aerial ortho) & 0 (shared base) represent Google's default 2D map mosaic
                    if (prov === 255 || prov === 0) {
                        defaultIso = iso;
                        defaultProv = prov;
                    }
                }
                if (!defaultIso) defaultIso = newestEarthIso;

                if (defaultIso) {
                    const hasNewerInGe = newestEarthIso && newestEarthIso > defaultIso;
                    cap = {
                        id: `google-default:${defaultIso}`,
                        providerId: 'wme-google-default',
                        sourceTag: 'Google',
                        dateIso: defaultIso,
                        timestampMs: isoToUtcMs(defaultIso),
                        resolutionM: defaultProv === 255 ? 0.15 : 0.30,
                        sourceLabel: hasNewerInGe
                            ? `Google \u00B7 WME Default (GE Historical has ${newestEarthIso})`
                            : 'Google \u00B7 WME Default Satellite',
                        latestEarthHistoricalIso: newestEarthIso,
                        isLatestForProvider: true
                    };
                }
            }
        } catch (_) {}

        if (googleCaptureCache.size > 100) googleCaptureCache.delete(googleCaptureCache.keys().next().value);
        googleCaptureCache.set(gridKey, cap);
        return cap;
    }

    async function fetchUsgsNaipCaptures(lon, lat) {
        if (!state.includeUsgsNaip) return [];
        const gridKey = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
        if (usgsNaipCache.has(gridKey)) return usgsNaipCache.get(gridKey);

        let list = [];
        try {
            const res = await gmPostJson(PC_STAC_SEARCH_URL, {
                collections: ['naip'],
                intersects: { type: 'Point', coordinates: [Number(lon.toFixed(5)), Number(lat.toFixed(5))] },
                limit: 6,
                sortby: [{ field: 'properties.datetime', direction: 'desc' }]
            }, 9000);
            const feats = Array.isArray(res && res.features) ? res.features : [];
            const byDate = new Map();
            feats.forEach((f, idx) => {
                const props = (f && f.properties) || {};
                const dt = typeof props.datetime === 'string' ? props.datetime.slice(0, 10) : '';
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || byDate.has(dt)) return;
                const rawYear = props['naip:year'] !== undefined ? props['naip:year'] : dt.slice(0, 4);
                const yearStr = String(rawYear);
                const resM = Number(props.gsd) || 0.60;
                byDate.set(dt, {
                    id: `usgs-naip:${yearStr}:${dt}`,
                    providerId: 'usgs-naip',
                    sourceTag: 'USGS',
                    naipYear: yearStr,
                    naipRawYear: rawYear,
                    naipItemId: f.id,
                    dateIso: dt,
                    timestampMs: isoToUtcMs(dt),
                    resolutionM: resM,
                    sourceLabel: `USGS/USDA NAIP \u00B7 ${Math.round(resM * 100)}cm Public Domain (${yearStr})`,
                    isLatestForProvider: idx === 0
                });
            });
            list = Array.from(byDate.values()).sort((a, b) => a.timestampMs - b.timestampMs);
        } catch (_) {
            return [];
        }

        if (usgsNaipCache.size > 80) usgsNaipCache.delete(usgsNaipCache.keys().next().value);
        usgsNaipCache.set(gridKey, list);
        return list;
    }

    function getUsgsMosaicTileTemplate(capture) {
        const yearKey = String(capture.naipYear || capture.dateIso.slice(0, 4));
        if (usgsMosaicPromiseByYear.has(yearKey)) return usgsMosaicPromiseByYear.get(yearKey);

        const p = (async () => {
            try {
                const yrNum = Number(yearKey);
                const reg = await gmPostJson(PC_MOSAIC_REGISTER_URL, {
                    collections: ['naip'],
                    'filter-lang': 'cql2-json',
                    filter: {
                        op: 'in',
                        args: [{ property: 'naip:year' }, Number.isFinite(yrNum) ? [yearKey, yrNum] : [yearKey]]
                    }
                }, 9000);
                if (reg && reg.searchid) {
                    return `${PC_DATA_PREFIX}/mosaic/${reg.searchid}/tiles/WebMercatorQuad/\${z}/\${x}/\${y}?assets=image&asset_bidx=image%7C1,2,3&format=jpeg`;
                }
            } catch (_) {}
            if (capture.naipItemId) {
                return `${PC_DATA_PREFIX}/item/tiles/WebMercatorQuad/\${z}/\${x}/\${y}@1x?collection=naip&item=${encodeURIComponent(capture.naipItemId)}&assets=image&asset_bidx=image%7C1,2,3&format=jpeg`;
            }
            return null;
        })();

        usgsMosaicPromiseByYear.set(yearKey, p);
        return p;
    }

    async function fetchSentinel2Captures(lon, lat) {
        if (!state.includeSentinel2) return [];
        const gridKey = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
        if (sentinel2Cache.has(gridKey)) return sentinel2Cache.get(gridKey);

        let list = [];
        try {
            const res = await gmPostJson(PC_STAC_SEARCH_URL, {
                collections: ['sentinel-2-l2a'],
                intersects: { type: 'Point', coordinates: [Number(lon.toFixed(5)), Number(lat.toFixed(5))] },
                query: { 'eo:cloud_cover': { lt: 15 } },
                limit: 5,
                sortby: [{ field: 'properties.datetime', direction: 'desc' }]
            }, 9000);
            const feats = Array.isArray(res && res.features) ? res.features : [];
            const byDate = new Map();
            feats.forEach((f, idx) => {
                const props = (f && f.properties) || {};
                const dt = typeof props.datetime === 'string' ? props.datetime.slice(0, 10) : '';
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || byDate.has(dt) || !f.id) return;
                const clouds = Math.round(Number(props['eo:cloud_cover']) || 0);
                byDate.set(dt, {
                    id: `copernicus-s2:${dt}`,
                    providerId: 'copernicus-s2',
                    sourceTag: 'S2',
                    s2ItemId: f.id,
                    dateIso: dt,
                    timestampMs: isoToUtcMs(dt),
                    resolutionM: 10.0,
                    sourceLabel: `Copernicus Sentinel-2 \u00B7 10m Open License (${clouds}% cloud)`,
                    isLatestForProvider: idx === 0
                });
            });
            list = Array.from(byDate.values()).sort((a, b) => a.timestampMs - b.timestampMs);
        } catch (_) {
            return [];
        }

        if (sentinel2Cache.size > 80) sentinel2Cache.delete(sentinel2Cache.keys().next().value);
        sentinel2Cache.set(gridKey, list);
        return list;
    }

    // =========================================================================
    // OpenLayers Tile Layers (USGS/USDA NAIP & Copernicus S2) & Layer Control
    // =========================================================================
    function getOLMap() {
        try {
            if (pageWin.W && pageWin.W.map) {
                if (typeof pageWin.W.map.getOLMap === 'function') return pageWin.W.map.getOLMap();
                if (pageWin.W.map.olMap) return pageWin.W.map.olMap;
            }
        } catch (_) {}
        return null;
    }

    function positionBelowRoads(olMap, layer) {
        if (!olMap || !layer || !Array.isArray(olMap.layers)) return;
        let targetIdx = -1;
        for (let i = 0; i < olMap.layers.length; i++) {
            const l = olMap.layers[i];
            const nm = String(l.uniqueName || l.name || '');
            if (nm === 'cities' || nm === 'roads') {
                targetIdx = i;
                break;
            }
        }
        if (targetIdx > 0) {
            const curIdx = olMap.getLayerIndex(layer);
            const desired = curIdx >= 0 && curIdx < targetIdx ? targetIdx - 1 : targetIdx;
            if (curIdx !== desired) {
                olMap.setLayerIndex(layer, desired);
            }
        }
    }

    function ensureUsgsLayer() {
        const olMap = getOLMap();
        const OL = pageWin.OpenLayers;
        if (!olMap || !OL || !OL.Layer || !OL.Layer.XYZ) return null;

        if (!usgsOlLayer) {
            const existing = (olMap.layers || []).find((l) => l.uniqueName === USGS_OL_UNIQUE_NAME);
            if (existing) {
                usgsOlLayer = existing;
            } else {
                const fullRes = Array.isArray(olMap.resolutions) ? olMap.resolutions : undefined;
                const serverRes = fullRes && fullRes.length > 20 ? fullRes.slice(0, 20) : undefined;
                const opts = {
                    uniqueName: USGS_OL_UNIQUE_NAME,
                    isBaseLayer: false,
                    visibility: false,
                    opacity: state.opacity,
                    projection: 'EPSG:900913',
                    transitionEffect: 'resize',
                    tileWidth: 256,
                    tileHeight: 256,
                    zoomOffset: 0
                };
                if (fullRes) opts.resolutions = fullRes;
                if (serverRes) opts.serverResolutions = serverRes;

                usgsOlLayer = new OL.Layer.XYZ('USGS/USDA NAIP (Date Assist)', [''], pageObj(opts));
                olMap.addLayer(usgsOlLayer);
            }
        }
        positionBelowRoads(olMap, usgsOlLayer);
        return usgsOlLayer;
    }

    let activeUsgsReqToken = 0;
    function setUsgsLayerCapture(captureOrNull) {
        const token = ++activeUsgsReqToken;
        const layer = ensureUsgsLayer();
        if (!layer) return;
        if (!captureOrNull) {
            layer.setVisibility(false);
            return;
        }
        getUsgsMosaicTileTemplate(captureOrNull).then((tpl) => {
            if (token !== activeUsgsReqToken || !tpl) return;
            const curUrl = Array.isArray(layer.url) ? layer.url[0] : layer.url;
            const changed = curUrl !== tpl;
            layer.url = [tpl];
            layer.setOpacity(state.opacity);
            positionBelowRoads(getOLMap(), layer);
            layer.setVisibility(true);
            if (changed && typeof layer.redraw === 'function') layer.redraw(true);
        });
    }

    function ensureSentinel2Layer() {
        const olMap = getOLMap();
        const OL = pageWin.OpenLayers;
        if (!olMap || !OL || !OL.Layer || !OL.Layer.XYZ) return null;

        if (!s2OlLayer) {
            const existing = (olMap.layers || []).find((l) => l.uniqueName === S2_OL_UNIQUE_NAME);
            if (existing) {
                s2OlLayer = existing;
            } else {
                const fullRes = Array.isArray(olMap.resolutions) ? olMap.resolutions : undefined;
                // Sentinel-2 native 10m resolution corresponds to ~z=15; client overzoom scales smoothly to z=16..22
                const serverRes = fullRes && fullRes.length > 16 ? fullRes.slice(0, 16) : undefined;
                const opts = {
                    uniqueName: S2_OL_UNIQUE_NAME,
                    isBaseLayer: false,
                    visibility: false,
                    opacity: state.opacity,
                    projection: 'EPSG:900913',
                    transitionEffect: 'resize',
                    tileWidth: 256,
                    tileHeight: 256,
                    zoomOffset: 0
                };
                if (fullRes) opts.resolutions = fullRes;
                if (serverRes) opts.serverResolutions = serverRes;

                s2OlLayer = new OL.Layer.XYZ('Copernicus Sentinel-2 (Date Assist)', [''], pageObj(opts));
                olMap.addLayer(s2OlLayer);
            }
        }
        positionBelowRoads(olMap, s2OlLayer);
        return s2OlLayer;
    }

    function setSentinel2LayerCapture(captureOrNull) {
        const layer = ensureSentinel2Layer();
        if (!layer) return;
        if (!captureOrNull || !captureOrNull.s2ItemId) {
            layer.setVisibility(false);
            return;
        }
        const tpl = `${PC_DATA_PREFIX}/item/tiles/WebMercatorQuad/\${z}/\${x}/\${y}@1x?collection=sentinel-2-l2a&item=${encodeURIComponent(captureOrNull.s2ItemId)}&assets=visual&format=jpeg`;
        const curUrl = Array.isArray(layer.url) ? layer.url[0] : layer.url;
        const changed = curUrl !== tpl;
        layer.url = [tpl];
        layer.setOpacity(state.opacity);
        positionBelowRoads(getOLMap(), layer);
        layer.setVisibility(true);
        if (changed && typeof layer.redraw === 'function') layer.redraw(true);
    }

    // =========================================================================
    // User-Supplied Custom Tile URL & Passive External Layer Cooperation
    // =========================================================================
    function deriveShortTag(rawLabel, fallback = 'EXT') {
        const cleaned = String(rawLabel || '').replace(/^wme[\s_-]+/i, '').trim();
        if (!cleaned) return fallback;
        const words = cleaned.split(/[\s_-]+/).filter(Boolean);
        if (!words.length) return fallback;
        if (words[0].length <= 4) return words[0].toUpperCase();
        if (words.length === 2 && words[1].length <= 3) {
            return (words[0][0] + words[1]).toUpperCase().slice(0, 4);
        }
        if (words.length >= 2) {
            return words.map((w) => w[0]).join('').toUpperCase().slice(0, 4);
        }
        return words[0].slice(0, 4).toUpperCase();
    }

    function normalizeCustomTileTemplate(raw) {
        const s = String(raw || '').trim();
        if (!/^https?:\/\/\S+/i.test(s)) return '';
        if (/\/(MapServer|ImageServer)\/?$/i.test(s)) {
            return s.replace(/\/?$/, '/tile/{z}/{y}/{x}');
        }
        return s;
    }

    function getCustomTileBadgeTag() {
        return deriveShortTag(state.customTileLabel, 'CUST');
    }

    function getCustomTileDisplayLabel() {
        return String(state.customTileLabel || '').trim() || 'Custom Tile URL';
    }

    function hasValidCustomTileLayer() {
        return Boolean(state.customTileEnabled && normalizeCustomTileTemplate(state.customTileUrl));
    }

    function getCustomDatedCapture() {
        if (!hasValidCustomTileLayer()) return null;
        const d = String(state.customTileDateIso || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
        const ts = isoToUtcMs(d);
        if (!ts) return null;
        return {
            id: `custom-tile:${d}`,
            providerId: 'custom-tile-url',
            sourceTag: getCustomTileBadgeTag(),
            dateIso: d,
            timestampMs: ts,
            resolutionM: 0.30,
            sourceLabel: `${getCustomTileDisplayLabel()} (Custom Tile URL)`,
            isLatestForProvider: true
        };
    }

    function ensureCustomTileLayer() {
        const olMap = getOLMap();
        const OL = pageWin.OpenLayers;
        if (!olMap || !OL || !OL.Layer || !OL.Layer.XYZ) return null;

        const wantMaxZ = Math.min(22, Math.max(14, Number(state.customTileMaxZoom) || 20));
        if (customOlLayer && customOlMaxZoomBuilt !== wantMaxZ) {
            try { olMap.removeLayer(customOlLayer); } catch (_) {}
            customOlLayer = null;
        }

        if (!customOlLayer) {
            const existing = (olMap.layers || []).find((l) => l.uniqueName === CUSTOM_OL_UNIQUE_NAME);
            if (existing && customOlMaxZoomBuilt === wantMaxZ) {
                customOlLayer = existing;
            } else {
                if (existing) {
                    try { olMap.removeLayer(existing); } catch (_) {}
                }
                const fullRes = Array.isArray(olMap.resolutions) ? olMap.resolutions : undefined;
                const serverRes = fullRes && fullRes.length > (wantMaxZ + 1) ? fullRes.slice(0, wantMaxZ + 1) : undefined;
                const opts = {
                    uniqueName: CUSTOM_OL_UNIQUE_NAME,
                    isBaseLayer: false,
                    visibility: false,
                    opacity: state.opacity,
                    projection: 'EPSG:900913',
                    transitionEffect: 'resize',
                    tileWidth: 256,
                    tileHeight: 256,
                    zoomOffset: 0,
                    getURL: function (bounds) {
                        const tpl = normalizeCustomTileTemplate(state.customTileUrl);
                        if (!tpl) return '';
                        const xyz = this.getXYZ(bounds);
                        const tmsY = (1 << xyz.z) - 1 - xyz.y;
                        const qk = tileXYToQuadKey(xyz.x, xyz.y, xyz.z);
                        const sub = ['a', 'b', 'c'][Math.abs(xyz.x + xyz.y) % 3];
                        return tpl
                            .replace(/\$\{z\}|\{z\}/gi, String(xyz.z))
                            .replace(/\$\{x\}|\{x\}/gi, String(xyz.x))
                            .replace(/\$\{-y\}|\{-y\}|\{tms_y\}/gi, String(tmsY))
                            .replace(/\$\{y\}|\{y\}/gi, String(xyz.y))
                            .replace(/\$\{quadkey\}|\{quadkey\}|\{q\}/gi, qk)
                            .replace(/\$\{s\}|\{s\}/gi, sub);
                    }
                };
                if (fullRes) opts.resolutions = fullRes;
                if (serverRes) opts.serverResolutions = serverRes;

                customOlLayer = new OL.Layer.XYZ('Custom Tile URL (Date Assist)', [''], pageObj(opts));
                olMap.addLayer(customOlLayer);
                customOlMaxZoomBuilt = wantMaxZ;
            }
        }
        positionBelowRoads(olMap, customOlLayer);
        return customOlLayer;
    }

    let lastCustomUrlRendered = '';
    function setCustomTileLayerActive(active) {
        if (!active || !hasValidCustomTileLayer()) {
            if (customOlLayer) customOlLayer.setVisibility(false);
            return;
        }
        const layer = ensureCustomTileLayer();
        if (!layer) return;
        const tpl = normalizeCustomTileTemplate(state.customTileUrl);
        const changed = lastCustomUrlRendered !== tpl;
        lastCustomUrlRendered = tpl;
        layer.setOpacity(state.opacity);
        positionBelowRoads(getOLMap(), layer);
        layer.setVisibility(true);
        if (changed && typeof layer.redraw === 'function') layer.redraw(true);
    }

    function isExternalUserscriptRasterLayer(l) {
        if (!l || l._wmeIdaCompanion || Array.isArray(l.features)) return false;
        if (typeof l.getVisibility !== 'function' || typeof l.setVisibility !== 'function') return false;
        if (l.isBaseLayer || typeof l.getEarthEngineUrl === 'function') return false;

        const cls = String(l.CLASS_NAME || '');
        if (!/^OpenLayers\.Layer\.(XYZ|OSM|WMS|WMTS|TMS|ArcGISCache|ArcGIS93Rest|Grid|TileCache)/i.test(cls)) {
            return false;
        }

        const uName = String(l.uniqueName || '');
        const nm = String(l.name || '');
        if (uName.startsWith('__wme_imagery_date_assist_')) return false;
        if ((nm || uName).toLowerCase() === 'map-overlays') return false;

        const nativePat = /^(satellite_imagery|google_maps|livemap|osm|street[_ -]?view|traffic|realtime[_ -]?traffic|cities|roads|venues|nodes|closures|areas|problems|map_problems|update_requests|gps_points|aerial_imagery|merged_collection_|satellite_(pleiades|pneo|skysat|worldview|geoeye)|super_resolution_sentinel)/i;
        if (nativePat.test(uName) || nativePat.test(nm)) return false;

        for (const info of registeredProviders.values()) {
            if (info && info.olUniqueName && info.olUniqueName === uName) return false;
        }
        return true;
    }

    function extractDateIsoFromExternalLayer(l) {
        const rawUrl = Array.isArray(l.url) ? String(l.url[0] || '') : String(l.url || '');
        if (!rawUrl) return null;
        const m = rawUrl.match(/(?:[?&/](?:nmd|date|capture|survey|time)=|\/)((?:19|20)\d{2})[-_]?(\d{2})[-_]?(\d{2})(?:\b|&|$)/i);
        if (!m) return null;
        const yyyy = Number(m[1]);
        const mm = Number(m[2]);
        const dd = Number(m[3]);
        if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
        const iso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        if (iso === '2004-11-15') return null;
        return iso;
    }

    function scanExternalTileLayers() {
        if (!state.passiveExternalLayers) return [];
        const olMap = getOLMap();
        const out = [];
        const seenLabelsLower = new Set();

        if (olMap && Array.isArray(olMap.layers)) {
            for (const l of olMap.layers) {
                if (!isExternalUserscriptRasterLayer(l)) continue;
                const rawName = String(l.name || l.uniqueName || 'External Layer').trim();
                const cleanLabel = rawName.replace(/^WME\s+/i, '').trim() || rawName;
                const key = String(l.uniqueName || l.name || l.id);
                seenLabelsLower.add(rawName.toLowerCase());
                seenLabelsLower.add(cleanLabel.toLowerCase());
                out.push({
                    key,
                    layer: l,
                    rawName,
                    label: cleanLabel,
                    shortTag: deriveShortTag(rawName, 'EXT'),
                    dateIso: extractDateIsoFromExternalLayer(l),
                    visible: Boolean(l.getVisibility())
                });
            }
        }

        // Also detect external basemap scripts that register a Layer Switcher checkbox before creating their OL layer
        try {
            const regNamesLower = new Set([LAYER_CHECKBOX_NAME.toLowerCase(), 'satellite imagery', 'additional imagery', 'street view']);
            for (const info of registeredProviders.values()) {
                if (info && info.name) regNamesLower.add(String(info.name).toLowerCase());
            }
            const containers = document.querySelectorAll('.layer-selector-container');
            for (const c of containers) {
                const rawTxt = String(c.textContent || '').trim();
                if (!rawTxt || !/\b(basemap|aerial|ortho|imagery)\b/i.test(rawTxt)) continue;
                const cleanLbl = rawTxt.replace(/^WME\s+/i, '').trim() || rawTxt;
                if (regNamesLower.has(rawTxt.toLowerCase()) || regNamesLower.has(cleanLbl.toLowerCase())) continue;
                if (seenLabelsLower.has(rawTxt.toLowerCase()) || seenLabelsLower.has(cleanLbl.toLowerCase())) continue;
                const chk = c.querySelector('wz-checkbox, input[type="checkbox"]');
                if (!chk) continue;
                seenLabelsLower.add(rawTxt.toLowerCase());
                out.push({
                    key: `chk:${cleanLbl.toLowerCase()}`,
                    layer: null,
                    checkboxEl: chk,
                    rawName: rawTxt,
                    label: cleanLbl,
                    shortTag: deriveShortTag(rawTxt, 'EXT'),
                    dateIso: null,
                    visible: Boolean(chk.checked)
                });
            }
        } catch (_) {}

        return out;
    }

    function clickMatchingExternalCheckboxIfNeeded(ext, wantChecked) {
        try {
            if (ext.checkboxEl && Boolean(ext.checkboxEl.checked) !== Boolean(wantChecked)) {
                ext.checkboxEl.click();
                return true;
            }
            const containers = document.querySelectorAll('.layer-selector-container');
            for (const c of containers) {
                const txt = String(c.textContent || '').trim();
                if (!txt) continue;
                if (txt === ext.rawName || txt === ext.label || txt.includes(ext.rawName)) {
                    const chk = c.querySelector('wz-checkbox, input[type="checkbox"]');
                    if (chk && Boolean(chk.checked) !== Boolean(wantChecked)) {
                        chk.click();
                        return true;
                    }
                }
            }
        } catch (_) {}
        return false;
    }

    function setExternalLayersActiveKey(targetKeyOrNull) {
        const list = scanExternalTileLayers();
        suppressExternalSync = true;
        try {
            for (const ext of list) {
                const wantVis = Boolean(targetKeyOrNull && (ext.key === targetKeyOrNull || ext.label.toLowerCase() === String(targetKeyOrNull).replace(/^chk:/, '')));
                if (ext.layer) {
                    if (wantVis) {
                        const rawUrl = Array.isArray(ext.layer.url) ? String(ext.layer.url[0] || '') : String(ext.layer.url || '');
                        if (!/^https?:\/\//i.test(rawUrl)) {
                            clickMatchingExternalCheckboxIfNeeded(ext, true);
                        }
                        positionBelowRoads(getOLMap(), ext.layer);
                        if (typeof ext.layer.setOpacity === 'function') ext.layer.setOpacity(state.opacity);
                        if (!ext.layer.getVisibility()) ext.layer.setVisibility(true);
                    } else if (ext.layer.getVisibility()) {
                        ext.layer.setVisibility(false);
                    }
                    lastExternalVisByKey.set(ext.key, Boolean(ext.layer.getVisibility()));
                } else {
                    if (wantVis && !ext.visible) {
                        clickMatchingExternalCheckboxIfNeeded(ext, true);
                    } else if (!wantVis && ext.visible) {
                        clickMatchingExternalCheckboxIfNeeded(ext, false);
                    }
                    lastExternalVisByKey.set(ext.key, wantVis);
                }
            }
        } finally {
            suppressExternalSync = false;
        }
    }

    let lastDetectedExtSignature = '';
    function syncPassiveExternalLayerChanges() {
        if (suppressExternalSync) return;
        const list = scanExternalTileLayers();
        const sig = list.map((x) => `${x.key}:${x.dateIso || ''}`).join('|');

        for (const ext of list) {
            const prev = lastExternalVisByKey.get(ext.key);
            lastExternalVisByKey.set(ext.key, ext.visible);
            if (prev === undefined) {
                // On initial startup, if user already had an external basemap visible and IDA wasn't overriding it, adopt or sync cleanly
                continue;
            }
            if (!prev && ext.visible && !(state.mode === 'external-layer' && state.activeExternalKey === ext.key)) {
                state.mode = 'external-layer';
                state.activeExternalKey = ext.key;
                state.isHistoricalPin = false;
                saveSettings();
                applyActiveImagerySelection();
                return;
            }
            if (prev && !ext.visible && state.mode === 'external-layer' && state.activeExternalKey === ext.key) {
                state.mode = 'off';
                state.isHistoricalPin = false;
                state.pinnedDateIso = null;
                lastAppliedLayerKey = '';
                saveSettings();
                applyActiveImagerySelection();
                return;
            }
        }

        if (sig !== lastDetectedExtSignature) {
            lastDetectedExtSignature = sig;
            renderAllUi();
        }
    }

    function findMapOverlaysLayer() {
        const olMap = getOLMap();
        if (!olMap || !Array.isArray(olMap.layers)) return null;
        return olMap.layers.find((l) => String(l.name || l.uniqueName || '').toLowerCase() === 'map-overlays') || null;
    }

    function setMapOverlaysExtensionVisible(visible) {
        const moLayer = findMapOverlaysLayer();
        const moDom = document.getElementById('waze-map-overlay');
        if (!visible) {
            if (moLayer && moLayer.getVisibility()) moLayer.setVisibility(false);
            if (moDom) moDom.style.display = 'none';
        } else {
            if (moDom) moDom.style.display = '';
            if (moLayer) {
                positionBelowRoads(getOLMap(), moLayer);
                moLayer.setOpacity(state.opacity);
                moLayer.setVisibility(true);
            }
        }
    }

    function setWmeCheckboxDom(id, wantChecked) {
        const elChk = document.getElementById(id);
        if (elChk && Boolean(elChk.checked) !== Boolean(wantChecked)) {
            elChk.click();
        }
    }

    function isWmeNativeSatelliteVisible() {
        const elChk = document.getElementById('layer-switcher-item_satellite_imagery');
        if (elChk && typeof elChk.checked === 'boolean') {
            return Boolean(elChk.checked);
        }
        const olMap = getOLMap();
        if (olMap && Array.isArray(olMap.layers)) {
            const sat = olMap.layers.find((l) => (l.name || l.uniqueName) === 'satellite_imagery');
            if (sat && typeof sat.getVisibility === 'function') {
                return Boolean(sat.getVisibility());
            }
        }
        return true;
    }

    function setWmeSatelliteBaseVisible(visible) {
        setWmeCheckboxDom('layer-switcher-item_satellite_imagery', visible);
        const olMap = getOLMap();
        if (olMap && Array.isArray(olMap.layers)) {
            const sat = olMap.layers.find((l) => (l.name || l.uniqueName) === 'satellite_imagery');
            if (sat && sat.getVisibility() !== visible) sat.setVisibility(visible);
        }
    }

    function setWmeAdditionalImageryVisible(visible) {
        setWmeCheckboxDom('layer-switcher-group_imagery', visible);
        if (!visible) {
            const olMap = getOLMap();
            if (olMap && Array.isArray(olMap.layers)) {
                for (const l of olMap.layers) {
                    const nm = String(l.name || l.uniqueName || '');
                    if (/^(merged_collection_|satellite_(pleiades|pneo|skysat|worldview|geoeye)|super_resolution_sentinel)/.test(nm)) {
                        if (l.getVisibility()) l.setVisibility(false);
                    }
                }
            }
        }
    }

    function emitBus(eventName, payload) {
        try {
            pageWin.dispatchEvent(new CustomEvent(eventName, { detail: JSON.stringify(payload) }));
        } catch (_) {}
    }

    function parseBusDetail(e) {
        if (!e || e.detail === undefined || e.detail === null) return {};
        if (typeof e.detail === 'string') {
            try { return JSON.parse(e.detail); } catch (_) { return {}; }
        }
        return e.detail;
    }

    // =========================================================================
    // Unified Mode & Capture Activation
    // =========================================================================
    function getEffectiveMode() {
        if (state.displayStyle === 'simple-toggle') {
            if (!state.simpleToggleActive) return 'off';
            if (state.mode === 'provider-override') return 'provider-override';
            return 'newest';
        }
        return state.mode;
    }

    function isTimelineMode(m) {
        return m === 'newest' || m === 'sharpest';
    }

    function hideAllManagedOverlays() {
        setUsgsLayerCapture(null);
        setSentinel2LayerCapture(null);
        setCustomTileLayerActive(false);
        setExternalLayersActiveKey(null);
        emitBus('wme-ida:select-capture', { providerId: null });
        setMapOverlaysExtensionVisible(false);
        setWmeAdditionalImageryVisible(false);
    }

    function syncNativeSatelliteMuteState() {
        if (!state.barVisible) return;
        const natVis = isWmeNativeSatelliteVisible();
        if (!natVis && lastAppliedLayerKey !== 'native-sat:muted') {
            applyActiveImagerySelection();
        } else if (natVis && lastAppliedLayerKey === 'native-sat:muted') {
            lastAppliedLayerKey = '';
            applyActiveImagerySelection();
        }
    }

    function applyActiveImagerySelection() {
        state.mapOverlaysDetected = Boolean(state.passiveExternalLayers && (findMapOverlaysLayer() || document.getElementById('waze-map-overlay')));
        if (!state.barVisible) {
            if (lastAppliedLayerKey !== 'bar:hidden') {
                lastAppliedLayerKey = 'bar:hidden';
                hideAllManagedOverlays();
            }
            renderAllUi();
            return;
        }
        if (!isWmeNativeSatelliteVisible()) {
            if (lastAppliedLayerKey !== 'native-sat:muted') {
                lastAppliedLayerKey = 'native-sat:muted';
                hideAllManagedOverlays();
            }
            renderAllUi();
            return;
        }
        const effMode = getEffectiveMode();

        if (effMode === 'provider-override') {
            const prov = registeredProviders.get(state.overrideProviderId);
            if (!prov || !prov.active) {
                state.mode = 'newest';
                state.overrideProviderId = '';
                lastAppliedLayerKey = '';
                applyActiveImagerySelection();
                return;
            }
            const wantKey = `override:${state.overrideProviderId}:${state.opacity}`;
            if (lastAppliedLayerKey !== wantKey) {
                lastAppliedLayerKey = wantKey;
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                setExternalLayersActiveKey(null);
                setMapOverlaysExtensionVisible(false);
                setWmeAdditionalImageryVisible(false);
                setWmeSatelliteBaseVisible(true);
            }
            renderAllUi();
            return;
        }

        // 'off' turns off THIS script's updated overlays and leaves default Waze satellite imagery ON
        if (effMode === 'off') {
            if (lastAppliedLayerKey !== 'mode:off') {
                lastAppliedLayerKey = 'mode:off';
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                setExternalLayersActiveKey(null);
                emitBus('wme-ida:select-capture', { providerId: null });
                setMapOverlaysExtensionVisible(false);
                setWmeAdditionalImageryVisible(false);
                setWmeSatelliteBaseVisible(true);
            }
            renderAllUi();
            return;
        }

        if (effMode === 'pneo') {
            if (lastAppliedLayerKey !== 'mode:pneo') {
                lastAppliedLayerKey = 'mode:pneo';
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                setExternalLayersActiveKey(null);
                emitBus('wme-ida:select-capture', { providerId: null });
                setMapOverlaysExtensionVisible(false);
                setWmeSatelliteBaseVisible(true);
                setWmeAdditionalImageryVisible(true);
            }
            renderAllUi();
            return;
        }

        if (effMode === 'sentinel-s2') {
            const gridKey = state.lastCenter ? `${state.lastCenter.lat.toFixed(2)},${state.lastCenter.lon.toFixed(2)}` : '';
            const s2List = gridKey ? (sentinel2Cache.get(gridKey) || []) : [];
            const latestS2 = s2List.length ? s2List[s2List.length - 1] : null;
            const wantKey = `mode:s2:${latestS2 ? latestS2.s2ItemId : 'none'}:${state.opacity}`;
            if (lastAppliedLayerKey !== wantKey) {
                lastAppliedLayerKey = wantKey;
                setUsgsLayerCapture(null);
                setCustomTileLayerActive(false);
                setExternalLayersActiveKey(null);
                emitBus('wme-ida:select-capture', { providerId: null });
                setMapOverlaysExtensionVisible(false);
                setWmeAdditionalImageryVisible(false);
                setWmeSatelliteBaseVisible(true);
                setSentinel2LayerCapture(latestS2);
            }
            renderAllUi();
            return;
        }

        if (effMode === 'custom-url') {
            if (!hasValidCustomTileLayer()) {
                state.mode = 'newest';
                saveSettings();
                applyActiveImagerySelection();
                return;
            }
            const wantKey = `mode:custom:${normalizeCustomTileTemplate(state.customTileUrl)}:${state.customTileMaxZoom}:${state.opacity}`;
            if (lastAppliedLayerKey !== wantKey) {
                lastAppliedLayerKey = wantKey;
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setExternalLayersActiveKey(null);
                emitBus('wme-ida:select-capture', { providerId: null });
                setMapOverlaysExtensionVisible(false);
                setWmeAdditionalImageryVisible(false);
                setWmeSatelliteBaseVisible(true);
                setCustomTileLayerActive(true);
            }
            renderAllUi();
            return;
        }

        if (effMode === 'external-layer') {
            const extList = scanExternalTileLayers();
            const chosenExt = extList.find((x) => x.key === state.activeExternalKey) || extList[0] || null;
            if (!chosenExt) {
                state.mode = 'newest';
                saveSettings();
                applyActiveImagerySelection();
                return;
            }
            state.activeExternalKey = chosenExt.key;
            const wantKey = `mode:ext:${chosenExt.key}:${state.opacity}`;
            if (lastAppliedLayerKey !== wantKey) {
                lastAppliedLayerKey = wantKey;
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                emitBus('wme-ida:select-capture', { providerId: null });
                setMapOverlaysExtensionVisible(false);
                setWmeAdditionalImageryVisible(false);
                setWmeSatelliteBaseVisible(true);
                setExternalLayersActiveKey(chosenExt.key);
            }
            renderAllUi();
            return;
        }

        if (effMode === 'map-overlays') {
            if (lastAppliedLayerKey !== `mode:map-overlays:${state.opacity}`) {
                lastAppliedLayerKey = `mode:map-overlays:${state.opacity}`;
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                setExternalLayersActiveKey(null);
                emitBus('wme-ida:select-capture', { providerId: null });
                setWmeAdditionalImageryVisible(false);
                setMapOverlaysExtensionVisible(true);
            }
            renderAllUi();
            return;
        }

        // Dated Modes: 'newest' | 'sharpest' (with optional historical pin from slider/stepper)
        const cap = (state.selectedIndex >= 0 && state.selectedIndex < state.timeline.length)
            ? state.timeline[state.selectedIndex]
            : null;
        const wantCapKey = cap
            ? `cap:${cap.providerId}:${cap.id}:${Boolean(cap.isLatestForProvider)}:${state.opacity}`
            : 'cap:none';

        if (lastAppliedLayerKey !== wantCapKey) {
            lastAppliedLayerKey = wantCapKey;
            setMapOverlaysExtensionVisible(false);
            setWmeAdditionalImageryVisible(false);
            setWmeSatelliteBaseVisible(true);
            setExternalLayersActiveKey(null);

            if (!cap || cap.providerId === 'wme-google-default') {
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                emitBus('wme-ida:select-capture', { providerId: null });
            } else if (cap.providerId === 'usgs-naip') {
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                emitBus('wme-ida:select-capture', { providerId: null });
                setUsgsLayerCapture(cap);
            } else if (cap.providerId === 'copernicus-s2') {
                setUsgsLayerCapture(null);
                setCustomTileLayerActive(false);
                emitBus('wme-ida:select-capture', { providerId: null });
                setSentinel2LayerCapture(cap);
            } else if (cap.providerId === 'custom-tile-url') {
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                emitBus('wme-ida:select-capture', { providerId: null });
                setCustomTileLayerActive(true);
            } else {
                setUsgsLayerCapture(null);
                setSentinel2LayerCapture(null);
                setCustomTileLayerActive(false);
                emitBus('wme-ida:select-capture', {
                    providerId: cap.providerId,
                    captureId: cap.id,
                    dateIso: cap.dateIso,
                    isLatestForProvider: Boolean(cap.isLatestForProvider),
                    opacity: state.opacity
                });
            }
        }

        renderAllUi();
    }

    // =========================================================================
    // Timeline Merging & Recency/Quality Selection
    // =========================================================================
    function chooseIndexForMode(timeline) {
        if (!timeline.length) return -1;

        const effMode = getEffectiveMode();
        if (state.displayStyle !== 'simple-toggle' && state.isHistoricalPin && state.pinnedDateIso) {
            const targetMs = isoToUtcMs(state.pinnedDateIso);
            let closestIdx = timeline.length - 1;
            let minDiff = Infinity;
            for (let i = 0; i < timeline.length; i++) {
                const diff = Math.abs(timeline[i].timestampMs - targetMs);
                if (diff <= minDiff) {
                    minDiff = diff;
                    closestIdx = i;
                }
            }
            return closestIdx;
        }

        if (effMode === 'sharpest') {
            let bestIdx = timeline.length - 1;
            let bestScore = -Infinity;
            const nowMs = Date.now();
            for (let i = 0; i < timeline.length; i++) {
                const c = timeline[i];
                const res = c.resolutionM || 0.5;
                const ageYears = Math.max(0, (nowMs - c.timestampMs) / (365.25 * 86400000));
                const detailBonus = res <= 0.12 ? 3.0 : (res <= 0.35 ? 1.0 : 0.0);
                const score = detailBonus - ageYears * 0.65;
                if (score >= bestScore) {
                    bestScore = score;
                    bestIdx = i;
                }
            }
            return bestIdx;
        }

        // 'newest': strictly chooses the newest capture date, regardless of source
        return timeline.length - 1;
    }

    function rebuildMergedTimeline(gridKey, googleCur, usgsNaipList, s2List) {
        const byDate = new Map();

        const consider = (cap) => {
            if (!cap || !cap.dateIso) return;
            const prev = byDate.get(cap.dateIso);
            if (!prev) {
                byDate.set(cap.dateIso, cap);
                return;
            }
            const prevRes = prev.resolutionM || 1;
            const nextRes = cap.resolutionM || 1;
            if (nextRes < prevRes || (nextRes === prevRes && cap.isLatestForProvider && !prev.isLatestForProvider)) {
                byDate.set(cap.dateIso, cap);
            }
        };

        for (const un of (usgsNaipList || [])) consider(un);
        if (state.includeSentinelOnTimeline) {
            for (const s2 of (s2List || [])) consider(s2);
        }
        if (googleCur) consider(googleCur);
        const customCap = getCustomDatedCapture();
        if (customCap) consider(customCap);

        const provMap = providerCapturesByGrid.get(gridKey);
        if (provMap) {
            for (const caps of provMap.values()) {
                for (const c of caps) consider(c);
            }
        } else if (state.lastCenter) {
            for (const lastEntry of lastKnownProviderCaptures.values()) {
                if (Math.hypot(state.lastCenter.lat - lastEntry.lat, state.lastCenter.lon - lastEntry.lon) < 0.04) {
                    for (const c of lastEntry.captures) consider(c);
                }
            }
        }

        const merged = Array.from(byDate.values()).sort((a, b) => a.timestampMs - b.timestampMs);
        state.timeline = merged;
        state.selectedIndex = chooseIndexForMode(merged);
    }

    function makeProviderGridKey(lat, lon) {
        const snapLat = (Math.round(Number(lat) * 200) / 200).toFixed(3);
        const snapLon = (Math.round(Number(lon) * 200) / 200).toFixed(3);
        return `${snapLat},${snapLon}`;
    }

    function recomputeViewportFromCaches(gridKey, provGridKey) {
        const googleCur = googleCaptureCache.get(gridKey) || null;
        const usgsList = state.includeUsgsNaip ? (usgsNaipCache.get(gridKey) || []) : [];
        const s2List = state.includeSentinel2 ? (sentinel2Cache.get(gridKey) || []) : [];
        rebuildMergedTimeline(provGridKey, googleCur, usgsList, s2List);
        applyActiveImagerySelection();
    }

    async function refreshViewportImagery(force = true) {
        if (!sdk) return;
        let center, zoom;
        try {
            center = await sdk.Map.getMapCenter();
            zoom = await sdk.Map.getZoomLevel();
        } catch (_) {
            return;
        }
        if (!center || typeof center.lon !== 'number' || typeof center.lat !== 'number') return;

        const gridKey = `${center.lat.toFixed(2)},${center.lon.toFixed(2)}`;
        const provGridKey = makeProviderGridKey(center.lat, center.lon);

        if (!force && gridKey === state.lastEvaluatedGridKey && provGridKey === state.lastEvaluatedProvKey) {
            state.lastCenter = center;
            state.lastZoom = zoom;
            return;
        }

        const prevCenter = state.lastCenter;
        const jumpedFar = prevCenter
            ? Math.hypot(center.lat - prevCenter.lat, center.lon - prevCenter.lon) > 0.05
            : false;

        state.lastCenter = center;
        state.lastZoom = zoom;
        state.lastEvaluatedGridKey = gridKey;
        state.lastEvaluatedProvKey = provGridKey;

        const reqId = `req_${++activeRequestId}`;

        const effMode = getEffectiveMode();
        if (state.barVisible && effMode !== 'off') {
            emitBus('wme-ida:request-dates', {
                requestId: reqId,
                provGridKey,
                lon: center.lon,
                lat: center.lat,
                zoom
            });
        }

        const hasAnyCached = googleCaptureCache.has(gridKey) || usgsNaipCache.has(gridKey) || providerCapturesByGrid.has(provGridKey);
        if (hasAnyCached || jumpedFar) {
            recomputeViewportFromCaches(gridKey, provGridKey);
        }

        const tasks = [];
        const runProgressive = (p) => {
            const tracked = p.then(() => {
                if (`req_${activeRequestId}` !== reqId) return;
                state.loading = false;
                recomputeViewportFromCaches(gridKey, provGridKey);
            }).catch(() => {});
            tasks.push(tracked);
        };

        if (!googleCaptureCache.has(gridKey)) {
            runProgressive(fetchGoogleDefaultCapture(center.lon, center.lat));
        }
        if (state.includeUsgsNaip && !usgsNaipCache.has(gridKey)) {
            runProgressive(fetchUsgsNaipCaptures(center.lon, center.lat));
        }
        if (state.includeSentinel2 && !sentinel2Cache.has(gridKey)) {
            runProgressive(fetchSentinel2Captures(center.lon, center.lat));
        }

        if (tasks.length) {
            state.loading = !hasAnyCached;
            renderBar();
            await Promise.allSettled(tasks);
            if (`req_${activeRequestId}` === reqId) {
                state.loading = false;
                recomputeViewportFromCaches(gridKey, provGridKey);
            }
        } else {
            state.loading = false;
            renderBar();
        }
    }

    // =========================================================================
    // Google Earth Web Deep-Link & Native Footer Integration
    // =========================================================================
    async function openGoogleEarthHistorical() {
        let center = state.lastCenter;
        let zoom = state.lastZoom || 19;
        if (sdk) {
            try {
                center = await sdk.Map.getMapCenter();
                zoom = await sdk.Map.getZoomLevel();
            } catch (_) {}
        }
        if (!center) return;
        const latRad = (center.lat * Math.PI) / 180;
        const rangeMeters = Math.max(80, Math.round((156543.03392 * Math.cos(latRad) * 1100) / Math.pow(2, zoom)));
        const geUrl = `https://earth.google.com/web/@${center.lat.toFixed(6)},${center.lon.toFixed(6)},0a,${rangeMeters}d,35y,0h,0t,0r`;
        pageWin.open(geUrl, '_blank', 'noopener');
    }

    async function openCopernicusBrowser() {
        let center = state.lastCenter;
        let zoom = state.lastZoom || 17;
        if (sdk) {
            try {
                center = await sdk.Map.getMapCenter();
                zoom = await sdk.Map.getZoomLevel();
            } catch (_) {}
        }
        if (!center) return;
        const z = Math.min(18, Math.max(10, Math.round(Number(zoom) || 17)));
        const copUrl = `https://browser.dataspace.copernicus.eu/?dateMode=MOSAIC&lat=${center.lat.toFixed(6)}&lng=${center.lon.toFixed(6)}&zoom=${z}&cloudCoverage=0`;
        pageWin.open(copUrl, '_blank', 'noopener');
    }

    function syncFooterAndRightDock() {
        const footer = document.querySelector('.wz-map-ol-footer');
        if (footer) {
            const shouldClean = state.placement === 'footer-strip' || state.cleanFooterClutter;
            footer.classList.toggle('wida-footer-cleaned', shouldClean);
            footer.classList.toggle('wida-footer-strip-active', state.barVisible && state.placement === 'footer-strip');

            // Ensure Google Earth globe logo button lives cleanly in .WazeControlPermalink at bottom-right
            const permalinkBox = footer.querySelector('.WazeControlPermalink');
            if (permalinkBox) {
                const legacyEarth = footer.querySelector('#wme-open-in-earth-button');
                if (legacyEarth && !legacyEarth.dataset.widaManaged) {
                    legacyEarth.remove();
                }
                let geLink = document.getElementById('wida-footer-ge-btn');
                if (!geLink) {
                    geLink = document.createElement('a');
                    geLink.id = 'wida-footer-ge-btn';
                    geLink.href = '#';
                    geLink.dataset.widaManaged = '1';
                    geLink.className = 'wida-footer-ge-link';
                    geLink.title = 'Open current WME location in Google Earth Historical Imagery (Alt+G)';
                    geLink.appendChild(createGoogleEarthLogoSvg(15));
                    geLink.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openGoogleEarthHistorical();
                    });
                    permalinkBox.insertBefore(geLink, permalinkBox.firstChild);
                }
                let copLink = document.getElementById('wida-footer-cop-btn');
                if (!copLink) {
                    copLink = document.createElement('a');
                    copLink.id = 'wida-footer-cop-btn';
                    copLink.href = '#';
                    copLink.dataset.widaManaged = '1';
                    copLink.className = 'wida-footer-ge-link';
                    copLink.title = 'Open current WME location in Copernicus Browser cloud-free Mosaic (100% open legal Sentinel-2 imagery)';
                    copLink.appendChild(createCopernicusSvg(15));
                    copLink.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openCopernicusBrowser();
                    });
                    permalinkBox.insertBefore(copLink, geLink);
                }
            }
        }

        // Minimized 40x40 circular button in WME's right-side .overlay-buttons-container.top (or free-dragged anywhere)
        const legacyDock = document.getElementById('wida-right-dock-btn');
        if (legacyDock) legacyDock.remove();

        const showDock = state.barVisible && state.placement === 'floating' && state.dockedRight;
        let fab = document.getElementById('wme-imagery-date-assist-fab');

        if (!showDock) {
            if (fab) fab.remove();
            return;
        }

        const findRightColumn = () =>
            document.querySelector('#overlay-buttons .overlay-buttons-container.top') ||
            document.querySelector('.overlay-buttons-container.top');

        if (!fab) {
            fab = document.createElement('div');
            fab.id = 'wme-imagery-date-assist-fab';
            fab.className = 'wida-fab show';
            fab.setAttribute('role', 'button');
            fab.tabIndex = 0;

            const iconSpan = document.createElement('span');
            iconSpan.style.cssText = 'display:flex;align-items:center;justify-content:center;pointer-events:none;';
            iconSpan.appendChild(createHistoricalImagerySvg(22));
            fab.appendChild(iconSpan);

            const restoreFromFab = () => {
                state.dockedRight = false;
                saveSettings();
                renderAllUi();
            };

            let fabDragged = false;
            fab.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return;
                const startX = e.clientX;
                const startY = e.clientY;
                const initRect = fab.getBoundingClientRect();
                let moving = false;
                fabDragged = false;

                const onMove = (ev) => {
                    const dx = ev.clientX - startX;
                    const dy = ev.clientY - startY;
                    if (!moving && Math.hypot(dx, dy) >= 5) {
                        moving = true;
                        fabDragged = true;
                        try { fab.setPointerCapture(ev.pointerId); } catch (_) {}
                        fab.removeAttribute('data-dsx-dock');
                        fab.removeAttribute('data-dsx-nom');
                        fab.removeAttribute('data-dsx-epingle');
                        fab.classList.add('free');
                        fab.classList.remove('floating');
                        if (fab.parentElement !== document.body) document.body.appendChild(fab);
                    }
                    if (!moving) return;
                    const nextL = Math.round(Math.max(0, Math.min(Math.max(0, window.innerWidth - 40), initRect.left + dx)));
                    const nextT = Math.round(Math.max(0, Math.min(Math.max(0, window.innerHeight - 40), initRect.top + dy)));
                    state.fabFreeLeftPx = nextL;
                    state.fabFreeTopPx = nextT;
                    fab.style.left = `${nextL}px`;
                    fab.style.top = `${nextT}px`;
                    fab.style.right = 'auto';
                };

                const onUp = (ev) => {
                    window.removeEventListener('pointermove', onMove, true);
                    window.removeEventListener('pointerup', onUp, true);
                    if (!moving) return;
                    try { fab.releasePointerCapture(ev.pointerId); } catch (_) {}

                    // Snap back into WME's right-side button column if dropped near it
                    const col = findRightColumn();
                    if (col) {
                        const cr = col.getBoundingClientRect();
                        const centerX = (state.fabFreeLeftPx || 0) + 20;
                        const centerY = (state.fabFreeTopPx || 0) + 20;
                        if (cr.width > 0 && Math.abs(centerX - (cr.left + cr.width / 2)) <= 36 &&
                            centerY >= cr.top - 50 && centerY <= cr.bottom + 80) {
                            state.fabFreeLeftPx = null;
                            state.fabFreeTopPx = null;
                            fab.classList.remove('free');
                            fab.style.left = '';
                            fab.style.top = '';
                            fab.style.right = '';
                        }
                    }
                    saveSettings();
                    syncFooterAndRightDock();
                    setTimeout(() => { fabDragged = false; }, 0);
                };

                window.addEventListener('pointermove', onMove, true);
                window.addEventListener('pointerup', onUp, true);
            });

            fab.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (fabDragged) return;
                restoreFromFab();
            });
            fab.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    restoreFromFab();
                }
            });
            for (const evt of ['mousedown', 'dblclick', 'wheel']) {
                fab.addEventListener(evt, (e) => e.stopPropagation());
            }
        }

        const isFreePos = typeof state.fabFreeLeftPx === 'number' && typeof state.fabFreeTopPx === 'number';
        if (isFreePos) {
            fab.removeAttribute('data-dsx-dock');
            fab.removeAttribute('data-dsx-nom');
            fab.classList.add('show', 'free');
            fab.classList.remove('floating');
            if (fab.parentElement !== document.body) document.body.appendChild(fab);
            const clampedL = Math.max(0, Math.min(Math.max(0, window.innerWidth - 40), Math.round(state.fabFreeLeftPx)));
            const clampedT = Math.max(0, Math.min(Math.max(0, window.innerHeight - 40), Math.round(state.fabFreeTopPx)));
            fab.style.left = `${clampedL}px`;
            fab.style.top = `${clampedT}px`;
            fab.style.right = 'auto';
        } else {
            fab.classList.remove('free');
            fab.style.left = '';
            fab.style.top = '';
            fab.style.right = '';
            const rightStack = findRightColumn();
            if (rightStack) {
                fab.classList.remove('floating');
                fab.classList.add('show');
                if (fab.parentElement !== rightStack && !fab.closest('#dsx-panneau')) {
                    const wct = rightStack.querySelector('#wct-fab-wrap');
                    if (wct) rightStack.insertBefore(fab, wct);
                    else rightStack.appendChild(fab);
                }
                fab.setAttribute('data-dsx-dock', SCRIPT_ID);
                fab.setAttribute('data-dsx-nom', SCRIPT_NAME);
            } else if (!fab.isConnected) {
                fab.classList.add('show', 'floating');
                document.body.appendChild(fab);
            }
        }

        const cap = state.timeline[state.selectedIndex];
        fab.title = cap
            ? `${SCRIPT_NAME} (${formatFixedPlainDate(cap.dateIso)} \u00B7 ${formatResShort(cap.resolutionM)})\nClick to open bar \u00B7 Drag to move anywhere`
            : `${SCRIPT_NAME}\nClick to open bar \u00B7 Drag to move anywhere`;
    }

    // =========================================================================
    // Native-Sized Collapsible Carets in WME Layer Switcher (Matches Display!)
    // =========================================================================
    function createNativeWmeCaretButton(id) {
        const btn = document.createElement('wz-button');
        btn.id = id;
        btn.setAttribute('color', 'clear-icon');
        btn.setAttribute('size', 'xs');
        btn.setAttribute('type', 'button');
        btn.style.cssText = 'margin-right:2px;flex-shrink:0;cursor:pointer;';
        const icon = document.createElement('i');
        icon.className = 'w-icon w-icon-caret-down wida-native-caret';
        btn.appendChild(icon);
        return btn;
    }

    function syncWmeLayerSwitcherCollapsible() {
        const satChk = document.getElementById('layer-switcher-item_satellite_imagery');
        const addGrp = document.getElementById('layer-switcher-group_imagery');
        if (!addGrp) return;

        const eeRadios = Array.from(document.querySelectorAll('[id^="layer-switcher-item_ee_"]'));
        if (!eeRadios.length) return;

        let listContainer = eeRadios[0].parentElement;
        while (listContainer && listContainer.parentElement && !listContainer.parentElement.contains(addGrp)) {
            listContainer = listContainer.parentElement;
        }
        const eeTargets = (listContainer && !listContainer.contains(addGrp))
            ? [listContainer]
            : eeRadios.map((r) => r.closest('li') || r.parentElement).filter(Boolean);

        let addBlock = addGrp.closest('li') || addGrp.parentElement;
        if (satChk && addBlock && addBlock.contains(satChk)) {
            addBlock = addGrp.parentElement;
        }

        const applyStates = () => {
            const satCollapsed = Boolean(state.collapseUnderSatellite);
            const eeCollapsed = Boolean(state.collapseWmeAdditionalImagery);

            if (addBlock && addBlock !== (satChk && satChk.parentElement)) {
                addBlock.style.display = satCollapsed ? 'none' : '';
            }
            for (const t of eeTargets) {
                t.style.display = (satCollapsed || eeCollapsed) ? 'none' : '';
            }

            const satBtn = document.getElementById('wme-ida-sat-collapse-btn');
            if (satBtn) {
                const ic = satBtn.querySelector('i');
                if (ic) ic.style.transform = satCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)';
                satBtn.title = satCollapsed
                    ? 'Expand Additional Imagery under Satellite imagery'
                    : 'Collapse Additional Imagery under Satellite imagery';
            }

            const eeBtn = document.getElementById('wme-ida-ee-collapse-btn');
            if (eeBtn) {
                const ic = eeBtn.querySelector('i');
                if (ic) ic.style.transform = eeCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)';
                eeBtn.title = eeCollapsed
                    ? 'Expand Additional Imagery options'
                    : 'Collapse Additional Imagery options';
            }
        };

        // Upgrade any old non-wz-button caret if present
        const oldSat = document.getElementById('wme-ida-sat-collapse-btn');
        if (oldSat && oldSat.tagName !== 'WZ-BUTTON') oldSat.remove();
        const oldEe = document.getElementById('wme-ida-ee-collapse-btn');
        if (oldEe && oldEe.tagName !== 'WZ-BUTTON') oldEe.remove();

        if (satChk && !document.getElementById('wme-ida-sat-collapse-btn')) {
            const satBtn = createNativeWmeCaretButton('wme-ida-sat-collapse-btn');
            satBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                state.collapseUnderSatellite = !state.collapseUnderSatellite;
                saveSettings();
                applyStates();
            });
            const satRow = satChk.parentElement;
            if (satRow) {
                satRow.style.display = 'flex';
                satRow.style.alignItems = 'center';
                satRow.insertBefore(satBtn, satChk);
            }
        }

        if (!document.getElementById('wme-ida-ee-collapse-btn')) {
            const eeBtn = createNativeWmeCaretButton('wme-ida-ee-collapse-btn');
            eeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                state.collapseWmeAdditionalImagery = !state.collapseWmeAdditionalImagery;
                if (sideUi.collapseEeToggle) sideUi.collapseEeToggle.checked = state.collapseWmeAdditionalImagery;
                saveSettings();
                applyStates();
            });
            const hostRow = addGrp.parentElement;
            if (hostRow) {
                hostRow.style.display = 'flex';
                hostRow.style.alignItems = 'center';
                hostRow.insertBefore(eeBtn, addGrp);
            }
        }

        applyStates();
    }

    // =========================================================================
    // UI Styles (Fixed-Width Slots, Draggable Bar, & Pencil-Thin Footer Strip)
    // =========================================================================
    const ui = { floatHost: null, stripHost: null };
    const sideUi = {};

    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        if (props) {
            for (const [k, v] of Object.entries(props)) {
                if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
                else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
                else node[k] = v;
            }
        }
        for (const c of children) {
            if (c !== null && c !== undefined) node.append(c);
        }
        return node;
    }

    const GLOBAL_CSS = `
        /* Native Layer Switcher Caret Sizing — matches WME Display header */
        i.wida-native-caret {
            font-size: 24px !important;
            width: 24px !important;
            height: 24px !important;
            line-height: 24px !important;
            color: rgb(60, 64, 67) !important;
            display: inline-flex !important;
            align-items: center;
            justify-content: center;
            transition: transform 150ms ease;
        }

        /* Footer Clutter Cleanup & Pencil-Thin Strip Host */
        .wz-map-ol-footer.wida-footer-cleaned .wz-map-ol-control-attribution,
        .wz-map-ol-footer.wida-footer-cleaned a[href*="terms_maps"],
        .wz-map-ol-footer.wida-footer-cleaned a[href*="legal/notices"],
        .wz-map-ol-footer.wida-footer-cleaned a[href*="wazeopedia"],
        .wz-map-ol-footer.wida-footer-cleaned a[href*="forum"] {
            display: none !important;
        }
        .wz-map-ol-footer.wida-footer-strip-active {
            height: 22px !important;
            min-height: 22px !important;
            display: flex !important;
            align-items: center !important;
            padding-left: 4px !important;
        }
        #wida-strip-host {
            display: inline-flex;
            align-items: center;
            height: 20px;
            margin-right: auto;
            gap: 6px;
            font-family: "Rubik", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            font-size: 11px;
            color: #111111;
            user-select: none;
            white-space: nowrap;
        }
        .wida-footer-ge-link {
            display: inline-flex !important;
            align-items: center;
            justify-content: center;
            margin: 0 7px 0 6px;
            vertical-align: middle;
            cursor: pointer;
            transition: transform 120ms ease;
        }
        .wida-footer-ge-link:hover {
            transform: scale(1.14);
        }

        /* Minimized 40x40 Circular Button — Matches TxAgBQ Right-Column Assist Icons */
        .wida-fab {
            position: relative;
            width: 40px;
            height: 40px;
            min-width: 40px;
            min-height: 40px;
            margin: 0;
            padding: 0;
            flex: none;
            box-sizing: border-box;
            border: none;
            border-radius: 50%;
            background: #ffffff;
            color: #37474f;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
            display: none;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            user-select: none;
            touch-action: none;
            transition: box-shadow 0.08s, transform 0.08s, background 0.08s;
        }
        .wida-fab.show {
            display: flex;
        }
        .wida-fab:hover {
            box-shadow: 0 3px 10px rgba(0, 0, 0, 0.38);
            background: #f8fafc;
        }
        .wida-fab:active {
            box-shadow: inset 0 2px 5px rgba(0, 0, 0, 0.45) !important;
            transform: translateY(1px);
        }
        .wida-fab:focus-visible {
            outline: 2px solid #1976d2;
            outline-offset: 2px;
        }
        .wida-fab.floating {
            position: fixed;
            right: 12px;
            top: 66%;
            z-index: 999990;
        }
        .wida-fab.free {
            position: fixed;
            z-index: 999990;
        }

        /* Floating Moveable Bar Host — Full-Window Fixed Position & Strictly Fixed Slot Widths */
        #wme-ida-float-host {
            position: fixed;
            z-index: 999990;
            pointer-events: auto;
            font-family: "Rubik", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            user-select: none;
            white-space: nowrap;
        }
        .wida-float-card {
            background: #ffffff;
            border: 1px solid #dadce0;
            border-radius: 10px;
            box-shadow: 0 3px 12px rgba(0, 0, 0, 0.35);
            height: 34px;
            padding: 0 8px 0 4px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: #202124;
            font-size: 12px;
            box-sizing: border-box;
        }
        .wida-power-btn {
            flex: 0 0 auto;
            width: 22px;
            height: 22px;
            padding: 0;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            border: 1px solid #c4c7cc;
            cursor: pointer;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
            transition: box-shadow 0.08s, transform 0.08s;
        }
        .wida-power-on { background: #e6f4ea; border-color: #1e8e3e; color: #1e8e3e; }
        .wida-power-off { background: #f1f3f4; color: #80868b; }
        .wida-power-btn:hover { filter: brightness(0.96); }
        .wida-power-btn:active {
            box-shadow: inset 0 2px 5px rgba(0, 0, 0, 0.45);
            transform: translateY(1px);
        }
        .wida-strip .wida-power-btn { width: 17px; height: 17px; }
        .wida-drag-grip {
            width: 14px;
            height: 26px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            color: #999999;
            cursor: grab;
            font-size: 15px;
            line-height: 1;
            flex: 0 0 14px;
            touch-action: none;
        }
        .wida-drag-grip:hover {
            color: #333333;
        }
        .wida-drag-grip:active {
            cursor: grabbing;
        }
        .wida-strip-grip {
            width: 11px;
            height: 18px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            color: #5f6368;
            cursor: ew-resize;
            font-size: 11px;
            letter-spacing: -1px;
            flex: 0 0 11px;
            touch-action: none;
        }
        .wida-strip-grip:hover {
            color: #111111;
        }

        /* Custom Mode Picker Button & Rich Tooltip Menu */
        .wida-mode-wrap {
            position: relative;
            flex: 0 0 128px;
            width: 128px;
        }
        .wida-strip .wida-mode-wrap {
            flex: 0 0 116px;
            width: 116px;
        }
        .wida-mode-btn {
            width: 100%;
            height: 24px;
            border: 1px solid #dadce0;
            background: #f4f6f8;
            color: #202124;
            font-weight: 600;
            font-size: 11px;
            border-radius: 6px;
            padding: 0 7px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: space-between;
            box-sizing: border-box;
            transition: box-shadow 0.08s, transform 0.08s, background 0.08s;
        }
        .wida-mode-btn:hover {
            background: #e9edf2;
        }
        .wida-mode-btn:active {
            box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.35);
            transform: translateY(1px);
        }
        .wida-strip .wida-mode-btn {
            height: 18px;
            font-size: 10.5px;
            padding: 0 6px;
            border-radius: 5px;
            border: 1px solid #c4c8cc;
            background: rgba(0, 0, 0, 0.04);
            color: #111111;
        }
        .wida-strip .wida-mode-btn:hover {
            background: rgba(0, 0, 0, 0.09);
            color: #000000;
        }
        .wida-mode-menu {
            position: fixed;
            width: 285px;
            max-height: calc(100vh - 24px);
            overflow-y: auto;
            background: #ffffff;
            border: 1px solid #dadce0;
            border-radius: 8px;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
            padding: 5px;
            z-index: 2147483640;
            white-space: normal;
            font-family: Rubik, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            box-sizing: border-box;
        }
        .wida-mode-opt {
            padding: 6px 8px;
            border-radius: 6px;
            cursor: pointer;
            margin-bottom: 2px;
        }
        .wida-mode-opt:last-child {
            margin-bottom: 0;
        }
        .wida-mode-opt:hover {
            background: #f4f6f8;
        }
        .wida-mode-opt.active {
            background: #e8eaed;
        }
        .wida-mode-opt-title {
            font-size: 11.5px;
            font-weight: 700;
            color: #202124;
            display: flex;
            justify-content: space-between;
        }
        .wida-mode-opt-desc {
            font-size: 10.5px;
            color: #5f6368;
            line-height: 1.3;
            margin-top: 2px;
        }

        /* Fixed-Width Stepper & Date Slot (Never Grows/Shrinks!) */
        .wida-stepper {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            flex: 0 0 auto;
        }
        .wida-icon-btn {
            border: 0;
            background: transparent;
            color: #3c4043;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 10px;
            padding: 0;
            flex: 0 0 20px;
            transition: box-shadow 0.08s, transform 0.08s, background 0.08s;
        }
        .wida-strip .wida-icon-btn {
            width: 17px;
            height: 17px;
            flex: 0 0 17px;
            font-size: 9.5px;
            color: #111111;
        }
        .wida-icon-btn:hover:not(:disabled) {
            background: #e8eaed;
            color: #111111;
        }
        .wida-icon-btn:active:not(:disabled) {
            box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.35);
            transform: translateY(1px);
        }
        .wida-strip .wida-icon-btn:hover:not(:disabled) {
            background: rgba(0, 0, 0, 0.09);
            color: #000000;
        }
        .wida-icon-btn:disabled {
            opacity: 0.32;
            cursor: default;
        }
        .wida-latest-btn {
            background: #e8eaed;
            color: #202124;
            font-weight: 700;
            font-size: 10px;
            width: 22px;
            height: 19px;
            border-radius: 9px;
            flex: 0 0 22px;
        }
        .wida-strip .wida-latest-btn {
            width: 20px;
            height: 16px;
            flex: 0 0 20px;
            font-size: 9px;
            background: rgba(0, 0, 0, 0.07);
            color: #111111;
        }
        .wida-date-slot {
            width: 90px;
            min-width: 90px;
            max-width: 90px;
            flex: 0 0 90px;
            text-align: center;
            font-weight: 700;
            font-size: 12px;
            color: #202124;
            font-variant-numeric: tabular-nums;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .wida-strip .wida-date-slot {
            width: 82px;
            min-width: 82px;
            max-width: 82px;
            flex: 0 0 82px;
            font-size: 11px;
            color: #111111;
        }

        /* Fixed-Width Source Abbrev Slot + Quality & Age Slot */
        .wida-src-slot {
            width: 38px;
            min-width: 38px;
            max-width: 38px;
            flex: 0 0 38px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .wida-strip .wida-src-slot {
            width: 35px;
            min-width: 35px;
            max-width: 35px;
            flex: 0 0 35px;
        }
        .wida-src-badge {
            width: 100%;
            text-align: center;
            padding: 1px 3px;
            border-radius: 5px;
            border: 1px solid #dadce0;
            background: #f1f3f4;
            color: #202124;
            font-size: 9.5px;
            font-weight: 700;
            letter-spacing: 0.1px;
            line-height: 1.35;
            box-sizing: border-box;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .wida-strip .wida-src-badge {
            padding: 0 3px;
            font-size: 9.5px;
            border-radius: 4px;
            border: 1px solid #c4c8cc;
            background: rgba(0, 0, 0, 0.06);
            color: #111111;
        }
        .wida-meta-slot {
            width: 98px;
            min-width: 98px;
            max-width: 98px;
            flex: 0 0 98px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            font-variant-numeric: tabular-nums;
            overflow: hidden;
        }
        .wida-strip .wida-meta-slot {
            width: 86px;
            min-width: 86px;
            max-width: 86px;
            flex: 0 0 86px;
        }
        .wida-pill {
            padding: 1px 5px;
            border-radius: 8px;
            font-size: 10px;
            font-weight: 600;
            line-height: 1.35;
        }
        .wida-strip .wida-pill {
            font-size: 9.5px;
            padding: 0 4px;
        }
        .wida-res-hd { background: #e8eaed; color: #202124; }
        .wida-res-sat { background: #f1f3f4; color: #3c4043; }
        .wida-strip .wida-res-hd,
        .wida-strip .wida-res-sat {
            background: rgba(0, 0, 0, 0.06);
            color: #111111;
        }
        .wida-age-fresh { background: #e6f4ea; color: #137333; }
        .wida-age-moderate { background: #fef7e0; color: #b06000; }
        .wida-age-stale { background: #fce8e6; color: #c5221f; }
        .wida-age-neutral { background: #e8eaed; color: #5f6368; }
        .wida-strip .wida-age-neutral { background: rgba(0, 0, 0, 0.06); color: #111111; }

        /* Fixed-Width Historical Timeline Scrubber */
        .wida-track-wrap {
            position: relative;
            width: 184px;
            flex: 0 0 184px;
            height: 24px;
            display: inline-flex;
            align-items: center;
            cursor: pointer;
            touch-action: none;
        }
        .wida-strip .wida-track-wrap {
            width: 165px;
            flex: 0 0 165px;
            height: 18px;
        }
        .wida-track-bar {
            position: relative;
            width: 100%;
            height: 8px;
            border-radius: 4px;
            background: #e3e7ed;
            margin-bottom: 7px;
        }
        .wida-strip .wida-track-bar {
            height: 6px;
            margin-bottom: 0;
            background: rgba(0, 0, 0, 0.12);
        }
        .wida-dot {
            position: absolute;
            top: 50%;
            transform: translate(-50%, -50%);
            border-radius: 50%;
            pointer-events: none;
        }
        .wida-dot-hd { width: 4.5px; height: 4.5px; background: #202124; }
        .wida-dot-sat { width: 4px; height: 4px; background: #6b7280; opacity: 0.9; }
        .wida-strip .wida-dot-hd { background: #111111; }
        .wida-strip .wida-dot-sat { background: #5f6368; }
        .wida-thumb {
            position: absolute;
            top: 50%;
            transform: translate(-50%, -50%);
            width: 11px;
            height: 11px;
            border-radius: 50%;
            background: #202124;
            border: 1.5px solid #fff;
            box-shadow: 0 1px 3px rgba(0,0,0,0.35);
            pointer-events: none;
        }
        .wida-strip .wida-thumb {
            background: #111111;
        }
        .wida-years {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 0;
            height: 9px;
            pointer-events: none;
        }
        .wida-year-lbl {
            position: absolute;
            transform: translateX(-50%);
            font-size: 8.5px;
            color: #5f6368;
            font-weight: 600;
            line-height: 1;
            font-variant-numeric: tabular-nums;
        }

        /* Compact Fixed Opacity Control */
        .wida-opacity-slot {
            width: 74px;
            flex: 0 0 74px;
            display: inline-flex;
            align-items: center;
            justify-content: space-between;
            gap: 3px;
            background: #f1f3f4;
            padding: 2px 5px;
            border-radius: 9px;
            font-size: 9.5px;
            font-weight: 600;
            color: #3c4043;
            font-variant-numeric: tabular-nums;
            box-sizing: border-box;
        }
        .wida-strip .wida-opacity-slot {
            background: rgba(0,0,0,0.05);
            height: 16px;
            padding: 0 5px;
            color: #111111;
        }
        .wida-opacity-slider {
            flex: 0 0 38px !important;
            width: 38px !important;
            min-width: 0 !important;
            max-width: 38px !important;
            height: 4px !important;
            margin: 0 !important;
            padding: 0 !important;
            cursor: pointer;
            accent-color: #3c4043;
        }

        /* Simple Date-Only Toggle Mode ("Nothing else. Toggle it on/off.") */
        .wida-simple-btn {
            display: inline-flex;
            align-items: center;
            justify-content: flex-start;
            gap: 6px;
            width: 158px;
            min-width: 158px;
            max-width: 158px;
            height: 24px;
            border-radius: 12px;
            border: 1px solid #dadce0;
            background: #ffffff;
            color: #202124;
            font-family: Rubik, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            font-weight: 700;
            font-size: 11.5px;
            line-height: 1;
            font-variant-numeric: tabular-nums;
            cursor: pointer;
            padding: 0 9px;
            margin: 0;
            box-sizing: border-box;
            transition: box-shadow 0.08s, transform 0.08s;
        }
        .wida-simple-src {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 34px;
            min-width: 34px;
            max-width: 34px;
            flex: 0 0 34px;
            height: 15px;
            font-size: 9.5px;
            font-weight: 700;
            line-height: 1;
            padding: 0 3px;
            border-radius: 4px;
            background: rgba(0, 0, 0, 0.07);
            color: inherit;
            box-sizing: border-box;
        }
        .wida-simple-date {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 1 1 auto;
            height: 15px;
            line-height: 1;
            text-align: center;
            white-space: nowrap;
        }
        .wida-simple-btn:active {
            box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.35);
            transform: translateY(1px);
        }
        .wida-strip .wida-simple-btn {
            width: 148px;
            min-width: 148px;
            max-width: 148px;
            height: 19px;
            padding: 0 7px;
            gap: 5px;
            font-size: 11px;
            border-radius: 9.5px;
            border-color: #c4c8cc;
            color: #111111;
        }
        .wida-strip .wida-simple-src {
            width: 32px;
            min-width: 32px;
            max-width: 32px;
            flex: 0 0 32px;
            height: 13px;
            font-size: 9px;
        }
        .wida-strip .wida-simple-date {
            height: 13px;
        }
        .wida-simple-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            flex: 0 0 7px;
            display: block;
            margin: 0;
        }
        .wida-simple-on .wida-simple-dot { background: #137333; }
        .wida-simple-off .wida-simple-dot { background: #9aa0a6; }
        .wida-simple-off { color: #5f6368; border-color: #dadce0; background: #f8f9fa; }
        .wida-strip .wida-simple-off { color: #3c4043; border-color: #c4c8cc; }
    `;

    function ensureGlobalStyles() {
        const existing = document.getElementById('wme-ida-styles');
        if (existing) {
            existing.textContent = GLOBAL_CSS;
        } else {
            document.head.appendChild(el('style', { id: 'wme-ida-styles', textContent: GLOBAL_CSS }));
        }
    }

    // =========================================================================
    // Dragging & Position Persistence for Floating Bar (Full Window + Zero Gap)
    // =========================================================================
    function getMapTopSeamY() {
        const mapEl = document.getElementById('WazeMap') || document.querySelector('.olMapViewport');
        if (!mapEl) return 0;
        const r = mapEl.getBoundingClientRect();
        return r.top > 0 ? Math.round(r.top) : 0;
    }

    function applyFloatingCoords() {
        if (!ui.floatHost) return;
        const vw = window.innerWidth || 1200;
        const vh = window.innerHeight || 800;
        const bw = ui.floatHost.offsetWidth || 620;
        const bh = ui.floatHost.offsetHeight || 34;
        const maxLeft = Math.max(0, vw - bw);
        const maxTop = Math.max(0, vh - bh);

        // One-time migration from legacy #WazeMap-relative coordinates to full-window coordinates
        if (state.floatCoordSpace !== 'window') {
            const mapEl = document.getElementById('WazeMap') || document.querySelector('.olMapViewport');
            const mr = mapEl ? mapEl.getBoundingClientRect() : { left: 0, top: 0 };
            if (typeof state.floatLeftPx === 'number') {
                state.floatLeftPx = Math.round(mr.left + state.floatLeftPx);
            }
            if (typeof state.floatTopPx === 'number') {
                // If previously clamped near the top of #WazeMap (<= 10px), snap flush to the top seam with zero gap
                state.floatTopPx = state.floatTopPx <= 10 ? Math.round(mr.top) : Math.round(mr.top + state.floatTopPx);
            }
            state.floatCoordSpace = 'window';
            saveSettings();
        }

        if (typeof state.floatLeftPx === 'number' || typeof state.floatTopPx === 'number') {
            const rightCol = document.querySelector('#overlay-buttons .overlay-buttons-container.top') || document.querySelector('.overlay-buttons-container.top');
            const rr = rightCol ? rightCol.getBoundingClientRect() : null;
            const defaultX = Math.max(0, Math.round((rr && rr.width ? rr.left - 8 : vw - 56) - bw));
            const defaultY = getMapTopSeamY();
            const rawX = typeof state.floatLeftPx === 'number' ? state.floatLeftPx : defaultX;
            const rawY = typeof state.floatTopPx === 'number' ? state.floatTopPx : defaultY;
            const clampedX = Math.max(0, Math.min(maxLeft, Math.round(rawX)));
            const clampedY = Math.max(0, Math.min(maxTop, Math.round(rawY)));
            ui.floatHost.style.left = `${clampedX}px`;
            ui.floatHost.style.right = 'auto';
            ui.floatHost.style.top = `${clampedY}px`;
        } else {
            const rightCol = document.querySelector('#overlay-buttons .overlay-buttons-container.top') || document.querySelector('.overlay-buttons-container.top');
            const rr = rightCol ? rightCol.getBoundingClientRect() : null;
            const defaultX = Math.max(0, Math.min(maxLeft, Math.round((rr && rr.width ? rr.left - 8 : vw - 56) - bw)));
            const defaultY = Math.max(0, Math.min(maxTop, getMapTopSeamY()));
            ui.floatHost.style.left = `${defaultX}px`;
            ui.floatHost.style.right = 'auto';
            ui.floatHost.style.top = `${defaultY}px`;
        }
    }

    function wireDragHandle(handleEl) {
        handleEl.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || !ui.floatHost) return;
            e.preventDefault();
            e.stopPropagation();

            const hostRect = ui.floatHost.getBoundingClientRect();
            const startX = e.clientX;
            const startY = e.clientY;
            const origLeft = hostRect.left;
            const origTop = hostRect.top;

            handleEl.setPointerCapture(e.pointerId);

            const onMove = (ev) => {
                const maxLeft = Math.max(0, window.innerWidth - ui.floatHost.offsetWidth);
                const maxTop = Math.max(0, window.innerHeight - ui.floatHost.offsetHeight);
                let nextLeft = Math.round(Math.max(0, Math.min(maxLeft, origLeft + (ev.clientX - startX))));
                let nextTop = Math.round(Math.max(0, Math.min(maxTop, origTop + (ev.clientY - startY))));

                // Subtle 3px snap to window top (0) and map top seam (#app-head bottom) so zero map gap shows
                const seamY = getMapTopSeamY();
                if (nextTop <= 3) nextTop = 0;
                else if (seamY > 0 && Math.abs(nextTop - seamY) <= 3) nextTop = seamY;
                if (nextLeft <= 3) nextLeft = 0;

                state.floatLeftPx = nextLeft;
                state.floatTopPx = nextTop;
                state.floatCoordSpace = 'window';
                ui.floatHost.style.left = `${nextLeft}px`;
                ui.floatHost.style.right = 'auto';
                ui.floatHost.style.top = `${nextTop}px`;
            };
            const onUp = (ev) => {
                handleEl.removeEventListener('pointermove', onMove);
                handleEl.removeEventListener('pointerup', onUp);
                try { handleEl.releasePointerCapture(ev.pointerId); } catch (_) {}
                saveSettings();
            };
            handleEl.addEventListener('pointermove', onMove);
            handleEl.addEventListener('pointerup', onUp);
        });
    }

    function computeMaxStripOffset() {
        const footer = ui.stripHost && ui.stripHost.parentElement;
        if (!footer || !ui.stripHost) return 600;
        let rightItemsWidth = 0;
        for (const ch of footer.children) {
            if (ch === ui.stripHost) continue;
            if (getComputedStyle(ch).display === 'none') continue;
            rightItemsWidth += ch.getBoundingClientRect().width + 10;
        }
        return Math.max(0, Math.floor(footer.clientWidth - ui.stripHost.offsetWidth - rightItemsWidth - 16));
    }

    function applyStripOffset() {
        if (!ui.stripHost) return;
        const maxOff = computeMaxStripOffset();
        const clamped = Math.max(0, Math.min(maxOff, Math.round(state.stripOffsetPx || 0)));
        ui.stripHost.style.marginLeft = `${clamped}px`;
    }

    function wireStripDragHandle(handleEl) {
        handleEl.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || !ui.stripHost) return;
            e.preventDefault();
            e.stopPropagation();
            const startX = e.clientX;
            const origOffset = Math.max(0, Math.min(computeMaxStripOffset(), Math.round(state.stripOffsetPx || 0)));
            handleEl.setPointerCapture(e.pointerId);

            const onMove = (ev) => {
                const maxOff = computeMaxStripOffset();
                state.stripOffsetPx = Math.max(0, Math.min(maxOff, Math.round(origOffset + (ev.clientX - startX))));
                ui.stripHost.style.marginLeft = `${state.stripOffsetPx}px`;
            };
            const onUp = (ev) => {
                handleEl.removeEventListener('pointermove', onMove);
                handleEl.removeEventListener('pointerup', onUp);
                try { handleEl.releasePointerCapture(ev.pointerId); } catch (_) {}
                saveSettings();
            };
            handleEl.addEventListener('pointermove', onMove);
            handleEl.addEventListener('pointerup', onUp);
        });
    }

    // =========================================================================
    // Timeline Controls Builder (Shared by Floating Bar & Bottom Footer Strip)
    // =========================================================================
    function stepCapture(delta) {
        if (!state.timeline.length || !isTimelineMode(state.mode) || !isWmeNativeSatelliteVisible()) return;
        const cur = state.selectedIndex >= 0 ? state.selectedIndex : state.timeline.length - 1;
        const next = Math.min(state.timeline.length - 1, Math.max(0, cur + delta));
        const atLatest = next === state.timeline.length - 1 && state.mode === 'newest';
        state.isHistoricalPin = !atLatest;
        state.selectedIndex = next;
        state.pinnedDateIso = atLatest ? null : state.timeline[next].dateIso;
        applyActiveImagerySelection();
    }

    function selectCaptureByIndex(idx) {
        if (idx < 0 || idx >= state.timeline.length || !isTimelineMode(state.mode) || !isWmeNativeSatelliteVisible()) return;
        const atLatest = idx === state.timeline.length - 1 && state.mode === 'newest';
        state.isHistoricalPin = !atLatest;
        state.selectedIndex = idx;
        state.pinnedDateIso = atLatest ? null : state.timeline[idx].dateIso;
        applyActiveImagerySelection();
    }

    function indexToPercent(idx, total) {
        if (total <= 1) return 100;
        return (idx / (total - 1)) * 100;
    }

    function closeOpenDropdown() {
        if (openDropdownCleanup) {
            openDropdownCleanup();
            openDropdownCleanup = null;
        }
    }

    function getDynamicModeEntries() {
        const list = [];
        for (const def of MODE_DEFINITIONS) {
            if (def.requiresExtension && !state.mapOverlaysDetected) continue;
            list.push({ ...def, isActive: state.mode === def.value && !state.isHistoricalPin });
        }

        const insertBeforeOff = (entry) => {
            const offIdx = list.findIndex((d) => d.value === 'off');
            if (offIdx >= 0) list.splice(offIdx, 0, entry);
            else list.push(entry);
        };

        if (state.mode === 'provider-override' && state.overrideProviderId) {
            const prov = registeredProviders.get(state.overrideProviderId);
            if (prov && prov.active) {
                const tag = prov.sourceTag || 'Manual';
                insertBeforeOff({
                    value: 'provider-override',
                    shortLabel: `\uD83D\uDCCC ${tag} Manual`,
                    title: `${prov.name || tag} was toggled ON manually and stays on top until you uncheck it or select another mode here.`,
                    isActive: true
                });
            }
        }

        if (hasValidCustomTileLayer()) {
            const lbl = getCustomTileDisplayLabel();
            insertBeforeOff({
                value: 'custom-url',
                shortLabel: `Custom: ${lbl.slice(0, 10)}`,
                title: `Displays your local Custom Tile URL layer (${lbl}). Shortcut: Alt+X.`,
                isActive: state.mode === 'custom-url'
            });
        }

        for (const ext of scanExternalTileLayers()) {
            insertBeforeOff({
                value: 'external-layer',
                extKey: ext.key,
                shortLabel: `Ext: ${ext.label.slice(0, 11)}`,
                title: `Displays passively detected external script layer "${ext.label}"${ext.dateIso ? ` (URL date ${ext.dateIso})` : ''}. Shortcut: Alt+X.`,
                isActive: state.mode === 'external-layer' && (state.activeExternalKey === ext.key || !state.activeExternalKey)
            });
        }
        return list;
    }

    function buildModeDropdown(isStrip) {
        const wrap = el('div', { className: 'wida-mode-wrap' });
        const entries = getDynamicModeEntries();
        const curDef = entries.find((d) => d.isActive) || entries.find((d) => d.value === state.mode) || entries[0];
        const btnLabel = (state.isHistoricalPin && (state.mode === 'newest' || state.mode === 'sharpest'))
            ? '\u23F1 History Pin'
            : curDef.shortLabel;

        const btn = el('button', {
            type: 'button',
            className: 'wida-mode-btn',
            title: curDef.title
        },
            el('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' }, textContent: btnLabel }),
            el('span', { style: { fontSize: '9px', marginLeft: '3px' }, textContent: '\u25BE' })
        );

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (wrap.dataset.menuOpen === '1') {
                closeOpenDropdown();
                return;
            }
            closeOpenDropdown();

            const rect = btn.getBoundingClientRect();
            const menuW = 285;
            const openUp = isStrip || rect.top > window.innerHeight * 0.55;
            const flipRight = rect.left + menuW > window.innerWidth - 8 && rect.right - menuW >= 8;
            const leftPx = flipRight
                ? Math.round(rect.right - menuW)
                : Math.round(Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - menuW - 8)));

            const menu = el('div', { className: 'wida-mode-menu' });
            menu.style.left = `${leftPx}px`;
            if (openUp) {
                menu.style.bottom = `${Math.max(6, Math.round(window.innerHeight - rect.top + 5))}px`;
                menu.style.top = 'auto';
            } else {
                menu.style.top = `${Math.max(6, Math.round(rect.bottom + 5))}px`;
                menu.style.bottom = 'auto';
            }
            for (const evt of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu']) {
                menu.addEventListener(evt, (ev) => ev.stopPropagation());
            }

            for (const def of getDynamicModeEntries()) {
                const isAct = Boolean(def.isActive);
                const opt = el('div', {
                    className: `wida-mode-opt ${isAct ? 'active' : ''}`,
                    title: def.title,
                    onclick: (ev) => {
                        ev.stopPropagation();
                        closeOpenDropdown();
                        if (def.value !== 'off' && !isWmeNativeSatelliteVisible()) {
                            setWmeSatelliteBaseVisible(true);
                        }
                        state.mode = def.value;
                        if (def.extKey) state.activeExternalKey = def.extKey;
                        state.isHistoricalPin = false;
                        state.pinnedDateIso = null;
                        lastAppliedLayerKey = '';
                        state.selectedIndex = chooseIndexForMode(state.timeline);
                        saveSettings();
                        applyActiveImagerySelection();
                    }
                },
                    el('div', { className: 'wida-mode-opt-title' },
                        el('span', { textContent: def.shortLabel }),
                        isAct ? el('span', { textContent: '\u2713' }) : null
                    ),
                    el('div', { className: 'wida-mode-opt-desc', textContent: def.title })
                );
                menu.appendChild(opt);
            }

            wrap.dataset.menuOpen = '1';
            document.body.appendChild(menu);
            const onDocClick = () => closeOpenDropdown();
            setTimeout(() => document.addEventListener('click', onDocClick, { once: true }), 0);
            openDropdownCleanup = () => {
                delete wrap.dataset.menuOpen;
                menu.remove();
                document.removeEventListener('click', onDocClick);
            };
        });

        wrap.appendChild(btn);
        return wrap;
    }

    function getShortSourceAbbrev(cap, modeVal) {
        if (modeVal === 'pneo') return 'PNEO';
        if (modeVal === 'sentinel-s2') return 'S2';
        if (modeVal === 'provider-override') {
            const prov = registeredProviders.get(state.overrideProviderId);
            return String((prov && prov.sourceTag) || 'AER').slice(0, 4);
        }
        if (modeVal === 'custom-url') return getCustomTileBadgeTag();
        if (modeVal === 'map-overlays') return 'OVLY';
        if (modeVal === 'external-layer') {
            const exts = scanExternalTileLayers();
            const ex = exts.find((x) => x.key === state.activeExternalKey) || exts[0];
            return ex ? ex.shortTag : 'EXT';
        }
        if (modeVal === 'off') return 'GOOG';
        if (!cap) return '...';
        if (cap.providerId === 'wme-google-default' || cap.sourceTag === 'Google') return 'GOOG';
        if (cap.providerId === 'usgs-naip' || cap.sourceTag === 'USGS') return 'USGS';
        if (cap.providerId === 'copernicus-s2' || cap.sourceTag === 'S2') return 'S2';
        if (cap.providerId === 'custom-tile-url') return getCustomTileBadgeTag();
        return String(cap.sourceTag || 'AER').slice(0, 4);
    }

    // Master on/off: off = default WME imagery only, on = whatever was showing before
    function buildPowerButton() {
        const nativeOn = isWmeNativeSatelliteVisible();
        const isOn = nativeOn && getEffectiveMode() !== 'off';
        const btn = el('button', {
            type: 'button',
            className: `wida-power-btn ${isOn ? 'wida-power-on' : 'wida-power-off'}`,
            title: isOn
                ? 'Imagery ON. Click to show default Waze imagery'
                : 'Imagery OFF. Click to turn updated imagery back on',
            onclick: (ev) => {
                ev.stopPropagation();
                closeOpenDropdown();
                if (isOn) {
                    saveSettings(); // records lastOnMode
                    if (state.displayStyle === 'simple-toggle') state.simpleToggleActive = false;
                    else state.mode = 'off';
                } else {
                    if (!nativeOn) setWmeSatelliteBaseVisible(true);
                    state.simpleToggleActive = true;
                    if (state.mode === 'off') {
                        let back = state.lastOnMode || 'newest';
                        if (back === 'custom-url' && !hasValidCustomTileLayer()) back = 'newest';
                        if (back === 'external-layer' && !scanExternalTileLayers().length) back = 'newest';
                        state.mode = back;
                    }
                }
                lastAppliedLayerKey = '';
                state.selectedIndex = chooseIndexForMode(state.timeline);
                saveSettings();
                applyActiveImagerySelection();
            }
        });
        btn.setAttribute('aria-pressed', String(isOn));
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 3v9"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>';
        return btn;
    }

    function buildBarContents(isStrip) {
        const frag = document.createDocumentFragment();
        const activeCap = (state.selectedIndex >= 0 && state.selectedIndex < state.timeline.length)
            ? state.timeline[state.selectedIndex]
            : null;

        // 1. Simple Date-Only Toggle Mode ("Always go with the latest and just show the date. Nothing else. Toggle it on/off.")
        if (state.displayStyle === 'simple-toggle') {
            if (isStrip) {
                const stripGrip = el('span', {
                    className: 'wida-strip-grip',
                    title: 'Drag left or right along bottom strip (double-click to reset)',
                    textContent: '\u22EE\u22EE',
                    ondblclick: () => { state.stripOffsetPx = 0; saveSettings(); applyStripOffset(); }
                });
                wireStripDragHandle(stripGrip);
                frag.appendChild(stripGrip);
            } else {
                const grip = el('span', { className: 'wida-drag-grip', title: 'Drag to move anywhere on window', textContent: '\u22EE' });
                wireDragHandle(grip);
                frag.appendChild(grip);
            }
            const newestCap = state.timeline.length ? state.timeline[state.timeline.length - 1] : null;
            const curGridKey = state.lastCenter ? `${state.lastCenter.lat.toFixed(2)},${state.lastCenter.lon.toFixed(2)}` : '';
            const googleDefaultCap = curGridKey ? googleCaptureCache.get(curGridKey) : null;
            const effSimple = getEffectiveMode();
            const overrideProv = effSimple === 'provider-override' ? registeredProviders.get(state.overrideProviderId) : null;
            const nativeMutedSimple = !isWmeNativeSatelliteVisible();
            const simpleIsOn = state.simpleToggleActive && !nativeMutedSimple;
            const simpleSrc = simpleIsOn
                ? (overrideProv ? String(overrideProv.sourceTag || 'AER').slice(0, 4) : getShortSourceAbbrev(newestCap, 'newest'))
                : 'GOOG';
            const dateStr = nativeMutedSimple
                ? 'WME Off (I)'
                : (simpleIsOn
                    ? (overrideProv && overrideProv.activeDateIso
                        ? formatFixedPlainDate(overrideProv.activeDateIso)
                        : (newestCap ? formatFixedPlainDate(newestCap.dateIso) : (state.loading ? 'Loading...' : 'No Date')))
                    : (googleDefaultCap ? formatFixedPlainDate(googleDefaultCap.dateIso) : 'WME Default'));
            const toggleBtn = el('button', {
                type: 'button',
                className: `wida-simple-btn ${simpleIsOn ? 'wida-simple-on' : 'wida-simple-off'}`,
                title: nativeMutedSimple
                    ? 'WME Satellite Imagery is OFF (press I in WME or click here to turn ON Latest)'
                    : (simpleIsOn
                        ? `Updated Imagery ON: ${newestCap ? `${newestCap.dateIso} (${newestCap.sourceLabel})` : 'Latest'} \u2014 Click to switch to Default Waze Imagery`
                        : `Updated Imagery OFF (showing Default Waze Imagery${googleDefaultCap ? `: ${googleDefaultCap.dateIso}` : ''}) \u2014 Click to turn ON Latest`),
                onclick: () => {
                    if (nativeMutedSimple) {
                        setWmeSatelliteBaseVisible(true);
                        state.simpleToggleActive = true;
                    } else {
                        state.simpleToggleActive = !state.simpleToggleActive;
                    }
                    if (!state.simpleToggleActive && state.mode === 'provider-override') {
                        state.mode = 'off';
                        state.overrideProviderId = '';
                    }
                    state.isHistoricalPin = false;
                    state.pinnedDateIso = null;
                    lastAppliedLayerKey = '';
                    state.selectedIndex = chooseIndexForMode(state.timeline);
                    saveSettings();
                    applyActiveImagerySelection();
                }
            },
                el('span', { className: 'wida-simple-dot' }),
                el('span', { className: 'wida-simple-src', textContent: simpleSrc }),
                el('span', { className: 'wida-simple-date', textContent: dateStr })
            );
            frag.appendChild(buildPowerButton()); // right of the drag handle
            frag.appendChild(toggleBtn);
            return frag;
        }

        // 2. Standard Floating / Strip Controls (Full or Compact)
        if (isStrip) {
            const stripGrip = el('span', {
                className: 'wida-strip-grip',
                title: 'Drag left or right along bottom strip (double-click to reset)',
                textContent: '\u22EE\u22EE',
                ondblclick: () => { state.stripOffsetPx = 0; saveSettings(); applyStripOffset(); }
            });
            wireStripDragHandle(stripGrip);
            frag.appendChild(stripGrip);
        } else {
            const grip = el('span', { className: 'wida-drag-grip', title: 'Drag to move anywhere on window', textContent: '\u22EE' });
            wireDragHandle(grip);
            frag.appendChild(grip);
        }

        frag.appendChild(buildPowerButton()); // right of the drag handle
        frag.appendChild(buildModeDropdown(isStrip));

        // Compute fixed-width date + meta badge contents
        let headline = 'Loading...';
        let resText = '';
        let resCls = 'wida-res-sat';
        let age = { short: '--', full: '', tier: 'neutral' };
        let detailTip = '';

        const curGridKey = state.lastCenter ? `${state.lastCenter.lat.toFixed(2)},${state.lastCenter.lon.toFixed(2)}` : '';
        const googleDefaultCap = curGridKey ? googleCaptureCache.get(curGridKey) : null;

        const nativeMuted = !isWmeNativeSatelliteVisible();

        if (nativeMuted) {
            headline = 'WME Off (I)';
            resText = 'Off';
            age = { short: 'Muted', full: 'WME Satellite Imagery is turned off (press I in WME or choose a mode to show)', tier: 'neutral' };
            detailTip = 'WME Satellite Imagery is turned off \u2014 all imagery overlays are hidden until you press I or select an active mode.';
        } else if (state.mode === 'off') {
            if (googleDefaultCap) {
                headline = formatFixedPlainDate(googleDefaultCap.dateIso);
                resText = 'WME';
                age = formatCompactAge(googleDefaultCap.dateIso);
                detailTip = `Updated overlays OFF \u2014 showing Default Waze Google Satellite (${googleDefaultCap.dateIso}, ${age.full})`;
            } else {
                headline = 'WME Default';
                age = { short: 'Base', full: 'Updated overlays OFF \u2014 showing Default Waze Satellite', tier: 'neutral' };
            }
        } else if (state.mode === 'pneo') {
            headline = 'WME PNEO';
            age = { short: 'Undated', full: 'Waze-licensed Earth Engine mosaic (capture date unexposed)', tier: 'neutral' };
        } else if (state.mode === 'sentinel-s2') {
            const s2List = curGridKey ? (sentinel2Cache.get(curGridKey) || []) : [];
            const latestS2 = s2List.length ? s2List[s2List.length - 1] : null;
            if (latestS2) {
                headline = formatFixedPlainDate(latestS2.dateIso);
                resText = '10m';
                age = formatCompactAge(latestS2.dateIso);
                detailTip = `${latestS2.dateIso} \u00B7 ${latestS2.sourceLabel} (${age.full})`;
            } else {
                headline = state.loading ? 'Loading...' : 'Copernicus';
                resText = '10m';
                age = { short: 'Weekly', full: 'Copernicus Sentinel-2 10m open legal imagery', tier: 'fresh' };
            }
        } else if (state.mode === 'provider-override') {
            const prov = registeredProviders.get(state.overrideProviderId);
            if (prov && prov.activeDateIso) {
                headline = formatFixedPlainDate(prov.activeDateIso);
                resText = formatResShort(prov.resolutionM);
                resCls = (prov.resolutionM && prov.resolutionM <= 0.12) ? 'wida-res-hd' : 'wida-res-sat';
                age = formatCompactAge(prov.activeDateIso);
                detailTip = `${prov.name || prov.sourceTag} manually toggled ON \u00B7 ${prov.activeDateIso} (${age.full})`;
            } else {
                headline = prov ? String(prov.name || prov.sourceTag || 'Manual').slice(0, 12) : 'Manual';
                resText = prov ? formatResShort(prov.resolutionM) : '';
                age = { short: 'Pinned', full: 'Manually toggled ON', tier: 'fresh' };
            }
        } else if (state.mode === 'custom-url') {
            const lbl = getCustomTileDisplayLabel();
            if (state.customTileDateIso) {
                headline = formatFixedPlainDate(state.customTileDateIso);
                resText = 'Cust';
                age = formatCompactAge(state.customTileDateIso);
                detailTip = `${state.customTileDateIso} \u00B7 ${lbl} (Custom Tile URL, ${age.full})`;
            } else {
                headline = lbl.slice(0, 12);
                resText = 'URL';
                age = { short: 'Local', full: `${lbl} (Custom Tile URL)`, tier: 'neutral' };
                detailTip = `${lbl} \u2014 Custom Tile URL active`;
            }
        } else if (state.mode === 'external-layer') {
            const exts = scanExternalTileLayers();
            const ext = exts.find((x) => x.key === state.activeExternalKey) || exts[0] || null;
            if (ext && ext.dateIso) {
                headline = formatFixedPlainDate(ext.dateIso);
                resText = 'Ext';
                age = formatCompactAge(ext.dateIso);
                detailTip = `${ext.label} \u00B7 URL date ${ext.dateIso} (${age.full})`;
            } else if (ext) {
                headline = ext.label.slice(0, 12);
                resText = 'Ext';
                age = { short: 'Active', full: `External script layer: ${ext.label}`, tier: 'neutral' };
                detailTip = `External script layer active: ${ext.label}`;
            } else {
                headline = 'External';
            }
        } else if (state.mode === 'map-overlays') {
            headline = 'Overlays';
            age = { short: 'Active', full: 'Map Overlays extension layer active', tier: 'neutral' };
        } else if (activeCap) {
            headline = formatFixedPlainDate(activeCap.dateIso);
            resText = formatResShort(activeCap.resolutionM);
            resCls = (activeCap.resolutionM && activeCap.resolutionM <= 0.12) ? 'wida-res-hd' : 'wida-res-sat';
            age = formatCompactAge(activeCap.dateIso);
            detailTip = `${activeCap.dateIso} \u00B7 ${activeCap.sourceLabel || ''} (${age.full})`;
        } else if (!state.loading) {
            headline = 'No Dates';
        }

        const timelineInteractive = isTimelineMode(state.mode) && !nativeMuted;
        const canPrev = timelineInteractive && state.timeline.length > 1 && state.selectedIndex > 0;
        const canNext = timelineInteractive && state.timeline.length > 1 && state.selectedIndex < state.timeline.length - 1;
        const atLatestAuto = !nativeMuted && !state.isHistoricalPin && state.mode === 'newest';

        const stepper = el('div', { className: 'wida-stepper' },
            el('button', {
                type: 'button',
                className: 'wida-icon-btn',
                textContent: '\u25C0',
                disabled: !canPrev,
                title: timelineInteractive ? 'Step to older capture ([)' : 'Timeline stepping disabled while Imagery Off',
                onclick: () => stepCapture(-1)
            }),
            el('span', { className: 'wida-date-slot', textContent: headline, title: detailTip || headline }),
            el('button', {
                type: 'button',
                className: 'wida-icon-btn',
                textContent: '\u25B6',
                disabled: !canNext,
                title: timelineInteractive ? 'Step to newer capture (])' : 'Timeline stepping disabled while Imagery Off',
                onclick: () => stepCapture(1)
            }),
            el('button', {
                type: 'button',
                className: 'wida-icon-btn wida-latest-btn',
                textContent: '>|',
                disabled: !state.timeline.length || atLatestAuto,
                title: 'Jump back to Auto: Newest capture',
                onclick: () => {
                    if (!isWmeNativeSatelliteVisible()) setWmeSatelliteBaseVisible(true);
                    state.mode = 'newest';
                    state.isHistoricalPin = false;
                    state.pinnedDateIso = null;
                    lastAppliedLayerKey = '';
                    state.selectedIndex = chooseIndexForMode(state.timeline);
                    saveSettings();
                    applyActiveImagerySelection();
                }
            })
        );
        frag.appendChild(stepper);

        const srcAbbrev = getShortSourceAbbrev(activeCap, state.mode);
        const srcSlot = el('div', {
            className: 'wida-src-slot',
            title: detailTip || `Active imagery source: ${srcAbbrev}`
        }, el('span', { className: 'wida-src-badge', textContent: srcAbbrev }));
        frag.appendChild(srcSlot);

        const metaSlot = el('div', { className: 'wida-meta-slot', title: detailTip },
            resText ? el('span', { className: `wida-pill ${resCls}`, textContent: resText }) : null,
            age.short ? el('span', { className: `wida-pill wida-age-${age.tier}`, textContent: age.short }) : null
        );
        frag.appendChild(metaSlot);

        // Full Timeline Scrubber Track (shown when displayStyle === 'full')
        if (state.displayStyle === 'full') {
            const trackBar = el('div', { className: 'wida-track-bar' });
            const yearsRow = isStrip ? null : el('div', { className: 'wida-years' });
            const n = state.timeline.length;

            if (n > 0) {
                let lastYr = '';
                let lastPct = -25;
                state.timeline.forEach((cap, idx) => {
                    const pct = indexToPercent(idx, n);
                    const isHd = cap.resolutionM && cap.resolutionM <= 0.12;
                    trackBar.appendChild(el('span', {
                        className: `wida-dot ${isHd ? 'wida-dot-hd' : 'wida-dot-sat'}`,
                        style: { left: `${pct}%` }
                    }));

                    if (yearsRow) {
                        const yr = cap.dateIso.slice(0, 4);
                        if (yr !== lastYr && (pct - lastPct >= 20 || idx === n - 1)) {
                            if (idx === n - 1 && pct - lastPct < 14 && yearsRow.lastChild) {
                                yearsRow.lastChild.remove();
                            }
                            yearsRow.appendChild(el('span', {
                                className: 'wida-year-lbl',
                                textContent: yr,
                                style: { left: `${Math.min(95, Math.max(5, pct))}%` }
                            }));
                            lastYr = yr;
                            lastPct = pct;
                        }
                    }
                });

                if ((state.mode === 'newest' || state.mode === 'sharpest') && state.selectedIndex >= 0) {
                    trackBar.appendChild(el('span', {
                        className: 'wida-thumb',
                        style: { left: `${indexToPercent(state.selectedIndex, n)}%` }
                    }));
                }
            }

            const trackWrap = el('div', {
                className: 'wida-track-wrap',
                style: timelineInteractive ? undefined : { opacity: '0.4', pointerEvents: 'none' },
                title: !timelineInteractive
                    ? 'Imagery Off \u2014 select a mode or click >| to scrub historical dates'
                    : (n ? `${n} dated captures (dark dot = 7cm Aerial, grey dot = 30-50cm Satellite) \u2014 drag or click to scrub across dates` : 'Loading timeline...')
            }, trackBar, yearsRow);

            if (n > 0 && timelineInteractive) {
                const scrubAt = (clientX) => {
                    const rect = trackBar.getBoundingClientRect();
                    if (!rect.width) return;
                    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
                    const idx = Math.round(ratio * (n - 1));
                    if (idx !== state.selectedIndex || !state.isHistoricalPin) {
                        selectCaptureByIndex(idx);
                    }
                };
                trackWrap.addEventListener('pointerdown', (e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    trackWrap.setPointerCapture(e.pointerId);
                    scrubAt(e.clientX);
                    const onMove = (ev) => scrubAt(ev.clientX);
                    const onUp = (ev) => {
                        trackWrap.removeEventListener('pointermove', onMove);
                        trackWrap.removeEventListener('pointerup', onUp);
                        try { trackWrap.releasePointerCapture(ev.pointerId); } catch (_) {}
                    };
                    trackWrap.addEventListener('pointermove', onMove);
                    trackWrap.addEventListener('pointerup', onUp);
                });
            }

            frag.appendChild(trackWrap);

            // Fixed-width Opacity control
            const pctText = el('span', { textContent: `${Math.round(state.opacity * 100)}%` });
            const opInput = el('input', {
                type: 'range',
                className: 'wida-opacity-slider',
                min: '15',
                max: '100',
                step: '5',
                value: String(Math.round(state.opacity * 100)),
                title: 'Adjust active imagery opacity over WME roads'
            });
            opInput.addEventListener('input', () => {
                state.opacity = Math.min(1, Math.max(0.15, Number(opInput.value) / 100));
                pctText.textContent = `${Math.round(state.opacity * 100)}%`;
                saveSettings();
                if (usgsOlLayer && usgsOlLayer.getVisibility()) usgsOlLayer.setOpacity(state.opacity);
                if (s2OlLayer && s2OlLayer.getVisibility()) s2OlLayer.setOpacity(state.opacity);
                if (customOlLayer && customOlLayer.getVisibility()) customOlLayer.setOpacity(state.opacity);
                if (state.mode === 'external-layer') {
                    for (const ext of scanExternalTileLayers()) {
                        if (ext.visible && typeof ext.layer.setOpacity === 'function') ext.layer.setOpacity(state.opacity);
                    }
                }
                const cap = state.timeline[state.selectedIndex];
                if (cap && cap.providerId !== 'usgs-naip' && cap.providerId !== 'copernicus-s2') {
                    emitBus('wme-ida:set-opacity', { providerId: cap.providerId, opacity: state.opacity });
                }
            });
            frag.appendChild(el('div', { className: 'wida-opacity-slot', title: 'Imagery layer opacity' }, opInput, pctText));
        }

        // Floating-only size/dock controls (Compact toggle + Minimize to Right-Side Historical Imagery Button)
        if (!isStrip) {
            const toggleSizeBtn = el('button', {
                type: 'button',
                className: 'wida-icon-btn',
                textContent: state.displayStyle === 'compact' ? '\u25C2\u25B8' : '\u2013',
                title: state.displayStyle === 'compact' ? 'Expand full timeline slider' : 'Switch to compact date & quality view',
                onclick: () => {
                    state.displayStyle = state.displayStyle === 'compact' ? 'full' : 'compact';
                    saveSettings();
                    renderAllUi();
                }
            });
            const dockRightBtn = el('button', {
                type: 'button',
                className: 'wida-icon-btn',
                title: 'Minimize to an icon in the stack of buttons on the right of the map',
                onclick: () => {
                    state.dockedRight = true;
                    saveSettings();
                    renderAllUi();
                }
            });
            dockRightBtn.appendChild(createHistoricalImagerySvg(14));
            frag.append(toggleSizeBtn, dockRightBtn);
        }

        return frag;
    }

    function mountHosts() {
        ensureGlobalStyles();

        if (!ui.floatHost || ui.floatHost.parentElement !== document.body) {
            const legacyHost = document.getElementById('wme-ida-host');
            if (legacyHost) legacyHost.remove();

            if (!ui.floatHost) {
                ui.floatHost = el('div', { id: 'wme-ida-float-host' });
                for (const evt of ['mousedown', 'dblclick', 'wheel', 'contextmenu']) {
                    ui.floatHost.addEventListener(evt, (e) => e.stopPropagation());
                }
            }
            document.body.appendChild(ui.floatHost);
        }

        const footer = document.querySelector('.wz-map-ol-footer');
        if (footer && (!ui.stripHost || !footer.contains(ui.stripHost))) {
            ui.stripHost = el('div', { id: 'wida-strip-host', className: 'wida-strip' });
            for (const evt of ['mousedown', 'dblclick', 'wheel', 'contextmenu']) {
                ui.stripHost.addEventListener(evt, (e) => e.stopPropagation());
            }
            footer.insertBefore(ui.stripHost, footer.firstChild);
        }
    }

    function renderBar() {
        closeOpenDropdown();
        mountHosts();
        syncFooterAndRightDock();

        const showFloat = state.barVisible && state.placement === 'floating' && !state.dockedRight;
        const showStrip = state.barVisible && state.placement === 'footer-strip';

        if (ui.floatHost) {
            ui.floatHost.style.display = showFloat ? 'block' : 'none';
            if (showFloat) {
                ui.floatHost.textContent = '';
                const card = el('div', { className: 'wida-float-card' }, buildBarContents(false));
                ui.floatHost.appendChild(card);
                applyFloatingCoords();
            }
        }

        if (ui.stripHost) {
            ui.stripHost.style.display = showStrip ? 'inline-flex' : 'none';
            if (showStrip) {
                ui.stripHost.textContent = '';
                ui.stripHost.appendChild(buildBarContents(true));
                applyStripOffset();
            }
        }
    }

    // =========================================================================
    // Script Options Panel (Uses Historical Imagery Icon on Script Button!)
    // =========================================================================
    function syncSidebarOptionsForm() {
        if (!sideUi.placementSel) return;
        sideUi.barToggle.checked = state.barVisible;
        sideUi.placementSel.value = state.placement;
        sideUi.styleSel.value = state.displayStyle;
        sideUi.cleanFooterCb.checked = state.cleanFooterClutter;
        sideUi.collapseEeToggle.checked = state.collapseWmeAdditionalImagery;
        sideUi.usgsToggle.checked = state.includeUsgsNaip;
        sideUi.s2Toggle.checked = state.includeSentinel2;
        sideUi.s2TimelineToggle.checked = state.includeSentinelOnTimeline;
        if (sideUi.passiveExtToggle) sideUi.passiveExtToggle.checked = state.passiveExternalLayers;
        if (sideUi.customEnableToggle) sideUi.customEnableToggle.checked = state.customTileEnabled;
        if (sideUi.settingsDrawer) {
            sideUi.settingsDrawer.style.display = state.sidebarSettingsOpen ? 'block' : 'none';
        }
        if (sideUi.gearBtn) {
            sideUi.gearBtn.style.background = state.sidebarSettingsOpen ? '#e8f0fe' : '#ffffff';
            sideUi.gearBtn.style.color = state.sidebarSettingsOpen ? '#174ea6' : '#3c4043';
            sideUi.gearBtn.style.borderColor = state.sidebarSettingsOpen ? '#1a73e8' : '#dadce0';
        }
        if (sideUi.extDetectedStatus) {
            const exts = scanExternalTileLayers();
            sideUi.extDetectedStatus.textContent = !state.passiveExternalLayers
                ? 'Passive detection turned off.'
                : (exts.length
                    ? `Detected (${exts.length}): ${exts.map((x) => x.label).join(', ')}`
                    : 'No external basemap script layer detected yet.');
        }
    }

    function getCaptureSourceBadge(c) {
        const tag = c.sourceTag || (c.providerId === 'usgs-naip' ? 'USGS' : (c.providerId === 'copernicus-s2' ? 'S2' : 'Aerial'));
        if (tag === 'USGS') return { text: 'USGS', bg: '#e6f4ea', fg: '#137333' };
        if (tag === 'S2') return { text: 'S2', bg: '#e0e7ff', fg: '#1e3a8a' };
        if (tag === 'PNEO') return { text: 'PNEO', bg: '#fff3e0', fg: '#b06000' };
        if (tag === 'Google') return { text: 'Google', bg: '#f1f3f4', fg: '#3c4043' };
        return { text: tag, bg: '#e8f0fe', fg: '#174ea6' };
    }

    function makeSourcePillEl(badge) {
        return el('span', {
            style: {
                display: 'inline-block',
                minWidth: '42px',
                textAlign: 'center',
                padding: '1px 6px',
                borderRadius: '8px',
                fontSize: '10px',
                fontWeight: '700',
                background: badge.bg,
                color: badge.fg,
                flexShrink: '0'
            },
            textContent: badge.text
        });
    }

    function renderSidebarTable() {
        if (!sideUi.listWrap || !sideUi.sourceSummaryWrap) return;
        sideUi.sourceSummaryWrap.textContent = '';
        sideUi.listWrap.textContent = '';

        const effMode = getEffectiveMode();
        const activeCap = ( (effMode === 'newest' || effMode === 'sharpest') && state.selectedIndex >= 0 )
            ? state.timeline[state.selectedIndex]
            : null;

        // 1. Latest by Source Summary Card (USGS / S2 / PNEO / Google)
        const latestByTag = new Map();
        for (const c of state.timeline) {
            const b = getCaptureSourceBadge(c);
            const prev = latestByTag.get(b.text);
            if (!prev || c.timestampMs >= prev.timestampMs) {
                latestByTag.set(b.text, c);
            }
        }

        const addSummaryRow = (badgeObj, rightNodeOrText, isActive, tip, onClickFn, extraBtn) => {
            const rightWrap = el('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#5f6368', fontSize: '10.5px' } });
            if (typeof rightNodeOrText === 'string') rightWrap.textContent = rightNodeOrText;
            else if (rightNodeOrText) rightWrap.appendChild(rightNodeOrText);
            if (extraBtn) rightWrap.appendChild(extraBtn);

            const row = el('div', {
                style: {
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '4px 7px',
                    marginBottom: '3px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    background: isActive ? '#e8f0fe' : '#f8f9fa',
                    border: isActive ? '1px solid #1a73e8' : '1px solid #eceff1',
                    fontSize: '11px',
                    fontVariantNumeric: 'tabular-nums'
                },
                title: tip || '',
                onclick: onClickFn
            }, makeSourcePillEl(badgeObj), rightWrap);
            sideUi.sourceSummaryWrap.appendChild(row);
        };

        const makeMiniGeBtn = () => el('button', {
            type: 'button',
            title: 'Open Google Earth Historical Imagery at map center',
            style: { border: '0', background: 'transparent', padding: '0 2px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' },
            onclick: (e) => {
                e.stopPropagation();
                openGoogleEarthHistorical();
            }
        }, createGoogleEarthLogoSvg(13));

        const makeMiniCopBtn = () => el('button', {
            type: 'button',
            title: 'Open Copernicus Browser cloud-free Mosaic at map center',
            style: { border: '0', background: 'transparent', padding: '0 2px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' },
            onclick: (e) => {
                e.stopPropagation();
                openCopernicusBrowser();
            }
        }, createCopernicusSvg(13));

        // Include latest Copernicus S2 in summary even when kept off the sub-meter auto timeline
        const curGridKey = state.lastCenter ? `${state.lastCenter.lat.toFixed(2)},${state.lastCenter.lon.toFixed(2)}` : '';
        const s2Cached = (state.includeSentinel2 && curGridKey) ? (sentinel2Cache.get(curGridKey) || []) : [];
        if (s2Cached.length && !latestByTag.has('S2')) {
            latestByTag.set('S2', s2Cached[s2Cached.length - 1]);
        }

        // Dated sources present at this location (sorted newest first)
        const datedSummaryCaps = Array.from(latestByTag.values()).sort((a, b) => b.timestampMs - a.timestampMs);
        for (const cap of datedSummaryCaps) {
            const b = getCaptureSourceBadge(cap);
            const age = formatCompactAge(cap.dateIso);
            const isAct = (effMode === 'off' && b.text === 'Google') ||
                (effMode === 'sentinel-s2' && b.text === 'S2') ||
                (activeCap && activeCap.id === cap.id);
            const idxInTimeline = state.timeline.indexOf(cap);
            addSummaryRow(
                b,
                `${formatFixedPlainDate(cap.dateIso)} \u00B7 ${formatResShort(cap.resolutionM)} (${age.short})`,
                isAct,
                `Click to view ${b.text} (${cap.sourceLabel})`,
                () => {
                    if (!isWmeNativeSatelliteVisible()) setWmeSatelliteBaseVisible(true);
                    if (b.text === 'Google' || cap.providerId === 'wme-google-default') {
                        if (state.displayStyle === 'simple-toggle') {
                            state.simpleToggleActive = false;
                        } else {
                            state.mode = 'off';
                        }
                        state.isHistoricalPin = false;
                        state.pinnedDateIso = null;
                        lastAppliedLayerKey = '';
                        saveSettings();
                        applyActiveImagerySelection();
                    } else if (idxInTimeline >= 0) {
                        if (state.displayStyle === 'simple-toggle') state.displayStyle = 'full';
                        if (!isTimelineMode(state.mode)) state.mode = 'newest';
                        lastAppliedLayerKey = '';
                        saveSettings();
                        selectCaptureByIndex(idxInTimeline);
                    } else if (b.text === 'S2') {
                        if (state.displayStyle === 'simple-toggle') state.displayStyle = 'full';
                        state.mode = 'sentinel-s2';
                        state.isHistoricalPin = false;
                        lastAppliedLayerKey = '';
                        saveSettings();
                        applyActiveImagerySelection();
                    }
                },
                b.text === 'Google' ? makeMiniGeBtn() : (b.text === 'S2' ? makeMiniCopBtn() : null)
            );
        }

        // Passively detected external basemap layers + undated Custom Tile URL rows
        for (const ext of scanExternalTileLayers()) {
            const isExtAct = effMode === 'external-layer' && (state.activeExternalKey === ext.key || !state.activeExternalKey);
            const rightTxt = ext.dateIso
                ? `${formatFixedPlainDate(ext.dateIso)} \u00B7 External script`
                : `${ext.label} (External script)`;
            addSummaryRow(
                { text: ext.shortTag, bg: '#ede7f6', fg: '#4527a0' },
                rightTxt,
                isExtAct,
                `Click to view external script layer: ${ext.label} (Alt+X)`,
                () => {
                    if (state.displayStyle === 'simple-toggle') state.displayStyle = 'full';
                    state.mode = 'external-layer';
                    state.activeExternalKey = ext.key;
                    state.isHistoricalPin = false;
                    saveSettings();
                    applyActiveImagerySelection();
                }
            );
        }

        if (hasValidCustomTileLayer() && !getCustomDatedCapture()) {
            addSummaryRow(
                { text: getCustomTileBadgeTag(), bg: '#e0f2f1', fg: '#00695c' },
                `${getCustomTileDisplayLabel()} (Custom URL)`,
                effMode === 'custom-url',
                `Click to view your Custom Tile URL layer (Alt+X)`,
                () => {
                    if (state.displayStyle === 'simple-toggle') state.displayStyle = 'full';
                    state.mode = 'custom-url';
                    state.isHistoricalPin = false;
                    saveSettings();
                    applyActiveImagerySelection();
                }
            );
        }

        // PNEO row
        addSummaryRow(
            getCaptureSourceBadge({ sourceTag: 'PNEO' }),
            'Date unexposed (Airbus/Maxar)',
            effMode === 'pneo',
            'Click to switch to WME Additional Imagery (PNEO)',
            () => {
                if (state.displayStyle === 'simple-toggle') state.displayStyle = 'full';
                state.mode = 'pneo';
                state.isHistoricalPin = false;
                saveSettings();
                applyActiveImagerySelection();
            }
        );

        // Fallback Google Satellite row only if Keyhole metadata has not loaded yet
        if (!latestByTag.has('Google')) {
            addSummaryRow(
                getCaptureSourceBadge({ sourceTag: 'Google' }),
                state.loading ? 'Checking date...' : 'Default WME Satellite',
                effMode === 'off',
                'Click to switch to Default Waze Google Satellite',
                () => {
                    if (state.displayStyle === 'simple-toggle') state.displayStyle = 'full';
                    state.mode = 'off';
                    state.isHistoricalPin = false;
                    saveSettings();
                    applyActiveImagerySelection();
                },
                makeMiniGeBtn()
            );
        }

        // 2. Full Chronological Historical Captures List with Source Pills
        if (!state.timeline.length) {
            sideUi.listWrap.appendChild(el('div', {
                style: { color: '#5f6368', fontSize: '11px', padding: '6px 0' },
                textContent: state.loading ? 'Querying imagery dates at map center...' : 'No dated captures loaded yet.'
            }));
            return;
        }

        for (let i = state.timeline.length - 1; i >= 0; i--) {
            const c = state.timeline[i];
            const isSelected = (effMode === 'newest' || effMode === 'sharpest') && i === state.selectedIndex;
            const age = formatCompactAge(c.dateIso);
            const badge = getCaptureSourceBadge(c);

            const leftGroup = el('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
                makeSourcePillEl(badge),
                el('span', { style: { fontWeight: isSelected ? '700' : '600', color: isSelected ? '#174ea6' : '#202124' }, textContent: formatFixedPlainDate(c.dateIso) })
            );

            const row = el('div', {
                style: {
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '4px 7px',
                    marginBottom: '3px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    background: isSelected ? '#e8f0fe' : '#f8f9fa',
                    border: isSelected ? '1px solid #1a73e8' : '1px solid #eceff1',
                    fontSize: '11px',
                    fontVariantNumeric: 'tabular-nums'
                },
                title: c.sourceLabel || '',
                onclick: () => {
                    if (!isWmeNativeSatelliteVisible()) setWmeSatelliteBaseVisible(true);
                    if (state.displayStyle === 'simple-toggle') {
                        state.displayStyle = 'full';
                    }
                    if (!isTimelineMode(state.mode)) {
                        state.mode = 'newest';
                    }
                    lastAppliedLayerKey = '';
                    saveSettings();
                    selectCaptureByIndex(i);
                }
            },
                leftGroup,
                el('span', { style: { color: '#5f6368', fontSize: '10.5px' }, textContent: `${formatResShort(c.resolutionM)} \u00B7 ${age.short}` })
            );
            sideUi.listWrap.appendChild(row);
        }
    }

    function renderAllUi() {
        renderBar();
        syncSidebarOptionsForm();
        renderSidebarTable();
    }

    async function buildSidebarTab() {
        const { tabLabel, tabPane } = await sdk.Sidebar.registerScriptTab();
        // Icon-only script button using the Historical Imagery globe+arrow icon (auto-sorted into icon row by Script Button Assist)
        tabLabel.textContent = '';
        tabLabel.style.display = 'inline-flex';
        tabLabel.style.alignItems = 'center';
        tabLabel.style.justifyContent = 'center';
        tabLabel.appendChild(createHistoricalImagerySvg(16));
        tabLabel.title = `${SCRIPT_NAME} v${SCRIPT_VERSION}`;

        sideUi.barToggle = el('input', { type: 'checkbox' });
        sideUi.placementSel = el('select', {
            style: { width: '100%', padding: '5px 6px', borderRadius: '6px', border: '1px solid #bdc1c6', fontSize: '12px', marginTop: '3px' }
        },
            el('option', { value: 'footer-strip', textContent: 'Bottom Footer Strip (Pencil-Thin \u2014 0 Map Space)' }),
            el('option', { value: 'floating', textContent: 'Floating Moveable Bar (Remembers Position)' })
        );

        sideUi.styleSel = el('select', {
            style: { width: '100%', padding: '5px 6px', borderRadius: '6px', border: '1px solid #bdc1c6', fontSize: '12px', marginTop: '3px' }
        },
            el('option', { value: 'full', textContent: 'Full Historical Timeline Slider' }),
            el('option', { value: 'compact', textContent: 'Compact (Latest Date & Quality Only)' }),
            el('option', { value: 'simple-toggle', textContent: 'Simple Toggle Only (Always Latest \u2014 Date + On/Off)' })
        );

        sideUi.cleanFooterCb = el('input', { type: 'checkbox' });
        sideUi.collapseEeToggle = el('input', { type: 'checkbox' });
        sideUi.usgsToggle = el('input', { type: 'checkbox' });
        sideUi.s2Toggle = el('input', { type: 'checkbox' });
        sideUi.s2TimelineToggle = el('input', { type: 'checkbox' });
        sideUi.passiveExtToggle = el('input', { type: 'checkbox' });
        sideUi.extDetectedStatus = el('div', { style: { fontSize: '10.5px', color: '#5f6368', margin: '-2px 0 6px 20px' } });
        sideUi.customEnableToggle = el('input', { type: 'checkbox' });
        sideUi.customLabelInp = el('input', {
            type: 'text',
            placeholder: 'Badge/Name (e.g. County GIS)',
            value: state.customTileLabel,
            style: { flex: '1 1 55%', minWidth: '0', padding: '4px 6px', borderRadius: '5px', border: '1px solid #bdc1c6', fontSize: '11px' }
        });
        sideUi.customDateInp = el('input', {
            type: 'date',
            title: 'Optional capture date (adds your custom layer to Auto: Newest and the timeline slider)',
            value: state.customTileDateIso,
            style: { flex: '1 1 42%', minWidth: '0', padding: '3px 5px', borderRadius: '5px', border: '1px solid #bdc1c6', fontSize: '11px' }
        });
        sideUi.customUrlInp = el('input', {
            type: 'url',
            placeholder: 'https://.../MapServer/tile/{z}/{y}/{x} or {z}/{x}/{y}',
            value: state.customTileUrl,
            style: { width: '100%', boxSizing: 'border-box', padding: '4px 6px', borderRadius: '5px', border: '1px solid #bdc1c6', fontSize: '11px', marginTop: '4px' }
        });
        sideUi.customMaxZInp = el('input', {
            type: 'number',
            min: '14',
            max: '22',
            value: String(state.customTileMaxZoom || 20),
            title: 'Max native zoom of the tile server (overzooms smoothly past this)',
            style: { width: '48px', padding: '3px 5px', borderRadius: '5px', border: '1px solid #bdc1c6', fontSize: '11px' }
        });
        sideUi.customStatus = el('div', { style: { fontSize: '10.5px', color: '#137333', marginTop: '3px' } });
        sideUi.sourceSummaryWrap = el('div', { style: { marginBottom: '10px' } });
        sideUi.listWrap = el('div', { style: { maxHeight: '260px', overflowY: 'auto', marginTop: '4px' } });

        const resetPosBtn = el('button', {
            type: 'button',
            textContent: 'Reset Bar Position / Undock',
            style: {
                width: '100%',
                padding: '5px 8px',
                marginTop: '6px',
                borderRadius: '6px',
                border: '1px solid #dadce0',
                background: '#f8f9fa',
                fontSize: '11px',
                fontWeight: '600',
                cursor: 'pointer'
            },
            onclick: () => {
                state.floatLeftPx = null;
                state.floatTopPx = null;
                state.floatCoordSpace = 'window';
                state.fabFreeLeftPx = null;
                state.fabFreeTopPx = null;
                state.stripOffsetPx = 0;
                state.dockedRight = false;
                saveSettings();
                renderAllUi();
            }
        });

        const makeChk = (cb, txt, tip) => el('label', {
            title: tip || '',
            style: { display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '6px', cursor: 'pointer', fontSize: '11.5px' }
        }, cb, txt);

        const hdrTitle = el('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            createHistoricalImagerySvg(16),
            el('strong', { style: { fontSize: '13px' }, textContent: SCRIPT_NAME })
        );

        sideUi.gearBtn = el('button', {
            type: 'button',
            title: 'Show or hide imagery source & UI settings',
            textContent: '\u2699',
            style: {
                width: '24px',
                height: '24px',
                padding: '0',
                borderRadius: '6px',
                border: '1px solid #dadce0',
                background: '#ffffff',
                color: '#3c4043',
                fontSize: '14px',
                lineHeight: '1',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
            },
            onclick: () => {
                state.sidebarSettingsOpen = !state.sidebarSettingsOpen;
                syncSidebarOptionsForm();
            }
        });

        sideUi.settingsDrawer = el('div', {
            style: {
                display: 'none',
                background: '#fff',
                border: '1px solid #dadce0',
                borderRadius: '8px',
                padding: '9px',
                marginBottom: '10px'
            }
        },
            makeChk(sideUi.cleanFooterCb, 'Hide wasted footer links (keep Keyboard shortcuts)', 'Hides Imagery copyright, Terms, Notices, Get help, and Editing Forum in the bottom strip'),
            makeChk(sideUi.collapseEeToggle, 'Collapse WME Additional Imagery list'),
            el('div', { style: { fontWeight: '700', fontSize: '11px', color: '#137333', margin: '8px 0 4px', borderTop: '1px solid #eceff1', paddingTop: '6px' }, textContent: 'Legal / Public-Domain Sources' }),
            makeChk(sideUi.usgsToggle, 'USGS/USDA NAIP public-domain aerials (60cm)', '100% U.S. public-domain orthoimagery — often years newer than satellite in rural counties'),
            makeChk(sideUi.s2Toggle, 'Copernicus Sentinel-2 weekly cloud-free passes (10m)', '100% open legal EU Copernicus license — flown every 3-5 days to spot major new corridors'),
            makeChk(sideUi.s2TimelineToggle, 'Include 10m Sentinel-2 on Auto: Newest slider', 'Off by default so Auto: Newest stays sharp at street zoom; click S2 below anytime to view'),
            el('div', { style: { borderTop: '1px solid #eceff1', marginTop: '8px', paddingTop: '6px' } },
                el('div', { style: { fontWeight: '700', fontSize: '11px', color: '#3c4043', marginBottom: '5px' }, textContent: 'External Scripts & Custom Tile URL (Local)' }),
                makeChk(sideUi.passiveExtToggle, 'Detect external basemap scripts automatically', 'Passively detects raster tile layers mounted by other installed userscripts so you can toggle them from the bar or Alt+X'),
                sideUi.extDetectedStatus,
                makeChk(sideUi.customEnableToggle, 'Enable Custom XYZ / ArcGIS Tile URL', 'Stored only in your own browser; supports {z}/{x}/{y}, {-y}, {quadkey}, or .../MapServer'),
                el('div', { style: { display: 'flex', gap: '4px' } }, sideUi.customLabelInp, sideUi.customDateInp),
                sideUi.customUrlInp,
                el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '5px', marginTop: '5px' } },
                    el('label', { style: { fontSize: '10.5px', color: '#5f6368', display: 'inline-flex', alignItems: 'center', gap: '4px' } }, 'Max Z:', sideUi.customMaxZInp),
                    el('div', { style: { display: 'inline-flex', gap: '4px' } },
                        el('button', {
                            type: 'button',
                            textContent: 'Save & View',
                            style: { padding: '3px 8px', borderRadius: '5px', border: '1px solid #1a73e8', background: '#e8f0fe', color: '#174ea6', fontSize: '11px', fontWeight: '600', cursor: 'pointer' },
                            onclick: () => {
                                const norm = normalizeCustomTileTemplate(sideUi.customUrlInp.value);
                                if (!norm) {
                                    sideUi.customStatus.style.color = '#c5221f';
                                    sideUi.customStatus.textContent = 'Enter an https:// tile URL ({z}/{x}/{y} or .../MapServer).';
                                    return;
                                }
                                state.customTileLabel = sideUi.customLabelInp.value.trim();
                                state.customTileUrl = sideUi.customUrlInp.value.trim();
                                state.customTileDateIso = sideUi.customDateInp.value.trim();
                                state.customTileMaxZoom = Math.min(22, Math.max(14, Number(sideUi.customMaxZInp.value) || 20));
                                state.customTileEnabled = true;
                                sideUi.customEnableToggle.checked = true;
                                if (!state.customTileDateIso) {
                                    state.mode = 'custom-url';
                                    state.isHistoricalPin = false;
                                }
                                saveSettings();
                                sideUi.customStatus.style.color = '#137333';
                                sideUi.customStatus.textContent = 'Saved locally in your browser.';
                                refreshViewportImagery();
                                applyActiveImagerySelection();
                            }
                        }),
                        el('button', {
                            type: 'button',
                            textContent: 'Clear',
                            style: { padding: '3px 7px', borderRadius: '5px', border: '1px solid #dadce0', background: '#f8f9fa', color: '#3c4043', fontSize: '11px', cursor: 'pointer' },
                            onclick: () => {
                                state.customTileEnabled = false;
                                state.customTileLabel = '';
                                state.customTileUrl = '';
                                state.customTileDateIso = '';
                                sideUi.customLabelInp.value = '';
                                sideUi.customUrlInp.value = '';
                                sideUi.customDateInp.value = '';
                                sideUi.customEnableToggle.checked = false;
                                if (state.mode === 'custom-url') state.mode = 'newest';
                                saveSettings();
                                setCustomTileLayerActive(false);
                                sideUi.customStatus.textContent = '';
                                refreshViewportImagery();
                                applyActiveImagerySelection();
                            }
                        })
                    )
                ),
                sideUi.customStatus
            ),
            resetPosBtn
        );

        tabPane.append(
            el('div', { style: { padding: '8px 6px', fontSize: '12px', color: '#202124' } },
                el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' } },
                    hdrTitle,
                    el('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
                        el('span', { style: { fontSize: '11px', color: '#5f6368' }, textContent: `v${SCRIPT_VERSION}` }),
                        sideUi.gearBtn
                    )
                ),
                el('div', { style: { background: '#fff', border: '1px solid #dadce0', borderRadius: '8px', padding: '9px', marginBottom: '10px' } },
                    makeChk(sideUi.barToggle, 'Enable WME Imagery Date Assist UI'),
                    el('div', { style: { marginBottom: '8px' } },
                        el('div', { style: { fontWeight: '600', fontSize: '11.5px' }, textContent: 'Bar Placement' }),
                        sideUi.placementSel
                    ),
                    el('div', { style: { marginBottom: '0' } },
                        el('div', { style: { fontWeight: '600', fontSize: '11.5px' }, textContent: 'Display Mode' }),
                        sideUi.styleSel
                    )
                ),
                sideUi.settingsDrawer,
                el('div', { style: { fontWeight: '700', marginBottom: '4px' }, textContent: 'Latest by Source (at Map Center)' }),
                sideUi.sourceSummaryWrap,
                el('div', { style: { fontWeight: '700', marginBottom: '3px' }, textContent: 'Historical Captures' }),
                el('div', { style: { fontSize: '11px', color: '#5f6368', marginBottom: '4px' }, textContent: 'Click any row to view that capture:' }),
                sideUi.listWrap
            )
        );

        sideUi.barToggle.addEventListener('change', async () => {
            state.barVisible = sideUi.barToggle.checked;
            lastAppliedLayerKey = '';
            saveSettings();
            applyActiveImagerySelection();
            try {
                suppressCheckboxEvent = true;
                await sdk.LayerSwitcher.setLayerCheckboxChecked({ name: LAYER_CHECKBOX_NAME, isChecked: state.barVisible });
            } catch (_) {
            } finally {
                suppressCheckboxEvent = false;
            }
        });

        sideUi.placementSel.addEventListener('change', () => {
            state.placement = sideUi.placementSel.value;
            if (state.placement === 'footer-strip') state.dockedRight = false;
            saveSettings();
            renderAllUi();
        });

        sideUi.styleSel.addEventListener('change', () => {
            state.displayStyle = sideUi.styleSel.value;
            if (state.displayStyle === 'simple-toggle') {
                state.isHistoricalPin = false;
                state.selectedIndex = chooseIndexForMode(state.timeline);
            }
            saveSettings();
            applyActiveImagerySelection();
        });

        sideUi.cleanFooterCb.addEventListener('change', () => {
            state.cleanFooterClutter = sideUi.cleanFooterCb.checked;
            saveSettings();
            syncFooterAndRightDock();
        });

        sideUi.collapseEeToggle.addEventListener('change', () => {
            state.collapseWmeAdditionalImagery = sideUi.collapseEeToggle.checked;
            saveSettings();
            syncWmeLayerSwitcherCollapsible();
        });

        sideUi.usgsToggle.addEventListener('change', () => {
            state.includeUsgsNaip = sideUi.usgsToggle.checked;
            if (!state.includeUsgsNaip) setUsgsLayerCapture(null);
            saveSettings();
            refreshViewportImagery();
        });

        sideUi.s2Toggle.addEventListener('change', () => {
            state.includeSentinel2 = sideUi.s2Toggle.checked;
            if (!state.includeSentinel2) setSentinel2LayerCapture(null);
            saveSettings();
            refreshViewportImagery();
        });

        sideUi.s2TimelineToggle.addEventListener('change', () => {
            state.includeSentinelOnTimeline = sideUi.s2TimelineToggle.checked;
            saveSettings();
            refreshViewportImagery();
        });

        sideUi.passiveExtToggle.addEventListener('change', () => {
            state.passiveExternalLayers = sideUi.passiveExtToggle.checked;
            if (!state.passiveExternalLayers && state.mode === 'external-layer') {
                state.mode = 'newest';
            }
            saveSettings();
            applyActiveImagerySelection();
        });

        sideUi.customEnableToggle.addEventListener('change', () => {
            state.customTileEnabled = sideUi.customEnableToggle.checked;
            if (!state.customTileEnabled) {
                setCustomTileLayerActive(false);
                if (state.mode === 'custom-url') state.mode = 'newest';
            }
            saveSettings();
            refreshViewportImagery();
            applyActiveImagerySelection();
        });

        syncSidebarOptionsForm();
        renderSidebarTable();
    }

    // =========================================================================
    // Provider Bus Listeners & Shortcuts
    // =========================================================================
    function registerBusListeners() {
        pageWin.addEventListener('wme-ida:provider-state', (e) => {
            const info = parseBusDetail(e);
            if (!info || !info.providerId) return;
            const isNewProvider = !registeredProviders.has(info.providerId);
            registeredProviders.set(info.providerId, info);

            if (info.manualOverride) {
                lastAppliedLayerKey = '';
                if (info.active) {
                    if (!isWmeNativeSatelliteVisible()) setWmeSatelliteBaseVisible(true);
                    state.mode = 'provider-override';
                    state.overrideProviderId = info.providerId;
                    state.isHistoricalPin = false;
                    if (state.displayStyle === 'simple-toggle') state.simpleToggleActive = true;
                    saveSettings();
                    applyActiveImagerySelection();
                    return;
                }
                const activeCapNow = (state.selectedIndex >= 0 && state.selectedIndex < state.timeline.length) ? state.timeline[state.selectedIndex] : null;
                const wasShowingThisProv = (state.mode === 'provider-override' && state.overrideProviderId === info.providerId) ||
                    (isTimelineMode(getEffectiveMode()) && activeCapNow && activeCapNow.providerId === info.providerId);
                if (!info.active && wasShowingThisProv) {
                    state.overrideProviderId = '';
                    state.isHistoricalPin = false;
                    state.pinnedDateIso = null;
                    if (state.displayStyle === 'simple-toggle') {
                        state.simpleToggleActive = false;
                    } else {
                        state.mode = 'off';
                    }
                    saveSettings();
                    applyActiveImagerySelection();
                    return;
                }
            } else if (state.mode === 'provider-override' && state.overrideProviderId === info.providerId) {
                renderAllUi();
            }

            if (isNewProvider && state.lastCenter && state.barVisible && getEffectiveMode() !== 'off') {
                const provGridKey = makeProviderGridKey(state.lastCenter.lat, state.lastCenter.lon);
                const provMap = providerCapturesByGrid.get(provGridKey);
                if (!provMap || !provMap.has(info.providerId)) {
                    emitBus('wme-ida:request-dates', {
                        requestId: `req_${activeRequestId}`,
                        provGridKey,
                        lon: state.lastCenter.lon,
                        lat: state.lastCenter.lat,
                        zoom: state.lastZoom || 19
                    });
                }
            }
        });

        pageWin.addEventListener('wme-ida:dates-response', (e) => {
            const resp = parseBusDetail(e);
            if (!resp || !resp.providerId || !Array.isArray(resp.captures) || !state.lastCenter) return;

            lastKnownProviderCaptures.set(resp.providerId, {
                lat: state.lastCenter.lat,
                lon: state.lastCenter.lon,
                captures: resp.captures
            });

            const curProvGridKey = makeProviderGridKey(state.lastCenter.lat, state.lastCenter.lon);
            const targetProvKey = resp.provGridKey || curProvGridKey;
            if (providerCapturesByGrid.size > 250 && !providerCapturesByGrid.has(targetProvKey)) {
                providerCapturesByGrid.delete(providerCapturesByGrid.keys().next().value);
            }
            if (!providerCapturesByGrid.has(targetProvKey)) providerCapturesByGrid.set(targetProvKey, new Map());
            providerCapturesByGrid.get(targetProvKey).set(resp.providerId, resp.captures);

            if (targetProvKey !== curProvGridKey) return;
            const gridKey = `${state.lastCenter.lat.toFixed(2)},${state.lastCenter.lon.toFixed(2)}`;
            recomputeViewportFromCaches(gridKey, curProvGridKey);
        });
    }

    async function registerShortcuts() {
        const tryAdd = async (shortcutId, description, defaultKeys, callback) => {
            try {
                let keys = defaultKeys;
                if (keys && (await sdk.Shortcuts.areShortcutKeysInUse({ shortcutKeys: keys }))) keys = null;
                await sdk.Shortcuts.createShortcut({ shortcutId, description, shortcutKeys: keys, callback });
            } catch (_) {}
        };

        await tryAdd(
            'wme-ida-open-google-earth',
            'Open Google Earth Historical Imagery at map center',
            'A+G',
            () => openGoogleEarthHistorical()
        );
        await tryAdd(
            'wme-ida-jump-newest',
            'Switch to Auto: Newest overhead imagery',
            'A+I',
            () => {
                state.barVisible = true;
                state.dockedRight = false;
                state.mode = 'newest';
                state.isHistoricalPin = false;
                state.selectedIndex = chooseIndexForMode(state.timeline);
                saveSettings();
                applyActiveImagerySelection();
            }
        );
        await tryAdd(
            'wme-ida-toggle-custom-external',
            'Toggle Custom Tile URL or detected external basemap layer',
            'A+X',
            () => {
                if (state.mode === 'custom-url' || state.mode === 'external-layer') {
                    state.mode = 'newest';
                    state.isHistoricalPin = false;
                    state.selectedIndex = chooseIndexForMode(state.timeline);
                } else if (hasValidCustomTileLayer()) {
                    state.mode = 'custom-url';
                    state.isHistoricalPin = false;
                } else {
                    const exts = scanExternalTileLayers();
                    if (!exts.length) return;
                    state.mode = 'external-layer';
                    state.activeExternalKey = exts[0].key;
                    state.isHistoricalPin = false;
                }
                saveSettings();
                applyActiveImagerySelection();
            }
        );

        function isEditableKeyEvent(e) {
            const checkNode = (node) => {
                if (!node || typeof node !== 'object') return false;
                if (node.isContentEditable) return true;
                const tag = String(node.tagName || '').toUpperCase();
                if (!tag) return false;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
                if (/^WZ-(TEXT-INPUT|TEXTAREA|AUTOCOMPLETE|SELECT|SEARCH)/.test(tag)) return true;
                const role = typeof node.getAttribute === 'function' ? String(node.getAttribute('role') || '').toLowerCase() : '';
                return role === 'textbox' || role === 'combobox' || role === 'searchbox';
            };
            if (e && typeof e.composedPath === 'function') {
                for (const n of e.composedPath()) {
                    if (checkNode(n)) return true;
                }
            } else if (e && checkNode(e.target)) {
                return true;
            }
            let act = document.activeElement;
            let depth = 0;
            while (act && depth++ < 6) {
                if (checkNode(act)) return true;
                act = act.shadowRoot ? act.shadowRoot.activeElement : null;
            }
            return false;
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeOpenDropdown();
                return;
            }
            if (!state.barVisible || state.displayStyle === 'simple-toggle') return;
            if (!isTimelineMode(getEffectiveMode()) || !isWmeNativeSatelliteVisible()) return;
            if (e.ctrlKey || e.altKey || e.metaKey) return;
            if (isEditableKeyEvent(e)) return;
            if (e.key === '[') stepCapture(-1);
            else if (e.key === ']') stepCapture(1);
        });

        document.addEventListener('keyup', (e) => {
            if (e.key === 'i' || e.key === 'I') {
                setTimeout(syncNativeSatelliteMuteState, 40);
            }
        });

        document.addEventListener('click', (e) => {
            const t = e.target;
            if (t && typeof t.closest === 'function' && t.closest('#layer-switcher-region, .layer-switcher')) {
                setTimeout(syncNativeSatelliteMuteState, 40);
            }
        });

        window.addEventListener('resize', () => {
            if (state.barVisible && state.placement === 'floating' && !state.dockedRight) {
                applyFloatingCoords();
            } else if (state.barVisible && state.placement === 'footer-strip') {
                applyStripOffset();
            }
            syncFooterAndRightDock();
        });
    }

    // =========================================================================
    // Initialization (Pure Async WME SDK)
    // =========================================================================
    registerBusListeners();

    async function init() {
        sdk = await pageWin.getWmeSdk(pageObj({
            scriptId: SCRIPT_ID,
            scriptName: SCRIPT_NAME,
            mode: 'async'
        }));
        if (!(await sdk.State.isReady())) {
            await sdk.Events.once({ eventName: 'wme-ready' });
        }

        await sdk.LayerSwitcher.addLayerCheckbox({
            name: LAYER_CHECKBOX_NAME,
            isChecked: state.barVisible
        });

        sdk.Events.on({
            eventName: 'wme-layer-checkbox-toggled',
            eventHandler: (e) => {
                if (suppressCheckboxEvent || !e || e.name !== LAYER_CHECKBOX_NAME) return;
                state.barVisible = Boolean(e.checked);
                lastAppliedLayerKey = '';
                saveSettings();
                applyActiveImagerySelection();
            }
        });

        sdk.Events.on({
            eventName: 'wme-map-move-end',
            eventHandler: () => {
                if (moveDebounceTimer) clearTimeout(moveDebounceTimer);
                moveDebounceTimer = setTimeout(() => {
                    refreshViewportImagery(false);
                }, 120);
            }
        });

        mountHosts();
        await buildSidebarTab();
        await registerShortcuts();

        emitBus('wme-ida:ping', {});
        syncWmeLayerSwitcherCollapsible();
        syncFooterAndRightDock();

        setInterval(() => {
            syncWmeLayerSwitcherCollapsible();
            syncFooterAndRightDock();
            syncNativeSatelliteMuteState();
            syncPassiveExternalLayerChanges();
            if (state.placement === 'footer-strip' && (!ui.stripHost || !document.body.contains(ui.stripHost))) {
                renderBar();
            }
        }, 1000);

        await refreshViewportImagery();
    }

    (function waitForSdk() {
        if (pageWin.SDK_INITIALIZED && typeof pageWin.SDK_INITIALIZED.then === 'function') {
            pageWin.SDK_INITIALIZED.then(init).catch((err) => console.error(`[${SCRIPT_NAME}] Init error:`, err));
        } else {
            setTimeout(waitForSdk, 250);
        }
    })();
})();
