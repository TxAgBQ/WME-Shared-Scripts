# WME COL Basemap Assist

High-resolution vertical aerial basemap overlay for the Waze Map Editor (Production and Beta) with **Latest Available** flight mode, **true local flyover dates** at your current map center, automatic hiding outside covered areas, and seamless integration with **WME Imagery Date Assist**. Display only: WME map data is never modified.

## Features

- **Latest Available Flight Mode (Default):** Pulls the newest vertical aerial survey at your location without capping tiles at a fixed city date, so metros with newer flights immediately render their latest imagery.
- **True Local Flyover Dates:** Queries actual vertical capture timestamps at the current viewport center (parsed in strict UTC) and lets you step through historical local surveys from the **COL Aerial** sidebar tab.
- **Auto-Hide Outside Coverage:** Automatically hides the aerial tile layer when panning into rural or uncovered areas instead of displaying low-resolution fallback tiles.
- **Clean Layer Switcher & Manual Pinning:** Guards `wme-layer-checkbox-toggled` strictly by checkbox name (`COL Aerial Basemap`) and pins `COL` on top whenever toggled manually.
- **Automatic `WME Imagery Date Assist` Integration:** Broadcasts all local `7cm` capture dates onto the `WME Imagery Date Assist` timeline slider, `★ Auto: Newest`, and *Latest by Source* list when both scripts are installed.
- **Session Caching:** Caches session tokens for 45 minutes across tabs and never polls in the background while turned off.

## Setup

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/), then install from [Greasy Fork](https://greasyfork.org/en/scripts/610890-wme-col-basemap-assist).
2. **Disable any older `WME COL Basemap` script** in Tampermonkey first so two scripts do not manage the same aerial layer at once.
