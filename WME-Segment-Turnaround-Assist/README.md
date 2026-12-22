# WME Segment Turnaround Assist

A Waze Map Editor userscript that finds "Turnaround" segments and makes them match the frontage road they belong to: road type, lock level and the +1 routing type.

It never saves for you. You review a checklist, apply the rows you want, then save in WME yourself.

## What it checks

The script looks at segments in the part of the map you can see whose primary street is named **Turnaround**, in any state. For now, names ending in " Turnaround" are included too. Several Turnaround segments in a row are treated as one turnaround (one row, one checkbox). A short one-way segment (300 m or less) that carries straight on from the end of a turnaround through a plain node, with nothing else attached, and has the road's own name is treated as part of the turnaround too, up to the next junction.

For each turnaround it looks at the two outer ends and finds the **named** segments there. That is the frontage road, and its names may differ at each end (for example I-10 W Frontage Rd and I-10 E Frontage Rd). Unnamed segments at an end are treated as at-grade connectors and ignored.

A turnaround needs fixing when any of these differ from what it should be:

| Property | Rule |
| --- | --- |
| Road type | Only changed when a **left | left** is possible (see below). Copied from the frontage road. Only Ramp, Minor Highway and Major Highway count. If the two ends differ, the lowest type wins (Ramp, then Minor Hwy, then Major Hwy). A Primary Street at one end and a Minor or Major Highway at the other counts as an at-grade connector: it stays a Primary Street and needs no left | left. A ramp that branches off the frontage road does not decide the type when a Minor or Major Highway (named or unnamed) is also at that end, unless every segment that feeds the turnaround and every segment it exits onto is a Ramp, in which case it stays a Ramp. |
| Lock | A turnaround inside the project scope is raised to L5. One outside the scope is raised to at least Street L1, Primary Street L2, Minor Hwy L3, Major Hwy L4, Ramp L4 or Freeway L5. Never above your own rank, and only a put-back ever lowers a lock (see below). |
| Routing (+1) | A turnaround that becomes a Minor Highway gets +1 to Major Highway only when the Minor Highway segments feeding it all have +1 **and** the first left of its left | left turns onto a Major Highway. Otherwise it should have no +1, and an existing +1 is offered for removal as a normal fix (the SDK cannot clear it, so routing is set equal to the road's own type). Other turnaround types copy the frontage's +1 when every named frontage segment shares the same one. |
| Speed limit | In or out of the project scope: if every inbound segment and every outbound segment of a one-way turnaround has the same speed limit (in the direction of travel), the turnaround gets that exact limit. If they differ, or any has none, it is left alone. A Ramp turnaround carries none: an existing one is cleared, in or out of scope, a put-back to Ramp included. |
| Turn onto the turnaround | The turn from the frontage road into the first turnaround segment should be enabled and have its Voice prompt set to **U-turn**. The script sets it for you (see below). |

Turnarounds that connect street to street keep their type; only a lock below the minimum is raised. A turnaround with a Primary Street on every side becomes a Primary Street at L5.

### Left | left check

A turnaround should match the frontage road's type only when Waze could otherwise route a left turn followed by a left turn back to where the turnaround ends. The script follows legal turns from the segment feeding the turnaround (never through the turnaround) and looks for a route back onto the segment it exits onto, within 800 m and 16 segments (up to 1200 m when the first left comes within 525 m), whose turns add up to about a 180 degree left (anything from 115 to 245 degrees counts, so gentle at-grade connectors are included). The left | left has to be immediate: the road driven between the first left and the last left (a cross street over or under the highway) can be at most 550 m. A trip round a whole block does not count.

- **Left | left found, one road type at the ends:** type, lock, routing and speed limit are applied as described above.
- **Left | left found, mixed road types:** the row is flagged for review and nothing is changed.
- **No immediate left | left:** the turnaround is outside the project scope. Type and routing are not changed (a lock below the minimum above is still raised and the speed limit is still matched), unless an editor changed its road type or lock on or after 1 Nov 2026 (any editor, yourself included). A segment mapped some other way for longer is left as is: the row says "Outside the project scope due to no left | left, Left as is", and it does not count on the icon.
- **No immediate left | left, but it was changed on or after 1 Nov 2026:** the row shows who changed it and when, and offers **Revert to prior configuration**: the road type it had on 1 Nov, and, for a Street or Primary Street, the project's standard lock (Street L1, Primary Street L2). Other types keep their lock. Its box is unchecked, and **All** skips it, so it only happens when you tick that row yourself. A Ramp put back this way also gets the U-turn on its entry turn. A Ramp turnaround that is already right but has no U-turn on its entry turn is offered just the U-turn fix. The history is read from WME's own element history for each segment.

### Speed limit

The **Update speed limits** checkbox under the settings gear at the top right of the list panel turns the speed limit update on or off (on by default).

### The U-turn voice prompt

The WME SDK can read a turn's instruction but not change it, so the script sets it through WME's own Turn menu: it selects the frontage segment, hovers the turn arrow and sets **Voice prompt** to U-turn. The edit is a normal unsaved WME edit and can be undone. If several segments lead onto a turnaround and none is set to U-turn, the row is flagged for you to fix by hand. A turn that is not enabled is also flagged, not changed. Turn arrows only exist from zoom 17, so when you apply at a lower zoom the script briefly zooms in on each turn and puts your view back afterwards.

### Rows that need review

These are listed but not applied unless noted:

- Neither end has a Ramp, Minor Highway or Major Highway (a lock below the minimum is offered as a fix instead).
- Nothing is connected at one end, or the two ends can't be found.
- You don't have edit permission on one of the segments.
- A connected segment isn't loaded yet. Pan or zoom and it rescans.
- One end has only unnamed connectors, or no usable road type. These rows show what would be applied and have a checkbox to override. Check it only after you've looked at the spot yourself.

## Using it

1. Install the script (see below) and open WME. A round icon appears in a small card at the top of the map. It turns red (and pulses) when something is known to be wrong and ready to fix, and amber when nothing is but something is worth a look (rows you can tick to apply, or that need a hand check). The number adds both kinds together. Rows that are only "left alone" are listed but do not count or colour the icon. When everything is fine the icon is green and shows a green number: how many turnarounds in view are confirmed good.
2. Click the icon to open the list. Click a segment ID to select it and center it on the map.
3. Uncheck anything you don't want, then click **Apply checked**. Use **All** and **None** to change the selection quickly.
4. Save in WME as you normally do.

The card can be dragged by its grip and minimized to an icon in the stack of buttons on the right side of the map. The script rescans when you move or zoom the map, and after edits, undo and saves.

## Installing

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/).
2. Install the script from its [Greasy Fork page](https://greasyfork.org/en/scripts/604417-wme-segment-turnaround-assist).

It works in both production and beta WME.

## Changing it for another state or street name

The state and street name are set at the top of the script in the `CFG` block:

```js
streetName: 'turnaround',   // compared case-insensitively against the primary street name
targetLockRank: 4,          // zero-based: 4 = L5
```

Edit those to match your area's conventions. The type names and ranking are in the same block. If you change anything, the rules above may no longer fit your area, so test on a few turnarounds first.

## Technical notes

- Uses the WME SDK in async mode only. It does not use `W.*` or OpenLayers internals.
- The SDK's lock ranks are zero-based: 2 is L3, 3 is L4, 4 is L5.
- Only changed fields are sent to WME, because the SDK rejects an update that changes nothing.

## Changelog

- 2026.12.21.05: A turnaround set to no +1 now reads as Unchanged in WME's edit panel (before, no routing button was selected). Cleared in one edit through WME's editor while it is available, with a press of the Unchanged button as the fallback. A "Fix routing display" button does the same for turnarounds already stored that way.
- 2026.12.21.01: Zoomed out past level 16 nothing is checked and the list says to zoom in.
- 2026.12.04.02: A Ramp turnaround carries no speed limit in or out of the project scope, including one being put back to Ramp.
- 2026.12.04.01: The speed limit is matched on every turnaround, in or out of the project scope, when the inbound and outbound segments all share it. The left | left search accepts a cross street up to 550 m between the two lefts (was 500 m), so wide interchanges are no longer shown as having no left | left.
- 2026.12.03.02: Lock check for turnarounds outside the project scope (no left | left, street to street, no ramp or highway): a lock below the minimum is offered as a lock-only fix (Street L1, Primary Street L2, Minor Hwy L3, Major Hwy L4, Ramp L4, Freeway L5). A put-back now lowers only a Street or Primary Street and leaves other locks alone.
- 2026.12.02.22: A left | left whose first left is close to the turnaround is still found when the whole route runs long (up to 1200 m), so those turnarounds are no longer shown as having no left | left.
- 2026.12.02.21: an interim, wider version of the same fix, replaced by .22.
- 2026.12.02.20: Several turnarounds visible in one view at zoom 17 are worked together without moving the map between them.
- 2026.12.02.19: Temporary: segments whose name ends in " Turnaround" are treated as turnarounds too.
- 2026.12.02.18: Added hooks that let a companion script apply a chosen change. No change in behavior when used on its own.
- 2026.12.02.17: The left | left search no longer runs out of its visit budget around busy interchanges (it was giving up before reaching a route about 570 m away), so those turnarounds are no longer wrongly shown as having no left | left.
- 2026.12.02.16: The left | left search follows turns through junction boxes, so routes through a box are no longer missed.
- 2026.12.02.14 and .15: no change in behavior from .13 (an experiment was added and taken back out).
- 2026.12.02.13: A revert puts a Street back at L1 and a Primary Street at L2, whatever the lock was on 1 Nov. Other types go back to their 1 Nov lock.
- 2026.12.02.11 and .12: every editor's change since 1 Nov counts, the signed-in editor's own included (no net change).
- 2026.12.02.10: The note on a revert row has three lines: "Outside the project scope due to no left | left" and "Changed <date> by <editor>" in small text, then "Revert to prior configuration" in larger text. The Update speed limits checkbox moved under a settings gear at the top right of the panel.
- 2026.12.02.09: Fixes Apply doing nothing on some reverts. Routing is only sent when it really has to change, because WME refuses a routing type that does not match a type that is changing with it.
- 2026.12.02.01 to .08: A turnaround with no immediate left | left is outside the project scope: left as is, unless an editor changed its type or lock on or after 1 Nov 2026, then a tick-to-apply row offers to put it back as it was (read from the segment's history). A Ramp turnaround gets the U-turn on its entry turn when it is missing. The icon shows a green number for the turnarounds in view that are confirmed good. The panel's wording says why a turnaround is outside the project scope.
- 2026.12.01.18: A turnaround that is a Ramp gets no speed limit: an existing one is offered for clearing and none is copied. If WME refuses to clear it, the other changes still apply.
- 2026.12.01.19: A turnaround that exits onto a connector (a ramp, or a non-Street segment named "to ...", as in a diverging diamond) acts like an at grade connector: type, +1, speed limit and lock stay as they are and it is never offered back as a Street.
- 2026.12.01.20: The left | left search now follows up to 16 segments (was 10), so routes through junction boxes cut into many short pieces are found and no longer wrongly offered back as a Street.
- 2026.12.01.21: The left | left search accepts a cross street up to 500 m between the two lefts (was 300 m), so long blocks are no longer wrongly offered back as a Street.
- 2026.12.01.22: While changes are being applied the list is no longer redrawn (so your ticks stay as they were), and the map goes back to your zoom and position after each row that needed a U-turn set.
- 2026.12.01.17: The lock level is shown as a small coloured chip (L1 to L6) instead of text.
- 2026.12.01.16: When every segment feeding a turnaround and every segment it exits onto is a Ramp, it stays a Ramp, whatever frontage road is at its ends. No left | left is needed for this.
- 2026.12.01.15: A "remove +1" change is drawn as the +1 inside a red no sign.
- 2026.12.01.14: A companion script can ask the panel to apply just one turnaround.
- 2026.12.01.13: The scan event sent to companion scripts also carries each turnaround's current and wanted state.
- 2026.12.01.12: A turnaround between a Minor or Major Highway at one end and a Primary Street at the other acts like an at-grade connector: the lowest type (the Primary Street) is used and no left | left is needed.
- 2026.12.01.11: Clicking a segment number tells companion scripts, so they can highlight it.
- 2026.12.01.10: The speed limit is shown as a small speed limit sign.
- 2026.12.01.09: Columns line up on every row (road type, +1, speed limit, lock). A row without +1 leaves that space blank.
- 2026.12.01.01 to .08: Simpler rows: a road type pill, +1, speed limit and lock in black, with the change underneath in green (nothing to think about) or amber (needs a look). The panel closes after Apply when nothing is left, the toolbar icon turns green when the scan is done and everything is fine, Street and L1 turnarounds with no left | left show a green "No change" (or an amber row offering to put them back to Street, L1), and the messages are shorter.
- 2026.11.30.17: Mixed road types at the two ends (for example Minor Hwy / Ramp) are no longer a review row; the lowest type is used, as before.
- 2026.11.30.16: The event sent after Apply also says which groups were reverted to Street (used by companion scripts).
- 2026.11.30.15: Fixes a scan error in .13 and .14 (no turnarounds were found). Update if you installed either.
- 2026.11.30.14: A turnaround where one end has only unnamed connectors no longer gets a review row; it is left out of the list.
- 2026.11.30.13: No longer checks or changes the instruction on the turn leaving a one-way turnaround (the check added in 2026.11.12.02 is gone). Also lets companion scripts see what each fix changes.
- 2026.11.30.08: +1 routing follows the frontage +1 and the next-left rule above; removing a +1 is offered as a normal fix.
- 2026.11.30.07: Sends events other scripts can listen for after a scan and after Apply, and can be asked to keep the list open (used by companion scripts; nothing changes for you).
- 2026.11.30.06: Icon colours: red (pulsing) when something is known to be wrong, amber when something needs a look. The number adds both.
- 2026.11.30.05: A one-way segment that carries on from the end of a turnaround through a plain node joins the turnaround, so it is changed or reverted with it. The icon counts tick-to-apply rows, and "left alone" rows no longer count or turn it red.
- 2026.11.30.04: A turnaround with no immediate left | left that is already upgraded gets a tick-to-apply row to put it back to Street at L1 (skipped by **All**).
- 2026.11.30.03: The two lefts can be up to 300 m apart (was 200 m in .01).
- 2026.11.30.02: A turnaround with no immediate left | left is left completely alone, including the U-turn prompt.
- 2026.11.30.01: The left | left has to be immediate. The road between the first and last left can be at most 200 m, so a trip round a whole block no longer counts.
- 2026.11.29.01: The left | left search accepts routes whose left turns add up to 115 to 245 degrees (was 135 to 225), so gentle at-grade connectors count.
- 2026.11.27.01: The left | left search reaches 800 m (was 500 m) and visits up to 5,000 segments, so left | left routes a little farther out and turnarounds with several feeding segments are found.
- 2026.11.26.02: The left | left search tries the nearest routes first and skips repeats, so busy interchanges with many ways around are handled.
- 2026.11.26.01: The left | left search follows up to 10 segments (was 5), so frontage roads split into many short segments are handled.
- 2026.11.25.04: **Update speed limits** checkbox in the list panel to turn speed limit updates off.
- 2026.11.25.03: The left | left distance limit no longer counts the length of the segment the turnaround exits onto.
- 2026.11.25.02: Hovering a row flashes that turnaround on the map.
- 2026.11.25.01: Left | left check. The type only changes when a left | left is possible; mixed road types and turnarounds with no left | left are flagged for review.
- 2026.11.22.03: Copies the speed limit to the turnaround when all inbound and outbound segments share it (shown in mph in the list). A ramp at an end no longer decides the type when an unnamed Minor or Major Highway is also there.
- 2026.11.20.01: Primary Street to Primary Street turnarounds are set to Primary Street at L5.
- 2026.11.12.06: Sets turns even when you apply at zoom 16 or lower: it centres on the turn, zooms in, sets it (with retries), then restores your view and deselects.
- 2026.11.12.02: Also checks the turn leaving a one-way turnaround. Its Voice prompt should be None, or Waze selected with an angle under 45.5 degrees; otherwise it is set to None. An exit that splits into several turns is left alone.
- 2026.11.12.01: A one-way turnaround is only checked at its entry end; the disallowed turn at the far end is no longer flagged as "not enabled".
- 2026.11.11.04: Added @updateURL and @downloadURL so Tampermonkey auto-updates from Greasy Fork.
- 2026.11.11.03: Sets the turn onto the turnaround to U-turn; flags turns that are not enabled.
- 2026.11.11.01: Works in any state, not just Texas.

## Feedback

Please report problems on the script's [Greasy Fork feedback page](https://greasyfork.org/en/scripts/604417-wme-segment-turnaround-assist/feedback). Include the segment IDs and a screenshot of the list if you can.

## License

MIT. See the [LICENSE](../LICENSE) file in the root of this repository.
