# The app, measured against its references

December 2026. Ghast's desktop app and web app, at desk size (1360x860) and on a phone (390), light and dark, put next to every app the owner has named: Are.na, Sublime, Figma, Bluesky, Raindrop, Linear and Things, with Notion and Cosmos as extra comparisons. Blunt on purpose. Where Ghast is ahead, it says so.

The owner's bar: **"If it's not beautiful or elegant or fun, then designers will hate it."** The owner's picks (`docs/TASTE.md`) are the yardstick for motion: quiet; fades, edges darkening, crossfades; no springs, lifts or slides on content.

## How this was measured

- **Ours:** a clean checkout at `cc5c096` built with `node build.mjs`; `scripts/look.cjs` (desktop app, 2x, light and dark) and `scripts/look-web.cjs` (web app at 1360 and 390, light and dark); real flows driven with Playwright and recorded from the screen at 60fps with ffmpeg; every animation and transition read from the Web Animations API as each interaction happened (so the durations and easings below are exact, not guessed); the CSS read where a hover or press is only in a stylesheet.
- **References:** live public pages visited without an account (a public Are.na typography channel and its blocks, Are.na search, the bsky.app profile and search, raindrop.io), recorded at 60fps and stepped through frame by frame; Mobbin screens (Figma, Linear, Bluesky iOS, Things, Notion, Cosmos); the owner's recordings (Are.na's app as its site shows it, Sublime, Figma Android, Bluesky Android, Raindrop's site).
- **Caveats.** The test display has no real screen, so a desktop capture comes out black: the black slabs in the first run and library are partly that, but the flat orange and blue fields around them are not. Under the test display the double-tap gesture did not open the overlay, so the overlay was opened the way the gesture does. Screen recordings drop frames under software rendering, so the reference timings are "instant" (one frame, under 17ms) or "visible fade" rather than to the millisecond; ours come from the browser itself. Mobbin does not carry Are.na, Sublime or Raindrop; their app screens come from the live sites and the owner's recordings.
- Pairs (reference left, ours right) and two flow videos are kept outside the repository, as the cookbook's references are.

---

## 1. Beautiful, elegant, fun: every screen and flow, scored

One to five each. **B** beautiful, **E** elegant, **F** fun. **Was** is the first audit; **Now** is the final check (December 2026, after the second gaps pass), scored from fresh screenshots at 2x in light and dark, desk and phone 390, the side-by-sides and a walk-through recording. One line why, about what is true now.

| Screen or flow | Was B/E/F | Now B/E/F | Why, now | Best reference | Ref B/E/F |
|---|---|---|---|---|---|
| First run (desktop) | 2/4/3 | 4/4/3 | The example's real capture with its why, set large; no orange field, no drop. The Begin button wears its focus ring before anyone has pressed a key. | Bluesky iOS onboarding | 4/4/3 |
| Web gate (sign in) | 3/4/1 | 4/4/2 | Big tight headline over a real capture with its why, then the form; the wireframe boxes are gone. | Figma welcome (Android) | 4/4/3 |
| Library | 2/3/1 | 3/4/2 | Pick 1 is built: covers of the latest four at their shapes, a quiet dashed Inbox, "Waiting for a why" first. Still a rule under the title and above Examples, and a words card is a crop of a sentence. | Figma file browser | 4/4/2 |
| Project (Blocks) | 3/3/2 | 4/4/2 | Flat, hairline, real shapes, whys in italic under the work (pick 3); link cards now words on the paper card. The cover band still competes with the name at the top right. | Are.na channel | 4/5/2 |
| Block page | 4/4/2 | 4/5/2 | The picture fills its column from the top; Related is never empty while the project has more. Facts are still ruled rows. | Are.na block | 4/5/2 |
| Timeline | 4/4/3 | 4/5/3 | Prints no longer lift: the edge darkens, as everywhere. | Things Today | 4/5/3 |
| Decisions | 3/4/1 | 3/4/2 | Leads with the log when there are no directions. | Linear project updates | 3/4/1 |
| Standards | 3/3/1 | 4/4/2 | The name once, a palette strip, Copy, Markdown and Page as quiet words, Publish the one accent button; sections set apart by space. | Linear document, Notion page | 4/4/2 |
| Memory (new person) | 2/4/1 | 3/4/2 | Three of the example's principles, labelled, until the person has their own. Still mostly empty sections below them. | Notion welcome | 3/4/3 |
| Palette and search | 3/5/2 | 4/5/2 | A page of results with plain filter columns, word starts first, the reason a thing was found under it; Escape closes. | Linear command menu, Are.na search | 3/5/1 |
| Context menu | 3/4/1 | 3/4/1 | Ten rows in four groups, keys on three. Move to still has no filter. | Linear item menu | 3/5/1 |
| Room (desktop) | 3/3/2 | 3/4/2 | One Share and one menu; who can see it said in a sentence. The Share button is ink, not the accent. | Are.na channel, Cosmos collection | 4/4/2 |
| Sharing | 2/3/1 | 4/5/1 | One sheet for a project, a room or the standards, led by one sentence: who can see it. | Figma share settings | 3/5/1 |
| Settings | 3/5/1 | 3/5/1 | Modes chosen like a reach in the sharing sheet, accent marks. Long single page on a desk. | Linear settings | 3/5/1 |
| Everything | 3/3/2 | 3/4/2 | No mats; says what it holds. The dock still sits over the second row until you scroll. | Sublime library | 4/4/3 |
| Capture and why (desktop island) | 4/5/4 | 4/5/4 | Unchanged, and still the best thing in the app. | Are.na capture, Things quick entry | 3/4/2 |
| Capture and why (web) | 2/3/1 | 3/4/2 | The composer asks why in the same card, optional, Enter keeps both. | Things quick entry | 4/5/3 |
| Phone: library and project | 2/2/1 | 3/4/2 | Four labelled tabs and a floating add; tabs fade at the edge; touch fills, no sticky hover. The project's tab row still runs off the edge, and its facts and map row read thin. | Bluesky Android | 4/4/3 |
| Phone: room | 3/3/2 | 3/4/2 | Name, note, one Share, the work; toasts at the foot. | Bluesky profile | 4/4/3 |
| Phone: settings | 2/3/1 | 3/4/1 | Rows with a chevron, each a page. | Figma Android settings | 3/5/1 |
| Dark mode | 3/4/2 | 4/4/2 | Covers are the work on black paper; link cards on the card colour; toasts at the foot. | Are.na dark | 4/5/2 |

**Still merely correct:** the context menu, Settings, Decisions, Memory for a new person and Everything. The ones that are now more than correct: the island, the first run, the block page, the timeline, search, the Standards view, the sharing sheet and the project grid.

---|---|---|---|---|---|
| First run (desktop) | 2/4/3 | Done by doing is the right idea and the type is lovely; half the window is a flat orange field around one capture. | Bluesky iOS onboarding | 4/4/3 | One question, the real product behind it. |
| Web gate (sign in) | 3/4/1 | Big tight headline and a clean form; under it, a small wireframe of three empty boxes stands in for the product. | Figma welcome (Android) | 4/4/3 | One illustration of the brand's own shapes, one line, two buttons. |
| Library | 2/3/1 | Real covers for full projects, but a flat blue slab for Inbox and a black slab for a dark capture; owner's pick A not met. | Figma file browser | 4/4/2 | Every file a true thumbnail in a frame. |
| Project (Blocks) | 3/3/2 | Huge name, whys in italic under the work: good. Grey 4:3 mats (pick 3 says no mat), a cover band, a boxed link card in blue; four pieces above the fold. | Are.na channel | 4/5/2 | The work at its real shapes on paper; facts as words; eight pieces above the fold. |
| Block page | 4/4/2 | Thing left, facts right, the why set large: right. The picture floats small in empty paper; Related empty with 16 siblings. | Are.na block | 4/5/2 | Picture fills its side; connections as quiet rows. |
| Timeline | 4/4/3 | Days as headings, prints, whys in italic, the zoom. Prints still lift on hover. | Things Today | 4/5/3 | Calm list, one action per row. |
| Decisions | 3/4/1 | Clear title in the person's words; the log underneath is a thin list with a grey dashed rule. | Linear project updates | 3/4/1 | Plain, dated, quiet. |
| Standards (branch work) | 3/3/1 | Big name, numbered sections, cited captures: the idea at its clearest. The name three times, an eyebrow label, four boxed buttons, ink Publish. | Linear document, Notion page | 4/4/2 | The page is the document; actions in one menu. |
| Memory (new person) | 2/4/1 | Honest copy; seven empty sections in a row, nothing to look at. | Notion welcome | 3/4/3 | Teaches by doing, with boxes to tick. |
| Palette and search | 3/5/2 | Fast, keyboard-first, thumbnails and whys in results, a key footer. Fuzzy letter matches add noise; no results page. | Linear command menu, Are.na search | 3/5/1 | Linear: instant and exact. Are.na: a results page with plain filter columns. |
| Context menu | 3/4/1 | Now ten rows in four groups (fixed since the cookbook). Keys on only three rows; no filter on Move to. | Linear item menu | 3/5/1 | Short groups, keys in grey, filter on destinations. |
| Room (desktop) | 3/3/2 | Name, note, the work. A thick yellow cover frame; Share, Agents and Share with a team as three separate controls. | Are.na channel, Cosmos collection | 4/4/2 | Name, one line, the work. |
| Sharing a room | 2/3/1 | Reach is spread over chips and grey lines; no one sentence says who can see it. | Figma share settings | 3/5/1 | Who can access, what they can do, one button. |
| Settings | 3/5/1 | Ruled rows, grey explanations, accent switches: as good as Linear. Ink radio buttons; long single page. | Linear settings | 3/5/1 | The same, a little tighter. |
| Everything | 3/3/2 | All captures together, whys under. Mats again; the dock covers the second row. | Sublime library | 4/4/3 | One soft search field, cards are the page. |
| Capture and why (desktop island) | 4/5/4 | Double-tap, drag, the island asks why, Enter. The best thing in the app. | Are.na capture, Things quick entry | 3/4/2 | A composer that never asks why. |
| Capture and why (web) | 2/3/1 | Five clicks and a second page; the composer has no why field. | Things quick entry | 4/5/3 | One floating card, everything in it. |
| Phone: project | 2/2/1 | Tabs and facts cut mid-word, six targets in the bottom bar, a green ring left on the tapped tab. | Bluesky Android | 4/4/3 | Five tabs, one floating button, built for a thumb. |
| Phone: room | 3/3/2 | Right order (name, note, actions, work); a toast over the work. | Bluesky profile | 4/4/3 | Banner, name, one line, tabs, pinned first. |
| Phone: settings | 2/3/1 | The desk page squeezed; section tabs scroll sideways and clip. | Figma Android settings | 3/5/1 | Account row, chevron rows, a sub-page per switch. |
| Dark mode | 3/4/2 | Surfaces right. Cover frames keep a heavy brown; link card goes navy; toasts are light-on-dark slabs. | Are.na dark | 4/5/2 | Black paper, the work, hairlines. |

**Merely correct** (they work, they are tidy, and nobody would show them to a friend): Library, Memory for a new person, Decisions, Settings, the room's share controls, the web gate, the web capture flow, Everything, every phone screen except the room, and the Standards view as it stands on its branch. The ones that are more than correct: the island, the timeline, the block page and the palette.

---

## 2. Small interactions and motion (the owner's priority)

Every number for Ghast is read from the browser while the interaction happened (`duration`, `easing`). `--ease` is `cubic-bezier(.2,.8,.2,1)`; `--spring` is `cubic-bezier(.3,1.4,.5,1)`, which overshoots by about 7% before settling. References were stepped through at 60fps: "instant" means the change lands in one frame.

### 2.1 What the references do

- **Are.na** is almost motionless. Hovering a block changes nothing; Connect changes colour and gains a grey border instantly (no transition). Opening a block puts a modal over the channel in one frame, shows a blurred version of the picture with a small spinner while the full one loads (about 1.2s on the live site), with grey skeleton bars where the connections will be; prev, next and close sit in its top corner. Loading a channel shows grey tiles in the grid's shape. Everything else on the page is a 0s change; the few transitions it has are 0.2 to 0.25s opacity.
- **Bluesky (web)** switches profile tabs instantly; the underline jumps; the new tab's posts arrive as grey skeleton rows, then content. Its post menu appears in about four frames (a short fade). Its saved toast sits at the foot with Undo.
- **Raindrop** uses one family: 0.15 to 0.2s `ease-in-out` on opacity, background and shadow; 0.4s only for its big accordion pictures. Hover on a button is a 4% grey fill.
- **Linear** opens menus in a frame or two with a slight fade, keys shown in grey at the right of every row, a filter field at the top of any destination list; Escape closes.
- **Figma (Android)** uses a one-time card with "Got it", coach marks that point at the thing, and a bottom sheet with a handle for comments.
- **Things** quick entry floats over everything and is one card.

What they share: **colour and opacity, short, mostly instant**; skeletons shaped like what is coming; nothing bounces.

### 2.2 Ours, interaction by interaction

| Interaction | Ghast now (measured) | Reference | Verdict | Fix |
|---|---|---|---|---|
| Hover a capture | Edge darkens: `.b-pic` inset hairline 120ms `--ease`, and the picture's own hairline 200ms `ease`. | Are.na: nothing. Raindrop: 150 to 200ms fade. | Right idea (pick 5), but two durations and two easings on one hover. | One 120ms `--ease` on one element. |
| Hover a print (Timeline) | `.thumb:hover .pic { transform: translateY(-2px) }` plus a shadow ring. | None lift. | **A lift. Breaks pick 5.** | Edge darkens only. |
| Hover a start tile, a studio swatch, a room cover | Start tiles lift 3px; swatches lift 1px; the room's cover picture zooms to 102%. | None. | Lifts and a zoom on content. Breaks pick 5. | Colour only. |
| Hover the add button, a round button | `.fab` scales to 106%, `.round` to 105%, both on `--spring`. | Linear, Are.na: colour only. | A spring on hover. Fidgety. | Background darkens, no scale. |
| Press a button, a tab, a dock tile | Buttons shrink to 97.5%, tabs to 96%, dock tiles to 95%. | Colour only everywhere. | Three different press scales. | One: a darker fill on press, or one 98% for all. |
| Press a capture (desktop) | Nothing beyond the hover. | Nothing. | Fine. | None. |
| Tap a capture (phone) | No `:active` state at all, and the hover hairline sticks after the tap. | Bluesky: a grey fill under the finger. | **No touch feedback; sticky hover.** | A 6% ink fill on `:active`; hover styles inside `@media (hover: hover)`. |
| A capture arriving | **Nothing animates.** The new block just appears. | Cosmos: a toast "Added 1 element". | **Pick 4 (it quietly fades in) is not built.** | 200ms opacity on new blocks only. |
| Open a block | `.focus` `rise` 280ms `--ease`: fades in while travelling up 6px. 213ms to picture. | Are.na: instant modal, blur-up picture, skeleton connections, 1155ms. | Faster than Are.na; but it slides, and pick 6 says crossfade. | 160ms opacity only. |
| Next / previous block (arrows) | Instant swap; the picture pops in when decoded. | Are.na: instant. | Fine; a 120ms crossfade would be calmer. | 120ms crossfade between pictures. |
| Close a block | Instant; the grid keeps an accent ring on the block just seen. | Are.na: instant; no marker. | Ahead: you always know where you were. | Keep. |
| Change view (tabs) | `.content` `rise` 280ms: fade plus a 6px slide up, every time. | Bluesky: instant, skeletons. | **Slides. Breaks pick 6 (crossfade in place).** 280ms is also the slowest thing in the app. | 160ms opacity, no transform. |
| Hover a tab | Background and colour 120ms `--ease`. | Are.na: instant. | Fine. | None. |
| Open the palette | Scrim fades 140ms; palette `pop` 200ms: scale 97.5% and up 8px. | Linear: a frame or two, a fade. | Acceptable; the travel is unnecessary. | Fade 140ms only. |
| Escape in the palette with text | First Escape clears the text, the second closes. | Linear: Escape closes. | A surprise for people with Linear's hands. | Escape closes; Backspace clears. |
| Open the add menu (+) | Menu `pop` 220ms on `--spring` (overshoots); the + rotates 45° on `--spring` 250ms. | Linear: fade. Figma: sheet. | **Springs. Against the picks.** | 160ms fade from the button, no overshoot; the X can crossfade. |
| Right-click menu, project switcher, teams | `pop` 220ms on `--spring`. | Linear: near-instant fade. | Springs on every menu. | Same fix, one token. |
| Selection bar | `up` 300ms on `--spring`, travels 14px. | Things: rises, no bounce. | Spring. | 180ms ease, 6px, fade. |
| Toast | `pop` 300ms on `--spring`; lasts 2.6s to 7s; centred near the top on desktop, over the work; outlives a change of screen; no close. | Bluesky: at the foot, Undo, gone. | Lands on the next screen; covers names; bounces. | Foot of the window, fade, close on navigation, an X when it has an action. |
| Drag and drop (carry) | `carry-in` 160ms `--ease` scale 90% to 100%; a pill says where it will go; Undo toast after. | Raindrop: drag ghost, no label. | **Ahead.** The pill is the best drag feedback of any of them. | Keep; drop the scale. |
| Keyboard focus | Accent outline on rows and buttons, accent ring on the block the keyboard is on; focus never hidden. | Linear: similar. | Fine on desk. On phone the ring stays on a tapped tab. | `:focus-visible` only, never after a tap. |
| Scroll down (dock) | Dock slides away (300ms transform, 220ms opacity), back on the way up. | Bluesky: bottom bar stays. | Fine on desk. | Keep. |
| Loading | No skeletons anywhere. Pictures pop in as they decode; the web app shows a blank page before the gate (about 0.7s locally). | Are.na: grey tiles and blur-up. Bluesky: skeleton rows. | **Missing** (`MOBILE-REFERENCE.md` rule 4). | Mats in the grid's shape while a project loads; a blurred tiny version of each picture first. |
| Empty to filled | The empty project's "ways in" swap to the grid in one frame. | Notion: the page grows. | Abrupt but quiet. | Crossfade 200ms. |
| First run | Words rise 10px; a capture lands with `ob-land` 750ms on `--spring` from 95% and 22px down; the why settles on `--spring`; a caret breathes forever (1.1s loop). | Bluesky: plain fades. | **A drop and a spring: exactly what pick 4 turned down. 750ms is long.** | Fade 200ms; caret blink only while focused. |
| Reduced motion | Everything off, nothing waits on an animation. | Varies. | **Ahead.** | Keep. |

**The system under it:** twelve durations in use (120, 140, 150, 160, 180, 200, 220, 250, 280, 300, 340 and 750ms) and three curves (`ease`, `--ease`, `--spring`). `BRAND.md` still says "short, springy"; `TASTE.md` says quiet and wins. Make it two durations (120ms for hover and press, 200ms for anything arriving), one curve (`--ease`), opacity and colour only on content, and delete `--spring`. That one change fixes most rows above.

### 2.3 Phone touch details

- No pressed state on blocks, tabs or rows; a hover hairline stays after a tap.
- A green focus ring remains on the tapped bottom-bar tab (see the phone pair).
- Tabs scroll sideways and clip a word ("Evolution", "Everythi"); the project's facts row clips mid-word ("Sources come in from Ghast c") with no fade.
- Six targets in the bottom bar with + inside it; the reference (and our own `MOBILE-REFERENCE.md`) is four labelled tabs plus one floating add.
- The add sheet has no Camera or Photo library; on a phone those are the main way in.
- Views can't be swiped between (Bluesky's feeds can).
- The theme control in the account sheet touches the right edge.

---

## 3. Flows, counted and timed

| Flow | Ghast | Reference | Note |
|---|---|---|---|
| Launch to first screen | 1.5s (desktop, cold, test machine) | Figma Android: a splash, then the welcome | Even. |
| First run, start to inside the project | 15s scripted, 8 clicks, 1 gesture, 2 lines typed | Bluesky sign-up: several screens | Short and done by doing. Ahead in spirit. |
| Capture with a why (desktop) | Double-tap, drag, type, Enter: 3 moves; the island asks about a second after the drag ends | Are.na: open composer, pick kind, type, pick channel, Next: 5 moves, never asks why | **Ahead of every reference.** The second before the island asks is felt; aim under 300ms. |
| Capture with a why (web) | 5 clicks and a second page, 9s scripted | Things quick entry: 1 card | The composer has no why field. |
| Open a block | 1 click, 213ms to the picture | Are.na: 1 click, 1155ms (network) | Ahead on speed. |
| Search to a result | Ctrl K, 165ms to the palette, results as you type | Linear: same. Are.na: a page | Ahead of Are.na, even with Linear. |
| Account to app (web) | 462ms | Not measured (needs an account) | Quick. |
| Ten files to the grid (web) | 236ms | n/a | Fast. |
| Share a room | Three controls (Share, Agents, Share with a team), reach in grey lines | Figma: one dialog, one sentence | Slower to understand, not to do. |

---

## 4. Every gap

| # | Reference | Screen or flow | What they do | What we do | Why it matters | Fix | Effort | Priority |
|---|---|---|---|---|---|---|---|---|
| 1 | Are.na channel | Project grid | Work sits on paper at its real shape, no mat; captions under | Every capture on a grey 4:3 mat with 14px of it round the picture | Owner's pick 3 (flat, hairline, no mat) is decided and not built; mats halve the density | Remove the mat; picture square-cornered with a hairline on paper; words cards keep a hairline | M | P0 |
| 2 | Figma file browser | Library | True thumbnails in a frame | Inbox a flat blue slab; a dark capture a black slab; team space a navy slab | Owner's pick 1 not built; reads as unfinished | Cover = latest four captures at their shapes; empty = dashed tile with "Nothing yet. Drop something in." | M | P0 |
| 3 | Bluesky, Raindrop | View changes | Instant, or a fade | 280ms fade plus 6px slide on every tab, block and settings | Pick 6 (crossfade, no sliding) | Opacity only, 160ms | S | P0 |
| 4 | Linear, Bluesky | Menus, + menu, toasts, selection bar | Fade, no overshoot | `--spring` overshoot on all of them; + rotates on a spring | Picks: no springs | One 160 to 200ms `--ease` fade; delete `--spring` | S | P0 |
| 5 | (owner's pick 4) | A capture arriving | Fades in | Nothing; it appears | Decided and missing | 200ms opacity on new blocks | S | P0 |
| 6 | (owner's pick 5) | Timeline prints, start tiles, swatches, room cover | Edge darkens only | Lifts of 1 to 3px; the room cover zooms | Decided: no lift, no lean | Edge darkens, colour only | S | P0 |
| 7 | Bluesky Android | Phone: tabs and facts | Scroll with whole words, a fade at the edge | Cut mid-word, no fade | Reads as broken | Fade mask at the right edge; facts wrap | S | P0 |
| 8 | Bluesky, Figma Android | Phone: bottom bar | 4 or 5 labelled tabs, one floating add | 6 targets, + in the bar | Our own phone rule 1 | Library, Search, Inbox, You; + floats | M | P1 |
| 9 | Bluesky | Phone: touch | Grey fill under the finger; no sticky hover; no leftover rings | No `:active`; hover sticks; focus ring stays | Feels dead to the thumb | `:active` fill; hover in `@media (hover: hover)`; `:focus-visible` only | S | P0 |
| 10 | Bluesky, Are.na | Loading | Skeletons in the content's shape; blur-up pictures | None; pictures pop; a blank page before the gate | Phone rule 4; perceived speed | Grey mats while loading; tiny blurred picture first | M | P1 |
| 11 | Bluesky iOS onboarding, Figma welcome | First run | The product visible, or one drawing of the brand's shapes | A flat orange field around one capture; a 750ms spring drop | First impression; pick 4 | Show the example project's real cover and a capture-with-why as the picture; fade, no drop | M | P1 |
| 12 | Things quick entry | Web capture | One floating card holds it all | Composer has no why; why needs the block page | The core job, on the web | Add a why line under the note or link, optional, Ctrl Enter keeps both | S | P0 |
| 13 | Bluesky saved toast | Toasts | At the foot, Undo, gone; close on navigation | Top-centre over work; outlives a screen change; no X | Covers names; looks like it belongs to the next page | Foot, fade, clear on navigation, X with actions | S | P1 |
| 14 | Notion welcome | Memory, new person | A first page to do things on | Seven empty sections | The idea of the product is invisible at the start | Show the example's memory, labelled as the example, until the person's own has three principles | M | P1 |
| 15 | Linear document | Standards view (branch) | One title, the page is the document | Name three times, green eyebrow (a hated AI tell), four boxed buttons, ink Publish | It is the clearest expression of Ghast and the next thing to ship | One title; actions in one "Share" menu; Publish in the accent | S | P1 |
| 16 | Figma share settings | Sharing a room | Who can see it, in one sentence; one link | Share, Agents, Share with a team as three controls | Trust: people must know who sees what | One sheet: "Only you / Your team / Anyone with the link", then agents under it | M | P1 |
| 17 | Are.na block | Block page | Picture fills the left column | Picture small and centred in empty paper | The work should be the loudest thing | Fit the picture to the column, top-aligned | S | P1 |
| 18 | Sublime related | Block page | Related shows at once | "Nothing sits near this one yet" with 16 siblings | Looks broken; Sublime's best moment | Fall back to same project, same week | S | P1 |
| 19 | Linear Move to | Context menu | Filter field on destinations, keys on rows | Plain list; keys on 3 of 10 rows | Fine with two projects, slow with twenty | Filter at the top of Move to and Connect to room; keys in grey on every row that has one | S | P2 |
| 20 | Are.na search | Search | A results page with Where, Types, Fields, Order | Palette only; letters matched out of order ("pop" finds "presentation") | Finding a capture by memory is half the product | Enter on a query opens a results page in the grid; word-start matching ranks first | M | P1 |
| 21 | Bluesky composer alt text | Accessibility | Alt text asked for each picture | Alt is the file name ("filter-v1") | Screen readers read file names | Alt from the title and why; an alt field on the block page | S | P2 |
| 22 | Are.na channel | Project header | Name, facts as words, the work | Huge name plus a 600px cover band at the top right; four pieces above the fold | Density | Cover band to the height of the name, or gone in the grid view | S | P1 |
| 23 | Are.na dark | Dark covers | Black paper, hairlines | Brown frame on covers; navy link card; bright selection ring | Glare in the dark | Frames to a hairline; link card on `--card` | S | P1 |
| 24 | Raindrop | Link card | A real thumbnail of the page and its domain | A pale blue box with the domain twice | Looks like a placeholder | Page picture when there is one; otherwise words on paper | M | P2 |
| 25 | Figma Android settings | Phone settings | Account row, chevron rows, a sub-page each | The desk page with clipped sideways tabs | Phone rule 2 | Rows with chevrons; each section its own page | M | P1 |
| 26 | MOBILE-REFERENCE add | Phone add sheet | Camera, photo, file, link, note, voice | Note, link, files | The phone's main ways in are missing | Camera and Photo library rows (file input with `capture`) | S | P1 |
| 27 | Linear | Palette Escape | Closes | Clears first, closes second | Muscle memory | Escape closes | S | P2 |
| 28 | (system) | Motion tokens | One or two durations, one curve | 12 durations, 3 curves; `BRAND.md` still says "springy" | Inconsistency is felt even when not seen | Two durations, one curve; update `BRAND.md` Motion | S | P0 |
| 29 | Bluesky inline banner | Every page | An inline banner with an icon, two lines and an X | Explanations as long grey paragraphs ("Sources come in from Ghast on a computer") | Succinctness is a stated taste | Banner, once, closable | S | P2 |
| 30 | Figma coach mark | First use of a view | A tip that points at the thing, once | None after the first run | Phone rule 6 | One tip for the island, one for the palette | S | P2 |
| 31 | Cosmos | Fun | One small living detail, colour search | The ghost appears rarely; nothing playful in the daily screens | The owner's bar: fun | One living detail in the dock (the ghost blinks when a why lands), nothing else | S | P2 |
| 32 | Things | Library "today" | Today: what is waiting | Inbox count badge on the dock only | Where to start each day | "Waiting for a why" row at the top of the library | M | P2 |

---

## 5. Where Ghast is ahead

- **The island.** Double-tap, drag, the why asked in place, Enter. No reference asks why at all; none is three moves.
- **The why as type.** A person's words in a serif italic under the work is more beautiful than any reference's captions.
- **Open a block in 213ms**, five times faster than Are.na's live block page, and the grid remembers which one you came from.
- **The palette.** Keyboard-first, thumbnails and whys in the results, a footer of keys, Ask in the same field. Even with Linear, far ahead of Are.na and Sublime.
- **Drag and drop.** The pill that says where a carried stack will land, then Undo. Better than Raindrop's.
- **Keys.** A `?` sheet, go-to keys, arrows and Space on every grid.
- **Settings.** As clear as Linear's, with accent switches.
- **Reduced motion.** Everything off, nothing waits.
- **Trust.** "No model wrote it", "Nothing of yours is in it until you share it", "See what's sent" for agents: plainer and more checkable than any reference.
- **The context menu**, fixed since the cookbook: ten rows in four groups.

---

## 6. The top fifteen fixes, in order, and where they stand

Status at the final check (December 2026). **Fixed** means built, seen in the screenshots and held by a test.

1. **One motion system** (gaps 3, 4, 28). **Fixed.** Two durations for content (`--t-quick` 120ms for hover and press, `--t-gentle` 200ms for anything arriving), one curve, `--spring` deleted, content only fades; `BRAND.md`'s Motion matches `TASTE.md`. The longer tokens left are for the island's recording dot and a why settling in, both off with reduced motion.
2. **No mats** (gap 1). **Fixed.** Captures flat on paper with a hairline, at their shapes.
3. **Library tiles as covers** (gap 2). **Fixed.** Latest four captures; a dashed empty tile with one line. A words card is cut at a word and fades at its foot.
4. **No lifts, no zoom** (gap 6). **Fixed.** Prints, start tiles, swatches and the room cover answer with their edge only.
5. **A capture fades in** (gap 5). **Fixed.**
6. **A why in the web composer** (gap 12). **Fixed.**
7. **Phone touch and clipping** (gaps 7, 9). **Fixed.** `:active` fills, hover only where there is hover, `:focus-visible` rings only, fades on scrolling rows.
8. **Phone bottom bar of four plus a floating add** (gap 8), with Camera and Photos (gap 26). **Fixed.**
9. **Skeletons and blur-up** (gap 10). **Partly.** Still skeletons in the content's shape after 300ms; no blurred picture first.
10. **First run's picture** (gap 11). **Fixed.** The example's real capture and its why; fades, no drop.
11. **Toasts at the foot, gone on navigation** (gap 13). **Fixed**, with an X when a toast has an action.
12. **Standards view, calmer** (gap 15). **Fixed.**
13. **One sharing sheet** (gap 16). **Fixed.**
14. **Block page picture fills its side, Related never empty** (gaps 17, 18). **Fixed.**
15. **A search results page** (gap 20). **Fixed.**

What is open now, in order:

1. **Move to and Connect to room have no filter** (gap 19). S, P2.
2. **Blur-up pictures** (the rest of gap 10). M, P2.
3. **Lines left on the library**: the rule under the title and above Examples; the block page's facts as ruled rows. Separate with space (TASTE). S, P1.
4. **The project's cover band** still pulls the eye from the name at desk size (gap 22). S, P1.
5. **The room's Share button is ink**; the Standards view's Publish is the accent. One primary colour. S, P2.
6. **The first run's Begin shows its focus ring at rest.** `:focus-visible` only. S, P2.
7. **The shipped examples name a model and the old product in their own words** ("A Claude build…", "inside Margin"), and the library shows them first. Reword the example captures. S, P1.
8. **One living detail** (gap 31) and **coach marks** (gap 30) are not built. S, P2.

---

## 7. What the second pass built (December 2026)

- **Standards view** (gap 15): the name once (no band over the document, no label over the title), a flat palette strip under the title, Copy, Markdown and Page as quiet words, Publish the one button, in the accent. Sections set apart by space, their names kept in view as the page scrolls. The published page is the same document, with "Standards by …" under the title.
- **One sharing sheet** (gap 16): a project, a room and the standards open the same sheet (`views/share.tsx`). It says who can see the thing in one sentence (`core/share.ts`, "You and Studio North can see this project."), then who can open its page with its link, the teams that have it, and what agents are handed. Share, Agents and Share-with-a-team are gone from the room.
- **Block page** (gaps 17, 18): the picture fills its column from the top at its real shape; Related falls back to the same project by theme, direction and time (`relatedOrNear`), so it is never empty while there is more.
- **Search** (gap 20): a page of results (`views/find.tsx`, `core/find.ts`) with filters for kind, project, a why and date; a word's start ranks first, then the reasons, then inside a word, then letters in order. Enter in the search field opens it; the palette offers it first when the best match is a capture, and on Shift Enter.
- **Palette Escape** (gap 27): closes at once; the `esc` chip is gone from the field.
- **Memory for a new person** (gap 14): until their own has three principles, three from the example are shown, labelled.
- **Phone settings** (gap 25): rows with a chevron, each a page of its own.
- **Library "today"** (gap 32): "Waiting for a why", what was kept in the last two weeks without one.
- Raised from merely correct: Decisions leads with the log when there are no directions; Settings chooses how much Ghast does as the sharing sheet chooses a reach; Everything says what it holds; the band and the web gate underline no link.

---

## 8. The final check (December 2026)

- **Checks run** on the final tree, all green: `tsc` clean; every unit test; `node build.mjs`; every `test/e2e*.cjs` under xvfb; `scripts/audit.cjs` light and dark with nothing found; the site's build, its test and the overflow walk at every width.
- **Fixed in the check:** the sync and gaps tests read the page a moment before it had caught up with the archive (a room's page goes before the room forgets its address; the examples go before the library redraws), so each now waits for the page and then asserts the same thing; the sync test read the sharing sheet's sentence before the room had forgotten its address (the page goes first), so it now waits for the sentence; a words card on a cover was cut mid-word ("laptop-siz") and now ends at a word and fades; link cards were a pale blue box with the address twice, now words on the card with the address once; four links were underlined at rest (a link, the way to an example's memory, the prompt for what a project is, the way to the computer), now only on hover, and a test holds it.
- **Side-by-sides and a 30-second walk** (library, a project, hovering and opening a block, search, Standards, sharing) are kept outside the repository, as the cookbook's references are.
