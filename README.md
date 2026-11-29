# V2X Lab

An interactive, step-by-step visualizer for V2X (C-ITS) communication between vehicles, in the spirit of sorting-algorithm visualizers: set the parameters, press Play or Step, and watch what each vehicle does and why.

It runs entirely in the browser (static files, no server, no build step) and is meant for learning and explaining how ETSI C-ITS messages such as CAM and DENM behave.

> **Status:** early prototype. Vehicles drive on a straight road, can be placed by dragging, and a simple range model shows which vehicles can communicate. CAM and DENM are the next milestones (see [docs/PRD.md](docs/PRD.md)).

## Features

- Editor layout with resizable areas: tools, viewport, outliner, properties, timeline / log, status bar.
- Viewport: top view of a straight road with a grid; zoom (wheel or pinch), pan (drag empty space), frame all (`Home`); overlays for grid, links, range and labels.
- Up to 50 vehicles; drag a vehicle along the road to place it (setup mode).
- Properties generated from a parameter schema; number fields you can drag, type into or step.
- Play / Pause, Step, Reset, playback speed; parameters locked while running.
- Simple range model: vehicles within distance D are linked.
- Timeline with playhead and event markers; event log with wall-clock and simulation timestamps, exportable as `.txt`.
- Light, dark or automatic theme.
- Keyboard: `Space` play/pause, `→` step, `R` reset, `A` add vehicle, `Delete` remove, `Home` frame all, `T` theme.

## Run locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```sh
python3 -m http.server 8000
# open http://localhost:8000/
```

Run the tests (Node.js 18 or newer):

```sh
for f in test/*.test.mjs; do node "$f"; done
```

## Project layout

```
index.html            areas: top bar, tools, viewport, outliner, properties, timeline/log, status bar
css/style.css         theme tokens (light, dark, auto) and layout
js/sim.js             simulation core and parameter schema (PARAMS), no DOM
js/camera.js          world <-> screen transform, zoom, pan, grid (pure)
js/render.js          draws the viewport
js/log.js             event log and .txt export
js/ui/viewport.js     zoom, pan, select, drag vehicles
js/ui/outliner.js     tree of scene objects
js/ui/properties.js   properties editor generated from PARAMS
js/ui/numfield.js     drag / type / step number field
js/ui/timeline.js     time ruler, playhead, event markers
js/ui/layout.js       resizable areas
js/main.js            wiring: selection, run loop, keyboard, theme
test/                 tests of the core and the pure UI helpers (Node.js)
docs/                 product, architecture and contribution docs
```

## Documentation

| Document | Content |
|---|---|
| [docs/PRD.md](docs/PRD.md) | Goals, users, scope, requirements, milestones |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Building blocks and the rules each block follows |
| [docs/GUIDE.md](docs/GUIDE.md) | How to add a block, cite sources, test, write docs and commit |
| [docs/STYLE_RULE.md](docs/STYLE_RULE.md) | Colours, typography, controls, icons, canvas and code style |
| [docs/LESSONS.md](docs/LESSONS.md) | Lessons learned while building the project |

## Accuracy

The model simplifies reality. Every value that comes from a standard (units, rates, thresholds, field names) cites the ETSI document and clause it comes from. Values that are model choices (for example the communication range) are labelled as such.

## Third-party

Icons: [Lucide](https://lucide.dev) 0.460.0, loaded from unpkg.
