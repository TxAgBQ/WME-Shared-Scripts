// ==UserScript==
// @name         WME URComments-Enhanced Patch
// @namespace    https://greasyfork.org/users/820296-txagbq
// @version      2026.12.02.03
// @description  Unofficial temporary fix so URComments-Enhanced (URC-E) can find the comment box again after the WME beta class name changes. Requires URC-E.
// @author       TxAgBQ
// @license      MIT
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/user/*
// @exclude      https://www.waze.com/*/user/*
// @grant        none
// @run-at       document-end
// @updateURL    https://github.com/TxAgBQ/WME-Shared-Scripts/raw/refs/heads/main/WME-URComments-Enhanced-Patch/WME-URComments-Enhanced-Patch.user.js
// @downloadURL  https://github.com/TxAgBQ/WME-Shared-Scripts/raw/refs/heads/main/WME-URComments-Enhanced-Patch/WME-URComments-Enhanced-Patch.user.js
// ==/UserScript==

/*
 * The WME beta renamed the classes in the UR discussion area (for example
 * "new-comment-form" became "newCommentForm--xxxxx"). URC-E still looks for the
 * old names. This adds the old names back next to the new ones. It does not
 * change URC-E, touch map data, or send anything.
 *
 * It uses no WME SDK, W or OpenLayers calls: it is plain DOM work only.
 * On an editor build that still has the old names, it does nothing.
 * Remove it once URC-E is officially updated.
 */

(function urcePatch() {
    'use strict';

    // New name (before the "--hash" suffix) -> old name URC-E expects
    const ALIASES = {
        conversationView: 'conversation-view',
        commentList: 'comment-list',
        comment: 'comment',
        commentTitle: 'comment-title',
        username: 'username',
        reporter: 'reporter',
        date: 'date',
        text: 'text',
        newCommentForm: 'new-comment-form',
        newCommentText: 'new-comment-text',
        sendButton: 'send-button'
    };
    const HASHED = /^([A-Za-z]+)--[A-Za-z0-9_-]+$/;
    const watchedLists = new WeakSet();

    function addOldName(el) {
        const wanted = [];
        el.classList.forEach(cls => {
            const match = HASHED.exec(cls);
            if (match && Object.prototype.hasOwnProperty.call(ALIASES, match[1])) {
                wanted.push(ALIASES[match[1]]);
            }
        });
        // Only add what's missing, so the attribute observer can't loop
        wanted.forEach(name => { if (!el.classList.contains(name)) el.classList.add(name); });
    }

    function patchTree(root) {
        if (root.classList) addOldName(root);
        root.querySelectorAll('[class*="--"]').forEach(addOldName);
    }

    // URC-E watches the comment list and reads a new comment right away, so our
    // watcher on the same list has to be registered before URC-E's.
    function watchList(list) {
        if (watchedLists.has(list)) return;
        watchedLists.add(list);
        new MutationObserver(() => patchTree(list)).observe(list, { childList: true });
    }

    function patchConversations(overlay) {
        overlay.querySelectorAll('.conversation.section').forEach(section => {
            patchTree(section);
            section.querySelectorAll('.comment-list').forEach(watchList);
        });
    }

    function start(overlay) {
        new MutationObserver(() => patchConversations(overlay))
            .observe(overlay, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        patchConversations(overlay);
        console.log('WME URComments-Enhanced Patch: running');
    }

    (function waitForOverlay(tries) {
        const overlay = document.querySelector('.overlay-container');
        if (overlay) start(overlay);
        else if (tries < 600) setTimeout(waitForOverlay, 200, tries + 1);
        else console.warn('WME URComments-Enhanced Patch: panel area not found, patch not running');
    }(0));
}());
