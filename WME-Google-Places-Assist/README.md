# WME Google Places Assist

A Waze Map Editor userscript by TxAgBQ. Works in WME production and beta using the WME SDK in `async` mode. Display only: WME map data is never modified.

## What it does

Plots Google Maps place pins (`G`), driving navigation points (`N1`, `N2`), parking navigation points (`PK1`, `PK2`), entrances (`E1`), and optional walk-only points (`W1`) directly on the WME map, with aquamarine dashed road-snap lines to the nearest drivable WME segment and a guided helper for reporting bad Google Maps navigation points.

### Key features

- **One-click plotting from the Place panel**: Select any Google Place (or a Waze Place linked to Google) and click **Plot Google NavPoints in WME** at the bottom of the details panel. Click **Remove Google NavPoints** to clear its pins without leaving the panel.
- **Free LiveMap search in the sidebar tab**: Type a place name to search nearby Waze and Google Places sorted by distance (uses Waze's autocomplete at zero Google API quota), or paste a `ChIJ...` Place ID, WME permalink, street address, or manual coordinate list.
- **Persistent pin sets & road-snap lines**:
  - Pins stay saved in your browser across refreshes until removed or cleared.
  - Automatically draws an aquamarine (`#00E5DD`) dashed snap line from each set's primary routing point (`N1`) to the closest drivable WME segment.
  - Hover any row in the list to enlarge/flash its pin on the map and preview its road-snap line, or tick **All road lines** to show snap lines for all visible pins.
  - Toggle pin visibility from the tab, under **Map Layers -> Google Places -> NavPoints**, or under **Map Layers -> Scripts -> Google NavPoints**.
- **Guided "Report Bad Google NavPoint" workflow**:
  1. Confirms the place and specific Google point (`Navigation Point 1`, `Parking Navigation Point 1`, `Entrance 1`, or `Map Pin`) being reported.
  2. Lets you click on the WME map with a floating `SP` cursor pin (or right-click) to drop a **Suggested Navigation Point (`SP`)** with a live road-snap line.
  3. Generates a clear, editable driving-directions note with the Place Name, Place ID, current coordinates, and target coordinates, copies it to your clipboard, opens Google Maps Driving directions locked to that `destination_place_id`, and steps through **Details -> Send Product Feedback -> Flag final step -> Other problems with this step** with the note pre-filled ready for you to review and click **Submit**.

## Google API key setup (`⚙` settings)

Looking up `navigationPoints` and `entrances` requires a Google Maps Platform API key saved locally in your browser:

1. **Quick option (no billing setup)**: Generate a [Google Maps Demo Key](https://developers.google.com/maps/documentation/javascript/demo-key), which supports *Places API (New)* and *Geocoding API v4* within daily evaluation limits.
2. **Standard free-tier key**: Create a key in [Google Cloud Console](https://console.cloud.google.com/apis/credentials) with **Places API (New)** and **Geocoding API** enabled (Application restrictions: *None*; API restrictions: those two APIs). Includes a built-in monthly safety cap in `⚙` settings.

## Install

Install with [Tampermonkey](https://www.tampermonkey.net/) from Greasy Fork or from [WME-Google-Places-Assist.user.js](https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/WME-Google-Places-Assist/WME-Google-Places-Assist.user.js).

## License

MIT.
