# The Ghast website

Static HTML and CSS with one small dependency-free script. No framework, no CDN,
no trackers. The look follows [the brand](../ghast/docs/BRAND.md).

```
src/layout.html     the shell every page shares: head, the bar, footer
src/pages/*.html    one file per page: a few "key: value" lines, ---, the body
src/og.html         the Open Graph picture, as a page
build.mjs           puts the pages into the layout and writes public/
scripts/            retakes the stills and the film from the app (see below)
public/             what is deployed. assets/ (site.css, site.js), fonts/,
                    shots/ and film/ live here; the .html files are written
                    by build.mjs
```

Pages: home, `/download/`, `/manifesto/`, `/pricing/`, `/colophon/`,
`/compare/` with `/compare/are-na/`, `/compare/sublime/` and `/compare/figma/`,
`/changelog/`, `/privacy/`, `/terms/` and `404.html`. Privacy and terms are
plain-language **drafts**, marked as such on the page, with the gaps a lawyer
must fill highlighted.

## How it is put together

Brand v6: made by people (see the brand), in the one system chosen in
`lab/home.html` (December 2026). The home page follows the reference
structure in `REFERENCE.md` section for section, in Ghast's own words,
pictures, type and colour:

1. **The bar**: the mark and the name in grey; two words, Manifesto and
   Pricing, and a flat green Get Ghast. On a phone the words fold into one,
   **Menu**, a `<details>` (it works without the script) that opens a calm
   sheet under the bar on the page's own colour: the pages at a reading
   size, the one you are on in full ink with a small green dot, a hover that
   fills and a press one step darker; Get Ghast as the one green button at
   its foot (the bar's steps aside), Source and the theme small beneath. A
   thin veil of the page's colour covers the rest. It fades in and out, and
   closes on Escape, a tap outside, a link or Menu again; while it is open
   Tab stays inside it and the page under it holds still.
2. **The hero**: "Keep why you designed it that way." in Bricolage Grotesque
   800, very tight, with a malachite scholar's rock (`public/photos`, The Met,
   public domain) under its last line. The ghost, drawn as a line, perches on
   the full stop with a small `entries.json` chip in Geist Mono (the archive's
   real file name). While the hero is held on screen the stone rises into the
   line with the scroll; the ghost draws itself, opens its eyes once and its
   eyes follow the pointer; the chip follows the pointer. Under the stone, the
   second line, which carries the outcome: "Your reasons add up to your own
   standards." (see "The hero's second line" below). Then the decided lede.
   On a wide screen four of the example designer's references sit round the
   stone at their own shapes, each with the line it was kept with (Lautrec,
   Dow, Hokusai, Ethel Reed); they fade up once, in place, and are not there
   on a phone.
3. **The app, large** (the second screen): the example project open in Ghast,
   in the light, with the island over its corner typing a real why. Under it,
   a small card, "One capture, start to finish", that opens the film in a
   dialog with the browser's own controls (without the script it is a link to
   the film).
4. **One statement and the turn**: "Keep the why." in the serif, filling as it
   is read, with a link to the manifesto (the whole manifesto lives on
   `/manifesto/` since December 2026, as Sublime keeps its own off its home
   page); then one large grey line, "Not a company's brand portal. A
   designer's own standards."
5. **The four jobs** (`ghast/docs/POSITIONING.md`), in order, each a heading
   in the middle with real content from the example project:
   1. *Stay consistent, on your own and with your team*: **your standards**,
      from `src/standards.json`, as a person's page: a white page with plain
      section names and no numbers, counts or codes; the first four
      principles as plain sentences in the serif, each beside the work it was
      said on; three colours that are in the works, each with a work it is
      in; the face that was chosen (Caslon) as its own specimen; two
      decisions and one dead end, the direction let go. Under it, one line:
      in the app this is the Standards page.
   2. *Write down how you work, while you work*: a wall of six of the
      example's references at their own shapes, each with the designer's
      one line of why; one short line on finding it by why, beside a field
      that types a half-remembered reason ("red mountain") and the work it
      finds; then, in one plain line, directions: three parts, one open at a
      time, each crossfading its real picture (two directions side by side,
      a block, themes), the example's decision card over it.
   3. *Publish what you make*: the example's room as it is read on the web,
      the real page, and under it **together**, how Ghast is
      social, in three lines: "Now" (teams, rooms), "Coming, not built yet"
      in grey (following, building on work with credit, conversation beside
      the work), and no feed, likes, follower counts or scores.
   4. *Give your agents your standards*: the one flat green band, the tools'
      names and what Ghast hands an agent.
6. **The quiet column**, two columns with space between, no rules: the
   definition "Ghast is a., b., c., d. +" (the + opens a field that keeps
   nothing) and pricing as a list.
7. **The closing note** (with the one line that says Ghast works for anyone
   who makes things), **the last call** (the big soft button: a bright
   photograph of Garnier's drafting room crossfades in behind its word), and
   **the footer**: the maker's name, four short columns, the line that says
   which faces the site is set in and why, and the theme picker (System,
   Light, Dark; remembered).

The other pages open on a smaller line (76px at most) with an object of
their own (a stone, a print from The Met, or the app), then one quiet
column. The changelog leads each release with a picture and keeps the full
list behind a disclosure. Compare pages set the two tools side by side, question by
question, end each with a pill, and end by saying where the other tool is
better.

- **Colour.** Gesso (`#fafaf8`) by day: the primer laid on a canvas before
  anything else, brighter than paper, barely warm, never cream and never
  pure white. Charcoal (`#121312`) by night. Ink and greys; greys are the
  quiet voice. Malachite green (`#0c7a57`, `#3ddba4` at night), flat, is the
  only accent: the Get Ghast pill, the agents' band, a decision card, a
  caret. No gradient anywhere.
- **Pictures** are all real: the app as it is built, photographed by the
  scripts below, and the example project Glasshouse, a designer's research
  for six posters in which every picture is a real work from an open
  collection (the Art Institute of Chicago, The Met, Wikimedia Commons),
  credited one by one in `public/photos/CREDITS.md` and on the colophon. No
  invented screen, no cover drawn by code, no made-up address on the page.
  `scripts/covers.cjs` still reads the example's pictures the way the app
  does and writes `src/covers.json`, whose colours the standards use.
- **Type.** Two faces with two jobs. **Bricolage Grotesque** (by Mathieu
  Triay) says things: every headline. **Source Serif 4** (by Frank
  Grießhammer for Adobe), a book face with optical sizes, argues: statements
  and principles, upright; its italic is only ever a person's own words
  (a why), never a headline. Geist stays for the interface, Geist Mono only
  for machine data (a file name, an address, a tool's name). All are SIL
  Open Font License, with the licences beside the files in `public/fonts`
  (Newsreader is there too only because the service's public pages bundle
  it from there).
- **Surfaces** are flat, with hairlines. The big soft button and the
  footer's panel have their own grey, `--soft` (`#e4e4e0` on Gesso,
  `#2a2c2a` at night), deeper than `--fill` so they read as a pill and a
  panel; the button's word and the panel's small print are `--soft-ink`, a
  mid grey at AA on it. `--fill` stays for the small pills, chips and tags. Two radii: `--r` (10px) for
  anything with a corner, fully round for a pill. One shadow, `--float`,
  only for the island, which floats.
- **Motion** is quiet (`ghast/docs/TASTE.md` picks, `ghast/docs/MOTION.md`):
  fades and colour, short, never a spring, a drop, a lift or a slide. Every
  hover is a colour, fill or edge in 150ms; every press is one step darker at
  once; captures darken their edge when pointed at. New things fade
  in where they are. Lines wait at 38% and come up in 300ms; the stone and the
  manifesto's words follow the scroll; the ghost draws itself and blinks once;
  the island and the search type once; the works round the stone fade up
  once; the big
  soft button crossfades a bright photograph in 180ms; pages, the theme and the
  accordion's picture crossfade. All of it only under `html.motion`, which
  `site.js` sets when nobody asked for reduced motion; without the script
  everything is there as plain content.
- **Words.** Every title, why and call on a block is read from
  `Resources/Demo/entries.json` by `build.mjs` (`{{blk:name}}`,
  `{{decision:start of title}}`, `{{island:name}}`, `{{kept:name}}`), so nothing a
  person is shown as having written is made up.

## What the words may claim

Ghast is to become a product you can reach and share from anywhere, with the
desktop app as the place you capture. That is not built yet, so the site
says: yours, private by default, shared only when you choose, exportable. It
does not lead with "stays on your computer" or "no account", and it does not
claim sync or a web app. Where storage must be described as it is today, it
is small print: captures are kept on your computer; a room you make public
lives at a web address.

On price, the site may say only what `ghast/src/core/plans.ts` says:
every individual keeps everything, free, forever; Ghast for teams is in
free preview, with no price set, nothing charged and no card asked for.
It names what teams do not have yet (payment, SAML, SCIM) rather than
implying it.

## Change something

    node build.mjs                                # after editing src/
    cd public && python3 -m http.server 8765      # look at it

The built pages are committed, so `public/` can be deployed as it is.

    node scripts/overflow.cjs     # every page at 1440 to 320 wide: nothing past the edge

`overflow.cjs` opens every page in Chromium at 1440, 1280, 1024, 768, 430,
390, 360 and 320 wide, light and dark, moving and still, scrolls through it,
and fails if the page scrolls sideways or anything crosses the edge without
something clipping it. The site's test (`ghast/test/site.test.ts`) runs it
too wherever a Chromium is installed, and holds the home page under
9,000px at 1440 (about 8,860 now). It was 12,853 when the site was measured
against its references (`ghast/docs/GAPS-SITE.md`); the manifesto moved to
its own page, together folded into publishing and the film went behind a
small card. Past 9,000, cut, not pad.
In a page: `{{blk:name}}` is a block from the example project (the work, its
name and its why), `{{kept:name}}` a work and its why alone (round the hero's
stone), `{{decision:Title start}}` a decision card, `{{works}}` every credited
work (on the colophon), `{{shot:name|alt}}` a still from
`public/shots/` in both themes, `{{still:name|alt}}` one that is the same in
both, `{{photo:name|alt}}` a photograph from `public/photos/`,
`{{asset:Label|pattern}}` a file a release carries, `{{mark:size}}` the logo,
`{{ghost:mood:size}}` the drawn ghost (only on the 404 page), `{{sketch}}` the
ghost as a line (once, in the home hero), `{{island:name}}` the island with a
block's real why, `{{standards}}` the
example project's standards from `src/standards.json`, and
`[[released: this || that]]` chooses words by whether there is a release.
`{{version}}` is read from `ghast/package.json`.

Options, from the environment:

| | |
|---|---|
| `SITE_URL` | Where the site lives: canonical links and the Open Graph picture's address. |
| `SERVICE_URL` | Where public rooms live (a deployed `ghast/service`). Unset, the footer has no Explore link. No address is written into the source. |
| `APP_URL` | Where Ghast for the browser is. The bar gets a quiet Sign in beside Get Ghast (and one in the phone menu), and the download page says the browser version exists. Unset, it is `SERVICE_URL`'s `/app/`; with neither, they are left out. The committed pages and the deploy build use the deployed service's `/app/`. |
| `RELEASED=1` | A release with Ghast's files is published. Unset, every page says there is nothing to download yet. |
| `REPO` | `owner/name` on GitHub, for the source and releases links. |
| `OUT` | Write the pages somewhere other than `public/` (the test uses it). |

## Retaking the pictures and the film

When the app's look changes, retake them; nothing here is drawn by hand.
The example project's own pictures alone are exported with
`python3 scripts/shots.py --examples`.
It needs a display (xvfb will do), Playwright with its ffmpeg, ffmpeg and
Pillow. From `site/`, after `node build.mjs` in `ghast/`:

    xvfb-run -a -s "-screen 0 2720x1720x24" node scripts/shots.cjs /tmp/shots
    xvfb-run -a -s "-screen 0 2560x1600x24" node scripts/film.cjs /tmp/film-light
    xvfb-run -a -s "-screen 0 2560x1600x24" node scripts/film.cjs /tmp/film-dark dark
    python3 scripts/shots.py /tmp/shots /tmp/film-light /tmp/film-dark
    python3 scripts/film.py /tmp/film-light light
    python3 scripts/film.py /tmp/film-dark dark
    node scripts/covers.cjs
    node scripts/standards.cjs
    node build.mjs

`shots.cjs` drives the app at twice its size through the example project, a
room, and a public room on the service run on this machine. `film.cjs` puts
one of the example project's slides on the screen, captures it with capture
mode, types the line the example carries for it into the island, and opens
the project; Playwright records each Ghast window. `film.py` cuts those
recordings together over the still of the slide and moves in on what
matters; it draws nothing. `public/og.png` is a 1200 x 630 screenshot of
`src/og.html` served from `public/`.

`standards.cjs` runs the app's own `ghast/src/core/memory.ts` on the example
project, with the colours `covers.cjs` read from its pictures kept on each
block (as the app keeps them), and writes `src/standards.json`. The site's
test works the memory out again and fails if the file or the page differs.
Rerun it after `covers.cjs`, or when memory.ts or the example changes.

## Deploy to Cloudflare

It is a folder of static files. With Workers static assets:

    cd site
    SITE_URL=https://your.domain APP_URL=https://your-service/app/ node build.mjs   # canonical + absolute og:image, Sign in
    npx wrangler deploy                           # reads wrangler.jsonc

`wrangler.jsonc` serves `public/`, answers unknown addresses with
`404.html`, and has no Worker script. `public/_headers` sets caching and a
content security policy. On Cloudflare Pages instead: build command
`node build.mjs`, output directory `public`, root directory `site`.

Set `SITE_URL` before the real deploy: without it the Open Graph picture's
address is relative (`/og.png`), which most link previews will not follow.

## Downloads

Nothing has been released yet, and the site says so: as built, the home page
and `/download/` say the version is not released and that Ghast runs from
source, and the files a release will carry are listed as names, not links.

On the download page the script asks the GitHub API for the recent releases
and takes the newest published one that carries Ghast files (drafts and
pre-releases do not count). Only then do the names become buttons, each
pointed at its file by the names electron-builder gives them
(`Ghast-<version>-mac-arm64.dmg`, `-mac-x64.dmg`, `-win-x64.exe`,
`-linux-x86_64.AppImage`, `-linux-amd64.deb`), and only then does anything
say "Download". When the first release is out, build with `RELEASED=1` so
the pages say so without the script too. If the artifact names change,
change the patterns in `src/pages/download.html`.

## Decided by the owner (December 2026)

Read `reports/Arena Sublime and Figma teardown.md` before changing the site. These are settled:

- **The hero line is "Keep why you designed it that way."** in upright sans, no italic, no highlighter. The lede: "Capture your work as it happens, with one line about why. Later, you, your team and your AI tools can see what you chose, what you dropped, and the reasons." Keep them unless the owner changes them.
- **Both halves, in that order** (`ghast/docs/POSITIONING.md`): you keep why you designed it that way (the habit), and that builds your own standards (the outcome). Standards for one person or a small group, never a company's brand portal. The home page's features are the four jobs, in order: consistent, documented as you work, published, read by your agents.
- **Designers first.** The whole site speaks to designers, with design work in every example. No list of professions and no for-whom element; one quiet line near the end (the closing note) says it also works for anyone who makes things: illustration, video, writing, study.
- **Social the communal way.** Teams, rooms, following someone's standards, building on work with credit, conversation beside the work. Only what is built is shown as built; the rest is marked "Coming, not built yet". Never a feed, likes, follower counts, scores or counts of people.
- **The colophon** (`/colophon/`) names the type and why, how the pictures are made, the tools, how AI was and was not used, and the money. Link it from the footer. Keep every claim on it true and checkable.
- **The system is the lab's** (`lab/home.html`, December 2026): Bricolage Grotesque headlines, Source Serif 4 statements (italic only for a person's own words), Geist for the interface and Geist Mono only for machine data; one flat malachite accent and greys; hairlines; two radii; one shadow for what floats; quiet motion (fades and colour, never a spring, a lift or a slide, ghast/docs/TASTE.md picks 3 to 6) tied to the reader, off under reduced motion; light and dark.
- **No AI tells.** No mesh or aurora gradients, glow, glass, gradient text, floating tilted objects, confetti, highlighter swipes, eyebrow labels over every section, or rows of three icon cards. Newer tells too: cream "paper" backgrounds, italic serif display headlines, and mono used for a technical feel rather than for machine data.
- **Specific over clever.** Every line must fail the competitor-swap test (a competitor could not say it). Prefer dated, checkable facts. Admit what is not built.
- **Still to do from the report:** a "Ghast on Ghast" public room with the redesign's signed decisions; honest compare pages (Are.na, Sublime, Figma's version history) that say where each is better (first versions at `/compare/`, December 2026); an agents quickstart (Claude Code, Cursor, any MCP client); importers listed once built; a students page; open numbers only when they are real.

### The structure to follow

**Read `site/REFERENCE.md`.** It is the section-by-section spec of the reference site from the owner's recording: layout, type sizes, rhythm, behaviour, and Ghast's own draft copy for every section. `site/reference-wireframe.png` is our wireframe of it. `site/scripts/reference-frames.sh <recording>` cuts the recording into key frames outside the repo; in this cloud session they are already at /tmp/claude-0/s/394582116669/scratchpad/ref-video/key/ (k00-k49).

### The hero's second line

Under "Keep why you designed it that way." a second line carries the outcome. Three options were written (December 2026):

1. "Your own standards, written by your work."
2. "One reason at a time, it becomes your standards."
3. **"Your reasons add up to your own standards."** (chosen)

The third is on the page: the reasons (the habit) are its subject and the standards (the outcome) its object, so it joins the two halves in one plain sentence; "add up" says they build without a write-up; and a company's brand portal could not say it. The first is a fragment with no habit in it; the second leans on an "it" with nothing clear to point at.

## What Ghast is
Read `ghast/docs/POSITIONING.md` first: the owner's framing (standards for one person: consistency, documented workflow, publishing, context for agents). The home page's features follow its four jobs, in order.

## Lines (owner, December 2026)
No underlined links and no rules between sections, rows or footer columns; separate with space and type, as Are.na does. See ghast/docs/TASTE.md.
