# Guide: working on V2X Lab

## 1. Where things go

| You are adding… | Put it in |
|---|---|
| Simulation behaviour (motion, protocol rules) | the core or a block, see [ARCHITECTURE.md](ARCHITECTURE.md) |
| Something drawn on the canvas | `js/render.js` or the block's `draw()` |
| A button, input or shortcut | `index.html` + `js/main.js` |
| An editable parameter | `PARAMS` in `js/sim.js` (the Properties editor is generated from it) |
| A new editor or area | `js/ui/<name>.js` + an area in `index.html` |
| A command | `js/commands.js` (and its line in `HELP`) + a test in `test/command.test.mjs` |
| An example scenario | `js/examples.js` (with `expect`, checked by `test/io.test.mjs`) |
| A metric | `js/metrics.js` (+ Results view, sweep metric list) |
| A colour or spacing | CSS variables in `css/style.css` (both themes), following `docs/STYLE_RULE.md` |
| A test | `test/<name>.test.mjs` |
| A product decision or milestone | `docs/PRD.md` |
| A rule about blocks | `docs/ARCHITECTURE.md` |
| A colour, icon, control or code-style rule | `docs/STYLE_RULE.md` |
| Something learned the hard way | `docs/LESSONS.md` |

## 2. Adding a feature, step by step

1. Check that it is in the PRD; if not, add it there first (one line is enough).
2. Write a test for the core behaviour in `test/`, run it, see it fail.
3. Implement it in one block. Keep the rules of ARCHITECTURE.md.
4. Run all tests: `for f in test/*.test.mjs; do node "$f"; done`.
5. Serve the folder (`python3 -m http.server 8000`) and check it in a desktop browser, in light and dark theme. Figures for papers are exported in the Light theme (colours follow the current theme). After any change to CSS or to a widget, run the style audit: `node tools/style-audit.mjs http://127.0.0.1:8000/` (needs Playwright with WebKit; see the file header). It must print `NO ISSUES`. Screenshots from a headless engine (Playwright with WebKit or Chromium) help to check every state.
6. When a model changes, add a self-check case (`js/selfcheck.js`) with a hand-calculated answer and the formula, checked at several time steps.
7. Update README (features), PRD (milestone status) and LESSONS if you learned something.

## 3. Citing sources

- A value from a standard: `// ETSI EN 302 637-2 v1.4.1, clause 6.1.3: T_GenCamMin = 100 ms`.
- A model choice: `// model parameter, not from a standard`.
- Implement V2X rules from the ETSI text. Use Vanetza / Vanetza-NAP (LGPLv3) only to compare outputs; do not translate their code, which would make the translated files LGPLv3.
- Never write a value from memory. If the source is not at hand, mark it `// TODO verify source` and do not merge it as final.

## 4. Icons and libraries

- Icons: Lucide 0.460.0 from `vendor/lucide/` (no CDN, so the tool works offline). Use `<i data-lucide="name"></i>` and call `lucide.createIcons()` after inserting new icons. Check that the icon name exists in the pinned version.
- Any external script is pinned to an exact version. Prefer no new libraries.

## 5. Writing docs

- English, short sentences, one idea per bullet.
- Tables for comparisons, Mermaid for diagrams.
- Dates as `YYYY-MM-DD`.
- Update the existing document instead of creating a new one.

## 6. Commits

Messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):

```
<type>(<optional scope>): <description>

<optional body: what and why>
```

| Type | Use for |
|---|---|
| `feat` | a new feature for the user (toolbar button, protocol block) |
| `fix` | a bug fix |
| `docs` | documentation only |
| `style` | formatting, no change in behaviour |
| `refactor` | code change that neither fixes a bug nor adds a feature |
| `test` | adding or changing tests |
| `perf` | performance improvement |
| `chore` | maintenance (config, tooling) |

- Scope is the block or area: `sim`, `render`, `log`, `ui`, `cam`, `denm`, `docs`.
- Description: imperative, lower case, no final period, ≤ 72 characters for the whole first line. Example: `feat(ui): add theme toggle (auto, light, dark)`.
- Breaking change: `!` after the type (`feat(sim)!: ...`) and a `BREAKING CHANGE:` line in the body.
- One logical change per commit; run the tests before committing.
- No co-author or tool attribution lines.

## 7. Demo checklist

Before showing the tool (meeting, integration day):
1. Open the published page; the status bar shows **Self-check N/N** (not red).
2. Load each example; the results match the `expect` values in `js/examples.js`.
3. Open a share link made for the demo on a second machine; no version warning.
4. Works offline: everything is served from the repository (no CDN); test once with the network off.
5. Use a desktop browser; phones show the "desktop only" notice.

## 8. Versions and stamps

- `TOOL_VERSION` in `js/version.js` follows `major.minor.patch`. Raise **minor** when a model or a metric changes (results may differ), **patch** for fixes that do not change results, **major** for breaking file or link formats.
- Every result carries a stamp: `V2X Lab <version> · scenario <id> · dt <s> · <local time>` (Results, CSV, sweep CSV, log). The scenario id is a hash of the scenario with sorted keys.
- Links and `.json` files store the version that made them; opening a link from another major.minor shows a warning.

## 9. Releasing

1. Raise `TOOL_VERSION` in `js/version.js` (see section 8).
2. Run `node tools/make-version.mjs`: it writes `version.json` with the version and every file the page loads. `test/version.test.mjs` fails if it was forgotten or a file is missing.
3. Run all tests, commit, push. Open pages update by themselves (`js/updater.js`): GitHub Pages lets browsers cache each file for 10 minutes, so the updater refetches every listed file past the cache before it reloads.

## 10. Publishing (GitHub Pages)

The site is served from the `main` branch root. `.nojekyll` disables Jekyll processing, so files are served as they are.
