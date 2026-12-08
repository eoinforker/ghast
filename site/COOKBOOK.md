# The cookbook: every element, taken apart, made our own

Each element seen on the reference sites (from the owner's recordings of sublime.app, are.na, bluesky.social and raindrop.io, December 2026) is broken down into: **what it is**, **why it works**, **how it is made** (the technique, which nobody owns), and **ours** (Ghast's own version, built from our own assets, words and code). Nothing here copies their text, pictures, fonts or code. Status says where ours lives: `lab` (working in `site/lab/`), `site` (on the website), or `todo`.

The rule behind all of it: a technique is a tool, like a grid or a serif. A brand is the particular things a team made with those tools: their objects, words, colours and faces. We take the tools and make our own things.

---

## A. Structure and rhythm

### A1. One screen, one idea (Sublime)
- **Why it works:** each scroll is a page turn; nothing competes; the reader feels the pace.
- **How:** sections with `min-height: 100vh` (or `100svh` on phones), content centred with grid `place-items: center`, generous empty space rather than dividers.
- **Ours:** hero, the dream, each manifesto statement and each feature get their own screen. Status: `site`.

### A2. The narrow centre column (Sublime, Are.na)
- **Why:** short lines (35 to 45 characters) read like a book and slow the reader down.
- **How:** `max-width: 22rem` for body, `margin-inline: auto` (Sublime) or a fixed left offset of about a sixth of the page (Are.na).
- **Ours:** centred for the manifesto, left-offset for the quiet second half (vision, pricing, agents, principles). Status: `site` (centred), `todo` (left-offset half).

### A3. Hairline rules between sections (Are.na)
- **Why:** structure without decoration.
- **How:** `border-top: 1px solid` at about 8% ink, full width.
- **Ours:** used in the lab and the quiet half. Status: `lab`.

### A4. Statement and paragraph rhythm (Sublime manifesto)
- **Why:** big lines give the argument its beats; small paragraphs carry the detail.
- **How:** two sizes only (about 17px body, 34 to 56px statements), same serif, a full screen of air around statements.
- **Ours:** our own text (in `REFERENCE.md`), set in the chosen statement face. Status: `lab` (scroll fill), `site`.

---

## B. Type

### B1. Huge, very tight headline (Sublime hero, Figma)
- **Why:** confidence; the words become an image.
- **How:** a heavy grotesque at 8 to 12vw, `letter-spacing: -0.05em to -0.07em`, `line-height: 0.86 to 0.92`, two lines, balanced with `text-wrap: balance`.
- **Ours:** "Keep why you designed it that way." in **Bricolage Grotesque 800** (open licence) or Funnel Display. Status: `lab`.

### B2. A book serif for argument (Sublime, every.to)
- **Why:** serif reads as thought, not interface.
- **How:** a classic text serif at body and display sizes, upright, tight leading on statements.
- **Ours:** **Instrument Serif** or **Fraunces (soft)**; italic is kept for a person's own words. Status: `lab`.

### B3. Grey type as a voice (Sublime "the turn", feature headings)
- **Why:** grey reads as an aside, a quieter voice, without changing size.
- **How:** about 55% ink (`#8a8a8a` on white), checked at AA for the size used.
- **Ours:** the turn line and feature headings. Status: `site`.

### B4. A named typeface in the footer (Are.na colophon line)
- **Why:** shows care and authorship.
- **How:** one line: "set in X and Y".
- **Ours:** "Ghast is set in [headline face] and [statement face]. Colophon." Status: `lab` (`more.html` footer).

### B5. A lettered definition with a blank (Are.na "Are.na is a., b., c. +")
- **Why:** humble and playful: the product admits it is many things and invites you to add one.
- **How:** an ordered list styled `a.` `b.` `c.`; the last item is a button that opens a one-line input in place.
- **Ours:** "Ghast is / a. Where your design work keeps its reasons / b. A memory your tools can read / c. +", the "+" opens "Ghast is…" and keeps nothing. Status: `lab` (`more.html`).

---

## C. Objects and pictures

### C1. One photographed object under the headline (Sublime stone, cloud)
- **Why:** a single real thing gives the page a body and a memory; overlapping the type joins words and image.
- **How:** a cut-out photograph (transparent PNG or WebP), wide and low, placed so its top crosses the second line of type, `z-index` above the type; no frame, no shadow.
- **Ours:** the malachite scholar's rock (The Met, public domain), and later a photograph made for Ghast. Status: `lab`, `site`.

### C2. The echo object (Sublime: the same silhouette in stone, then cloud)
- **Why:** repetition with variation makes a theme.
- **How:** a second object with a related shape in a different material, same placement.
- **Ours:** the pale Taihu rock for "the dream". Status: `site`.

### C3. A small living thing (Sublime butterfly, dove)
- **Why:** life and a smile in a still composition.
- **How:** a small image or SVG perched on the type or object, with a gentle idle motion.
- **Ours:** the ghost mark, drawn as a line SVG that draws itself, blinks and lifts on hover. Status: `lab`.

### C4. A file-name chip near the cursor (Sublime ".txt" chips)
- **Why:** an in-joke that rewards curiosity.
- **How:** a small monospaced pill that follows `pointermove` inside an area, `position: fixed`, fades out on leave.
- **Ours:** real file names from the example project (`why.txt`, `filter-v2.png`). Status: `lab`.

### C5. Real content at true aspect ratio (Sublime features, Are.na grid)
- **Why:** honesty; the product is the proof.
- **How:** images with `object-fit: cover` only when the frame is the real ratio; captions in small type; a label of the kind in parentheses.
- **Ours:** blocks from the example project with their whys in italic. Status: `lab`, `site`.

### C6. Fragments of the real interface (Bluesky)
- **Why:** shows exactly what you will touch, at legible size, without a whole screenshot.
- **How:** rebuild small parts of the UI in HTML/CSS (or crop real captures), 2 or 3 overlapping, slight offsets, one soft shadow.
- **Ours:** the island asking why, a decision card, the never-share toggle, a token row with Revoke. Status: `lab` (island), `todo` (the rest).

### C7. A device line-up (Raindrop "access everywhere")
- **Why:** one picture says "it runs on everything".
- **How:** desktop and phone screenshots placed in simple frames, overlapping, bottom-aligned.
- **Ours:** the desktop app with the web app on a phone. Status: `todo`.

---

## D. Interaction and motion

### D1. Scroll-linked reveal (Sublime fade-in, Are.na)
- **Why:** the page answers the reader's pace.
- **How:** CSS scroll-driven animations (`animation-timeline: view()`, `animation-range: entry 30% cover 45%`) with an IntersectionObserver fallback; everything visible under reduced motion.
- **Ours:** manifesto words fill in one by one. Status: `lab`.

### D2. Object moves with the scroll (Sublime hero)
- **Why:** depth without 3D.
- **How:** `animation-timeline: view()` on a `transform: translateY() scale()` keyframe, on a sticky stage.
- **Ours:** the stone rises into the type. Status: `lab`.

### D3. The big soft button with a picture inside (Sublime "try" button)
- **Why:** a calm call to action that surprises on hover.
- **How:** a large rounded pill, light fill; on hover a photograph is revealed (`clip-path: circle()` from the pointer position via CSS variables), text turns white; a slight magnetic pull (`transform` toward the pointer).
- **Ours:** "Get Ghast" opening onto Garnier's drafting room (The Met, public domain). Status: `lab`.

### D4. A typing demo (Sublime search, Are.na search)
- **Why:** shows the product doing its one thing, live.
- **How:** a field that types a string character by character (`setInterval`), a blinking caret (`::after` with `steps(1)`), then a result appears.
- **Ours:** the island types a real why and the block lands in the grid; the search field types a real reason and the matching capture appears. Status: `lab` (island), `lab` (`more.html`, search).

### D5. Cards that fan on hover (Sublime collections)
- **Why:** a stack hints at more; the spread is a small delight.
- **How:** absolutely positioned cards with rotations; on hover, translate and rotate apart with a springy cubic-bezier.
- **Ours:** three versions of one direction. Status: `lab`.

### D6. A stepper that swaps the picture (Are.na "How it works")
- **Why:** one picture, many states; the reader drives.
- **How:** a vertical list with a thin line; the active step is ink, the rest grey; clicking swaps the image with the View Transitions API (`document.startViewTransition`), auto-advancing every few seconds when idle.
- **Ours:** Capture, Choose, Remember, Share with real app pictures. Status: `lab` (click), `todo` (auto-advance, phone picture).

### D7. Accordion that swaps the picture (Raindrop)
- **Why:** features with parts stay compact.
- **How:** `<details>`-like list; the open item gets a pale tint and a sentence; the picture beside it swaps.
- **Ours:** "Directions": Branch, Chose, Dead end, Decision log. Status: `lab` (`more.html`).

### D8. A slow marquee of real terms (Are.na search terms)
- **Why:** shows the breadth of what is inside.
- **How:** a duplicated row animated with `translateX(-50%)` on a long linear loop, paused on hover, masked at the edges.
- **Ours:** real reasons from the example project, scrolling past a search field. Status: `lab` (`more.html`).

### D9. A video lightbox (Sublime testimonials)
- **Why:** video stays out of the way until asked for.
- **How:** a card with a play button opens a `<dialog>` full-screen with the `<video>`; Escape or X closes.
- **Ours:** "Why it exists" with the capture film. Status: `lab` (`more.html`).

### D10. Theme picker in the footer (Are.na)
- **Why:** respect for the reader's setting, and a small toy.
- **How:** `data-theme` on `<html>` with CSS variables per theme; "System" follows `prefers-color-scheme`; saved in `localStorage`.
- **Ours:** System, Light, Dark. Status: `lab` (`more.html`).

### D11. Counting a real number (Are.na counter)
- **Why:** a specific, checkable fact.
- **How:** count once when visible, tabular figures.
- **Ours:** only true numbers. Status: `lab`.

### D12. Sound toggle (Sublime "mute")
- **Why:** atmosphere for those who want it.
- **How:** Web Audio or a short audio file on interactions, off by default, a tiny toggle.
- **Ours:** skip for now; revisit with a sound made for Ghast.

---

## E. Content and trust

### E1. Pricing as a quiet list (Are.na)
- **How:** rows: icon, name, one line, price right-aligned; "See what's included" expands.
- **Ours:** "Ghast · every individual · Free / forever", "Teams · preview · Free while in preview". Status: `site` (pricing page), `todo` (home list).

### E2. Long-term vision with real numbers (Are.na)
- **Ours:** who makes Ghast, no investors, open source, what teams will pay for one day. Status: `todo`.

### E3. Numbered principles (Are.na "The secret")
- **Ours:** "1. Keep the why. 2. Keep the dead ends. 3. Your work is yours. 4. Tools should read your taste, not replace it." Status: `todo`.

### E4. Honest compare pages (Sublime "how is this different?")
- **Ours:** Are.na, Sublime, Figma's version history; each says where the other is better. Status: `site` (being built).

### E5. "How is this different?" explainer plus a technical paper (Bluesky)
- **Ours:** a short hand-drawn explainer and the verified-process write-up. Status: `todo`.

### E6. Developer panel with a carousel of actions (Bluesky)
- **Ours:** quickstarts for Claude Code, Cursor and any MCP client. Status: `todo`.

### E7. "But wait, there's more" grid (Raindrop)
- **Ours:** nine small real features, icon + label + one line. Status: `todo`.

### E8. Footer as a small rounded panel (Sublime) / four columns plus legal line (Are.na)
- **Ours:** a rounded panel with four short columns, the theme picker and the type line. Status: `site` (panel), `todo` (theme picker, type line).
