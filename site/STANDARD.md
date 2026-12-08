# The standard: Sublime's home page, frame by frame

The owner's brief: "really study every single frame, every single motion, every design element here. We want to be as clean and beautiful, and make people feel energised and decadent and elegant. This is the standard."

This is a study of a 52-second recording of sublime.app scrolled top to bottom, taken at 45 key frames and 30 frames a second. We take the patterns, never the words, pictures or code.

## What the page is made of

There are only four things on the page:

1. **White.** It is pure white, edge to edge, with no tint, no cards on a grey ground and no section bands. Each section is just more white. The page never draws a line.
2. **One black sans headline per section,** set huge and tight (tracking around -0.04em, leading about 0.9), in lower case with a full stop. On a laptop the hero line spans almost the whole width and is cropped by the window edge on both sides. The crop is deliberate: the type is bigger than the screen.
3. **Real objects with their own shadows,** cut out of their backgrounds. A moss stone sculpture, a monarch butterfly, a cloud sculpture, a dove, people photographed for a poster. None of them sit in a box. Each casts a soft shadow on the white, so it feels like a thing on a table rather than a picture in a frame.
4. **Small grey text,** about 15px, centred, three lines at most, a mid grey (#8a8a8a-ish) with the same tight sans. It always sits under the object, never beside it.

There is nothing else: no icons in circles, no gradients, no badges, no numbers, no rules, no coloured sections. Colour comes only from the objects (a yellow Tarkovsky poster, a red, blue and yellow brand guideline, an orange tile, a green fern).

## Section by section

| # | Section | Layout | What it does |
|---|---|---|---|
| 1 | Hero: a two-line statement | The headline fills the width. A moss stone sits *in front of* the second line, so the letters disappear behind the stone's pillars. A butterfly rests on the last letter. A small file chip ("something.txt") floats at the right. | The type and the object overlap. That depth is the whole hero. |
| 2 | One line of grey | "[product] gives your ideas one place to grow." Three short centred lines under the stone. | Calm after the big bang. |
| 3 | A second object statement | A cloud sculpture with a dove and a second file chip, with a headline about beginning. | It repeats the hero's trick with a new object, so it becomes a rhythm, not a one-off. |
| 4 | Manifesto | A serif paragraph set large and centred, then a soft button, then a grey tagline. | The only serif on the page. It feels written by a person. |
| 5 | "you are a creative human being" | Grey headline on white, alone. | It reveals slowly, see Motion. |
| 6 | "save anything" | Small headline, grey subline, then a **horizontal row of real saved things** at natural sizes: a text note, a web page, a poster, a PDF, a post. Each has a tiny grey label in brackets underneath, "(book)", "(article)". Then a row of five small source icons, one grey line, and a "try now" pill. | It shows the product without drawing a UI. The cards *are* the content. |
| 7 | "save one idea, discover 100 more" | A reference card in the middle with scattered related cards around it: a TV still, a circular cut-out of an astronaut on a lemon gradient, a page of text, a newspaper scan. Tiny blue "related" labels. | Scattered, not gridded. Things are at slight offsets and different sizes. |
| 8 | "find the thing, however you remember it" | A single poster, and a search field laid *across* it with a frosted blur behind the field. The query types itself, a character every ~100ms. Halfway through, the query is cleared and retyped, and the poster crossfades to a different one that matches. | The best moment on the page. Search is shown by doing it. |
| 9 | "create with what you save" | A ring of cards and sticky notes around a centre. | |
| 10 | "your public library" | Fanned stacks of cards with a title and a count in brackets, "My Canon (27)". | Collections as physical piles. |
| 11 | Love | Short video cards and face cut-outs. | Real people. |
| 12 | Closing stanza | Four short grey verses, centred and left ragged, read like a poem. The last line names the product. A real UI screenshot (a social feed) slides up behind the stanza, cropped and faded at the edges. | The only "screen" on the page, and it is a real one. |
| 13 | Final call | A big soft pill button. On hover, a sky photograph fills the pill from inside. Then one grey line. | The hover is the reward. |
| 14 | Footer | A big rounded light-grey panel with plain links. A small round mute button stays fixed bottom right the whole time (the page has sound). | |

## Motion, measured

- **Nothing moves until you scroll.** The hero is still on arrival, apart from the butterfly, which shifts a little (wings) every few seconds. No intro animation and no stagger cascade.
- **Text reveals with opacity only, slowly.** The grey "human being" line fades from about 0 to 1 over **about 1.6s** with an ease-out, starting once it is well inside the viewport. It doesn't slide or blur.
- **The sublines fade a beat after the headline,** about 200–300ms later, also opacity only.
- **The card row drifts.** In the "save anything" row the cards move horizontally by about 40–60px over 3 seconds, tied to scroll (parallax), not on a timer. Different cards move at slightly different rates, so the row breathes.
- **Related cards settle.** In "save one idea" the circular cut-out turns slowly and the scattered cards shift a few pixels as you scroll. They sit at different depths.
- **Typing is real typing.** The query is typed at about 8–10 characters a second with a blinking caret. When the query changes, the old poster fades to white over ~400ms, then the new poster fades in. It is a crossfade through white, not a slide.
- **The frosted field.** The search field has a backdrop blur, so the poster shows through it softly. It is the only blur on the page.
- **Hover on the final pill:** a photo fills the pill, with the label staying legible. Roughly 300ms.
- **No springs, no bounces, no scale-ups.** Everything is opacity plus a little scroll-linked translate. This matches TASTE.md's "motion is quiet".

## Why it feels decadent

- **Scale contrast.** Huge black type next to tiny grey type, with nothing in between. The middle sizes are missing, and that's what makes it feel expensive.
- **Space.** Each section takes most of a screen for one idea. They are not afraid of white.
- **Real, beautiful objects** that you'd want to own: sculpture, posters, a butterfly. Nothing is a screenshot of a dashboard.
- **Depth without chrome.** Objects overlap type, and shadows sit on white. There is no border anywhere.
- **Human copy.** Lower case, short, a bit cheeky ("wtf is a knowledge worker?"). One idea per line.
- **One surprise per section.** The stone in front of the letters, typing search, the sky in the button.

## What Ghast takes, and how it differs

We take the patterns:

- pure white and no lines;
- a huge, tight lower-case headline with real cut-out objects overlapping it;
- tiny grey sublines;
- real content at natural sizes;
- one interaction shown live per section;
- slow opacity reveals;
- scroll-linked drift;
- a photo-fill hover on the final call;
- a rounded footer panel.

These are ours:

- **Our objects are public-domain works** (AIC, The Met, Commons), credited in site/public/photos/CREDITS.md. They are cut out where possible: sculpture, ceramics, botanical plates, type specimens and posters.
- **Our live interaction is the why.** A capture arrives, and its line of why types in and settles from grey to ink ("the ink settling", MOTION.md 5.5).
- **Our search demo searches by reason.** "the blue I used because it felt calm" finds the right capture.
- **Bricolage Grotesque** for the headline, **Source Serif 4** only for the manifesto and a person's words, and **Geist** for the small grey text.
- **No sound and no mute pill.**

## Second recording: Pond (butterfly.so) and RISD, as used

This is an 86-second recording by the owner, cut into 104 key frames.

### Pond

- **Tiles answer the pointer with colour.** Each of the four tiles is a pale line drawing at rest. On hover the whole tile floods with one colour (lilac, yellow or chartreuse), and the drawing's fills pick up that colour too. It's colour, not lift: no shadow and no scale.
- **A tile opens a full sheet.** The sheet comes in over the page with a coloured ground per topic: pale green for Install, near-black for Screenshots, warm yellow for Engineering, cool grey for Design. A round chartreuse close button sits top left, and the page behind stays dark at the edge. Each topic owns a colour, which makes it feel like a world.
- **The headline letters get highlighted.** Small coloured blocks sit behind single letters and change every second or so, like someone picking at the words. It's energising, but it's the busiest thing in the recording.
- **Inside the sheets:**
  - italic serif headings with plain sans text in two columns;
  - isometric line drawings that fill with the sheet colour;
  - a real screenshot shown big on the dark sheet;
  - a single solid black button, "Github".

### RISD

- **The hero collage.** Real photos (a building, a hand catching an object against sky, an architecture model, a sculpture) enter and leave around a large blue serif statement as you scroll. Each moves at its own rate and they overlap the type. A small "Pause motion" control sits beside the moving gallery.
- **The menu and search take over in brand blue.** Opening them fades a blue wash over the page, about 300ms, until it's solid blue, then the links appear in white columns. Search arrives as a blue band at the top with one large field.
- **The page title rests on its photo.** The serif title sits right on top of a full-width photograph.
- **Video cards tint blue on hover,** with the title turning white.
- **A seal is fixed bottom right.** It's a round mark that stays put while the page scrolls.
- **Stories are listed plainly:** a photo with a caps link and two lines of grey.

### What Ghast takes

1. **Colour as the hover answer, for both the site and the app.** In a section of choices (rooms, or the four jobs), a tile at rest is quiet. On hover it floods with that job's own colour over 200ms (`--t-gentle`), with no lift. This fits pick 5B: the hover changes the surface, never the position.
2. **Each topic gets a colour world.** For example, keep could be pale moss, standards ink, publish warm yellow and agents cool grey. Opening a topic brings up a sheet in its colour, with a round close button. On the site these are the "what it does" sheets. In the app, the capture detail could take the dominant colour of its own picture as a faint ground.
3. **One headline word marked by a block, once.** A coloured block settles behind the word that matters ("why", "reasons") a beat after the headline appears, and then stays. It never flickers, because motion is quiet.
4. **A scroll collage around the statement**, built from our public-domain works, overlapping the type at different rates, with a "pause motion" control and support for prefers-reduced-motion.
5. **A wash takeover for the menu.** On the phone, the menu fades a solid colour wash over the page, and its links arrive in large type. No lines between the links.
6. We leave out the numbered tile labels, the boxed outlines, the underlined caps links and the cookie banners.
