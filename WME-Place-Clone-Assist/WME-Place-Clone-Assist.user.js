// ==UserScript==
// @name         WME Place Clone Assist
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.03.02
// @description  Clones the selected Google place into a new Waze place: copies its details, you click the pin spot and Entry Point, links it, runs WMEPH and ticks usual services. US, English WME. Never saves.
// @author       TxAgBQ
// @license      MIT
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/*user/*editor/*
// @exclude      https://beta.waze.com/*user/*editor/*
// @grant        none
// @updateURL    https://github.com/TxAgBQ/WME-Shared-Scripts/raw/refs/heads/main/WME-Place-Clone-Assist/WME-Place-Clone-Assist.user.js
// @downloadURL  https://github.com/TxAgBQ/WME-Shared-Scripts/raw/refs/heads/main/WME-Place-Clone-Assist/WME-Place-Clone-Assist.user.js
// ==/UserScript==

(function () {
  'use strict';
  const ID = 'wme-place-clone-assist';
  const NAME = 'WME Place Clone Assist';
  const MIN_LOCK_RANK = 2; // rank 2 = lock level 3
  // Services ticked by category. Only added, never removed.
  const BASE = ['RESTROOMS', 'AIR_CONDITIONING', 'PARKING_FOR_CUSTOMERS', 'CREDIT_CARDS', 'WHEELCHAIR_ACCESSIBLE'];
  const SERVICE_GROUPS = [
    { cats: ['HARDWARE_STORE', 'DEPARTMENT_STORE', 'SUPERMARKET_GROCERY'], services: [...BASE, 'CURBSIDE_PICKUP'] },
    { cats: ['RESTAURANT', 'FAST_FOOD', 'CAFE'], services: [...BASE, 'TAKE_AWAY'] },
    { cats: ['ARTS_AND_CRAFTS', 'BANK_FINANCIAL', 'SPORTING_GOODS', 'BOOKSTORE', 'PHOTOGRAPHY', 'CAR_DEALERSHIP', 'FASHION_AND_CLOTHING', 'CONVENIENCE_STORE', 'PERSONAL_CARE', 'PHARMACY', 'ELECTRONICS', 'FLOWERS', 'FURNITURE_HOME_STORE', 'GIFTS', 'GYM_FITNESS', 'JEWELRY', 'LAUNDRY_DRY_CLEAN', 'MUSIC_STORE', 'PET_STORE_VETERINARIAN_SERVICES', 'TOY_STORE', 'TRAVEL_AGENCY', 'CURRENCY_EXCHANGE', 'CAR_RENTAL', 'TELECOM', 'HOTEL', 'DOCTOR_CLINIC', 'HOSPITAL_URGENT_CARE'], services: BASE },
    { cats: ['GAS_STATION'], services: ['RESTROOMS', 'PARKING_FOR_CUSTOMERS', 'CREDIT_CARDS'] },
  ];
  const COLORS = { green: '#2e7d32', yellow: '#f9a825', red: '#c62828', grey: '#616161' };
  const STATES = { AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming' };
  // Google category text -> Waze category ID, for names that don't match as-is.
  const CATEGORY_ALIASES = [
    [/home improvement|hardware/, 'HARDWARE_STORE'], [/fast food|hamburger|sandwich|taco/, 'FAST_FOOD'],
    [/coffee|cafe|café/, 'CAFE'], [/restaurant|steak house|diner|pizza|barbecue/, 'RESTAURANT'],
    [/gas station|truck stop/, 'GAS_STATION'], [/grocery|supermarket/, 'SUPERMARKET_GROCERY'],
    [/convenience/, 'CONVENIENCE_STORE'], [/pharmacy|drug ?store/, 'PHARMACY'], [/bank|credit union/, 'BANK_FINANCIAL'],
    [/auto|car repair|tire|oil change|mechanic/, 'GARAGE_AUTOMOTIVE_SHOP'], [/car wash/, 'CAR_WASH'],
    [/hotel|motel|inn\b/, 'HOTEL'], [/church|mosque|synagogue|temple|worship/, 'RELIGIOUS_CENTER'],
    [/dentist|doctor|clinic|medical|urgent care|chiropract|optometr/, 'DOCTOR_CLINIC'],
  ];
  const WORDS = { road:'Rd', street:'St', drive:'Dr', boulevard:'Blvd', avenue:'Ave', lane:'Ln', court:'Ct', parkway:'Pkwy', circle:'Cir', highway:'Hwy', place:'Pl', trail:'Trl', freeway:'Fwy', expressway:'Expy', terrace:'Ter', north:'N', south:'S', east:'E', west:'W' };

  let sdk = null;
  let busy = false;
  let cancelPick = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(200); }
    return null;
  };

  function toast(text, color, stay) {
    let el = document.getElementById(ID + '-msg');
    if (!el) {
      el = document.createElement('div');
      el.id = ID + '-msg';
      el.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:10000;max-width:620px;padding:9px 16px;border-radius:6px;font:600 13px sans-serif;box-shadow:0 3px 10px rgba(0,0,0,.4);white-space:pre-line;cursor:pointer';
      el.onclick = () => el.remove();
      document.body.appendChild(el);
    }
    el.style.background = COLORS[color];
    el.style.color = color === 'yellow' ? '#000' : '#fff';
    el.textContent = text;
    clearTimeout(el._t);
    if (!stay) el._t = setTimeout(() => el.remove(), color === 'green' ? 7000 : 15000);
  }

  // ---------- reading the Google place that WME is showing ----------
  const panel = () => document.querySelector('#edit-panel');

  async function selectedGooglePlaceId() {
    try {
      const s = await sdk.Editing.getSelection();
      return s && s.objectType === 'googlePlace' ? String(s.ids[0]) : null;
    } catch (e) { return null; }
  }

  function parseDays(text) {
    const order = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const num = [1, 2, 3, 4, 5, 6, 0];
    if (/every ?day|all week|daily/i.test(text)) return num.slice();
    const out = [];
    for (const part of text.toLowerCase().split(/,|&|\band\b/)) {
      const names = part.match(/mon|tue|wed|thu|fri|sat|sun/g);
      if (!names) continue;
      let i = order.indexOf(names[0]);
      const end = order.indexOf(names[names.length - 1]);
      for (let n = 0; n < 7; n++) { out.push(num[i]); if (i === end) break; i = (i + 1) % 7; }
    }
    return out;
  }

  function readHours(p) {
    const hours = [];
    let skipped = 0;
    for (const item of p.querySelectorAll('wz-list-item')) {
      const t = item.innerText.replace(/\s+/g, ' ').trim();
      if (!/\b(mon|tue|wed|thu|fri|sat|sun|every ?day|daily)/i.test(t)) continue;
      const range = t.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
      const allDay = /all day|24 hours/i.test(t);
      const days = parseDays(t.replace(/\d.*$/, ''));
      if ((!range && !allDay) || !days.length) { skipped++; continue; }
      const pad = (s) => s.padStart(5, '0');
      hours.push({ days, fromHour: allDay ? '00:00' : pad(range[1]), toHour: allDay ? '00:00' : pad(range[2]) });
    }
    return { hours, skipped };
  }

  function readPanel() {
    const p = panel();
    if (!p) return null;
    const inputs = [...p.querySelectorAll('wz-text-input')];
    const nameBox = inputs.find((i) => /^name-English/i.test(i.getAttribute('name') || ''))
      || inputs.find((i) => /^name-/.test(i.getAttribute('name') || ''));
    const autos = [...p.querySelectorAll('wz-autocomplete')].map((a) => a.value).filter(Boolean);
    const category = autos.find((v) => String(v.id).startsWith('/geo/type/'));
    const address = autos.find((v) => v !== category);
    const values = inputs.filter((i) => !/^name-/.test(i.getAttribute('name') || '')).map((i) => String(i.value || '').trim());
    const radio = [...p.querySelectorAll('wz-radio-button')].find((r) => r.checked);
    return {
      name: String(nameBox?.value || '').trim(),
      address: String(address?.text || '').trim(),
      category: String(category?.text || '').trim(),
      url: values.find((v) => /^https?:\/\/|^[\w-]+(\.[\w-]+)+(\/|$)/i.test(v)) || '',
      phone: values.find((v) => /^[+(]?[\d][\d ().+-]{6,}$|^\(\d{3}\)/.test(v)) || '',
      status: radio ? String(radio.value) : '',
      alreadyLinked: /Linked Waze Places/i.test(p.innerText),
      ...readHours(p),
    };
  }

  // https://www.Lowes.com/ -> Lowes.com (any path is kept)
  const shortUrl = (u) => u.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');

  async function wazeCategory(googleText) {
    const all = await sdk.DataModel.Venues.getAllVenueCategories();
    const key = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
    const exact = all.find((c) => key(c.localizedName) === key(googleText));
    if (exact) return { id: exact.id, guessed: false };
    const t = googleText.toLowerCase();
    const alias = CATEGORY_ALIASES.find(([re, id]) => re.test(t) && all.some((c) => c.id === id));
    return alias ? { id: alias[1], guessed: false } : { id: 'OTHER', guessed: true };
  }

  // ---------- address ----------
  function parseAddress(text) {
    const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
    const i = parts.findIndex((s) => /^[A-Z]{2}(\s+\d{5}(-\d{4})?)?$/.test(s));
    if (i < 1) return null;
    const out = { state: STATES[parts[i].slice(0, 2)], city: parts[i - 1], houseNumber: '', street: '' };
    const lines = parts.slice(0, i - 1);
    const line = lines.find((s) => /^\d/.test(s)) || lines[0] || '';
    const clean = line.replace(/\s*(\b(ste|suite|unit|bldg|building)\b\.?|#)\s*[\w-]+$/i, '');
    const m = clean.match(/^(\d+[A-Za-z]?)\s+(.*)$/);
    out.houseNumber = m ? m[1] : '';
    out.street = m ? m[2] : clean;
    return out.state ? out : null;
  }

  function wazeStreetName(google) {
    const s = google
      .replace(/\b(Interstate( Highway)?|I)[ -](?=\d)/i, 'I-')
      .replace(/\b(Farm[- ]to[- ]Market( Road| Rd)?|FM)[ -](?=\d)/i, 'FM-')
      .replace(/\b(Ranch[- ]to[- ]Market( Road| Rd)?|Ranch Road|Ranch Rd|RM|RR)[ -](?=\d)/i, 'RM-')
      .replace(/\b(U\.?S\.?( Highway| Hwy)?)[ -](?=\d)/i, 'US-')
      .replace(/\b(State Highway|State Hwy|TX( Highway| Hwy)?)[ -](?=\d)/i, 'SH-')
      .replace(/\bCounty (Road|Rd)[ -](?=\d)/i, 'CR-');
    const w = s.split(/\s+/);
    return w.map((word, n) => {
      const k = word.toLowerCase().replace(/\.$/, '');
      const dir = /^(north|south|east|west)$/.test(k);
      if (!WORDS[k] || (dir && w.length < 3) || (!dir && n === 0)) return word;
      if (dir && n !== 0 && n !== w.length - 1) return word;
      return WORDS[k];
    }).join(' ');
  }

  async function setAddress(venueId, text) {
    const a = parseAddress(text);
    if (!a) return { street: '', note: 'address not understood' };
    const D = sdk.DataModel;
    const state = (await D.States.getAll()).find((s) => s.name === a.state);
    const cities = await D.Cities.getAll();
    let city = state && cities.find((c) => c.stateId === state.id && c.name.toLowerCase() === a.city.toLowerCase());
    if (state && !city) {
      const countryId = cities.find((c) => c.stateId === state.id)?.countryId ?? 235; // 235 = United States
      const args = { cityName: a.city, stateId: state.id, countryId };
      city = (await D.Cities.getCity(args)) || (await D.Cities.addCity(args));
    }
    if (!city) return { street: a.street, note: 'city not set' };

    const name = wazeStreetName(a.street);
    const key = (s) => wazeStreetName(s).toLowerCase().replace(/[^a-z0-9]/g, '');
    let street = (await D.Streets.getAll()).find((s) => s.cityId === city.id && s.name && key(s.name) === key(name));
    if (!street) street = await D.Streets.getStreet({ cityId: city.id, streetName: name });
    let note = '';
    if (!street) {
      street = await D.Streets.addStreet({ cityId: city.id, streetName: name });
      note = 'check the street name';
    }
    await D.Venues.updateAddress({ venueId, streetId: street.id, houseNumber: a.houseNumber });
    return { street: street.name || name, note };
  }

  // ---------- Google link (the SDK has no call for it, so use WME's own search box) ----------
  async function linkGooglePlace(venueId, placeId, query) {
    const add = await waitFor(() => panel()?.querySelector('.external-provider-add-new'));
    if (!add) return false;
    add.click();
    const box = await waitFor(() => panel()?.querySelector('.external-providers-control wz-autocomplete'));
    const input = box && await waitFor(() => box.shadowRoot?.querySelector('wz-text-input')?.shadowRoot?.querySelector('input'));
    if (!input) return false;
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    const item = await waitFor(() => [...box.querySelectorAll('wz-menu-item'), ...box.shadowRoot.querySelectorAll('wz-menu-item')]
      .find((i) => i.getAttribute('item-id') === placeId));
    if (!item) return false;
    item.click();
    await sleep(1500);
    const v = await sdk.DataModel.Venues.getById({ venueId });
    return !!v?.externalProviderIds?.includes(placeId);
  }

  // ---------- map clicks (pin, then Entry Point) ----------
  function pickPoint(prompt) {
    return new Promise((resolve) => {
      toast(prompt + '  Esc cancels.', 'grey', true);
      let done = false;
      let off = null;
      const finish = (v) => {
        if (done) return;
        done = true;
        cancelPick = null;
        document.removeEventListener('keydown', onKey, true);
        if (off) off();
        resolve(v);
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); } };
      document.addEventListener('keydown', onKey, true);
      off = sdk.Events.on({ eventName: 'wme-map-mouse-click', eventHandler: (e) => finish({ lon: e.lon, lat: e.lat }) });
      cancelPick = () => finish(null);
    });
  }

  // ---------- the clone ----------
  async function clonePlace() {
    if (cancelPick) { cancelPick(); return; }
    if (busy) return;
    busy = true;
    let venueId = null;
    try {
      const placeId = await selectedGooglePlaceId();
      const info = placeId && readPanel();
      if (!info?.name) { toast('Select a Google place first (its name could not be read).', 'red'); return; }
      const cancelled = () => toast('Clone cancelled. Nothing was created.', 'grey');
      const pin = await pickPoint('1 of 2: click where the Waze pin goes.');
      if (!pin) { cancelled(); return; }
      await sleep(400); // so a double-click doesn't also answer the second prompt
      const entry = await pickPoint('2 of 2: click the Entry Point.');
      if (!entry) { cancelled(); return; }
      toast('Cloning ' + info.name + '...', 'grey', true);
      await sleep(300);

      const V = sdk.DataModel.Venues;
      const warn = [];
      const cat = await wazeCategory(info.category);
      if (cat.guessed) warn.push('set the category (Google says "' + (info.category || 'nothing') + '")');
      venueId = String(await V.addVenue({ category: cat.id, geometry: { type: 'Point', coordinates: [pin.lon, pin.lat] } }));

      const step = async (label, fn) => {
        try { await fn(); } catch (e) { console.warn(NAME, label, e); warn.push(label); }
      };
      await step('name not set', () => V.updateVenue({ venueId, name: info.name }));
      if (info.url) await step('website not set', () => V.updateVenue({ venueId, url: shortUrl(info.url) }));
      if (info.phone) await step('phone not set', () => V.updateVenue({ venueId, phone: info.phone }));
      if (info.hours.length) await step('hours not set', () => V.updateVenue({ venueId, openingHours: info.hours }));
      if (info.skipped) warn.push('some hours could not be read');

      let street = '';
      await step('address not set', async () => {
        const r = await setAddress(venueId, info.address);
        street = r.street;
        if (r.note) warn.push(r.note);
      });
      await step('Entry Point not set', () => V.replaceNavigationPoints({
        venueId,
        navigationPoints: [{ name: '', isEntry: true, isExit: true, isPrimary: true, point: { type: 'Point', coordinates: [entry.lon, entry.lat] } }],
      }));

      await sdk.Editing.setSelection({ selection: { ids: [venueId], objectType: 'venue' } });
      let linked = false;
      await step('Google link failed', async () => { linked = await linkGooglePlace(venueId, placeId, info.name + ', ' + info.address); });
      if (!linked && !warn.includes('Google link failed')) warn.push('Google link failed');

      const ph = await waitFor(() => document.getElementById('runWMEPH'), 3000);
      if (ph) { ph.click(); await sleep(3000); } else warn.push('WMEPH button not found');

      // If WMEPH knows the chain and its website differs from Google's, take WMEPH's.
      const pnhUrl = ph && document.getElementById('WMEPH_UrlMismatch');
      if (pnhUrl && /use pnh url/i.test(pnhUrl.innerText)) { pnhUrl.click(); await sleep(1500); }

      // After WMEPH, so the category it settled on decides the list.
      await step('services not set', async () => {
        const v = await V.getById({ venueId });
        const group = SERVICE_GROUPS.find((g) => g.cats.includes(v.categories?.[0]));
        if (!group) return;
        const have = v.services || [];
        const add = group.services.filter((x) => !have.includes(x));
        if (add.length) await V.updateVenue({ venueId, services: [...have, ...add] });
      });

      await step('lock not set', async () => {
        const v = await V.getById({ venueId });
        if ((v.lockRank ?? 0) < MIN_LOCK_RANK) await V.updateVenue({ venueId, lockRank: MIN_LOCK_RANK });
        const after = await V.getById({ venueId });
        if ((after.lockRank ?? 0) < MIN_LOCK_RANK) throw new Error('lock stayed low');
      });

      if (info.status && info.status !== 'OPERATIONAL') warn.push('Google shows it as closed');
      if (info.alreadyLinked) warn.push('Google place already had a linked Waze place, check for a duplicate');

      const lead = (street || 'New place') + ': ' + info.name + ' cloned. Check it, then save.';
      toast(warn.length ? lead + '\nLook at: ' + warn.join('; ') + '.' : lead, warn.length ? 'yellow' : 'green');
    } catch (e) {
      console.error(NAME, e);
      toast((venueId ? 'Clone stopped part way (Undo removes it): ' : 'Clone failed: ') + e.message, 'red');
    } finally {
      busy = false;
    }
  }

  // ---------- button ----------
  // The button sits in a strip under the details, so the panel's scroll area is shortened to make room.
  // Called with no button, it puts the panel back the way it was.
  function fitPanel(p, wrap) {
    const c = p && p.querySelector(':scope > .contents');
    if (!c) return;
    if (wrap) {
      c.style.height = `calc(100% - ${wrap.offsetHeight || 44}px)`;
      c.dataset.pcaFit = '1';
    } else if (c.dataset.pcaFit) {
      c.style.height = '';
      delete c.dataset.pcaFit;
    }
  }

  async function syncButton() {
    const p = panel();
    const wrap = document.getElementById(ID);
    if (!p || !(await selectedGooglePlaceId())) { if (wrap) wrap.remove(); fitPanel(p, null); return; }
    if (wrap && p.contains(wrap)) { fitPanel(p, wrap); return; }
    if (wrap) wrap.remove();
    if (document.getElementById(ID)) return;
    const box = document.createElement('div');
    box.id = ID;
    box.style.cssText = 'padding:6px 16px';
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Clone to Waze';
    const up = '0 3px 6px rgba(0,0,0,.35)';
    b.style.cssText = 'width:100%;padding:7px;border:0;border-radius:6px;background:#0099ff;color:#fff;font-weight:700;cursor:pointer;box-shadow:' + up;
    const press = (down) => {
      b.style.boxShadow = down ? 'inset 0 3px 7px rgba(0,0,0,.5)' : up;
      b.style.transform = down ? 'translateY(2px)' : '';
    };
    b.addEventListener('mousedown', () => press(true));
    b.addEventListener('mouseup', () => press(false));
    b.addEventListener('mouseleave', () => press(false));
    b.addEventListener('click', clonePlace);
    box.appendChild(b);
    p.appendChild(box);
    fitPanel(p, box);
  }

  async function init() {
    sdk = await window.getWmeSdk({ scriptId: ID, scriptName: NAME, mode: 'async' });
    await sdk.Events.once({ eventName: 'wme-ready' });
    setInterval(syncButton, 700);
    console.log(NAME, 'ready');
  }

  window.SDK_INITIALIZED.then(init).catch((e) => console.error(NAME, e));
})();
