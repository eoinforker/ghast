# Motion and interaction: the specification

How every state in Ghast moves, for the app (desktop and web) and the site. Exact enough to implement without guessing. `docs/TASTE.md` wins where this disagrees; this file is the motion half of it made concrete. The live specimen is `site/lab/motion.html` (serve the repository root, open `/site/lab/motion.html`, hover everything).

## 1. Principles

1. **Motion answers the person.** Pointer, key, scroll, drop, save. Nothing moves on its own except the one small living detail (the ghost) and the one slow marquee on the site.
2. **Fades and colour, not travel.** New things fade in. Hover darkens an edge or a fill. Views crossfade in place. No springs, no lifts, no leans, no slides on content (picks 4, 5, 6).
3. **Only what floats may ease in.** A menu, popover, sheet, the island and the selection bar may add a few pixels of scale or rise to their fade. Nothing else carries a transform.
4. **Short.** Three durations do almost everything: 0, 120 and 200ms. Nothing in the interface is longer than 200ms; the site's scroll reveal (600ms) is the only exception, and it is tied to the reader.
5. **Exits are quicker than entrances.** Leaving is always 120ms, opacity only.
6. **Nothing waits on an animation.** Content is readable, clickable and focusable from the first frame of any transition.
7. **Delight is in what you find, not in what flies.** Wit comes from words, the ghost's eyes, the file name, a reason typed back (section 5).
8. **Still when asked.** Under reduced motion every transform and scroll-linked effect is gone; colour and opacity changes stay, capped at 120ms (Apple's own rule: replace motion with a dissolve).

**Built (December 2026).** Sections 2 and 3 are in the app, the web app, the public pages and the site, and `test/motion.test.ts` holds them: no spring or overshooting curve, no hover or press that moves content, no raw duration outside the token blocks, every hover inside `@media (hover: hover) and (pointer: fine)`, the focus ring for the keyboard only. Two names differ from the first draft: the floating keyframe is `rise-in` (the brand test keeps a keyframe called `float` out), and the press is one darker fill everywhere (3.3). One finding changed 3.13: while a View Transition runs, Chromium gives every click and hit test to the page root, so a click or a drop in those 200ms lands nowhere, and the change itself waits a frame for the transition to begin (principle 6 says nothing waits). So in the app a change of view is made at once and the new view comes up from the paper over `--t-gentle --ease-swap` where it is (`crossfade` in `motion.ts`, `.content.view-in`): the opacity version of the crossfade, with no slide. The site keeps cross-document View Transitions for its page changes (3.14), where neither matters. Not yet built: skeletons and blur-up (3.12), busy buttons and field errors (3.2, 3.5), the toast's in-place word swap (3.11), long press and haptics (3.23), the sleeping ghost waking (5.6), and the counted lines of 5.4.

## 2. Tokens

Defined once in `ghast/src/renderer/styles.css` `:root` and mirrored in `site/public/assets/site.css` `:root`. Nothing outside these two blocks may write a raw duration or a `cubic-bezier`.

### Durations

| Token | Value | Use |
|---|---|---|
| `--t-instant` | `0ms` | Focus ring, selection, menu-row highlight, drop-target under the pointer, theme switch, press-down on touch, tab bar on a phone. |
| `--t-quick` | `120ms` | Hover in and out, press release, colour changes, a menu or popover opening, **every exit**, disabled to enabled, a tab's pill. |
| `--t-gentle` | `200ms` | Things arriving: a capture fading in, a view crossfading in, a sheet or dialog opening, a toast, the island, skeleton to content. |
| `--t-reveal` | `600ms` | Site only: a line coming up to full as it reaches the reader. |

Timers (not animation, but part of the feel): `--hold-saved: 1200ms` (the island's "Kept" before it fades), `--hold-toast: 4000ms`, `--hold-undo: 6000ms`, `--wait-skeleton: 300ms` (no skeleton for anything faster), `--wait-busy: 600ms` (no busy dot for anything faster), `--hold-long-press: 500ms`, `--intent-submenu: 120ms`, `--type-char: 28ms` (typed-back words; +180ms after `,` `.` `—`).

### Easings

| Token | Value | Use |
|---|---|---|
| `--ease` | `cubic-bezier(.2, .8, .2, 1)` | Everything that arrives or answers (strong ease-out; most of the change lands in the first third). Unchanged from today. |
| `--ease-swap` | `cubic-bezier(.4, 0, .2, 1)` | Things that change in place: view crossfade, theme-independent colour swaps, the tab pill, determinate progress. |
| `--ease-exit` | `cubic-bezier(.4, 0, 1, 1)` | Leaving: menus, sheets, toasts, the island. Reads quicker than its 120ms. |
| `linear` | | Only for scroll-linked effects, the marquee and typed text. |

`--spring` is retired. During migration it is redefined as `--spring: var(--ease);` so nothing bounces even where a selector has not been changed yet; when the migration list is done, delete it. `--t` (220ms) becomes an alias of `--t-gentle` and is then deleted. `--spring-soft` (`cover.css:9`) is deleted.

### The two distances

Only floating things use them, and both go to zero under reduced motion:
- `--rise: 6px` (a sheet, the island, the selection bar come up this far as they fade in).
- `--grow: .98` (a menu or popover starts at this scale from its origin).

```css
:root {
  --t-instant: 0ms; --t-quick: 120ms; --t-gentle: 200ms; --t-reveal: 600ms;
  --ease: cubic-bezier(.2, .8, .2, 1);
  --ease-swap: cubic-bezier(.4, 0, .2, 1);
  --ease-exit: cubic-bezier(.4, 0, 1, 1);
  --rise: 6px; --grow: .98;
}
@keyframes fade-in { from { opacity: 0; } }
@keyframes fade-out { to { opacity: 0; } }
@keyframes rise-in { from { opacity: 0; transform: translateY(var(--rise)); } }
@keyframes grow-in { from { opacity: 0; transform: scale(var(--grow)); } }
@media (prefers-reduced-motion: reduce) {
  :root { --t-gentle: var(--t-quick); --t-reveal: 0ms; --rise: 0px; --grow: 1; }
  html { scroll-behavior: auto; }
  ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation-duration: 0s !important; }
}
```

These four keyframes replace all fifteen in the app today (`rise`, `pop`, `up`, `hop`, `lit`, `ob-in`, `ob-land`, `ob-settle`, `carry-in`, `commit-in`, `sheet-out`, `scrim-out`, `fade`, `draw`, `breathe` keeps one use, see 3.12).

## 3. Every state

"In / out" means entering and leaving the state. RM is reduced motion. Hover rules are written inside `@media (hover: hover) and (pointer: fine)` so a phone never shows a stuck hover.

### 3.1 Link
- **Hover:** colour `--ink2` to `--ink` (app); underline colour `--line-2` to `--go` (site). In `--t-quick --ease`, out `--t-quick --ease`.
- **Press:** none beyond hover.
- **Focus-visible:** the ring (2px `--g-deep` app, `--go` site, offset 2px) appears in `--t-instant`. Never animated.
- **Visited:** no change. RM: same (colour only).
- No arrow nudges. `site.css` `.others a:hover i` moving 3px and `surfaces.css` `.f-link:hover svg` moving 2px are removed; the arrow darkens instead.

### 3.2 Button (`.btn`, `.pill`, `.soft`)
- **Hover:** fill one step darker (`--paper` to `--fill`, `--fill` to `--fill2`, primary `--ink` to `--ink2`, site `.pill.go` `--go` to `--go-hover`). `--t-quick --ease` both ways.
- **Press (`:active`):** fill one more step, `--t-instant` in, `--t-quick` out. **No scale.** Inline buttons sit in content; they do not move.
- **Focus-visible:** ring, `--t-instant`.
- **Disabled:** `opacity: .4`, `cursor: default`, no hover. Becoming enabled (a field filled in) fades to 1 in `--t-quick --ease`, so the person sees it wake.
- **Busy:** the label swaps to its -ing word ("Saving…", "Signing in…") with a `--t-quick` crossfade; the button's width is frozen at its idle width (`min-width` set from `offsetWidth` before the swap) so nothing reflows; `pointer-events: none; aria-busy="true"`. If still busy after `--wait-busy` (600ms) a 6px dot appears left of the label and breathes (3.12). On success the label swaps to the past tense ("Saved") for `--hold-saved`, then back. On failure it swaps back at once and the error appears (3.5).
- **Site soft button (`.soft`):** a bright photograph and a thin veil of the page's colour crossfade in under the word, `opacity` in `--t-swap` (180ms) `--ease-hover`, the same both ways; the word keeps its colour throughout, so it never sinks into the picture. Press: the veil one step darker at once. No circle opening from the pointer, no lean toward it (decided after the picks: a shape that follows the pointer is the lean in another form). Measured: Sublime's "try sublime" fades its picture in over 150ms (5 frames at 30fps, 85% of the change in the first two) and out in 100ms.
- RM: colour and opacity only, as above; the soft button shows the photograph as a plain `--t-quick` fade with no circle.

### 3.3 Icon button and floating controls (`.icon`, `.round`, `.fab`, `.dock .tile`, `.jump`)
- **Hover:** fill appears (`transparent` to `--fill2`), icon `--ink2` to `--ink`. `--t-quick --ease`. **No scale on hover** (today `.round:hover` 1.05, `.fab:hover` 1.06).
- **Press:** the same as every other control: one press treatment everywhere, the fill one step darker in `--t-instant`, back in `--t-quick --ease`. What floats presses to a solid fill (`--press-solid`, `--press-ink`) so the work never shows through it. No scale, here or anywhere.
- **Focus-visible:** ring, `--t-instant`.
- **Toggled on (`.on`):** pale pill fill appears in `--t-quick --ease-swap`.
- RM: no scale; fill only.

### 3.4 Pill, chip, tab, segment (`.chip`, `.tabs button`, `.seg button`, `.pal-kinds button`)
- **Hover:** fill `--fill2`, text `--ink`. `--t-quick --ease`.
- **Press:** fill one step darker, `--t-instant`. No scale (today `.chip:active` .97, `.tabs button:active` .96, `.jump:active` .97).
- **Selected:** the pale pill and ink text arrive in `--t-quick --ease-swap`. The pill does not slide between tabs; it fades in place on the new one while it fades out on the old one.
- **Removable chip:** the × appears on hover in `--t-quick`; removing fades the chip out in `--t-quick --ease-exit`, then the row closes instantly.
- RM: unchanged (colour only).

### 3.5 Input, search, the why field
- **Hover:** hairline `--edge` to `--ink3`, `--t-quick`.
- **Focus:** hairline to 1.5px `--ink` (`box-shadow: inset 0 0 0 1.5px`), `--t-quick --ease`. The placeholder stays until the first character, then goes in `--t-instant`.
- **Typing:** nothing moves. No counters ticking, no live validation while typing.
- **Error (on submit or on blur):** hairline to `--del` in `--t-quick`; a one-line message fades in under the field in `--t-gentle --ease` with `role="alert"`. **No shake.** Typing again clears the colour in `--t-quick` and fades the message out in `--t-quick --ease-exit`.
- **Success where it matters** (a handle is free): a small ink tick appears at the field's right in `--t-quick`.
- RM: unchanged.

### 3.6 Capture (a block, mat or thumb in a grid, on the map, in a strip)
- **Hover:** only the edge darkens: the picture's hairline `--line` to `--ink3` (`box-shadow: 0 0 0 1px`), `--t-quick --ease` both ways. A word card's hairline the same. The hover affordances (select dot top left, star top right, 24px) fade in `--t-quick`. **No lift, lean, scale or shadow** (pick 5).
- **Press:** none; a click opens.
- **Focus-visible:** the green ring, `--t-instant`, following the mat's shape.
- **Selected:** 2px `--g-deep` ring and the select dot filled, `--t-instant` (selection is a fact, it must be there before the next keypress).
- **Banding (rubber-band select):** the band is a 1px `--g` hairline with 8% `--g` fill, drawn 1:1 with the pointer, no easing; captures inside it take the selected state in `--t-instant`.
- **Dragging (source):** `opacity: .35` in `--t-quick` (3.17).
- **Drop target (a project, room, group or the grid between two captures):** hairline to `--ink` and fill to `--tint` in `--t-instant` in, `--t-quick` out. The insertion point between captures is a 2px `--g` line, `--t-instant`.
- **Arriving (pick 4):** opacity 0 to 1 in `--t-gentle --ease`. No drop, no spring, no rise. The grid makes room instantly (no layout animation).
- **Leaving (deleted, moved away):** opacity to 0 in `--t-quick --ease-exit`, then the grid closes the gap instantly.
- **Opening (to the block's page):** a `--t-gentle` view crossfade (3.13). No zoom from the cell.
- RM: arriving and leaving stay as fades (now 120ms); everything else is colour.

### 3.7 Project and room covers on a shelf (`.proj .cover`, `.chan-card`, `.start .tiles button`)
Same as a capture: the edge darkens, `--t-quick`. Remove `translateY(-3px)` on `.start .tiles button:hover` and `.source:hover`, `scale(1.02)` on `.chan .chan-cover:hover img`, `translateY(-1px)` on `.st-swatches > *:hover`, and the press scales on `.chan-card`, `.source` and `.start .tiles button`.

### 3.8 Menu and context menu (`.pop`, `.pop.menu`, `.pop.menu.sub`, `.choose-list`)
- **Open:** `animation: grow-in var(--t-quick) var(--ease)`, `transform-origin` at the trigger's nearest edge (a menu) or the pointer (a context menu), set through `--from`. Shadow `--sh-3` is there from the first frame. Measured: Figma's file menu on Android opens in about 120ms (three frames at 24fps, 80% in the first) and Linear runs its menus at 100 to 160ms.
- **Close:** `animation: fade-out var(--t-quick) var(--ease-exit) forwards`, opacity only, then removed. Closing by choosing an item: the chosen row keeps its highlight through the fade. Measured: Figma's menu closes in 80 to 120ms.
- **Item hover and keyboard:** highlight fill appears and leaves in `--t-instant`, both for the pointer and the arrows (today `.pop-row` has .08s in `chrome.css` and .1s in `cover.css`; one of them goes, both become 0). Keyboard focus and pointer hover are the same highlight; the last one to move wins.
- **Submenu:** opens after `--intent-submenu` (120ms) of hover or at once on → or Enter, with the same `grow-in` from the parent row's edge (`--from: 0 0`, today `craft.css:33` gives it .16s; it takes the token). Moving diagonally toward an open submenu does not close it (a 300ms safe triangle).
- **Typing to filter (Move to, Connect to room):** rows that stop matching go in `--t-instant`; the list does not animate its height.
- RM: `--grow` is 1, so it is a 120ms fade.

### 3.9 Sheet and dialog (`.scrim` + `.sheet`, `.settings`, `.palette` + `.pal-scrim`, `.quick` lightbox)
- **Open:** the scrim fades in `--t-gentle --ease`; the sheet `animation: rise-in var(--t-gentle) var(--ease)` (opacity and a 6px rise). Focus moves in on the first frame.
- **Close (any way: Escape, button, done):** scrim and sheet `fade-out var(--t-quick) var(--ease-exit)`, opacity only; the `useLeave` copy in `dialog.ts` already does this and keeps doing it with `ms = 120`. Today `sheet-out` also drops 8px and shrinks; remove the transform.
- **Settings, the focus page, studio:** these are pages, not sheets: they crossfade in like a view (3.13), no rise (today `rise .28s`).
- **Palette:** `grow-in var(--t-quick) var(--ease)` from its top centre; scrim `--t-quick`. It is summoned by a key and must feel instant.
- **Phone (web app under 700px):** a sheet is a bottom sheet with a handle. Open: `transform: translateY(100%)` to 0 in `--t-gentle --ease` (the one slide in the system, because it is where the finger will drag it). Drag on the handle or the sheet's top follows the finger 1:1; release past 30% of its height or faster than 0.5px/ms closes it in `--t-quick --ease-exit` from where it is; otherwise it returns in `--t-quick --ease`. Measured: Figma's comments sheet comes up in about 200ms (five frames, 58% in the first) and leaves in about 170ms.
- RM: a fade; the phone sheet appears in place with a 120ms fade and drag-to-close still works (it is driven by the finger).

### 3.10 Popover (account, offers, the map's panel: `.pop` dialogs, `.c-offer-look`, `.map-over`)
Exactly a menu (3.8): `grow-in var(--t-quick) var(--ease)` from the trigger, out `fade-out var(--t-quick) var(--ease-exit)`. Hover previews (`.c-offer-look`) open after 300ms of hover intent and close in `--t-quick` 150ms after the pointer leaves both the trigger and the popover.

### 3.11 Toast (`.toast`, `.toast.act`)
- **In:** `fade-in var(--t-gentle) var(--ease)`. Opacity only, no pop, no slide (today `pop .3s var(--spring)`). Bottom centre, 30px above the dock.
- **Hold:** `--hold-toast` (4s), or `--hold-undo` (6s) when it has an action. Pointer over it or focus in it pauses the timer; leaving restarts the remaining time.
- **Out:** `fade-out var(--t-quick) var(--ease-exit)`.
- **Stacking:** one toast at a time. A new message about the same thing updates the text in place ("Deleted 1" to "Deleted 3") with a `--t-quick` crossfade of the words only and restarts the hold. A message about something else replaces the toast: the old one fades out in `--t-quick` and the new one starts fading in 60ms later. Never two on screen. Errors that need action are banners in the page, not toasts.
- RM: unchanged (fades).

### 3.12 Waiting: skeletons, progress, busy
- **Skeleton:** shown only if the content is not there after `--wait-skeleton` (300ms). Static shapes in `--fill` at the real shapes of what is coming (mats at the grid's aspect, two grey lines under each). **No shimmer, no pulse.** Measured: Bluesky's phone skeleton rows do not move at all for the 1.5s they are on screen. Skeleton to content: the content fades in over the skeleton in `--t-gentle --ease`, then the skeleton is removed.
- **Determinate progress (import, export, `.q-progress`):** a 3px `--ink` bar, `transform: scaleX(p)` from the left, each step in `--t-gentle linear` (today `width .6s`). At 100% it holds 400ms and fades out in `--t-quick`.
- **Indeterminate:** no spinner and no looping bar. The words say what is happening ("Reading 214 files…", with a real count where there is one). After `--wait-busy` a single 6px dot breathes: `opacity 1 to .35, 1.2s ease-in-out infinite`. This is the one permitted loop in the app, and only while work the person asked for is running. One per screen. The recording dot (`.island .rec .dot`, `.island .say .dot`) is the same breathe. The status dot (`styles.css` `.dot.quiet, .dot.remind`, a 3s breathe that runs all day) stops breathing: it is a still dot.
- RM: the dot is still at full opacity.

### 3.13 Tab and view change (pick 6)
- **How:** `document.startViewTransition(() => flushSync(() => setTab(t)))`. The content area has `view-transition-name: content`; the bar, tabs and dock have their own names with `animation: none` so they never flicker.
  ```css
  ::view-transition-old(content) { animation: fade-out var(--t-quick) var(--ease-exit) both; }
  ::view-transition-new(content) { animation: fade-in var(--t-gentle) var(--ease-swap) both; }
  ::view-transition-old(root), ::view-transition-new(root) { animation: none; }
  ```
  Where View Transitions are not there, the new content runs `fade-in var(--t-gentle) var(--ease-swap)`.
- **Scroll:** each view keeps its own scroll position; coming back restores it without animating.
- **No slide** (today `.content` runs `rise .28s`, a 6px slide up; `.focus`, `.settings`, `.studio`, `.question`, `.line-detail`, `.askbar`, `#acct-adv` do the same).
- Measured: Bluesky's phone bottom tabs swap content in a single frame (no animation at all); Are.na's theme and view swaps are single frames too. A 200ms crossfade is the gentlest step up from instant that still reads as one place.
- RM: instant (View Transition durations are 0).

### 3.13a Controls on the site
The site's own two tokens, in `site.css` `:root` beside the shared ones: `--t-hover: 150ms` and `--ease-hover: cubic-bezier(.2, 0, 0, 1)`. Every hover on the site is a colour, a fill or an edge in `--t-hover --ease-hover`, both ways (measured: Sublime 150ms, Linear about 150ms, Figma 180ms). Every press is one step darker (`--fill` to `--fill-2` to `--fill-3`, `--go` to `--go-hover` to `--go-press`) in `--t-instant`. A capture's or a cover's edge darkens on hover; an accordion item that is not open fills on hover. Choosing an accordion item crossfades only its picture (`html.swapping` stills the root); the theme picker crossfades the page.

### 3.14 Page change on the site
- `@view-transition { navigation: auto; }` in `site.css`. The header bar has `view-transition-name: site-bar` and `animation: none`; the rest crossfades with the same two rules as 3.13 (old out `--t-quick`, new in `--t-gentle`). Browsers without cross-document View Transitions just navigate.
- In-page anchors jump; `scroll-behavior: smooth` only when the target is within one screen.
- RM: plain navigation.

### 3.15 Scroll reveal on the site
- **`[data-fade]`:** starts at `--dim` (`.38`: present and readable, only quieter; `.14` read as a ghost in the site audit, `docs/GAPS-SITE.md` gap 8) and comes to 1 in `--t-reveal` (300ms) `--ease` once, when its top passes 85% of the viewport height (IntersectionObserver `rootMargin: 0px 0px -15% 0px`). It never fades back. No rise. The manifesto's words fill from the same `--dim`. Measured: Sublime's own fades on sublime.app are `opacity .7s cubic-bezier(.4, 0, .2, 1)`.
- **Manifesto words:** scroll-linked fill, `animation-timeline: view(); animation-range: entry 30% cover 48%; linear`. Keep.
- **Hero stone:** scroll-linked rise of 9svh with a 1.06 scale on the sticky stage, linear. Keep: it is the one object that answers the scroll, and it never leaves its stage.
- **Marquee of reasons:** `roll 70s linear infinite`, paused on hover and on focus within. Keep: the one slow loop.
- RM: everything at full opacity from the start; the stone still; the marquee a static, wrapping row.

### 3.16 Empty to filled (a first capture appearing)
- The empty state (the ruled list of ways in, or the sleeping ghost, 5.6) fades out in `--t-quick --ease-exit`; the first capture fades in in `--t-gentle --ease` at its place in the grid, 60ms after. The page heading's count ("1 capture") changes in place without counting up.
- The first time only, the why under it settles into ink (5.5).
- RM: the same fades.

### 3.17 The capture island (`.island`)
- **Appear:** `rise-in var(--t-gentle) var(--ease)` at the bottom centre (today `transform .42s var(--spring)`). The field has focus on the first frame. The ghost inside it does not hop (today `hop .5s var(--spring)`); it opens its eyes (5.1).
- **Typing the why:** nothing moves. The field grows a line at a time with no animation. The hint under it ("⌘↵ to keep") is quiet and does not change.
- **Saved:** the tick draws (`stroke-dashoffset` 1 to 0, `--t-quick --ease`), the words crossfade (`--t-quick`) to *Kept in Posters.*, hold `--hold-saved` (1200ms), then the island `fade-out var(--t-quick) var(--ease-exit)`. At the same moment the capture arrives in the grid (3.6) if the grid is on screen. Today the tick runs `commit-in .5s var(--spring)` from `scale(.3)`.
- **Dismissed (Escape, click away):** `fade-out var(--t-quick) var(--ease-exit)`; the capture is kept without a why and a toast says so with "Add a why".
- **Pin toggle (`.island .pin`):** colour only, `--t-quick` (today a spring transform).
- RM: fades only; the tick is there at once.

### 3.18 Drag and drop (`.carry`, `.carry-to`, `.lifted`)
- **Start:** after 4px of movement with the button down (or a long press on a phone). The source goes to `opacity: .35` in `--t-quick`. The carry (the picture at 96px on its long edge plus a count chip when more than one) appears at the pointer in `fade-in var(--t-quick) var(--ease)`; today it also scales from .9, which goes.
- **Move:** the carry follows the pointer 1:1, offset 12px right and 12px down, no easing and no lag.
- **Over a target:** 3.6 drop target; the chip's words change to the destination ("Move to Posters") in `--t-instant`.
- **Drop:** the carry fades out in `--t-quick` where it is (no flight to the destination); the item fades in at the destination in `--t-gentle` if it is on screen; a toast confirms with Undo.
- **Cancel (Escape or drop on nothing):** the carry fades out in `--t-quick`; the source returns to full opacity in `--t-quick`. No fly-back.
- **Files dragged in from outside:** the whole window shows the drop state (a 2px inset `--g` hairline and the line "Drop to keep in Posters") in `--t-instant`; leaving clears it in `--t-quick`.
- **The map (`.pin.lifting`):** the dragged pin carries `--sh-3` (it now floats) with `transition: none`; on drop the shadow goes in `--t-quick`. Pins moved by layout (`.pin`, `.map.steered .pin`) change position instantly and fade if they appear or leave; no `transform .25s` glide.
- RM: unchanged (no transforms are involved).

### 3.19 Undo
- **Delete, move, merge:** the action happens at once (3.6 leaving) and a toast offers Undo for `--hold-undo`.
- **Undo (⌘Z or the button):** restored items fade in at their old places in `--t-gentle --ease`; the toast's words crossfade to "Restored." and it leaves after 1500ms. Redo the same in reverse.
- RM: the same fades.

### 3.20 Theme switch
- **Instant.** Measured: Are.na's theme picker swaps the whole page in one frame at 30fps. During the swap every transition is suspended so 400 elements don't each run a 120ms colour change:
  ```js
  root.classList.add('theme-swap'); applyTheme(next);
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-swap')));
  ```
  ```css
  .theme-swap, .theme-swap * { transition: none !important; }
  ```
- The picker's own selected mark moves in `--t-instant`.
- RM: the same.

### 3.21 Selection bar, Ask bar, the dock (`.selbar`, `.askbar`, `.ov-bar`, `.dock`)
- **Appear:** `rise-in var(--t-gentle) var(--ease)` (today `up .3s var(--spring)`, `up .35s var(--spring)`, `rise .3s`).
- **Leave:** `fade-out var(--t-quick) var(--ease-exit)`.
- **Dock away (`.dock.away`):** it may move: `transform` to below the window edge and opacity 0 over `--t-gentle --ease-exit`; back in `--t-gentle --ease`. Today `.3s` and `.22s`.
- **Map tools making room for the selection bar (`.map-tools`):** `bottom` in `--t-gentle --ease` (today `.2s`, keep; it takes the token).
- RM: fades only, the dock simply fades.

### 3.22 Switch, checkbox, radio (`.toggle`, `.st-switch`, `.modes button i`, `.ob-mode i`)
- The knob moves in `--t-quick --ease` (it is a control showing its state, not content); the track's colour in `--t-quick --ease-swap`. Today `.toggle i` is `.22s var(--spring)` and `.st-switch i::after` is `.2s var(--spring)`.
- A radio's dot fills in `--t-quick`.
- On a phone, switches are `<input type="checkbox" switch>` where supported (Safari 17.4+), which gives iOS its own haptic tick (3.23).
- RM: the knob jumps; the colour fades.

### 3.23 Phone: touch, long press, swipe back, haptics
- **Press:** the fill darkens in `--t-instant` on `pointerdown` and clears in `--t-quick` on `pointerup`; if the finger moves more than 8px (a scroll) the press clears at once and nothing fires. `-webkit-tap-highlight-color: transparent` everywhere, so only our press shows.
- **Long press:** `--hold-long-press` (500ms, the iOS and Android default) on a capture opens its menu as a bottom sheet (3.9). At 500ms: a haptic where there is one, and the capture's edge darkens (3.6 hover) as the sign it was felt. Moving more than 8px before 500ms cancels. `user-select: none` and `-webkit-touch-callout: none` on captures so the system menu does not fight ours.
- **Swipe back:** the system owns it (iOS Safari's edge swipe, Android's predictive back). Ghast never intercepts a horizontal edge swipe and never animates its own page slide on top of it. In-app history (`history.pushState` per view) makes the system gesture land on the previous view, which then shows without a second transition. Measured: Bluesky's settings page swipes back in about 200ms, driven by the finger.
- **Bottom tab bar:** content swaps in `--t-instant` (as Bluesky), the pale pill behind the icon fades in `--t-quick`.
- **Haptics:** only where the platform gives them, and only for a fact: Android Chrome `navigator.vibrate(10)` on long press and on a drop; iOS has no web haptics API, so it gets the native switch's tick and nothing else. Never on hover, scroll or navigation. Off when the person turns off "Sounds and haptics" in Settings.
- RM: unchanged (no motion involved).

### 3.24 Reduced motion: the whole table

| State | Full motion | Reduced |
|---|---|---|
| Link, button, chip, input colours | 120ms | 120ms (colour) |
| Press (every control) | darker fill, instant | darker fill, instant |
| Focus ring, selection | instant | instant |
| Capture hover edge | 120ms | 120ms |
| Capture arrives / leaves | 200 / 120ms fade | 120 / 120ms fade |
| Menu, popover | 120ms fade + .98 grow | 120ms fade |
| Sheet, island, bars | 200ms fade + 6px rise | 120ms fade |
| Phone bottom sheet | 200ms slide | 120ms fade, drag still follows finger |
| Toast | 200 / 120ms fade | 120 / 120ms fade |
| View change, site page change | crossfade 120 / 200ms | instant |
| Scroll reveal, manifesto fill, stone | 600ms, scroll-linked | all shown, still |
| Marquee | 70s loop | still, wrapped |
| Skeleton to content | 200ms fade | 120ms fade |
| Busy and recording dot | 1.2s breathe | still |
| Typed-back words (site, onboarding) | 28ms a character | shown whole |
| Ghost: draw, blink, eyes follow | yes | drawn, eyes open, still |
| Theme switch | instant | instant |

Implementation: the `:root` overrides in section 2 do most of it. The blanket `* { animation: none !important; transition: none !important }` in `styles.css:111`, `chrome.css:62` and `site.css:503` is replaced by those overrides plus `animation: none` on the named loops (`.dot`, `.whys p.rolling`, the scroll-linked rules) and `.motion` gating for the typed text on the site. Fades are no longer killed: under the blanket rule today, a sheet's leaving copy and a toast vanish with no sign at all.

## 4. What we have today

### 4.1 Inventory

153 transition and animation declarations across 19 stylesheets (app 123, site 30), counted with a CSS walk of `ghast/src/renderer/**/*.css`, `ghast/src/web/*.css` and `site/public/assets/site.css` (`web.css` has none of its own; the web app imports the renderer's sheets).
- **36 different time values (durations and delays) for a few jobs**, .07s to 1.4s; the durations alone are `.08 .1 .12 .14 .15 .16 .17 .18 .2 .22 .25 .28 .3 .32 .34 .35 .4 .42 .44 .48 .5 .55 .6 .7 .75 1s 1.1s 1.2s 1.4s`. Hover alone uses .08, .1, .12, .15, .18, .2 and .25s. Only 9 declarations use a token (`--t-quick` ×7, `--t` ×2); 144 write a raw number.
- **Easings**: `--ease` ×55, `--spring` ×28 (an overshooting `cubic-bezier(.3, 1.4, .5, 1)`), bare `ease`, `ease-in-out`, `linear`, unset (browser `ease`) on most colour transitions, and two inline `cubic-bezier`s on the site.
- **Fifteen app keyframes** of which ten move content: `rise` (6px up), `pop` (8px up and .975 scale), `up` (14px), `hop` (12px and .7 scale), `lit` (12px), `ob-in` (10px), `ob-land` (22px and .95), `ob-settle` (6px), `carry-in` (.9 scale), `commit-in` (.3 scale). Six on the site, `land` dropping a block 120px.
- **Two `.pop-row` and three `.tabs button` and two `.btn` and two `.thumb .pic` and two `.chan-card` transitions** defined in different files with different values; the later file wins by import order (`main.tsx`), so what ships is accidental.

### 4.2 What contradicts the picks
1. **Captures lift on hover.** `styles.css:131` `.thumb:hover .pic { transform: translateY(-2px) }`; `.b-pic` and `.pin img` carry `transform` transitions ready for it; `.proj .cover` 250ms transform; `.start .tiles button:hover` lifts 3px with a spring; `.source:hover` lifts 1px; `.st-swatches > *:hover` lifts 1px; `.chan .chan-cover:hover img` zooms 1.02. Pick 5 says only the edge darkens.
2. **Views slide.** `.content` runs `rise .28s` (6px up) on every view change; `.focus`, `.settings`, `.studio`, `.question`, `.line-detail`, `#acct-adv`, `.ask-cell` (12px) the same. Pick 6 says crossfade in place.
3. **Springs everywhere.** 28 uses: toasts, sheets, the focus sheet, the selection bar, the island, the FAB, round buttons, tabs, the dock, switches, the commit tick, onboarding's landing blocks. Picks 4 to 6 rule out springs on content, and the floating things that may ease in are to ease, not bounce.
4. **Things drop in.** Onboarding's blocks land from 22px with a spring (`ob-land .75s`), the site's island block drops 120px with a spring (`land .75s`), the search's find rises 10px with a spring. Pick 4: a capture arriving only fades.
5. **Hover grows controls.** `.round:hover` 1.05, `.fab:hover` 1.06, `.st-scrub` thumb 1.2.
6. **Things breathe on their own.** `.dot.quiet, .dot.remind` breathe every 3s all day. TASTE: nothing moves on its own except one living detail.
7. **The ghost lifts and tilts on hover** on the site (`.perch:hover translateY(-10px)` with a spring). BRAND: the mark is still; its eyes are its vocabulary.
8. **Slow for the job.** Onboarding staggers to 1s plus .85s delays (1.85s before the last line is readable); `.ob-land` .75s; `.cheer` .5s; `.q-progress` .6s; `.focus-stage` zoom .35s. Anything over 200ms in the interface breaks "short".

### 4.3 What is missing (states with no feedback)
- **A capture arriving has no animation at all**: the grid has no arrival class; pick 4's fade does not exist yet.
- **No skeletons anywhere** and no rule for waiting; the app goes from blank to filled.
- **Busy buttons** have no state (only `.ask-busy`); a slow sign-in looks dead.
- **Input errors** have no motion or colour change of their own in `styles.css`/`settings.css` beyond focus.
- **Theme switch** has no suspension, so every element with a colour transition animates its own way (120 to 250ms) when the theme changes.
- **No View Transitions** for tabs or site pages; the site's accordion (`site.js:224`) uses one at the browser's default 250ms with no durations set.
- **Hover rules are not behind `(hover: hover)`**, so the web app on a phone gets stuck hovers after a tap.
- **No haptics, no long press, no press state on touch**; `-webkit-tap-highlight-color` is unset.
- **Reduced motion kills fades too**, so under it a sheet, toast or island vanishes with no sign.
- `site.js` binds `[data-type]` twice (lines 133 and 187); a search line may type itself twice or race.

### 4.4 Migration list (keep, change, remove)

Do it in this order: tokens first, then the files top to bottom. Every line below is one edit. "→ token" means replace the raw value with the token named.

**Tokens and global rules**
1. `styles.css:29` `:root`: add `--t-instant`, `--t-gentle`, `--ease-swap`, `--ease-exit`, `--rise`, `--grow` (section 2); set `--spring: var(--ease)` (temporary); `--t: var(--t-gentle)` (temporary).
2. `styles.css`: replace keyframes `rise` (:110), `fade` (:175), `pop` (:177), `up` (:314) with `fade-in`, `fade-out`, `rise-in`, `grow-in`; keep `breathe` (:95).
3. `styles.css:111` and `chrome.css:62`: replace the blanket reduced-motion rule with section 2's overrides plus the named loops off. Delete the duplicate in `chrome.css`.
4. `chrome.css:63` (reduced-motion transform resets): delete once items 20 to 30 are done (nothing will have a hover transform left to reset).
5. `cover.css:9` `--spring-soft`: delete.
6. Wrap every `:hover` rule in `@media (hover: hover) and (pointer: fine)` (all files).
7. Add `.theme-swap` rule and the two-frame class toggle where `appearance` is applied (3.20).
8. Add `-webkit-tap-highlight-color: transparent` to `html` in `styles.css`.

**Chrome and controls**
9. `chrome.css:37` `.icon`: keep colour → `--t-quick --ease`; keep `:active` scale only for icons in floating bars, as `scale(.96)`; remove elsewhere.
10. `chrome.css:38` `.round:active` → `.96`; `.chip` → `--t-quick --ease`; remove `.chip:active` scale.
11. `chrome.css:39` `.pop-row` and `cover.css:208` `.pop-row`: → `transition: none` (instant highlight); delete one of the two.
12. `chrome.css:40` `.link` → `--t-quick --ease`.
13. `chrome.css:41` `.seg button` .15s → `--t-quick`.
14. `chrome.css:43` `.chan-card` and `ghast.css:139` `.chan-card`: colour → `--t-quick`; remove `transform` and `:active` scale; delete the duplicate.
15. `chrome.css:44` `.source:active, .start .tiles button:active` scale: remove.
16. `ghast.css:28` `.btn` and `styles.css:113` `.btn`: one rule, `background, color, opacity` at `--t-quick --ease`; remove `transform` and `ghast.css:29` `.btn:active` scale.
17. `ghast.css:36` and `:54` `.search`: → `--t-quick --ease`; merge the two.
18. `ghast.css:49`, `cover.css:187`, `styles.css:105` `.tabs button`: one rule, `background, color` at `--t-quick --ease-swap`; remove the spring transform and `ghast.css:50` `:active` scale.
19. `ghast.css:64` `.dock .tile`: colour → `--t-quick`; `:active` → `scale(.96)` at `--t-quick --ease`.
20. `ghast.css:68` `.round`: remove `:hover` scale; transform → `--t-quick --ease`.
21. `ghast.css:74` `.fab`: remove `:hover` scale; `:active` → `.96`; → `--t-quick --ease`.
22. `palette.css:7` `.jump`: colour → `--t-quick`; remove spring transform and `palette.css:8` `:active` scale.
23. `craft.css:16` `.choose-btn` → `--t-quick`; `craft.css:17` chevron rotate → `--t-quick --ease` (keep: it is the control's state).
24. `craft.css:58` `.acct-adv svg` → `--t-quick --ease` (keep).
25. `styles.css:83` `.side-item`, `settings.css:9` `.set-nav button`, `settings.css:28` `.modes button`, `studio.css:50` `.st-shapes button`, `media.css:28` `.f-film-out button`, `surfaces.css:194` `.pal-kinds button`, `places.css:4` `.c-note`, `ghast.css:258` `.cluster header`, `places.css:7` `.c-add`, `cover.css:96` `.band-look`, `views/memory.css:46` `.mem-never`: all → `--t-quick --ease`.
26. `settings.css:21` `.settings input.wide`, `onboarding.css:25` `.ob-line` → `--t-quick --ease`; add the error state (3.5).
27. `styles.css:308` `.toggle` → track `--t-quick --ease-swap`, knob `--t-quick --ease`; `chrome.css:42` keep. `studio.css:55-56` `.st-switch` the same. `settings.css:29` `.modes button i`, `onboarding.css:48` `.ob-mode i` → `--t-quick`.
28. `styles.css:151` `.zoom-track button` `all .18s` → `background, color` at `--t-quick`.
29. `surfaces.css:13` `.f-link:hover svg` translate: remove; arrow darkens.
30. `studio.css:24-25` `.st-swatches`: remove hover lift and press scale; edge darkens. `studio.css:43-44` slider thumb: remove the hover and press scale (1.2); the thumb darkens instead.

**Captures, covers, the map**
31. `styles.css:130-131` and `ghast.css:157` `.thumb .pic`: remove `transform` and the hover `translateY(-2px)`; `box-shadow` → `--t-quick --ease`; delete the duplicate.
32. `ghast.css:115` `.b-pic`: remove `transform` transition. `ghast.css:116` `.b-pic img`: `box-shadow` → `--t-quick --ease`. `occasion.css:69`: keep (already tokens).
33. `styles.css:289` `.proj .cover`: remove `transform`; `box-shadow` → `--t-quick`.
34. `ghast.css:147-148` `.start .tiles button`: remove spring and hover lift; colour → `--t-quick`.
35. `styles.css:193-194` `.source`: remove spring and hover lift; background → `--t-quick`.
36. `studio.css:74` `.chan .chan-cover img`: remove zoom and transition.
37. `directions.css:52` `.dir-card`: remove `transform` transition; `box-shadow` → `--t-quick`. (The fanned prints on hover, `.dir-prints`, are a lift and a lean: they go still; the edge darkens.)
38. `styles.css:240` `.group`: remove spring transform; `outline-color` → `--t-instant` in (a drop target).
39. `ghast.css:257` `.cluster::before` → `--t-instant` in, `--t-quick` out (drop target).
40. `ghast.css:263-265` `.pin`, `.pin img`, `.pin-words`: remove `transform` transitions; opacity → `--t-gentle` in, `--t-quick` out; `box-shadow` → `--t-quick`. `ghast.css:269` `.pin.lifting`: keep.
41. `media.css:79` `.map.steered .pin` → opacity `--t-gentle --ease`.
42. `places.css:11` `.c-offer-line`, `places.css:20` `.c-offer-look img` → `--t-quick`.
43. `ghast.css:255` `.map-lines .near` `draw .4s` → `fade-in var(--t-gentle) var(--ease)`.
44. `ghast.css:171` `.focus-stage > img` zoom `.35s` → `--t-gentle --ease` (zooming a picture you clicked is an answer, keep it, shorter).
45. **Add** `.block.arrived, .thumb.arrived { animation: fade-in var(--t-gentle) var(--ease); }` and set `arrived` on captures created in this session (grid render), removed on `animationend`.

**Layers**
46. `ghast.css:78` `.pop` `pop .22s var(--spring)` → `grow-in var(--t-quick) var(--ease)`; add the leaving copy with `fade-out var(--t-quick) var(--ease-exit)`. `craft.css:33` `.pop.menu.sub` → the token.
47. `styles.css:300` `.scrim` `fade .2s` → `fade-in var(--t-gentle) var(--ease)`.
48. `styles.css:302` `.sheet` `pop .32s var(--spring)` → `rise-in var(--t-gentle) var(--ease)`.
49. `craft.css:36-39` `.scrim.leaving`, `.sheet.leaving`, `scrim-out`, `sheet-out` → `fade-out var(--t-quick) var(--ease-exit)`; delete both keyframes; `dialog.ts` `useLeave` default `ms` 170 → 120.
50. `styles.css:174` `.focus` `fade .2s` and `ghast.css:165` `.focus` `rise .28s` → view crossfade (3.13); delete both. `styles.css:176` `.focus-sheet` `pop .34s var(--spring)`: delete (`ghast.css:169` already sets none).
51. `settings.css:4` `.settings` `rise .28s` → view crossfade.
52. `studio.css:5` `.studio` `rise .28s` → view crossfade.
53. `palette.css:13` `.pal-scrim` `fade .14s` → `fade-in var(--t-quick)`; `palette.css:14` `.palette` `pop .2s` → `grow-in var(--t-quick) var(--ease)`, origin top centre.
54. `grid.css:38-39` `.quick` and `.quick figure` → `fade-in var(--t-gentle) var(--ease)`; remove the figure's rise.
55. `grid.css:50` `.zoom-tools` → `rise-in var(--t-gentle) var(--ease)`.
56. `places.css:17` `.c-offer-look`, `places.css:35` `.map-over` `fade .16s` → `grow-in var(--t-quick) var(--ease)`.
57. `styles.css:316` `.toast` `pop .3s var(--spring)` → `fade-in var(--t-gentle) var(--ease)`; add leaving `fade-out var(--t-quick)`; implement the single-toast replacement and hover pause (3.11).
58. `styles.css:313` `.selbar` `up .3s var(--spring)` and `styles.css:343` `.ov-bar` `up .35s var(--spring)` → `rise-in var(--t-gentle) var(--ease)` (they centre with the `translate` property, which `rise-in`'s `transform` does not touch, so the two combine).
59. `palette.css:57` `.askbar` `rise .3s` → `rise-in var(--t-gentle) var(--ease)`. `palette.css:51` `.ask-cell` `lit .44s` → `fade-in var(--t-gentle)`, no stagger.
60. `surfaces.css:151` `.keys` `pop var(--t) var(--spring)` → `grow-in var(--t-quick) var(--ease)`.
61. `craft.css:42` `.dock` → `transform, opacity` at `--t-gentle` (`--ease` in, `--ease-exit` out).
62. `places.css:34` `.map-tools` → `--t-gentle --ease`.

**Views**
63. `styles.css:109` `.content` `rise .28s` → remove; add `view-transition-name: content` and the `startViewTransition` call in `app.tsx` `setTab` / `setView` (3.13).
64. `styles.css:253` `.question`, `styles.css:297` `.line-detail`, `craft.css:59` `#acct-adv` `rise` → `fade-in var(--t-gentle) var(--ease)`.
65. `styles.css:199` `.f-thread .strip button`, `styles.css:217` `.evo-strip button` opacity .15s → `--t-quick`.
66. `grid.css:11` `.lifted` → `--t-quick`. `grid.css:19`, `:25` `.carry`, `.carry-to` `carry-in .16s` (with a .9 scale) → `fade-in var(--t-quick) var(--ease)`; delete `carry-in`.

**The island**
67. `styles.css:321` `.island` `transform .42s var(--spring), opacity .2s` → `rise-in var(--t-gentle) var(--ease)` in, `fade-out var(--t-quick) var(--ease-exit)` out.
68. `ghast.css:237` `.island.open .ghost` `hop .5s var(--spring)` → remove; the eyes open (5.1).
69. `directions.css:125-126` `.island .commit .tick` `commit-in .5s var(--spring)` → stroke draw at `--t-quick --ease`; delete `commit-in`.
70. `styles.css:332` `.island .pin` spring transform → colour at `--t-quick`.
71. `styles.css:335` `.island .rec .dot`, `media.css:70` `.island .say .dot`: keep `breathe 1.2s ease-in-out infinite` (a recording the person started).
72. `styles.css:94` `.dot.quiet, .dot.remind` `breathe 3s infinite`: remove; a still dot.
73. `palette.css:49` `.ask-busy` `breathe 1.1s` → `1.2s ease-in-out`, shown after `--wait-busy`.

**Onboarding and rewards**
74. `onboarding.css:5` `.onboarding` leaving `.48s` opacity and transform → `fade-out var(--t-gentle) var(--ease-exit)`, no transform.
75. `onboarding.css:13-17` `.ob-step > *` `ob-in .7s` with stagger to .39s, and `.s-hello` 1s with delays to .85s → `fade-in var(--t-gentle) var(--ease)` with at most a 60ms step per child and nothing after 240ms; the hello keeps one 400ms pause before its second line, as words, not motion. Delete `ob-in`.
76. `onboarding.css:72-73` `.ob-grid .block, .ob-solo` `ob-land .75s var(--spring)` → `fade-in var(--t-gentle) var(--ease)`; delete `ob-land`.
77. `onboarding.css:78-80` `.ob-solo.landed .why` `ob-settle` → the ink settling (5.5); delete `ob-settle`.
78. `onboarding.css:82` `.ob-day` `ob-in .7s` → `fade-in var(--t-gentle)`. `onboarding.css:83` `.ob-day-row` opacity `.4s` → `--t-gentle`.
79. `onboarding.css:30` `.ob-keys kbd`: remove transform; colour → `--t-quick`. `onboarding.css:36` `.ob-opt`: remove `padding .2s` (text moving); background → `--t-quick`. `onboarding.css:46` `.ob-mode` → `--t-quick`.
80. `onboarding.css:65` `.ob-crumb` `.6s` → `--t-gentle`. `onboarding.css:69` `.ob-caret` `breathe 1.1s infinite` → a steady caret while typing, gone when typing ends.
81. `occasion.css:261` `.ob-stage` background `.5s` → `--t-gentle --ease-swap`. `occasion.css:274` `.ob-dayc` → `--t-gentle`.
82. `ghast.css:221-222` `.cheer` `rise .5s` and `.cheer .ghost` `hop .6s var(--spring)` → `fade-in var(--t-gentle)`; the ghost's pleased face appears (5.7). Delete `hop` (`ghast.css:9`).
83. `ghast.css:219` `.q-progress i` `width .6s` → `transform: scaleX()` at `--t-gentle linear`.
84. `rewards.css:69` keepsake reduced-motion reset: delete once the keepsake has no transform transition.

**The site (`site/public/assets/site.css`, `site.js`)**
85. `site.css:23` `:root`: add the same tokens; `--spring: var(--ease)` then delete.
86. `site.css:370-371` `.others i` hover translate 3px: remove; colour only at `--t-quick`.
87. `site.css:84`, `:102`, `:105`, `:108`, `:110`, `:287`, `:322` link, brand, bar-word, pill, define and footer hovers: add `transition: color var(--t-quick) var(--ease), background-color var(--t-quick) var(--ease), text-decoration-color var(--t-quick) var(--ease)` (today they snap).
88. `site.css:431` `[data-fade]` `.7s ease` → `--t-reveal --ease`; IntersectionObserver `rootMargin: 0px 0px -15% 0px`, once.
89. `site.css:434-435` ghost draw `1.4s` and one blink: keep (the living detail, once on load).
90. `site.css:436-437` `.perch` spring and hover lift: remove; the eyes follow (5.1).
91. `site.css:441` `.chip.follow` `.2s` → `--t-quick`; keep (5.2).
92. `site.css:444-445` `.soft` and `.soft-ph` `.3s` / `.55s` → `--t-quick` / `--t-gentle --ease`.
93. `site.css:447-449` `.landing.landed` `land .75s var(--spring)` (drops 120px) → `fade-in var(--t-gentle) var(--ease)`; delete `land`.
94. `site.css:452-453` `.find-hit` `opacity .4s, transform .6s var(--spring)` with a 10px rise → opacity `--t-gentle --ease`, no transform.
95. `site.css:455-457` marquee: keep; add `:focus-within` pause.
96. `site.css:460-469` stone and manifesto: keep.
97. `site.css:502-504` reduced motion: replace the blanket rule as in item 3.
98. **Add** `@view-transition { navigation: auto; }`, `view-transition-name: site-bar` on the header, and the two crossfade rules (3.14).
99. `site.js:224` accordion `startViewTransition`: add `::view-transition-old/new(acc-pic)` durations (`--t-quick` out, `--t-gentle` in) instead of the browser's 250ms default.
100. `site.js:131-145` and `:185-191`: bind `[data-type]` once; type at `--type-char` (28ms, +180ms after punctuation) instead of `55 + random 60` and `40 + random 40`.

**New behaviour to build (no selector yet)**
101. Busy buttons (3.2), input errors (3.5), skeletons (3.12), drop-target insertion line (3.6), window drop state (3.18), long press and haptics on the web app (3.23), toast replacement and pause (3.11), the delight moments 5.1 to 5.8.

That is **101 items**: 84 edits to existing selectors (about 40 removals of a lift, spring, scale or slide; the rest re-timed to a token), 16 on the site, and one bundle of new behaviour.

## 5. Delight: small moments of character

The bar (TASTE.md): beautiful, elegant and fun. Fun here is wit and discovery, never bounce. Each moment below is quiet enough to pass the picks, and each is specified to the millisecond. Under reduced motion each still happens, as a still.

### 5.1 The ghost notices you
- **Where:** the ghost on the site's hero, the island, the empty states.
- **What:** its pupils (the two eye ellipses) shift toward the pointer, at most 1.5px on each axis, computed from the angle to the pointer; they follow with `transition: transform var(--t-quick) var(--ease)`. When the pointer is still for 4s nothing happens; when it rests on the ghost, it blinks once (`scaleY` 1 to .1 to 1 over 160ms). Clicking it blinks once again. No lift, no tilt.
- **Why it passes:** beautiful (two dots, no new drawing), elegant (the eyes are already the whole vocabulary, BRAND), fun (you notice it looking at you).
- RM: eyes centred and still; no blink.

### 5.2 The file-name chip
- **Where:** hovering any real capture on the site, and the island preview in the app.
- **What:** a small mono chip with the capture's real file name (`poster-v3-final-FINAL.png`, `IMG_2214.HEIC`) follows the pointer 1:1 at +14px x, +18px y; it fades in `--t-quick` after 150ms of hover and out in `--t-quick` on leave. The names are the person's real, untidy names; that's the joke and the truth.
- **Passes:** beautiful (Sublime's detail, in Geist Mono), elegant (one line, says what the thing is), fun (everyone has a FINAL-FINAL).
- RM: the chip appears at the capture's bottom left, not following.

### 5.3 A reason typed back
- **Where:** the site's island demo; in the app, the first time a project's Memory or standards page cites a why.
- **What:** the person's own why is typed in Instrument Serif italic at `--type-char` (28ms) a character, +180ms after a comma or full stop; the caret is a steady 1.5px `--go` bar while typing and goes when the line ends. Then, under it, in Geist: *you, 12 March, on poster-v3.png*. In the app this happens once per why, never again on revisit.
- **Passes:** beautiful (the serif is the person's voice), elegant (one line), fun (your own words, given back as evidence).
- RM: the line is there whole.

### 5.4 The right word at the right time
- **Where:** the island's saved line, toasts, empty states.
- **What:** the default saved line is *Kept in Posters.* At the 10th, 50th, 100th and 500th why in a project it reads *That's 50 reasons in Posters.* once. After 23:00 local time the island's placeholder reads *Late one. Why this?* instead of *Why this?*. A capture saved with the same why as the last one gets *Same reason as last time. Fine by Ghast.* No exclamation marks, no emoji, no confetti, no counters on screen afterwards.
- **Passes:** words, not motion; each fires rarely enough to stay a surprise.

### 5.5 The ink settling
- **Where:** a why when it first lands under a new capture (grid, onboarding).
- **What:** the why arrives in the quiet grey (`--ink-3`) and settles to full ink over 600ms `--ease-swap` after a 300ms hold, as if the words were just written. Colour only, no background, no swipe. Once per capture. (A highlighter swipe was considered and rejected: the owner lists it as an AI tell.)
- **Passes:** beautiful (ink drying), elegant (nothing added to the page), fun (a small "there it is").
- RM: the why appears in full ink at once.

### 5.6 The sleeping ghost (an empty state with personality)
- **Where:** an empty project, an empty room, the empty search.
- **What:** the ghost sits by the one line of what to do next (*Nothing kept here yet. Drop anything in, or press ⌘⇧2.*) with shut eyes and a small grey *z* (`.ghost.sleepy` already exists on the site). When anything is dragged over the window its eyes open in `--t-instant` (it wakes for you); if the drag leaves, they shut again after 600ms. When the first capture arrives the empty state fades out as in 3.16.
- **Passes:** beautiful (the line drawing, still), elegant (the empty state is still one line and one action), fun (it wakes up when you bring it something).
- RM: the same, with no transitions (eyes open or shut).

### 5.7 A satisfying save
- **Where:** ⌘↵ in the island; "Save" in sheets.
- **What:** in one 120ms beat: the tick draws (stroke from 0 to full), the button's label becomes *Kept*, and the island's hairline goes `--g` for the hold; at the same moment the capture fades into the grid and its why settles into ink (5.5). No sound by default. On the first save ever, the ghost in the island shows its pleased face (eyes as arcs, `.e-arc`) for the hold, once in a lifetime.
- **Passes:** beautiful (three quiet signals that agree), elegant (one moment, not a sequence), fun (the once-ever pleased face).
- RM: the tick and words are there at once; the face still shows.

### 5.8 The blank you fill
- **Where:** the site's definition (*Ghast is a.*, *b.*, *c.*, *+*).
- **What:** clicking the blank or pressing Tab to it and Enter swaps the word with a `--t-quick` crossfade (no slot-machine roll); the *+* lets the reader type their own, which the page answers with *Noted. Kept nowhere.* What is typed is not stored.
- **Passes:** discovery, words, and a wink about privacy.

## 6. Measured references

How these were measured: the owner's screen recordings (December 2026; desktop at 30fps, 33ms a frame; Android at about 24fps, 41ms a frame) were cut with ffmpeg around each interaction, and the change in a crop around the element was measured frame by frame (mean luminance and mean frame difference) to get start, end and the shape of the curve. Live pages were opened in headless Chromium without signing in, and `getComputedStyle` read `transition-duration` and `transition-timing-function` for every element with a transition. Captures are kept outside the repository.

| Reference | Interaction | Measured | Informed |
|---|---|---|---|
| Sublime site (recording) | "try sublime" soft button, picture on hover | in 150ms (5 frames), 85% of the change in the first 2 frames; out 100ms (3 frames) | `--t-quick` with a strong ease-out; exits shorter than entrances; 3.2 |
| sublime.app (live) | links, controls | `color .15s cubic-bezier(.4, 0, .2, 1)`; reveal `opacity .7s` same curve | `--t-quick`; `--ease-swap`; `--t-reveal` 600ms |
| Are.na (recording) | theme picker, light to dark and back | one frame (instant), twice | 3.20 theme switch instant |
| are.na (live) | hovers and menus | `opacity .05s ease`, `.125s ease-in`, `.2s ease-out`, `.25s ease-out` | instant for highlights; 120ms; exits ease-in |
| Figma Android (recording) | file "more" menu | open about 120ms (3 frames, 80% in the first); close 80 to 120ms | menu `--t-quick`, `grow-in`, `--ease`; exit `--ease-exit` |
| Figma Android (recording) | comments bottom sheet | in about 200ms (5 frames, 58% in the first); out about 170ms | sheet `--t-gentle`; exit `--t-quick` |
| Figma Android (recording) | coach mark overlay | fade in about 200ms; out about 290ms | upper bound for anything that arrives |
| figma.com (live) | buttons, links, cards | `.18s ease-out` for background, box-shadow, transform, opacity; `.1s` and `.2s ease-out` transitions | 120 to 200ms band; ease-out |
| Bluesky Android (recording) | drawer open and close | 200 to 250ms (6 frames) ease-out | the upper edge of `--t-gentle`; our drawer (phone) uses 200ms |
| Bluesky Android (recording) | bottom tab change | one frame (instant) | phone tab bar `--t-instant` |
| Bluesky Android (recording) | loading skeleton | static for about 1.5s, no shimmer or pulse | 3.12 skeletons static |
| Bluesky Android (recording) | settings swipe back | about 200ms, finger-driven | 3.23 the system owns swipe back |
| bsky.app (live) | controls | `opacity .1s` and `transform .2s cubic-bezier(.17, .73, .14, 1)`, button background `.1s ease` | `--ease` (Bluesky's curve is almost ours) |
| raindrop.io (live) | accordion and cards | `.2s ease-in-out` on background, colour, shadow, opacity; `max-height .2s linear`; `.15s ease-in-out` transforms | `--t-gentle` for swaps in place; `--ease-swap` |
| linear.app (live) | hover colour, buttons, menus | `color .1s cubic-bezier(.25, .46, .45, .94)` (216 elements), buttons `.16s`, links `.1s ease` | `--t-quick` 120ms as the common hover |

What the numbers say together: every reference answers a hover in 100 to 180ms with an ease-out, opens floating things in 120 to 200ms, leaves faster than it arrives, swaps themes and tabs instantly, and keeps skeletons still. None of them bounces a content element. Ghast's three durations sit in the middle of that band.
