# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This project is a Vue 3 + TypeScript + Three.js Pokemon card viewer with GLSL shaders.

## Commands

```bash
bun dev              # Start Vite dev server with HMR
bun run build        # Type-check (vue-tsc) + production build (Vite)
bun run lint         # Run oxlint + eslint with auto-fix
bun run format       # Prettier on src/
bun test:unit        # Run all unit tests (includes shader tests)
bun test:assets      # Verify texture files match set JSON (optional — needs local assets)
bun test:shader      # Run shader compilation and validation tests
bun test:e2e         # Playwright end-to-end tests
```

**Do NOT use bare `bun test`** — it invokes Bun's built-in test runner which lacks Vite's `@/` path aliases, `vite-plugin-glsl` imports, and Playwright's test harness. Always use the specific commands above (`bun test:unit`, `bun test:shader`, `bun test:e2e`).

To run a single test file: `bunx vitest run path/to/test.ts`
To filter by test name: `bunx vitest run -t "test name pattern"`

## Architecture

Pokebox is a Vue 3 + Three.js app that creates a parallax "window into a box" effect using real-time face tracking. The webcam tracks the user's head position and adjusts an off-axis perspective camera so the screen appears as a physical window into a 3D scene containing holographic Pokémon cards.

### Rendering pipeline

1. **Face tracking** (`useFaceTracking`) polls MediaPipe for head position → writes to `store.targetEye`
2. **Scene loop** (`useThreeScene.animate`) smoothly interpolates eye position, computes off-axis projection matrix; delegates per-frame uniform updates to `ShaderUniformUpdater` and fan animation to `FanAnimator`
3. **Off-axis camera** maps real-world eye coordinates to an asymmetric frustum so the 3D scene responds to head movement
4. **Card shaders** — Each card uses one of several holo shader types, automatically selected based on card type:
   - **Illustration Rare** (`illustration-rare.frag`): Multiple vertical rainbow bands with diagonal bars + glare, matching Pokémon illustration rare holo cards
   - **Regular Holo** (`regular-holo.frag`): Diagonal rainbow gradient with rotating bar patterns + layered radial glare, matching standard holo cards
   - **Special Illustration Rare** (`special-illustration-rare.frag`): Diagonal rainbow + fine line texture + three iridescent texture layers (iri-7, iri-8, iri-9) with pointer-responsive shifts + derived-gradient sparkle on etch relief that uses dFdx/dFdy of the foil texture as pseudo surface normals so sparkle bands follow embossed contours rather than sweeping in straight lines, with iri-1/iri-2 textures for per-texel variation, matching special illustration rare cards with silvery holographic finish. See `docs/shaders/special-illustration-rare.md`.
   - **Double Rare** (`double-rare.frag`): Birthday holo with grain texture, dual dank textures, and tilt-revealed sparkles
   - **Ultra Rare** (`ultra-rare.frag`): Metallic sparkle with fully parameterized brightness/contrast/bar controls
   - **Rainbow Rare** (`rainbow-rare.frag`): Metallic sparkle spotlight + iridescent glitter from iri-7 texture, for etched SV_ULTRA double rares
   - **Tera Rainbow Rare** (`tera-rainbow-rare.frag`): Rainbow holo overlay + metallic sparkle spotlight + dual etch sparkle layers, for Tera-tagged special illustration rares
   - **Flatsilver Reverse** (`flatsilver-reverse.frag`): Inverted-mask flat silver rainbow sheen over card border/text areas (outside artwork window) with pointer-responsive spotlight, for FLAT_SILVER+REVERSE common/uncommon reverse holos
   - **Master Ball** (`master-ball.frag`): Etch foil composite on card base for RAINBOW+ETCHED masterball holo cards
   - **Gold Foil** (`gold-foil.frag`): Gold Mega Hyper Rares (`ULTRA_GOLD_RAINBOW` cold foil): the printed yellow re-shaded as gold metal under a highlight that follows the eye, the etch foil lit as relief (a normal from its slope, glints on the ridges, darker grooves), and a luminosity-matched rainbow sheen that slides with tilt; a soft shoulder keeps it from blowing out. `COLD_FOIL_ETCHED` counts as etched in `loadSetCatalog`, so these cards load their etch foil
   - **Gold Hyper Rare** (`gold-hyper-rare.frag`): the Scarlet & Violet gold Hyper Rares (`SV_ULTRA` / `SV_ULTRA_SCODIX` + `ETCHED`): only what the print shows as gold (picked by hue in `goldness()`, since the holo mask is strongest on the art) becomes gold metal with the gold-foil lighting, while the full-colour art keeps its colours and only glints on its etched ridges
   - Shared GLSL functions live in `src/shaders/common/` and are included via `#include` (resolved by `vite-plugin-glsl`):
     - `common/blend.glsl` — blend modes (overlay, screen, color-dodge, hard-light, etc.)
     - `common/filters.glsl` — adjustBrightness, adjustContrast, adjustSaturate
     - `common/rainbow.glsl` — getSunColor, sunpillarGradient (6-hue rainbow palette)
     - `common/base-adjust.glsl` — unified brightness/contrast/saturation adjustment helper
     - `common/gold-metal.glsl` — gold body, etch-relief normal, eye-following highlight with ridge glints, rainbow sheen and a soft-shoulder grade (gold-foil, gold-hyper-rare)
     - `common/holo-shine.glsl` — classic TCG holo shine with mask-driven rainbow overlay at configurable angles
   - All holo types use the same base uniforms and are masked by grayscale textures (`uMaskTex`, `uFoilTex`)
   - Special illustration rare, ultra rare, and rainbow rare use iridescent textures loaded from `public/img/151/iri-{7,8,9}.webp`
   - Special illustration rare additionally loads sparkle iri textures from `public/img/151/iri-{1,2}.webp` for the tilt sparkle effect (loaded via `useCardLoader.loadSparkleIriTextures()`)

### Post-processing & tone mapping

The scene always renders through an `EffectComposer` chain: `RenderPass` → `UnrealBloomPass` → `BokehPass` → `OutputPass`. The compositor runs even when DOF and bloom are disabled (passes act as passthroughs), ensuring consistent tone mapping behavior.

**Tone mapping** is applied by `OutputPass` using `renderer.toneMapping` / `renderer.toneMappingExposure`. Three.js r182+ skips per-material tone mapping when rendering to FBO (`currentRenderTarget !== null`), so `OutputPass` is the only way to get tone mapping in the compositor pipeline. The `TONE_MAP` lookup in `useThreeScene.ts` maps `ToneMappingAlgorithm` (`'aces'` | `'agx'` | `'neutral'` | `'none'`) to Three.js constants. Exposure is driven by `renderer.toneMappingExposure = Math.pow(2, config.toneMapping.exposure)` every frame.

**Color space**: `renderer.outputColorSpace = LinearSRGBColorSpace` disables the sRGB transfer in `OutputPass`. Card shaders already output gamma-space sRGB in `gl_FragColor`, so an extra linear→sRGB conversion would double-gamma them (milky washed-out look).

**GraphicsPanel** (`src/components/GraphicsPanel.vue`) is the "Graphics and performance" page of the Tune drawer. It has a performance-overlay switch, an Air section (the dust switch) and three more sections:
1. **Tone Mapping** — algorithm selector (ACES Filmic / AgX / Neutral / None) + exposure slider
2. **Depth of Field** — enable toggle, aperture (f-stop), max blur, focus offset
3. **Bloom** — enable toggle, strength, radius, threshold

### Shader selection logic

Cards are assigned a `holoType` automatically by `mapHoloType()` in `cardCatalog.ts` based on the JSON metadata's `rarity.designation` and `foil.type`/`foil.mask` fields:

| Rarity | Foil Type | Shader |
|--------|-----------|--------|
| any | `RAINBOW` + `ETCHED` mask | `master-ball` |
| any | `FLAT_SILVER` + `REVERSE` mask | `flatsilver-reverse` |
| `COMMON` | `RAINBOW` + `HOLO` mask | `regular-holo` |
| `PIKACHU_RARE` | any | `regular-holo` |
| `SHINY_RARE` | any | `shiny-rare` |
| `SHINY_ULTRA_RARE` | any | `ultra-rare` |
| `SPECIAL_ILLUSTRATION_RARE` | `TERA` + `SHINY` tags | `tera-shiny-rare` |
| `SPECIAL_ILLUSTRATION_RARE` | `TERA` tag | `tera-rainbow-rare` |
| `MEGA_HYPER_RARE` | `ULTRA_GOLD_RAINBOW` | `gold-foil` |
| `HYPER_RARE` | `SV_ULTRA` / `SV_ULTRA_SCODIX` + `ETCHED` mask | `gold-hyper-rare` |
| `SPECIAL_ILLUSTRATION_RARE` / `HYPER_RARE` (other) / `MEGA_HYPER_RARE` (other) / `FUTURISTIC_RARE` | any | `special-illustration-rare` |
| `MEGA_ATTACK_RARE` | any | `tera-rainbow-rare` |
| `ULTRA_RARE` / `ACE_SPEC_RARE` | any | `ultra-rare` |
| `DOUBLE_RARE` | `TERA` or `MEGA_EVOLUTION` tag | `tera-rainbow-rare` |
| `DOUBLE_RARE` | `SUN_PILLAR` | `double-rare` |
| `DOUBLE_RARE` | `SV_ULTRA` + `ETCHED` mask | `rainbow-rare` |
| `DOUBLE_RARE` (falls through) / `ILLUSTRATION_RARE` | other | `illustration-rare` |
| `RARE` | `SV_HOLO` | `regular-holo` |
| `COMMON` / `UNCOMMON` / `RARE` (other) / any other rarity | other | none: `mapHoloType` returns `null` and the card is skipped from the catalog |

### Key modules

| Directory           | Role                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/stores/app.ts` | Single Pinia store — all global state (config incl. DOF/bloom/toneMapping, eye position, card selection, scene mode, set switching, mobile detection, panel toggles, pack opening animation state machine) |
| `src/composables/`  | Vue composables: `useThreeScene` (scene + render loop), `useCardLoader` (texture loading), `useFaceTracking` (MediaPipe), `useKeyboard`, `useFullscreen`, `useUniformWatchers` (registry-driven config→uniform sync), `useSceneTimers` (slideshow timer), `useSwipeGesture` (swipe detection: vertical for mobile stack mode, horizontal for binder pages) |
| `src/three/`        | Three.js builders: `buildCard` (card mesh + shader material), `BinderLayoutBuilder` (the binder's geometry and look) and `BinderAnimator` (page turns, inspecting a binder card), `buildBox` (shell geometry), `buildProps` (pack, deck and dice standing in the box), `buildPacks` / `PackAnimator` (the set picker's packs and their opening), `buildFurniture` (procedural objects), `CardSceneBuilder` (card scene orchestration — dispatches to layout builders), `CardNavigator` (card navigation), `MergeAnimator` (card transitions), `FanAnimator` (fan intro/hover/zoom animation), `FanLayoutBuilder` (fan arc layout), `StackAnimator` (stack intro/swipe animation), `StackLayoutBuilder` (stacked card layout for mobile), `ShaderUniformUpdater` (per-frame uniform push), `geometryHelpers`, `utils` |
| `src/shaders/`      | GLSL fragment shaders; shared functions in `common/` subdir, included via `#include` (resolved by `vite-plugin-glsl`)                                        |
| `src/data/`         | `binderPages.ts` (binder paging), `cardCatalog.ts` (JSON-driven card catalog with `SET_REGISTRY` and `loadSetCatalog()`), `defaults.ts` (initial config values), `highlights.ts` (`pickHighlights()`: a set's nine showiest cards, which the slideshow plays), `shaderRegistry.ts` (canonical uniform↔config mappings — single source of truth for all shader styles) |
| `src/types/`        | TypeScript interfaces: `AppConfig`, `CardCatalogEntry`, `SetDefinition`, `SetCardJson`, `CardTransform`, `EyePosition`, `DerivedDimensions`, `HoloType`, `ShaderStyle`, `ToneMappingConfig` |
| `docs/`             | `CARD-SETS.md` (card set system documentation, adding new sets), `SHADER-TESTING.md`                                                                         |

### Card catalog & texture system

The card catalog is **JSON-driven and supports multiple sets**. Card sets are defined in `SET_REGISTRY` (`src/data/cardCatalog.ts`) and their metadata is fetched at runtime from JSON files under `public/<setId>/`.

- `CARD_CATALOG` is a `shallowRef<CardCatalogEntry[]>` that updates reactively when switching sets
- `loadSetCatalog(setId)` fetches the set's JSON (the request promise is cached, so concurrent callers share one download; set JSONs are 0.8–1 MB each and are only fetched when a set or the all-set search needs them), filters to foil-only entries, picks the best foil variant per card number (priority: RAINBOW > non-FLAT_SILVER > FLAT_SILVER), and builds texture paths
- File variant prefixes (e.g., `ph`, `std`, `mph`, `ph2`) are extracted from the JSON `longFormID` field by a set-code-agnostic regex in `extractPrefix()`

Each `CardCatalogEntry` defines texture paths and shader type (relative to `public/`):

- `front` — base card image (`<setId>/fronts/{NNN}_front_2x.webp`)
- `mask` — grayscale holo area mask (`<setId>/holo-masks/<setId>_{NNN}_{prefix}.foil_up.webp`)
- `foil` — grayscale etched foil texture (empty string = no etch; `<setId>/etch-foils/<setId>_{NNN}_{prefix}.etch_up.webp`)
- `holoType` — which holo shader to use (see shader selection logic above)

`useCardLoader` loads all non-empty textures in parallel with error callbacks for graceful fallback on missing files. In fan mode loading is staged (`useThreeScene.loadForDisplay`): `loadFronts()` brings in the fronts so the hand can appear, then `loadCards()` adds masks and etch foils in the background; entries are marked `frontOnly` meanwhile and `upgradeFanCardShader()` returns `false` until they are complete, so the activation holds on the plain card. `clearCache()` bumps a generation counter so loads that finish after a set switch are dropped. `buildCardMesh` uses `ShaderMaterial` when any effect texture is present (selecting the appropriate fragment shader based on `holoType`), otherwise falls back to `MeshBasicMaterial`. The texture cache is cleared when switching sets to free GPU memory.

See `docs/CARD-SETS.md` for detailed documentation on the set system, JSON format, and how to add new sets. Releasing a set end to end follows the `add-set` skill (`.ultimate/skills/add-set/SKILL.md`), and Ultimate's **Sets** panel (`.ultimate/extensions/set-release/`) shows every set's release steps.

### Asset serving (local SSD)

In production, card assets are served from a local SSD mounted into the Docker container. Nginx serves them at `/card-assets/` from `/data/assets/` (mapped to `/mnt/HC_Volume_102273859/pokebox-assets/` on the host). The `VITE_ASSET_BASE_URL` env var is set to `/card-assets/` at build time, so all asset paths via `assetUrl()` in `src/utils/assetUrl.ts` resolve to same-origin requests — no CORS needed.

**Syncing assets to the server:**

```bash
# Download from S3 (one-time migration, requires rclone with hetzner remote)
./scripts/download-s3-assets.sh ./pokebox-assets

# Sync one set to the VPS (its folder only, nothing deleted)
./scripts/sync-assets.sh selop@lopatkin.net <setId>
```

The Docker volume mount (`/mnt/HC_Volume_102273859/pokebox-assets:/data/assets:ro`) is read-only and compatible with the container's `read_only: true` filesystem setting.

### Asset processing scripts

- **`process-set.sh`** — Main unified pipeline: downloads card images, upscales with Real-ESRGAN, and produces the `public/<setId>/` directory structure (fronts, holo-masks, etch-foils) expected by `cardCatalog.ts`

### Set picker and opening a pack

The set button opens the **set picker**: every set's booster pack standing in the box, like the binder, so head and mouse parallax apply. `buildPackRow` (`src/three/buildPacks.ts`) builds each pack as a pillowed foil wrapper (`pillowGeometry`) with ridged crimps (a canvas normal map), the set's art (`PACK_IMAGES`) on the front and a back drawn per set in its binder colours (`packBack`). The strip above the tear line is its own mesh. `packLayout` sizes them to fill the band between the toolbar and the picker's bar, centred in it, as seen from the eye at rest: on a desktop in one shallow arc, or in two rows (4 + 3) on a stepped riser when that makes them clearly bigger (a tall window), the current set's pack a little forward; on a phone or in a narrow or portrait window (`store.packPickerSingle`) one at a time: every pack stands in the middle of the riser, and browsing lowers the shown one into the riser before the next comes up (`PackAnimator.tickSingle`), so nothing passes through the walls. A unit test runs browsing and a whole opening on a phone and a narrow window and checks every pack stays inside the box. The risers wear the box's oak scan. Each pack's name is a printed tag on the riser's face under it (`tagTexture`, a canvas in the interface's font; the current set's is yellow and says "Showing now"), so names move with the packs exactly; they hide when a pack is chosen. The chosen pack opens in the middle of the band in front of the riser, grown as far as the band allows (`chosenScale`). `PACK_STYLE` holds the look. **Glare:** the wrapper is printed film (roughness 0.45, no metal) with only a faint lamp reflection (`shine`, faded by "Dim lights" in `tickPackLights`), so the art keeps its colours; don't turn it up the way the binder's sleeves once were. In the wireframe box (`plain`) the packs carry their own light. **When adding a set, its pack art needs a transparent surround** (the crimped outline is cut by `alphaTest`).

`BoosterPackModal.vue` is the picker's interface: a transparent dialog with one real `<button>` per pack, which `useThreeScene.syncPicker` moves over its pack every frame (`--x`, `--y`, `--w`, `--h`, at least 44px), so pointer, keyboard (←/→ move between packs, wrapping; Enter opens; Esc closes) and screen readers work as on plain HTML. A bar along the bottom holds the hint, Close and, one at a time, previous/next; touch swipes left/right. The buttons carry the set names for screen readers; nothing is drawn on them. The dock is hidden meanwhile, and so are the cards, the binder and the props (corner pack, deck and dice). Focus goes to the current set's pack on opening and back to the set button on closing. `store.packPickerFocus` is the hovered/focused pack (it lifts), or the one in the middle.

Choosing a pack (`store.openPack(setId)`) starts loading the set and `PackAnimator` opens it: the pack comes to the middle, shakes, and its top strip tears off at the crimp while the others sink into the riser. Then `store.packOpened()` deals the cards, or waits (`waiting-load`, the open pack sways, "Loading cards…") until the set has loaded. The cards come out of the pack's mouth (`PackAnimator.mouth()` is the intro origin) into the fan, or the stack on phones, whatever view you came from, while the spent pack drops away and is freed. Reduced motion only lifts the pack: no shake, tear or drop.

**State machine** (`store.packOpeningPhase`): `idle` → `opening` → `cascade` → `idle` (or `opening` → `waiting-load` → `cascade`). The config/displayCardIds watchers in `useThreeScene` skip rebuilds during `opening`/`waiting-load` so the fan intro doesn't fire twice; a full rebuild mid-opening skips straight to dealing.

**Fan inspect**: Click a fan card (or highlight it with the arrow keys and press Enter) to zoom it to the centre; the display mode stays `fan`. `FanAnimator` writes the zooming/zoomed card to `store.inspectedCardId` (the dock's hint line and the Foil shader page follow it). Esc or a click outside the card returns it to the hand; there is no caption or Close button over the card, the dock's hint line says how to close. Previous/next while inspecting runs the return and the next zoom side by side.

**Mobile stack mode**: On mobile, pack opening enters `stack` mode instead of `fan` — 5 cards pile with visible edges, swipeable up/down to cycle. The top card flies off and reappears at the bottom. The dock's previous/next swipe the stack, and its view switch (Stack / Single / Binder on mobile) leaves stack for single mode. On mobile the Tune drawer is a bottom sheet with Look, Motion and the About link; "Your screen" and the Advanced pages are desktop-only (`v-if="!store.isMobile"`).

### Box interior

In solid render mode `buildBoxShell` (`src/three/buildBox.ts`) builds a display case from photographed materials: oak veneer on the side walls, floor and ceiling, linen on the back wall, and a felt mat on the floor, inset from the walls. The back wall carries the set's print, faintly.

**A room per set.** `src/data/rooms.ts` holds one `RoomTheme` per set id (`ROOMS`, with `DEFAULT_ROOM` as the 151 room and the fallback): the tint of the linen back wall, the felt mat and optionally the wood, plus the print. The print is either `'silhouettes'` (the bundled 151 pattern image) or a shape (`sparkle`, `gem`, `bolt`, `chevron`, `slash`, `flame`) that `printTexture()` draws on a canvas in the room's `printColors`, cached per room. `applyRoom(scene, room, silhouettes)` recolours the existing materials (kept on `scene.userData.room`) and swaps the print in place, with no rebuild; `useThreeScene` calls it when `currentSetId` changes, which during pack opening happens while the chosen pack tears open. **When adding a set, add its room to `ROOMS`** (a unit test checks every registered set has its own), and its `binder` look (see Binder).

- **Scans** live in `public/img/box/` (`wood`, `linen`, `felt`, each with a `-normal` map; Poly Haven, CC0, about 330 KB together) and are loaded once by `loadInteriorTextures()`. `SCANS[...].tileCm` says how many centimetres of the real surface one repeat shows, and `lining()` tiles each surface from its size, so materials keep their scale when the box changes shape. A scan that fails to load leaves its surface plainly painted.
- **Tints:** the fabric scans are stored in neutral grey and flat-fielded (no uneven shading, so they tile cleanly even on a dark tint), and take any colour from the room's tint; the wood is natural unless a room tints it. `SCANS[...].relief` scales the normal map (the linen's is turned down so its slubs don't read as a quilt under the spotlight).
- **Colour space:** tints go through `paint()`, which skips the sRGB conversion. The scene outputs linear values unconverted and the textures are untagged, so paint must pass through the same way to look like its hex value.
- **Glow:** the light rig is aimed at the cards and back wall, so side walls, floor and ceiling carry part of their own colour as emissive (`GLOW`, using the scan as `emissiveMap`). `scene.userData.glowMaterials` lists them so "Dim lights" fades the glow with the lamps in `useThreeScene.animate`.
- **Shadows:** the renderer uses `VSMShadowMap` (blurred shadow maps), and `soften()` in `buildBox.ts` gives each shadow-casting light a small 512 map blurred a few texels wide (cheap: the blur costs map area times samples), so shadows are soft shade, not dark polygons. Two lights cast: the spotlight (to the side walls and back wall), and the room's directional light (`solidDir`, from the front and above), which throws every card and prop straight back onto the mat and the back wall behind it. That second shadow is what places the cards in the box; it is kept light (`shadow.intensity`). Its shadow camera is sized from the box diagonal so it covers the whole room, including cards that come forward of the screen plane (a unit test checks this; after changing the camera's bounds call `updateProjectionMatrix()`). There are no blob shadows on the floor under the cards: the cards hang in the front third of the box, and the floor below them is behind the dock.
- X-ray mode is unchanged.

**Air** (`src/three/buildAir.ts`, solid mode). Two things that tell the eye how deep the box is:

- **Depth shade** (`buildDepthShade`): one inward-facing box just inside the walls carries transparent dark gradients drawn on a canvas. The side walls, floor and ceiling darken toward the back (`DEPTH_SHADE`), and the back wall darkens a little along its edges (`EDGE_SHADE`). The side faces' UVs are rewritten to run front-to-back.
- **Dust** (`buildDust` / `tickDust`): 90 additive point sprites that drift, wrap at the walls and brighten inside the spotlight's cone; with "Dim lights" they glow warm and evenly. `store.dustMotes` (persisted, switch in Tune → Graphics → Air) turns it off, reduced motion hides it, and it is not built on phones. three.js sizes points as if the view were 90° tall, so the sprite size is scaled by the window's focal ratio (`2 * eyeDefaultZ / screenH`) to come out in centimetres; without that the motes are under a pixel.

**Props** (`src/three/buildProps.ts`, solid mode with the cards scene only). The cards use the front third of the box, so three things fill the rest at different depths, for the head-tracked view to slide past: the set's booster pack leaning in the back-left corner (a plane with the pack art from `PACK_IMAGES` in `src/data/packImages.ts`, the same map the set picker uses; `alphaTest` cuts its silhouette, for the shadow too), a face-down deck half-way in on the right (it wears the loader's card-back texture), and two dice near the front left. They are sized from `unit`, the smallest of the box's sides, so they stay inside a phone-shaped or shallow box (a unit test checks this). `dressProps(scene, pack, cardBack)` re-textures the pack and deck in place; `useThreeScene.dressScene()` calls it together with `applyRoom` when the set changes and when the card back finishes loading. Prop materials glow like the walls and are added to `scene.userData.glowMaterials`, so "Dim lights" fades them. **When adding a set, add its pack art to `PACK_IMAGES`.**

### Binder

`cardDisplayMode: 'binder'` shows the whole set in a card binder standing in the box, so head and mouse parallax apply. The cards are in catalog order, nine pockets (3×3) to a page. Desktop shows a spread of two pages (left = even page index), phones one page.

- **Paging** is pure logic in `src/data/binderPages.ts` (page count, the ids on a page or view, the page holding a card, `stepView`, `preloadIds`, the dock's "Pages 3–4 of 23" label). `store.binderPage` is the first page of the view, 0-based and spread-aligned on desktop. `store.displayCardIds` is the visible view's ids.
- **Geometry** is all in `src/three/BinderLayoutBuilder.ts`: `BINDER_STYLE` (colours, gaps, tilt, the V, layer offsets, glow and shine) and `buildBinder()`, which sizes the binder from `store.dimensions` (a shallow box flattens the tilt and V) and fits it between the toolbar and the dock as seen from the eye (`BINDER_STYLE.uiPx`, so the dock never covers the bottom row). It builds a padded cover in the set's look, black pocket pages (each empty pocket shows its outline and a faint Poké Ball, so the last page reads as empty pockets), pocket cards settled slightly unevenly, a two-layer clear sleeve (a haze with welded seams and pocket mouths, and an additive gloss layer reflecting a soft canvas-drawn lamp, `roomReflection()`, through a per-pocket bulge normal map), and D-rings on a ring plate. All textures are small procedural canvases. The board and haze glow with the walls (`scene.userData.glowMaterials`); the cards', cover's and reflections' dimming is the binder's own (`BinderAnimator.tickLights`): by candlelight the cards stay readable and warm. Restyle the binder there. `CardSceneBuilder.build` calls it with the set's look and returns no card meshes.
- **A binder per set**: each `RoomTheme` in `src/data/rooms.ts` carries a `binder` (`BinderLook`): cover colour, stitching colour, `ring: 'silver' | 'gold'`, `finish: 'matte' | 'gloss' | 'metallic'` and a `motif` (the room's print shape, or `'pokeball'` for 151) tooled in a row round the cover's border. `coverMap()` draws it on a canvas; `BINDER_STYLE.finish` maps the finish to roughness, metalness, grain and a reflection strength (faded by "Dim lights" in `tickLights` with the other shiny materials). The binder stands in front of its own room's back wall, so its cover must contrast with `back` (a unit test checks the lightness contrast). `restyleBinder(parts, look)` recolours and re-textures the cover, stitching and rings in place, disposing the old cover texture; `useThreeScene.dressScene()` calls it beside `applyRoom` when the set changes (a search result from another set, say). **When adding a set, add its binder look.**
- **Pockets** use 512-pixel thumbnails, not full fronts: `useCardLoader.loadThumbs(ids)` keeps exactly the current view plus the previous and next one (fetch + `createImageBitmap`, own cache, disposed when they leave the window, cleared with `clearCache`). The binder never loads every front in the set. `loadForDisplay` skips the binder.
- **Motion** is `src/three/BinderAnimator.ts`: `turn(dir)` swings a leaf about the spine in 0.5 s; the leaf is a two-sided page (`BinderLeaf`, its `back` filled mirrored), so it shows real cards on both faces throughout (instant under reduced motion, clamped at the ends, input ignored while turning). Pockets are re-textured in place, with no rebuild per page. `inspect(id)` lifts a card to the centre front, loads its full textures (`loadCards([id])`) and upgrades it to its holo shader with `upgradeFanCardShader`. `close()` puts it back. `stepInspect(dir)` moves to the neighbouring card and turns the page if needed. The highlighted pocket card comes forward and slides up out of its pocket's mouth with a yellow glow round it (`parts.highlight`). The held card writes `store.inspectedCardId` and gets the fan's DOF ramp. Its full textures are released when it goes back.
- **Input**: ←/→ (and the dock's previous/next, labelled "Previous page" / "Next page") turn a spread, or a page on a phone, where horizontal swipes do the same (`useSwipeGesture` left/right). ↑/↓ move a highlight through the visible cards in reading order (the mouse moves it too). Enter takes out the highlighted card, or the first one showing. A click takes out the card under the pointer. Esc or a click outside the card puts it back.
- **Links**: `?view=binder&set=<id>&page=<n>` (1-based) opens the binder; with `card=<id>` it opens that card's page and takes the card out (`store.binderOpenCardId`, handled by `useThreeScene.syncBinder`). `?tune=<page>` (`main`, `position`, `foil`, `graphics`, `tracking` or `about`; desktop only) opens the Tune drawer on that page at startup, e.g. `?tune=foil` for the Foil shader page (the holo lab links `?set=…&card=…&view=single&tune=foil`; `view=single` shows the card alone, like a shadowbox link); it is a one-shot deep link that `writeUrlParams` never writes. `writeUrlParams` writes `view`/`page` only in the binder and `card` there only while one is inspected. A search result in binder mode opens the card's page and takes it out (`store.goToCard` → `openBinderAt`). The binder and its page persist, on phones too.

### Shadowbox cards

In single view, a card listed in `SHADOWBOX_CARDS` (`src/data/shadowbox.ts`, so far Charizard ex sv3-5 199 and Mew ex sv4-5 232) can show as a **shadowbox**: its art cut into layers standing in a deep frame of stacked card edges, so head and mouse parallax slide the layers past each other. The dock's "Shadowbox" / "Flat card" button toggles `store.shadowboxOn`; `store.shadowboxShown` is single view + listed card + on, and `?shadowbox=1` opens it (`writeUrlParams` keeps it in the URL). The layers are made offline by `scripts/shadowbox/split.py` (holo mask + SAM 2 from per-card prompts in `scripts/shadowbox/prompts/`, holes filled by LaMa) into `public/<set>/shadowbox/<NNN>/` with a `manifest.json`; see `docs/SHADOWBOX.md`. `useCardLoader.loadShadowbox()` keeps one card's layers. `CardSceneBuilder.buildSingleCard` builds it with `buildShadowbox()` (`src/three/buildShadowbox.ts`, look in `SHADOWBOX_STYLE`): the stacked-edge block is the root mesh (its front at the card's position, `shadowboxDepth()` keeps the back clear of the back wall, a unit test checks it stays in the box), the scenery layers are lit matte planes that cast and receive the box's shadows and run on to the window's inner walls, which are lined with the back plate's edge (`windowLiners`), and the frame and the subject wear the card's holo shader. Its glow materials join `scene.userData.glowMaterials`; `userData.home` is where the idle float starts each frame. The toggle opens the box out of the flat card and folds it back (`setShadowboxOpen` scales the root's depth over `SHADOWBOX_STYLE.openSeconds`, ramped in `useThreeScene.animate`; instant with reduced motion), and while it is open the depth of field focuses on the subject layer (`shadowboxSubject`) with a light blur that grows with the opening, unless Tune's own DOF is on. Phones show the back plate, the subject and the frame.

### Slideshow and highlights

There is no carousel view any more (removed in favour of the slideshow; a `'carousel'` saved by an older build falls back to the fan). In single view the dock's Play button runs the slideshow (`useSceneTimers`, one step every 3s, Space toggles it). By default it plays the set's **highlights**: `store.highlightIds`, from `pickHighlights(setId, catalog)` in `src/data/highlights.ts` — the hand-picked `HIGHLIGHT_PICKS` for the set first, then its showiest foils by holo type and card number, nine at most. From a card that isn't a highlight it leads into the first one, then loops. `store.slideshowHighlights` (a switch in Tune → Look, persisted) turns that off, and the slideshow steps through every card instead. Both go through `CardNavigator` (`goTo(id)` / `navigate(dir)`), so each step gets the fade transition.

### Toolbar and dock

The toolbar (`ToolbarButtons.vue`) has two independently-positioned zones on desktop (CSS `display: contents` on the parent, each zone is `position: fixed`):

- **zone-left** (top-left): "Pokebox" wordmark and the set button ("Set <name>"), which opens the set picker (see "Set picker and opening a pack"). The zone is click-through except for its buttons.
- **zone-right** (top-right): status chip, "Dim lights" / "Brighten lights" (solid render mode only), "Tune" (`#tune-toggle`), fullscreen. Labels collapse to icons on mobile.

On mobile, both zones collapse into a single flex-wrap container.

Everything anchored to the bottom edge lives in `App.vue`'s `.bottom-stack` (a fixed, click-through flex column), so nothing hard-codes the dock's height:

- **`InstructionsModal.vue`** — the head-tracking / motion prompt card.
- **`CardDock.vue`** — the same controls in every view: previous card, view switch (Fan / Single / Binder; Stack replaces Fan on mobile), the page label in the binder, search across all sets (loads every set catalog on first focus), share, next card. In single view it also holds the slideshow button ("Play highlights" or "Play slideshow"), and on wide screens (`.dock--side-arrows`, not while Tune is open) the previous/next buttons are fixed to the left and right of the card instead of sitting in the dock. Choosing the active Fan/Stack again deals a new hand.
- **Controls in the box** (`src/three/buildControls.ts`, `store.sceneControls`: single view, solid mode, desktop, wide window, Tune closed). Previous and next become two tiles standing beside the card at its depth, and the dock stands on a plinth on the mat, so they take part in the parallax. They are pictures only: the dock's HTML stays on top (`.dock--in-scene`, transparent), so clicks, Tab, focus rings, screen readers and the search input work as before. `useThreeScene.syncControls()` runs each frame: it places the tiles beside the card, projects them and moves the arrow buttons over them (`--x`, `--y`, `--size`, at least 44px), sizes the plinth to the dock's rect (the plinth's face lies in the screen plane, so the HTML on it never moves), and mirrors hover/focus/press onto the tiles (they come forward or sink; with reduced motion they only change colour). Unlike the props they are not in `glowMaterials`, so they stay readable with "Dim lights", and they step aside while the layers are exploded (M). Everywhere else the dock is plain HTML as above.

**Tune drawer** (`TuneDrawer.vue`) is the only settings surface. `store.tunePage` (`null` = closed, `'main'`, or an Advanced page) drives it:

- **About page** (`about`, linked from the bottom of the main page, also on mobile): what Pokebox is, privacy (video stays on the device; the load-timing line only shows when `VITE_OTEL_COLLECTOR_URL` is set), credits. Keep it true when tracking, storage or telemetry change.
- **Main page:** Look (holo intensity, box depth, card float, slideshow highlights, wireframe box = `renderMode: 'xray'`), Head tracking / Motion (status, Turn on/off, movement scale), Your screen (preset picker that writes `screenWidthCm`/`screenHeightCm`, cm sliders only for "Custom size", viewing distance), Advanced links, Reset to defaults.
- **Advanced pages:** `position` (scene mode, card transform, lighting — defined as slider arrays in `TuneDrawer.vue`), `foil` (`ShaderControlsPanel.vue`: per-foil slider sections, a foil picker that follows the card in front, Copy settings, Reset this foil), `graphics` (`GraphicsPanel.vue`), `tracking` (smoothing, webcam offsets; `store.isPanelOpen` is true only here, which shows `VideoFeed` and `TrackingData`).
- Every slider is a `tune/TuneSlider.vue` (label tied to the input). The shared `.tune-*` styles live unscoped in `TuneDrawer.vue`, nested under `.tune-drawer`.
- The drawer takes Esc first (capture-phase handler), as does the set picker. "Turn off" calls `useFaceTracking().stop()`, which releases the camera stream.

Previous/next go through `store.stepCard(dir)`, which is implemented in `useThreeScene` (it needs the animators) and registered with `store.registerSceneActions()`.

**Keys** (`useThreeScene.onKeydown`, ignored while typing in an input): ←/→ or B/N previous/next card (in the binder: turn the page, or step the inspected card), ↑/↓ move the binder's highlight, Enter inspects the highlighted fan or binder card, Esc closes it, Space toggles the slideshow (single), `/` focuses search (`CardDock`), M merges layers (single). The eye moves with A/D, W/S and Q/E (depth), P toggles the perf overlay (`useKeyboardControls`).

### Theme

The interface is light and playful to match the franchise: white "menu box" panels with a navy outline on a hard drop shadow, yellow for selected and primary, blue for links, focus and sliders, red only for errors. All of it comes from the custom properties in `src/assets/app.css` (`:root`): surfaces (`--paper`, `--well`, `--hairline`), `--ink` / `--ink-soft`, colours (`--pika*`, `--blue`, `--red*`, `--amber`, `--green`), shape (`--line`, `--lift`, `--focus`, `--r-panel`, `--r-control`, `--r-inner`) and `--font` (M PLUS Rounded 1c, self-hosted in 500/700/800). Use the tokens; don't hard-code colours in components. Things that float over the scene get `border: var(--line)` plus `box-shadow: var(--lift)`; controls inside a panel sit on `--well` with a `--hairline` border.

### Accessibility conventions

- Interface text is M PLUS Rounded 1c at 13–14px (16px for mobile inputs); controls are at least 44px tall with a visible `:focus-visible` outline; every slider is a `TuneSlider` so it has a label.
- Toggles are labelled with what they will do ("Dim lights" / "Brighten lights", "Play slideshow" / "Stop slideshow").
- **Reduced motion:** `utils/reducedMotion.ts` exposes a live `prefersReducedMotion` ref. With it on, pointer parallax travels 40% as far, and the idle float stops. `app.css` cuts CSS transitions and animations globally. Opening a pack only lifts it (no shake, tear or drop).
- Overlays take Esc in order: set picker and Tune drawer first (capture phase), then an inspected fan card, then the prompt card.

### State-driven rebuilds

The scene watches store properties and rebuilds accordingly:

- **Full rebuild** (clears scene): screen dimensions, box depth, scene mode, render mode changes
- **Transform update** (no rebuild): card position/rotation changes
- **Uniform update** (no rebuild): holo intensity, eye position, time

### Deployment

The app is containerized with Docker (`Dockerfile` + `docker-compose.yml`):
- Multi-stage build: Node 22 builder → Nginx Alpine serving the Vite production bundle
- Nginx exposes `/health` (healthcheck) and `/nginx_status` (metrics scraping, Docker-internal only)
- The app container joins an external `monitoring` Docker network
- A merge to main makes CI (`docker-publish.yml`) build and push the image; it goes live when the stack is redeployed in Portainer with "Re-pull image" on (nothing pulls it automatically). The running revision is the `org.opencontainers.image.revision` label in `docker inspect pokebox`
- Monitoring stack (Prometheus + Grafana) lives in a separate repo (`pokebox-observability`)

## Conventions

- Path alias `@/` → `src/`
- Shader uniforms prefixed `u` (e.g. `uCardTex`), varyings prefixed `v` (e.g. `vUv`)
- Use `shallowRef` for Three.js objects to avoid deep reactivity overhead
- `worldScale` is `1.0` — scene units equal centimeters
- Card assets live under `public/<setId>/{fronts,holo-masks,etch-foils}/` (one directory per set)
- Seeded PRNG (`mulberry32`) for reproducible procedural layouts
- MediaPipe is dynamically imported to avoid bundling the full library
- The OpenTelemetry SDK (`src/telemetrySdk.ts`) is its own chunk, imported by `src/telemetry.ts` only when `VITE_OTEL_COLLECTOR_URL` is set; `tracer` works before it arrives (spans are no-ops until the provider registers)
- Mobile detection (`store.isMobile`) is evaluated once in the Pinia store; on mobile, `cardDisplayMode` defaults to `'single'` and the dock's view switch offers Stack / Single / Binder
- Card display modes: `single` (one card), `fan` (7-card hand), `stack` (5-card swipeable pile for mobile), `binder` (the whole set in a 3×3-pocket binder, a spread on desktop, one page on mobile)

## Testing

### Shader Testing

**IMPORTANT**: Always run shader tests after modifying GLSL shaders to catch compilation errors before runtime.

```bash
bun test:shader  # Run all shader tests (~1 second)
```

The shader test suite (`src/shaders/__tests__/`) includes:

1. **Static Validation** (`shader-validation.test.ts`)
   - Detects undefined function calls (e.g., missing blend mode functions)
   - Validates all uniforms and varyings are declared
   - Checks for balanced braces and parentheses
   - Verifies `gl_FragColor` is set and precision is declared
   - Runs instantly without WebGL context

2. **Compilation Tests** (`shader-compilation.test.ts`)
   - Creates ShaderMaterial for each shader variant
   - Verifies Three.js can parse shaders without errors
   - Validates uniform configuration

**When adding new shaders**:

1. Use shared includes (`#include "common/blend.glsl"`, etc.) instead of copy-pasting blend modes/filters
2. Add shader to both test files
3. List required uniforms in compilation test
4. Run `bun test:shader` to verify
5. Add uniform↔config mappings to `SHADER_UNIFORM_REGISTRY` in `src/data/shaderRegistry.ts`, defaults to `src/data/defaults.ts`, types to `AppConfig` in `src/types/`, and the fragment shader import to `buildCard.ts`
6. Add a section to the `sections` array in `ShaderControlsPanel.vue` (the Tune drawer's Foil shader page) with slider definitions for all configurable uniforms — without this, the page says the card's foil has no controls yet and the foil can't be picked

**When modifying shader uniforms**:

or adding new visual controls, ALWAYS update all related files in a single pass: the shader (.glsl/.frag), `shaderRegistry.ts` (uniform↔config mapping), `defaults.ts` (default values), the Vue component (`ShaderControlsPanel.vue`), and the `AppConfig` type. The registry is the single source of truth — `buildCard.ts` reads initial values from it and `useUniformWatchers.ts` creates reactive watchers from it automatically. Do not consider the task complete until all files are updated.

**When modifying shared includes** (`src/shaders/common/*.glsl`):

- Changes affect ALL shaders that include them — run `bun test:shader` and visually verify
- Never remove a function from a shared include without checking all consuming shaders

**Common errors caught by tests**:

- Undefined blend mode functions (e.g., `blendScreen` not defined)
- Missing uniform declarations
- Type mismatches in GLSL operations
- Syntax errors (missing semicolons, unbalanced braces)

See `docs/SHADER-TESTING.md` for detailed testing documentation.

### Asset Integrity Testing

```bash
bun test:assets  # Optional — requires card assets in public/
```

The asset integrity test (`src/data/__tests__/asset-integrity.test.ts`) verifies that every texture path generated by the card catalog logic has a matching file on disk. For each set in `SET_REGISTRY`, it reads the set JSON, runs the same `pickBestFoilEntry` + `extractPrefix` logic as the runtime, and checks that front, holo-mask, and etch-foil files exist under `public/`. This test is **excluded from `bun test:unit`** because contributors typically don't have the full card asset sets locally. Run it after processing a new set or renaming asset files.
