// ==UserScript==
// @name         WME COL Basemap Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.14.02
// @description  High-resolution vertical aerial basemap overlay for WME with Latest Available flight mode, true local flyover dates at map center, auto-hide outside coverage, and WME Imagery Date Assist integration. Display only.
// @author       TxAgBQ
// @license      MIT
// @homepageURL  https://greasyfork.org/en/scripts/610890-wme-col-basemap-assist
// @supportURL   https://greasyfork.org/en/scripts/610890-wme-col-basemap-assist/feedback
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
// @connect      query.cityoflewisville.com
// @connect      us0.nearmap.com
// @run-at       document-end
// @updateURL    https://update.greasyfork.org/scripts/610890/WME%20COL%20Basemap%20Assist.meta.js
// @downloadURL  https://update.greasyfork.org/scripts/610890/WME%20COL%20Basemap%20Assist.user.js
// ==/UserScript==

(function () {
    'use strict';

    const SCRIPT_ID = 'wme-col-basemap-assist';
    const SCRIPT_NAME = 'WME COL Basemap Assist';
    const SCRIPT_VERSION = '2026.12.14.02';
    const PROVIDER_ID = 'col-nearmap';
    const LAYER_CHECKBOX_NAME = 'COL Aerial Basemap';
    const OL_LAYER_UNIQUE_NAME = '__wme_col_basemap_assist_tiles';

    const TICKET_URL = 'https://query.cityoflewisville.com/v2/?webservice=NearmapTicketAndDates';
    const TILE_BASE_URL = 'https://us0.nearmap.com/maps/';
    const TICKET_TTL_MS = 45 * 60 * 1000; // Cache session ticket for 45 minutes to avoid unnecessary GIS calls
    const TICKET_COOLDOWN_MS = 30 * 1000;

    const SETTINGS_KEY = 'wme_col_basemap_assist_settings_v1';
    const TICKET_CACHE_KEY = 'wme_col_basemap_assist_ticket_v1';

    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const pageObj = (o) => (typeof cloneInto === 'function' ? cloneInto(o, pageWin) : o);

    let sdk = null;
    let olLayer = null;
    let moveDebounceTimer = null;
    let suppressCheckboxEvent = false;
    let ticketInFlight = null;
    let lastTicketFetchAttempt = 0;

    // Spatial cache keyed by ~1.1km grid ("lat2,lon2") -> array of { dateIso, nmd, timestampMs }
    const localDatesCache = new Map();

    const defaultSettings = {
        enabled: false,
        selectedMode: 'latest', // 'latest' (omits nmd) or 'YYYY-MM-DD'
        opacity: 1.0
    };

    function loadSettings() {
        try {
            const raw = GM_getValue(SETTINGS_KEY, '');
            if (!raw) return { ...defaultSettings };
            const parsed = JSON.parse(raw);
            return {
                enabled: Boolean(parsed.enabled),
                selectedMode: typeof parsed.selectedMode === 'string' && parsed.selectedMode ? parsed.selectedMode : 'latest',
                opacity: typeof parsed.opacity === 'number' ? Math.min(1, Math.max(0.1, parsed.opacity)) : 1.0
            };
        } catch (_) {
            return { ...defaultSettings };
        }
    }

    const state = {
        ...loadSettings(),
        ticket: null,
        ticketFetchedAt: 0,
        localFlights: [], // [{ dateIso: '2026-11-04', nmd: '20261104', timestampMs: ... }] sorted oldest -> newest
        hasLocalCoverage: false,
        manualOverride: false,
        lastCenter: null,
        lastGridKey: ''
    };

    function saveSettings() {
        try {
            GM_setValue(SETTINGS_KEY, JSON.stringify({
                enabled: state.enabled,
                selectedMode: state.selectedMode,
                opacity: state.opacity
            }));
        } catch (_) {}
    }

    function loadCachedTicket() {
        try {
            const raw = GM_getValue(TICKET_CACHE_KEY, '');
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.ticket === 'string' && parsed.ticket &&
                typeof parsed.fetchedAt === 'number' && (Date.now() - parsed.fetchedAt) < TICKET_TTL_MS) {
                state.ticket = parsed.ticket;
                state.ticketFetchedAt = parsed.fetchedAt;
                return parsed.ticket;
            }
        } catch (_) {}
        return null;
    }

    function saveCachedTicket(ticket) {
        state.ticket = ticket;
        state.ticketFetchedAt = Date.now();
        try {
            GM_setValue(TICKET_CACHE_KEY, JSON.stringify({
                ticket,
                fetchedAt: state.ticketFetchedAt
            }));
        } catch (_) {}
    }

    function gmGetJson(url, timeoutMs = 12000) {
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
                        } catch (err) {
                            reject(new Error(`Invalid JSON (${resp.status})`));
                        }
                    } else {
                        const err = new Error(`HTTP ${resp.status}`);
                        err.status = resp.status;
                        reject(err);
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Request timed out'))
            });
        });
    }

    async function ensureTicket(forceRefresh = false) {
        if (!forceRefresh) {
            if (state.ticket && (Date.now() - state.ticketFetchedAt) < TICKET_TTL_MS) {
                return state.ticket;
            }
            const cached = loadCachedTicket();
            if (cached) return cached;
        }

        if (ticketInFlight) return ticketInFlight;

        const now = Date.now();
        if (forceRefresh && (now - lastTicketFetchAttempt) < TICKET_COOLDOWN_MS && state.ticket) {
            return state.ticket;
        }
        lastTicketFetchAttempt = now;

        ticketInFlight = (async () => {
            try {
                const data = await gmGetJson(TICKET_URL, 5000);
                // Endpoint returns [[{ aerialdates: "[...]", ticket: "..." }]] or [{ ticket: "..." }]
                let row = data;
                while (Array.isArray(row)) row = row[0];
                const ticket = row && typeof row.ticket === 'string' ? row.ticket.trim() : '';
                if (!ticket) throw new Error('Missing ticket in GIS response');
                saveCachedTicket(ticket);
                updateSidebarStatus('Session token active.', 'ok');
                return ticket;
            } finally {
                ticketInFlight = null;
            }
        })();

        return ticketInFlight;
    }

    // Parse "/Date(1793750400000)/" in strict UTC and reject uncovered tertiary fallback tiles
    const MIN_VALID_AERIAL_UTC_MS = Date.UTC(2007, 0, 1);
    function parseNearmapVertDates(infoJson) {
        if (!infoJson || infoJson.coverage_status === 'none' || infoJson.within_allowed_area === 0) {
            return [];
        }
        const layers = infoJson.layers || {};
        const vert = Array.isArray(layers.Vert) ? layers.Vert : [];
        const tertiarySet = new Set(Array.isArray(layers.tertiary) ? layers.tertiary : []);
        const seen = new Set();
        const flights = [];
        for (const item of vert) {
            if (tertiarySet.has(item)) continue;
            const m = typeof item === 'string' && item.match(/Date\((-?\d+)\)/);
            if (!m) continue;
            const ms = Number(m[1]);
            if (!Number.isFinite(ms) || ms < MIN_VALID_AERIAL_UTC_MS) continue;
            const d = new Date(ms);
            const yyyy = d.getUTCFullYear();
            const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(d.getUTCDate()).padStart(2, '0');
            const dateIso = `${yyyy}-${mm}-${dd}`;
            if (seen.has(dateIso)) continue;
            seen.add(dateIso);
            flights.push({
                dateIso,
                nmd: `${yyyy}${mm}${dd}`,
                timestampMs: Date.UTC(yyyy, d.getUTCMonth(), d.getUTCDate())
            });
        }
        flights.sort((a, b) => a.timestampMs - b.timestampMs);
        return flights;
    }

    function makeColGridKey(lat, lon) {
        const snapLat = (Math.round(Number(lat) * 200) / 200).toFixed(3);
        const snapLon = (Math.round(Number(lon) * 200) / 200).toFixed(3);
        return `${snapLat},${snapLon}`;
    }

    async function fetchLocalFlights(lon, lat, zoom) {
        const gridKey = makeColGridKey(lat, lon);
        if (localDatesCache.has(gridKey)) {
            return localDatesCache.get(gridKey);
        }

        let ticket = await ensureTicket(false);
        const clampedZ = Math.min(21, Math.max(15, Math.round(Number(zoom) || 19)));
        const buildInfoUrl = (t) =>
            `${TILE_BASE_URL}?ll=${Number(lat).toFixed(5)},${Number(lon).toFixed(5)}&z=${clampedZ}&nml=V&version=2&nmq=INFO&nmf=json&ticket=${encodeURIComponent(t)}`;

        let infoJson;
        try {
            infoJson = await gmGetJson(buildInfoUrl(ticket), 3500);
        } catch (err) {
            if (err && (err.status === 401 || err.status === 403)) {
                ticket = await ensureTicket(true);
                infoJson = await gmGetJson(buildInfoUrl(ticket), 3500);
            } else {
                throw err;
            }
        }

        const flights = parseNearmapVertDates(infoJson);
        if (localDatesCache.size > 250) {
            const oldestKey = localDatesCache.keys().next().value;
            localDatesCache.delete(oldestKey);
        }
        localDatesCache.set(gridKey, flights);
        return flights;
    }

    function getOLMap() {
        try {
            if (pageWin.W && pageWin.W.map) {
                if (typeof pageWin.W.map.getOLMap === 'function') return pageWin.W.map.getOLMap();
                if (pageWin.W.map.olMap) return pageWin.W.map.olMap;
            }
        } catch (_) {}
        return null;
    }

    function buildTileUrlTemplate() {
        if (!state.ticket) return '';
        const base = `${TILE_BASE_URL}?x=\${x}&y=\${y}&z=\${z}&nml=V&version=2`;
        const nmdPart = (state.selectedMode && state.selectedMode !== 'latest')
            ? `&nmd=${state.selectedMode.replace(/-/g, '')}`
            : '';
        return `${base}${nmdPart}&ticket=${encodeURIComponent(state.ticket)}`;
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

    function ensureOLLayer() {
        const olMap = getOLMap();
        const OL = pageWin.OpenLayers;
        if (!olMap || !OL || !OL.Layer || !OL.Layer.XYZ) return null;

        if (!olLayer) {
            const existing = (olMap.layers || []).find((l) => l.uniqueName === OL_LAYER_UNIQUE_NAME);
            if (existing) {
                olLayer = existing;
            } else {
                const template = buildTileUrlTemplate() || `${TILE_BASE_URL}?x=\${x}&y=\${y}&z=\${z}`;
                olLayer = new OL.Layer.XYZ(
                    SCRIPT_NAME,
                    [template],
                    pageObj({
                        uniqueName: OL_LAYER_UNIQUE_NAME,
                        isBaseLayer: false,
                        visibility: false,
                        opacity: state.opacity,
                        projection: 'EPSG:900913',
                        transitionEffect: null,
                        tileWidth: 256,
                        tileHeight: 256,
                        zoomOffset: 0,
                        numZoomLevels: 23
                    })
                );
                olMap.addLayer(olLayer);
            }
        }
        olLayer._wmeIdaCompanion = true;

        positionBelowRoads(olMap, olLayer);
        return olLayer;
    }

    function hideLegacyColLayers() {
        const olMap = getOLMap();
        if (!olMap || !Array.isArray(olMap.layers)) return;
        for (const l of olMap.layers) {
            if (!l || l.uniqueName === OL_LAYER_UNIQUE_NAME) continue;
            const nm = String(l.name || l.uniqueName || '');
            const u = Array.isArray(l.url) ? String(l.url[0] || '') : String(l.url || '');
            if (/nearmap\.com|cityoflewisville|col[\s_-]*basemap/i.test(`${nm} ${u}`)) {
                if (typeof l.getVisibility === 'function' && l.getVisibility()) {
                    l.setVisibility(false);
                }
            }
        }
    }

    function refreshTileLayer(bringToTop = false) {
        const layer = ensureOLLayer();
        hideLegacyColLayers();
        if (!layer) return;

        // Never display olive-brown fallback tiles when local aerial coverage is absent
        if (!state.enabled || !state.ticket || !state.hasLocalCoverage) {
            if (layer.getVisibility()) layer.setVisibility(false);
            return;
        }

        const tpl = buildTileUrlTemplate();
        const curUrl = Array.isArray(layer.url) ? layer.url[0] : layer.url;
        const urlChanged = curUrl !== tpl;
        const wasHidden = !layer.getVisibility();
        if (urlChanged) layer.url = [tpl];
        layer.setOpacity(state.opacity);
        if (wasHidden || bringToTop) {
            positionBelowRoads(getOLMap(), layer);
        }
        if (wasHidden) layer.setVisibility(true);
        if (urlChanged && typeof layer.redraw === 'function') {
            layer.redraw(true);
        }
    }

    function getEffectiveCaptureDateIso() {
        if (!state.localFlights.length) {
            return null;
        }
        const newest = state.localFlights[state.localFlights.length - 1].dateIso;
        if (!state.selectedMode || state.selectedMode === 'latest') {
            return newest;
        }
        // Nearmap nmd returns the latest survey captured ON OR BEFORE nmd
        let chosen = state.localFlights[0].dateIso;
        for (const f of state.localFlights) {
            if (f.dateIso <= state.selectedMode) chosen = f.dateIso;
        }
        return chosen;
    }

    async function syncLayerCheckbox() {
        if (!sdk) return;
        try {
            suppressCheckboxEvent = true;
            await sdk.LayerSwitcher.setLayerCheckboxChecked({
                name: LAYER_CHECKBOX_NAME,
                isChecked: state.enabled
            });
        } catch (_) {
        } finally {
            suppressCheckboxEvent = false;
        }
    }

    // =========================================================================
    // Provider Bus Integration with WME Imagery Date Assist
    // =========================================================================
    function emitBus(eventName, payload) {
        try {
            pageWin.dispatchEvent(new CustomEvent(eventName, {
                detail: JSON.stringify(payload)
            }));
        } catch (_) {}
    }

    function parseBusDetail(e) {
        if (!e || e.detail === undefined || e.detail === null) return {};
        if (typeof e.detail === 'string') {
            try { return JSON.parse(e.detail); } catch (_) { return {}; }
        }
        return e.detail;
    }

    function broadcastProviderState(isManualUserAction = false) {
        emitBus('wme-ida:provider-state', {
            providerId: PROVIDER_ID,
            olUniqueName: OL_LAYER_UNIQUE_NAME,
            sourceTag: 'COL',
            name: 'COL Aerial (7cm)',
            shortBadge: 'COL 7cm',
            resolutionM: 0.07,
            maxNativeZoom: 22,
            active: state.enabled,
            manualOverride: Boolean(isManualUserAction),
            selectedMode: state.selectedMode,
            activeDateIso: getEffectiveCaptureDateIso()
        });
    }

    function buildCapturesPayload(flights) {
        return flights.map((f, idx) => ({
            id: `${PROVIDER_ID}:${f.nmd}`,
            providerId: PROVIDER_ID,
            sourceTag: 'COL',
            dateIso: f.dateIso,
            timestampMs: f.timestampMs,
            resolutionM: 0.07,
            sourceLabel: 'COL \u00B7 7cm Aerial',
            isLatestForProvider: idx === flights.length - 1
        }));
    }

    function registerProviderBusListeners() {
        pageWin.addEventListener('wme-ida:ping', () => {
            broadcastProviderState();
        });

        pageWin.addEventListener('wme-ida:request-dates', async (e) => {
            const req = parseBusDetail(e);
            if (typeof req.lon !== 'number' || typeof req.lat !== 'number') return;
            const provGridKey = req.provGridKey || makeColGridKey(req.lat, req.lon);

            // If jumping >5km or moving onto an uncached cell known to lack coverage, hide tiles immediately
            if (state.lastCenter) {
                const distDeg = Math.hypot(req.lat - state.lastCenter.lat, req.lon - state.lastCenter.lon);
                if (distDeg > 0.05) {
                    state.hasLocalCoverage = false;
                    refreshTileLayer();
                }
            }
            state.lastCenter = { lon: req.lon, lat: req.lat };

            try {
                const flights = await fetchLocalFlights(req.lon, req.lat, req.zoom || 19);
                state.localFlights = flights;
                state.hasLocalCoverage = flights.length > 0;
                if (!state.hasLocalCoverage) {
                    refreshTileLayer();
                    if (state.enabled) {
                        updateSidebarStatus('No COL aerial coverage here \u2014 layer auto-hidden.', 'info');
                    }
                } else if (state.enabled) {
                    refreshTileLayer();
                }
                syncSidebarControls();
                emitBus('wme-ida:dates-response', {
                    requestId: req.requestId || '',
                    provGridKey,
                    providerId: PROVIDER_ID,
                    captures: buildCapturesPayload(flights),
                    active: state.enabled && state.hasLocalCoverage,
                    activeDateIso: getEffectiveCaptureDateIso()
                });
            } catch (err) {
                state.localFlights = [];
                state.hasLocalCoverage = false;
                refreshTileLayer();
                emitBus('wme-ida:dates-response', {
                    requestId: req.requestId || '',
                    provGridKey,
                    providerId: PROVIDER_ID,
                    captures: [],
                    error: err ? err.message : 'Failed to load local aerial dates'
                });
            }
        });

        pageWin.addEventListener('wme-ida:select-capture', async (e) => {
            const cmd = parseBusDetail(e);
            if (cmd.providerId !== PROVIDER_ID) {
                state.manualOverride = false;
                if (state.enabled || (olLayer && olLayer.getVisibility())) {
                    state.enabled = false;
                    saveSettings();
                    refreshTileLayer();
                    await syncLayerCheckbox();
                    syncSidebarControls();
                } else {
                    hideLegacyColLayers();
                }
                return;
            }

            if (typeof cmd.opacity === 'number') {
                state.opacity = Math.min(1, Math.max(0.1, cmd.opacity));
            }
            if (cmd.isLatestForProvider || !cmd.dateIso || cmd.mode === 'latest') {
                state.selectedMode = 'latest';
            } else {
                state.selectedMode = cmd.dateIso;
            }
            state.enabled = true;
            saveSettings();

            try {
                await ensureTicket(false);
                if (sdk) {
                    const center = await sdk.Map.getMapCenter();
                    const zoom = await sdk.Map.getZoomLevel();
                    if (center) {
                        const flights = await fetchLocalFlights(center.lon, center.lat, zoom);
                        state.localFlights = flights;
                        state.hasLocalCoverage = flights.length > 0;
                    }
                } else {
                    state.hasLocalCoverage = state.localFlights.length > 0;
                }
                refreshTileLayer(true);
                await syncLayerCheckbox();
                syncSidebarControls();
                broadcastProviderState(false);
            } catch (err) {
                state.hasLocalCoverage = false;
                refreshTileLayer();
                updateSidebarStatus(`Token error: ${err.message}`, 'err');
            }
        });

        pageWin.addEventListener('wme-ida:set-opacity', (e) => {
            const cmd = parseBusDetail(e);
            if (cmd.providerId === PROVIDER_ID && typeof cmd.opacity === 'number') {
                state.opacity = Math.min(1, Math.max(0.1, cmd.opacity));
                saveSettings();
                if (olLayer && state.enabled) olLayer.setOpacity(state.opacity);
                syncSidebarControls();
            }
        });
    }

    // =========================================================================
    // Standalone Viewport Refresh (only when COL layer is enabled)
    // =========================================================================
    async function refreshViewportDatesIfEnabled(force = false, bringToTop = false) {
        if (!state.enabled || !sdk) return;
        try {
            const center = await sdk.Map.getMapCenter();
            const zoom = await sdk.Map.getZoomLevel();
            if (!center) return;
            const gridKey = makeColGridKey(center.lat, center.lon);
            if (!force && gridKey === state.lastGridKey && !bringToTop) {
                state.lastCenter = center;
                return;
            }
            if (state.lastCenter && Math.hypot(center.lat - state.lastCenter.lat, center.lon - state.lastCenter.lon) > 0.05) {
                state.hasLocalCoverage = false;
                refreshTileLayer();
            }
            state.lastCenter = center;
            state.lastGridKey = gridKey;
            const flights = await fetchLocalFlights(center.lon, center.lat, zoom);
            state.localFlights = flights;
            state.hasLocalCoverage = flights.length > 0;
            refreshTileLayer(bringToTop);
            const eff = getEffectiveCaptureDateIso();
            updateSidebarStatus(
                state.hasLocalCoverage
                    ? (eff ? `Showing local flight: ${eff}` : 'Aerial imagery active.')
                    : 'No COL aerial coverage here \u2014 layer auto-hidden.',
                state.hasLocalCoverage ? 'ok' : 'info'
            );
            syncSidebarControls();
            broadcastProviderState(false);
        } catch (err) {
            state.hasLocalCoverage = false;
            refreshTileLayer();
            updateSidebarStatus(`Date lookup error: ${err.message}`, 'err');
        }
    }

    async function setLayerEnabled(nextEnabled, isManualUserAction = false) {
        state.enabled = Boolean(nextEnabled);
        state.manualOverride = Boolean(isManualUserAction && state.enabled);
        saveSettings();
        if (state.enabled) {
            try {
                updateSidebarStatus('Checking local aerial coverage...', 'info');
                await ensureTicket(false);
                await refreshViewportDatesIfEnabled(true, true);
            } catch (err) {
                state.hasLocalCoverage = false;
                refreshTileLayer();
                updateSidebarStatus(`Could not load aerial session: ${err.message}`, 'err');
            }
        } else {
            state.hasLocalCoverage = false;
            refreshTileLayer();
            updateSidebarStatus('Aerial layer turned off.', 'info');
        }
        await syncLayerCheckbox();
        syncSidebarControls();
        broadcastProviderState(isManualUserAction);
    }

    // =========================================================================
    // Sidebar UI (WME SDK Script Tab)
    // =========================================================================
    const ui = {};

    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        if (props) {
            for (const [k, v] of Object.entries(props)) {
                if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
                else node[k] = v;
            }
        }
        for (const c of children) {
            if (c !== null && c !== undefined) node.append(c);
        }
        return node;
    }

    function updateSidebarStatus(msg, kind = 'info') {
        if (!ui.status) return;
        const palette = {
            ok: { bg: '#e6f4ea', fg: '#137333', border: '#ceead6' },
            err: { bg: '#fce8e6', fg: '#c5221f', border: '#fad2cf' },
            info: { bg: '#f1f3f4', fg: '#3c4043', border: '#dadce0' }
        };
        const p = palette[kind] || palette.info;
        ui.status.textContent = msg;
        ui.status.style.background = p.bg;
        ui.status.style.color = p.fg;
        ui.status.style.borderColor = p.border;
    }

    function syncSidebarControls() {
        if (!ui.enableCb) return;
        ui.enableCb.checked = state.enabled;
        ui.opacitySlider.value = String(Math.round(state.opacity * 100));
        ui.opacityVal.textContent = `${Math.round(state.opacity * 100)}%`;

        const newestIso = state.localFlights.length
            ? state.localFlights[state.localFlights.length - 1].dateIso
            : '';

        // Rebuild local flight options
        const prevVal = state.selectedMode || 'latest';
        ui.dateSelect.textContent = '';

        const latestText = newestIso
            ? `Latest Available (${newestIso})`
            : 'Latest Available (Auto \u2014 No Date Cap)';
        ui.dateSelect.appendChild(el('option', { value: 'latest', textContent: latestText }));

        // Newest to oldest
        for (let i = state.localFlights.length - 1; i >= 0; i--) {
            const f = state.localFlights[i];
            ui.dateSelect.appendChild(el('option', {
                value: f.dateIso,
                textContent: i === state.localFlights.length - 1 ? `${f.dateIso} (Newest local)` : f.dateIso
            }));
        }

        if (prevVal !== 'latest' && !state.localFlights.some((f) => f.dateIso === prevVal)) {
            ui.dateSelect.appendChild(el('option', {
                value: prevVal,
                textContent: `${prevVal} (Pinned date)`
            }));
        }

        ui.dateSelect.value = prevVal;

        const eff = getEffectiveCaptureDateIso();
        ui.localSummary.textContent = state.localFlights.length
            ? `${state.localFlights.length} local vertical flights at map center${eff ? ` \u00B7 Active: ${eff}` : ''}`
            : (state.enabled ? 'Pan or refresh to load local flight dates.' : 'Turn layer ON (or use Imagery Date Assist) to query local flights.');
    }

    async function buildSidebarTab() {
        const { tabLabel, tabPane } = await sdk.Sidebar.registerScriptTab();
        tabLabel.textContent = 'COL Aerial';
        tabLabel.title = `${SCRIPT_NAME} v${SCRIPT_VERSION}`;

        const css = `
            .wcol-wrap { font-size: 12px; padding: 8px 6px; color: #202124; }
            .wcol-hdr { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
            .wcol-title { font-weight: 700; font-size: 13px; }
            .wcol-ver { color: #5f6368; font-size: 11px; }
            .wcol-card { background: #fff; border: 1px solid #dadce0; border-radius: 8px; padding: 10px; margin-bottom: 10px; }
            .wcol-row { margin-bottom: 10px; }
            .wcol-row:last-child { margin-bottom: 0; }
            .wcol-lbl { display: flex; justify-content: space-between; font-weight: 600; margin-bottom: 4px; }
            .wcol-select { width: 100%; padding: 5px 6px; border: 1px solid #bdc1c6; border-radius: 6px; font-size: 12px; background: #fff; }
            .wcol-btn { width: 100%; padding: 6px 10px; border: 1px solid #dadce0; border-radius: 6px; background: #f8f9fa; color: #202124; cursor: pointer; font-size: 12px; font-weight: 600; transition: box-shadow .08s, transform .08s, background .12s; }
            .wcol-btn:hover { background: #e8f0fe; border-color: #aecbfa; }
            .wcol-btn:active { box-shadow: inset 0 2px 5px rgba(0,0,0,.45); transform: translateY(1px); }
            .wcol-status { padding: 6px 8px; border-radius: 6px; border: 1px solid #dadce0; font-size: 11px; margin-top: 8px; }
            .wcol-sub { color: #5f6368; font-size: 11px; margin-top: 4px; line-height: 1.35; }
        `;

        ui.enableCb = el('input', { type: 'checkbox', id: 'wcol-enable-cb' });
        ui.dateSelect = el('select', { className: 'wcol-select' });
        ui.opacityVal = el('span', { textContent: '100%' });
        ui.opacitySlider = el('input', { type: 'range', min: '10', max: '100', step: '5', style: { width: '100%' } });
        ui.localSummary = el('div', { className: 'wcol-sub' });
        ui.reloadBtn = el('button', { className: 'wcol-btn', textContent: 'Refresh Session Token & Local Dates' });
        ui.status = el('div', { className: 'wcol-status', textContent: 'Ready.' });

        const toggleRow = el('label', {
            htmlFor: 'wcol-enable-cb',
            style: { display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600', cursor: 'pointer' }
        }, ui.enableCb, 'Enable COL 7cm Aerial Layer');

        tabPane.append(
            el('style', { textContent: css }),
            el('div', { className: 'wcol-wrap' },
                el('div', { className: 'wcol-hdr' },
                    el('span', { className: 'wcol-title', textContent: 'WME COL Basemap Assist' }),
                    el('span', { className: 'wcol-ver', textContent: `v${SCRIPT_VERSION}` })
                ),
                el('div', { className: 'wcol-card' },
                    el('div', { className: 'wcol-row' }, toggleRow),
                    el('div', { className: 'wcol-row' },
                        el('div', { className: 'wcol-lbl' }, el('span', { textContent: 'Local Capture Flight' })),
                        ui.dateSelect,
                        ui.localSummary
                    ),
                    el('div', { className: 'wcol-row' },
                        el('div', { className: 'wcol-lbl' }, el('span', { textContent: 'Layer Opacity' }), ui.opacityVal),
                        ui.opacitySlider
                    ),
                    el('div', { className: 'wcol-row' }, ui.reloadBtn),
                    ui.status
                ),
                el('div', {
                    className: 'wcol-sub',
                    textContent: 'Automatically feeds true local 7cm capture dates into WME Imagery Date Assist when installed. Session token is cached and never polled while idle.'
                })
            )
        );

        ui.enableCb.addEventListener('change', () => {
            setLayerEnabled(ui.enableCb.checked, true);
        });

        ui.dateSelect.addEventListener('change', async () => {
            state.selectedMode = ui.dateSelect.value || 'latest';
            state.enabled = true;
            state.manualOverride = true;
            saveSettings();
            await ensureTicket(false);
            await refreshViewportDatesIfEnabled(true, true);
            const eff = getEffectiveCaptureDateIso();
            updateSidebarStatus(eff ? `Showing local flight: ${eff}` : 'Updated flight selection.', 'ok');
            await syncLayerCheckbox();
            syncSidebarControls();
            broadcastProviderState(true);
        });

        ui.opacitySlider.addEventListener('input', () => {
            state.opacity = Math.min(1, Math.max(0.1, Number(ui.opacitySlider.value) / 100));
            ui.opacityVal.textContent = `${Math.round(state.opacity * 100)}%`;
            saveSettings();
            if (olLayer && state.enabled) olLayer.setOpacity(state.opacity);
        });

        ui.reloadBtn.addEventListener('click', async () => {
            try {
                updateSidebarStatus('Refreshing session token...', 'info');
                localDatesCache.clear();
                await ensureTicket(true);
                if (state.enabled) {
                    refreshTileLayer();
                    await refreshViewportDatesIfEnabled();
                }
                updateSidebarStatus('Session token refreshed.', 'ok');
            } catch (err) {
                updateSidebarStatus(`Refresh failed: ${err.message}`, 'err');
            }
        });

        syncSidebarControls();
    }

    // =========================================================================
    // Initialization (Pure Async WME SDK)
    // =========================================================================
    registerProviderBusListeners();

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
            isChecked: state.enabled
        });

        sdk.Events.on({
            eventName: 'wme-layer-checkbox-toggled',
            eventHandler: (e) => {
                // Guard strictly by checkbox name so other scripts' checkboxes never toggle COL
                if (suppressCheckboxEvent || !e || e.name !== LAYER_CHECKBOX_NAME) return;
                setLayerEnabled(Boolean(e.checked), true);
            }
        });

        sdk.Events.on({
            eventName: 'wme-map-move-end',
            eventHandler: () => {
                if (!state.enabled) return;
                if (moveDebounceTimer) clearTimeout(moveDebounceTimer);
                moveDebounceTimer = setTimeout(() => {
                    refreshViewportDatesIfEnabled();
                }, 100);
            }
        });

        await buildSidebarTab();

        if (state.enabled) {
            await setLayerEnabled(true, false);
        } else {
            broadcastProviderState(false);
        }
    }

    (function waitForSdk() {
        if (pageWin.SDK_INITIALIZED && typeof pageWin.SDK_INITIALIZED.then === 'function') {
            pageWin.SDK_INITIALIZED.then(init).catch((err) => console.error(`[${SCRIPT_NAME}] Init error:`, err));
        } else {
            setTimeout(waitForSdk, 250);
        }
    })();
})();
