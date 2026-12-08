"""Crops and exports what shots.cjs and film.cjs captured into public/shots.
Nothing is redrawn: whole windows are scaled, crops are cut out of them.

    python3 scripts/shots.py <shots dir> <film dir light> <film dir dark>     (from site/)
    python3 scripts/shots.py --examples      only the example project's own pictures

Needs Pillow."""
import sys
from pathlib import Path
from PIL import Image
import json

site = Path(__file__).resolve().parent.parent
out = site / 'public' / 'shots'; out.mkdir(parents=True, exist_ok=True)
demo = site.parent / 'Resources' / 'Demo' / 'images'

def save(im, name, width=None, q=82):
    if width and im.width > width: im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(out / f'{name}.webp', quality=q, method=6); print(name, im.size, (out / f'{name}.webp').stat().st_size)

def examples():
    # The example project's own pictures, from the archive Ghast ships with. The few the hero
    # can pick up are kept larger; the rest are small, for the timeline drawn from that project.
    big = ('brand-hero', 'deck-agenda', 'deck-title', 'problem-slide', 'ref-type', 'how-might-we', 'ref-dots', 'filter-v1', 'concept-info-bar')
    entries = json.loads((site.parent / 'Resources' / 'Demo' / 'entries.json').read_text())
    names = sorted({e['imageFile'][5:-4] for e in entries if e.get('project') == 'Umbrella' and (e.get('imageFile') or '').startswith('demo-')})
    for name in names:
        save(Image.open(demo / f'{name}.jpg').convert('RGB'), f'ex-{name}', 640 if name in big else 360, 80 if name in big else 76)

if sys.argv[1:] == ['--examples']:
    examples(); sys.exit()

shots, films = Path(sys.argv[1]), {'light': Path(sys.argv[2]), 'dark': Path(sys.argv[3])}
for scheme in ('light', 'dark'):
    # Whole windows, a little over life size so they stay sharp on a dense screen.
    for name in ('blocks', 'covers', 'evolution', 'themes', 'lookback', 'block', 'room', 'library', 'web-room', 'web-gone'):
        save(Image.open(shots / f'{name}-{scheme}.png').convert('RGB'), f'{name}-{scheme}', 2040)
    f = films[scheme]
    # Capture mode with the selection drawn, whole; and where the block landed, cut to the same shape (16:10).
    save(Image.open(f / 'overlay.png').convert('RGB'), f'select-{scheme}', 1280)
    # The crop is set from where the block landed (marks.json), so it follows the app's layout.
    b = json.loads((f / 'marks.json').read_text())['block']
    x0, y0 = round(b['x']) - 24, round(b['y']) - 37
    save(Image.open(f / 'landed.png').convert('RGB').crop((2 * x0, 2 * y0, 2 * (x0 + 640), 2 * (y0 + 400))), f'landed-{scheme}', 1280)
# Tell, cut to what it says about agents. That part of the page is night in both themes, so only the night one.
save(Image.open(shots / 'tell-dark.png').convert('RGB').crop((2 * 292, 2 * 128, 2 * 1348, 2 * 640)), 'agent', 1800)
# The island is dark in both themes, and see-through round its edge.
save(Image.open(films['light'] / 'island.png'), 'island', q=90)
examples()
