# Shadowbox cards

A shadowbox shows a card's art cut into layers standing one behind the other in a deep frame of stacked card edges, like the paper-cut shadowboxes collectors build. Moving the head (or the mouse) slides the layers past each other.

## Making the layers (offline)

The layers are made once per card on a Mac with an Apple GPU (MPS) and served like every other card asset:

```bash
pip install torch transformers opencv-python pillow   # Sam2Model needs a recent transformers
python3 -I scripts/shadowbox/split.py sv3-5_en 199 --sheet /tmp/sheet.png
```

It reads the card's front and holo mask from `public/<set>/` and its prompts from `scripts/shadowbox/prompts/<set>_<NNN>.json`, and writes `public/<set>/shadowbox/<NNN>/`: `L0.webp … Ln.webp` (back to front), `frame.webp` and `manifest.json`. It takes about 40 s per card. The first run downloads SAM 2.1 (Hugging Face) and big-lama (about 200 MB, into `~/.cache/shadowbox`).

- **Subject and frame** come from the holo mask: the Pokémon's silhouette and every printed glyph are black there. The prompts' `subject.box` says which dark shape is the Pokémon. `frame` boxes add printed panels the mask shows as holo (the "evolves from" disc, the HP swoosh).
- **Painted Pokémon in the scenery** (Diglett, Oddish, Poliwag on Mew ex) are dark in the holo mask like print: `notPrint` objects (SAM-cut from their boxes) keep them with the art.
- **Ink lines:** each cut takes the black outline along its edge (`take_outline`), and LaMa never paints next to a foreign outline, so no line is drawn twice. `walls: false` on a layer (clouds) keeps it off the side walls.
- **Text on a light ground** (`textKeyline: true`, Mew ex): the frame takes the white keyline and antialiasing round the printed text too, so no halo stays in the art. Leave it off on dark art.
- **Depth:** `z` runs from the back plate (0, the stack's back) to the printed frame (1); spread the layers over the whole range (the subject near 0.9) so they fill the stack.
- **Middle layers** are cut by SAM 2 from the prompts' boxes and points (`[x, y, 1]` keeps, `[x, y, 0]` excludes; card fractions from the top left). A shape belongs to the nearest layer that claims it.
- **Cleanup:** each SAM cut is closed, rid of specks and pinholes and smoothed (`refine`, `REFINE_*`).
- **To the walls:** a scenery layer that comes near the art window's side runs on to the stack's inner wall from there down (`to_walls`, `WALL_REACH`), so no layer stops short of the wall in a notch. At runtime the window's four inner walls are lined with the back plate's own edge stretched back to the plate (`windowLiners` in `buildShadowbox.ts`), so a side view shows the layers' edges against art-coloured walls, not the white stack.
- **Holes** behind every layer are painted in by LaMa (the card's border and the printed panels too, so the back plate continues the sky under them), and each layer reaches `UNDERLAP` px under the layers in front, so no gap opens when the head moves.
- Check the contact sheet (`--sheet`): the layer map, then each layer on a checkerboard. Adjust the prompts and run again.

Then list the card in `SHADOWBOX_CARDS` (`src/data/shadowbox.ts`).

## Serving

`public/<set>/` is not in git, so the layers travel with the other card assets. Sync them to the server with the rest:

```bash
./scripts/sync-assets.sh user@server ./pokebox-assets   # after copying public/<set>/shadowbox/ into the asset tree
```

## In the app

In single view the dock shows **Shadowbox** for listed cards (and **Flat card** to go back); `?shadowbox=1` opens it directly. `buildShadowbox()` (`src/three/buildShadowbox.ts`, look in `SHADOWBOX_STYLE`) builds the stacked-edge block with the art window cut out, the layers inside it, and the printed frame on its front. The frame and any layer with `foil` other than `none` wear the card's own holo shader with its whole-card mask and etch foil; the scenery layers are matte, lit and shadowed. Phones show only the back plate, the subject and the frame.
