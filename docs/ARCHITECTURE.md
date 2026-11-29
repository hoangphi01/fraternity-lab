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
| Wiring | `js/main.js` | selection, run loop, keyboard, theme | contain simulation rules |

## 2. Rules

1. **One direction of data.** UI edits the scenario → the core loads it → the core produces state and events → render and log read them.
2. **Setup vs run.** The scenario is edited only before a run (`sim.started === false`). The core works on a copy, so a run never changes the setup.
3. **Deterministic core.** The core depends only on the scenario and the number of steps. Wall-clock time enters only through the UI loop, which decides how many steps to run.
4. **Events, not prints.** Anything worth seeing is a log event: `log.add(simTime, source, message)`. `source` is a short tag: `SIM`, `LINK`, `V<id>`, later `CAM`, `DENM`, `GN`.
5. **Rebuild on structure, not on every frame.** Outliner and Properties rebuild their DOM only when the structure changes (tab, selection, lock state, object list); the canvases redraw every frame.
6. **Units.** SI units inside the core (m, s, m/s, degrees for headings). Convert to standard encodings (for example 0.01 m/s for speed) only in a block that represents encoding, and cite the clause.
7. **Sources.** A value taken from a standard carries a comment with document, version and clause. A model choice says "model parameter".
8. **Small files.** If a block grows beyond one clear job, split it into two blocks.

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
