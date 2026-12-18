---
name: add-set
description: Release a Pokémon TCG set in Pokebox from nothing to live — malie JSON, process-set.sh assets, registry, room and binder, pack art, highlights, shadowbox, server sync, CI and the Portainer redeploy. Use when adding a new set or finishing a half-added one (the Sets panel's Finish/Start buttons send you here).
---

# Release a set

The **Sets** panel (`.ultimate/extensions/set-release/`) shows which of these steps each set has; call its `status` action in codemode (`tools.action({ extension: 'set-release', action: 'status' })`) to see the row for your set before and after. `<id>` is the set code with `_en`, e.g. `me3_en`; `<code>` is without it (`me3`).

## 1. The set JSON (malie)

malie's export lists every set: `https://cdn.malie.io/file/malie-io/tcgl/export/index.json` (`en-US.<code>`: `name`, `num`, `hash`, `path`). Download `https://cdn.malie.io/file/malie-io/tcgl/export/<path>` to `public/<id>/set.json`. The file's md5 equals the index's `hash`; when malie updates a set, the panel shows ↻.

Add `public/<id>/` to `.gitignore` (card assets never go in git).

## 2. Assets (long: hand it to the user if Real-ESRGAN isn't set up)

```bash
./docs/process-set.sh public/<id>
```

Downloads fronts, foil and etch PNGs from malie, upscales them with Real-ESRGAN (`~/Real-ESRGAN-0.3.0`), and writes `fronts/`, `holo-masks/` and `etch-foils/` as `.webp`. It needs `jq magick cwebp python3 curl` and takes a while per set: run it in the background. Then `bun test:assets` must pass (every path the catalog builds exists).

## 3. Code

All in one commit, with the unit tests passing:

- `SET_REGISTRY` in `src/data/cardCatalog.ts`: `{ id, label, jsonFile: '<id>/set.json' }`; `label` is the set's name without the series (the pack tag and set button show it). `preferReverse: true` only if its commons should show the reverse holo.
- **Rarities:** every rarity designation the JSON's foil cards use must map in `mapHoloType` (the panel's **code** column names unmapped ones); add a case and a line to `src/data/__tests__/cardCatalog.test.ts` and the table in CLAUDE.md. Cards of an unmapped rarity silently disappear.
- **Room and binder** in `ROOMS` (`src/data/rooms.ts`): back wall, mat and print colours taken from the booster pack, a print shape, and a `binder` look whose cover contrasts with `back` (unit tests check every registered set has a room and the contrast).
- **Pack art** in `src/assets/<ABBR>-booster-pack.webp` (about 472×862, **transparent outside the pack** — no white surround, the crimp is cut from its alpha) and in `PACK_IMAGES` (`src/data/packImages.ts`).
- **Highlights** (optional): up to nine hand-picked chase cards in `HIGHLIGHT_PICKS` (`src/data/highlights.ts`); without them the showiest foils play.
- Add the set to the "Current Sets" table in `docs/CARD-SETS.md`.

Run `bun run build`, `bun test:unit`, `bun test:assets`, then look at it in `bun dev`: the pack in the set picker, the room and binder, a few cards of each rarity. Visual choices (room colours, pack art, picks) need the user's OK in a running preview before they land.

## 4. Shadowbox (optional, chase cards)

See `docs/SHADOWBOX.md`: `python3 -I scripts/shadowbox/split.py <id> <NNN>` with prompts in `scripts/shadowbox/prompts/`, then list the card in `SHADOWBOX_CARDS`.

## 5. Assets to the server

```bash
./scripts/sync-assets.sh selop@lopatkin.net <id>
```

Syncs only that set's folder (JSON and `.webp`, shadowbox layers included) to `/mnt/HC_Volume_102273859/pokebox-assets/<id>/`, never with `--delete`. SSH works without a password; sudo doesn't. Do it **before** the code goes live, or the new pack opens onto missing cards. The panel's **server** column compares the counts (Refresh it).

## 6. Ship

Land the branch (push to main); CI `docker-publish.yml` builds and pushes the image. Then the **user** redeploys the pokebox stack in Portainer with "Re-pull image" on — never try to deploy yourself. Afterwards the panel's header shows `live <sha> = main` (from `docker inspect pokebox`, label `org.opencontainers.image.revision`); check https://pokebox.lopatkin.net shows the new pack.
