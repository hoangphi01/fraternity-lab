# Architecture: building blocks

The project is built from blocks, like Lego bricks. Each block has one job and talks to the others only through the contracts below. A new feature is a new block (or a change inside one block), not a change spread over all files.

## 1. Blocks

```mermaid
flowchart LR
    UI["UI block<br/>js/main.js<br/>toolbar, settings, keyboard"] -->|edits| SC["Scenario<br/>plain data"]
    SC -->|load| CORE["Simulation core<br/>js/sim.js"]
    UI -->|step / play| CORE
    CORE -->|events| LOG["Log block<br/>js/log.js"]
    CORE -->|state, read only| R["Render block<br/>js/render.js"]
    LOG --> UI
```

| Block | File | Owns | Must not |
|---|---|---|---|
| Scenario | `defaultScenario()` in `js/sim.js` | the editable setup: plain data, JSON-serialisable | contain functions or derived state |
| Simulation core | `js/sim.js` | time, vehicle state, links; advances one `timeStep` per `step()` | touch the DOM, read the clock, use randomness without a seed |
| Render | `js/render.js` | drawing the state on the canvas, hit testing | change simulation state |
| Log | `js/log.js` | event entries, text export | decide anything about the simulation |
| UI | `js/main.js` | buttons, inputs, animation loop, keyboard | contain simulation rules |

## 2. Rules

1. **One direction of data.** UI edits the scenario → the core loads it → the core produces state and events → render and log read them.
2. **Setup vs run.** The scenario is edited only before a run (`sim.started === false`). The core works on a copy, so a run never changes the setup.
3. **Deterministic core.** The core depends only on the scenario and the number of steps. Wall-clock time enters only through the UI loop, which decides how many steps to run.
4. **Events, not prints.** Anything worth seeing is a log event: `log.add(simTime, source, message)`. `source` is a short tag: `SIM`, `LINK`, `V<id>`, later `CAM`, `DENM`, `GN`.
5. **Units.** SI units inside the core (m, s, m/s, degrees for headings). Convert to standard encodings (for example 0.01 m/s for speed) only in a block that represents encoding, and cite the clause.
6. **Sources.** A value taken from a standard carries a comment with document, version and clause. A model choice says "model parameter".
7. **Small files.** If a block grows beyond one clear job, split it into two blocks.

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
- The settings panel is generated from `defaults`, so a new block needs no UI code for its parameters.

This contract is introduced with Milestone 1 (CAM). The current frame has no protocol blocks yet.
