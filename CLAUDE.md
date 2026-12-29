# ashwinsathian.com

`README.md` says where things live. `DESIGN.md` is the current design. Plans and specs in `docs/superpowers/` dated before 2026-11-10 describe the old Next.js site.

## Check

- `npm test` builds the site, then tests `dist/`. Run it after any change to copy, data or styles: it checks titles, descriptions, links, font coverage and byte budgets on every page.
- One file: `node --test tests/fonts.test.mjs`. All but `tests/text.test.ts` read `dist/`, so run `npm run build` first or you test the last build.
- `npm run check` is types only.

## Deploy

`npm run deploy` ships `origin/main`, without asking, from a clean copy, so it does not matter what is checked out. It builds, tests, deploys, checks that the live site serves the new build, and goes back to the previous version if it does not. If it stops, fix what it names and run it again. Run it in the background: it takes minutes, and once it has begun to change the live site it finishes whatever signal it gets.

A merge to `main` ships by itself. Cloudflare's builder runs `npm test`, which also builds, and then `node tools/ship.mjs`, the script `npm run deploy` ends with, so the live site is checked and goes back if it is broken. Read the Workers Build check on the merge commit. If it failed, its log says whether the site went back or nothing was deployed; fix that, or run `npm run deploy` if the fault was in the builder.

## Traps

- A character missing from the font cut fails the tests. Reword, or add it to `tools/cut-fonts.sh` and rerun that script; don't raise a budget without a line in `DESIGN.md` saying why.
- The CSP in `public/_headers` allows no inline scripts, and nothing may add a stylesheet link or a font preload. The tests enforce all three.
- A new project goes in `PROJECTS` (`src/data/projects.ts`) and in a `SECTIONS` group (`src/data/home.ts`); the build fails if it is in only one. A new game goes in `src/data/games.ts`.
- Game repositories are private, except the arcade's. Don't link to one or send readers to its README.
- Take facts about a project from its own repository, not from existing copy here. That includes text no page shows: JSON-LD (`src/lib/schema.ts`), meta descriptions and `src/data/llms-base.md`.
