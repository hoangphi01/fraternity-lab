# Style rules

One look and one way of writing code across the project. Values below are the ones in `css/style.css` and `js/`; change both together.

## 1. Colours (CSS variables)

Never hard-code a colour in CSS or canvas code. Use a variable; on the canvas read it with `getComputedStyle(canvas).getPropertyValue('--name')`.

| Variable | Use | Light | Dark |
|---|---|---|---|
| `--bg` | page background, input fields | `#f6f7f9` | `#14171c` |
| `--surface` | toolbar, panels, buttons | `#ffffff` | `#1c2027` |
| `--border` | borders, separators | `#d9dde3` | `#2e343e` |
| `--text` | main text, vehicle labels | `#1d2330` | `#e6e9ee` |
| `--muted` | secondary text, hints, axis labels, log | `#6b7380` | `#8b93a1` |
| `--accent` | selection, hover, focus | `#2563eb` | `#60a5fa` |
| `--road` | road surface | `#c9ced6` | `#3a404b` |
| `--vehicle` | vehicles (not selected) | `#3b4252` | `#c8ced8` |
| `--link` | communication links | blue, 55 % | blue, 60 % |
| `--range` | communication range area | blue, 8 % | blue, 10 % |

- Three theme modes, chosen with the toolbar button (shortcut `T`) and remembered in `localStorage`: **auto** (follows the system), **light**, **dark**. The choice is stored as `data-theme` on `<html>`.
- Every new variable is defined in all three places: `:root` (light), the `prefers-color-scheme: dark` block for auto, and `:root[data-theme="dark"]`.
- Red (`#dc2626`) is reserved for "recording" and, later, for warnings and emergency braking. Do not use it for decoration.
- Colour never carries meaning alone: add a label, an icon or a log line.

## 2. Typography

- UI: `system-ui`, 14 px, line height 1.4.
- Panel headings: 13 px, weight 600, with an icon in front.
- Log and code: `ui-monospace, Menlo, monospace`, 12 px.
- Canvas labels: 11 px `system-ui`, centred.
- Numbers that change (time, counters) use `font-variant-numeric: tabular-nums`.

## 3. Layout and spacing

- Grid: toolbar on top, canvas left, settings panel right (260 px), log at the bottom (200 px).
- Below 720 px width: panels stack in one column, canvas 260 px high.
- Spacing steps: 4, 6, 8, 12, 16 px. Do not invent other values.
- Corner radius: 6 px for controls, 3 px for vehicles on the canvas.

## 4. Controls

- Buttons and selects: 32 px high, 1 px `--border`, radius 6 px; hover shows `--accent` border.
- Toolbar buttons are grouped by job (run, vehicles, log), groups separated by a left border.
- Every button has a `title` with its name and shortcut, for example `Play / Pause (Space)`.
- Disabled controls use opacity 0.45 and a not-allowed cursor; disable instead of hiding.
- Inputs: number inputs with `min`, `max`, `step`; the value is clamped in code as well.

## 5. Icons

- Lucide only, version pinned in `index.html`; 18 px, `vertical-align: middle`.
- One icon per meaning across the whole project:

| Meaning | Icon |
|---|---|
| play / pause / step / reset | `play`, `pause`, `step-forward`, `rotate-ccw` |
| vehicle | `car` |
| add / remove | `plus`, `trash-2` |
| settings | `settings` |
| log, record, export, clear | `scroll-text`, `circle-dot` (on) / `circle` (off), `download`, `eraser` |
| app | `radio-tower` |
| theme auto / light / dark | `sun-moon`, `sun`, `moon` |

## 6. Canvas drawing

- Road runs left to right; x grows in the driving direction.
- Vehicle position `x` is the front bumper; the vehicle is drawn behind it.
- Bands from top to bottom: links (arcs) above the road, road, vehicle labels, distance ticks and labels. Each kind of label keeps its own band so labels never overlap.
- Minimum sizes so small objects stay visible: vehicle 10 × 8 px, lane 24 px.
- The selected object uses `--accent`; nothing else does.

## 7. Code

- Plain JavaScript ES modules, no build step. `const` by default, `let` only when reassigned.
- Two-space indentation, semicolons, single quotes, trailing commas in multi-line lists.
- Names: `camelCase` for variables and functions, `PascalCase` for classes, `UPPER_SNAKE` for constants, kebab-case for file names.
- Units in the name or in a comment: `roadLength // m`, `timeStep // s`.
- Comments explain why, not what. A value from a standard cites document, version and clause (see [GUIDE.md](GUIDE.md)).
- Log messages: lower case, short, present tense: `reached the end of the road`, `V1 <-> V2 in range`.

## 8. Text

- UI text in English, sentence case: "Start position (m)", not "Start Position (M)".
- Units in brackets after the label.
- Vehicle names `V1`, `V2`, …
