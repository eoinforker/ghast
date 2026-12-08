# The owner's taste: UI, UX and motion

Every agent reads this before touching design. It is the owner's judgement, gathered from what they said and chose (December 2026). Where a line says **(draft)**, the owner hasn't confirmed it yet. The **Picks** section records each either-or choice and the reason given.

## The north star
"We want to be so friendly to new users, advanced users and everyone that it feels almost insulting not to use this app. The greatest UX possible, incredibly consistent, clean and lovely."

What that means in practice, for every screen and flow:
- **New people:** they understand what Ghast is for in five seconds and keep their first capture with a why in under thirty, with nothing to read first. Every empty screen shows what to do next in one line, with one button. The example project is there to open, never in the way. No account needed to start. Words are plain; nothing assumes they know a term.
- **Advanced people:** everything has a keyboard path (the palette reaches every action and place), lists can be filtered and searched by why, many things can be selected and acted on at once, everything can be undone, and their agents read their standards. Speed is a feature: nothing waits on an animation, opening a block stays under a quarter of a second.
- **Everyone:** the same thing always looks and behaves the same way everywhere (one button style, one menu, one sheet, one toast, one empty state, one way to share, one motion system). Clean: one idea per screen, nothing decorative. Lovely: real work shown well, the right word, a small moment of character. Accessible: AA contrast, keyboard and screen reader, reduced motion, large text.
- **The test before anything ships:** would a new person get it without help, would an expert find it fast, and is it the same as everything next to it? If any answer is no, it isn't done.

## The bar
"If it's not beautiful or elegant or fun, then designers will hate it." Every screen and every interaction has to pass all three before it ships:
- **Beautiful:** would a designer screenshot it and send it to a friend?
- **Elegant:** is there nothing to take away? One idea, one action, no clutter.
- **Fun:** is there a moment of wit or surprise? Fun comes from character, words and small discoveries, not from bouncing: the ghost, the file-name chip, "Ghast is a., b., c. +", a reason typed back to you, the right word at the right time. Motion stays quiet (see the picks); delight lives in what you find, not in things flying around.
If a screen is merely correct, it isn't done.

## Loves
- **Sublime:** calm, one idea per screen, a real object under huge tight type, the soft grey button, a serif for the argument, small living details (a creature, a file-name chip), real content scattered around a small heading.
- **Are.na:** content is the interface; almost no chrome; plain type; hairlines; dark by default with a theme picker; a definition with a blank to fill; live, checkable numbers; a quiet column for the serious parts.
- **Figma:** flat, confident colour; big tight headlines; the real product shown large and crisp; playful but grown-up.
- **Bluesky:** communal and friendly, never scary; real interface fragments rather than whole screenshots; labelled bottom bar on a phone; inline banners with a close X.
- **every.to:** editorial; reads like a publication designers want to read.
- **Raindrop (some elements only):** accordions that swap the picture; the "there's more" grid; plain two-up blurbs.
- Maturity like Phantom, sophistication like Ramp, a little playfulness like Duolingo now and then.

## Hates
- **Keyboard-shortcut badges on show,** like a "⌘K" or "Ctrl K" chip inside the search field: it reads as AI-generated. Shortcuts still work; they are listed in the palette, menus and the keyboard sheet, not stamped on the interface.
- **Instrument Serif and similar tall, condensed display serifs** for statements: the owner calls it a "god awful gen AI typeface". Use a serif that reads like a well-made book or publication.
- **Numbered section labels** ("01 Principles", "02 Palette", 01/02/03 anywhere): a generated-design tell. Name sections with plain words only.
- **Fake product screenshots made for the site** (invented UI, made-up example screens, mock dashboards): they read as AI filler. Show the real app or real work, or nothing.
- **Generated-sounding copy:** the "X, kept." / "Not X. Y." cadence, triads, "lately on", label-and-count lines like "Said in 6 reasons". Write like a person: short, specific, plain.
- **Lines everywhere.** Underlined links, rules between every row, hairlines boxing sections, divider after divider. "Arena's lack of corny lines everywhere on details is great; I kinda hate the underlined or obvious line separation look."
- Anything that looks AI-generated: mesh/aurora gradients, glow, glass as a house style, gradient text, tilt-to-pointer, confetti, eyebrow labels over every section, rows of three icon cards, purple-blue palettes, generic slogans. "Any hint of AI gen makes me feel icky."
- Childish or cutesy; mascots everywhere; scary or eerie imagery.
- Boards and mock-ups that look thin next to the real thing; anything that reads as unfinished (flat colour tiles, solid black slabs).
- Bland: removing flair in the name of restraint. It must stay creative.
- Long-winded copy; anything that is not succinct.

## UI rules that follow (draft)
- The work is the loudest thing on screen; chrome is quiet, labelled and few.
- Every list or grid shows real things at their real shapes.
- Empty means "what to do next", in one line, never a blank tile.
- One accent (malachite green), flat; greys for the quiet voice.
- **Separate with space and type, not lines.** No rules between list rows, sections or footer columns; no boxes around groups. A line is allowed only where nothing else can do the job (for example the edge of a white picture on a white page), and then it is barely there.
- **No underlined links.** Links are set apart by colour or weight; an underline may appear on hover only, if at all.
- Captures: no outline at rest when the picture has its own edge; a white or text block gets the faintest edge so it doesn't dissolve. On hover the edge darkens (pick 5).
- Every icon in navigation has a word under or beside it.

## Motion (draft)
- Motion answers the person: scroll, hover, typing, dropping. Nothing moves on its own except one small living detail.
- Quiet: fades and colour changes, short (about 150-250ms), never bouncy, never travelling across the screen (decided in the picks).
- No parallax for its own sake, no infinite loops except one slow marquee, no shimmer.
- Everything still and readable with reduced motion on.

## Picks
(Recorded as the owner chooses. Each line: the pick, the option chosen, and the reason in their words.)

Round 1 (8 Dec 2026), from `site/lab/picks.html`:
1. **Library tiles: A.** A project's tile is a cover made of its latest four captures at their real shapes; an empty project is a quiet dashed tile that says what to do.
2. **Navigation: A.** Keep the floating dock and the tabs; no sidebar.
3. **Captures: B.** Flat: a hairline, no shadow, no mat (Are.na). Shadow is only for things that float (menus, sheets, the dock).
4. **A capture arriving: B.** It quietly fades in. No drop, no spring.
5. **Hovering a capture: B.** Only its edge darkens. No lift, no lean.
6. **Changing view: B.** A quick crossfade in place. No sliding.

What the motion picks add up to: **motion is quiet**. Fades and colour changes, short, never bouncy or travelling. Springs and lifts are off the table for content; at most a menu or sheet may ease in.
