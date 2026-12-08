# The app cookbook: the reference apps taken apart, and Ghast judged against them

`site/COOKBOOK.md` takes the reference *websites* apart. This page does the
same for the reference *apps*: the screens people live in every day. It
covers Are.na (web and iOS), Sublime (web and iOS), Figma (editor, file
browser, FigJam), Bluesky (web app, and its iOS app where the web was not
available to look at), Raindrop.io (web and desktop), and, for craft in
tools, Linear and Things.

Sources, December 2026: real screens and flows from Mobbin (Figma web and
iOS, Bluesky iOS, Linear web, Things iOS, and mymind, Fabric and Variant as
neighbours of Are.na and Raindrop, which Mobbin does not carry); the
products' own help pages and write-ups (Are.na's help on blocks, channels
and connections; Raindrop's help on views, the reader, multi-select,
search operators and sharing; a Sublime write-up on cards, collections,
connections and search); and what is publicly known of each. Nothing here
copies their text, pictures, fonts, code or colours. The reference screens
were kept outside the repository for side-by-side review.

Each element has: **what it is**, **why it works**, **how it is made** (the
technique, which nobody owns), **Ghast's own version** and **where** (the
Ghast screen it should change, with the file), and a **priority**:

- **P0**: breaks the new system or reads as unfinished; fix before anything else.
- **P1**: the difference between good and as good as the references.
- **P2**: polish and delight; do once P0 and P1 are done.

The system everything is measured against (decided in `site/lab/home.html`):
Bricolage Grotesque for headlines (says things); Instrument Serif for
statements and the person's own words, italic only for a person's own
words; Geist for the interface; Geist Mono only for machine data. One
accent, malachite green, always flat. Greys for the quiet voice. Hairlines,
not boxes. Two radii (about 10px, and fully round). One shadow, only for
what floats. Motion short, springy, tied to the reader, off under reduced
motion. Light and dark.

---

## 0. The verdict first

Ghast today is a careful v6 app with a v6 face. Its *arrangement* is
already close to the references (Are.na's channel and block page,
Sublime's soft chrome, Raindrop's view menu and context menu, a Linear-like
palette and settings). What keeps it from standing next to them:

1. **It is not yet in the new system.** Every headline is still in the old
   book serif ("Ghast Serif", a Newsreader cut), the italic whys too;
   Bricolage Grotesque and Instrument Serif appear nowhere in the app.
   Radii are 3, 4, 6, 7, 8, 9 and 10px side by side. Mono is used for
   words that are not machine data ("Kept as you change them" in Settings,
   project names in the palette). Toggles are ink, not the accent. (P0)
2. **Covers shout and sometimes say nothing.** A project with one dark
   capture gets a black slab in the library; one room view in the desktop
   run showed a yellow cover band with no room name; the project band is the same
   salmon slab in dark mode as in light. Figma's file browser and Are.na's
   channel list both prove that a quiet frame around the real work beats a
   big field of sampled colour. (P0)
3. **Boxes where hairlines belong.** The project's chips row is seven boxed
   buttons in a line; the block page's Connect lives in a box inside a
   column; connections are boxed rows; selection is a heavy ink outline.
   Are.na and Linear do all of this with rules, grey type and one fill.
   (P1)
4. **Menus are long and ragged.** The block context menu has thirteen
   items, two without icons, so the left edge wobbles; Linear and Raindrop
   keep a menu to one screenful with grouped sections, submenus for
   destinations, and a filter field at the top of "Move to". (P1)
5. **The phone is the desktop squeezed.** Tabs clip mid-word with no fade,
   the palette's placeholder is cut off, the add sheet half-leaves the
   screen, the active dock item keeps a green focus ring after a tap.
   Bluesky and Things are built for the thumb first. (P0 for the clipping,
   P1 for the rest)
6. **The first run has a blank green panel.** Half the first screen is an
   empty field of green with the wordmark in a corner. Bluesky and Things
   onboard by showing the real thing being used. (P1)

What is already as good as the references: the timeline (days as headings,
prints, the whys in the person's italic, the zoom from every step to the
whole project); the empty project (a title, three ways in as a ruled list,
then what can be brought in); the settings page's structure; the selection
bar at the foot of the grid; the block page's facts column; the palette's
keyboard footer. These need the new type and radii, not a rethink.

---

## 1. App shell and navigation

### 1.1 One quiet rail, the content does the rest (Are.na, Raindrop, Linear)
- **What.** Are.na's web app has almost no chrome: a thin top bar with the
  logo, search and the person; everything else is the channel. Raindrop and
  Linear use a narrow left sidebar in a slightly darker grey than the page,
  with tiny section headings and no dividers.
- **Why it works.** The person's work is the brightest, largest thing on
  screen. Chrome that is a shade off the page recedes without needing lines.
- **How.** Sidebar or bar on `--fill` (2 to 4% ink over paper), 13px
  interface type, 28 to 32px rows, active row as a slightly darker fill
  with no border; section labels in grey at the same size, sentence case.
- **Ghast.** Keep Sublime's top-left pill rail and bottom dock (already
  ours, and right for a picture-first app), but make the rail a row of
  plain words with a 10px-radius fill under the current one, not a boxed
  segmented control with a raised white card inside. Same for the right
  side: search, shuffle, filter and the overflow are four separate weights
  today; make them one height and one grey. **Where:** `.tabs`, `.search`
  in `src/renderer/styles.css`; `src/renderer/app.tsx`. **P1.**

### 1.2 Bottom bar on phones with the main action in reach (Bluesky iOS, Figma iOS)
- **What.** Bluesky's phone app has five equal icons at the foot and one
  round compose button floating above the bottom right. Figma's phone app
  has four labelled tabs.
- **Why.** Thumbs live at the bottom; labels or very clear icons make the
  bar learnable in a day.
- **How.** A fixed bar with `env(safe-area-inset-bottom)` padding, 44px+
  targets, active item as ink, the rest grey; the floating action in the
  accent with the one shadow.
- **Ghast.** The web app on a phone already has the dock at the foot with
  the green add button in its middle. Remove the focus ring left on the
  tapped item (use `:focus-visible` only), give every item a label (the
  people, inbox and settings icons have none), and let the badge sit on
  the icon's corner, not float. **Where:** `.dock` in
  `src/renderer/chrome.css`, `src/renderer/web.tsx`. **P1.**

### 1.3 Tabs that scroll, never clip (Bluesky profile tabs, Raindrop phone)
- **What.** Bluesky's profile tabs run off the edge and scroll sideways;
  the cut edge is clearly a scroll, not a bug.
- **How.** `overflow-x: auto; scroll-snap-type: x proximity`, the active
  tab scrolled into view on load (`scrollIntoView({inline: 'center'})`),
  and a scroll fade mask at the edge (an allowed linear gradient).
- **Ghast.** On a phone the view tabs read "Everythin" and "D". Make the
  rail scroll, fade its end, and bring the current tab into view.
  **Where:** `.tabs` phone rules, `src/renderer/chrome.css`. **P0.**

### 1.4 Breadcrumb that names the place (Linear, Figma)
- **What.** Linear's header shows the team, then the project, then the
  document; Figma's file browser names the folder.
- **Ghast.** The band says "Ghast / Blocks" on every project, which names
  the app and the tab, not the place. Make it "Library / Umbrella" and drop
  the tab name (the rail already says it). On an empty new project it
  should read "Library / Fresh". **Where:** project band in
  `src/renderer/views/blocks.tsx` and the shared band in
  `src/renderer/cover.tsx`. **P1.**

---

## 2. Library and home

### 2.1 Files as true thumbnails in a frame (Figma file browser)
- **What.** Figma's recents are a grid of 4:3 thumbnails, each on a pale
  grey frame with a hairline, name below, a small file-kind icon and
  "edited ... ago" in grey. View switch (grid or list) and sort top right.
- **Why.** The work is recognisable at a glance; the frame is so quiet you
  forget it; the metadata is short and the same everywhere.
- **How.** CSS grid, `aspect-ratio: 4/3`, `object-fit: contain` on a
  `--fill` mat, name 13px medium, one grey line of facts. No cover colour.
- **Ghast.** The library shelf is right in idea (covers, name under them)
  but the covers are fields of sampled colour: Inbox is a flat sky slab,
  Checkout redesign is a flat black slab because its one capture is dark.
  Make the shelf print-first: up to four latest pictures on the mat; only
  when there are none, a flat theme colour with the project's name set on
  it in Bricolage. Never a colour field larger than the pictures. Name in
  Bricolage 600 at about 20px, the facts in grey Geist. **Where:**
  `src/renderer/views/home.tsx`, `src/core/cover.ts`,
  `src/renderer/cover.tsx`. **P0.**

### 2.2 Today, not a dashboard (Things Today, Figma iOS recents)
- **What.** Things opens on Today: what matters now, a calm list, an
  evening section. Figma's phone app opens on the last file large, then a
  list.
- **Why.** The first screen answers "where was I" without a single number.
- **Ghast.** The library opens on Projects. Add one line above the shelf:
  the project last worked in, its latest print and the last why, as a
  single row you can open ("Back to Checkout redesign"). No counts, no
  greeting. **Where:** `src/renderer/views/home.tsx`. **P2.**

### 2.3 Examples kept apart (Linear's sample workspace, Things' sample project)
- **What.** Things ships one example project inside the real list,
  plainly named; it is deleted like any other.
- **Ghast.** The Examples section with "Remove the examples" is right; the
  word "Example" next to a name is underlined like a link and the dock
  overlaps the example names at the page's end. Make "Example" a grey
  label, not underlined, and give the page room for the dock. **Where:**
  `src/renderer/views/home.tsx`, `occasion.css`. **P1.**

---

## 3. A collection or project page

### 3.1 The channel header: name, a line, the facts, then the work (Are.na)
- **What.** An Are.na channel opens on its title, the owner and
  collaborators, a short description, a privacy word in its own colour,
  and the block count; then the grid starts at once.
- **Why.** You reach the work within one screen; the header is type, not
  a picture.
- **How.** A two-column header (title and description left, facts right)
  divided from the grid by one hairline; the privacy state is the only
  colour.
- **Ghast.** The project band is a 430px-tall slab of sampled colour with
  the name huge on it and four prints on the right; the description and
  chips follow, and the first print appears at the fold. Make the band at
  most 240px on a desk: the name in Bricolage 700 at 64 to 80px with tight
  tracking (-0.04em), the facts and dates on one grey line, the four latest
  prints small on the right on a mat, the colour only as a 10px-radius
  frame behind the prints, or nowhere. The description below in Instrument
  Serif upright (it is a statement; if the person wrote it, italic).
  In dark mode the band must not keep its light-mode salmon. **Where:**
  `src/renderer/cover.tsx`, `cover.css`, `occasion.css`. **P0.**

### 3.2 Facts as a row of words, not buttons (Are.na, Linear project header)
- **What.** Linear's project header lists status, lead, dates and labels
  as small grey words with icons, each clickable, with no boxes.
- **Ghast.** The chips row (three themes, "5 more", "Connect a source",
  "On the project's own line", "Try a direction") is seven boxed buttons
  of the same weight, so nothing leads. Make themes plain coloured dots
  with names, "5 more" a grey word, and move "Connect a source" and
  "Try a direction" into the overflow and the add menu. **Where:**
  `src/renderer/views/blocks.tsx`, `directions.css`. **P1.**

### 3.3 Sections inside a list (Things headings, Bluesky day separators)
- **What.** Things splits a project into headings with a hairline under
  each, the heading in the accent colour, an overflow at its end.
- **Ghast.** The timeline already does this well with days. The blocks
  grid could take the person's own chapters the same way (a heading and a
  hairline, then prints) when chapters exist. **Where:**
  `src/renderer/views/timeline.tsx`, `blocks.tsx`. **P2.**

### 3.4 Rooms show their name (Are.na channel, Raindrop collection)
- **What.** Every collection page in every reference leads with its name.
- **Ghast.** In the desktop look run (`scripts/look.cjs`, shot `12-room`)
  the open room showed a yellow cover band with prints and no visible room
  name above Share; the web app's room (`look-web.cjs`, `14-room`) does show
  the name, the "All rooms" link and the note on the band. Find which state
  drops the name and make it impossible: a room always leads with
  it. The room's name in Bricolage, its note in Instrument Serif, then
  Share. **Where:** room view in
  `src/renderer/views/themes.tsx` / `places.css`. **P0.**

---

## 4. The grid of items

### 4.1 One mat, one baseline (Are.na grid, Figma file browser)
- **What.** Are.na's grid: every block in a square cell, the content
  centred and scaled to fit, the title under it in small grey type, all
  cells the same size so titles share one line. Figma does the same at
  4:3.
- **Why.** Order. Varied content reads calm because the frame is constant.
- **How.** `grid-template-columns: repeat(auto-fill, minmax(220px, 1fr))`,
  a cell with `aspect-ratio`, `object-fit: contain`, captions after it.
- **Ghast.** The rule is already written (every mat 4:3, captions on one
  top), but the decision card in the first cell is taller than the prints
  beside it and starts higher; in rooms the text card is taller again. Hold
  every kind of block to the same box: a decision is a green 4:3 mat with
  its words scaled to fit, a text block a paper 4:3 mat. **Where:**
  `src/renderer/grid.tsx`, `grid.css`. **P0.**

### 4.2 Hover says what you can do (Raindrop, Figma)
- **What.** Raindrop shows a checkbox top left and quick actions top right
  on hover; Figma shows a star.
- **Ghast.** A hovered mat darkens its hairline. Add a small round select
  dot top left and a favourite star top right on hover only, both 24px,
  both keyboard reachable from the cell. **Where:** `grid.tsx`. **P1.**

### 4.3 Selection as a tint, not an outline (Raindrop, Finder, Linear)
- **What.** Raindrop selects with a checked box and a pale accent tint;
  Linear selects rows with a tint and a check.
- **Ghast.** Selected prints get a 2px ink frame and the cursor a green
  frame; on dark pictures the ink frame vanishes and on light ones it
  shouts. Use a 2px accent ring with 2px of paper between ring and mat,
  plus a filled check dot; the keyboard cursor is the same ring dashed or
  thinner. **Where:** `src/renderer/selection.ts`, `grid.css`. **P1.**

### 4.4 The selection bar (Things, Linear, Raindrop)
- **What.** Things' dark floating bar with Move and Delete; Linear's
  bottom bar with the count and actions.
- **Ghast.** Already ours and good: "3 selected", actions, a close. Make
  it the one shadow on ink, 10px radius, and keep at most five actions
  with the rest under "More". **Where:** `grid.tsx`, `chrome.css`. **P2.**

### 4.5 View modes (Raindrop: list, cards, headlines, moodboard)
- **What.** Four densities per collection, remembered per collection.
- **Ghast.** Grid, moodboard and list exist behind one view menu. Add a
  "headlines" density (title and why only, no pictures) for long
  projects, and remember the choice per project. **Where:** view menu in
  `src/renderer/views/blocks.tsx`. **P2.**

---

## 5. An item's own page

### 5.1 The thing on the left, its facts on the right (Are.na block page)
- **What.** Are.na's block view: the content large on the left on the
  page colour; on the right the title, the description, who added it and
  when, a Connect button, and the list of channels it is in.
- **Why.** Looking and knowing are side by side; one action leads.
- **Ghast.** This is already the shape. What to change: the picture has a
  dark frame on two sides (reads as a shadow or a border, and the brand
  forbids dark outlines); the Connect button sits in its own box inside the
  column; connections are boxed rows; the "Frame for sharing" button is a
  full-width ink slab that outweighs the why. Picture on paper with no
  frame, or a hairline only. Title in Bricolage 600 about 32px, the why in
  Instrument Serif italic about 22px, facts as a ruled two-column list (as
  now), Connect as a plain accent text button with an arrow, connections
  as ruled rows (name, count, kind in grey), and the main action a normal
  button. **Where:** `src/renderer/views/blocks.tsx` (the focus view),
  `places.css`. **P1.**

### 5.2 Paging with the keyboard (Are.na, Raindrop preview, Linear)
- **What.** Left and right arrows page through the collection; Escape
  returns to the same scroll position.
- **Ghast.** "25 of 27" with arrows is there. The count is in mono, which
  is right only if we call it machine data; it reads better as grey Geist
  with tabular figures. **Where:** `blocks.tsx`. **P2.**

### 5.3 Related underneath (Sublime)
- **What.** Sublime puts related cards from your library and others' under
  an open card; the further you follow, the more it feels like wandering.
- **Ghast.** "Related" is a lone pill on a grey band at the foot. Show the
  first row of related prints at once under a hairline with the word
  "Related" as a plain heading, no pill. **Where:** `src/renderer/near.tsx`.
  **P1.**

### 5.4 The thread view on a phone (Bluesky post page)
- **What.** On Bluesky's phone app a post opens full width: the author,
  the words large, the picture edge to edge with a small radius, a grey
  line of date and counts, then the actions as a row of icons.
- **Ghast.** The phone block page already stacks picture, then title and
  why, then facts. Put the main actions (Connect, share, more) in one icon
  row straight under the why, like Bluesky's action row, instead of a
  boxed Connect far down. **Where:** `blocks.tsx` phone rules. **P1.**

---

## 6. Capture and add

### 6.1 Quick entry that floats over everything (Things)
- **What.** Things' quick entry is a white card over a dimmed list: a
  title line, notes below, small icons for when, tags and checklist, the
  destination bottom left and Save bottom right.
- **Why.** Capture never leaves where you were; the destination is
  visible and changeable before you commit.
- **Ghast.** The island already asks for a why after a capture. Make the
  add sheet (the green button) follow this shape: the field first, the
  destination project as a small choosable word bottom left, Save bottom
  right, the ways in (files, note, link, capture) as icons along the
  bottom of the card. On a phone it currently half-leaves the screen; it
  should be a bottom sheet with a grabber. **Where:** add menu in
  `src/renderer/app.tsx` / `chrome.css`, `web.tsx`. **P0 (phone), P1.**

### 6.2 Composer with what you are quoting (Bluesky)
- **What.** Bluesky's composer sheet shows the post you are quoting as a
  card under your text, with alt text offered on every picture and a
  character ring at the corner.
- **Ghast.** When a why is asked for a capture, show the print small
  beside the field (the island does this; the block page's "Also
  considered" field does not). Offer alt text on every picture, as
  Bluesky does, under the print. **Where:** `src/renderer/island.tsx`,
  `blocks.tsx`. **P2.**

### 6.3 Undo instead of confirm (Bluesky "saved" toast, Linear)
- **What.** Bluesky drops a small toast with Undo at the top after saving;
  Linear does the same at the bottom.
- **Ghast.** Ghast has undo; the toast ("Started Fresh") has no Undo and
  sits centred bottom where the dock and add button already are. Put
  toasts top centre on the desk and above the dock on a phone, ink on
  paper with the one shadow, with an Undo where the action can be undone.
  **Where:** toast in `src/renderer/parts.tsx`, `chrome.css`. **P1.**

### 6.4 Save from anywhere (Raindrop extension, Are.na extension)
- **What.** One shortcut in the browser saves the page, offers the last
  collection, and lets you add a note.
- **Ghast.** The desktop has the double tap; the web app has no
  equivalent. A bookmarklet or extension is out of scope here; note it.
  **P2.**

---

## 7. Search and the command palette

### 7.1 Search that is a page, with kinds as pills (Linear search)
- **What.** Linear's search takes the whole content area: a field at the
  top, pills for All, Issues, Projects, Documents, results as dense rows
  with the kind in grey on the left and the age on the right; matched
  words are bold, not underlined. An empty result is one centred grey
  sentence.
- **Ghast.** The palette's typed state has matched letters underlined
  everywhere (busy), two-letter placeholder tiles ("De", "It") for blocks
  without pictures (reads as broken avatars), and project names set in
  mono. Bold the matched run instead of underlining letters; use a small
  kind icon (note, decision, link) in place of letter tiles; set project
  and date in grey Geist with tabular figures. Add kind pills under the
  field (All, Blocks, Projects, Rooms, People). **Where:**
  `src/renderer/views/palette.tsx`, `palette.css`. **P1.**

### 7.2 The palette as the fast way to everything (Linear, Figma quick actions)
- **What.** Linear's command menu does actions as well as search, with
  each action's shortcut on the right; Figma's quick actions find any
  menu item by name.
- **Ghast.** Ghast's palette has Go to, Make and Ask; good. Show shortcuts
  on the right of actions, and on a phone make the field's placeholder
  short enough to fit ("Search or ask"). **Where:** `palette.tsx`.
  **P0 (phone placeholder), P2.**

### 7.3 Search by description (Sublime, mymind)
- **What.** Sublime and mymind search by what you half remember;
  mymind shows tag pills under the field that narrow as you type.
- **Ghast.** Search already reaches the whys. Show the kinds and themes
  found as pills under the field, as mymind does, so a second tap
  narrows. **Where:** `palette.tsx`. **P2.**

---

## 8. Menus and context menus

### 8.1 Short, grouped, with submenus for destinations (Linear, Raindrop)
- **What.** Linear's item menu fits in one screen: Move to, Duplicate,
  Rename, Favourite, Copy, Remind, Version history, Delete, in groups of
  two to four with hairlines between; each with a 16px icon and its
  shortcut right-aligned in grey. "Move to" opens a submenu with a filter
  field at its top and recent places first.
- **Why.** The eye runs down one icon column; destinations never crowd the
  main menu.
- **Ghast.** The block menu has thirteen items; "Turning point" and "Never
  share" have no icon, so the column breaks; "Copy for agent", "Copy
  picture", "Save picture", "Frame for sharing" and "Show file" sit in one
  undifferentiated group. Keep: Open, Quick look / Favourite, Turning
  point / Move to (with a filter), Connect to room (with a filter) /
  Share… (a submenu holding copy picture, save picture, frame, copy for
  agent) / Never share, Show file / Delete. Every row gets an icon.
  Shortcuts in grey Geist, not keycaps, except Enter and Space. **Where:**
  context menu in `src/renderer/grid.tsx` and the shared popover in
  `src/renderer/parts.tsx`, `chrome.css`. **P1.**

### 8.2 Menus open where they were asked for, quickly (Figma, Linear)
- **How.** `transform-origin` at the pointer or the trigger,
  `scale(.97)` and `opacity` to 1 over 120 to 160ms with a spring, out
  in 80ms; nothing under reduced motion.
- **Ghast.** Already the rule; check every popover uses one token for it.
  **Where:** `chrome.css`. **P2.**

---

## 9. Sharing

### 9.1 Who can see it, in one sentence (Figma share settings)
- **What.** Figma's share settings: who can access (a select with a globe
  icon and a sentence under it saying what that means), what they can do
  (view or edit), a password, and an advanced section; Save and Cancel.
- **Why.** Each choice is explained in a grey line right under it.
- **Ghast.** The room's Share is an ink button that opens the public page
  settings. Model the sheet on this: a sentence at the top that says
  exactly who can see the room now ("Only you" / "Anyone with the link" /
  "Your team"), a select, one grey line of meaning under each choice, the
  link with Copy, then never-share warnings. **Where:** share sheet in
  `src/renderer/views/sheets.tsx`. **P1.**

### 9.2 Revoke is quiet but clear (Figma revoke, Linear tokens)
- **What.** A small dialog naming exactly what is revoked, with the
  destructive button in red and Cancel beside it.
- **Ghast.** Memory tokens and shared links: use the same shape, name the
  thing and the consequence in one sentence. **Where:**
  `src/renderer/views/memory.tsx`, `team.tsx`. **P2.**

### 9.3 A public page that is the app, read-only (Are.na, Raindrop public pages)
- **What.** An open Are.na channel looks the same to a visitor as to its
  owner, minus the editing.
- **Ghast.** The public room page should share the app's type, grid and
  mats exactly; check `service/src/pages.ts` against the room view after
  the type change. **P1.**

---

## 10. Settings

### 10.1 One column of rows with a grey explanation (Linear settings)
- **What.** Linear's settings: a left list of sections in small type
  grouped under grey headings; the page a centred 600px column; each
  setting a row in a hairline-bordered group with the label, a grey line
  under it, and the control right-aligned; a toast confirms a change.
- **Ghast.** Ghast's settings already follow this and are among its best
  pages. Change: section titles from the book serif to Bricolage 600;
  toggles in the accent when on (they are ink); the "Kept as you change
  them" line is in mono and should be grey Geist; the selected section in
  the left list should be a grey word with a 10px fill, as now, but at
  the interface size (it is larger than the page's own labels). On a
  phone the section list becomes scrolling tabs: they clip ("Team").
  **Where:** `src/renderer/settings.css`, the settings view in `app.tsx`.
  **P0 (mono, phone clip), P1.**

---

## 11. Empty states

### 11.1 Say what it is and what to do (Things, Linear, Are.na)
- **What.** An empty Things list shows its icon and nothing else; Linear's
  empty search is one centred grey sentence; a new Are.na channel shows
  the add block as its first cell.
- **Ghast.** The empty project is already right in shape (title, three
  ways in as a ruled list, then what can be brought in). Change the title
  to Bricolage, make the "bring in" buttons ruled rows like the three
  above them, not boxes, and put the shortcut as grey text, not a keycap.
  In the grid, an empty project could also show one dashed 4:3 mat as the
  first cell that accepts drops (Are.na's add block). **Where:**
  `src/renderer/views/blocks.tsx` (`.start`). **P1.**

### 11.2 No-results says what was searched (Linear)
- **Ghast.** "Nothing for 'x'" in grey, centred, with a Make action
  ("New project x" is already offered, good). **P2.**

---

## 12. Onboarding

### 12.1 One question a screen, the product visible (Bluesky iOS)
- **What.** Bluesky's sign-up: "Step 2 of 3" in small grey type, a big
  plain question, one field, Back and Next; interests as large round
  pills; a "Suggested for you" list with Follow buttons and a toast when
  you follow; afterwards a dismissable "Getting started" card on the home
  feed with a progress ring.
- **Why.** Each step is one decision, and the person sees their choices
  land.
- **Ghast.** The first run is done by doing (name, a real capture, a why,
  a rhythm): right. But the first screen's right half is an empty green
  panel with the wordmark in the corner. Put the real thing there: a print
  landing in a project with its why being typed, as in the lab's island
  demo (`site/lab/home.html`), or nothing (a single column). Headline in
  Bricolage. After the first run, a dismissable "Getting started" row in
  the library (capture once, write a why, try the palette) with a small
  progress count, gone once done. **Where:**
  `src/renderer/views/onboarding.tsx`, `onboarding.css`,
  `views/home.tsx`. **P1.**

### 12.2 The sample project as a guide (Things "Meet Things")
- **What.** Things' sample project teaches by being a project: each to-do
  is an instruction; completing it is the lesson.
- **Ghast.** The examples do this partly. A first-run example whose blocks'
  whys explain Ghast itself would teach by use. **Where:** `Resources/Demo`.
  **P2.**

### 12.3 The web gate (Figma, Bluesky sign-in)
- **What.** Plain forms, the brand small, the button disabled until the
  form can be sent.
- **Ghast.** The web gate's left half is a flat green panel with a serif
  headline; the right is the form. Acceptable, but the same blank-panel
  problem: put a real room or project picture in the panel, headline in
  Bricolage, and make the disabled Sign in grey on fill rather than a
  mid-grey slab. **Where:** `src/renderer/web.tsx`. **P1.**

---

## 13. Loading and errors

### 13.1 Skeletons in the shape of the content (Figma, Bluesky)
- **What.** Figma's file browser shows grey 4:3 mats before thumbnails
  arrive; Bluesky shows grey rows for posts.
- **How.** The real grid with empty mats on `--fill`, no shimmer (a
  shimmer is forbidden and unnecessary).
- **Ghast.** Make sure the grid and the library draw empty mats at once,
  then fill. **Where:** `grid.tsx`, `home.tsx`. **P2.**

### 13.2 Offline and conflict, said plainly (Figma offline dialog)
- **What.** Figma's "sync your offline changes" dialog names the choice
  and offers three plain buttons, the destructive one outlined in red.
- **Ghast.** Sync states in the dock's dot; when something cannot sync,
  a sentence and a choice, not a code. **Where:** sync status in
  `src/renderer/app.tsx`. **P2.**

---

## 14. Keyboard

- **Linear**: every action has a key, shown in menus and the palette;
  `G` then a letter to go places; `?` shows all keys.
- **Things**: Space for a new item, arrows to move, Cmd+arrows to reorder,
  one key to complete.
- **Raindrop / Are.na**: arrows page in the preview; Escape back.
- **Figma**: everything in quick actions; shortcuts panel.
- **Ghast.** Ghast already has Ctrl K, arrows, Space for quick look,
  Enter to open, range selection, undo. Add: `?` for a keys sheet (one
  page, two columns, grey keys), `G` then `L` / `P` / `R` for library,
  project, rooms, and show the key beside every menu item that has one.
  **Where:** `src/renderer/app.tsx`, `parts.tsx`. **P2.**

---

## 15. Motion

- **Things** is the benchmark: a checked box ticks with a tiny spring; a
  quick entry card opens from the button that made it; a dragged item lifts
  slightly with the one shadow.
- **Linear**: everything 100 to 200ms, ease-out, nothing decorative.
- **Bluesky**: toasts slide down a few pixels and settle; the like heart
  pops once.
- **Ghast.** Keep the rule: short, springy, tied to the reader. Three
  moments worth doing well: the print landing in the grid after a capture
  (from the island's position, 240ms spring), the add sheet growing from
  the green button (`transform-origin` at the button), and the block page
  opening from its cell (a View Transition from the mat to the picture,
  under 250ms). All off under reduced motion. **Where:** `grid.tsx`,
  `app.tsx`, `chrome.css`. **P2.**

---

## 16. Dark mode

- **What the references do.** Figma, Linear and Bluesky's dim theme all
  darken surfaces in two or three close steps, lift the text to near
  white, keep the accent but adjust it for contrast, and leave the
  content's own colours alone.
- **Ghast.** The paper and cards are right. What fails: covers and bands
  keep their light-mode sampled colour (a bright salmon slab on a dark
  page), and decision cards keep the same green field. In dark mode a
  cover colour should be taken down to a deep version of itself (same
  hue, low lightness) with light type, or not used at all; the decision
  card should be the deep malachite. **Where:** `src/core/cover.ts`
  (a dark variant per cover), `cover.css`. **P0.**

---

## 17. Mobile layout

- **Bluesky iOS**: full-width posts, avatar left, actions in a row,
  sheets from the bottom with a grabber, toasts at the top.
- **Figma iOS**: recents as one large file then a list with small
  thumbnails; a search tab.
- **Things iOS**: big titles, generous rows, the add button bottom right,
  sheets for everything.
- **Ghast web on a phone.** Two columns of prints is right. P0: the
  clipped tabs (1.3), the palette placeholder (7.2), the add sheet leaving
  the screen (6.1), the settings section tabs clipping (10.1). P1: the
  project band is a dark collage with the name on it (fine), but the
  breadcrumb on the band duplicates the rail; drop it on phones; the
  library's team spaces card is a big dark empty slab with a toast over
  it; use the same print-first cover as the desk (2.1). Every sheet a
  bottom sheet with a grabber and the one shadow. **Where:** phone rules in
  `chrome.css`, `places.css`, `web.tsx`.

---

## 18. Ghast screen by screen, against the best reference for it

Blunt, from screenshots at 2x, light and dark, desk 1360x860 and phone 390.

| Ghast screen | Best reference | Verdict |
|---|---|---|
| First run, step one | Bluesky sign-up | **Weak.** Half the window is an empty green field. The words are good; the picture is missing. Book-serif headline, not the system. |
| First run, the capture and why steps | Things' quick entry | **Good.** Done by doing, one thing a step. Needs the new type only. |
| Library | Figma file browser | **Weak.** Covers are colour fields, not work: a pale blue slab and a black slab for two of the three. "Example" underlined like a link. The idea (a shelf with names under) is right. |
| Project (blocks) | Are.na channel | **Middling.** Right structure, wrong weight: the band takes the first screen; seven boxed chips; the decision card breaks the grid's line. In dark mode the salmon band glares. |
| Timeline | Things Today, Bluesky's day headings | **Good.** Days as headings, prints, whys in italic, zoom. Bare numbers under each day are unexplained; text cards switch between serif and sans across views. |
| Block page | Are.na block view | **Good shape, heavy details.** Dark frame on the picture; boxed Connect; a full-width ink button that outweighs the why; "Related" as a lone pill. |
| Context menu | Linear's item menu | **Weak.** Thirteen items, ragged icon column, no grouping for the sharing actions, no filter on Move to. |
| Selection and the bar | Raindrop multi-select, Things' bar | **Good bar, harsh selection.** Ink outlines on prints fight the pictures. |
| Palette | Linear search and command menu | **Good bones, busy surface.** Underlined letters, letter tiles, mono project names. The footer of keys is better than most. |
| Settings | Linear settings | **Good.** Clear rows and grey explanations. Ink toggles, a mono status line, book-serif headings. |
| Empty project | Things, Are.na's add cell | **Good.** Fix the boxed bring-in buttons and the "Ghast / Blocks" breadcrumb. |
| Room (desktop) | Are.na channel | **Middling, once broken-looking.** On the web the band carries the name, note and the way back, well set; in the desktop look run the same band showed no name at all. Mats of different heights below; the cover field is larger than the work in it. |
| Room (phone) | Bluesky profile header | **Good.** Name, note, actions in order. |
| Web gate | Figma or Bluesky sign-in | **Middling.** A blank green panel again; the form is fine. |
| Phone, everywhere | Bluesky iOS | **Not ready.** Clipping tabs, a cut-off placeholder, an add sheet off the edge, a leftover focus ring on the dock. |
| Dark, everywhere | Linear, Figma dark | **Middling.** Surfaces right; every cover and band keeps its daylight colour. |

---

## 19. The order to do it in

1. **P0, the system**: swap the faces (Bricolage for headlines, names and
   section titles; Instrument Serif for statements and, in italic, the
   whys); remove mono from words that are not machine data; collapse radii
   to two tokens (`--r` about 10px, and 999px); accent toggles.
   `styles.css`, `cover.css`, `fonts/` (with their OFL files), then every
   CSS file that hard-codes a radius. `test/made.test.ts` should then
   assert the two radii and the two faces, as strictly as it holds the AI
   tells today.
2. **P0, covers**: print-first covers in the library; a short project
   band; the room's name in every state; dark-mode covers.
3. **P0, the phone**: scrolling tabs with a fade, palette placeholder,
   bottom-sheet add, settings tabs, no leftover focus ring.
4. **P1**: the grid's one baseline; selection as an accent ring; the menu
   cut to one screen with submenus and filters; the block page's details;
   Related shown at once; toasts with Undo; the share sheet; onboarding's
   picture; the web gate.
5. **P2**: Today row, headlines view, `?` keys sheet, go-to keys,
   motion moments, skeleton mats, alt text, kind pills in search.

## Seen after app pass 1 (to fix in the fix pass)
- **Library:** a project with no pictures still shows a flat blue tile ("Inbox") and one with a dark first capture reads as a solid black tile. Both look unfinished next to Sublime's cards and Figma's file browser. An empty project should be a quiet outlined tile with its name and one line ("Nothing yet. Drop something in."); a project's tile should be its real captures at their real shapes, never one dark slab.
- **Empty project:** the "Or bring in what already exists" options lay out as a 2x2 grid with each icon far left and its label pushed far right, with big gaps. Make them plain rows like the three above (icon, label, hint), or a row of small chips.
- **Team space tile on a phone:** a full-width dark navy slab with the name cut off under a toast. Same fix as the library.

## Owner's picks to apply (8 Dec 2026, see docs/TASTE.md)
- Captures in every grid: flat with a hairline, no shadow and no mat. Shadow only on what floats.
- Hover on a capture: only its edge darkens. Remove lift, lean and tilt.
- A new capture arriving: fades in. Remove drops and springs.
- Changing view (tabs): a quick crossfade in place. No sliding.
- Library tiles: a cover of the project's latest four captures at their real shapes; an empty project is a quiet dashed tile with one line ("Nothing yet. Drop something in.").
- Keep the floating dock and tabs.

## Sublime's app, signed in (the owner's recordings, 8 Dec 2026)
Two desktop recordings of Sublime's web app: an empty library, the importers, the add sheet, Staff picks / Discover / Following, the view and filter popover, selecting cards, the inbox, settings and the upgrade sheet. Personal details left out. Frames: scratchpad `ref-93e1020a-…/key` and `ref-ee466e6f-…/key`. (A third recording sent at the same time is the Are.na one already covered.)

What it does well, and Ghast's version:
- **An empty library starts with "bring what you already have".** "Start your library. You've been saving great things for years. Bring them with you!" then a soft grouped panel of import tiles (Kindle highlights, Readwise, X bookmarks, Instagram saves, a folder from your computer), then "Or start fresh." with Write a note / Paste a link / Add files. **Ghast:** the empty library leads with bringing work in: a folder of exports, a Figma file's versions, a git history, Are.na channels, Pinterest boards, screenshots folder; then "Or start fresh" with Capture, Note, Link, Files. One calm grouped panel, icons and short labels, no explanations.
- **Each import opens as its own small page** with a back arrow and its name ("Kindle import"), skeleton blocks while it loads. **Ghast:** each importer is a small page of its own with the same back arrow and skeletons.
- **The add sheet is tiny:** Link, Note (optional), a Collections picker with +, two switches (Private, Favorite), Save. Leaving with changes asks "Unsaved changes. If you exit, your changes will be lost. Stay / Discard". **Ghast:** the add sheet is the same size: the thing, Why (one line), Project, Never share switch, Save; and the same plain "Unsaved changes" guard.
- **Top tabs as pills with small icons** (Staff picks, Discover, Following) on the left, search and two icon buttons (shuffle, view options) on the right, a "…" at the end. **Ghast:** we already have this shape; keep pills quiet, icons small.
- **The feed is two staggered columns of cards** with real content: an article card with its picture, title, author and domain; a quote card in serif; a tweet card with avatar; a small count of libraries in the corner of each card. **Ghast:** Everything / a project uses the same honesty: cards that are the thing itself (picture, note, link with its title and domain), never a generic placeholder; no counts of other people's libraries.
- **View and filter are one popover:** List / Grid, Sort (Newest, Oldest, In most libraries, In fewest libraries), Type (Articles, Audio, Books, Files...), Clear / Apply. **Ghast:** one view popover: List / Grid / Moodboard, Sort (Newest, Oldest, With a why first), Kind, Project, Clear / Apply.
- **Selecting cards:** a check appears at the card's corner on hover; once one is picked a bar appears ("1 selected", Save, Save to collection). **Ghast:** the same corner check and a small bottom bar (n selected, Move, Keep with one why, Share, Never share, Delete).
- **Hovering a card shows a small save row** over it (Save field, +, two small icons, …). **Ghast:** hover shows only the edge darkening (owner's pick) and a "…" in the corner; actions live in the menu.
- **Skeletons everywhere** while loading: dark rounded blocks in the grid's shape.
- **Bottom-left dock:** the app's mark, My Library, an inbox with a small dot, the avatar; "Unlock Premium" pill above; a round + bottom right. **Ghast:** our floating dock and round add button already match; no upsell pill.
- **"Finish your setup" checklist** in the corner: Start your library, Discover related ideas, Get the browser extension, Get the mobile app, Create your first collection, each with a circle that ticks and a chevron; can be closed. **Ghast:** a small, dismissable "Getting started" list for new people: Keep your first capture with a why, Bring in what you have, Make a project, Connect an agent, Get the phone app; ticks itself; never comes back once closed.
- **Settings is a short list of rows** with an icon, a title and one grey line each (Profile, Library, Account, Membership, Notifications, Integrations, API, Invite your people with Copy link, Theme as a three-way switch, Click sounds). **Ghast:** settings rows the same: icon, title, one line; Theme as a three-way switch; Integrations (Figma, git, Are.na, agents); API tokens.
- **Upgrade is a sheet of plan cards,** each with the same sculpture and a short list. **Ghast:** no upgrade sheet for individuals (free forever); teams in preview only.

What not to take: counts of libraries on cards, "In most libraries" sorting, the Premium pill and upgrade prompts, popularity feeds.
