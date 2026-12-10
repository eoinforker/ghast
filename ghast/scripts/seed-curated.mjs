#!/usr/bin/env node
// Seeds Ghast's eight openly curated editorial gardens using real credited
// public-domain museum works, NASA orbital photography, owner photography/films,
// and permitted guest pieces from site/public/{photos,shots}.
//
// Usage:
//   BASE_URL=http://localhost:8787 node scripts/seed-curated.mjs
//   BASE_URL=https://ghast.example SEED_PASSWORD='...' node scripts/seed-curated.mjs
//   BASE_URL=https://ghast.example SEED_PASSWORD='...' node scripts/seed-curated.mjs --only=light,earth
//
// Idempotent: safe to run repeatedly. Existing accounts sign in instead of
// re-signing up, already-uploaded content-addressed files are skipped via
// /api/files/missing, and rooms/profiles are updated in place.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', '..', 'site', 'public');

const BASE_URL = (process.env.BASE_URL || 'http://localhost:8787').replace(/\/+$/, '');
const MAX_AVATAR_DATA_URL = 120_000; // strict safety margin under service's 140_000 char limit
const MAX_BANNER_DATA_URL = 240_000; // strict safety margin under service's 280_000 char limit

function isLocalUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid BASE_URL: ${rawUrl}`);
  }
  return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1' || u.hostname === '[::1]';
}

function resolvePassword() {
  const envPass = (process.env.SEED_PASSWORD || '').trim();
  if (envPass) {
    if (envPass.length < 8) {
      throw new Error('SEED_PASSWORD must be at least 8 characters.');
    }
    return envPass;
  }
  if (!isLocalUrl(BASE_URL)) {
    throw new Error(`SEED_PASSWORD is required when seeding a non-local server (${BASE_URL}).`);
  }
  // Local-development-only fallback; never used against remote hosts.
  return 'ghast-local-dev-seed';
}

const MIME_BY_EXT = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function mimeFor(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) throw new Error(`Unsupported media extension for ${relPath}`);
  return mime;
}

async function readPublicFile(relPath) {
  const full = path.join(PUBLIC_DIR, relPath);
  const bytes = await readFile(full);
  const mime = mimeFor(relPath);
  const hash = createHash('sha256').update(bytes).digest('hex');
  return { relPath, full, bytes, mime, hash };
}

async function toProfileDataUrl(relPath, maxChars, label) {
  const { bytes, mime } = await readPublicFile(relPath);
  if (!['image/webp', 'image/jpeg', 'image/png'].includes(mime)) {
    throw new Error(`${label} (${relPath}) must be WebP, JPEG, or PNG; got ${mime}`);
  }
  const dataUrl = `data:${mime};base64,${bytes.toString('base64')}`;
  if (dataUrl.length > maxChars) {
    throw new Error(`${label} (${relPath}) is ${dataUrl.length} chars (${bytes.length} B), exceeding limit ${maxChars}`);
  }
  return { dataUrl, rawBytes: bytes.length, chars: dataUrl.length };
}

/**
 * Builds a clean, proportional, non-overlapping spatial Board arrangement with
 * an editorial intro text card and framed rows of pieces at their true aspect ratios.
 */
function buildBoard({ intro, frames, extraNote }) {
  const items = [];
  let z = 1;

  // Editorial intro text card at top-left
  const introBox = { id: 't-intro', kind: 'text', text: intro, size: 'm', x: 0, y: 0, w: 720, h: 92, z: 0 };

  let cursorY = 148;
  const colW = 264;
  const gapX = 32;
  const pad = 28;
  const frameGapY = 64;

  const placedRefs = [];

  for (let fi = 0; fi < frames.length; fi++) {
    const f = frames[fi];
    const rowBlocks = f.blocks;
    const refNodes = [];
    let x = pad;
    let maxH = 0;

    for (const b of rowBlocks) {
      const ratio = b.w && b.h ? b.w / b.h : 1;
      // Keep tall prints graceful without dominating the entire board height
      const w = ratio < 0.55 ? 210 : colW;
      const h = Math.round(w / Math.min(Math.max(ratio, 0.38), 2.4));
      refNodes.push({
        id: `r-${b.id}`,
        kind: 'ref',
        ref: b.id,
        x,
        y: cursorY + pad,
        w,
        h,
      });
      x += w + gapX;
      if (h > maxH) maxH = h;
    }

    // Optional note card sitting alongside the last row if provided
    let rowNote = null;
    if (fi === frames.length - 1 && extraNote) {
      const noteW = 280;
      const noteH = Math.max(180, Math.min(maxH || 220, 260));
      rowNote = {
        id: 't-note',
        kind: 'text',
        text: extraNote,
        size: 's',
        x,
        y: cursorY + pad,
        w: noteW,
        h: noteH,
      };
      x += noteW + gapX;
      if (noteH > maxH) maxH = noteH;
    }

    const frameW = x - gapX + pad;
    const frameH = maxH + pad * 2;

    // Frame goes underneath its refs
    items.push({
      id: `f-${fi + 1}`,
      kind: 'frame',
      title: f.title,
      x: 0,
      y: cursorY,
      w: frameW,
      h: frameH,
      z: z++,
    });

    for (const node of refNodes) {
      placedRefs.push(node);
    }
    if (rowNote) placedRefs.push(rowNote);

    cursorY += frameH + frameGapY;
  }

  // Place intro text and all refs/notes above every frame
  introBox.z = z++;
  items.push(introBox);
  for (const node of placedRefs) {
    items.push({ ...node, z: z++ });
  }

  // Programmatically assert zero overlap between non-frame items
  const solids = items.filter((it) => it.kind !== 'frame');
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      const a = solids[i];
      const b = solids[j];
      const overlaps = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
      if (overlaps) {
        throw new Error(`Board overlap detected between ${a.id} and ${b.id}`);
      }
    }
  }

  return { items };
}

/**
 * Eight openly curated editorial gardens. Ordered so that after sequential
 * publishing (Explore sorts newest-updated first), Light & Atmosphere and
 * Surfaces & Aerials lead the top row, followed by Print / Type / Color /
 * Spaces / Film / Pattern.
 */
const GARDENS = [
  {
    handle: 'botanical',
    name: 'Ghast Pattern',
    font: 'gramercy',
    bio: 'Stencils, textiles, and botanical studies. Curated by Ghast from open archives.',
    avatar: 'shots/ex-delany-botanical.webp',
    banner: 'shots/ex-stencil-mallows.webp',
    room: {
      slug: 'woodblocks-stencils-and-paper',
      title: 'Woodblocks, stencils & paper',
      note: 'Cut paper, katagami stencils, Viennese repeats, and woven textiles — structure built directly into ornament.',
      boardIntro: 'Cut paper, stencils, and textile repeats — where what stays connected sets the whole drawing.',
      frameTitles: ['Cut paper & stencils', 'Repeats & ornament'],
      blocks: [
        {
          id: 'botanical-delany-study',
          file: 'photos/delany-botanical.webp',
          w: 1246,
          h: 1400,
          kind: 'capture',
          title: 'Botanical Study — Mary Delany (c. 1772–82)',
          why: 'Cut paper on black. Every leaf is one shape, with no line round it.',
          body: 'Mary Delany, Botanical Study, ca. 1772–82. The Metropolitan Museum of Art, Harris Brisbane Dick Fund, 1925. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/360446',
          madeAt: '2026-12-01T10:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'botanical-stencil-mallows',
          file: 'photos/stencil-mallows.webp',
          w: 1400,
          h: 1029,
          kind: 'capture',
          title: 'Stencil with Design of Mallows — Japan (Late 19th c.)',
          why: 'A stencil only holds what holds together. Good rule for a poster or a grid.',
          body: 'Japan, Stencil with Design of Mallows, Late 19th century. Art Institute of Chicago, Clarence Buckingham Collection. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/60674',
          madeAt: '2026-12-01T10:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'botanical-moser-poppyheads',
          file: 'photos/moser-poppyheads.webp',
          w: 866,
          h: 1400,
          kind: 'capture',
          title: 'Mohnköpfe (Poppyheads) — Koloman Moser (1900)',
          why: 'Poppy heads locked into an interlocking repeat — positive and negative share one edge.',
          body: 'Koloman (Kolo) Moser, Mohnköpfe (Poppyheads) (Dress or Furnishing Fabric), 1900. Art Institute of Chicago, Purchased with funds provided by Mrs. Julian Armstrong, Jr. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/64884',
          madeAt: '2026-12-01T10:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'botanical-morris-strawberry',
          file: 'photos/morris-strawberry.webp',
          w: 553,
          h: 1400,
          kind: 'capture',
          title: 'Strawberry Thief — William Morris (1883)',
          why: 'For the back of the programme, not the front of a poster — dense enough to reward staying close.',
          body: 'William Morris, Strawberry Thief, Design 1883, made 1883–1917. Art Institute of Chicago. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/149052',
          madeAt: '2026-12-01T10:45:00Z',
          stage: 'evergreen',
        },
        {
          id: 'botanical-jones-nineveh',
          file: 'photos/jones-nineveh.webp',
          w: 913,
          h: 1400,
          kind: 'capture',
          title: 'The Grammar of Ornament, Pl. XII — Owen Jones (1868)',
          why: 'Flat colour, no shading, and every motif still clear when it’s small.',
          body: 'Owen Jones, Nineveh and Persia No. 1, plate XII from The Grammar of Ornament, 3rd edn., 1868. The Metropolitan Museum of Art. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/891631',
          madeAt: '2026-12-01T11:00:00Z',
          stage: 'growing',
        },
        {
          id: 'botanical-popova-pattern',
          file: 'photos/popova-pattern.webp',
          w: 1200,
          h: 1038,
          kind: 'capture',
          title: 'Design for a Geometric Pattern — Liubov Popova (1923–24)',
          why: 'Constructivist textile rhythm — sharp diagonals doing the work botanical stems used to do.',
          body: 'Liubov Popova, Design for a Geometric Pattern (likely for textile), 1923–24. The Metropolitan Museum of Art, Gift of Jacqueline Loewe Fowler, 2020. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/753996',
          madeAt: '2026-12-01T11:15:00Z',
          stage: 'growing',
        },
      ],
    },
  },
  {
    handle: 'film',
    name: 'Ghast Film',
    font: 'mono',
    bio: 'Quiet moving frames, mist, and dusk studies. Curated by Ghast.',
    avatar: 'photos/forker-moon.webp',
    banner: 'photos/forker-dawn.webp',
    room: {
      slug: 'moving-frames-and-dusk',
      title: 'Moving frames & dusk',
      note: 'Atmospheric twilight stills alongside quiet looping motion studies — eight-second cuts that breathe like prints.',
      boardIntro: 'Mist, night lamps, and dusk frames — stills arranged here, looping motion studies in Grid & Lightbox.',
      frameTitles: ['Mist & dusk stills', 'Night light studies'],
      boardExtraNote: 'Moving studies in this room:\n• Mountain Above Cloud at Dawn (8s loop)\n• 12 Matcha — Carlos Bocai\nSwitch to Grid view to watch them loop side by side.',
      // First 4 blocks are crisp WebP stills so Explore's 4-up cover grid and Board <img> tiles never receive an MP4.
      // Blocks 5 & 6 are real H.264 MP4 loops rendered as <video autoplay playsinline muted loop>.
      blocks: [
        {
          id: 'film-fog-lamps',
          file: 'photos/forker-fog-lamps.webp',
          w: 1600,
          h: 1066,
          kind: 'capture',
          title: 'Street Lamps in Fog — Eoin Forker',
          why: 'A single row of sodium lamps disappearing into mist — depth made from light falloff alone.',
          body: 'Row of yellow street lamps fading into fog along a wet road at night. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-02T18:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'film-hiroshige-mist',
          file: 'photos/hiroshige-mist.webp',
          w: 1400,
          h: 897,
          kind: 'capture',
          title: 'Mishima: Morning Mist — Utagawa Hiroshige (c. 1833–34)',
          why: 'Three flat grey washes do the work of a whole valley of fog.',
          body: 'Utagawa Hiroshige, Mishima: Morning Mist (Mishima, asagiri), from Fifty-three Stations of the Tokaido Road, c. 1833/34. Art Institute of Chicago, Gift of H. R. Warner. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/10926',
          madeAt: '2026-12-02T18:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'film-rain-umbrella',
          file: 'photos/forker-umbrella.webp',
          w: 1066,
          h: 1600,
          kind: 'capture',
          title: 'Rain and Steam at Night — Eoin Forker',
          why: 'Warm amber against wet teal asphalt — a frame that already feels like a scene halfway through.',
          body: 'A figure with an umbrella in rain and steam at night, orange and teal lights on the wet street. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-02T18:30:00Z',
          stage: 'growing',
        },
        {
          id: 'film-moon-rooftop',
          file: 'photos/forker-moon.webp',
          w: 1066,
          h: 1600,
          kind: 'capture',
          title: 'Full Moon Over Rooftop — Eoin Forker',
          why: 'Two lit windows hold the bottom of the frame so the dark sky has weight.',
          body: 'A full moon over a flat rooftop at dusk, two windows lit below it. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-02T18:45:00Z',
          stage: 'growing',
        },
        {
          id: 'film-dawn-clouds',
          file: 'photos/forker-dawn.mp4',
          w: 1920,
          h: 1080,
          kind: 'recording',
          title: 'Mountain Above Cloud at Dawn — Eoin Forker',
          why: 'Eight seconds, no sound, end faded into start. Slow enough to watch like a print.',
          body: 'A mountain standing clear of a sea of cloud at dawn (1920×1080, 8-second loop). Film by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-02T19:00:00Z',
          stage: 'evergreen',
          boardSkip: true,
        },
        {
          id: 'film-bocai-matcha',
          file: 'photos/guests/bocai-12-matcha.mp4',
          w: 1083,
          h: 864,
          kind: 'recording',
          title: '12 Matcha (with Base) — Carlos Bocai',
          why: 'Motion with the restraint of print — crisp pacing, tactile grain, nothing over-animated.',
          body: 'Carlos Bocai, 12 Matcha (with Base), Brooklyn. Shown with permission of the designer.',
          link: 'https://carlosbocai.works',
          madeAt: '2026-12-02T19:15:00Z',
          stage: 'evergreen',
          boardSkip: true,
        },
      ],
    },
  },
  {
    handle: 'spaces',
    name: 'Ghast Spaces',
    font: 'diatype',
    bio: 'Rooms, light, architecture, and objects. Curated by Ghast.',
    avatar: 'photos/behrens-chair.webp',
    banner: 'photos/garnier.webp',
    room: {
      slug: 'rooms-light-and-objects',
      title: 'Rooms, light & objects',
      note: 'Chairs, instruments, drafting rooms, and architectural plans where every part sits where it is for a reason.',
      boardIntro: 'Drafting rooms, everyday objects, and architectural plans — proportion and utility without ornament.',
      frameTitles: ['Rooms & furniture', 'Plans & instruments'],
      blocks: [
        {
          id: 'spaces-garnier-drafting',
          file: 'photos/garnier.webp',
          w: 1000,
          h: 746,
          kind: 'capture',
          title: 'Charles Garnier in the Drafting Room — Louis-Émile Durandelle (c. 1870)',
          why: 'Drawings pinned all the way up the wall — a room built around looking at the work together.',
          body: 'Louis-Émile Durandelle, [Charles Garnier in the Drafting Room While Designing the New Paris Opera], about 1870. Albumen print. The Metropolitan Museum of Art, The Elisha Whittelsey Collection, 1949. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/269271',
          madeAt: '2026-12-03T10:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'spaces-mackintosh-chair',
          file: 'photos/mackintosh-armchair.webp',
          w: 607,
          h: 948,
          kind: 'capture',
          title: 'Armchair — Charles Rennie Mackintosh (1897)',
          why: 'A chair that behaves like a small piece of architecture — tall back, quiet proportion.',
          body: 'Charles Rennie Mackintosh, Armchair, 1897. Art Institute of Chicago, Gift of Neville and John Bryan. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/156437',
          madeAt: '2026-12-03T10:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'spaces-dresser-toast-rack',
          file: 'photos/dresser-toast-rack.webp',
          w: 843,
          h: 666,
          kind: 'capture',
          title: 'Toast Rack — Christopher Dresser (c. 1880)',
          why: 'Every bar and rivet earns its keep. Nothing added after the function is solved.',
          body: 'Christopher Dresser, Toast Rack, c. 1880. Art Institute of Chicago, Harry and Maribel G. Blum Endowment. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/151561',
          madeAt: '2026-12-03T10:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'spaces-burnham-park',
          file: 'photos/burnham-park.webp',
          w: 1163,
          h: 1400,
          kind: 'capture',
          title: 'Plan of a Proposed Park — Daniel Hudson Burnham (1909)',
          why: 'From above, a building and its landscape read as one continuous drawing.',
          body: 'Daniel Hudson Burnham, Plan of Chicago, Plate 63, Plan of a Proposed Park, 1909. Art Institute of Chicago, On permanent loan from the City of Chicago. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/196328',
          madeAt: '2026-12-03T10:45:00Z',
          stage: 'growing',
        },
        {
          id: 'spaces-wight-dome',
          file: 'photos/wight-dome.webp',
          w: 1400,
          h: 1369,
          kind: 'capture',
          title: 'Williamsburg Savings Bank Dome — Peter Bonnett Wight (1873)',
          why: 'The roof from inside, worked out flat on paper first as a pattern.',
          body: 'Peter Bonnett Wight, Williamsburg Savings Bank, Brooklyn, New York, Dome Decoration, 1873. Art Institute of Chicago, Gift of Peter B. Wight. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/70836',
          madeAt: '2026-12-03T11:00:00Z',
          stage: 'growing',
        },
        {
          id: 'spaces-dollond-instruments',
          file: 'photos/met-drawing-set.webp',
          w: 1200,
          h: 935,
          kind: 'capture',
          title: 'Pocket Set of Drawing Instruments — Peter Dollond (c. 1755–60)',
          why: 'The tools a designer drew with, each fitted into its own place in the case.',
          body: 'Peter Dollond, Pocket set of drawing instruments, ca. 1755–60. Shagreen, silver, brass, steel, ivory. The Metropolitan Museum of Art, Bequest of W. Gedney Beatty, 1941. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/198857',
          madeAt: '2026-12-03T11:15:00Z',
          stage: 'evergreen',
        },
      ],
    },
  },
  {
    handle: 'color',
    name: 'Ghast Color',
    font: 'allo',
    bio: 'Natural systems, paintings, and colour studies. Curated by Ghast from open museum collections.',
    avatar: 'shots/ex-harris-wheel.webp',
    banner: 'photos/dow-sky-3.webp',
    room: {
      slug: 'palettes-and-natural-systems',
      title: 'Palettes & natural systems',
      note: 'Prismatic wheels, Euclidean primaries, woodblock ink variations, and paintings where every colour has a job.',
      boardIntro: 'Systems, ink variations, and primary geometry — colour used as structure rather than decoration.',
      frameTitles: ['Systems & diagrams', 'Inks, paintings & cloth'],
      blocks: [
        {
          id: 'color-harris-wheel',
          file: 'photos/harris-wheel.webp',
          w: 640,
          h: 831,
          kind: 'capture',
          title: 'The Natural System of Colours — Moses Harris (c. 1766)',
          why: 'Take the pairs from opposite sides of the wheel. Red on green for June.',
          body: 'Moses Harris, The Natural System of Colours, the prismatic colour wheel, about 1766. Wikimedia Commons. Public domain.',
          link: 'https://commons.wikimedia.org/wiki/File:Moses_Harris%2C_The_Natural_System_of_Colours.jpg',
          madeAt: '2026-12-04T10:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'color-byrne-euclid',
          file: 'photos/byrne-euclid.webp',
          w: 1029,
          h: 1400,
          kind: 'capture',
          title: 'The Elements of Euclid — Oliver Byrne (1847)',
          why: 'Red, yellow, blue and black, used as information. Every colour has a job.',
          body: 'Oliver Byrne, The First Six Books of the Elements of Euclid, Book I, Proposition XXVIII, 1847. Wikimedia Commons. Public domain.',
          link: 'https://commons.wikimedia.org/wiki/File:Byrne-29.png',
          madeAt: '2026-12-04T10:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'color-dow-sky',
          file: 'photos/dow-sky-1.webp',
          w: 1400,
          h: 899,
          kind: 'capture',
          title: 'The Big Sky, or Marshes — Arthur Wesley Dow (c. 1912)',
          why: 'The same block printed again in other inks. Colour can carry the whole series.',
          body: 'Arthur Wesley Dow, The Big Sky, or Marshes, ca. 1912. The Metropolitan Museum of Art, Purchase, Friends of Drawings and Prints Gifts, 2016. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/711556',
          madeAt: '2026-12-04T10:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'color-mondrian-lozenge',
          file: 'photos/mondrian-lozenge.webp',
          w: 1382,
          h: 1400,
          kind: 'capture',
          title: 'Lozenge Composition — Piet Mondrian (1921)',
          why: 'Four colours and a lot of white, and none of it is decoration.',
          body: 'Piet Mondrian, Lozenge Composition with Yellow, Black, Blue, Red, and Gray, 1921. Art Institute of Chicago, Gift of Edgar Kaufmann, Jr. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/109819',
          madeAt: '2026-12-04T10:45:00Z',
          stage: 'evergreen',
        },
        {
          id: 'color-kandinsky-green',
          file: 'photos/kandinsky-green.webp',
          w: 1400,
          h: 1304,
          kind: 'capture',
          title: 'Painting with Green Center — Vasily Kandinsky (1913)',
          why: 'A cool green anchor holding a storm of warm pigment in place.',
          body: 'Vasily Kandinsky, Painting with Green Center, 1913. Art Institute of Chicago, Arthur Jerome Eddy Memorial Collection. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/8987',
          madeAt: '2026-12-04T11:00:00Z',
          stage: 'growing',
        },
        {
          id: 'color-ww-swatches',
          file: 'photos/ww-swatches.webp',
          w: 545,
          h: 518,
          kind: 'capture',
          title: 'Sample Book of 125 Swatches — Wiener Werkstätte (c. 1910)',
          why: 'Real dye on real cloth — swatches side by side teach you more than any hex table.',
          body: 'Wiener Werkstätte, Sample Book Containing 125 Swatches, about 1910. Art Institute of Chicago, Robert Allerton Endowment. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/120460',
          madeAt: '2026-12-04T11:15:00Z',
          stage: 'growing',
        },
      ],
    },
  },
  {
    handle: 'type',
    name: 'Ghast Type',
    font: 'gramercy',
    bio: 'Type specimens, manuals, and lettering studies. Curated by Ghast from open archives.',
    avatar: 'shots/ex-aubin-round.webp',
    banner: 'photos/bodoni-manuale.webp',
    room: {
      slug: 'specimens-and-lettering',
      title: 'Specimens & lettering',
      note: 'Five historical specimens and letter construction plates — from Caslon’s broadside to Encyclopédie grids and Bodoni’s capitals.',
      boardIntro: 'Broadsides, manuals, and geometric construction plates — how letterforms hold together at distance and up close.',
      frameTitles: ['Broadsides & manuals', 'Constructed alphabets'],
      boardExtraNote: 'Rule of thumb from these five plates:\nTest type at both reading distance and twenty metres — hairlines that shimmer in a book vanish on a street poster.',
      blocks: [
        {
          id: 'type-caslon-specimen',
          file: 'photos/caslon-specimen.webp',
          w: 1066,
          h: 1400,
          kind: 'capture',
          title: 'A Specimen — William Caslon (1734)',
          why: 'Caslon for the dates and the small print. It sets tight and still reads at night.',
          body: 'William Caslon, A Specimen, 1734. Wikimedia Commons. Public domain (CC-PD-Mark).',
          link: 'https://commons.wikimedia.org/wiki/File:A_Specimen_by_William_Caslon.jpg',
          madeAt: '2026-12-05T10:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'type-bodoni-manuale',
          file: 'photos/bodoni-manuale.webp',
          w: 1234,
          h: 912,
          kind: 'capture',
          title: 'Manuale Tipografico — Giambattista Bodoni (1818)',
          why: 'Not Bodoni for street posters: the hairlines vanish at twenty metres, though up close the proportions sing.',
          body: 'Giambattista Bodoni, Manuale Tipografico, title page and capitals, 1818. Wikimedia Commons. Public domain (CC-PD-Mark).',
          link: 'https://commons.wikimedia.org/wiki/File:Manuale-Tipografico1.jpg',
          madeAt: '2026-12-05T10:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'type-aubin-round',
          file: 'photos/aubin-round.webp',
          w: 843,
          h: 1305,
          kind: 'capture',
          title: 'Round Letters of the Alphabet — Aubin (1760)',
          why: 'Letters built from a few rules. The titles should feel made like this.',
          body: 'Aubin, Round Letters of the Alphabet, from Encyclopédie, 1760. Art Institute of Chicago, Buckingham Book Appropriation. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/148214',
          madeAt: '2026-12-05T10:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'type-aubin-bastard',
          file: 'photos/aubin-bastard.webp',
          w: 843,
          h: 1314,
          kind: 'capture',
          title: 'Bastard Letters of the Alphabet — Aubin (1760)',
          why: 'The italic slope laid over the same ruled grid — rhythm comes from repeating one angle.',
          body: 'Aubin, Bastard Letters of the Alphabet, from Encyclopédie, 1760. Art Institute of Chicago, Buckingham Book Appropriation. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/148215',
          madeAt: '2026-12-05T10:45:00Z',
          stage: 'growing',
        },
        {
          id: 'type-kilian-alphabet',
          file: 'photos/kilian-alphabet.webp',
          w: 1127,
          h: 1400,
          kind: 'capture',
          title: 'Alphabet — Lucas Kilian (1627)',
          why: 'Ornament wrapped around a letterform without losing the skeleton underneath.',
          body: 'Lucas Kilian, Alphabet, 1627. Art Institute of Chicago, Gift of Emily Crane Chadbourne. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/31892',
          madeAt: '2026-12-05T11:00:00Z',
          stage: 'growing',
        },
      ],
    },
  },
  {
    handle: 'print',
    name: 'Ghast Print',
    font: 'diatype',
    bio: 'Posters, woodblocks, and flat colour. Curated by Ghast from open museum archives.',
    avatar: 'shots/ex-lautrec-ambassadeurs.webp',
    banner: 'photos/hokusai-summit.webp',
    room: {
      slug: 'posters-and-flat-colour',
      title: 'Posters & flat colour',
      note: 'Six posters and prints that carry from across the street — flat colour, cut shapes, and lettering built into the picture.',
      boardIntro: 'A poster gets three seconds from someone across the street — flat ink, strong silhouettes, zero fuss.',
      frameTitles: ['Flat ink & cut letters', 'Two colours & the paper'],
      blocks: [
        {
          id: 'print-lautrec-ambassadeurs',
          file: 'photos/lautrec-ambassadeurs.webp',
          w: 843,
          h: 1232,
          kind: 'capture',
          title: 'Ambassadeurs: Aristide Bruant — Toulouse-Lautrec (1892)',
          why: 'One red scarf carries the whole poster from across the street.',
          body: 'Henri de Toulouse-Lautrec, Ambassadeurs: Aristide Bruant, 1892. Art Institute of Chicago, Mr. and Mrs. Carter H. Harrison Collection. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/63620',
          madeAt: '2026-12-06T10:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'print-lautrec-divan',
          file: 'photos/lautrec-divan.webp',
          w: 1052,
          h: 1400,
          kind: 'capture',
          title: 'Divan Japonais — Toulouse-Lautrec (1893)',
          why: 'Black used as a shape, not an outline. The lettering sits in the gap he left for it.',
          body: 'Henri de Toulouse-Lautrec, Divan Japonais, 1893. Art Institute of Chicago, Mr. and Mrs. Carter H. Harrison Collection. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/67166',
          madeAt: '2026-12-06T10:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'print-kirchner-brucke',
          file: 'photos/kirchner-brucke.webp',
          w: 842,
          h: 1169,
          kind: 'capture',
          title: 'Poster for Die Brücke — Ernst Ludwig Kirchner (1907)',
          why: 'Letters cut with the same knife as the picture, so they belong to it.',
          body: 'Ernst Ludwig Kirchner, Poster for Die Brücke, 1907. Art Institute of Chicago, Harold Joachim Purchase Fund. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/29979',
          madeAt: '2026-12-06T10:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'print-beardsley-yellow',
          file: 'photos/beardsley-yellow.webp',
          w: 1068,
          h: 1400,
          kind: 'capture',
          title: 'The Yellow Book, Vol. IV — Aubrey Beardsley (1895)',
          why: 'Black, one flat colour, and the type in a box of its own.',
          body: 'Aubrey Vincent Beardsley, Poster for The Yellow Book, Volume IV, January 1895. The Metropolitan Museum of Art, Gift of Martin Birnbaum, 1957. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/637486',
          madeAt: '2026-12-06T10:45:00Z',
          stage: 'growing',
        },
        {
          id: 'print-reed-folly',
          file: 'photos/reed-folly.webp',
          w: 1048,
          h: 1400,
          kind: 'capture',
          title: 'Folly or Saintliness — Ethel Reed (1895)',
          why: 'One flower in red does more than a bed of them.',
          body: 'Ethel Reed, Folly or Saintliness by José Echegaray, 1895. The Metropolitan Museum of Art, Leonard A. Lauder Collection of American Posters, Gift of Leonard A. Lauder, 1984. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/339587',
          madeAt: '2026-12-06T11:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'print-lissitzky-wedge',
          file: 'photos/lissitzky-wedge.webp',
          w: 1200,
          h: 983,
          kind: 'capture',
          title: 'Beat the Whites with the Red Wedge — El Lissitzky (1919)',
          why: 'Two inks and the paper carrying the whole argument — pure geometry under tension.',
          body: 'El Lissitzky, Beat the Whites with the Red Wedge, 1919. Wikimedia Commons. Public domain.',
          link: 'https://commons.wikimedia.org/wiki/File:Beat_the_Whites_with_the_Red_Wedge.jpg',
          madeAt: '2026-12-06T11:15:00Z',
          stage: 'growing',
        },
      ],
    },
  },
  {
    handle: 'earth',
    name: 'Ghast Earth',
    font: 'mono',
    bio: 'Planetary surfaces, mineral forms, and modernist geometry. Curated by Ghast from NASA and open archives.',
    avatar: 'photos/nasa-bahamas.webp',
    banner: 'photos/nasa-shark-bay.webp',
    room: {
      slug: 'surfaces-and-aerials',
      title: 'Surfaces & Aerials',
      note: 'Orbital coastlines, desert dunes, desk stones, and modernist planes. Natural palettes set beside constructed geometry.',
      boardIntro: 'Start with aerial coastlines and mineral grain, then watch the same colour tension tighten into pure geometric planes.',
      frameTitles: ['From orbit', 'Planet & stone', 'Modernist geometry'],
      frameCounts: [4, 3, 3],
      boardExtraNote: 'Pairing note:\nPut an orbital photograph next to a Suprematist painting and the same rules appear: one anchor colour, wide quiet ground, and a clear diagonal.',
      blocks: [
        {
          id: 'earth-nasa-bahamas',
          file: 'photos/nasa-bahamas.webp',
          w: 1200,
          h: 798,
          kind: 'capture',
          title: 'The Bahamas from the ISS, NASA Expedition 39 (2014)',
          why: 'Shallow sandbars turn deep navy water into electric cyan. A natural two-colour palette.',
          body: 'Steve Swanson, Expedition 39, The Bahamas from the International Space Station (ISS039-E-012272), 15 April 2014. NASA. Public domain.',
          link: 'https://images.nasa.gov/details/iss039e012272',
          madeAt: '2026-12-07T10:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'earth-nasa-murzuk',
          file: 'photos/nasa-murzuk.webp',
          w: 937,
          h: 1200,
          kind: 'capture',
          title: 'Murzuk Sand Sea, Sahara Desert, NASA STS-54 (1993)',
          why: 'Warm peach dunes pressed hard against dark basalt rock. Soft grain meeting a sharp edge.',
          body: 'The STS-54 crew, Murzuk Sand Sea, Sahara Desert, Libya (STS054-152-189), January 1993. NASA. Public domain.',
          link: 'https://images.nasa.gov/details/sts054-152-189',
          madeAt: '2026-12-07T10:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'earth-nasa-shark-bay',
          file: 'photos/nasa-shark-bay.webp',
          w: 1184,
          h: 1200,
          kind: 'capture',
          title: 'Algae Reefs in Shark Bay, NASA STS-35 (1990)',
          why: 'Diagonal barrier islands cut straight across the frame, separating rust earth from salt lagoons.',
          body: 'The STS-35 crew, Algae Reefs in Shark Bay, Western Australia (STS035-81-040), December 1990. NASA. Public domain.',
          link: 'https://images.nasa.gov/details/s35-81-0040',
          madeAt: '2026-12-07T10:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'earth-nasa-simpson-dunes',
          file: 'photos/nasa-simpson-dunes.webp',
          w: 1200,
          h: 1191,
          kind: 'capture',
          title: 'Linear Dunes and Playas, Simpson Desert, NASA STS-44 (1991)',
          why: 'Parallel wind ridges running clear across the print like ruled lines on terracotta paper.',
          body: 'The STS-44 crew, Linear Dunes and Playas, Simpson Desert, Australia (STS044-81-055), December 1991. NASA. Public domain.',
          link: 'https://images.nasa.gov/details/s44-81-055',
          madeAt: '2026-12-07T10:45:00Z',
          stage: 'evergreen',
        },
        {
          id: 'earth-nasa-blue-marble',
          file: 'photos/nasa-blue-marble.webp',
          w: 948,
          h: 948,
          kind: 'capture',
          title: 'The Blue Marble, Apollo 17 (1972)',
          why: 'One lit sphere in absolute black. No horizon, no frame, only atmosphere and ocean.',
          body: 'The Apollo 17 crew, The Blue Marble (AS17-148-22727), 7 December 1972. NASA. Public domain.',
          link: 'https://images.nasa.gov/details/as17-148-22727',
          madeAt: '2026-12-07T11:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'earth-malachite',
          file: 'photos/malachite.webp',
          w: 1354,
          h: 922,
          kind: 'capture',
          title: 'Malachite Scholar’s Rock, China (19th–20th c.)',
          why: 'Concentric copper-green rings stacked like a topographic map you can hold on a desk.',
          body: 'Scholar’s Rock in the Form of a Fantastic Mountain, China, 19th–20th century. Malachite. The Metropolitan Museum of Art, Gift of Robert D. Mowry and Arthur W. Asbury, in memory of Carol Stephens, 2021. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/849481',
          madeAt: '2026-12-07T11:15:00Z',
          stage: 'growing',
        },
        {
          id: 'earth-taihu',
          file: 'photos/taihu.webp',
          w: 1100,
          h: 1498,
          kind: 'capture',
          title: 'Taihu Limestone Scholar’s Rock, China (c. 17th c.)',
          why: 'Water hollowed the stone until the negative space weighs as much as the rock itself.',
          body: 'Scholar’s rock, China, probably 17th century. White Taihu limestone on wood stand. The Metropolitan Museum of Art, Rosenblum Family Collection, Gift of Anna Rosenblum Palmer, 2011. Public domain (CC0).',
          link: 'https://www.metmuseum.org/art/collection/search/53128',
          madeAt: '2026-12-07T11:30:00Z',
          stage: 'growing',
        },
        {
          id: 'earth-malevich-suprematism',
          file: 'photos/malevich-suprematism.webp',
          w: 961,
          h: 1200,
          kind: 'capture',
          title: 'Suprematist Composition, Kazimir Malevich (1916)',
          why: 'Planes floating on a tilted axis. All motion comes from weight and angle, nothing else.',
          body: 'Kazimir Malevich, Suprematist Composition, 1916. Wikimedia Commons. Public domain.',
          link: 'https://commons.wikimedia.org/wiki/File:Kazimir_malevich_suprematist_composition.jpg',
          madeAt: '2026-12-07T11:45:00Z',
          stage: 'evergreen',
        },
        {
          id: 'earth-mondrian-gray-red',
          file: 'photos/mondrian-gray-red.webp',
          w: 1164,
          h: 1200,
          kind: 'capture',
          title: 'Composition (No. 1) Gray-Red, Piet Mondrian (1935)',
          why: 'Almost the whole canvas is quiet grey and white, so one small bar of red holds the entire grid.',
          body: 'Piet Mondrian, Composition (No. 1) Gray-Red, 1935. Art Institute of Chicago, Gift of Mrs. Gilbert W. Chapman. Public domain (CC0).',
          link: 'https://www.artic.edu/artworks/65821',
          madeAt: '2026-12-07T12:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'earth-lissitzky-wedge',
          file: 'photos/lissitzky-wedge.webp',
          w: 1200,
          h: 983,
          kind: 'capture',
          title: 'Beat the Whites with the Red Wedge, El Lissitzky (1919)',
          why: 'Sharp red triangle driving into a pale circle. Graphic force reduced to three shapes.',
          body: 'El Lissitzky, Beat the Whites with the Red Wedge, 1919. Wikimedia Commons. Public domain.',
          link: 'https://commons.wikimedia.org/wiki/File:Beat_the_Whites_with_the_Red_Wedge.jpg',
          madeAt: '2026-12-07T12:15:00Z',
          stage: 'growing',
        },
      ],
    },
  },
  {
    handle: 'light',
    name: 'Ghast Light',
    font: 'allo',
    bio: 'Contemporary 35mm street frames, reflections, dusk light, and quiet moving loops. Curated by Ghast.',
    avatar: 'photos/forker-bookshop-door.webp',
    banner: 'photos/forker-lake.webp',
    room: {
      slug: 'light-and-atmosphere',
      title: 'Light & Atmosphere',
      note: 'Wet streets, shop glass, open doorways to the sea, dusk skylines, and silent loops cut to breathe like still frames.',
      boardIntro: 'Contemporary street photographs and window reflections arranged by mood. Three silent motion loops live in Grid & Lightbox.',
      frameTitles: ['Street & windows', 'Water & reflections', 'Mist, dusk & glass'],
      frameCounts: [3, 3, 3],
      boardExtraNote: 'Moving loops in this room:\n• Gulls Over Grey Waves (9s loop)\n• Low Sun Over Still Water (9s loop)\n• Olla by Carlos Bocai\nSwitch to Grid view to watch all three play.',
      // First 9 blocks are crisp WebP stills so Explore's 4-up cover grid and Board <img> tiles never receive an MP4.
      // Blocks 10-12 are real H.264 MP4 loops rendered as <video autoplay playsinline muted loop>.
      blocks: [
        {
          id: 'light-rain-crowd',
          file: 'photos/forker-rain-crowd.webp',
          w: 1600,
          h: 1066,
          kind: 'capture',
          title: 'Wet Square in Rain, Eoin Forker',
          why: 'Wet cobblestones bounce just enough sky to separate every dark coat from the ground.',
          body: 'People crossing a wet square in the rain, black and white. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T16:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'light-bookshop-window',
          file: 'photos/forker-bookshop-window.webp',
          w: 1066,
          h: 1600,
          kind: 'capture',
          title: 'Bookshop Window and Trees, Eoin Forker',
          why: 'Glass holds two worlds at once: warm paper spines inside and bare branches passing over them.',
          body: 'Shelves of old books behind a shop window, trees and sky reflected across the glass. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T16:15:00Z',
          stage: 'evergreen',
        },
        {
          id: 'light-bookshop-door',
          file: 'photos/forker-bookshop-door.webp',
          w: 1066,
          h: 1600,
          kind: 'capture',
          title: 'Bookshop Door Open to the Sea, Eoin Forker',
          why: 'Two dark walls of shelving act like a camera baffle, turning an open doorway into a bright screen.',
          body: 'A dark bookshop with shelves on both sides, its far door open onto the sea. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T16:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'light-puddle',
          file: 'photos/forker-puddle.webp',
          w: 1500,
          h: 1000,
          kind: 'capture',
          title: 'Autumn Leaves on a Puddle, Eoin Forker',
          why: 'Two focal planes in one flat surface: leaves resting on top, bare branches and blue sky underneath.',
          body: 'Pale autumn leaves floating on a puddle reflecting dark branches and a grey-blue sky. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T16:45:00Z',
          stage: 'evergreen',
        },
        {
          id: 'light-cafe-window',
          file: 'photos/forker-cafe-window.webp',
          w: 1280,
          h: 1600,
          kind: 'capture',
          title: 'Open Café Window at Dusk, Eoin Forker',
          why: 'Warm interior shadow framing cool ferry water outside. Temperature contrast does all the depth work.',
          body: 'Two people at an open café window looking over the Bosphorus at dusk. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T17:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'light-mirror-reed',
          file: 'photos/forker-mirror-reed.webp',
          w: 1066,
          h: 1600,
          kind: 'capture',
          title: 'Mirror and Reed in Dry Grass, Eoin Forker',
          why: 'One small mirror pulls overcast sky down into dry earth and turns a single stem into a portrait.',
          body: 'An oval gilt mirror lying in dry grass, holding one reed against a pale sky. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T17:15:00Z',
          stage: 'growing',
        },
        {
          id: 'light-fog-walker',
          file: 'photos/forker-fog-walker.webp',
          w: 1600,
          h: 1066,
          kind: 'capture',
          title: 'Single Street Lamp in Fog, Eoin Forker',
          why: 'One amber bulb lights the mist cloud so a silhouette forty feet away still reads clearly.',
          body: 'A single orange street lamp in fog over a dark road at night. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T17:30:00Z',
          stage: 'evergreen',
        },
        {
          id: 'light-skyline',
          file: 'photos/forker-skyline.webp',
          w: 1068,
          h: 1600,
          kind: 'capture',
          title: 'City Skyline at Orange Dusk, Eoin Forker',
          why: 'Soft foreground branches frame a razor-sharp skyline against peach evening light.',
          body: 'A city skyline dark against an orange dusk, seen past foreground leaves. Photograph by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T17:45:00Z',
          stage: 'growing',
        },
        {
          id: 'light-matsiutsia-glass',
          file: 'photos/guests/matsiutsia-women-at-work.webp',
          w: 700,
          h: 700,
          kind: 'capture',
          title: 'Women at Work in the Age of AI, Sofiia Matsiutsia',
          why: 'Fluted glass softens silhouettes into vertical light bars so small serif type sits quietly underneath.',
          body: 'Sofiia Matsiutsia, Women at Work in the Age of AI, event poster, London. Shown with permission of the designer.',
          link: 'https://www.matsiutsia.com',
          madeAt: '2026-12-08T18:00:00Z',
          stage: 'evergreen',
        },
        {
          id: 'light-gulls-loop',
          file: 'photos/forker-gulls.mp4',
          w: 720,
          h: 1280,
          kind: 'recording',
          title: 'Gulls Over Grey Waves, Eoin Forker',
          why: 'Nine seconds of swell against dark rock while gulls drift across the far shore.',
          body: 'Grey waves on dark rocks with gulls over a city on the far shore (720×1280, 9-second silent loop). Film by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T18:15:00Z',
          stage: 'evergreen',
          boardSkip: true,
        },
        {
          id: 'light-sunset-loop',
          file: 'photos/forker-sunset.mp4',
          w: 720,
          h: 1280,
          kind: 'recording',
          title: 'Low Sun Over Still Water, Eoin Forker',
          why: 'A vertical column of gold light broken into slow horizontal ripples, cut to loop without a seam.',
          body: 'The sun going down over still water (720×1280, 9-second silent loop). Film by Eoin Forker, supplied for Ghast.',
          link: '',
          madeAt: '2026-12-08T18:30:00Z',
          stage: 'evergreen',
          boardSkip: true,
        },
        {
          id: 'light-bocai-olla-loop',
          file: 'photos/guests/bocai-olla.mp4',
          w: 1200,
          h: 708,
          kind: 'recording',
          title: 'Olla (Motion Study), Carlos Bocai',
          why: 'Editorial serif letters cut straight into dark moving seawater. Type and footage sharing one frame.',
          body: 'Carlos Bocai, Olla, Brooklyn. Shown with permission of the designer.',
          link: 'https://carlosbocai.works',
          madeAt: '2026-12-08T18:45:00Z',
          stage: 'evergreen',
          boardSkip: true,
        },
      ],
    },
  },
];

async function apiJson(method, urlPath, { token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

async function authenticateAccount(garden, password) {
  // Check GET /api/u/:handle first (unthrottled) so re-runs do not spend signupIP rate-limit budget.
  const probe = await apiJson('GET', `/api/u/${encodeURIComponent(garden.handle)}`);
  if (probe.status === 404) {
    const email = `curated+${garden.handle}@ghast.garden`;
    const signup = await apiJson('POST', '/api/signup', {
      body: { handle: garden.handle, email, name: garden.name, password },
    });
    if (signup.ok && signup.data?.token) {
      return { token: signup.data.token, mode: 'created' };
    }
    if (signup.status !== 409) {
      throw new Error(`Signup failed for @${garden.handle}: HTTP ${signup.status} ${JSON.stringify(signup.data)}`);
    }
  } else if (!probe.ok) {
    throw new Error(`Profile probe failed for @${garden.handle}: HTTP ${probe.status} ${JSON.stringify(probe.data)}`);
  }

  const login = await apiJson('POST', '/api/login', {
    body: { id: garden.handle, password },
  });
  if (!login.ok || !login.data?.token) {
    throw new Error(`Login failed for @${garden.handle}: HTTP ${login.status} ${JSON.stringify(login.data)}`);
  }
  return { token: login.data.token, mode: 'logged-in' };
}

async function uploadMissingFiles(token, files) {
  const byHash = new Map();
  for (const f of files) byHash.set(f.hash, f);
  const hashes = [...byHash.keys()];

  const check = await apiJson('POST', '/api/files/missing', { token, body: { hashes } });
  if (!check.ok || !Array.isArray(check.data?.missing)) {
    throw new Error(`POST /api/files/missing failed: HTTP ${check.status} ${JSON.stringify(check.data)}`);
  }

  let uploaded = 0;
  for (const h of check.data.missing) {
    const f = byHash.get(h);
    const res = await fetch(`${BASE_URL}/api/files/${h}`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': f.mime,
      },
      body: f.bytes,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`PUT /api/files/${h} (${f.relPath}, ${f.mime}) failed: HTTP ${res.status} ${errText}`);
    }
    uploaded++;
  }
  return { uploaded, reused: hashes.length - uploaded };
}

async function seedGarden(garden, password) {
  const { token, mode } = await authenticateAccount(garden, password);

  // Prepare and validate profile images strictly under service limits
  const avatar = await toProfileDataUrl(garden.avatar, MAX_AVATAR_DATA_URL, `${garden.handle} avatar`);
  const banner = await toProfileDataUrl(garden.banner, MAX_BANNER_DATA_URL, `${garden.handle} banner`);

  const meRes = await apiJson('PATCH', '/api/me', {
    token,
    body: {
      name: garden.name,
      bio: garden.bio,
      font: garden.font,
      pinned: [garden.room.slug],
      siteMode: false,
      picture: avatar.dataUrl,
      banner: banner.dataUrl,
    },
  });
  if (!meRes.ok) {
    throw new Error(`PATCH /api/me failed for @${garden.handle}: HTTP ${meRes.status} ${JSON.stringify(meRes.data)}`);
  }
  if (!meRes.data?.picture || !meRes.data?.banner) {
    throw new Error(`Profile images were not persisted for @${garden.handle} (picture=${meRes.data?.picture}, banner=${meRes.data?.banner})`);
  }

  // Read & upload media files
  const loaded = await Promise.all(garden.room.blocks.map((b) => readPublicFile(b.file)));
  const fileStats = await uploadMissingFiles(token, loaded);

  const blocksPayload = garden.room.blocks.map((b, i) => ({
    id: b.id,
    title: b.title,
    why: b.why,
    kind: b.kind,
    body: b.body,
    link: b.link,
    project: garden.room.title,
    madeAt: b.madeAt,
    file: loaded[i].hash,
    w: b.w,
    h: b.h,
    stage: b.stage,
  }));

  // Arrange spatial board (2 or more curatorial frames, non-overlapping)
  const boardBlocks = garden.room.blocks.filter((b) => !b.boardSkip);
  let frames;
  if (Array.isArray(garden.room.frameCounts)) {
    const counts = garden.room.frameCounts;
    const total = counts.reduce((acc, n) => acc + n, 0);
    if (counts.length !== garden.room.frameTitles.length || total !== boardBlocks.length) {
      throw new Error(
        `Invalid frameCounts for @${garden.handle}: expected ${boardBlocks.length} board blocks across ${garden.room.frameTitles.length} frames, got ${JSON.stringify(counts)}`
      );
    }
    let offset = 0;
    frames = counts.map((count, idx) => {
      const slice = boardBlocks.slice(offset, offset + count);
      offset += count;
      return { title: garden.room.frameTitles[idx], blocks: slice };
    });
  } else {
    const splitAt = Math.ceil(boardBlocks.length / 2);
    frames = [
      { title: garden.room.frameTitles[0], blocks: boardBlocks.slice(0, splitAt) },
      { title: garden.room.frameTitles[1], blocks: boardBlocks.slice(splitAt) },
    ];
  }
  const board = buildBoard({
    intro: garden.room.boardIntro,
    frames,
    extraNote: garden.room.boardExtraNote,
  });

  const pubRes = await apiJson('PUT', `/api/rooms/${encodeURIComponent(garden.room.slug)}`, {
    token,
    body: {
      title: garden.room.title,
      note: garden.room.note,
      visibility: 'public',
      what: 'project',
      blocks: blocksPayload,
      board,
    },
  });
  if (!pubRes.ok) {
    throw new Error(`PUT /api/rooms/${garden.room.slug} failed for @${garden.handle}: HTTP ${pubRes.status} ${JSON.stringify(pubRes.data)}`);
  }

  return {
    handle: garden.handle,
    name: garden.name,
    font: garden.font,
    mode,
    url: `${BASE_URL}${pubRes.data.path}`,
    blocks: pubRes.data.count,
    uploaded: fileStats.uploaded,
    reused: fileStats.reused,
  };
}

function parseCliArgs(argv) {
  let only = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      const handles = GARDENS.map((g) => g.handle).join(', ');
      console.log('Usage: BASE_URL=<url> [SEED_PASSWORD=<pass>] node scripts/seed-curated.mjs [--only=handle1,handle2]');
      console.log(`Available handles: ${handles}`);
      process.exit(0);
    }
    if (arg.startsWith('--only=')) {
      only = arg.slice('--only='.length);
      continue;
    }
    if (arg === '--only') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --only (expected comma-separated handles).');
      only = argv[++i];
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  if (only === null) return GARDENS;

  const requested = only
    .split(',')
    .map((s) => s.trim().replace(/^@/, '').toLowerCase())
    .filter(Boolean);
  if (requested.length === 0) {
    throw new Error('--only requires at least one handle (for example: --only=light,earth).');
  }

  const known = new Set(GARDENS.map((g) => g.handle));
  const unknown = requested.filter((h) => !known.has(h));
  if (unknown.length > 0) {
    throw new Error(`Unknown handle(s) in --only: ${unknown.join(', ')}. Valid handles: ${[...known].join(', ')}`);
  }

  const wanted = new Set(requested);
  // Preserve GARDENS publishing order so Explore's newest-first ordering stays canonical
  return GARDENS.filter((g) => wanted.has(g.handle));
}

async function main() {
  const targets = parseCliArgs(process.argv.slice(2));
  const password = resolvePassword();
  const scope = targets.length === GARDENS.length ? `${targets.length}` : `${targets.length} of ${GARDENS.length} (${targets.map((g) => `@${g.handle}`).join(', ')})`;
  console.log(`Seeding ${scope} curated Ghast editorial gardens against ${BASE_URL}...`);

  const results = [];
  for (const garden of targets) {
    const r = await seedGarden(garden, password);
    results.push(r);
    console.log(
      `  @${r.handle.padEnd(10)} (${r.mode.padEnd(9)}) font=${r.font.padEnd(8)} blocks=${r.blocks} files=+${r.uploaded}/${r.reused}reused -> ${r.url}`
    );
    // Small spacing so Explore's updated_at ordering stays deterministic across fast local runs
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  const explore = await apiJson('GET', '/api/explore?limit=100');
  if (!explore.ok || !Array.isArray(explore.data?.rooms)) {
    throw new Error(`GET /api/explore verification failed: HTTP ${explore.status}`);
  }

  console.log('');
  console.log(`Done. Seeded ${results.length} handles; /api/explore now lists ${explore.data.rooms.length} public room(s).`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
