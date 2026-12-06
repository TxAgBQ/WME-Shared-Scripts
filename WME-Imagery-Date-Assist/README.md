# WME Imagery Date Assist

Unified, recency-and-quality-first overhead imagery timeline controller for the Waze Map Editor (Production and Beta). Display only: WME map data is never modified.

## Features

- **Multi-Source Dated Timeline Slider (Including Public-Domain USGS/USDA NAIP & Default WME Google Satellite):**
  - Automatically determines and merges exact capture dates at the map center across **Esri World Imagery** + **Esri Wayback** historical releases, **public-domain USGS/USDA NAIP** orthoimagery (often years newer than commercial satellite in remote rural counties), **Default WME Google Satellite** (`khmdb.google.com` Keyhole quadtree metadata), optional **Bing Maps Aerial** date checks, and optional companion `7cm` aerial provider scripts.
  - **`★ Auto: Newest`** strictly chooses the most recent capture date at the map center regardless of source, while **`◆ Best Quality`** prioritizes `7cm` aerial detail.
  - **`Imagery Off`** turns off all updated imagery overlays and leaves default Waze satellite imagery visible while still displaying its decoded Google capture date.
- **Flexible Placement & Fixed-Width Design:**
  - **Bottom Footer Strip (Pencil-Thin, Neutral Black Text, Horizontally Adjustable):** Fits cleanly inside WME's existing bottom footer bar (`⋮⋮` grip slides it left or right and remembers your offset; hides `Imagery ©`, `Terms`, `Notices`, `Get help`, and `Editing Forum` clutter while keeping `Keyboard shortcuts`, Scale, Coordinates, Google Earth, and `Live Map`).
  - **Floating Moveable Bar (Full-Window + Zero Top Gap):** Mounted across the full browser window so you can park it flush at the top of the map with zero gap or drag it freely onto WME's outer header, sidebar, or footer strips. Uses fixed-width `tabular-nums` slots so buttons never shift when dates change, collapses to Compact, or minimizes into a matching **40×40px circular white icon** in WME's right-side button stack.
  - **Simple Date-Only Toggle Mode:** Optional minimal mode that always selects the latest dated imagery and shows only `[●] Nov 04, 2026` (click to toggle between Latest and Default Waze imagery).
- **Left Panel Source Comparison:** Displays a **Latest by Source** summary card (`ESRI`, `USGS`, `Google`, `PNEO`, optional `Bing`, and any active companion aerial source) plus source badges on every historical capture row.
- **Native Layer Switcher Collapse Carets:** Adds native `w-icon-caret-down` disclosure buttons matching WME's `Display` header onto `Satellite imagery` and `Additional imagery`.
- **Footer Google Earth Historical Imagery Button:** Places a Google Earth globe icon beside `Live Map` (`Alt+G`) to open Google Earth Web Historical Imagery at the exact WME center and zoom.

## Install

Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/), then install from [Greasy Fork](https://greasyfork.org/en/scripts/609422-wme-imagery-date-assist).

## Changelog

- **2026.12.06.08**: Added non-blocking U.S. public-domain **USGS/USDA NAIP** aerial dates and tiles (`USGS` badge) for rural/remote coverage, and defaulted Bing Aerial to off for new installs.
- **2026.12.06.07**: Added a compact fixed-width source abbreviation badge (`ESRI`, `USGS`, `Bing`, `GOOG`, `PNEO`, etc.) directly on the imagery bar and simple toggle.
- **2026.12.06.06**: Greasy Fork header links (`@homepageURL`, `@supportURL`, `@updateURL`, `@downloadURL`) and initial shared release.
