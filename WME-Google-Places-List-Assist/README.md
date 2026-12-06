# WME Google Places List Assist

A Waze Map Editor userscript by TxAgBQ. Works in WME production and beta using the WME SDK in `async` mode.

## What it does

Replaces the large cards in the Google Places panel with a compact list.

- Two-line rows: name, then category and distance from the map center.
- Green chain link: linked to a Waze place. No icon: not linked.
- PENDING badge on places where you have an edit waiting for review.
- A faded row with a check mark has been opened in this browser tab.
- The selected place (from the list or a map pin) is highlighted blue and scrolled into view. The highlight stays until you select another place.
- Only unusual business status is shown (temporarily or permanently closed).
- Filter box (name or category) across all loaded places, no paging.
- Chips: All, Unlinked, Linked, My Pending.
- Sort by distance, name or category. The choice is remembered.
- Hover a row to flash its spot on the map. Click it to center (zoom 18 or closer) and open it.

The place details panel is not changed.

## Notes

- It reads a copy of the responses WME already receives. It sends no requests of its own and never edits or saves.
- The list holds the places WME has loaded since the page opened. My Pending counts only those.
- WME's funnel filter in the panel header does not change this list.
- If WME changes the format of its data, the script leaves WME's own list in place when it cannot read any places.
- Reload the editor after installing or updating.

## Install

Install with [Tampermonkey](https://www.tampermonkey.net/) from Greasy Fork or from [WME-Google-Places-List-Assist.user.js](https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Google-Places-List-Assist/WME-Google-Places-List-Assist.user.js).

## License

MIT.
