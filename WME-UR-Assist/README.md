# WME UR Assist

A Waze Map Editor userscript by TxAgBQ for people who work a lot of update requests (URs). Works in WME production and beta. It sits on top of **UR-MP** and, for replies, **URComments-Enhanced (URC-E)**, so install those first.

## What it does

- **Status icons** in the UR panel header and as a column beside the UR-MP list: high priority, map work to do, closure, maybe closure, school zone, traffic light, lane guidance, speed limit, "I asked a question", looked at, duplicate, popcorn. Click an icon to set or clear it.
- **Sticky note** per UR (shows on hover in the list).
- **Red X** on reports older than 72 hours with no Wazer reply.
- **Flags set from the report text**, cleared with one click and never re-added once cleared: school zone reports, reports about a new or missing traffic light, and lane guidance reports (wrong lane, missing turn lane, bad lane arrows), and speed limit reports (not speed cameras). The Wazer's own comments count too, once you open the report.
- **Duplicates**: back-to-back reports from the same reporter are marked, and a faded dashed icon warns about a possible duplicate when only one of the two is loaded.
- **Reply shortcut buttons** (General error, Destination issue) in the UR panel's Shortcuts section, or just above the comment box when there is no such section. A click adds that reply from your URC-E sheet to the comment box after anything you already typed. You press Send.
- **Next row keys**: `]` and `[` go to the next and previous row in the UR-MP list.
- **Full Scan**: a link in UR-MP's SCAN row that runs the scan areas you tick, one after the other. The areas are read from UR-MP, so ones you added yourself are listed too. Ticks are in the UR Assist tab.
- **On/off per feature**: the UR Assist tab has a checkbox for each automatic icon or flag (camera, train and stop sign replies, school zone, traffic light, lane guidance, speed limit, duplicates, popcorn, red X, blue circle).
- Keeps the UR-MP list where you were after closing a report, and shows ages in hours.

## Set up

1. Install UR-MP and URC-E.
2. Install this script (see below).
3. Open the **UR Assist** tab. To use the reply shortcuts, open **Replies**, paste your URC-E reply sheet link and press Save. The shortcut buttons look for replies titled **General error** and **Destination issue**. If your sheet names them differently, the buttons say so in the status line.
4. Tick the scan areas you want under **Full Scan** (open the UR-MP tab once so they can be listed).

## Automatic replies are off by default

Some features can put a standard reply in the comment box when you open a report (camera, train and stop sign reports, closures, duplicates), and one can post camera replies on its own. They follow one editor's local conventions and are **off** in this version. They are switches under **Replies** in the UR Assist tab. Even when on, the box fill-ins wait for you to press Send. The camera auto-send is a separate switch.

## Notes

- Your statuses and notes are stored in your browser (Tampermonkey storage). Nothing is sent anywhere unless you set up the optional sync.
- Optional sync between two computers uses a Google Apps Script web app that you create yourself. It is not needed on one computer and is not provided here.
- The text rules for school zone and traffic light flags are written for English reports.
- Not every feature has been tested in every region. Report what you see.

## Install

Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/), then install from [Greasy Fork](https://greasyfork.org/scripts/609278-wme-ur-assist).

## Changelog

- **2026.12.06.03**: speed limit flag and new lane guidance icon, flags also read the Wazer's own comments when you open a report, the URC-E sheet is re-read every 5 minutes, and the status icons wrap instead of running off the panel.
- **2026.12.05.14**: UR Assist tab reorganized: one icons and flags list with a checkbox for each automatic one, plus collapsible sections.
- **2026.12.05.10**: each automatic icon and flag has its own on/off checkbox in the UR Assist tab.
- **2026.12.05.09**: the camera, train and stop sign icon tooltips now match the automatic reply switch.
- **2026.12.05.08**: click the popcorn to dismiss the automatic one for a report (click again to bring it back).
- **2026.12.05.07**: removed a personal editor list from the shared copy.
- **2026.12.05.06**: lane guidance flag.
- **2026.12.05.05**: first shared version.
