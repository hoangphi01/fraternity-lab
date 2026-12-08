# PRD: V2X Lab

## 1. Problem

V2X software is hard to observe. Unit tests pass and topics print numbers, but it is not visible which vehicle sends which message, when, why, and what the receivers do with it. This makes the behaviour hard to learn, to explain and to debug.

## 2. Goal

A browser tool that shows C-ITS message exchange between vehicles step by step, with adjustable parameters, so that a person can see cause and effect: "this vehicle braked, so it generated this message, these vehicles received it, and this is what they decided".

## 3. Users

- Students and engineers learning C-ITS (CAM, DENM, GeoNetworking).
- Developers who want to compare their implementation with the standard.
- Presenters who need a live demo.

## 4. Principles

1. **Faithful to the standard.** Standard values cite their source (document, version, clause). Model choices are labelled as model choices.
2. **Step by step.** Every run can be paused and stepped; the current step is highlighted.
3. **Static and simple.** Runs in the browser from static files. No server, no build step, no account.
4. **Written from the standard.** V2X behaviour is implemented from the ETSI documents, clause by clause. Open-source stacks (Vanetza, Vanetza-NAP) serve as a reference: the same input must give the same output, but their code is not translated.
5. **Building blocks.** Features are added as separate blocks with a fixed contract (see [ARCHITECTURE.md](ARCHITECTURE.md)).

## 5. Scope

### Milestone 0: frame (done)
- Straight road, N vehicles, constant speed.
- Toolbar: Play / Pause, Step, Reset, speed, add / remove vehicle.
- Scenario and vehicle settings, editable in setup only.
- Range model: vehicles within distance D are linked.
- Event log with timestamps, `.txt` export.

### Milestone 0.5: editor interface (done)
- Areas with their own headers, resizable: tools, viewport, outliner, properties, timeline / log, status bar.
- Viewport with grid, zoom, pan, frame all, overlay toggles; drag vehicles along the road in setup.
- Properties generated from a parameter schema; drag / type / step number fields.
- Timeline with playhead and event markers.

### Milestone 0.6: motion and speed chart (done)
- Per vehicle: initial speed, target speed, acceleration; speed changes linearly toward the target (model).
- Collision model: when a vehicle reaches the rear of the vehicle ahead, both stop at once; logged as `COLLISION`, red on the road, the timeline and the chart.
- Speed chart: planned profile in setup, recorded speeds during the run, hover values.

### Milestone 0.7: context menus (done)
- Right click on a vehicle (viewport or outliner): frame selected, properties, duplicate, brake to stop, delete.
- Right click on empty space: add vehicle here (at the cursor), add vehicle, frame all, scenario properties.
- Shortcuts `Shift+D` duplicate, `F` frame selected.

### Milestone 0.8: mini lab (done)
- Example scenarios; open / save `.json`; share links with the scenario in the URL hash.
- Speed profiles per vehicle (speed at positions), editable in Properties, in the command window and by dragging points.
- Results (collisions, min gap, min TTC) and CSV export of a run.
- Command window with a small parser (no eval).
- Parameter sweep with chart, table and CSV.
- Floating panels that can be moved and resized; desktop only, phones get a notice.

### Milestone 0.9: driver reactions and EEBL comparison (done)
- Collisions exact at any time step; stamps and versioned links; self-check; offline page.
- Emergency brake events; driver reaction (reaction time, brake deceleration); sensor-only (brake lights of the vehicle ahead) and sensor + EEBL (equipped vehicles within D) modes; hard-braking threshold as a model parameter.
- Compare sensor-only vs EEBL with a verdict; example "EEBL: emergency brake, 5 vehicles" (4 collisions vs 1, hand-checked).

### Milestone 0.10: channel (done)
- Latency, jitter and loss for EEBL warnings (brake lights have no delay), seeded random numbers (mulberry32); latency, jitter, loss and seed are sweepable.
- Sweeps report the number of collisions per run.

### Milestone 1: CAM generation
- Show each CAM transmission as a pulse.
- CAM generation rules of ETSI EN 302 637-2 v1.4.1, clause 6.1.3: generation interval between T_GenCamMin = 100 ms and T_GenCamMax = 1 000 ms; a new CAM when heading changes more than 4°, position more than 4 m, or speed more than 0.5 m/s since the last CAM; the N_GenCam rule.
- Vehicle controls that change heading and speed during a run.
- Option to compare with a fixed-rate sender.

### Milestone 1.5: inside one ITS station (done, v0.21)
- Station tab: the blocks of EN 302 637-2 v1.4.1 (5.1 to 5.3) from POTI to the receivers, and a time strip of position samples, checks, generations, hand-overs and receptions of one sender.
- Model parameters of an implementation: position sample rate, hand-over interval, maximum wait (dropped CAMs); generationDeltaTime is the time of the position sample (annex B.3). Defaults keep the ideal sender.

### Milestone 2: DENM for EEBL (done, v0.6)
- Written from ETSI TS 103 831 v2.3.1 (the DENM version used by the project), with the clause cited in the code:
  actionId, detectionTime, referenceTime (6.1.2.2), repetition (6.1.2.3, 8.2.1.5), validityDuration default 600 s (8.2.1.5, 8.4.1.5),
  receiving message table and protocol operation (8.4.1.6, 8.4.2). Event type: cause 99 / sub cause 1 (CDD; EN 302 637-3 v1.3.1, Table 10).
- Not modelled: encoding, security (SSP check), DENM update by the application, termination (the end of an EEBL event is
  defined in ETSI TS 101 539-1, which is not available here); the trigger threshold is a model parameter.

### Milestone 3: 2D sweeps (done, v0.7)
- Grid of two parameters; each cell runs sensor-only and EEBL (paired difference "collisions avoided by EEBL"); N seeds with a 95 % interval when the channel is random; Web Worker with progress and stop; heatmap with legend and hover values; CSV.

### Milestone 4: recorded runs (done, v0.8)
- Import of simulator position logs (CSV) in the browser; lane axis from the driving direction; speeds from local linear fits; same metrics as model runs.
- Derived model scenario (starts when every vehicle moves; speed profiles; detected emergency brakes); "Recorded run vs model" and what-if comparison in Results.
- Validated on synthetic logs with known answers, and tried on a local simulator log (not in the repository): the emergency brake was found close to its configured time and deceleration, and the first contact of recording and model differed by about a second.

### Later
- GeoNetworking forwarding of GeoBroadcast packets (SIMPLE and contention-based forwarding), after adding ETSI EN 302 636-4-1 as a source.
- Pipeline inside one ITS station, in more detail: ASN.1 structure → encoded bytes → GeoNetworking router → radio, and back (the timing part is Milestone 1.5).
- UPER encoding of a CAM, field by field and bit by bit, from real encoder output.
- Replay of recorded runs (ROS bag, pcap).
- Packet loss and latency in the channel model.
- Free 2D placement: several lanes, lane changes, curved roads, vehicles placed anywhere on the plane (needs a 2D core). Heading, yaw rate and curvature become meaningful vehicle properties only then; on the current straight single lane they would be constant.
- A 3D view.

### Non-goals
- Running a real autonomous driving stack or a real protocol stack in the browser.
- Radio propagation physics beyond a simple channel model.
- Security (certificates, signatures).

## 6. Requirements

| ID | Requirement |
|---|---|
| F1 | Parameters can be set before a run and are locked during it; Reset returns to setup. |
| F2 | Play, Pause and Step work at any point of a run; playback speed is adjustable. |
| F3 | Vehicles can be added and removed (up to 50). |
| F4 | Every event is logged with simulation time and wall-clock time in the browser's local time zone, with the UTC offset; the log can be exported as `.txt`. |
| F5 | Selecting a vehicle (viewport or outliner) shows its settings and its communication range. |
| F6 | In setup, vehicles, speed-profile points and the end of the road can be dragged in the viewport. |
| F7 | The viewport can be zoomed, panned and framed; areas can be resized. |
| F8 | A speed chart shows the planned speeds in setup and the recorded speeds during a run, with collisions marked. |
| F9 | Right-click menus offer the actions that fit the object under the cursor; the browser menu stays only where text can be copied or typed. |
| F10 | A scenario can be saved, opened and shared as a link; everything read from a file or link is validated. |
| F11 | Each vehicle can follow a speed profile (speed at positions). |
| F12 | Results of a run (collisions, min gap, min TTC) are shown and the run can be exported as CSV. |
| F13 | A command window accepts MATLAB-like commands without evaluating code. |
| F14 | A parameter sweep runs the scenario for a range of values and plots a metric. |
| F15 | Every result and export carries a stamp (tool version, scenario id, time step); links and files store the tool version and warn on a different major.minor. |
| F16 | A self-check runs on load and in the tests: the core against hand-calculated answers at several time steps; any failure is shown in red. |
| F17 | Drivers react to emergency braking: sensor only (brake lights ahead) or sensor + EEBL (equipped vehicles within D); the same scenario can be compared in both modes. |
| F18 | EEBL warnings pass through a channel with latency, jitter and loss (seeded); with all three at 0 the results equal the run without a channel. |
| F19 | EEBL warnings are DENMs following TS 103 831 v2.3.1 (repetition, validity, receiving table); brake lights are seen within a sensor range. |
| F20 | A 2D sweep shows where EEBL helps: collisions avoided per cell, with intervals over seeds, without blocking the page. |
| F21 | A recorded position log can be opened; its metrics, a derived model scenario and the recorded-vs-model comparison are shown; the file never leaves the browser. |
| F22 | The timeline can be clicked or dragged to seek, forward and backward (the run is replayed; the result equals a fresh run to that time); ← steps back. |
| F23 | A new version is detected without a hard refresh: a bar offers it; updating refetches every file past the cache and keeps the scenario; a hidden tab in setup updates by itself. |
| F24 | Per vehicle: warning time, braking time and its cause; in the comparison, how much earlier each driver brakes with EEBL. |
| F25 | DENM transmissions, messages in flight, arrivals and losses are drawn in the viewport at their times. |
| F26 | The speed chart and the sweep charts export as figures (SVG and PNG) drawn by the same code as on screen, with the stamp below. |
| F27 | A click on a vehicle in the viewport opens a card next to it with its live state (read-only); it follows the vehicle and closes with Esc, × or a click on the road. |
| F28 | CAMs are generated by EN 302 637-2 clause 6.1.3 (or a fixed rate) and shown in the viewport and in a CAM tab: per sender and per receiver-sender pair, counts, measured rate, last arrival and silence; message lines can be filtered and exported. CAMs do not change the EEBL results. |
| F29 | CAM can be switched off per scenario and per vehicle; each vehicle can override the CAM mode and rate; Properties has a V2X live tab with the live TX/RX/DENM status of the selected vehicle. |
| F30 | Jerk-limited braking per vehicle (automated braking); hard braking (brake lights, EEBL trigger) from the time the deceleration reaches the threshold; results do not depend on the time step. |
| F31 | Vehicle length and width are set per vehicle (gaps, collisions, drawing); files and links keep them. |
| F32 | 1–4 lanes; neighbours, collisions, brake lights and metrics per lane; EEBL relevance by the lane of the event position; drag a vehicle to another lane. |
| F33 | Measurement error model on reported positions and speeds (DENM, CAM), own random sequences; missed warnings and false alarms counted in Results, Compare and the 1D sweep. |
| F34 | A scenario file can carry a plain-text description, shown when it is opened; file errors name the file and say which kind of file was expected. |
| F35 | A Station tab shows the ITS station of one CAM sender (POTI, CA basic service, networking & transport, radio, receivers) and a time strip from position sample to reception; position sample rate, hand-over interval and maximum wait are model parameters, all 0 keeps the ideal sender. |
| N5 | Memory: histories are stored by column (number arrays); sweeps keep only metrics; editors rebuild only on structure changes. |
| N1 | Works in current desktop browsers; phones and small screens get a "desktop only" notice (no mobile layout). |
| N2 | The simulation core has no DOM dependency and is covered by tests runnable with Node.js. |
| N3 | Identical parameters give identical runs (deterministic). |
| N4 | Light and dark theme, automatic or chosen by the user. |

## 7. Open questions

- License of the project.
- Channel loss is random with a seed (decided, Milestone 0.10); a scripted loss pattern is not planned.
