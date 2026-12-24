// ==UserScript==
// @name         iPhone UR Assist Closer
// @namespace    https://github.com/TxAgBQ
// @version      2026.12.23.01
// @description  Companion to iPhone UR Assist: posts the reply, closes and saves each UR you ticked in its Sweep preview.
// @author       TxAgBQ
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @inject-into  auto
// @run-at       document-end
// @grant        none
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/iPhone-UR-Assist/iPhone-UR-Assist-Closer.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/iPhone-UR-Assist/iPhone-UR-Assist-Closer.user.js
// ==/UserScript==

// Does nothing by itself. It only acts when you tap "Close" on the iPhone UR Assist list (&iphoneur=1).
// It is separate because it needs the WME SDK, which a script with GM permissions cannot reach in Safari.
(function () {
  'use strict';
  const VERSION = '2026.12.23.01';
  if (new URLSearchParams(location.search).get('iphoneur') !== '1') return;

  const MAP_TEAM_RE = /^\s*thank you for your report\.\s*could you share what issue you encountered during your drive/i;
  let sdk = null, running = false, stop = false;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
  const log = data => document.dispatchEvent(new CustomEvent('iua-log', { detail: JSON.stringify(data) }));

  async function startSdk() {
    if (sdk) return;
    for (let i = 0; !(window.getWmeSdk && window.SDK_INITIALIZED); i++) {
      if (i > 200) throw new Error('WME SDK not found');
      await sleep(150);
    }
    await window.SDK_INITIALIZED;
    const s = window.getWmeSdk({ scriptId: 'iphone-ur-assist-closer', scriptName: 'iPhone UR Assist Closer', mode: 'async' });
    if (!(await s.State.isReady())) await s.Events.once({ eventName: 'wme-ready' });
    sdk = s;
  }

  // Returns why it was left alone, or '' when it was closed and saved. Throws when something needs you to look.
  async function closeOne(job) {
    const api = sdk.DataModel.MapUpdateRequests;
    const id = job.id;
    await sdk.Map.setMapCenter({ lonLat: { lon: job.lon, lat: job.lat }, zoomLevel: 16 });
    let ur = null;
    for (let i = 0; !ur && i < 40; i++) {
      ur = await api.getById({ mapUpdateRequestId: id }).catch(() => null);
      if (!ur) await sleep(500);
    }
    if (!ur) return 'did not load';
    if (!ur.isOpen) return 'already closed';

    // Last look at the conversation, so a reply that just arrived is never closed over
    const details = await withTimeout(api.getUpdateRequestDetails({ mapUpdateRequestId: id }), 8000, 'could not read comments');
    const comments = details?.comments || [];
    if (comments.length !== job.seen) return 'new comment since the preview';
    if (job.cat === 'mt' && !comments.every(c => /^map_team$/i.test(c.userName || '') || MAP_TEAM_RE.test(c.text || ''))) return 'not only Map Team';

    try {
      await withTimeout(api.addComment({ mapUpdateRequestId: id, text: job.text }), 10000, 'send timed out');
    } catch (first) {
      // Look before sending again, so the reply is never posted twice
      const again = await withTimeout(api.getUpdateRequestDetails({ mapUpdateRequestId: id }), 8000, first.message);
      if ((again?.comments || []).length === job.seen) await withTimeout(api.addComment({ mapUpdateRequestId: id, text: job.text }), 10000, first.message);
    }
    await withTimeout(api.updateResolutionState({ mapUpdateRequestId: id, resolutionState: job.state }), 8000, 'reply sent, but closing timed out');
    await withTimeout(sdk.Editing.save(), 20000, 'reply sent and UR closed, but saving timed out');
    return '';
  }

  async function run(jobs) {
    if (running) return;
    running = true; stop = false;
    let closed = 0, n = 0, problem = '';
    try {
      log({ status: 'Waiting for WME' });
      await withTimeout(startSdk(), 60000, 'WME took too long to load');
      if (await sdk.Editing.getUnsavedChangesCount()) throw new Error('WME has unsaved changes. Save or undo them first.');
      for (const job of jobs) {
        if (stop) break;
        log({ status: `Closing ${++n}/${jobs.length}` });
        const why = await closeOne(job);
        if (!why) closed++;
        log({ id: job.id, ok: !why, why });
      }
    } catch (e) {
      // Stop at the first failure: carrying on could leave a row of half-closed reports
      problem = `Stopped: ${e.message}. Check ${n ? `#${jobs[n - 1].id}` : 'WME'} before sweeping again.`;
      if (n) log({ id: jobs[n - 1].id, ok: false, why: e.message });
    }
    running = false;
    log({ finished: true, status: problem || (stop ? `Stopped by you after ${closed}.` : '') });
  }

  document.addEventListener('iua-ping', () => document.dispatchEvent(new CustomEvent('iua-pong', { detail: VERSION })));
  document.addEventListener('iua-stop', () => { stop = true; });
  document.addEventListener('iua-close', e => {
    let jobs;
    try { jobs = JSON.parse(e.detail).jobs; } catch { return; }
    if (Array.isArray(jobs)) run(jobs);
  });
})();
