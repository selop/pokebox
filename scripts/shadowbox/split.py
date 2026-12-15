"""Split a card front into shadowbox layers.

    python3 -I scripts/shadowbox/split.py sv3-5_en 199 [--public public] [--sheet out.png]

Reads public/<set>/fronts/<NNN>_front_2x.webp, its holo mask and the card's
prompts (scripts/shadowbox/prompts/<set>_<NNN>.json), and writes
public/<set>/shadowbox/<NNN>/{L0..Ln.webp, manifest.json}, back to front:

- the back plate: the whole art, with everything nearer filled in by LaMa;
- one layer per prompt entry, cut by SAM 2 from its boxes (and points);
- the subject: the Pokemon's silhouette, which the holo mask already holds;
- the frame: the card's border, header, info strip and every printed glyph.

Each layer reaches a little way under the layers in front of it, filled where
they covered it, so moving the head never opens a gap. A contact sheet (the
layer map and every layer on a checkerboard) goes to --sheet for review.
Needs torch, transformers (Sam2Model), opencv-python, pillow; the LaMa model
(big-lama.pt, about 200 MB) is fetched to ~/.cache/shadowbox on first use.
"""

import argparse
import glob
import json
import os
import urllib.request

import cv2
import numpy as np
import torch
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
LAMA_URL = 'https://github.com/enesmsahin/simple-lama-inpainting/releases/download/v0.1.0/big-lama.pt'
LAMA_PATH = os.path.expanduser('~/.cache/shadowbox/big-lama.pt')
SAM_ID = 'facebook/sam2.1-hiera-base-plus'
DEVICE = 'mps' if torch.backends.mps.is_available() else 'cpu'

# The card's printed parts (fractions of the card): its border ring and the
# info strip at the bottom always belong to the frame
BORDER = 0.045
STRIP_TOP = 0.845
# Dark in the holo mask and at least this share of the card: the subject
SUBJECT_MIN_AREA = 0.004
# How far (px at 2x) each layer reaches under the layers in front of it
UNDERLAP = 28
# Cleaning the cut layers (px at 2x): gaps closed, specks and holes below
# this share of the card dropped, outline smoothed
REFINE_CLOSE = 6
REFINE_MIN_AREA = 0.0015
REFINE_SMOOTH = 4
# Ink lines and the white keyline round printed text (luminance, 0-255)
INK_DARK = 90
KEYLINE_WHITE = 215
# A layer this close (px at 2x) to the art window's edge runs on to the stack's walls
WALL_REACH = 48
# LaMa works on the card at this height and the fill is scaled back up
LAMA_H = 1024


def disk(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def grow(mask, r):
    return cv2.dilate(mask.astype(np.uint8), disk(r)) > 0


def load_inputs(public, set_id, card):
    front = Image.open(f'{public}/{set_id}/fronts/{card}_front_2x.webp').convert('RGBA')
    rgba = np.array(front)
    h, w = rgba.shape[:2]
    masks = glob.glob(f'{public}/{set_id}/holo-masks/{set_id}_{card}_*.foil_up.webp')
    if not masks:
        raise SystemExit(f'no holo mask for {set_id} {card}')
    holo = np.array(Image.open(masks[0]).convert('L').resize((w, h), Image.BILINEAR))
    return rgba, holo


def printed_parts(holo, rgb, card_alpha, dark_below, subject_box, art, keyline=False):
    """The frame layer and the subject, both from the holo mask.

    The mask is black where the card has no holo: the Pokemon's silhouette and
    every printed glyph (name, HP, attacks, energy icons). Big dark shapes
    lying mostly inside the prompt's subject box are the subject. Painted
    Pokemon in the scenery are dark in the mask too: `art` (their SAM cuts)
    keeps them with the art. Every other dark shape is print.
    """
    h, w = holo.shape
    yy, xx = np.mgrid[0:h, 0:w]
    fy, fx = yy / h, xx / w
    window = (fx > BORDER) & (fx < 1 - BORDER) & (fy > BORDER) & (fy < STRIP_TOP)
    dark = (holo < dark_below) & window

    n, lab, stats, _ = cv2.connectedComponentsWithStats(dark.astype(np.uint8), connectivity=8)
    subject = np.zeros((h, w), bool)
    glyphs = np.zeros((h, w), bool)
    bx0, by0, bx1, by1 = (np.array(subject_box) * [w, h, w, h]).astype(int)
    for i in range(1, n):
        part = lab == i
        area = stats[i, cv2.CC_STAT_AREA]
        inside = part[by0:by1, bx0:bx1].sum() / area
        if area >= SUBJECT_MIN_AREA * h * w and inside > 0.8:
            subject |= part
        elif art[part].mean() > 0.5:
            # Mostly inside a painted Pokemon: its linework, not print
            continue
        else:
            glyphs |= part
    # Close the silhouette's pinholes; glyphs get a little outline so their
    # antialiased edges come along
    subject = cv2.morphologyEx(subject.astype(np.uint8), cv2.MORPH_CLOSE, disk(4)) > 0
    subject = fill_holes(subject)
    # Icons are printed as outlines in the mask: take their insides too
    glyphs = fill_holes(grow(glyphs, 3)) & ~subject
    # Text printed on a light painted ground (Mew ex) has a white keyline and
    # dark antialiasing beyond the mask's glyphs: take them along, or they stay
    # behind as halos in the art. Off by default: on dark art it would pull
    # the art's own darks onto the frame
    lum = rgb.mean(2)
    for _ in range(2 if keyline else 0):
        glyphs |= grow(glyphs, 4) & ((lum > KEYLINE_WHITE) | (lum < INK_DARK)) & window & ~subject
    frame = (~window | glyphs) & (card_alpha > 0)
    return frame, subject, window


def refine(mask):
    """Clean a SAM cut: drop specks and pinholes, then smooth its outline."""
    h, w = mask.shape
    m = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, disk(REFINE_CLOSE))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, disk(REFINE_CLOSE))
    for target in (1, 0):
        part = (m == target).astype(np.uint8)
        n, lab, stats, _ = cv2.connectedComponentsWithStats(part, connectivity=8)
        for i in range(1, n):
            if stats[i, cv2.CC_STAT_AREA] < REFINE_MIN_AREA * h * w:
                m[lab == i] = 1 - target
    smooth = cv2.GaussianBlur(m.astype(np.float32), (0, 0), REFINE_SMOOTH)
    return smooth > 0.5


def to_walls(mask, window_px):
    """Run a scenery layer out to the stack's side walls, without steps.

    The stack's inner walls stand at the art window's left and right edges.
    A layer that stops short of them, or reaches them only in some rows,
    shows the wall through notches from the side. So from the first row where
    the layer comes within WALL_REACH px of a side to the last, it covers that side (at least WALL_REACH wide, out to its own pixels where
    they come closer), and every row runs on to the card's edge, hidden in the
    stack. Layers nearer the eye cover what lies below them, so each layer meets
    the wall along one clean contour.
    """
    x0, y0, x1, y1 = window_px
    h, w = mask.shape
    out = mask.copy()
    r = WALL_REACH
    xs = np.arange(w)[None, :]
    for side in ('left', 'right'):
        band = mask[:, x0 : x0 + r] if side == 'left' else mask[:, x1 - r : x1]
        hit = band.any(1)
        hit[: y0] = False
        hit[y1:] = False
        if not hit.any():
            continue
        # Only across the layer's own height at that wall: a cloud touching the
        # side doesn't become a pillar, a hill closes its notches
        top = int(hit.argmax())
        bottom = h - int(hit[::-1].argmax())
        rows = np.zeros(h, bool)
        rows[top:bottom] = True
        if side == 'left':
            reach = np.where(hit, x0 + band[:, ::-1].shape[1] - 1 - band[:, ::-1].argmax(1), x0 + r)
            reach = np.maximum(reach, x0 + r)
            out |= rows[:, None] & (xs <= reach[:, None])
        else:
            reach = np.where(hit, x1 - r + band.argmax(1), x1 - r)
            reach = np.minimum(reach, x1 - r)
            out |= rows[:, None] & (xs >= reach[:, None])
    return out


def take_outline(mask, rgb):
    """Grow a cut over the ink line along its edge, so the shape keeps its
    own outline (cut on the outside of the line) and the layer behind gets none."""
    ink = rgb.mean(2) < INK_DARK
    for _ in range(3):
        mask = mask | (grow(mask, 4) & ink)
    return mask


def fill_holes(mask):
    m = mask.astype(np.uint8)
    contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    out = np.zeros_like(m)
    cv2.drawContours(out, contours, -1, 1, cv2.FILLED)
    return out > 0


class Sam:
    def __init__(self):
        from transformers import Sam2Model, Sam2Processor

        self.proc = Sam2Processor.from_pretrained(SAM_ID)
        self.model = Sam2Model.from_pretrained(SAM_ID).to(DEVICE).eval()

    def cut(self, image, obj):
        """One object: a box in card fractions, optionally with points [x, y, 1|0]."""
        h, w = image.shape[:2]
        kw = {}
        if 'box' in obj:
            x0, y0, x1, y1 = obj['box']
            kw['input_boxes'] = [[[x0 * w, y0 * h, x1 * w, y1 * h]]]
        if obj.get('points'):
            kw['input_points'] = [[[[p[0] * w, p[1] * h] for p in obj['points']]]]
            kw['input_labels'] = [[[int(p[2]) for p in obj['points']]]]
        inputs = self.proc(images=Image.fromarray(image), return_tensors='pt', **kw)
        sizes = inputs.pop('original_sizes')
        inputs = {k: (v.float() if v.dtype == torch.float64 else v).to(DEVICE) for k, v in inputs.items()}
        with torch.no_grad():
            out = self.model(**inputs, multimask_output=True)
        masks = self.proc.post_process_masks(out.pred_masks.cpu(), sizes)[0][0]
        best = int(out.iou_scores.cpu()[0][0].argmax())
        return masks[best].numpy() > 0


class Lama:
    def __init__(self):
        if not os.path.exists(LAMA_PATH):
            os.makedirs(os.path.dirname(LAMA_PATH), exist_ok=True)
            print('fetching LaMa …')
            urllib.request.urlretrieve(LAMA_URL, LAMA_PATH + '.part')
            os.replace(LAMA_PATH + '.part', LAMA_PATH)
        self.model = torch.jit.load(LAMA_PATH, map_location=DEVICE).eval()

    def fill(self, rgb, hole, crop=None):
        """rgb with the hole painted in; only the hole's pixels change.

        With crop (x0, y0, x1, y1 in px) LaMa sees only that part, so the
        card's grey border isn't carried into holes that touch the window.
        """
        if not hole.any():
            return rgb
        if crop:
            x0, y0, x1, y1 = crop
            out = rgb.copy()
            out[y0:y1, x0:x1] = self.fill(rgb[y0:y1, x0:x1], hole[y0:y1, x0:x1])
            return out
        h, w = hole.shape
        s = LAMA_H / h
        sw, sh = int(round(w * s / 8)) * 8, LAMA_H
        img = cv2.resize(rgb, (sw, sh), interpolation=cv2.INTER_AREA)
        m = cv2.resize(hole.astype(np.uint8), (sw, sh), interpolation=cv2.INTER_NEAREST)
        x = torch.from_numpy(img).permute(2, 0, 1)[None].float().div(255).to(DEVICE)
        k = torch.from_numpy(m)[None, None].float().to(DEVICE)
        with torch.inference_mode():
            y = self.model(x, k)[0].permute(1, 2, 0).clamp(0, 1).mul(255).byte().cpu().numpy()
        up = cv2.resize(y, (w, h), interpolation=cv2.INTER_CUBIC)
        # Feather the seam a few pixels into the kept art
        blend = cv2.GaussianBlur(grow(hole, 3).astype(np.float32), (0, 0), 2)[..., None]
        return (up * blend + rgb * (1 - blend)).astype(np.uint8)


def soft_alpha(mask):
    """Binary cut to an antialiased alpha."""
    a = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 0.8)
    return (a * 255).clip(0, 255).astype(np.uint8)


def checker(h, w, n=32):
    yy, xx = np.mgrid[0:h, 0:w]
    return np.where(((yy // n + xx // n) % 2)[..., None] == 0, 200, 150).astype(np.uint8).repeat(3, 2)


def contact_sheet(rgb, layers, colours, path):
    h, w = rgb.shape[:2]
    s = 0.25
    sw, sh = int(w * s), int(h * s)
    tiles = []
    lay = np.zeros((h, w, 3), np.uint8)
    for (_, alpha), c in zip(layers, colours):
        lay[alpha > 127] = c
    tiles.append(cv2.resize((rgb * 0.45 + lay * 0.55).astype(np.uint8), (sw, sh)))
    for img, alpha in layers:
        a = cv2.resize(alpha, (sw, sh))[..., None] / 255
        tiles.append((cv2.resize(img, (sw, sh)) * a + checker(sh, sw, 12) * (1 - a)).astype(np.uint8))
    Image.fromarray(np.hstack(tiles)).save(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('set_id')
    ap.add_argument('card')
    ap.add_argument('--public', default='public')
    ap.add_argument('--sheet')
    args = ap.parse_args()

    with open(f'{HERE}/prompts/{args.set_id}_{args.card}.json') as f:
        prompts = json.load(f)
    rgba, holo = load_inputs(args.public, args.set_id, args.card)
    rgb, card_alpha = rgba[..., :3].copy(), rgba[..., 3]
    sam = Sam()
    # Painted Pokemon in the scenery: art, though the mask shows them like print
    art = np.zeros(holo.shape, bool)
    for obj in prompts.get('notPrint', []):
        art |= sam.cut(rgb, obj)
    frame, subject, window = printed_parts(
        holo,
        rgb,
        card_alpha,
        prompts.get('darkBelow', 90),
        prompts['subject']['box'],
        art,
        prompts.get('textKeyline', False),
    )
    # Printed panels the mask shows as holo (the "evolves from" disc and bar,
    # the HP swoosh) join the frame when the prompts name them
    for obj in prompts.get('frame', []):
        frame |= sam.cut(rgb, obj) & ~subject
    # Art layers between the back plate and the subject, back to front
    middle = []
    for layer in prompts['layers']:
        cut = np.zeros_like(subject)
        for obj in layer['cut']:
            cut |= sam.cut(rgb, obj)
        for obj in layer.get('drop', []):
            cut &= ~sam.cut(rgb, obj)
        cut = take_outline(refine(cut), rgb)
        middle.append((layer, cut & window & ~subject))
    # A shape belongs to the nearest layer that claims it
    for i in range(len(middle)):
        nearer = np.zeros_like(subject)
        for _, c in middle[i + 1 :]:
            nearer |= c
        middle[i] = (middle[i][0], middle[i][1] & ~nearer)

    # Glyphs printed over the art come off the art: the frame carries them
    glyphs_in_art = frame & window
    sub = prompts.get('subject', {})
    stack = (
        [({'name': 'back', 'z': 0.0, 'foil': 'none'}, window | ~frame)]
        + [({'name': l['name'], 'z': l['z'], 'foil': l.get('foil', 'none'), 'walls': l.get('walls', True)}, c) for l, c in middle]
        + [({'name': 'subject', 'z': sub.get('z', 0.75), 'foil': sub.get('foil', 'etch')}, subject)]
    )

    lama = Lama()
    h, w = subject.shape
    window_px = (int(BORDER * w), int(BORDER * h), int((1 - BORDER) * w), int(STRIP_TOP * h))
    out_dir = f'{args.public}/{args.set_id}/shadowbox/{args.card}'
    os.makedirs(out_dir, exist_ok=True)
    manifest = {
        'set': args.set_id,
        'card': args.card,
        # The art window inside the printed border, as card fractions from the top left
        'window': [BORDER, BORDER, 1 - BORDER, STRIP_TOP],
        'layers': [],
    }
    sheet = []
    for i, (meta, own) in enumerate(stack):
        nearer = glyphs_in_art.copy()
        for _, c in stack[i + 1 :]:
            nearer |= c
        # Scenery layers run on to the stack's side walls (the subject floats free)
        scenery = 0 < i < len(stack) - 1
        alpha = own if i == 0 else own | (grow(own, UNDERLAP) & nearer)
        walls = meta.pop('walls', True)
        if scenery and walls:
            alpha = to_walls(alpha, window_px)
        # Paint in what the nearer layers hide, a little wider than they are.
        # Where a layer was run on to the walls it keeps the card's own pixels,
        # so it matches the layers behind it exactly. The card's border is painted over too (the frame block hides it), so
        # LaMa continues the sky under the printed panels, not the grey border
        hole = (grow(nearer, 6) & window) | grow(frame, 16) | ~window
        # Ink next to the hole that isn't this layer's: LaMa would draw it on
        # as a second outline under the layer in front
        mine = own if i > 0 else np.zeros_like(own)
        hole |= grow(hole, 10) & (rgb.mean(2) < INK_DARK) & window & ~mine
        img = lama.fill(rgb, hole) if i < len(stack) - 1 or glyphs_in_art.any() else rgb
        a = soft_alpha(alpha & (card_alpha > 0))
        if i == 0:
            a = np.minimum(card_alpha, 255)
        name = f'L{i}.webp'
        Image.fromarray(np.dstack([img, a])).save(f'{out_dir}/{name}', quality=88, method=6)
        manifest['layers'].append({'src': name, **meta})
        sheet.append((img, a))
        print(f'{name} {meta["name"]:<10} z={meta["z"]:.2f} {(alpha.mean() * 100):5.1f}% of the card')

    frame_a = soft_alpha(frame)
    Image.fromarray(np.dstack([rgb, np.minimum(frame_a, card_alpha)])).save(f'{out_dir}/frame.webp', quality=90, method=6)
    manifest['frame'] = {'src': 'frame.webp', 'z': 1.0, 'foil': 'holo'}
    sheet.append((rgb, frame_a))
    with open(f'{out_dir}/manifest.json', 'w') as f:
        json.dump(manifest, f, indent=2)
        f.write('\n')
    if args.sheet:
        colours = [(40, 40, 160), (40, 150, 70), (70, 200, 200), (200, 120, 40), (230, 40, 40), (240, 210, 40)]
        colours = colours[: len(sheet) - 2] + colours[-2:]
        contact_sheet(rgb, sheet, colours, args.sheet)
    print(f'wrote {out_dir}; list the card in SHADOWBOX_CARDS (src/data/shadowbox.ts)')


if __name__ == '__main__':
    main()
