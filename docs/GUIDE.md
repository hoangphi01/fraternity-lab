# Guide: working on V2X Lab

## 1. Where things go

| You are adding… | Put it in |
|---|---|
| Simulation behaviour (motion, protocol rules) | the core or a block, see [ARCHITECTURE.md](ARCHITECTURE.md) |
| Something drawn on the canvas | `js/render.js` or the block's `draw()` |
| A button, input or shortcut | `index.html` + `js/main.js` |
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
5. Serve the folder (`python3 -m http.server 8000`) and check it in a browser, light and dark theme, and at phone width.
6. Update README (features), PRD (milestone status) and LESSONS if you learned something.

## 3. Citing sources

- A value from a standard: `// ETSI EN 302 637-2 v1.4.1, clause 6.1.3: T_GenCamMin = 100 ms`.
- A model choice: `// model parameter, not from a standard`.
- Never write a value from memory. If the source is not at hand, mark it `// TODO verify source` and do not merge it as final.

## 4. Icons and libraries

- Icons: Lucide, version pinned in `index.html`. Use `<i data-lucide="name"></i>` and call `lucide.createIcons()` after inserting new icons. Check that the icon name exists in the pinned version.
- Any external script is pinned to an exact version. Prefer no new libraries.

## 5. Writing docs

- English, short sentences, one idea per bullet.
- Tables for comparisons, Mermaid for diagrams.
- Dates as `YYYY-MM-DD`.
- Update the existing document instead of creating a new one.

## 6. Commits

- One logical change per commit.
- Message: imperative, ≤ 72 characters in the first line, for example `Add CAM generation block`.
- Run the tests before committing.

## 7. Publishing (GitHub Pages)

The site is served from the `main` branch root. `.nojekyll` disables Jekyll processing, so files are served as they are.
