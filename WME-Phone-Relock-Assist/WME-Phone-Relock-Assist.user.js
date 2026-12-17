// ==UserScript==
// @name         WME Phone Relock Assist
// @namespace    https://github.com/TxAgBQ
// @version      2026.12.17.01
// @description  Test build: shows whether a script on your phone can reach the WME SDK. Changes nothing on the map.
// @author       TxAgBQ
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @inject-into  auto
// @run-at       document-end
// @grant        none
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Phone-Relock-Assist/WME-Phone-Relock-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Phone-Relock-Assist/WME-Phone-Relock-Assist.user.js
// ==/UserScript==

(function () {
  'use strict';
  const VERSION = '2026.12.17.01';

  const banner = document.createElement('div');
  banner.style.cssText = 'position:fixed;left:8px;right:8px;top:60px;z-index:2147483647;padding:16px;' +
    'border-radius:12px;font:bold 20px sans-serif;text-align:center;color:#fff;background:#555;' +
    'box-shadow:0 4px 14px rgba(0,0,0,.5)';
  banner.addEventListener('click', () => banner.remove());
  document.body.appendChild(banner);

  function show(text, color) {
    banner.textContent = 'Phone Relock ' + VERSION + ': ' + text + ' (tap to close)';
    banner.style.background = color;
  }

  let tries = 0;
  async function check() {
    if (window.getWmeSdk && window.SDK_INITIALIZED) {
      try {
        await window.SDK_INITIALIZED;
        const sdk = window.getWmeSdk({ scriptId: 'wme-phone-relock-assist', scriptName: 'WME Phone Relock Assist', mode: 'async' });
        await sdk.Events.once({ eventName: 'wme-ready' });
        show('SDK ready', '#1b7f3b');
      } catch (e) {
        show('SDK error: ' + e.message, '#b3261e');
      }
      return;
    }
    if (++tries > 60) {
      show('script ran, SDK not found', '#b3261e');
      return;
    }
    setTimeout(check, 500);
  }

  show('script running, looking for SDK...', '#555');
  check();
})();
