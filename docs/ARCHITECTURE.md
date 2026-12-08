# Architecture: building blocks

The project is built from blocks, like Lego bricks. Each block has one job and talks to the others only through the contracts below. A new feature is a new block (or a change inside one block), not a change spread over all files.

## 1. Blocks

```mermaid
flowchart LR
    subgraph UI["UI (js/main.js wires the editors)"]
        VP["Viewport<br/>js/ui/viewport.js"]
        OL["Outliner<br/>js/ui/outliner.js"]
        PR["Properties<br/>js/ui/properties.js"]
        TL["Timeline + Log tab<br/>js/ui/timeline.js"]
    end
    PR -->|edits| SC["Scenario<br/>plain data"]
    VP -->|drag vehicle| SC
    SC -->|load| CORE["Simulation core<br/>js/sim.js"]
    UI -->|step / play| CORE
    CORE -->|events| LOG["Log<br/>js/log.js"]
    CORE -->|state, read only| R["Render<br/>js/render.js + js/camera.js"]
    LOG --> TL
    PARAMS["PARAMS schema<br/>js/sim.js"] --> PR
```

| Block | File | Owns | Must not |
|---|---|---|---|
| Scenario | `defaultScenario()` in `js/sim.js` | the editable setup: plain data, JSON-serialisable | contain functions or derived state |
| Parameter schema | `PARAMS` in `js/sim.js` | label, unit, min, max, step, tab and panel of every editable value | contain UI code |
| Simulation core | `js/sim.js` | time, vehicle state, links; advances one `timeStep` per `step()` | touch the DOM, read the clock, use randomness without a seed |
| CAM | `js/cam.js`, `js/camlog.js`, `js/station.js` | CAM generation rules (EN 302 637-2, 6.1.3), position sample and hand-over times of the ITS station model, compact records (Float64Array columns), per-pair summaries, message lines and the trace of one sender from sample to reception (pure) | change how drivers react; draw from the EEBL random numbers |
| Camera | `js/camera.js` | world ↔ screen transform, fit, zoom, pan, grid step (pure functions) | touch the DOM |
| Render | `js/render.js` | drawing the viewport, hit testing | change simulation state |
| Viewport | `js/ui/viewport.js` | zoom, pan, select, drag vehicles (setup only) | contain simulation rules |
| Outliner | `js/ui/outliner.js` | tree of objects, selection | edit values |
| Properties | `js/ui/properties.js`, `js/ui/numfield.js` | fields generated from `PARAMS` | know about specific parameters |
| Timeline | `js/ui/timeline.js` | time ruler, playhead, event markers | decide anything about the simulation |
| Speed chart | `js/ui/speedchart.js` | speed over time from `sim.history`; planned profile in setup | decide anything about the simulation |
| Layout | `js/ui/layout.js` | splitters and remembered area sizes | — |
| Context menu | `js/ui/contextmenu.js` | showing a menu of items, keyboard navigation, closing | know which actions exist (the caller passes them) |
| Log | `js/log.js` | event entries, text export | decide anything about the simulation |
| Numbers | `js/numbers.js` | clamp and round to `{min, max, step}` (shared by fields, files, links, commands) | — |
| Scenario I/O | `js/scenario-io.js` | `.json` files and share links; validation against `PARAMS` | trust anything read from outside |
| Examples | `js/examples.js` | example scenarios (each runs to the end in a test) | — |
| Metrics | `js/metrics.js` | min gap, min TTC, collisions, CSV of a run | change the run |
| 2D sweep | `js/sweep2d.js`, `js/sweep-worker.js` | grid runs in a Web Worker, mean and interval per cell | touch the DOM |
| Updater | `js/updater.js`, `version.json`, `tools/make-version.mjs` | detect a new version, refetch all files, reload with the scenario | reload during a run |
| Seek | `js/seek.js` | move a run to any time (replay for backward seeks) | write replayed events into the live log |
| Recorded runs | `js/replay.js` | parse position logs, lane axis, speeds, derived scenario, recorded vs model | store or send the data anywhere |
| Compare | `js/compare.js` | sensor-only vs EEBL runs of one scenario, verdict | change the input scenario |
| Sweep | `js/sweep.js` | headless runs over a range of values; keeps only metrics | keep histories |
| Command parser / commands | `js/command.js`, `js/commands.js` | tokenizer and parser (no `eval`); commands validated with `PARAMS` | evaluate code |
| Widgets | `js/ui/dialog.js`, `floatpanel.js`, `contextmenu.js`, `numfield.js`, `fields.js` (toggle, choice), `plot.js`, `download.js`, `drag.js` (every pointer drag), `svgctx.js` (a canvas context that writes SVG), `export.js` (figures: SVG or PNG with the stamp), `vehiclecard.js` (the card next to a clicked vehicle; content from `js/inspect.js`), `table.js` (data tables), `camview.js` (the CAM tab), `stationview.js` (the Station tab) | reusable pieces; any new dialog, floating panel, menu, number input or chart uses them | be copied into another file |
| Wiring | `js/main.js` | selection, run loop, keyboard, theme | contain simulation rules |

## 2. Rules

1. **One direction of data.** UI edits the scenario → the core loads it → the core produces state and events → render and log read them.
2. **Setup vs run.** The scenario is edited only before a run (`sim.started === false`). The core works on a copy, so a run never changes the setup.
3. **Deterministic core.** The core depends only on the scenario and the number of steps. Wall-clock time enters only through the UI loop, which decides how many steps to run.
4. **Events, not prints.** Anything worth seeing is a log event: `log.add(simTime, source, message)`. `source` is a short tag: `SIM`, `LINK`, `V<id>`, later `CAM`, `DENM`, `GN`.
5. **Events at their exact time.** Anything that happens inside a step (brake event, reaction, collision) is applied at its own time on the continuous motion, in time order, so results do not depend on the time step. Every such rule gets a self-check case with a hand-calculated answer.
6. **Reuse before writing.** A new dialog, floating panel, menu, number input, chart axis or file download uses the widget that exists. A chart draws through a `ctx` it can swap (`draw({ ctx, w, h })`), so `export.js` can turn it into a figure without a second drawing code. Values are clamped with `numbers.js`. Lists in Properties are declared in `PARAMS` (`type: 'points'`).
7. **Memory.** Histories are columns of numbers, not objects per step; headless runs keep only what they return; charts draw at most one point per pixel; derived data (planned traces) is cached by a key.
8. **Rebuild on structure, not on every frame.** Outliner and Properties rebuild their DOM only when the structure changes (tab, selection, lock state, object list); the canvases redraw every frame.
9. **Units.** SI units inside the core (m, s, m/s, degrees for headings). Convert to standard encodings (for example 0.01 m/s for speed) only in a block that represents encoding, and cite the clause.
10. **Sources.** A value taken from a standard carries a comment with document, version and clause. A model choice says "model parameter".
11. **Small files.** If a block grows beyond one clear job, split it into two blocks.

## 3. Adding a protocol block (contract for the next milestones)

Protocol behaviour (CAM generation, DENM service, GeoNetworking forwarding) is added as a block that the core calls every step:

```js
// js/blocks/<name>.js
export const block = {
  id: 'cam',                        // also the log source tag, upper-cased
  defaults: { /* parameters, plain data, with units in the name or a comment */ },
  init(sim, params) { /* per-run state */ },
  step(sim, params, dt) { /* read state, emit messages and log events */ },
  draw(ctx, sim, view) { /* optional: draw on top of the road */ },
};
```

- The core keeps the list of enabled blocks and calls `init` on load and `step` after vehicle motion.
- Messages between vehicles go through the channel (the range model now, loss and latency later), never directly.
- A block's parameters are added to `PARAMS` (with a new Properties tab if needed), so a new block needs no UI code for its parameters.

This contract is introduced with Milestone 1 (CAM). The current frame has no protocol blocks yet.
