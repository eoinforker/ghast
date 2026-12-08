# Ghast, the brand (v6: made by people)

Ghast is where a designer keeps their work and the reasons behind it, every
day: a safe haven, a digital garden. Succinct and to the point, with some
creative flair. Phantom's maturity, Ramp's sophistication, a little
playfulness, never childish.

v6 exists because v5 skewed toward the look of generated software: mesh
covers, glass, light passing over cards, things that tilt and drift and
throw confetti. Any hint of that reads as machine-made. v6 takes its
patterns (never its assets, text, code or fonts) from three places that
feel made by people:

- **Are.na**: the content is the design. Plain and typographic, generous
  white, hairline rules, a strict grid of the person's actual blocks, almost
  no chrome, honest small type. Nothing performs.
- **Sublime**: warm editorial restraint. Real content cards with real
  images at their true aspect ratio, a calm serif and sans pairing,
  considered spacing, small moments of personality rather than effects.
- **Figma**: confident flat colour in big decisive blocks (solid fills,
  never gradients), big tight type, the real product shown large and crisp,
  a clear grid, and drawn-by-hand details used sparingly.

So: **the person's own pictures supply the colour.** A cover is the work
itself, or one solid colour sampled from it with type set on it. Surfaces
are flat and divided by hairlines. Radii are modest and the same
everywhere. Motion is short, purposeful and rare. The ghost is the logo.
Copy is short, specific and plain, written like a designer talking to a
designer.

## What v6 removed from v5, and why

| v5 said | v6 says | Why |
|---|---|---|
| Covers are meshes: a wash and three soft ellipses | A cover is the latest captures at their real shapes on the paper; with nothing in it, a dashed tile with one line | A mesh is the most recognisable mark of generated design. The work is more interesting than any wash. |
| Cards are layered, with a long soft shadow and a light rim | Cards are flat: a hairline at rest, a darker hairline under the pointer | Shadows under everything flatten nothing and say nothing. Depth is kept for what truly floats. |
| Three elevations, each with contact shadow, soft shadow and rim | One shadow (`--sh-3`), only for menus, sheets, the dock and the add button | One level is enough to say "this is over the page". |
| Things that float over the page are glass | Everything is solid: paper, card or ink | Frosted panels are a house style of generated UI, and they muddy the work under them. |
| Cards 18 to 22px, bands 26px | Two radii: 10px for anything with a corner, round for a pill or a dot (see The system) | Every corner at 20px is a tell. One small corner everywhere reads as drawn. |
| A card leans toward the pointer; prints fan out; light passes over a cover | Nothing tilts, fans or shimmers. A card's hairline darkens on hover | Effects stood in for content. |
| Empty pages are a scene: a cover, drifting panes of glass, the ghost | An empty page is a title, one plain sentence and what can be done | Decoration was standing in for content. |
| Being caught up throws paper in every theme's colour | Caught up is a still card with the stretch's dates, prints and best why | Confetti is a cliché, and it is childish. |
| The ghost peeks in on the first run, bobs on empty covers, appears on many pages | The ghost is the logo. Its drawn form appears in the dock, in the window while it opens, in the island's wink and on the one page that says the window could not be drawn | A mascot in every corner makes the place feel like a toy. |
| A block's page lights the picture with a halo of its own colours | A block's picture sits on flat paper, large and crisp | A coloured halo is blurred light behind a thing. |
| The highlighter marks turning points and a key word | The highlighter is a small label colour, never a swipe over words | A highlighter swipe on a key word is a marketing tell. |
| Small capital mono labels over headings | Labels are plain, in sentence case, beside or under the thing they name | Spaced mono eyebrows above every heading are generated cadence. |
| The export studio offers mesh backdrops | It offers flat colours: the picture's own, or a theme | Sharing should show the work, not a wash behind it. |
| The wordmark tilts when hovered | The wordmark is still | A tilting logo is an effect, not personality. |

## Forbidden: the AI tells

These are kept out of the app, the web app and the public pages, and
`test/made.test.ts` fails if they come back:

- mesh, radial and conic gradients anywhere (one exception: the
  see-through checkerboard behind a PNG in the export studio, which is a
  convention, not decoration);
- linear gradients, except a scroll fade mask, a note's ruled lines, the
  fade that cuts long words off at the foot of a card in the card's own
  colour, and a slider's track filled to its value;
- `backdrop-filter`, blend modes, `filter: blur()` and `drop-shadow()`:
  no glass and no blurred light behind things;
- gradient text and gradient wordmarks (`background-clip: text`);
- perspective, `rotateX`/`rotateY`, pointer-tracking variables, tilt
  handlers, and keyframes named drift, shimmer, sheen, bob, fling, float or
  glow; confetti;
- corners rounder than 12px on anything that is not a pill or a circle;
- `text-transform: uppercase` (no eyebrows);
- the drawn ghost outside its four allowed places;
- the generated cadence: "ready when you are", "X, kept", pairs of short
  slogans, triads, "Good morning." greetings.

Also forbidden, held by review rather than a test: three equal feature
cards each with an icon in a white rounded tile; decorative stats and
badges; dark "lit night" heroes with a coloured glow; soft heavy shadows
under everything; things moving for no reason.

## The one moment of delight

The ghost winks in the island the instant something is kept. That is the
only flourish, it lasts under half a second, and it is still under reduced
motion.

## The system

Decided in the site's lab (`site/lab/home.html`) and built into the app and
the web app in December 2026. Ghast takes the best of five references under
this one system: Are.na's content-first grid and hairlines, Sublime's calm
type and soft chrome, Figma's confident flat colour and big tight type,
Bluesky's friendly phone manners, Raindrop's menus and views. Patterns only:
no code, text, pictures, fonts, logos or signature colours of theirs.

Every token lives once, at the top of `src/renderer/styles.css` (faces,
colour, radius, motion) and `src/renderer/cover.css` (cards and the one
shadow); `src/web/web.css` repeats the colours for a theme chosen in the
browser. `test/made.test.ts` holds the system as strictly as it holds the AI
tells: two radii, one shadow, the faces and their licences, one accent.

### Two faces with two jobs

| | Face | Job |
|---|---|---|
| `--display` | **Bricolage Grotesque** (650 to 700, tracked tight, -0.03 to -0.045em) | What Ghast says large: a project's or a room's name, the library, an empty page's title, a section title, a question. |
| `--argue` | **Instrument Serif**, upright | Statements: a decision on its card, words quoted from elsewhere. |
| `--serif` in italic | **Instrument Serif** italic | Only ever a person's own words: a why, a note, a project's description, a room's note, a question they asked. |
| `--sans` | Geist | The interface: labels, buttons, captions, facts. |
| `--mono` | Geist Mono | Machine data only: keys, sizes, hashes, times in a log. Never a label, never for a "technical" feel. |

Placeholders are Ghast's words, so they are never in the italic. Instrument
Serif is drawn small for its size, so its faces carry `size-adjust: 112%`
and sit level with Geist without every rule knowing. Upright `--serif` is
Bricolage too, so an older headline that still asks for it by that name says
it in the system's voice. Both faces are SIL Open Font License; the files
and their licences are in `assets/fonts/` and travel into `dist/fonts/`
beside Geist's.

### One accent, greys for the quiet voice

| | Day | Night |
|---|---|---|
| Paper | `#fbfbf9` (neutral, not cream) | `#0f0f0e` |
| Card / mat | `#ffffff` / `#f4f4f1` | `#181817` / `#141413` |
| Ink | `#121212`; 70% for secondary, 63% for quiet text | `#ededea`; quiet text 56% |
| `--accent`, malachite | `#0c7a57`, white on it | `#34c58a`, `#06140d` on it |
| `--decision` | `#0c7a57` | `#0b5a40`, deeper, so white words still read |
| Highlighter | `#ffe270`, only as a small label | the same |

The accent is always flat and always the same green: the add button, a
switch that is on, a decision, what is selected, focus. `--g` is that green
as it reads on a dark ground (the ink bars, the island). Everything else is
ink and greys. Covers keep the colour that comes from the work (below).

### Hairlines, not boxes

Things are divided by 1px rules (`--line`, `--edge`), not put in boxes. A
row of facts is words; a list of ways in is ruled rows; a card at rest is a
hairline on paper, and its hairline darkens under the pointer.

### Two radii, one shadow

- **`--r`, 10px,** for everything with a corner: a mat, a card, a sheet, a
  menu, a field, the dock. **Round** (`999px`, or `50%` for a circle) for
  what is a pill or a dot: the rail's words, search, the icon buttons, a
  switch, the add button. Nothing else; `0` where a corner is square.
- **Captures keep square corners,** and sit flat on the paper with a
  hairline: no mat, no shadow (pick 3). A card of words keeps `--r`.
- **`--sh-3` is the one shadow**, only for what floats: menus, popovers,
  sheets, the palette, the dock, the add button, toasts, the selection bar.
  `--sh-1` and `--sh-2` are hairlines. No other blur anywhere.

### Motion

Quiet (`docs/TASTE.md`, picks 4 to 6; the whole of it is `docs/MOTION.md`).
Fades and colour, short, never a spring, a bounce, a lift, a lean or a
slide. Two durations do almost everything: `--t-quick` (120ms) answers a
hover or a press, opens a menu and takes anything away; `--t-gentle`
(200ms) is for what arrives: a capture fading in, a view crossfading in
place, a sheet, a toast, the island. One curve for what arrives or answers
(`--ease`), one for what changes in place (`--ease-swap`), one for what
leaves (`--ease-exit`). They are written once, in `styles.css` and the
site's `:root`, and nowhere else; a test keeps it so.

- **Captures never move.** Hovering one darkens its hairline, and nothing
  else (pick 5). A new one quietly fades in (pick 4). Changing view is a
  crossfade where you are (pick 6).
- **One press.** Under the pointer or the finger a control's fill goes one
  step darker at once. Nothing shrinks or grows.
- **Only what floats may travel,** and only a few pixels: a sheet, the
  island and the bars rise 6px as they fade in; a menu grows from 98%.
- **Hovers are for a pointer** (`@media (hover: hover)`), so a finger never
  leaves one behind; the focus ring is for the keyboard only.
- **One living detail:** the ghost. Its eyes follow you on the site; it
  never hops, lifts or tilts. The only loops are a dot that breathes while
  work you asked for runs, and the site's slow marquee of reasons.
- **Still when asked:** with reduced motion every distance goes and every
  arrival takes the quick time; fades and colour stay, so a sheet or a toast
  still says it came and went.

### Light and dark

Both themes are first-class. At night a cover's colour is taken down to a
deep version of itself (mixed toward the night paper in OKLab) with light
words, so no daylight slab glares; frames in a cover's colour are taken down
the same way; a decision is the deep malachite.

## The colour system

Colour comes from the work. Where there is no work yet, or the person
chooses, it comes from a short list of flat themes (`src/core/cover.ts`,
`THEMES`), one fill each:

| Theme | | Theme | |
|---|---|---|---|
| Garden (Ghast's own) | `#0c7a57` | Rose | `#b4233f` |
| Dusk | `#5b3a8e` | Sky | `#a9c8f0` |
| Tide | `#1d4ed8` | Clay | `#d9825b` |
| Ember | `#c2410c` | Lagoon | `#0f6b64` |
| Orchid | `#e9b8e4` | Sage | `#b9c9a4` |
| Citrus | `#f2c230` | Night | `#1f2230` |

The kinds of block keep their own flat colours on their cards only: a note
is a ruled page (warm, `#fffdf7`), a decision is the accent, a link is sky,
a commit is night with a green label.

## Covers

Every project and room has a cover (`src/core/cover.ts`, drawn by
`src/renderer/cover.tsx`). **A cover is the work itself; its colour is
never a field larger than the work.**

- **On a shelf** (the library's projects, rooms and team spaces, and the
  public pages' rooms) a cover is the latest four captures at their real
  shapes (pick 1): each picture whole, with its hairline, on the paper; a
  capture with no picture is a small card of its first words. No mat, no
  colour field, nothing cut to fill a square. With nothing in it yet, it is
  a quiet dashed tile with one line that says what to do ("Nothing yet.
  Drop something in.").
- **At the head of a project or a room** the name is set large on the paper
  in Bricolage, the facts in one grey line, the person's description or note
  under it in their italic, and the latest prints sit small on the right on
  a 10px frame in the cover's colour. That frame is the only place the
  colour appears. The head is at most about 240px tall on a desk, so the
  first prints are in the first screen, and the name leads in every state.
- **Where the colour comes from**, in order: a theme the person chose; the
  project's own latest pictures, read small and counted on the computer (a
  small vivid accent weighed above a large expanse of white or black); or,
  with nothing vivid to draw from, a theme picked by the name. The same
  inputs always draw the same cover.
- **A framed picture** made the cover in the export studio fills it instead.
- **Words on a cover always read at AA.** They are set in white or ink,
  whichever reads; where neither reaches 4.8:1 the colour itself is moved
  darker or lighter until one does. No veil, no shadow behind words.
- **Where covers are.** The library's project and room cards; a project's
  and a room's head; a person's page; the export studio's backdrops; and the
  public pages.

## Empty pages

An empty page says what it is and what can be done: a title in Bricolage,
one plain sentence, and a button or two. No scene, no ghost (save the one
page that says the window could not be drawn). An empty project offers its
ways in as ruled rows, and what it can bring in as ruled rows under them,
with a key said in grey words rather than drawn as a keycap.

## Occasions

A few pages are set out with more care (`src/renderer/occasion.css`):

- **A project's front page** opens on its head (above), then the person's
  own description in their italic, one quiet line of dates, then the facts
  as a row of words: each theme a dot and its name, the rest grey words
  (a source, the directions). Never a row of boxed buttons.
- **The library is a shelf**: the word Library, then covers with the name
  under them in Bricolage and the facts in grey, rooms as their own row. No
  boxes of figures. An example is marked by a grey word beside its name.
- **A block's page** shows the picture large on paper. A decision or a note
  opens as its card made large. Beside it: the title in Bricolage, the why in
  the person's italic, the facts as a ruled list, Connect as a green word
  with an arrow (not a boxed button), and the connections as ruled rows (the
  name, its count and its kind in grey). One main action, a plain round
  button that never outweighs the why; the rest in one menu. What is related
  is shown at once under a hairline, on the same paper. On a phone the
  actions come straight under the words, as a post's do.
- **Caught up** is one flat card in the project's colour: the stretch's
  dates, its prints, the best why in the person's italic, no numbers.
- **The first run's first screen** shows the shape of what will be made on
  a quiet mat: the slots the first things land in and the line that is the
  person's to write. The project's colour arrives with its name.
- **The web's sign-in** is the place's name large on the paper, one line,
  and the shape of what is kept on a quiet mat (the same slots as the first
  run), with the form past a hairline. No slab of colour. A button that can't
  be pressed yet is grey words on a grey fill.
- **Sharing** says who can see it first, in one sentence ("Only you can see
  this room", "Anyone with the link can open it", "Anyone can find it"), and
  what that means in a grey line under it; then the address as a ruled line
  with Copy and Open, then the one action.
- **The Decisions tab** is titled by what it is ("Why Umbrella is the way it
  is"), with no label over it. The ways to take it out are quiet words; the
  directions sit like covers on a shelf (prints on a mat, words under them);
  a reason is the person's italic with no rule beside it.
- **The memory and a team's page** are ruled rows on the paper, not cards. A
  pinned principle is marked by a green dot.
- **Keys.** `?` shows every key on one sheet, two columns of ruled rows with
  the keys in grey words. `G` then `L`, `P` or `R` goes to the library, the
  project or the rooms.
- **A toast** says what happened at the top of the window on a desk, clear of
  the dock and the add button, and just above the bar on a phone.
- **The public pages** (`service/src/pages.ts`) are the app read-only, in the
  same system: Bricolage and Instrument Serif (bundled with their licences),
  the same paper, ink and accent, a room's or a person's name on the paper
  with the cover's colour only as the frame behind the prints, the facts as
  one grey line, blocks on the same 4:3 mat, connections as ruled rows.
  `test/made.test.ts` holds them to it.

## How the interface is arranged

The shape is borrowed from three places, studied on their own sites.

- **Are.na** gives the model. A project is a channel: its head, one line of
  what is known, then every capture as a block in an even grid. Opening a
  block puts the thing on the left and its facts, a Connect button and its
  connections on the right.
- **Sublime** gives the chrome. No sidebar. Views are a row of plain words
  top left, the one in use on a soft round fill, nothing raised; search and
  the tools top right, one height and one grey; a solid dock bottom left
  (library, project, look back, Ghast), and one round green button bottom
  right to add. On a phone the rail scrolls with a fade at its end, and the
  add sheet rises from the bar as a bottom sheet with a grabber.
- **Raindrop** gives the menus. One view menu (grid, moodboard or list; sort;
  what to show) and a right-click menu on every block. Every menu is the
  app's own popover, solid over the page. A block's menu fits one screen:
  short groups between hairlines, an icon on every row, keys said in grey
  words at the right, and destinations in a list of their own (Move to,
  Connect to room, and Share, which holds framing, copying, saving and
  copying for an agent).
- **One mat, one baseline.** In every grid a block sits on the same 4:3 mat
  (the card colour's quiet step, 14px of it round a picture, `--r`
  corners): a picture whole and square-cornered on it, a card of words
  filling it, so mats and captions share one top along a row whatever the
  kind. The moodboard is where ragged masonry belongs, with no mat. No
  capture has a dark outline.
- **Selected is an accent ring; the keyboard is an accent line.** A
  selected block gets a 2px malachite ring with paper between it and the mat,
  and a filled check; the block the keyboard is on gets the accent line on
  the mat itself. Neither fights the picture, light or dark.
- **The dock steps aside.** It floats over the page; while the page is
  read downwards it slides away, and it is back on the way up, at either
  end, when the pointer comes for it or the keyboard is in it. Every page
  ends with room for it.


## The house

Ghast is meant to hold a designer's working life, not one project. The
ghost has a house, and the house has three kinds of place.

- **Projects** are where work happened: a channel of blocks in the order
  they were made, with a timeline, evolution, a themes map and the telling.
- **Rooms** are what you keep for good, whatever project it came from: brand
  guidelines, the context every agent should have, references, moves worth
  repeating. A block can sit in as many rooms as you like. Agents can read a
  room by name, and a room can be published as one page.
- **The library** is the whole house: every project, every room, everything
  in one grid, and the throughlines that keep coming back.

**What came with Ghast is not the person's.** The two example projects are
marked *Example* wherever they are met (their card, their page, the
switcher), sit under their own rule in the library with one button that
removes them (Undo brings them back), and are never counted: the library's
figures, *Keeps coming back*, throughlines and the look-back are built from
the person's own blocks only. A throughline is never a word that names
nothing (*should*, *said*, *asked*, *name*). And the library keeps no
score: no percentages, no weeks of dots.

The themes map is the original app's idea brought back: one surface you pan
and zoom, groups as framed piles, faint threads between groups that share
meaning, and lines to the three nearest captures when you rest on one.

The house is on your computer, and, when you sign in, privately in your
account too, so it is the same house on every computer you sign in on.
Private is how everything starts. Sharing is opt-in, by the room or the
project: by a link nobody could guess, or publicly, where it gets an
address, other people can follow you, and anyone can keep one of your
blocks in a room of their own, marked with where it came from. Nothing
you haven't shared is seen by anyone else. A project can be kept on one
computer only, and then it is nowhere else at all.

The map borrows its manner from canvas tools (Figma, Luma): a neutral
surface, each group a white frame with a small label above it, pictures at
their own proportions, and one floating bar for zoom.

## The ghost

Drawn in code (`src/renderer/ghost.tsx`): one silhouette, one flat colour,
two eyes. On a cover it is white. No arms, no props, no mouth. The eyes are the whole vocabulary.
The app's icon is the same mark, white on the rail's near-black, one flat
fill with no glow (`scripts/icons.cjs` draws every size).

| Eyes | When |
|---|---|
| open, still | the wordmark |
| a wink | the island, the instant something is kept |
| looking sideways | beside a look-back question |
| closed, with a small z | empty states |
| smiling | when you're all caught up |

## Where it plays

1. **First run.** It comes up over the edge of the panel to have a look, then
   moves to one side and watches. It winks when the first block lands.
2. **Keeping something.** It hops into the island and winks.
3. **Asking.** It looks sideways at the question it just asked.
4. **Finishing.** A pleased face, once. No sparkles, no paper.

Everything else is still. No streaks, no scores, no guilt. Ghast speaks in
the third person and never writes your reasons for you.

## The first run

![The first run, at the why](first-run.png)

The first run is not a tour. It is the product done once, slowly, in the
whole window (`src/renderer/views/onboarding.tsx`, rules in
`src/core/firstrun.ts`). The manner is borrowed from Dia's onboarding: one
thing on screen at a time, the person's own input set large, nothing that
is only a claim.

- **Words on the left, the project on the right.** The right-hand panel is
  a card: first a quiet mat with the
  slots the first things land in, then, once it has a name, the channel
  taking shape on its cover: its name appears as it is typed, blocks land in
  it, the why settles under its block. At the end the sequence lifts away
  and that project is what is underneath.
- **Five moves.** Arrive. Name what is being worked on. Put something in it
  (double-tap to capture, or a git history, a folder, files, a note). Write
  one why. Choose quiet, remind or off, drawn as the same working day three
  ways. Then a ruled summary and one button to open the project.
- **Permissions when they matter.** On a Mac, Screen Recording is explained
  on the capture step and again beside the quiet modes; Accessibility is
  explained at the end, next to the gesture it makes work everywhere.
- **The keyboard is enough.** Enter goes on, Escape goes back, arrows move
  between modes. Skip is always there. If macOS reopens Ghast after a
  permission, the run picks up on the step it was left on.
- **Motion** is a quick fade for the words, a fade for a block arriving (no
  drop), the why settling from grey into ink, and the ghost. With reduced
  motion the fades are quick and nothing waits on an animation.

Copy is third person and plain. It never says "you'll love" anything.

## The palette and Ask

![The palette](palette.png)

**The palette** (`src/renderer/views/palette.tsx`, matching in
`src/core/palette.ts`) is one field over everything, on Ctrl/⌘K or the pill
beside search. It reaches every project, room, block and view, and runs
every action: capture, record, a note, a new room, the theme, settings,
signing in. The manner is Raindrop's and Dia's: type a few letters, press
Enter.

- **Places before things.** Projects, rooms and views outrank blocks. Letters
  match in order, word starts first; what matched is in bold, the rest of the
  title regular. On a phone the field says only "Search or ask".
- **With nothing typed** it shows what was used lately, what was asked
  before, then where one can go and what one can do.
- **With nothing found** it says so plainly and offers the three things that
  can still be done with the words: ask them, or make a project or a room
  called that.
- **The keyboard is enough.** Arrows move, Enter chooses, Tab asks, Escape
  clears and then closes. The mouse works and is never needed.
- A block's row shows its picture square, its title, and its why in the
  serif, because the why is the person's. A block with no picture shows its
  kind's mark, never two letters. Where it is and when are grey words.

![Ask](ask.png)

**Ask** (`src/renderer/views/ask.tsx`, rules in `src/core/ask.ts`) is the
original app's idea brought back: *not a chat, the archive is the answer*.
A question about a project, or the whole library, is answered with the
person's own blocks.

- **The page is a channel with a question for a title.** The question stays
  in the person's words, in the serif. Under it, one line of counts: how
  many blocks, out of how many, and how they were found.
- **The blocks light up one after another**, gathered as a temporary group,
  best first. Under each is the reason it is there: *Says nudge and pill*,
  *Filed under Research*, *Near "Nudge as a small pill"*. Blocks that only
  sit near an answer are drawn quieter and are never passed off as matches.
- **One bar at the bottom**, in the dark of the dock: step through, keep as
  a room, ask again, dismiss. Arrows step, Enter opens a block among the
  answers, Escape lets the group go. Going anywhere else lets it go too.
- **Kept as a room**, the group takes the question as its note.
- **It works with no key.** A question is read on the computer into words,
  kinds ("decisions", "notes"), marks ("turning points", "no why yet") and
  time ("last week", "in March"), and matched on titles, whys, themes and
  what sits near. The line under the answer says nothing was sent.
- **With a key**, a model may plan the search. It is sent the question and
  one line per block: date, kind, title, why. No pictures, no notes. It may
  only pick blocks from that list and suggest words; anything else it says
  is dropped. The row says so before asking and the line under the answer
  says exactly what was sent.
- Ask never writes a sentence about the work. No summary, no reply in
  prose, no reasons. Counts and the person's own words only.

## Under the hand

![A selection carried to another project](carry.png)

The grids behave like a desk, not a web page (`src/renderer/grid.tsx`,
rules in `src/core/select.ts` and `src/core/undo.ts`). The manner is the
original app's and the pinboards': Are.na, Raindrop, a file browser.

- **Green is what's selected, and where the keyboard is.** A selected
  block gets the accent ring and a check; the block the arrows are on gets
  the accent line, the same green as every focus ring.
- **Selecting.** Drag over empty space for a band. Shift-click takes a
  range, Ctrl/⌘-click adds or removes one, Ctrl/⌘A takes everything in the
  view, drawn or not. A click on empty space, or Escape, lets go.
- **Carrying.** Drag a block, or a selection, and it follows the pointer
  as a small fanned stack with a count. Over the
  dock's project button a shelf opens: projects to move to, rooms to
  connect to. The label under the stack says what letting go will do.
  Project and room cards in the library take a drop too.
- **A room keeps the order it is given.** Inside a room, a carried block
  shows a line where it will land.
- **Nothing is asked, everything can be taken back.** Deleting, moving,
  connecting and rearranging happen at once. The toast says what happened
  and carries Undo; Ctrl/⌘Z does the same. A deleted capture's picture
  stays on disk until the delete can no longer be undone, or Ghast quits.
- **The keyboard is enough.** Arrows walk the blocks (Shift extends),
  Space is a quick look that the arrows keep walking under, Enter opens,
  Delete deletes.
- **One menu for a block**, wherever it is met: a grid, the timeline, the
  map, what's related. With several selected it speaks for all of them.
  *Move to…* and *Connect to room…* open a second list in the menu's
  place, with a way back; Right and Left do the same from the keyboard.
- **Search is the palette's matcher.** The field beside the palette finds
  what the palette would: letters in order, word starts first, the best
  match first. It has the whole page, so nothing is cut off.
- **On a block's page** the picture zooms about the pointer to eight
  times (pinch, or scroll with Ctrl/⌘), pans by dragging or scrolling,
  and comes back with Escape or 0. Ctrl/⌘S saves a copy, Ctrl/⌘C copies
  it, and at rest it can be dragged out of the window as a file.
- **Long views stay light.** Past a few hundred blocks a grid or list
  keeps every row the same height and draws only the rows near the
  screen; a moodboard and the timeline draw in runs as they come near.
  `scripts/big.cjs` writes a 5,000-entry archive to try it against.

![Quick look](quick-look.png)

## On the map

![An offer under a group](map-offer.png)

The themes map keeps the canvas manner (`src/renderer/views/map.tsx`, rules
in `src/core/map.ts`) and takes back four things the original app had.

- **An offer is only an offer.** Under a group, one quiet line: *2 might
  fit*. With the pointer on it the captures it means light up where they
  are, a small strip shows them, and Add and Dismiss appear. Click one in
  the strip to take only that. Nothing moves until it is taken, and an
  offer turned down is not made again. Offers come from the group's name
  and note set against titles and the person's own words; nothing is sent.
- **A box, and the selection goes together.** Shift-drag, or the Select
  tool (V), draws a box. Ink marks what is selected on the map, and
  the same bar appears. Drag one selected capture and the rest come with
  it; the pill by the pointer says how many and where to.
- **A note where the group is.** *Add a note* beside a group's name, or
  click the note that is there. It is the person's, so it is in the serif;
  the pictures move down to make room for up to four lines.
- **Groups.** One button in the floating bar opens the whole map drawn
  small, and every group by name with its count and its note. Click a name
  and the map goes there, large enough to read. This is how a project of a
  hundred and fifty blocks is read; at Fit it is only a shape.

![Every group by name](map-groups.png)

## What a room is for

![What an agent receives](room-context.png)

A room says what it is (`src/core/rooms.ts`): guidelines, standing context,
references, or a plain collection. The choice sits under the room's note
and changes one thing: how the room is worded when it is handed to an
agent, by Copy as context or over MCP.

- **Guidelines** are rules in the room's order. The agent is told to follow
  them and to say so before breaking one.
- **Standing context** is to be read before building anything.
- **References** are mostly other people's. The agent is told to take the
  idea and never copy.
- **See what's sent** shows those words exactly, dressed only so far as to
  put the person's reasons in the serif. The order is the room's own, the
  one it is given by dragging.
- A block's menu can make it the room's **cover**; it then leads the room's
  card in the library.

## Other people

![A block from someone else's room](people-block.png)

- **A block has a page.** The thing itself, large. Its owner's why, in the
  serif, under a label that says whose words they are. The room it sits in
  and the public rooms other people connected it to. Arrows walk the room.
  Keep is one ink button; keeping into a room is a tick beside it.
- **Your own page** can be edited where it is: a name, a line in your own
  words, where you are from, a link. Who follows you, and who you follow,
  are tabs on it that only its owner is shown; no page carries a count of
  followers. See "Rewards, gently".
- **The page says where it stands.** Top right, one line: the account and
  its service, or *looking around without an account*, or *Offline*. With
  no connection, a session that ended, or a room that is no longer public,
  the ghost is asleep, the sentence says which it is, and it always says
  what still works: everything that is on this computer.
- **Looking after an account** is rows in Settings, not a place of its
  own: the address and whether it is confirmed, the password, signing out
  (here, or everywhere), deleting it. Each opens a small sheet with one
  thing to do. What the service can't do is said in a sentence and not
  offered: a service with no way to send email shows no *Send the link
  again* and answers *Forgot your password?* plainly. Deleting is asked
  for by typing the handle, in the delete red, and always says what stays:
  everything on this computer.
- **A process, verified.** A project shown with its process has a page of
  its own: the cover, four facts as cards, the directions as cards with a
  state chip (*Chosen* in the garden's green, *Dead end* in the delete red
  and struck through), and the trail as one line of steps, the first
  capture and what shipped marked in the highlighter. A mark is Ghast's, so
  it is the garden's green, upright, a small seal and *Verified by Ghast*
  with what was seen and when in mono; the person's words beside it stay in
  the serif italic. A mark never says more than it proves, and the page says
  so once, plainly. Under Work on a person's page, the same cover cards as
  rooms, with the seal and a count.
- **Memory, decisions and teams** are pages like Settings: a back button,
  a short list of sections on the left (a row of pills on a phone), and a
  cover card at the head in the garden (Memory) or the team's own colours,
  with the ghost white on it. What Ghast worked out is upright; every
  citation under it shows the date in mono and the person's words in the
  serif italic, so it is always plain which words are theirs. A principle
  struck out stays visible, struck through, with *Put back*.
- **The Decisions tab** puts directions as cards with a state chip
  (*Chosen* in the garden's green, *Let go* struck through) and the
  person's reason under a rule, then the log as one line of steps. Ghast's
  titles (*Chose X*, *Dead end: X*) are upright; nothing is italic that the
  person did not write, not even the word between two names.
- **A share with a team** is always asked first, in a sheet that says
  exactly what the team will see; nothing on a team's page counts people's
  activity against each other.
- **Reporting a room** is one quiet underlined word at the end of the
  room's line. The sheet is ruled rows of reasons with a dot for the one
  chosen, says who reads it and that the owner isn't told who sent it, and
  promises nothing more.

![The account's rows in Settings](account-settings.png)

## Everywhere

![The me menu, with how the private copy stands](everywhere.png)

Ghast is the same archive on every computer a person signs in on
(`src/main/sync.ts`, rules in `src/core/sync.ts`). The manner is a
notebook that is simply there when it is opened: Are.na, Notion, a synced
folder. It is the quietest feature in the app, on purpose.

- **It is said once, before it happens.** The sign-in sheet says that
  signing in keeps a private copy of the archive in the account, and that
  nothing is public unless it is shared. Nothing is sent before that.
- **One line, in the me menu.** *Private copy*, and how it stands in a few
  words: *Up to date*, *Sending 3*, *Bringing down 12*, *Offline, will
  catch up*. No spinner, no badge, no dot on the dock, no toast when it
  finishes. It is there to be glanced at, never to be answered.
- **Offline is not a fault.** Nothing goes red and nothing asks to be
  retried. Everything works; the line says it will catch up, and it does.
- **A full account is not a loss.** The words say so first: everything is
  still here. The limit exists to stop misuse and is never sold against.
- **Keep on this computer only** is a switch in a project's own sheet,
  under *Where it lives*, off by default. On, the sheet says plainly that
  nothing of the project is sent; switching it on for a project that
  already travelled asks first, because it leaves the other computers.
- **Three ways to be seen**, for a room or a project: private, anyone with
  the link, public. The line under a shared room says which in words
  (*Anyone with the link, and nobody else*) and carries the address, Copy
  link, and the way back to private. The link opens one read-only page.
- **No counts of devices, no last-seen, no activity.** Sync is not a place
  to visit.

![A room shared by link, as its page](shared-link.png)

## The export studio

![A picture framed for sharing](studio.png)

From a block's page, *Frame for sharing* (or E) opens one picture dressed
for showing to someone (`src/renderer/views/studio.tsx`, the arithmetic in
`src/core/frame.ts`). It is the original app's export studio brought back
for pictures. The manner is Figma's right panel crossed with Raindrop's
menus: small exact controls in ruled groups, not a settings form.

- **The preview has the room.** One raised surface, the framed picture in
  the middle at the largest size that fits. What is drawn there is what
  is exported, by the same code at a different size.
- **Backdrops.** Six quiet swatches (paper, linen, stone, sage, clay,
  sky), each with a night version under *Tone*. Then the covers: one in
  the picture's own colours and one in each theme, drawn on the canvas by
  the same arithmetic as everywhere else, with the caption in the cover's
  own ink. Then the picture itself out of focus, nothing at all (the PNG
  stays see-through), a colour of one's own, or a picture of one's own,
  chosen or dropped on the preview.
- **Three measures.** Padding, corners, shadow: a name, a hairline track
  with an ink thumb, and the number in mono. The arrows move them, the
  number can be typed, a double-click on the name puts it back.
- **Shape** is drawn, not described: auto, 16:9, 4:3, 1:1, 9:16 as small
  outlines. The picture is never scaled or cropped; the frame grows.
- **The caption is the person's why**, in the serif italic, exactly as
  written, and only if they switch it on. A block with no why says so
  and offers nothing in its place.
- **Four things to do with it**, at the foot of the panel: export a PNG at
  1x or 2x (Ctrl/⌘S), copy it (Ctrl/⌘C), keep it beside the original as a
  block of its own, or use it as the project's cover, which then leads
  the project's row in the library.
- What was set is remembered for the next picture. Nothing in the studio
  changes the block itself.

A recording's poster can be framed the same way (*Frame the poster*).

## Films, crops and a voice

The original app's film tools, the ones a designer reaches for most,
brought back (`src/renderer/views/film.tsx`, `views/crop.tsx`, `voice.tsx`;
the rules in `src/core/film.ts`, `crop.ts`, `voice.ts`). Nothing in them
changes what was kept: a cut and a crop are remembered beside the
original and can always be taken off.

- **A film is cut on its filmstrip.** A dozen frames under the film, an
  ink handle at each end; what is cut off is paper over the frames, what
  is kept has an ink edge. Drag a handle, or Tab to it and nudge it with
  the arrows (a tenth of a second; a second with Shift; Home and End go to
  the ends). The film plays round inside the cut. Times are in mono under
  the strip: where it starts, how long, where it ends.
- **Three ways out, as ruled rows**: MP4 (plays anywhere), WebM (smaller,
  for the web), GIF (loops where a film can't go). The window draws each
  frame and encodes it itself; the GIF encoder is Ghast's own. A row the
  computer can't make is said in a sentence, not offered. A hairline fills
  under the row while it works.
- **A crop is drawn on the picture.** The whole original, the kept part
  lit and the rest under paper, thirds as faint lines, eight square
  handles. Arrows move it (Shift for ten), Alt and the arrows change its
  size, Enter keeps it, Escape leaves it. The size is in mono. *Take the
  crop off* puts the whole picture back, and Undo puts the crop back.
- **A why can be said.** On the island's card, hold Alt (⌥ on a Mac), or
  the small microphone, and speak; let go to keep it. While it listens the
  card shows the recording dot, the voice as it comes, and the time. It is
  kept as the person's voice, a waveform on the block's page under the
  why. A tap does nothing; a minute is the most.
- **What a model heard is not the why.** Only with a key that can listen
  (Gemini) is a voice written out, and then it is shown under *Heard*, in
  the sans, as the model's. It is never put into the why, which stays what
  the person typed.

On the map, every change (a capture moved, a group added, renamed, moved
or removed, a note, an offer taken or dismissed) joins the same history
as the grids: Ctrl/⌘Z takes it back, Ctrl/⌘ Shift Z does it again. Delete
deletes the selected captures, or the one the keyboard is on. *Ask* in the
floating bar steers the map by a question with Ask's own matcher: what
answers stays lit, what only sits near it is half there, the rest steps
back. The question stays in the person's words, in the serif, over one
line of counts; *Gather as a group* puts the answers in a group named for
the question, carrying it as its note.

## Settings

![Settings](settings.png)

Settings is a page, not a dialog (`src/renderer/views/sheets.tsx`,
`settings.css`). The manner is Sublime's: calm, one column, nothing boxed.

- **Sections on the left, rows on the right.** Documenting, Capturing,
  Appearance, Intelligence, Archive, Account, About. The list follows the
  page as it scrolls, and a click goes there.
- **One thing to a row.** Its name and what it means on the left, its
  control on the right, a hairline under it. The three ways of documenting
  are rows with a mark on the one in use, as in the first run.
- **Kept as it is changed.** No Save, no Cancel. The top bar says so once.
- **It says where things stand.** Not signed in: *everything is on this
  computer, and nowhere else*. Signed in: that a private copy is kept in
  the account, that only the account can read it, how it stands, and a
  switch to stop. Where the archive is, and how much is in it. Which
  version.
- Signing in, and a project's sources, are still sheets: short, with an
  end. Signing in can open over Settings and close back onto it. A sheet
  leaves the way it came: it fades and settles for a moment, however it
  was closed.
- **Signing in asks for what a newcomer has**: a name, a handle, an email,
  a password. Which service it is sits under a quiet *Advanced*, and opens
  by itself only when there is no service, or the address is what failed.
- **What can't work here is said, not offered.** Where the app in front
  can't be known (Linux on Wayland, or with no `xprop` or `xdotool`), the
  first run and Settings say why in a sentence, show Quiet and Remind as
  unavailable, and say what still works. A key's row says how it is kept.

## The window's edge

Every page has one 64px bar across the top, and the window is dragged by
it (`src/renderer/chrome.css`, `src/main/main.ts`).

- **macOS** keeps its traffic lights, set into the left of the bar and
  centred in it. In full screen they are gone and the bar takes the space
  back. Settings is in the app menu on ⌘, and undo, redo and select all go
  through the Edit menu to the page, where they mean blocks outside a
  field and text inside one.
- **Windows and Linux** draw their caption buttons over the right of the
  bar, as tall as the bar. The page reads how wide they are and keeps
  clear by exactly that. They take the colour of the paper, and of the
  paper under a scrim when a sheet is up, so there is never a pale box in
  the corner.
- **A small window** keeps everything in the bar: the search gives way
  first, then the pill that opens the palette, then the pills tighten. The
  bars at the foot (selection, the map's tools, Ask) move clear of the
  dock rather than across it.

## What the keyboard and the eye are owed

- **One ring.** The deep green, on whatever the keyboard is on, following
  its shape. Nothing for the pointer. A block reached by Tab shows the
  same green ring the arrows leave, and Enter opens it.
- **A layer takes the keyboard and gives it back.** A sheet, a page over
  the window, a popover or a menu takes focus when it opens, keeps Tab
  inside, closes alone on Escape (the one on top, not everything), and
  hands focus back to what opened it (`src/renderer/dialog.ts`). In a
  menu or popover the arrows walk the rows.
- **Everything that can be clicked can be reached and has a name.** On the
  map that includes every capture: after the groups' names Tab walks them
  group by group, the map moves to the one it is on, Enter opens it,
  Space selects it.
- **Text meets WCAG AA** in both themes: 4.5:1, or 3:1 at display sizes.
  Quiet text is the lightest that still does. Red for deleting is a deeper
  red than the recording dot for the same reason.
- **Still when asked.** With reduced motion nothing travels or scrolls
  smoothly, fades are quick, and nothing waits on an animation to be seen. With
  more contrast asked for, hairlines and quiet text come up.
- `scripts/audit.cjs` walks the app and fails on any of these.

## When it is handled roughly

Found by using the app the way an impatient person would. Each is held
by a test (`test/hostile.test.ts`, and the "handled roughly" step in
`test/e2e.cjs`).

- **Any length of words stays in its place.** A title, a note, a room's
  name or a question of any length wraps inside its card, broken wherever
  it must be, or is cut to a few lines with the whole of it one click
  away. Nothing runs off the page or makes it scroll sideways.
- **A name is refused in words, where it is typed.** A project can't start
  with @ (that is where the rooms are kept) or be a word every object
  answers to. The first run, the switcher and the project's sheet say so
  beside the field or in the toast; the palette simply doesn't offer it.
  A name already taken is said to be taken.
- **Words that are no address are not kept as a link.** The field keeps
  what was typed and the toast says a note will take plain words.
- **What is on screen follows what happened to it.** A project renamed
  while open keeps its page; one deleted while open lands in the library;
  a sheet about a room goes with the room.
- **Capture mode opens once**, however often it is asked for. Backed out
  of from the window, the window comes back: it had only stepped aside.
- **A recording is not interrupted.** While one runs the island is its
  stop button: no card, toast or nudge takes its place, and asking for a
  capture ends the recording and keeps the film.
- **Words typed are kept.** A why half-written in the island when the next
  capture arrives stays with the capture it was about. Escape is how to
  say it isn't wanted.
- **Nothing public is left behind.** Closing a public room takes its page
  down first, and says so in the question; if that can't be done, the room
  stays.
- **If drawing the window fails, the window says so**: the sleeping ghost,
  one plain sentence, what went wrong in mono, and one button that opens
  it again. Never a blank window.

## Rewards, gently

![Your own page](profile.png)

Ghast is meant to be a place people come back to because they like being
there: a safe haven, a garden. So what it gives back is small, kept, and
can never be lost. The rules are in `src/core/rewards.ts` and
`src/core/avatar.ts`; the page is `src/renderer/views/profile.tsx`, and the
same profile is the web page at `/:handle` (`service/src/pages.ts`).

**What is never built here.** A streak that can break. A leaderboard, or
any figure set beside someone else's. A count of followers on a page. A row
of locked, greyed-out things still to earn. A notification, a badge on the
dock or a toast that exists to pull someone back. A sentence written for
the person: every word in italics is still theirs.

- **A page of one's own.** A ghost, a name and handle, a line in the
  person's own words (the serif italic, because they wrote it), where they
  are from and one link in mono, then the plain facts as a ruled row: blocks
  kept, whys written, rooms open, since when. Tabs under it: Rooms, Kept
  (what was kept from other people), and on one's own page Following and
  Followers, which nobody else is shown. It is reached from the me menu,
  the palette and People, and it is there with no account: the facts and
  the shelf are on this computer.
- **The ghost is the handle's.** Drawn from the handle and nothing else:
  one of twelve tints made only of the brand's colours (paper, ink, the
  rail, the two greens, the studio's quiet swatches), how the eyes are
  (open, to one side, smiling, a wink; never asleep), and one small mark
  cut out of the body like the eyes (a cheek dot, freckles, a star, a brow,
  a ring, a stitch), never where it would read as a mouth. The same handle
  draws the same ghost everywhere. Its colours are its own, so it is the
  same by day and by night.
- **It grows, quietly.** As the archive grows the ghost gets ground to
  stand on, then a seedling, a second, a taller stem, a flower, and a few
  lights in the air (at 1, 10, 50, 150, 400 and 1,000 blocks). Nothing says
  so and nothing is announced; it only ever grows.
- **What a page says about the archive is chosen.** Until its owner
  switches it on in *Edit profile*, a public page counts only what the
  public rooms themselves show, and says so in its labels (*Public blocks*,
  *With a why*). The facts and the keepsakes are two switches, both off, and
  each is for one account.
- **Keepsakes are firsts.** The first why, the first room opened, the first
  turning point, the first project told, the first room to hold blocks of
  two projects, the first year. Each is one small drawn object (ink
  hairlines on a 48 box and one touch of the highlighter:
  `src/core/keepsakeart.ts`) with its date and the block it came from; a
  click opens that block. A keepsake does not exist until it happens, and
  then it stays, whatever becomes of the block. With none there is no
  shelf. The shelf is the owner's alone unless they switch it on; shown, it
  carries the block's title and never its project.
- **A keepsake arrives without a sound.** No toast, no sparkle. The me
  menu's *Your page* row says *New on the shelf* until the page has been
  opened once.
- **Weeks tended** is how many weeks anything was kept in. It is a count,
  not a run: a month away changes nothing, it only ever goes up, and it is
  shown to nobody else.
- **Seasons.** When a month ends, and when a year does, the Library has a
  letter (Library, Seasons): the season's figures in one plain sentence,
  then the person's own whys, word for word in the serif, beside the
  pictures they were written on, turning points marked with the
  highlighter. Ghast's own words in it are counts and dates. No model is
  used and nothing is sent. *Frame for sharing* draws the letter as one page
  and opens it in the export studio, where it is exported or copied like
  any picture. The month still running has no letter, and none is ever sent
  to anyone.
- **A year ago today.** One card at the head of the look-back, for whoever
  comes to look: what was kept on this day a year ago (or two, or three),
  and a month ago while the archive is younger than a year. It has a way to
  put it away, and put away it stays away. It is not counted in the dock
  and is never a notification.
- **Connected, said once.** When someone connects one of your public
  blocks into a public room of their own, People says so the next time it
  is opened: who, which block, into which room, and a line in their words
  (the serif) if they wrote one on it. It is said once and there is no
  count, there or anywhere.

![A season's letter](letter.png)

## References

Patterns studied, not copied. No assets, text or code from these are used.

- Are.na: the content is the design; hairlines, a strict grid of real
  blocks, honest small type.
- Sublime: warm editorial restraint, real images at true aspect ratio, a
  calm serif and sans pairing.
- Figma: flat colour in big blocks, big tight type, the real product shown
  large, a clear grid.
- Luma (v5, kept only in part): a cover for everything, its colour drawn
  from its pictures.

- Phantom (via Mobbin): the position, a ghost as the whole brand, restraint.
- Ramp (via Mobbin): warm neutrals, near-black, hairline rules, figures set
  plainly, one bright accent kept for the main action.
- Duolingo (via Mobbin): a character with moods, one question at a time, a
  small celebration at the end.
- Raindrop and Dia: a command palette as the fast way to everything. Worked
  from what is publicly known of them; their sites were not studied for this.
- Dia, The Browser Company: an onboarding that is unhurried, full-window and
  done by doing. Worked from what is publicly known of it; Mobbin had no
  flows for it when this was built.
- A trading app's profile page, shown by the owner: an avatar, a name and
  handle, a row of facts, tabs. Only that arrangement was taken. Its
  figures (followers, rank, returns) are exactly what this page leaves out.

Green rather than Phantom's lavender or Ramp's yellow: the garden is the
signature, and every other colour belongs to someone's work. A note on the name:
"Ghast" is also a creature in Minecraft. This ghost is its own drawing, but
check the name before shipping commercially.

## On a phone
Read `docs/MOBILE-REFERENCE.md` before changing the phone layout: patterns from the owner's recordings of the Figma and Bluesky mobile apps (bottom bar, drawer, lists, sheets, settings), each with Ghast's own version, and eight rules for Ghast on a phone.

## What Ghast is
Read `docs/POSITIONING.md` first: standards for one person (consistency, documented workflow, publishing, context for agents), the four jobs, and how they show up in the site and the app.

## The owner's taste
Read `docs/TASTE.md` before any design change. Its Picks section is decided: library tiles as a cover of the latest captures, the floating dock and tabs, flat captures with a hairline and no shadow, quiet motion (fades, edge darkens on hover, crossfade between views; no springs, lifts or slides on content). Where this guide says otherwise, TASTE.md wins.

## Lines
The owner dislikes visible lines: no underlined links, no rules between rows or sections, no hairline boxes. Separate with space and type. See TASTE.md; it wins over anything here that says hairlines.
