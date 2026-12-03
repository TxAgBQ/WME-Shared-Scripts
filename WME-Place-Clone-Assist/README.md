# WME Place Clone Assist

Clones a Google place shown in the Waze Map Editor into a new Waze place, so you control where the pin sits and where Waze navigates, without typing everything by hand.

## What you need

- Tampermonkey (or another userscript manager)
- [WME Place Harmonizer](https://greasyfork.org/en/scripts/28690-wme-place-harmonizer) (WMEPH), installed and running
- WME in English
- Places in the United States
- Editor rank that allows locking places at level 3

## How to use it

1. Click a Google place on the map.
2. Press **Clone to Waze** at the bottom of the details panel.
3. Click where the Waze pin goes.
4. Click the Entry Point. Esc cancels.
5. Check the new place, then save it yourself. The script never saves.

## What it fills in

Name (as Google has it), category, address, website, phone and hours. It links the new place to the Google place, runs WMEPH, ticks services and raises the lock to at least level 3.

The website is trimmed (no `https://` or `www.`). If WMEPH offers its own website for the chain, that one is used.

## Services it ticks

These are defaults by category, not verified for the individual business. Check them. "Basic" means restrooms, air conditioning, customer parking, credit cards and wheelchair access.

| Category | Services |
| --- | --- |
| Hardware, department store, supermarket | Basic plus curbside pickup |
| Restaurant, fast food, cafe | Basic plus take out |
| Most other shops, pharmacy, bank, hotel, doctor | Basic |
| Gas station | Restrooms, customer parking, credit cards |
| Anything else | None |

## Good to know

- Check for an existing Waze place first. The script warns if the Google place is already linked, but only after cloning.
- A yellow message lists anything it could not fill in.
- New street names are flagged so you can check them.
- Undo removes a clone you don't want.
