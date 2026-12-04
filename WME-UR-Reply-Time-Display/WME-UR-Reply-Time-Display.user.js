// ==UserScript==
// @name         WME UR Reply Time Display
// @author       TxAgBQ
// @namespace    https://greasyfork.org/en/users/820296-txagbq/
// @version      2026.12.04.01
// @description  Appends 12-hour AM/PM times to UR replies, adds day of week to header dates, and displays exact relative hours up to 96 hr.
// @license      MIT
// @homepageURL  https://greasyfork.org/en/scripts/594457-wme-ur-reply-time-display
// @supportURL   https://greasyfork.org/en/scripts/594457-wme-ur-reply-time-display/feedback
// @match        https://www.waze.com/*editor*
// @match        https://beta.waze.com/*editor*
// @grant        unsafeWindow
// @run-at       document-idle
// @updateURL    https://update.greasyfork.org/scripts/594457/WME%20UR%20Reply%20Time%20Display.meta.js
// @downloadURL  https://update.greasyfork.org/scripts/594457/WME%20UR%20Reply%20Time%20Display.user.js
// ==/UserScript==

/* global SDK_INITIALIZED, getWmeSdk */

(function () {
  'use strict';

  const TAG = '[URReplyTime]';

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Helper 1: Convert full date strings -> "18 Sep 26" / "22 Sep 26"
  function formatShortDate(dateStr) {
    return dateStr.replace(
      /^(?:(?:[A-Za-z]{3}\s+)?([A-Za-z]+)\s+0?(\d+),?\s+\d{2}(\d{2})|0?(\d+)\s+([A-Za-z]+)\s+\d{2}(\d{2}))$/,
      function (match, m1, d1, y1, d2, m2, y2) {
        var day = d1 || d2;
        var month = m1 || m2;
        var year = y1 || y2;
        return day + ' ' + month.substring(0, 3) + ' ' + year;
      }
    );
  }

  // Helper 2: Format header date with Day of Week -> "Sat 19 Sep 26"
  function formatHeaderDate(epochMs) {
    const d = new Date(epochMs);
    const dayOfWeek = DAYS[d.getDay()];
    const day = d.getDate();
    const month = MONTHS[d.getMonth()];
    const year = String(d.getFullYear()).slice(-2);
    return `${dayOfWeek} ${day} ${month} ${year}`;
  }

  // Helper 3: Format relative time ("(72 hr)" vs "(5 d)") from exact epoch timestamp
  function getRelativeTimeString(epochMs) {
    var diffMs = Date.now() - epochMs;
    var diffHours = Math.floor(diffMs / (1000 * 60 * 60));

    if (diffHours >= 0 && diffHours <= 96) {
      return '(' + diffHours + ' hr)';
    } else {
      var diffDays = Math.floor(diffHours / 24);
      return '(' + diffDays + ' d)';
    }
  }

  // Helper 4: Convert timestamp to 12-hour AM/PM format ("4:00 PM")
  function formatTime12(epochMs) {
    const d = new Date(epochMs);
    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // convert 0 to 12
    return hours + ':' + minutes + ' ' + ampm;
  }

  function initScript() {
    console.log(TAG, 'initScript() running');

    let wmeSDK;
    try {
      wmeSDK = unsafeWindow.getWmeSdk({
        scriptId: 'wme-ur-reply-time-display',
        scriptName: 'WME UR Reply Time Display',
        mode: 'async'
      });
    } catch (e) {
      console.error(TAG, 'getWmeSdk() threw an error:', e);
      return;
    }

    const style = document.createElement('style');
    style.textContent = `
      .comment-title {
        display: flex !important;
        width: 100% !important;
        justify-content: space-between !important;
        align-items: baseline !important;
      }
      .comment-title .date {
        white-space: nowrap;
        margin-left: 8px;
      }
    `;
    document.head.appendChild(style);

    function getW() {
      if (typeof unsafeWindow !== 'undefined' && unsafeWindow.W) return unsafeWindow.W;
      if (typeof window !== 'undefined' && window.W) return window.W;
      return null;
    }

    function getOpenURId() {
      const W = getW();
      if (!W || !W.map) return { id: null, reason: 'no W.map' };
      const urLayer = W.map.getLayerByName('update_requests');
      if (!urLayer) return { id: null, reason: '"update_requests" layer not found' };
      for (const m of urLayer.features) {
        if (m.attributes && m.attributes.wazeFeature && m.attributes.wazeFeature.isSelected) {
          return { id: m.attributes.wazeFeature.id, reason: 'ok', featureCount: urLayer.features.length };
        }
      }
      return { id: null, reason: 'no feature isSelected', featureCount: urLayer.features.length };
    }

    const ownSessionCache = {};
    const inFlight = {};
    const lastFetch = {};
    function prefetchSession(urId, refresh) {
      if (inFlight[urId] || (ownSessionCache[urId] && !refresh)) return;
      if (refresh && Date.now() - (lastFetch[urId] || 0) < 1000) return;
      lastFetch[urId] = Date.now();
      inFlight[urId] = true;
      wmeSDK.DataModel.MapUpdateRequests.getUpdateRequestDetails({ mapUpdateRequestId: urId })
        .then(function (details) {
          inFlight[urId] = false;
          if (details) {
            ownSessionCache[urId] = details;
            processReplyDates();
          }
        })
        .catch(function (e) {
          inFlight[urId] = false;
          console.error(TAG, 'getUpdateRequestDetails failed for urId =', urId, e);
        });
    }

    const retryCounts = {};
    function scheduleRetry(urId) {
      retryCounts[urId] = (retryCounts[urId] || 0) + 1;
      setTimeout(processReplyDates, 400);
    }

    function processReplyDates() {
      const W = getW();
      if (!W || !W.map) return;

      const { id: urId } = getOpenURId();
      if (!urId) return;

      prefetchSession(urId);

      let sessionDetails = ownSessionCache[urId] || null;
      let comments = sessionDetails ? sessionDetails.comments : null;

      if (!comments && W.model && W.model.updateRequestSessions) {
        const session = W.model.updateRequestSessions.objects[urId];
        if (session && session.attributes && session.attributes.comments) {
          comments = session.attributes.comments;
        }
      }

      // 1. Process Top Header -> "Submitted on: Sat 19 Sep 26 4:00 PM (72 hr)"
      const headerReportedDiv = document.querySelector('[data-testid="issue-panel-header-reported"]');
      if (headerReportedDiv) {
        const rawHeaderText = headerReportedDiv.textContent.trim();
        const match = rawHeaderText.match(/Submitted on:\s*([^()]+)/i);
        if (match) {
          const rawDateStr = match[1].trim().replace(',', '');
          const headerDateObj = new Date(rawDateStr);
          if (!isNaN(headerDateObj.getTime())) {
            const epoch = headerDateObj.getTime();
            const headerDate = formatHeaderDate(epoch);
            const time12 = formatTime12(epoch);
            const relativeStr = getRelativeTimeString(epoch);

            const expectedHeader = `Submitted on: ${headerDate} ${time12} ${relativeStr}`;
            if (headerReportedDiv.textContent !== expectedHeader) {
              headerReportedDiv.textContent = expectedHeader;
            }
          }
        }
      }

      if (!comments) {
        scheduleRetry(urId);
        return;
      }
      retryCounts[urId] = 0;

      // 2. Process Comment Spans and URC-E relative tags
      const dateSpans = document.querySelectorAll('.comment-title span.date');
      // More replies on screen than we saved (one was just posted): read them again
      if (dateSpans.length > comments.length) prefetchSession(urId, true);
      if (dateSpans.length > 0) {
        dateSpans.forEach((span, index) => {
          const comment = comments[index];
          if (!comment || typeof comment.createdOn !== 'number') return;

          const rawDate = span.textContent.split('·')[0].trim();
          const shortDate = formatShortDate(rawDate);
          const formattedCommentStr = shortDate + ' \u00B7 ' + formatTime12(comment.createdOn);

          if (!span.hasAttribute('data-time-added') || span.textContent !== formattedCommentStr) {
            span.textContent = formattedCommentStr;
            span.setAttribute('data-time-added', '1');
          }

          // Force URC-E relative tag to match calculated hours/days
          const commentParent = span.closest('.comment, .issue-panel, .conversation-item') || span.parentElement;
          if (commentParent) {
            const urceDiv = commentParent.querySelector('div.date.urce');
            if (urceDiv) {
              // No parentheses on reply ages: "40 d" / "5 hr"
              const relText = getRelativeTimeString(comment.createdOn).replace(/[()]/g, '');
              if (urceDiv.textContent !== relText) {
                urceDiv.textContent = relText;
              }
              matchStyle(urceDiv, span);
            }
          }
        });
      }

      // 3. Process Closed Details Line
      const closedDiv = document.querySelector('.close-details .date');
      if (closedDiv && W.model.mapUpdateRequests) {
        const ur = W.model.mapUpdateRequests.objects[urId];
        const resolvedOn = ur && ur.attributes && ur.attributes.resolvedOn;
        if (typeof resolvedOn === 'number') {
          const rawClosedDate = closedDiv.textContent.split('·')[0].trim();
          const formattedClosedStr = formatShortDate(rawClosedDate) + ' \u00B7 ' + formatTime12(resolvedOn);
          if (!closedDiv.hasAttribute('data-time-added') || closedDiv.textContent !== formattedClosedStr) {
            closedDiv.textContent = formattedClosedStr;
            closedDiv.setAttribute('data-time-added', '1');
          }
        }
      }
    }

    // Give the reply age the same color and font as the reply date beside it
    function matchStyle(el, refEl) {
      const ref = getComputedStyle(refEl);
      const cur = getComputedStyle(el);
      ['color', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight'].forEach(function (prop) {
        if (cur[prop] !== ref[prop]) el.style.setProperty(prop.replace(/[A-Z]/g, '-$&').toLowerCase(), ref[prop], 'important');
      });
    }

    let debounceTimer = null;
    function debouncedProcess() {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(processReplyDates, 150);
    }

    let observer = null;
    let observedNode = null;
    function attachLayerObserver() {
      const W = getW();
      if (!W || !W.map) return;
      const urLayer = W.map.getLayerByName('update_requests');
      if (!urLayer || !urLayer.renderer || !urLayer.renderer.vectorRoot) return;

      const currentNode = urLayer.renderer.vectorRoot;
      if (currentNode === observedNode && observedNode.isConnected) {
        return;
      }

      if (observer) observer.disconnect();
      observer = new MutationObserver(debouncedProcess);
      observer.observe(currentNode, {
        childList: true,
        attributes: true,
        characterData: true,
        subtree: true
      });
      observedNode = currentNode;
      processReplyDates();
    }

    const fallbackObserver = new MutationObserver(debouncedProcess);
    fallbackObserver.observe(document.body, { childList: true, subtree: true });

    function isURPanelOpen() {
      return !!document.querySelector('#ISSUE_WINDOW_UPDATE_REQUEST');
    }

    setInterval(function () {
      if (isURPanelOpen()) {
        processReplyDates();
        attachLayerObserver();
      }
    }, 1000);

    wmeSDK.Events.on({
      eventName: 'wme-selection-changed',
      eventHandler: function () {
        debouncedProcess();
        attachLayerObserver();
      }
    });

    attachLayerObserver();
    processReplyDates();
  }

  unsafeWindow.SDK_INITIALIZED.then(initScript).catch(function (e) {
    console.error(TAG, 'SDK_INITIALIZED promise rejected:', e);
  });
})();
