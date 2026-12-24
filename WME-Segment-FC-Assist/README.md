# WME Segment FC Assist

Compares road types in the Waze Map Editor with TxDOT's Functional Classification, checks "one type higher" (+1) routing on frontage roads, and helps you fix what differs. **Texas only.** Works in production and beta.

## Install

With [Tampermonkey](https://www.tampermonkey.net/) installed, open [WME-Segment-FC-Assist.user.js](https://github.com/TxAgBQ/WME-Shared-Scripts/raw/refs/heads/main/WME-Segment-FC-Assist/WME-Segment-FC-Assist.user.js).

## Check what is on screen

1. Zoom to 15 or closer. The status button shows how many roads differ; click it for the list.
2. Hover a row to flash it on the map, or press **Go** to select it. Uncheck anything you don't agree with.
3. Press **Fix checked**, review the edits, and save in WME yourself.

## Area sweep

The sweep reads your own editable area and lists frontage segments with +1 that is not called for, and segments that are missing it. It works through your managed areas, smallest first, starting near where the map is. Without a managed area it covers your editable area within about 50 km of the map centre.

- **Start sweep** only reads. Pause and resume whenever you like.
- **Review next spot** shows one spot at a time. Nothing changes until you press **Fix these**, and you save yourself.
- **Fix automatically without preview** is off by default. It **saves to the live map on its own**, every 100 segments, until you pause it. Review a good number of spots by hand before you turn it on.

## The +1 rule

+1 belongs only on the frontage segments between a ramp and the Major Highway it serves (Freeway, ramp, frontage, Major Highway, or the reverse). The ramp has to lead to a Freeway and flow the right way.

## Good to know

- TxDOT data and the rules are not perfect. You are responsible for your edits.
- Locked segments and segments you can't edit are left alone.

## License

MIT
