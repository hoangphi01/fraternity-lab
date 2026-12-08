# Style rules

One look and one way of writing code across the project. Values below are the ones in `css/style.css` and `js/`; change both together.

## 1. Colours (CSS variables)

Never hard-code a colour in CSS or canvas code. Use a variable; on the canvas read it with `getComputedStyle(canvas).getPropertyValue('--name')`.

| Variable | Use | Light | Dark |
|---|---|---|---|
| `--app` | gaps between areas | `#e4e6ea` | `#141518` |
| `--header` | top bar, status bar, area headers, panel headers | `#f2f3f5` | `#222327` |
| `--panel` | area background, timeline | `#fafbfc` | `#1b1c20` |
| `--field` / `--field-hover` | buttons, number fields | `#e8eaee` / `#dde0e6` | `#2b2d32` / `#35383e` |
| `--border` | area borders, separators | `#cdd1d8` | `#33353b` |
| `--text` | main text, vehicle labels | `#1d2330` | `#e3e5e8` |
| `--muted` | secondary text, hints, ruler, log | `#646b78` | `#8d9199` |
| `--accent` / `--accent-soft` | UI state: active tool, toggles, focus, playhead, link markers | `#2563eb` | `#4f8cf7` |
| `--select` | the selected object (viewport outline, outliner icon) | `#d97706` | `#f59e0b` |
| `--danger` | recording on; later warnings and emergency braking | `#dc2626` | `#ef4444` |
| `--viewport` | viewport background | `#eef0f3` | `#1f2125` |
| `--grid-minor` / `--grid-major` | viewport grid | black 5 % / 11 % | white 3.5 % / 8.5 % |
| `--road` / `--road-line` | road surface, road edges | `#c3c8d0` / `#ffffff` | `#3b3e45` / `#9da2ab` |
| `--vehicle` / `--vehicle-nose` | vehicle body, front of the vehicle | `#2f3542` / `#8a919d` | `#d5d8de` / `#7d828c` |
| `--link` | communication links | blue 60 % | blue 70 % |
| `--cam` | CAM traffic (rings, blinks, lines of the selected sender) | `#0d9488` | `#2dd4bf` |
| `--range` / `--range-edge` | communication range area and its dashed edge | blue 8 % / 40 % | blue 10 % / 50 % |

- Three theme modes, chosen with the top-bar button (shortcut `T`) and remembered in `localStorage`: **auto** (follows the system), **light**, **dark**. The choice is stored as `data-theme` on `<html>`.
- Every new variable is defined in all three places: `:root` (light), the `prefers-color-scheme: dark` block for auto, and `:root[data-theme="dark"]`.
- Blue means "UI state", orange means "this object is selected", red means "recording / danger". Do not mix them.
- Colour never carries meaning alone: add a label, an icon or a log line.

## 2. Typography

- UI: `system-ui`, 12 px, line height 1.4. Status bar and hints: 11 px.
- Area and panel titles: weight 600, with an icon in front.
- Log: `ui-monospace, Menlo, monospace`, 11 px.
- Canvas labels: 11 px; ruler and grid labels: 10 px.
- Numbers that change (time, counters, field values) use `font-variant-numeric: tabular-nums`.

## 3. Layout: areas

The screen is split into areas, each with its own 28 px header (title left, area tools right):

| Area | Content |
|---|---|
| Top bar (30 px) | app name, theme |
| Tools (left, 38 px) | select, add vehicle, remove, frame all |
| Viewport (centre) | the road, overlays toggles in the header |
| Outliner (right, top) | tree of scene objects |
| Properties (right, bottom) | vertical tabs, collapsible panels, generated from `PARAMS` |
| Bottom | run controls, Timeline / Log tabs, log tools |
| Status bar (22 px) | shortcuts, mode, counts, version |

- Areas have a 1 px border, radius 6 px and a 2 px gap.
- **Splitters** work like the VS Code sash: invisible, 4 px to grab; the `--accent` line appears after a 0.3 s hover delay (no flicker when the mouse passes) and at once while dragging; sizes are remembered; double-click resets to the default size; every drag ends safely (`js/ui/drag.js`).
- Below 720 px width the areas stack in one column and splitters are hidden.
- Spacing steps: 2, 4, 6, 8, 12 px. Do not invent other values.

## 4. Controls

**No broken layout (checked by `tools/style-audit.mjs`):**
- A single-line control never wraps: `white-space: nowrap`; the part that may shrink has `min-width: 0` and `text-overflow: ellipsis`; values and units are never cut.
- Grid and flex children that hold fields use `minmax(0, 1fr)` / `min-width: 0`, so they can shrink instead of pushing out of their area.
- Hover-only parts (arrows of number fields) float over the control and take no space; they sit over padding at least as wide as themselves, never over text.
- Every splitter has a minimum size for its area (`data-min`), below which the content would break.
- The status text never shrinks; the shortcut hints shrink with an ellipsis.


- Buttons and selects: 24 px high, radius 4 px, `--field` background, no border; hover `--field-hover`.
- Icon buttons: 26 × 24 px, transparent; active or "on" state uses `--accent-soft` and `--accent`.
- **Number fields** (`js/ui/numfield.js`): 22 px high, label left, value and unit right; drag sideways to change (4 px per step), click to type, ‹ › on hover, arrow keys when focused. Values are clamped to min/max, rounded to the step and always shown with a dot.
- **Context menus** (`js/ui/contextmenu.js`): min 200 px wide, `--header` background, radius 6 px, shadow; a muted title naming the object, items 26 px with icon, label and shortcut on the right, separators between groups; disabled items stay visible. Order: view actions, then edit actions, then Delete last.
- **Toggle and choice fields** (`js/ui/fields.js`): same height and look as number fields; label left, switch or select right; disabled the same way.
- **Dialogs** (`js/ui/dialog.js`): never indent with spaces in text (wrapped lines lose the indentation); for lists pass `content` (DOM) with a mark column and block-indented details. Small numbers are shown short (`8.5e-14`), pass/fail checks as "as expected".
- **Dialogs** (`js/ui/dialog.js`): one modal style for every message; icon + title, muted text, buttons right; the primary button is blue; Escape closes.
- **Floating panels** (`js/ui/floatpanel.js`): header drags the panel, the corner grip resizes it; always inside their area; position remembered.
- **Tables** (`table.data`): numbers right-aligned with tabular digits, first column left; a row with a collision in `--danger`.
- **Command window:** monospace 11 px; the command echo in `--accent`, errors in `--danger`.
- Every button has a `title` with its name and shortcut, for example `Play / Pause (Space)`.
- Disabled controls use opacity 0.4–0.5 and a not-allowed cursor; disable instead of hiding.

## 5. Icons

- Lucide only, the pinned copy in `vendor/lucide/` (no CDN); 16 px (14 px in outliner rows and panel headers).
- One icon per meaning across the whole project:

| Meaning | Icon |
|---|---|
| play / pause / step / reset | `play`, `pause`, `step-forward`, `rotate-ccw` |
| select tool / add / remove / frame all | `mouse-pointer-2`, `plus`, `trash-2`, `scan` |
| vehicle | `car` |
| scenario / channel | `settings-2`, `radio` |
| road / group of objects | `route`, `folder` |
| viewport / properties | `box`, `sliders-horizontal` |
| overlays: grid / links / range / labels / CAM / messages | `grid-3x3`, `spline`, `radar`, `tag`, `radio`, `mail` |
| CAM tab | `radio` |
| Station tab | `layers` |
| Properties tab V2X live | `activity` |
| timeline / log | `clock`, `scroll-text` |
| speed chart | `chart-line` |
| examples / open / save / share | `book-open`, `folder-open`, `save`, `share-2` |
| results / CSV / console / sweep | `table`, `sheet`, `terminal`, `flask-conical` |
| speed profile point | `gauge` (menu); orange diamond on the road |
| dialog: info / error / desktop only | `info`, `triangle-alert`, `monitor` |
| menu: frame selected / duplicate / brake to stop / add here | `focus`, `copy`, `circle-stop`, `map-pin-plus` |
| record, export, clear | `circle-dot` (on) / `circle` (off), `download`, `eraser` |
| export figure: button / SVG / PNG | `image-down`, `image-down`, `image` |
| panel open | `chevron-down` (rotated when closed) |
| app | `radio-tower` |
| theme auto / light / dark | `sun-moon`, `sun`, `moon` |

## 6. Viewport drawing

- Top view. World x runs along the road in the driving direction, y to the left; the camera maps metres to pixels (`js/camera.js`).
- Vehicle position `x` is the front bumper; the body is drawn behind it, the front part in `--vehicle-nose`.
- Positions along the road are always to scale. When zoomed out, the lane (min 28 px) and vehicles (min 16 × 10 px) are drawn wider than to scale; the overlay text then says "widths not to scale".
- Grid: minor lines at least 12 px apart (1, 2, 5, 10, … m), major lines every 5 minor; distance labels on major lines at the bottom edge.
- The end of the road has a `--muted` handle (4 px bar); in setup it can be dragged to change the road length (never shorter than the farthest vehicle or profile point).
- CAM traffic (overlay CAM), lighter than DENM because CAMs are frequent: a thin `--cam` ring from the sender up to range D (0.3 s, 40 % opacity, 80 % for the selected vehicle), a dot blinking above each receiver (0.15 s), a small `--danger` cross for a lost copy (0.4 s), and for the selected sender a line to each receiver.
- DENM traffic (overlay Messages): a `--link` wave from the sender up to range D (0.4 s), a dashed `--accent` path with a dot travelling to each receiver (at least 0.3 s), a ring at arrival (0.4 s), a `--danger` cross for a lost message (0.6 s). Messages are the strongest layer; links are drawn thin at 40 % opacity behind them.
- Links are arcs above the vehicles; the range of the selected vehicle is a translucent band with a dashed edge.
- A braking vehicle shows a `--danger` brake light at its rear; a vehicle that received an EEBL warning shows an orange warning triangle above it (not for brake lights).
- The selected vehicle has a 2 px `--select` outline; a hovered vehicle a 1 px `--muted` outline; a crashed vehicle is filled with `--danger`.
- Labels never overlap: a label that would overlap its neighbour moves one row down (viewport) or is spread vertically (chart).
- Heatmaps (2D sweep): one hue (`--accent`), light = low, dark = high, with a legend; negative values (EEBL worse) in `--danger`; the value is written in the cell when it fits; hover shows the value and its interval.
- Speed chart: one axis (m/s), other vehicles `--muted` 1.25 px, the selected vehicle `--select` 2 px, dashed while planned, collisions as `--danger` dots; direct labels at line ends (all lines up to 4 vehicles, otherwise only the selected one).
- Overlay text top-left in `--muted`: view, grid step, selected vehicle position.

## 7. Code

- Plain JavaScript ES modules, no build step. `const` by default, `let` only when reassigned.
- Two-space indentation, semicolons, single quotes, trailing commas in multi-line lists.
- Names: `camelCase` for variables and functions, `PascalCase` for classes, `UPPER_SNAKE` for constants, kebab-case for file names.
- Units in the name or in a comment: `roadLength // m`, `timeStep // s`.
- Comments explain why, not what. A value from a standard cites document, version and clause (see [GUIDE.md](GUIDE.md)).
- Log messages: lower case, short, present tense: `reached the end of the road`, `V1 <-> V2 in range`.

## 8. Text

- UI text in English, sentence case: "Start position", not "Start Position".
- Units after the value in number fields (`80 m`), in brackets elsewhere.
- Counts use the right plural: `1 link`, `2 links`.
- Vehicle names `V1`, `V2`, …
