"""Cuts the hero's film from what film.cjs recorded. Nothing is drawn here:
every frame is Playwright's video of a Ghast window, laid over the still of
the work it was capturing, with slow moves in towards what matters.

    python3 scripts/film.py <recorded dir> <light|dark>     (from site/)

Writes public/film/capture-<scheme>.mp4 and its poster, capture-<scheme>.webp.
Needs ffmpeg and Pillow."""
import json, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image, ImageStat

src, scheme = Path(sys.argv[1]), sys.argv[2]
out = Path(__file__).resolve().parent.parent / 'public' / 'film'
out.mkdir(parents=True, exist_ok=True)
marks = json.loads((src / 'marks.json').read_text())
W, H = marks['W'] * 2, marks['H'] * 2          # the recordings are at twice the size
OW, OH, FPS = 1440, 900, 25
tmp = Path(tempfile.mkdtemp(prefix='ghast-film-'))

def frames(video, name, extra=()):
    d = tmp / name; d.mkdir()
    subprocess.run(['ffmpeg', '-v', 'error', *extra, '-i', video, '-vf', f'fps={FPS}', '-q:v', '2', str(d / '%04d.jpg')], check=True)
    return sorted(d.glob('*.jpg'))

ease = lambda t: 0 if t <= 0 else 1 if t >= 1 else t * t * (3 - 2 * t)
work = Image.open(src / 'work.png').convert('RGB')
overlay = frames(marks['videos']['overlay'], 'overlay')
island = frames(marks['videos']['island'], 'island')
main = frames(marks['videos']['main'], 'main', ('-sseof', f"-{(marks['closed'] - marks['shown']) / 1000 + .15:.2f}"))

# The island's window is see-through; its video is not. The still of it, taken with its transparency, says where it is.
ib = marks['island']; ix, iy, iw, ih = ib['x'] * 2, ib['y'] * 2, ib['width'] * 2, ib['height'] * 2
mask = Image.open(src / 'island.png').convert('RGBA').resize((iw, ih)).getchannel('A')
lum = []
for f in island:
    lum.append(ImageStat.Stat(Image.open(f).convert('L').crop((0, 0, iw, ih))).mean[0])
top = sorted(lum)[len(lum) // 2]; up = [i for i, v in enumerate(lum) if v > top * .8]
first, last = up[0], up[-1]
# The window can go on being recorded after the island has closed; it is on screen only from shown to closed.
last = min(last, first + int((marks['closed'] - marks['shown']) / 1000 * FPS))

def view(img, zoom, ax, ay):
    """The picture seen `zoom` times closer, holding the point (ax, ay), given as fractions of it, where it is."""
    w, h = W / zoom, H / zoom; x, y = (W - w) * ax, (H - h) * ay
    return img.resize((OW, OH), Image.LANCZOS, box=(x, y, x + w, y + h))
def mix(a, b, t): return a if t <= 0 else b if t >= 1 else Image.blend(a, b, t)

film = []
still = view(work, 1, .5, 0)
film += [still] * 18                                                     # the work, on screen
cut = overlay[-int(3.1 * FPS):]                                          # capture mode: the selection is drawn
for n, f in enumerate(cut): film.append(mix(still, view(Image.open(f).convert('RGB').resize((W, H)), 1, .5, 0), (n + 1) / 6))
asked = island[max(first - 3, 0):last + 7]                               # the island asks; one line; return
poster = None
for n, f in enumerate(asked):
    a = min(1, (n + 1) / 5, (len(asked) - n) / 6)
    card = Image.open(f).convert('RGB').crop((0, 0, iw, ih))
    base = work.copy(); base.paste(card, (ix, iy), mask.point(lambda v: int(v * a)))
    z = 1 + .5 * ease(n / (FPS * 1.1)) - .5 * ease((n - (len(asked) - 14)) / 12)
    film.append(view(base, z, .5, 0))
    if n == len(asked) - 22: poster = film[-1]
bk = marks['block']; ZOOM = 1.65                                           # the new block ends up a quarter of the way in, half-way down
ax = max(0, min(1, (bk['x'] + bk['width'] / 2 - .25 * marks['W'] / ZOOM) / (marks['W'] * (1 - 1 / ZOOM))))
ay = max(0, min(1, (bk['y'] + bk['height'] / 2 - .5 * marks['H'] / ZOOM) / (marks['H'] * (1 - 1 / ZOOM))))
for n, f in enumerate(main):                                             # and in Ghast it is a block, with its line under it
    shot = Image.open(f).convert('RGB').resize((W, H))
    z = 1 + (ZOOM - 1) * ease((n - FPS * .7) / (FPS * 1.3))
    left = len(main) - n
    if left <= 14: z = 1 + (ZOOM - 1) * ease((left - 6) / 8)
    fr = view(shot, z, ax, ay)
    fr = mix(film[-1] if n == 0 else prev, fr, (n + 1) / 7) if n < 7 else fr
    if left <= 7: fr = mix(still, fr, left / 7)                         # and round again
    if n == 0: prev = film[-1]
    film.append(fr)

fd = tmp / 'film'; fd.mkdir()
for n, fr in enumerate(film): fr.save(fd / f'{n:04d}.png')
seq = ['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', str(fd / '%04d.png'), '-an', '-pix_fmt', 'yuv420p']
subprocess.run([*seq, '-c:v', 'libx264', '-preset', 'slow', '-crf', '29', '-movflags', '+faststart', str(out / f'capture-{scheme}.mp4')], check=True)
poster.save(out / f'capture-{scheme}.webp', quality=84, method=6)
print(scheme, len(film) / FPS, 's', {p.name: p.stat().st_size for p in sorted(out.glob(f'capture-{scheme}.*'))})
