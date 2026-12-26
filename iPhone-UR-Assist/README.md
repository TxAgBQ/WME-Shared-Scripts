# iPhone UR Assist

Your UR-MP list on the iPhone (Safari with a userscript extension): icons, hide filters, flags, notes, and a button to open each UR.

**Early version, not yet tested on a real iPhone.** It also needs a personal setup: a WME UR Assist Google Sheet web app with the Phone List code, and a laptop running a UR Assist build that publishes the list. The released copy of UR Assist does not do that yet, so the list stays empty without it.

**Scan** reads open URs straight from Waze, without the laptop. It keeps URs inside the author's Texas area outline
(`AREA` in the script) and your managed area, plus your drive area(s) inside Texas, so change `AREA` / `TEXAS_BOX` to use it elsewhere.

Open `https://www.waze.com/editor?env=usa&iphoneur=1` and enter your web app URL and secret word.

Author: TxAgBQ. License: MIT.

Sweep: needs both scripts installed (iPhone-UR-Assist and iPhone-UR-Assist-Closer). Tap Sweep for a preview of
72-hour Map Team only URs and duplicates, untick any you want to keep, then tap Close. Each one is rechecked, gets your
sheet reply, is marked Not identified (or Solved if the reply says so) and saved. It stops at the first error.
Replies come from the same Google Sheet as WME UR Phone Reply, or the link you paste behind the gear.
Keep the screen on until it finishes.
