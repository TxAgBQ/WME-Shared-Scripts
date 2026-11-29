// ==UserScript==
// @name         WME Segment Capitalization Assist
// @namespace    https://github.com/TxAgBQ/WME-Shared-Scripts
// @version      2026.11.29.05
// @description  Stops WME's street name autocapitalize from changing FM-123 into Fm-123 (also US, SH, CR, etc). Keeps primary and alternate street names exactly as typed.
// @author       TxAgBQ
// @license      MIT
// @homepageURL  https://github.com/TxAgBQ/WME-Shared-Scripts/tree/main/WME-Segment-Capitalization-Assist
// @supportURL   https://github.com/TxAgBQ/WME-Shared-Scripts/issues
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/user/editor*
// @exclude      https://beta.waze.com/user/editor*
// @grant        none
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Segment-Capitalization-Assist/WME-Segment-Capitalization-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Segment-Capitalization-Assist/WME-Segment-Capitalization-Assist.user.js
// ==/UserScript==

(function () {
    'use strict';

    const SCRIPT_ID = 'wme-segment-capitalization-assist';
    const SCRIPT_NAME = 'WME Segment Capitalization Assist';
    let sdk = null;

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const norm = s => String(s || '').replace(/\s+/g, ' ').trim();

    // Green notice (same color scheme as my other scripts: green = it worked),
    // shown just under the street name in the edit panel
    function toast(text) {
        const el = document.createElement('div');
        el.textContent = text;
        el.style.cssText = 'position:fixed;z-index:100000;padding:4px 10px;border-radius:6px;color:#fff;' +
            'font:600 12px sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4);pointer-events:none;' +
            'background:#2e7d32;max-width:300px';
        const anchor = document.querySelector('#edit-panel .address-edit-view .full-address-container') ||
            document.querySelector('#edit-panel .address-edit');
        const r = anchor && anchor.getBoundingClientRect();
        if (r && r.width) {
            el.style.left = Math.round(r.left) + 'px';
            el.style.top = Math.round(r.bottom + 4) + 'px';
        } else { // edit panel not showing: bottom center
            el.style.left = '50%'; el.style.bottom = '60px'; el.style.transform = 'translateX(-50%)';
        }
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 3500);
    }

    const STREET_AC_SELECTOR = 'wz-autocomplete.street-name, wz-autocomplete.alt-street-name';

    function getInput(ac) {
        if (!ac || !ac.shadowRoot) return null;
        const wt = ac.shadowRoot.querySelector('wz-text-input');
        return wt && wt.shadowRoot ? wt.shadowRoot.querySelector('input') : null;
    }

    // What the user actually typed in each street box. WME can rewrite the box itself
    // (e.g. when Enter is pressed), so the last typed text is remembered here.
    const typedMemory = new WeakMap();

    // Text to protect: remembered typing, unless the user has since changed the box
    function getTyped(ac) {
        const inp = getInput(ac);
        if (!inp) return null;
        const cur = inp.value;
        const mem = typedMemory.get(ac);
        return mem && mem.toLowerCase() === cur.toLowerCase() ? mem : cur;
    }

    // Put the typed text back into the box and WME's own value before it is applied
    function reassert(ac) {
        const inp = getInput(ac);
        const typed = norm(getTyped(ac));
        if (!inp || !typed || typed === typed.toLowerCase()) return;
        const v = ac.value;
        if (v && v.id == null && v.text !== typed && String(v.text || '').toLowerCase() === typed.toLowerCase()) {
            ac.value = { id: null, text: typed };
        }
        if (inp.value !== typed && inp.value.toLowerCase() === typed.toLowerCase()) inp.value = typed;
    }

    function onInput(e) {
        const path = e.composedPath ? e.composedPath() : [];
        const ac = path.find(n => n.matches && n.matches(STREET_AC_SELECTOR));
        if (ac && path[0] && typeof path[0].value === 'string') typedMemory.set(ac, path[0].value);
    }

    async function getSelectedSegmentIds() {
        const sel = await sdk.Editing.getSelection();
        return sel && sel.objectType === 'segment' ? sel.ids.slice() : [];
    }

    async function findOrAddStreet(name, cityId) {
        const find = async () => (await sdk.DataModel.Streets.getAll())
            .find(s => s.name === name && s.cityId === cityId);
        let st = await find();
        if (!st) {
            sdk.DataModel.Streets.addStreet({ streetName: name, cityId: cityId });
            await sleep(150);
            st = await find();
        }
        return st;
    }

    // True when WME changed only the capitalization of what was typed
    const caseOnlyDiff = (name, typed) =>
        !!name && name !== typed && name.toLowerCase() === typed.toLowerCase();

    // After WME applies the address, put the typed text back if only the case changed
    async function restoreCase(typed, segmentIds, isAlt) {
        let fixed = 0;
        for (let attempt = 0; attempt < 6 && !fixed; attempt++) {
            await sleep(400);
            for (const segmentId of segmentIds) {
                const seg = await sdk.DataModel.Segments.getById({ segmentId });
                if (!seg) continue;
                let primaryId = seg.primaryStreetId;
                const altIds = (seg.alternateStreetIds || []).slice();
                let changed = false;

                if (!isAlt && primaryId != null) {
                    const cur = await sdk.DataModel.Streets.getById({ streetId: primaryId });
                    if (cur && caseOnlyDiff(cur.name, typed)) {
                        const st = await findOrAddStreet(typed, cur.cityId);
                        if (st) { primaryId = st.id; changed = true; }
                    }
                }
                if (isAlt) {
                    for (let i = 0; i < altIds.length; i++) {
                        const cur = await sdk.DataModel.Streets.getById({ streetId: altIds[i] });
                        if (cur && caseOnlyDiff(cur.name, typed)) {
                            const st = await findOrAddStreet(typed, cur.cityId);
                            if (st) { altIds[i] = st.id; changed = true; }
                        }
                    }
                }
                if (changed) {
                    sdk.DataModel.Segments.updateAddress({
                        segmentId, primaryStreetId: primaryId, alternateStreetIds: altIds
                    });
                    fixed++;
                }
            }
        }
        if (fixed) toast(typed + ': kept as typed' + (isAlt ? ' (alternate)' : '') +
            ' (' + fixed + ' segment' + (fixed > 1 ? 's' : '') + ')');
    }

    // Called in the capture phase, before WME applies (and changes) the name
    function onApply(form) {
        const isAlt = form.classList.contains('alt-streets-form');
        const ac = form.querySelector(isAlt ? 'wz-autocomplete.alt-street-name' : 'wz-autocomplete.street-name');
        reassert(ac);
        const typed = norm(getTyped(ac));
        if (!typed || typed === typed.toLowerCase()) return; // nothing worth protecting
        getSelectedSegmentIds()
            .then(ids => ids.length ? restoreCase(typed, ids, isAlt) : null)
            .catch(e => console.warn(SCRIPT_NAME, e));
    }

    // Tab / clicking away: WME rewrites the box when it loses focus, so put the typed text back
    function onFocusOut(e) {
        const path = e.composedPath ? e.composedPath() : [];
        const ac = path.find(n => n.matches && n.matches(STREET_AC_SELECTOR));
        if (!ac) return;
        [50, 200, 500].forEach(ms => setTimeout(() => reassert(ac), ms));
    }

    const FORM_SELECTOR = '#edit-panel form.address-form, #edit-panel form.alt-streets-form';

    function onClick(e) {
        const path = e.composedPath ? e.composedPath() : [];
        const btn = path.find(n => n.classList && n.classList.contains('save-button'));
        const form = btn && btn.closest && btn.closest(FORM_SELECTOR);
        if (form) onApply(form);
    }

    function onKeydown(e) {
        if (e.key !== 'Enter') return;
        const path = e.composedPath ? e.composedPath() : [];
        const ac = path.find(n => n.matches && n.matches(STREET_AC_SELECTOR));
        const form = ac && ac.closest(FORM_SELECTOR);
        if (!form) return;
        onApply(form);
        // WME rewrites the box after Enter: put the typed text back
        setTimeout(() => reassert(ac), 150);
    }

    async function init() {
        if (window.SDK_INITIALIZED) await window.SDK_INITIALIZED;
        sdk = getWmeSdk({ scriptId: SCRIPT_ID, scriptName: SCRIPT_NAME, mode: 'async' });
        if (sdk.State && sdk.State.isReady === false) {
            await sdk.Events.once({ eventName: 'wme-ready' });
        }
        document.addEventListener('input', onInput, true);
        document.addEventListener('focusout', onFocusOut, true);
        document.addEventListener('click', onClick, true);
        document.addEventListener('keydown', onKeydown, true);
        console.log(SCRIPT_NAME + ' loaded');
    }

    init().catch(e => console.error(SCRIPT_NAME + ' failed to start', e));
})();
