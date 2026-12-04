# WME Place Assist

A Waze Map Editor userscript by TxAgBQ. Works in WME production and beta.

## What it does

A small floating bar flags Waze places on your screen that are linked to Google places marked **permanently closed**, so you can review and delete them without leaving the map.

- **Grey**: nothing to do, or you are zoomed out below level 17 (places are not loaded there).
- **Red** with a count: places where *every* Google link is permanently closed.
- **Amber** with a count: places where only *some* Google links are bad (closed, or far away, for example 1 of 2). The place is kept and only the bad link is removed.
- **Mile markers**: highway mile marker places are red too. They are found by name (a point place, category Other, no Google link, and a name or alias that ends in "Mile Marker 236", "Mile Post 236", "Milepost 236" or "MM 236"), so businesses with similar names are left alone. They start checked and Fix deletes them.
- **Far links**: a Google link whose location is more than 400 m from the Waze place (for areas, from the nearest edge of the outline) is probably a wrong match. Closed and far links are both "bad". If *every* link on a place is bad (one link or several, any mix of closed and far), the place is red and deleted. If at least one link is good, the place is amber and only the bad links are removed; far links show their distance with a cyan highlight.
- Click the storefront icon to open a list. Click a name to select that place on the map. Rows start checked, except places whose only problem is a far link between 400 m and 1 km. Check or uncheck as you like.
- **Fix N** (pinned at the top right of the list) does both jobs in one click: it deletes the red places and removes only the closed link(s) from the amber places, with no confirmation step, then rescans and closes the list. Nothing is final until you save in WME.
- The bar is draggable (grab the dots on the left), and its position and minimized state are remembered.
- **Minimize** (the minus) turns it into a round button in WME's right-hand button column and **pauses scanning**. Click the round button to restore it and resume.

The sidebar tab keeps a running total of places fixed with the tool (deletions and link removals, counted when staged; undoing in WME does not subtract) along with the date it started counting, which changes to today when you press Reset, an auto-scan on/off switch, and a reset for the bar position.

## Notes

- Closed status comes from the Google Maps library WME has already loaded on the page. The script never loads Google itself and never uses an API key.
- Scans start about a second after you stop moving the map. Each Google place is looked up once per session.
- Places you do not have permission to delete are listed but disabled.
- The total, bar position and settings are kept in each site's browser storage, so beta and production are separate and nothing follows you to another browser.
- Uses the WME SDK in `async` mode. The one exception is removing a closed link: the SDK has no method for editing a place's external links, so that step uses WME's own edit action (two small functions, `linkRemovalAvailable` and `removeBadLinks`). If WME ever changes it, link removal is disabled and deleting still works.

## Install

Install it from [Greasy Fork](https://greasyfork.org/en/scripts/609091-wme-place-assist) with a userscript manager such as Tampermonkey.

## Changelog

- **2026.12.04.06**: tidier sidebar total: count on one line, start date on the next, and a Reset count button below.
- **2026.12.04.05**: the running total shows the date it started counting. Reset starts a new count with today's date.
- **2026.12.04.04**: update and download links in the header point at Greasy Fork.
- **2026.12.04.03**: install and updates now come from Greasy Fork only. Header links changed; no code changes.
- **2026.12.04.02**: moved to the WME-Shared-Scripts repo; update and download links changed. No code changes.
- **2026.12.04.01**: a place where every link is bad (closed or far, any mix) is now red and deleted, instead of going to review.
- **2026.11.21.01**: highway mile marker places are detected by name and deleted with the other red places.
- **2026.11.08.01**: the title, Select all and Fix button are pinned to the top of the popup, so a long list never scrolls them out of reach.
- **2026.11.06.03**: distances are shown in feet and miles.
- **2026.11.06.02**: detects Google links more than 400 m from the Waze place using the location from the same Google lookup. Only link and far: the place is deleted. One of several: only the far link is removed. Distances are shown on the row.
- **2026.11.06.01**: places with some closed and some open Google links are now fixed by removing just the closed link(s) and keeping the place. One **Fix N** button does both; every row starts checked. The running total counts both as places fixed.
- **2026.11.02.04**: places you have staged for deletion no longer reappear in the list before you save (WME keeps them in its data until then).
- **2026.11.02.03**: the popup closes as soon as you click Delete, and again after you save in WME (then rescans).
- **2026.11.02.02**: floating status bar with popup list, one-click Delete N and auto-rescan, auto-scan while you pan, minimize to the right-hand button column (pauses scanning), draggable with remembered position. The bar no longer depends on the sidebar tab. The old Scan screen panel is replaced.
- **2026.11.02.01**: running total of places deleted with the tool. Closed-only rows no longer show Google link counts; only review rows do.
- **2026.11.01.02**: added GitHub update/download URLs to the header.
- **2026.11.01.01**: first version. On-screen scan, closed-only and review lists, select all/none, staged delete.
