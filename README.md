# V2X Lab

An interactive, step-by-step visualizer for V2X (C-ITS) communication between vehicles, in the spirit of sorting-algorithm visualizers: set the parameters, press Play or Step, and watch what each vehicle does and why.

It runs entirely in the browser (static files, no server, no build step) and is meant for learning and explaining how ETSI C-ITS messages such as CAM and DENM behave.

> **Status:** early prototype. Vehicles drive on a straight road and a simple range model shows which vehicles can communicate. CAM and DENM are the next milestones (see [docs/PRD.md](docs/PRD.md)).

## Features

- Canvas view of a straight road with any number of vehicles (up to 50).
- Toolbar: Play / Pause, Step, Reset, playback speed, add or remove vehicles.
- Settings for the scenario (road length, communication range, time step) and for each vehicle (start position, speed). Editable in setup mode, locked while running.
- Event log with wall-clock and simulation timestamps, exportable as `.txt`.
- Light, dark or automatic theme (follows the system).
- Keyboard: `Space` play/pause, `→` step, `R` reset, `T` theme.

## Run locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```sh
python3 -m http.server 8000
# open http://localhost:8000/
```

Run the tests of the simulation core (Node.js 18 or newer):

```sh
node test/sim.test.mjs
```

## Project layout

```
index.html          page skeleton: toolbar, canvas, settings panel, log
css/style.css       styles, light and dark theme
js/sim.js           simulation core: state and time stepping, no DOM
js/render.js        draws the simulation state on the canvas
js/log.js           event log and .txt export
js/main.js          UI wiring: toolbar, settings, keyboard, animation loop
test/               tests of the simulation core
docs/               product, architecture and contribution docs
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
