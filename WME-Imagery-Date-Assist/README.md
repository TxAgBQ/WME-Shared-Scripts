# WME Imagery Date Assist

Unified, recency-and-quality-first overhead imagery timeline controller for the Waze Map Editor (Production and Beta) using **strictly legal, Waze-safe imagery sources**. Display only: WME map data is never modified.

## Legal Imagery Sources Included

- **Default WME Google Satellite (`GOOG`):** Natively licensed in WME; decodes exact acquisition dates from Keyhole quadtree metadata (`khmdb.google.com`).
- **WME Additional Imagery (`PNEO`):** Natively licensed in WME's Layer Switcher.
- **U.S. Public-Domain `USGS / USDA NAIP` (`USGS`):** 100% copyright-free U.S. Federal Public Domain (`17 U.S.C. § 105` / `CC0`, `60cm`), often years newer than commercial satellite in rural counties.
- **EU `Copernicus Sentinel-2` (`S2` + Copernicus Browser Mosaic):** 100% open legal EU Copernicus license, flown every 3–5 days (`10m` cloud-free passes) to spot brand-new highway corridors and construction grading, plus a 1-click **Copernicus Browser Mosaic** (`dateMode=MOSAIC&cloudCoverage=0`) button in the bottom-right footer.

## Features

- **Flexible Placement & Fixed-Width Design:**
  - **Bottom Footer Strip (Pencil-Thin, Neutral Black Text, Horizontally Adjustable):** Fits inside WME's bottom footer bar (`⋮⋮` grip slides left/right; keeps `Keyboard shortcuts`, Scale, Coordinates, Copernicus Mosaic, Google Earth, and `Live Map`).
  - **Floating Moveable Bar (Full-Window + Zero Top Gap):** Drag flush to the top of the map or over any outer strip; minimizes to a matching **40×40px circular white icon** in WME's right-side button stack.
  - **Simple Date-Only Toggle Mode:** Shows only `[●] SRC · Date` to toggle between the newest legal capture and default Waze satellite imagery.
- **Power Button:** Just right of the drag handle, turns the updated imagery off (default Waze imagery only) and back on to the mode you were using.
- **Native Layer Switcher Collapse Carets:** Adds native `w-icon-caret-down` buttons onto `Satellite imagery` and `Additional imagery`.
- **Bring Your Own County/City GIS Tile URL & Passive External Script Cooperation (`Alt+X`):**
  - **Custom Tile URL (Local Only):** Optional blank URL setting supporting `{z}/{x}/{y}`, `{-y}`, `{quadkey}`, or ArcGIS `.../MapServer` aerial services (plus an optional capture date to merge onto the timeline slider).
  - **Passive External Layer Detection:** Automatically detects raster tile layers mounted by other installed userscripts in your browser so you can toggle them cleanly from the bar (`Alt+X`) without stacking conflicts.

## Install

Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/), then install from [Greasy Fork](https://greasyfork.org/en/scripts/609422-wme-imagery-date-assist).
