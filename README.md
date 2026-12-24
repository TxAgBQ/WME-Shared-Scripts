# WME-Shared-Scripts

Userscripts for the Waze Map Editor (WME) by TxAgBQ. They are meant for both production and beta WME, and use the WME SDK unless noted.

## Scripts

| Script | What it does |
| --- | --- |
| [WME Segment FC Assist](WME-Segment-FC-Assist/) ([Greasy Fork](https://greasyfork.org/en/scripts/612791-wme-segment-fc-assist)) | Compares road types with TxDOT's Functional Classification, checks +1 routing on frontage roads, and helps fix both, on screen or across your own area. Texas only. |
| [WME Segment Turnaround Assist](WME-Segment-Turnaround-Assist/) ([Greasy Fork](https://greasyfork.org/en/scripts/604417-wme-segment-turnaround-assist)) | Finds Texas "Turnaround" segments and matches road type, lock and routing to the frontage road. You review and save. |
| [WME Segment Capitalization Assist](WME-Segment-Capitalization-Assist/) ([Greasy Fork](https://greasyfork.org/en/scripts/608146-wme-segment-capitalization-assist)) | Keeps FM, US, SH style street names capitalized as typed, primary and alternate, instead of WME changing them to Fm, Us, Sh. |
| [WME URComments-Enhanced Patch](WME-URComments-Enhanced-Patch/) | Temporary unofficial fix so URC-E can find the UR comment box again after a WME beta update. Page fix only, so it does not use the WME SDK. Tested in beta only. |
| [WME Place Clone Assist](WME-Place-Clone-Assist/) | Clones a Google place into a new Waze place. You click the pin spot and Entry Point, then review and save. US, English WME, needs WME Place Harmonizer. |
| [WME Place Coordinates Assist](WME-Place-Coordinates-Assist/) ([Greasy Fork](https://greasyfork.org/en/scripts/608888-wme-place-coordinates-assist)) | Plots pasted GPS coordinates as labeled pins, with a line from a clicked pin to the closest road. Display only. US. |
| [WME UR Reply Time Display](WME-UR-Reply-Time-Display/) ([Greasy Fork](https://greasyfork.org/en/scripts/594457-wme-ur-reply-time-display)) | Adds 12-hour times to UR replies and the day of week to the submitted date, and shows ages in hours up to 96 hr, then days. |
| [WME Place Assist](WME-Place-Assist/) ([Greasy Fork](https://greasyfork.org/en/scripts/609091-wme-place-assist)) | Flags places on screen whose Google links are permanently closed or far away, plus highway mile marker places, and stages the delete or just the bad link removal in one click. You review and save. US. |
| [WME Google Places Assist](WME-Google-Places-Assist/) | Plots Google Maps pins, driving navigation points, parking points, entrances, and closest-road snap lines in WME, with free LiveMap search, persistent pin sets, and a guided Google Maps feedback helper. Display only. |
| [WME Google Places List Assist](WME-Google-Places-List-Assist/) | Compact Google Places panel list: search, filter chips (All, Unlinked, Linked, My Pending), sort by distance, name or category, hover to locate, and click to open. Never edits or saves. |
| [WME UR Assist](WME-UR-Assist/) | Status icons, notes, flags (school zone, traffic light, duplicate) and reply shortcut buttons on the UR panel and the UR-MP list, plus a Full Scan link with your choice of areas. Needs UR-MP; replies need URC-E. Automatic replies are off by default. |
| [WME Imagery Date Assist](WME-Imagery-Date-Assist/) | Unified recency-and-quality-first overhead imagery timeline for WME using strictly legal sources (WME Google Satellite, WME PNEO, public-domain USGS/USDA NAIP, and open Copernicus Sentinel-2) on a movable bar or thin footer strip. Display only. |
| [WME COL Basemap Assist](WME-COL-Basemap-Assist/) | High-resolution vertical aerial basemap overlay for WME with Latest Available flight mode, true local flyover dates at map center, auto-hide outside coverage, and WME Imagery Date Assist integration. Display only. |
| [WME Locksmith Assist](WME-Locksmith-Assist/) ([Greasy Fork](https://greasyfork.org/en/scripts/611415-wme-locksmith-assist)) | Companion to WME Locksmith. Builds ready-to-paste Discord relock posts for levels above yours, and can fix the ones you can edit with one click. Never saves. |
| [iPhone UR Assist](iPhone-UR-Assist/) | Your UR-MP list on the iPhone with flags and notes. Early test version; needs your own sheet web app. |

This repository holds released versions only. Scripts are tested before they are copied here.

## Installing

Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/), then install scripts from their Greasy Fork pages. Each script's folder has its own README with details.

## Feedback

Use the Feedback tab on the script's Greasy Fork page and say what happened.

## License

MIT. See [LICENSE](LICENSE).
