# The reset: a design language that looks made by people

The owner, 9 December 2026: "We need more character… I'm also curious why our UI doesn't look closer to Sublime or Are.na? A lot of it feels copy paste gen AI rn."

This file is the answer. It is short on purpose. Where it disagrees with BRAND.md, APP-COOKBOOK.md or MOTION.md, this file wins until the owner says otherwise. TASTE.md still wins over everything.

## Why ours reads as generic

Ghast was compared with Are.na and Sublime screen for screen, on desktop and phone, in light and dark (live web app, 9 December 2026). The problem is not one big mistake. Lots of small defaults add up, and each one is what a generator reaches for first:

1. **Every item is a rounded card with a coloured type label.** "Note" in ochre on a tinted card, "Decision" on a saturated green slab. On Are.na a text block is just text in the grid. Sublime sets a quote in serif and gives it no label.
2. **Decisions are the loudest thing on screen.** Green slabs cut off mid-sentence outshout the posters. On both references, the only colour comes from the work.
3. **Too many views.** A project has eight tabs (Blocks, Timeline, Evolution, Decisions, Standards, Themes, Look back, Tell), and the library has seven more. Are.na has two views; Sublime has three tabs.
4. **Chrome competes with content.** Eleven controls sit above the first capture on desktop, and three floating layers sit over the work (the dock, the Getting started panel, the green add). On a phone, a floating capsule bar with a shadow covers the grid.
5. **Pills everywhere.** Tabs, chips ("Posters 9 · Shape 8 · Colour 7 · 3 more"), the search field, the segmented controls, the bar, the add button and the "Frame for sharing" button are all pills.
6. **One face for everything, and it is Geist,** the default face of AI products.
7. **Uniform corners and soft shadows.** The same 8 to 10px radius on cards, menus, fields, panels and tiles. That evenness is a tell in itself.
8. **Helper sentences.** "Your archive, in this browser." "A note, in your words." "Every capture that holds red in titles and whys." Settings explains itself in paragraphs. The add menu ends with a paragraph about recording the screen.
9. **System sentences instead of labels.** View choices such as "Your whys under each block" and "Automatic captures too", and a "Ctrl ," badge in the account menu (TASTE.md bans shortcut badges).
10. **A cover collage on every project** fights the title for the top of the page and takes a third of a phone screen.
11. **Empty-state boxes.** The empty library is a grey panel of white rounded icon tiles, close to Sublime's one for one, so it reads as copied rather than ours.
12. **Too many ways to do small things.** Search on a phone is a command palette with six sections. Share opens twenty colour swatches before anything is shared. A toast is a full-width slab with no Undo.

What the references do instead: **Are.na** makes the content the interface. It uses a plain grid, tiny grey type, square blocks, text set as text, almost no chrome, and metadata only when you ask. **Sublime** leaves generous space, shows things at their natural ratio, uses a serif for people's words, keeps the interface nearly invisible, and saves its personality for a few small moments.

## The rules

### Grid and cards
- **Nothing is a card.** A capture is its picture at its natural ratio, with nothing around it.
- **No type labels.** The kind of thing is shown by how it is set, never by a word on it:
  - a picture is a picture;
  - a note is set in the UI face as a paragraph;
  - a decision is set larger in Source Serif upright, with a grey caption under it ("Decided, 20 March").
- **Text is set, not boxed.** There is no fill or tint behind text, and no fade-out mask. Text is clamped at a whole line.
- **Square corners on everything in the grid.** The only radii left are:
  - the round add button and toast pill;
  - a 14px top edge on a sheet;
  - 6px on a field.
- **Hairlines only where a picture needs an edge.** A pale picture on pale paper gets a 1px line at 8% ink. Nothing else gets one. On hover, the picture's edge darkens (pick 5).
- **Under a capture:** its why in Source Serif italic (at most three lines), then its title in small grey. Dates, sources and connections appear on the capture's own page or on hover.
- **Masonry at natural ratio:** five columns at 1440 and two on a phone. Gaps are 36px on desktop and 16px on a phone, so space separates things.
- **No cover collage on a project page.** Covers belong in the library list only, where they stand for the project.

### Type
- **UI face: Schibsted Grotesk** (SIL OFL), replacing Geist.
  - It is a newspaper grotesk made by a design studio for a publisher, so it reads as edited rather than generated.
  - Its double-storey a and g are distinctive at 12 to 14px.
  - It sets tighter and warmer than Geist and sits well beside Source Serif 4.
  - Runner-up: **Hanken Grotesk** (OFL), the quietest Söhne-like option, which suits the stricter mockup A.
  - Rejected:
    - Instrument Sans (shares its family with a face the owner hates);
    - Figtree and Onest (friendly to the point of soft);
    - Host Grotesk and Funnel Sans (quirks that tire);
    - Geologica (too technical).
- **Bricolage Grotesque** is for what Ghast says large: a project's name, a page title, the site's headline.
- **Source Serif 4** is for words: a why in italic, a decision and a note's quotation upright.
- **Geist Mono** is kept only for machine data (sizes, hashes, keys). It is rarely on screen.
- **Two sizes do most of the work:** 14px for the interface and 12px for captions. The display sizes are 54px on a phone and 84px on desktop, with nothing in between. That scale contrast is what makes the references feel expensive.

### Chrome budget
- **Desktop, before the first capture:** at most 6 controls, namely the mark with the breadcrumb, three surface words, Search and Add. Everything else lives in ⋯ or the palette.
- **Phone, top row:** at most 2 controls (the breadcrumb and ⋯). The bar at the foot is the rest.
- **Floating layers:** at most one at a time (a sheet, a menu or a toast). There are no permanent floating panels. Getting started becomes a single line at the top of the library that can be closed.
- **No icon-only buttons in the top row,** except ⋯.
- **Shadows** only on what floats (sheets, menus and the toast), and only one shadow.

### Navigation: three surfaces
- **The app has three places:** Library, Search and You. Add is a single action, not a place.
- **Desktop:** the bar is one line at the top, with no dock.
- **Phone:** the bar is flat on the page colour, with three labelled icons and the round add button. It has no capsule, no shadow and no active pill: the active item is in ink and the others are grey.
- **A project has three surfaces:**
  - **Work:** the grid.
  - **Standards:** principles, decisions, palette and type, and dead ends. It absorbs Decisions, Themes and the Memory page.
  - **Timeline:** days, prints and evolution. It absorbs Evolution and Look back.
  - Asking (Tell) lives in Search.
- **The library has one list,** its projects. Everything is reached through Search; Rooms and People are reached through You.
- **View options** are two pairs of words (Grid / List, Newest / Oldest), never a popover of radio groups.

### System pieces
- **Top bar (desktop):** the mark, "Library / Glasshouse", then the three surface words in the centre, then Search and Add. Words, not pills: the current one is in ink and the others are grey.
- **Phone bar:** as above. Its labels are Library, Search and You.
- **Sheets:** each sheet does one job.
  - **The add sheet** is the thing being kept, one line of why with a blinking malachite caret, "Into Glasshouse" and Keep. There is no menu of ways to add. Files, a link and the camera are reached by dropping, pasting or the + menu on desktop.
  - **Share:** one row (Copy link) and the phone's share targets. Framing a picture is a separate tool, reached from ⋯.
- **Menus:** short, grouped and in words, with no shortcut badges.
- **Toast:** a small ink pill that says what happened and offers Undo ("Kept in Glasshouse · Undo"). It never covers the bar.
- **Search:** on a phone, a field and the grid of results. Recent projects show under the field until you type. Commands stay in the desktop palette.
- **You and Settings:**
  - Your name at the top in Bricolage.
  - Then plain rows: one word on the left and the current value in grey on the right (Theme: Light Dark Auto; Agents: 2 tokens).
  - No paragraphs. Anything that needs explaining gets one grey line, or a link to the docs.
- **Sign-in:** one real capture with its why, "Welcome back.", two fields and one filled button. "Create an account" is a text link, not a tab.
- **Empty states:** one line, one action and the ghost (below). Never a panel of tiles.

### Copy
- **No helper sentences in the interface.** If a screen needs a sentence to be understood, fix the screen.
- **Labels are one or two words:** Work, Standards, Timeline, Keep, Undo, Theme, Agents.
- Placeholders are a single word ("Why", "Search"). The one exception is the why field's "Why this?".
- Facts are words in grey, never chips with counts ("41 kept · since 2 March").
- TASTE.md's ban on generated cadence stands.

### Colour
- **Ink on paper.** In light: paper `#fbfbf9`, ink `#141413`, one grey `#8a8983` for quiet text. Dark mirrors it.
- **Colour comes only from the work.** Decisions, notes, chips and covers have no fill.
- **Malachite is reduced to signals:**
  - the caret in the why field;
  - a switch that is on;
  - selection;
  - focus;
  - "Undo" in the toast.
- **Add is ink.**

### Where character lives
- **The mascot carries the personality** so the interface doesn't have to. It is the single-line ghost: one continuous pen stroke with two dots of ink for eyes. The solid ghost stays as the logo and app icon.
- **Where it appears** (never more than one per screen):
  - the empty library and empty project;
  - the loading frame;
  - a first capture, once;
  - sign-in on the web;
  - the 404 and offline pages;
  - the foot of You.
- **Where it never appears:** on cards, buttons, menus, toasts or the bar.
- **Its one motion:** it draws itself (stroke-dashoffset over 600ms, linear), its eyes arrive as dots, and nothing loops. Under reduced motion it appears finished.
- **The rest of the character is words:** the right word at the right time (MOTION.md 5.4) and a why typed back to you (5.3).

## Mockups and choices

The proposal (screenshots, side-by-side sheets, mockups, mascot sheets, a video and the hero concepts) was built outside the repository. The owner picks from it.

- **App mockups:**
  - **A, "Are.na-plain":** the strictest.
  - **B, "Sublime-warm":** warm.
  - **C, "Ghast":** recommended, and the one these rules describe. It keeps Are.na's square, unlabelled, content-first grid and Sublime's natural ratios, serif whys and big display name, and adds the three standards from the person's whys at the top of the project.
- **Mascot:**
  - **Recommended: single line.** It is the only direction whose motion means something, because drawing is what a person does when they write a why.
  - **Sheet of paper:** ties the ghost to notes, but is fussier at small sizes.
  - **The mark:** stays as the logo; as a mascot it reads cold and close to a game sprite.
- **Site hero:**
  - **Recommended: "the act itself".** One striking capture lands, and its why types in beside it and settles into ink, under the headline. The sub-line "your reasons add up to your own standards" stays.
  - **"Reasons adding up"** becomes the next section.
  - **If only the object changes,** use the scrapbook of clippings: a book of kept references says "keep" where the teapot says nothing. It is CC0 from The Met (object 591861).
