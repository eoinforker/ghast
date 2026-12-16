# Every surface, against the reference (December 2026)

A screen-by-screen, motion-by-motion, asset-by-asset pass. References are the shipped apps:
**Are.na** (plain, content-first), **Cosmos** (dense, image-led, search-forward), **Pinterest**
(loud, fast, high-contrast). Verdict per row: **out** = Ghast is ahead; **=** level; **gap** =
behind, with the fix.

## 1. Screens

| Screen | Best reference | What the reference does | Ghast now | Verdict |
|---|---|---|---|---|
| Web gate | Figma welcome | One drawing of the product, one line, two buttons | Headline, form, three real captures with a why, four papers | **out** (more honest, real work) |
| Explore | Cosmos Explore | Search pill, topic chips, dense masonry, save badge | Search pill with image + colour loupe, fading topic row, curated gardens, masonry, keep on hover | **=** on model; Ghast has real work, Cosmos has more density |
| Curated garden card | Are.na channel card | Name, owner, count, age | Collage of three at true shapes, name, count, note snippet | **out** on the cover; **gap** on owner/age (only on the room) |
| Room (published) | Are.na channel | Title, byline, facts, grid, connections | Title, byline, facts, grid or board, feed, notes | **=** ; notes now close the last gap |
| Room notes (new) | Are.na comments | Comments under a block, with authors | One line under the room, with a handle, zero-script form | **out** (quieter, no counts) |
| Slides (new) | Are.na `/slides` | One block per screen, speaker notes | One capture at a time at its own shape, why in the serif, arrows | **=** (no speaker-notes export yet) |
| Block page | Are.na block | Picture fills its column, connections as rows | Picture left, facts right, related, provenance rail | **out** on facts; **gap** on connections rendered as rows |
| Library | Figma file browser | True thumbnails in frames | Covers of latest four, Inbox first | **=** |
| Project grid | Are.na channel | No mats, real shapes, eight above the fold | Same, with whys in italic | **out** on the why |
| Timeline | Things Today | Calm list, one action per row | Days, prints, whys, zoom | **=** |
| Palette | Linear command menu | Instant, exact, filters | Keyboard-first, thumbnails, whys, Ask | **out** |
| Settings | Linear settings | Ruled rows, chevrons on phone | Cards on desk, rows on phone | **=** |
| Share sheet | Figma share | Who can see it, in one sentence | One sheet, one reach, one link | **=** |
| Phone explore | Cosmos phone | Search, chips, two-up | Search, chips, two-up, floating add | **=** |
| Phone room | Bluesky profile | Banner, name, line, tabs | Name, note, actions, work | **=** |
| First run | Bluesky iOS | One question, product behind it | Real capture, why, five steps | **=** |
| Dark | Are.na dark | Black paper, hairlines | Same, one accent | **=** |

## 2. Motion

One system, read from the sheets: `--t-quick 120ms`, `--t-gentle 200ms`, `--t-instant 0ms`,
`--ease cubic-bezier(.2,.8,.2,1)`, `--ease-swap`, `--ease-exit`. No springs, no overshoot.

| Interaction | Reference | Ghast | Verdict |
|---|---|---|---|
| View change | Are.na instant, Bluesky instant | Crossfade in place, 200ms | **=** |
| Hover a capture | Are.na no change | Edge darkens only | **out** (more feedback, still quiet) |
| Press | Are.na no change | Fill steps darker, no shrink | **=** |
| Capture arriving | - | Fade in, 200ms | **out** |
| Menu / sheet | Figma fade | Fade, 160-200ms, one shadow | **=** |
| Slides change | Are.na instant cut | Crossfade 200ms | **=** |
| Reduced motion | - | Nothing travels, fades stay | **out** |

## 3. Brand assets

| Asset | Reference standard | Ghast | Verdict |
|---|---|---|---|
| Mark | Are.na's asterisk, Cosmos' rosette, Pinterest's P | Drawn ghost, one weight, works at 16px | **out** on distinctiveness |
| Wordmark | Pinterest custom, Are.na lowercase | Inter tight, still (no tilt) | **=** |
| Icon | Cosmos ink tile, Are.na white | Ink tile, quiet ghost | **=** |
| Favicon / touch | Both ship a full set | `favicon.svg`, 180/192/512, maskable | **=** |
| Social card | Pinterest dynamic, Cosmos static | Static `og.png` + dynamic per room, person, join, block | **out** |
| Titles & descriptions | Both tuned per page | Tuned per page; one promise on every surface | **=** |
| Type | Pinterest proprietary, Are.na system | Inter / Allo / Newsreader / Paper Mono, all SIL OFL, licences beside them | **out** on licensing clarity |
| Papers | Cosmos one theme, Are.na dark default | Four papers + system, AA contrast | **out** |
| Empty states | Are.na plain, Pinterest illustrated | One line, one action, ghost only where allowed | **=** |
| Share card text | Pinterest loud | "Tended with Ghast", no counts | **out** on restraint |
| Splash / app icon | Both | Splash light/dark, Android adaptive icon | **=** |

## 4. Changed in this pass

- **Explore opens with a garden.** The lead curated garden is a 21:9 three-plate spread with its
  name at display size, its note and its count, before the shelf of the rest. The shelf cards are
  wider (316), section heads larger, the topic row fades at both edges.
- Every public page takes the larger scale: page titles up to 108px, statements to 31px, plates
  three across at 340 minimum, cover titles 19.

- Topic chips fade at both edges instead of being cut (the one thing Cosmos does better on Explore).
- Notes on a published room, shipped (see `009`).
- Slides, shipped as a project view.
- The promise is one line everywhere (`COMPETITIVE.md` §4).

## 5. Still behind, in order

1. **Connections as rows** on a block page (Are.na). Data exists (`core/links.ts`); the page shows a rail, not runs of text.
2. **Owner and age on a garden card** (Are.na): add the byline under the name in `chan()`.
3. **Speaker notes** on Slides, exportable, for the Are.na `/slides/notes` parity.
4. **A visible search field in the library head** (Cosmos) while keeping the palette as the keyboard path.
