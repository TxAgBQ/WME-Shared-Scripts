# WME Locksmith Assist

A companion to [WME Locksmith](https://greasyfork.org/en/scripts/386773-wme-locksmith) for editors who can't lock everything back up themselves. It builds a ready-to-paste Discord post for each lock level above yours, so someone with that level can relock.

```
:lock4: CityName <permalink to the segments>
```

It can also relock the segments you're allowed to edit, when you press the button. It never saves.

**Requires WME Locksmith** to be installed.

## How to use it

1. Go to the area that needs relocking and wait for Locksmith to load its standards.
2. In the Locksmith Assist tab, tick **Detect segments above my rank** (it is the same setting as Locksmith's).
3. Click the floating app icon.
4. Press **Copy** on a level and paste it into Discord. Repeat for the other levels.
5. Press **Relock** to fix the ones at or below your level, or **Lower** for overlocked ones you're allowed to edit. Check the map, then Save or Undo. An overlocked segment above your level gets a **Copy** button instead, so someone else can lower it.

Overlocked rows are listed first. The large lock on each row is the level the segment should end up at. Overlocked rows also show a small lock with the level it's at now.

Point at a row to flash its segments: red needs locking up, aqua is overlocked.

At the top of the panel, **Include city** puts the city name in the post (on by default), and **Copy all** copies every post as one message, with the city once.

The floating button can be dragged anywhere and minimized to the right side of the map.

## Settings

- **Wrap links in < >** stops Discord from showing a preview. Untick it if you use Discord Paste Links without Embeds, or you will get double brackets.
- **Emoji code for each level** defaults to `:lock1:` through `:lock6:`. Change them to match your server.

## Good to know

- Levels come from the state lock standard in Locksmith, not from what a segment was locked to before.
- Only segments on screen are checked, and Locksmith stops at 150.
- Segments with no street set are skipped by Locksmith, so they are not listed.
- Test area: in the city Jm6087TestBed, everyone is treated as L2.
- The badge on the button counts every segment Locksmith says needs adjusting.
- Locksmith's own Lock All never plans a lock above your level. For those segments (an L4 editor looking at a freeway that needs L5, say) the script works out the level from the standards shown in Locksmith, so they still get a Copy row. If its list and Locksmith's count differ, a short note says so.
- Locksmith switches Lock All off below L3, so for L1 and L2 editors the script builds the whole list this way.

## Thanks

- This script is 100% the idea of, and inspired by, **Mikepedia**.
- Thanks to the [WME Locksmith](https://greasyfork.org/en/scripts/386773-wme-locksmith) scripters, SkiDooGuy, JustinS83, Blaine "herrchin" Kahle and jm6087. Their script makes all of this possible.
