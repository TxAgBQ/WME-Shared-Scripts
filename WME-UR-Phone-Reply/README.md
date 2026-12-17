# WME UR Phone Reply

Phone-friendly Update Request panel for Waze Map Editor (iPhone Safari with a userscript extension).

Open a UR link (for example from the Gmail UR email). The script covers WME with a large panel that shows the UR type, the reporter's description and the conversation. Tap a canned reply from your URC-E Google Sheet, check it, and send it. Replies marked Solved or Not Identified in the sheet close the UR when sent.

- Works on production and beta.
- Sending goes through the WME SDK (async mode). Reading the conversation does not wait for the map.
- First use: tap Settings, paste your reply sheet link, tap Save, then check the replies you want on the main screen.
- On a computer, add `&urphone=1` to the link to see the panel.

Author: TxAgBQ. License: MIT.
