#!/usr/bin/env bash
# Cut a screen recording of a reference site into key frames, outside the repo.
# They are someone else's pictures: look at them, build from the structure, never commit them.
#   site/scripts/reference-frames.sh recording.mp4 [out-dir]
set -euo pipefail
in="$1"; out="${2:-${TMPDIR:-/tmp}/ghast-reference-frames}"
mkdir -p "$out/all" "$out/key"
ffmpeg -v error -i "$in" -vf fps=2 -q:v 2 "$out/all/t%03d.jpg"
python3 - "$out" <<'PY'
import sys, glob, os, shutil
from PIL import Image, ImageChops, ImageStat
out = sys.argv[1]; prev = None; n = 0
for f in sorted(glob.glob(f'{out}/all/t*.jpg')):
    im = Image.open(f).convert('L').resize((320, 155))
    if prev is None or ImageStat.Stat(ImageChops.difference(im, prev)).mean[0] > 4:
        shutil.copy(f, f'{out}/key/k{n:02d}.jpg'); n += 1; prev = im
print(f'{n} key frames in {out}/key')
PY
