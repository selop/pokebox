Every foil combination in Pokebox's card sets with the holo shader it gets, so you can see which effects are missing and hand one to a branch.

- **Coverage** comes from the app's own `mapHoloType` and `pickBestFoilEntry`: the `coverage` action runs
  `scripts/holo-coverage.ts` (vite-node, under a second) over every set in `SET_REGISTRY`, and keeps the result until a
  set JSON or the mapping code changes (Refresh forces a run).
- **Status** is computed where the code knows it (*skipped*: no shader; *no controls*: no Foil page section) and
  reviewed by hand in `docs/holo-effects.json`, keyed on the combination: `ok`, `missing` (borrows another card's
  shader), `in-progress`, `done`, with a `note` and an optional `reference` photo or video URL.
- **Open in app** links each sample card to `bun dev` (`?set=…&card=…&view=single&tune=foil`, the Foil shader page) when it runs.
- **Build shader** asks @ultimate for a coordinator branch with the combination, sample cards and the CLAUDE.md shader
  checklist, and marks the row in progress.
