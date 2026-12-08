# The website, measured against its references

8 December 2026. Ghast's marketing site, every page, at 1440x900 and 390x844, light and dark, put side by side with every site the owner has named: sublime.app, are.na, figma.com, bsky.social, raindrop.io, every.to, standards.site, linear.app and Things (culturedcode.com/things), plus Phantom, Ramp (named in `TASTE.md`) and Vessa (the closest rival in `research_notes/builtbydesigners.md`: live brand guidelines with an MCP). Blunt on purpose. Where Ghast is ahead, it says so.

The bar (`TASTE.md`): **"If it's not beautiful or elegant or fun, then designers will hate it."** The yardstick for motion is the owner's picks: quiet; fades, edges darkening, crossfades; no springs, lifts or slides on content.

## How this was measured

- **Ours:** the working tree of 8 December 2026 at about 18:00 (`d334d60` plus the home-page edits other agents had in progress), built with `OUT=<scratch> node site/build.mjs` so nothing in `site/public` was touched, served by a tiny Node static server on localhost.
- **References:** live, in headless Chromium (Playwright), no account, no automation blocks met on any of them. The owner's recordings of Sublime, Are.na, Bluesky and Raindrop were also read frame by frame.
- **Each page, each size:** a video of a steady wheel scroll top to bottom (100px every 80ms); a screenshot every 90% of a screen; page weight and request count from the network; first contentful paint and largest contentful paint; every animation frame timed while scrolling (frames over 50ms counted as jank); layout shift; axe-core (WCAG 2 A and AA) on desktop; a dark-scheme pass; the computed styles of headline and body.
- **Interactions, at 60fps:** for the nav link, the main call, a body button, an inline link, a card and a footer link on every home page (and the soft button, the ghost, the accordion, covers and blocks on ours): computed styles sampled every animation frame through hover, press and leave, so durations, easing and overshoot are measured, not guessed; every CSS and Web Animation started by scrolling, read from `document.getAnimations()`; inline-style mutations (JavaScript motion) counted; keyboard focus rings read; a page change and the first 3.5s of loading filmed with the CDP screencast (every frame the compositor paints, with its timestamp).
- **Caveats.** Headless Chromium renders in software, so frame times are pessimistic for everyone; the comparison between sites is what matters. Ours was served from localhost and the references over the internet, so compare bytes and requests (network-independent), not paint times. Axe ran after a full scroll, so text still faded at the time does not show in its counts.
- **Evidence** (kept outside the repository, as the cookbook's references are): captures in `/tmp/claude-0/s/394582116669/scratchpad/audit-site/refs` and `.../ours`, interaction measurements in `.../probes/*/probe/probe.json` with filmstrips beside them, ten side-by-side pairs in `.../pairs`, and `.../sublime-vs-ghast.mp4` (the two home pages scrolled by the same script on the same machine, side by side).

---

## 1. The numbers

| Site (home, desktop) | Weight | Requests | Page height | Words | Frames over 50ms while scrolling | Long tasks | Layout shift | Axe (A/AA) | Dark scheme | Skip link | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Ghast** | **1.7 MB** | **32** | 12,853px | 1,445 | **1 of 853** | 86ms | 0.002 | **0** | yes, plus picker | **yes** | **yes** |
| Sublime | 22.9 MB | 61 | 9,360px | 372 | 172 of 521 | 8.3s | 0.17 | 44 contrast | no | no | no |
| Are.na | 17.6 MB | 157 | 6,014px | 939 | 80 of 334 | 6.7s | 0 | 0 | yes | no | no |
| Figma | 70.7 MB | 801 | 8,780px | 469 | 367 of 529 | 35.3s | 0.04 | 0 | no | yes | yes |
| Bluesky | 1.9 MB | 47 | 7,895px | 730 | 59 of 438 | 1.4s | 0 | 7 | partly | no | no |
| Raindrop | 3.3 MB | 49 | 5,384px | 581 | 45 of 310 | 1.2s | 0 | 25 | no | no | no |
| every.to | 5.4 MB | 298 | 8,190px | 1,068 | 80 of 475 | 6.9s | 0.03 | 36 | dark only | yes | yes |
| standards.site | 3.7 MB | 86 | 11,362px | 445 | 101 of 656 | 1.9s | 0 | 35 | no | no | no |
| Linear | 6.1 MB | 631 | 9,990px | 1,396 | 234 of 433 | 25.2s | 0 | 15 | dark only | yes | yes |
| Things | 0.7 MB | 69 | 8,718px | 1,105 | 10 of 556 | 0.4s | 0.09 | 59 | no | no | yes |
| Phantom | 10.1 MB | 206 | 8,081px | 314 | 99 of 487 | 5.1s | 0 | 8 | no | no | yes |
| Ramp | 25.4 MB | 509 | 8,315px | 1,435 | 227 of 405 | 38.1s | 0 | 6 | no | no | yes |
| Vessa | 2.3 MB | 212 | 11,383px | 1,490 | 285 of 615 | 34.0s | 0.06 | 0 | no | no | yes |

On a phone (390x844) Ghast's home is **13,689px** against Sublime 7,398, Are.na 6,437, Bluesky 9,510, Linear 5,936. Every other Ghast page weighs 200 to 520 KB in 6 to 9 requests and paints in about a tenth of a second.

Type, measured: our hero is Bricolage Grotesque 800 at 124px, tracking -0.055em, line height 0.9; Sublime's is Control Upright **400** at 120px, normal tracking; Figma 72px; Linear 64px; Are.na's "headline" is 19px. Our body is Geist 18px; Sublime's captions are 24px light grey; Are.na's are 12.5px.

---

## 2. Small interactions and motion, in detail

The owner's priority. Every number below was measured at 60fps (computed style per animation frame, or the browser's own animation records). "Instant" means the change lands in one frame with no transition.

### 2.1 What each reference does

| Reference | Hover on links and pills | Press | Focus | Scroll reveals | Other moving things | Page change |
|---|---|---|---|---|---|---|
| **Sublime** | Pills: colour and fill, **150ms, cubic-bezier(.4,0,.2,1)** (settles at 171ms). Inline links: underline appears, instant. | **Scale to .95 over about 165ms** on the "try now" pill. | Nothing visible (outline none, transparent shadow). | 31 headings fade in, **opacity 1000ms ease-out**; lists 300ms; a 1300ms spring-shaped `linear()` curve on cards. | The big button: **the sky crossfades in within about 120ms**, words turn white with it, the clouds drift (a video), and it fades out in about 100ms on leave. The butterfly; the file-name chip near the cursor; cards drifting apart; optional sound. | Hard cut. |
| **Are.na** | Mostly **instant** (139 of 162 interactive things have no transition). Menus 150 to 180ms, cubic-bezier(.16,1,.3,1). | 8 `:active` rules (fill and border change). | Nothing visible (outline none). | Almost none; the stepper auto-advances on a 5s timer. | Two slow marquees, 48s and 60s, linear; a search field that types. | Hard cut. |
| **Figma** | The house speed is **180ms ease-out** (54 rules). Main call: fill to 85% over 250ms while an arrow fades in. Inline "Explore" links: the arrow **nudges 4px over 200ms**. Footer: underline, instant. | 19 `:active` rules (inset hairline). | **Dashed 2px black outline, 4px offset**: unmistakable and on brand. | 16 opacity fades of 1250ms; heavy JavaScript motion (1,356 inline transform writes on one carousel while scrolling). | Hero carousel; a 25s infinite rotation. | Hard cut. |
| **Bluesky** | Everything **300ms ease on `all`**; nav goes to brand blue over 300ms. | None. | Browser default ring. | Opacity 500ms ease-out. | Two marquees, 53s and 64s. | Hard cut. |
| **Raindrop** | Instant fills. Accordion opens with max-height 200ms linear. | **brightness(.8) on `:active`**, instant, on every link. | Browser default. | None. | None. | Hard cut. |
| **every.to** | Cards: opacity to .9, instant. 300ms material curve on some. | None measured. | **Solid 2px, 75% ink, 2px offset**, light or dark to suit the ground. | None. | A floating "Explore the Every universe" panel. | Hard cut. |
| **standards.site** | **Instant** colour change to its red (#ff2e00) everywhere: nav, cards, footer. Buttons swap black and red, instant. | None. | Browser default. | Logos crossfade 500ms; the header slides away and back in 150ms. | None. | Hard cut. |
| **Linear** | Nav: colour and 8% white fill over about **150ms, cubic-bezier(.25,.46,.45,.94)**; footer links 100ms. | **Scale to .97 over about 170ms** on the main call. | 1px indigo outline, 2px offset. | Opacity 300ms on a spring-shaped `linear()` curve; 438 dots fade in on one chart. | Live product animations in each section. | Hard cut. |
| **Things** | **Instant** (84 of 84 have no transition): a 5% tint behind nav items, links tinted blue behind. | **25 `:active` rules**: links go a shade darker the moment they are pressed. | Browser default. | **None at all.** The calmest site measured. | None. | Hard cut. |
| **Phantom** | 400ms cubic-bezier(.22,1,.36,1) on fill and transform. | The call **shrinks to .985 on hover** over 400ms. | 4px orange outline on the logo; none on the rest. | **The whole page's colour changes** as sections pass (14 background transitions on `html`, 400ms). | A ghost character in the illustrations. | Hard cut. |
| **Ramp** | 150 to 300ms, material curves; 240ms colour on nav. | None. | Mostly none. | Opacity 400ms. | Stepper that swaps the product picture. | Hard cut. |
| **Vessa** | Nav colour 190ms, cubic-bezier(.3,.9,.1,1); inline links instant. | **Scale to .97** on the call, instant. The call's **letters roll** one by one on hover. | Browser default. | Screenshots crossfade 260ms in the "how it works" tabs. | A live, animated brand-guideline page in the hero. | Hard cut. |

What the good ones share: **controls answer at once and quietly** (100 to 200ms, a soft ease-out, colour or fill only); **a press is felt** (a shade darker, or a 3 to 5% scale) within one or two frames; **only the reveals are slow** (300 to 1000ms), and they are fades. Things shows that "no motion at all, but every press and hover answered" reads as craft, not as missing.

### 2.2 What ours does, element by element

| Element | Measured | Against the picks and the references |
|---|---|---|
| Bar words (Manifesto, Pricing) | Hover: fill and ink change **instantly** (1 frame). Leave: instant. | Fine in spirit (Are.na, Things, standards are instant too) but it is the only thing that responds; nothing else in the bar has a state. |
| Get Ghast pill | Hover: green darkens #0c7a57 to #096347, **instant**. | OK. The darker green is only 18% darker; at a glance nothing happens. |
| Any press (`:active`) | **No `:active` rule anywhere on the site.** Mouse down changes nothing on any link, pill, accordion item or button. | **Missing.** Sublime, Linear, Vessa, Raindrop, Things and Are.na all answer a press. The quietest answer that fits the picks: the fill one step darker, at once. |
| Focus (keyboard) | 2px malachite outline, 3px offset, on everything, instant. | **Ahead** of Sublime and Are.na (none visible), equal to Figma and every.to. Keep. |
| Inline and footer links | Underline colour to green, instant; footer links ink to full, instant. | Consistent, fine. |
| Transitions declared on interactive things | **30 of 31** links and buttons on the home page have no transition. | Instant is acceptable; the problem is the mix (below). |
| The big soft button | Photograph opens as a **circle from the pointer over 550ms**, cubic-bezier(.2,.8,.2,1), darkened to brightness .55 over 550ms, while the word turns white over **300ms ease**. On leave the circle **shrinks back to where the pointer left over 550ms**. | **Clumsy.** Durations do not match, so for about 100 to 250ms the dark word sits on the dark photo and nearly disappears (pair 06). The darkened sepia reads muddy beside Sublime's bright sky. On leave a shrinking photographic blob drifts under a word that is already dark again. Sublime: one 120ms crossfade, word and picture together, and the picture is alive. |
| The ghost on the full stop | Draws itself in 1.4s after 0.4s, blinks once at 2s (500ms). On hover **lifts 10px over 500ms on a spring curve, cubic-bezier(.3,1.4,.5,1)**, which overshoots by design; settles at 544ms. | The draw and the one blink are exactly the "one small living detail" the picks allow. **The lift is not**: pick 5 says no lift, and the motion rules say never bouncy. Replace with a second blink or the eyes following the pointer. |
| File-name chip | Follows the pointer over the stone; fades in 200ms. | Good: Sublime's chip, our file name. |
| The stone in the hero | The hero is held for 115% of a screen on a sticky stage; the stone rises 9% of the screen and grows to 106%, scrubbed by the scroll. | Tied to the reader, allowed. But for the first 15% of scrolling nothing else moves, which reads as a stuck page on a trackpad (visible in the video). |
| Lines fading in (`data-fade`) | Lines wait at **14% opacity** and come up to full over 700ms ease when they cross a threshold (a class, not scrubbed). | Sublime does the same at 1000ms. But 14% is unreadable: in several of the sixteen section screenshots a whole line sits as a ghost at the bottom of the screen ("Not a company's brand portal", "Start from a reason"). Start at 35 to 40% and use 300ms. |
| Manifesto statements | Each word fills from 14% to full as it passes the middle (scroll-driven, `view()` timeline, entry 30% to cover 48%). | Lovely and reader-driven. Keep, but on the manifesto page, not the home page (see the gaps). |
| The island typing a why | About **38ms a character** (the 40-character why takes about 1.5s), a green caret. | Right speed: reads as a person typing. |
| The block landing in the row | **Drops from 120px above and grows from 92% over 750ms on the spring curve** (overshoots), after the why is typed. Until then the row has **a visible empty hole** where it will land. | **Against pick 4** ("It quietly fades in. No drop, no spring.") and the motion rules ("never travelling across the screen"). The hole looks like a broken image for two seconds. |
| The search result appearing | Opacity 400ms, plus a **10px rise over 600ms on the spring curve**. | Against the picks (spring, travel). A 200ms fade is enough. |
| The row of reasons | 70s linear marquee, pauses on hover. | The one slow marquee the picks allow. Good. |
| Decision accordion | View Transition: **250ms crossfade** of the picture (and of the whole page root). Items have **no hover state** and no press state. | The crossfade is exactly pick 6. Two faults: the root crossfade is unnecessary (scope it to the picture), and an item you can click shows no sign of it until clicked. Raindrop tints the open item; ours does too, but the others never answer the pointer. |
| Covers ("Publish what you make") | No hover, no press. | Pick 5: "Only its edge darkens." Missing. |
| Blocks in the row | No hover. | Same: missing the edge-darkening. |
| "Ghast is d. +" | Border and ink darken on hover, instant; the field opens in place. | Fun and right. |
| Compare-page arrows | The arrow **slides 3px right over 120ms** on hover. | A small travel, the only one; inconsistent with everything else. Darken it instead. |
| Agents band pill | Hover to pale green and dark green ink, instant. | Fine. |
| The film | `preload=none`, poster shown; the browser's own controls **and** our Pause pill (two controls for one thing). | Duplicate controls. Pick one. |
| Theme picker | Native select; the theme swaps in one frame. | A 200ms crossfade (View Transition on the root) would make the toy feel made. |
| Page change | **Hard cut**: home stays painted until the new page is ready (about 530ms on localhost), then the next page appears in one frame. | Every reference is a hard cut too, so this is not behind; but a 200ms cross-document crossfade (`@view-transition { navigation: auto; }`) would put us ahead with one line of CSS, and is exactly pick 6. |
| Loading | First paint about 0.2s; fonts preloaded; no flash of other type; nothing animates in on load except the ghost drawing. | **Ahead.** Sublime shows a white page for most of a second and then shifts layout (CLS 0.17). |
| Reduced motion | Every animation and transition is removed under `prefers-reduced-motion`, and everything is readable without the script. | **Ahead** of Sublime, Are.na, Bluesky, Raindrop and standards (none of them honour it). |

### 2.3 The motion verdict

Ours is **inverted from the owner's picks**: the controls barely answer (no press anywhere, no hover on cards, covers, blocks or accordion items), while the content does the moving (a spring drop of 120px, a spring rise, a spring lift, a clip-path reveal). It also speaks **eight motion dialects** at once: instant fill (bar), instant darken (pill), instant underline (links), 120ms slide (arrows), 300ms colour (soft button word), 500ms spring (ghost), 550ms clip and filter (soft button), 600 to 750ms spring (landing, search). `site/README.md` and the comment at the top of the motion rules in `site/public/assets/site.css` still say motion is "short, springy", which contradicts `TASTE.md`; the code follows the old rule.

The fix is one small vocabulary, used everywhere: **hover = colour or fill, 150ms, ease-out (cubic-bezier(.2,0,0,1)); press = one step darker, at once; content arriving = opacity, 200 to 250ms; a picture changing = a crossfade, 250ms; edges darken on cards and blocks; nothing travels, nothing springs.** One living detail (the ghost's draw and blink), one marquee (the reasons).

---

## 3. Beautiful, elegant, fun: every section and page scored

One to five each. **B** beautiful, **E** elegant, **F** fun. One line why.

### Ours, home page

| Section | B/E/F | Why |
|---|---|---|
| Bar | 3/4/2 | Clean and small; the green pill is the only colour. Nothing to discover; on a phone Pricing disappears. |
| Hero | **5/4/4** | The best thing on the site: huge tight line, the malachite stone, the ghost on the full stop, the file chip. Loses a point on elegance for three lines of text under the stone and the held scroll. |
| Manifesto block | 4/3/2 | The serif statements are beautiful; on the home page they are three extra screens before the reader learns what Ghast does. Sublime moved theirs off the home page. |
| The turn | 3/4/1 | One grey line, but at 14% opacity for most of its screen. |
| Standards (job 1) | 2/2/1 | A dense specification sheet: 11 to 13px greys, hex codes in mono, five columns of small print. The single clearest idea on the page looks like a settings dump. |
| Capture (job 2): island and row | 3/3/4 | The island typing a real why is the fun moment. The row is mostly dark screenshots, so it reads as black slabs (the owner's hate), with a hole where the block will land. |
| Find by why | 3/4/3 | A real reason typed, the capture appears: good. The marquee of whys under it is the nicest small detail after the ghost. |
| Decisions accordion | 3/3/2 | The right pattern (Raindrop), the green card is strong; the screenshot is small and busy and the items have no states. |
| Publish (job 3) | 2/3/1 | Three covers in a row, small, with captions. A row of three, and nothing published looks like a room someone would want to visit. |
| Agents band (job 4) | 3/4/2 | Flat, confident green (Figma); the agent picture is a dark slab and the tool names in mono read as decoration. |
| Together | 2/3/1 | Two columns of grey definition lists. Merely correct. |
| Quiet column: "Ghast is" and pricing | 3/5/4 | Are.na's quiet column done well; the "+" is the best joke on the site. |
| The film | 2/3/2 | A grey mat around a dark slide in a grey frame: a slab. Two sets of controls. |
| Closing and last call | 3/4/2 | The closing paragraph fades at 14%; the big soft button is right; its hover is clumsy (section 2). |
| Footer | 3/4/3 | Four columns, the type line, the theme picker: Are.na's, well done. |

### Ours, other pages

| Page | B/E/F | Why |
|---|---|---|
| Manifesto | 4/4/2 | The Taihu stone and the serif make it the second most beautiful page. A long single column with no second picture. |
| Pricing | 2/3/1 | A 106px two-line headline for a two-line fact, then two cards with tick lists (now cards, not the Are.na list the README describes), then a long FAQ. |
| Colophon | 4/4/3 | Three real pictures as blocks, then honest prose. **Ahead of every reference.** |
| Compare index | 1/3/1 | Three flat grey tiles with a name in each: exactly the "flat colour tiles" the owner hates. |
| Compare pages | 2/4/2 | Honest and well written; a headline and plain text pairs. Sublime's compare page has its own object (an ice sculpture) and a big table. |
| Download | 2/4/1 | Clear, honest, platform cards. Correct. |
| Changelog | 2/3/1 | One long text entry. Linear's changelog leads every entry with a large picture. |
| Privacy, Terms | 2/4/1 | Plain-language drafts, gaps marked. Correct, as they should be. |
| 404 | 4/5/4 | The sleepy ghost, "Nothing kept here.", two ways out. **Ahead** (Linear's sends you to a log-in screen). |

### References

| Site and section | B/E/F | Why |
|---|---|---|
| Sublime hero | 5/5/4 | Light 120px type, the mossy stone, the butterfly, the chip. |
| Sublime "wtf is a knowledge worker?" | 4/5/4 | One grey line, the category flipped. |
| Sublime features (save, discover, search, create, publish) | 5/4/5 | Real, colourful objects scattered around a small grey heading; each composition different. |
| Sublime "people really love sublime" | 4/4/3 | Faces and real videos in a lightbox. |
| Sublime button and footer | 5/5/5 | The sky crossfade is the most delightful single interaction measured. |
| Sublime manifesto (/clouds) | 5/5/3 | A cloud sculpture, serif statements, a screen of air around each. |
| Sublime pricing | 4/4/4 | Every plan gets its own sculpture in a different material. |
| Sublime compare | 4/4/3 | Its own object again (ice), a big plain question. |
| Are.na hero | 3/5/4 | A definition with a blank, a live day count. |
| Are.na "How it works" | 4/4/2 | The real app large, desktop and phone, a stepper. |
| Are.na search demo | 4/4/4 | Real blocks, real search terms rolling past. |
| Are.na vision, pricing, the secret, footer | 3/5/3 | Numbers, a quiet list, four pieces of advice, a footer that changes colour with the theme. |
| Figma hero and features | 4/3/4 | Flat colour, the product huge and crisp; busy and 70 MB. |
| Bluesky hero and fragments | 4/4/3 | Real interface fragments overlapping; the sky. |
| Bluesky gradient cards | 2/3/2 | Teal-to-navy and coral-to-yellow gradients: the tell. |
| Raindrop accordions and "there's more" | 3/3/2 | Useful patterns, plain execution, painted blobs. |
| every.to home | 4/3/3 | Reads like a publication: illustrated covers, bylines. Dense. |
| standards.site hero and examples | 5/5/2 | The work full bleed, red full stops, a confident grotesque. |
| standards.site pricing | 4/4/2 | The product in the pricing. |
| Linear home | 4/4/2 | Precise, dark, product everywhere. Generic AI-era cadence. |
| Linear changelog | 4/5/2 | Dated, a large picture per entry. |
| Things home | 4/5/3 | The icon, the devices, awards and quotes; no motion at all and calm for it. |
| Phantom | 4/4/4 | Grown-up and playful; the page colour changes with each section. |
| Ramp | 4/4/2 | Sophisticated, product fragments, a stepper. |
| Vessa | 3/3/4 | A live guideline page in the hero, letters that roll; template-ish type. |

### Parts of ours that are merely correct

The standards fragment's small print; the Together section; the agents band's tool names; the film block; the compare index tiles; every compare page body; the pricing page; the download page; the changelog; privacy and terms; the accordion items' (missing) states; the covers' (missing) hover; the bar on a phone; the theme switch with no transition. Each is accurate and none would be screenshotted and sent to a friend.

---

## 4. Every gap

Effort: S under a day, M a few days, L a week or more. Priority: P0 do now, P1 next, P2 later.

| # | Reference | Area | What they do | What we do | Why it matters | The fix | Effort | Priority |
|---|---|---|---|---|---|---|---|---|
| 1 | Owner's picks; Sublime, Linear, Things | Motion: content | Content arrives by fading; nothing drops or bounces. | The block drops 120px with a spring (750ms); the search result rises on a spring (600ms); the ghost lifts on a spring (500ms). | Directly against picks 4 and 5 and the motion rules; springs on content read as template motion. | Landing: opacity 0 to 1, 220ms ease-out, in place, no hole before it (reserve its place at 0 opacity under a dashed edge, or show it from the start and highlight its edge). Search result: 200ms fade. Ghost: no lift; blink again or eyes follow the pointer. Remove `--spring`. Change the "short, springy" line in `site/README.md` and `site.css` to the picks. | S | P0 |
| 2 | Sublime, Linear, Vessa, Things, Raindrop | Motion: press | A press is felt at once: scale .95 to .97 (Sublime, Linear, Vessa), a shade darker (Things, Are.na), brightness .8 (Raindrop). | No `:active` rule anywhere. | A control that does not answer a press feels unfinished; designers notice. | One rule: links, pills, accordion items and the soft button go one step darker on `:active`, no transition. | S | P0 |
| 3 | Sublime, Linear, Figma | Motion: hover vocabulary | One speed and curve for controls (150 to 180ms ease-out). | Eight dialects: instant fills, instant darken, 120ms slide, 300ms colour, 500ms spring, 550ms clip-path and filter. | Inconsistency is the clearest sign of a site put together rather than designed. | Tokens `--t: 150ms` and `--ease: cubic-bezier(.2,0,0,1)`; all hovers colour or fill only, on that token; the compare arrow darkens instead of sliding. | S | P0 |
| 4 | Owner's pick 5 | Motion: cards | Edge darkens on hover. | Covers, blocks and the decision card have no hover at all. | The work is the loudest thing; it should answer the pointer, quietly. | Hairline edge to ink-3 over 150ms on `.coll`, `.blk` and anything that links. | S | P0 |
| 5 | Sublime | The soft button | Sky crossfades in about 120ms, word white at the same time, the clouds move; fades out on leave. | Clip-path circle over 550ms, darkened to .55, word over 300ms; mismatched, so the word vanishes for 100 to 250ms; shrinking blob on leave. | The page's main call; the one place the reference is pure delight and ours is clumsy. | Crossfade the photograph (opacity, 180ms) with the word turning white in the same 180ms; a brighter picture (no .55 brightness, a light scrim only behind the word); optionally a slow 6s drift of the photograph while held. | S | P0 |
| 6 | Sublime (live home), Are.na | Length and copy | Sublime's home is 9,360px and 372 words, its manifesto lives at /clouds; Are.na 6,014px and 939 words. | 12,853px and 1,445 words; 13,689px on a phone. | "Long-winded copy" is on the owner's hate list; most readers never reach the four jobs' second half. | Move the manifesto block to /manifesto (keep one statement, "Keep the why.", on the home page); fold Together into Publish (two lines and the "Coming" list in grey); turn the film into a lightbox behind a small card (Sublime's "people love it" card). Target under 9,000px and 800 words. | M | P0 |
| 7 | Sublime, Are.na, owner's hates | Capture row | Real things in many colours and kinds at their true shapes. | Mostly dark UI screenshots in a row, reading as black slabs, with a hole until the block lands. | "Solid black slabs" is on the hate list; the row is the proof the product holds real work. | Choose the example's lightest and most varied captures (a type specimen, a photo, a sketch, a slide, a colour study, a link card), labelled by kind; no hole. | S | P0 |
| 8 | Owner's picks | Scroll fades | Sublime starts pale and fades over 1s, but lines spend little time pale. | Lines wait at 14% opacity; several of the sixteen section screenshots show a line nearly invisible. | Unreadable text in place; the turn and the closing line are often seen as ghosts. | Start at 35 to 40% opacity and fade over 300ms; trigger earlier (when 15% in view). | S | P1 |
| 9 | Are.na, Linear, standards.site, Raindrop, Things | Real product shown | The first or second screen shows the real product large. | The first screen is the stone; the app first appears in the sixth screen, small. | Five-second clarity: a designer cannot see what they would use. | Second screen: the app, light theme, large, with the island over it typing a why (Bluesky's overlapping fragments), before the manifesto line. | M | P1 |
| 10 | Vessa, standards.site, Figma | The standards fragment | A standards page that looks worth publishing: big swatches, big type specimens, tabs that swap (Vessa: Logo, Color, Typography, Motion). | Five columns of 11 to 13px grey print and hex codes. | It is the idea a visitor should leave with ("standards for one person") and it looks like a spreadsheet. | Show it as a page: Principles in the serif at reading size with one cited capture each, colours as large chips from the pictures, type as a real specimen, Dropped in grey; or tabs that crossfade. Fewer words. | M | P1 |
| 11 | Sublime (pricing, compare, manifesto) | Inner pages | Each page has its own object or picture. | Only the manifesto and colophon have one; pricing, compare, download and changelog are a 106px headline and text. | Cohesion is there, delight is not; inner pages are where buyers decide. | One object or real picture per page (a third stone for pricing, the app on compare pages, the devices on download); headings at about 72px on inner pages. | M | P1 |
| 12 | Owner's hates | Compare index | (Sublime: a list with its object.) | Three flat grey tiles with names. | "Flat colour tiles" read as unfinished. | A ruled list: name, one line, arrow; or each tile the other tool's real logo-free screenshot beside ours. | S | P1 |
| 13 | Linear changelog | Changelog | Dated entries, a large picture each, short text. | One long text entry. | The changelog is proof of craft; it reads as release notes. | A picture per release (the stills already exist), a date, three lines, "everything" behind a disclosure. | S | P1 |
| 14 | Are.na, the README's own rule | Pricing page | A quiet list; "See what's included" expands. | Two cards with tick lists and grey pill buttons, under a 106px headline, then a long FAQ. | Cards with tick lists are the SaaS template; the README says a list. | The home page's two-row list, a disclosure for what each includes, the FAQ under small headings; headline at inner-page size. | S | P1 |
| 15 | Bluesky (labelled bottom bar), Sublime mobile | Mobile navigation | Every key page reachable from the top or bottom. | At 390px the bar shows Manifesto and Get Ghast only; Pricing, Compare, Colophon, Download only in the footer. | Most first visits are on a phone. | A small "Menu" word in the bar opening a sheet with the six pages, or keep Pricing and drop the brand word. | S | P1 |
| 16 | Sublime mobile | Mobile length and density | Mobile drops the manifesto; 7,398px. | 13,689px; the standards fragment shrinks to 11px print. | Long and dense on a phone. | Follows from fix 6 and fix 10; on phones show one standards section at a time. | M | P1 |
| 17 | All references | Page change | Hard cuts (no one does better). | Hard cut. | A chance to be ahead with one line. | `@view-transition { navigation: auto; }` with a 200ms root crossfade; same for the theme switch. | S | P1 |
| 18 | Raindrop | Accordion states | The open item is tinted; others answer the pointer. | Non-active items show nothing on hover; the View Transition also crossfades the whole page. | Clickable things must look clickable. | Hover: ink to full, 150ms; scope `view-transition-name` to the picture and set the root to none. | S | P1 |
| 19 | Are.na, Things, Vessa | Trust: numbers and people | Are.na: "15 years and 121 days", team size, 20,516 supporters; Things: awards and quotes; Vessa: designers signed up. | No person, no number; "Made by a designer who kept losing the why" with no name or face. | Specific, checkable facts are what make a site read as made by people (the teardown's main finding). | Name the maker with a photograph and city on the colophon and in the footer line; one live, true number (days since the first commit, captures in the example, releases). | S | P1 |
| 20 | Sublime "people really love it" | Proof in motion | A card that opens a lightbox with real people and a walkthrough. | The film sits in the page in a grey mat, with two sets of controls. | The film is good material presented as a slab. | A small card (poster, a play button, "One capture, 18 seconds") opening a `<dialog>`; one set of controls. | S | P1 |
| 21 | Phantom | Brand distinctness | A ghost character is part of Phantom's brand (named by the owner for maturity). | A ghost mark, a ghost in the hero, a ghost on the 404, and the name Ghast. | A designer who knows Phantom may read the ghost as borrowed. | Keep the ghost rare (hero and 404 only), drawn as a line, never filled lavender; check the mark against Phantom's side by side. | S | P2 |
| 22 | Sublime, Raindrop | Imports and the "there's more" grid | Importer logos under the save row; a 3x3 grid of small real features. | Neither (importers are not built). | Breadth without big cards. | When importers exist, list them under the capture row; a nine-item grid of real small features (voice whys, Figma versions, git, export studio, look back, undo) in the quiet column. | M | P2 |
| 23 | Bluesky, Vessa | Agents, for developers | A developer panel with quickstarts; Vessa draws MCP clients as pills around its mark. | A green band with tool names in mono and an agent screenshot. | Agents are the fourth job and the market is moving (Vessa ships this today). | Three quickstart cards (Claude Code, Cursor, any MCP client) with the one command each; the tool names only inside them. | M | P2 |
| 24 | Phantom | Section colour | The page's colour changes as sections pass. | Gesso throughout except the green band. | Optional flair, the kind the owner says must not be removed in the name of restraint. | Consider the page warming to a pale malachite tint behind the agents job, crossfaded over 400ms, instead of the hard green band. | M | P2 |
| 25 | Sublime | Sound | Optional sound, a mute pill. | None (the cookbook says skip for now). | Atmosphere for those who want it. | Leave until a sound is made for Ghast. | M | P2 |
| 26 | Figma | Focus style | A dashed 2px outline, on brand. | A solid 2px malachite outline. | Already good; could be ours alone. | Optional: dashed, to echo the capture frame. | S | P2 |
| 27 | Our own docs | Cohesion of rules | (n/a) | `site/README.md` and `site.css` say motion is "short, springy"; `TASTE.md` says quiet, never bouncy. | Agents follow whichever they read first. | Make the README and the CSS comment quote the picks. | S | P0 (with fix 1) |
| 28 | Dark mode, Are.na | Dark details | Are.na's whole page and footer change with the theme. | Dark works everywhere; the stone's black stand sinks into the charcoal. | Small, visible in the first screen at night. | A faint lighter ground under the stone at night, or a night photograph with a lit edge. | S | P2 |

---

## 5. Where Ghast is ahead

- **Weight and smoothness.** 1.7 MB and 32 requests for the home page (every other page 0.2 to 0.5 MB), one janky frame in 853 while scrolling. Sublime is 22.9 MB with 172 janky frames; Figma 70.7 MB with 367; Linear 631 requests. Nothing on our page shifts as it loads (CLS 0.002 against Sublime's 0.17). The side-by-side video shows it: Sublime is still painting its stone while ours is three sections down.
- **Accessibility basics.** No axe violations at A or AA on any page; a skip link; a visible, consistent focus ring; everything readable with the script off and with reduced motion on. Sublime has no visible focus and 44 contrast failures; Are.na hides focus; Things has 59 axe findings.
- **Dark mode with a picker**, remembered, on every page. Sublime, Figma, Raindrop, standards, Things, Phantom, Ramp and Vessa have none.
- **The colophon**, naming the faces and why, how every picture was made, how AI was and was not used, and the money. Only Are.na links one, and its is a line.
- **Honesty.** "Not released yet, runs from source", "Coming, not built yet", privacy and terms marked as drafts with the gaps highlighted, compare pages that say where the other tool is better. No reference is this candid.
- **The hero.** It holds its own beside Sublime's: a real object, huge tight type, a living detail, a real file name. Heavier type than Sublime's, which suits the line.
- **The 404.** A sleepy ghost and two ways out; Linear's sends you to log in.
- **The quiet column** ("Ghast is a., b., c., d. +" and pricing as a list) is Are.na's best move, done as well as Are.na does it.
- **Reader-driven type motion.** The manifesto's words filling as they pass the middle is more considered than any reveal measured on a reference.

---

## 6. The top ten fixes, in order

1. **Make the motion match the picks** (gaps 1 and 27): no spring, drop, lift or rise on content; the block fades in place with no hole; the ghost keeps its draw and blink and loses the lift; rewrite "short, springy" in the README and CSS. S.
2. **One quiet control vocabulary** (gaps 2, 3, 4, 18): 150ms ease-out colour or fill on every hover, one step darker at once on every press, edges darkening on covers, blocks and the decision card, states on accordion items, the compare arrow darkens instead of sliding. S.
3. **Rebuild the soft button's hover as Sublime's is built** (gap 5): one 180ms crossfade, word and picture together, a bright picture. S.
4. **Cut the home page by a third** (gap 6): the manifesto block to /manifesto, Together folded into Publish, the film behind a small card; under 9,000px and 800 words. M.
5. **Replace the black-slab capture row** with light, varied, real captures and no empty slot (gap 7). S.
6. **Show the real app large in the second screen**, the island typing over it (gap 9). M.
7. **Make the standards fragment look like a page worth publishing** (gap 10): reading-size principles, big colour chips, a real type specimen; or tabs that crossfade. M.
8. **Inner pages with their own object and a smaller headline** (gaps 11 to 14): pricing as a list, the compare index as a ruled list, a picture per changelog entry. M.
9. **Phone navigation and length** (gaps 15 and 16): a Menu word or keep Pricing in the bar; the shorter page follows from fix 4. S.
10. **Readable fades, a crossfade between pages, and a named maker** (gaps 8, 17, 19): start fades at 35 to 40% over 300ms; `@view-transition { navigation: auto; }`; the maker's name, face and one live true number on the colophon and footer. S.
