# WME Place Coordinates Assist

Paste a block of labels and GPS coordinates into the Waze Map Editor and see them as pins on the map. Handy when a Wazer tells you where their house, barn, gate or venue entrance is.

It only draws on top of the map. It never edits the map.

## How to use it

1. Open the script tab with the rainbow G pin.
2. Paste your text. The preview shows what was read.
3. Press **Plot pins**.

Put each label on the line above its coordinates, or on the same line. For example:

```
Pin location
29.530798, -98.471119
Entrance 1
29.528037, -98.473153
```

A line such as `Name: Lowe's` titles the set. Without one the set is numbered. Click a set's title to rename it.

## Pins

| Label contains | Pin shows |
| --- | --- |
| Pin | Rainbow pin with a G |
| House, home, residence | H1 |
| Barn | B1 |
| Gate | G1 |
| Driveway | D1 |
| Stop point | SP1 |
| Entrance, entry | E1 |
| Parking | PK1 |
| Navigation point, nav point | N1 (bright yellow), listed as NavPoint 1 |
| Anything else | Gray pin with your label |

Your numbers are kept. Pins that would overlap on screen share one pin until you zoom in.

## On the map

- **Click a pin** to draw a turquoise dashed line to the closest loaded drivable road. Click again to remove it. On a shared pin, each click moves to the next point.
- Turn the pins on or off under **Scripts** in the map layers menu, or with the checkbox in the tab.
- In the tab, click a name to jump to it, untick it to hide it, or delete single points or whole sets.
- Pins are saved in your browser and survive a refresh until you delete them or press **Clear all**. WME production and beta keep separate lists.
- Hover a pin's name in the list to flash it on the map and show its line to the closest road.

## Google NavPoint Assist button (optional)

Click the gear in the script tab and tick the box. Then select a Google place in WME and press **Copy to Google NavPoint Assist** at the bottom of its panel. The Place ID is copied, and [Google NavPoint Assist](https://txagbq.github.io/GoogleNavPointAssist/) opens and looks the place up.

The page needs your own Google API key, saved once in your browser.

## Limits

- Decimal coordinates only, with at least three decimal places. Degrees/minutes/seconds are not read.
- Built for US locations. A positive longitude is treated as a missing minus sign.
- Works in production and beta WME and uses the WME SDK.
