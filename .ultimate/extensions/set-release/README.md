A Sets panel that shows every Pokebox card set's release steps at a glance and hands an unfinished or new set to a branch following the add-set skill.

## What it checks

One row per set in `SET_REGISTRY`, plus any `public/<id>_en/` folder not registered yet (a half-done release). Columns, in the order `.ultimate/skills/add-set/SKILL.md` walks them:

- **json**: the set JSON in `public/<id>/`; ↻ when malie's export hash differs from its md5 (updated upstream).
- **assets**: `.webp` fronts (and holo masks) against the cards the catalog builds (one per collector number with a foil).
- **code**: `SET_REGISTRY`, `ROOMS` (room and binder look), `PACK_IMAGES`, the `.gitignore` line, and every rarity in the JSON known to `mapHoloType`.
- **picks**: hand-picked `HIGHLIGHT_PICKS` (optional).
- **box**: `SHADOWBOX_CARDS` and their layers on disk (optional).
- **server**: the same `.webp` counts under `/mnt/HC_Volume_102273859/pokebox-assets/` on selop@lopatkin.net.

The header shows the last `docker-publish.yml` run on main and whether the running container's `org.opencontainers.image.revision` is origin/main. Below the table: sets from the Mega Evolution series on that malie lists and the repo doesn't have.

## How it runs

The `status` action reads the repo and disk on every call (milliseconds). The slow checks (one `ssh` call counting files and reading `docker inspect`, `git ls-remote`, `gh run list`, malie's `index.json`) run on the first call and are kept in server memory until `refresh` (the panel's ↻ button) or a reload. A failed check shows as `?` with its error, never as a failure of the set.

The panel only reads. **Finish** and **Start** send @ultimate a request to release the set in a branch following the add-set skill; nothing here runs `process-set.sh`, rsync or a deploy.

## Actions

- `status` (no args): `{ rows, candidates, remote }`, see `refs.ts`.
- `refresh` (no args): runs the slow checks again, then the same.
