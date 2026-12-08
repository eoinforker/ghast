# The reference structure for the Ghast website

Read from the owner's 53-second screen recording of sublime.app (8 December 2026, 1918x928 desktop, scrolled top to bottom and back). This describes its **structure, layout, rhythm and behaviour** so Ghast's site can follow it section for section. Everything we ship is our own: our code, our words, our pictures, our type and colour. Their text, images, videos, fonts and code are not to be copied or committed. The quoted lines below are there only so you can recognise each section; Ghast's own copy for each section is under **Ours**.

Frames: `site/scripts/reference-frames.sh <recording.mp4>` cuts the owner's recording into numbered key frames in a folder outside the repo (they are someone else's pictures, so they are never committed). `site/reference-wireframe.png` is our own wireframe of the structure.

## The whole page at a glance

- Pure white page. Black and three greys for type. Colour only from pictures, plus one small accent pill in the bar.
- One narrow centre column (about 330px of body text at 1920 wide, about 17% of the width). Everything centred. Huge white space: most sections are one full screen tall.
- Two typefaces: a heavy, very tightly tracked lowercase grotesque for the big hero lines and the grey feature headings; a classic book serif (Times-like) for the manifesto, statements and labels in parentheses.
- Scroll-linked reveal: each block fades from very pale to full as it reaches the middle of the screen (frame 48 shows a line at about 10% opacity before it arrives). Cards in feature sections ease in and drift slightly apart as you scroll.
- No section labels, no numbered steps, no icons in tiles, no gradients, no shadows beyond a faint one on cards.

## Fixed chrome (on every screen)

1. **Bar, top**, transparent over white, about 40px tall.
   - Left: a small grey logo mark and the wordmark in grey sans, about 14px.
   - Right: two tiny pills about 11px text: "login" in light grey fill, "try now" in the accent colour (their lime). That is the only accent on the page.
2. **Sound toggle, bottom right**: a tiny grey "mute" pill (the page has optional sound).

## Sections, top to bottom

### 1. Hero (one screen)
- **Layout:** a two-line headline, lowercase, black, heaviest weight, tracking about -0.06em, line height about 0.9, set about 68% of the screen wide and centred. A wide photographic sculpture (about 70% wide) sits right under it and overlaps the bottom of the second line: the type is partly behind the object, so they read as one composition.
- **Small life:** a small real animal (a butterfly) perched at the end of line two. Under it, a tiny grey rounded chip that looks like a file name (".txt"), a private joke that appears near the cursor.
- **Caption:** three short lines in grey sans, about 15px, tight tracking, centred under the object ("…gives your ideas one place to grow").
- **Ours:**
  - Headline (decided): **Keep why you designed it that way.** Lowercase is not ours; keep sentence case. Set in Geist, heaviest weight we ship, very tight.
  - Object: **`public/photos/malachite.webp`**, a malachite scholar's rock on its stand (The Met, CC0; credits in `public/photos/CREDITS.md` and on the colophon). Its green is the only large colour on the page and matches Ghast's accent. A scholar's rock is a stone someone chose and kept on their desk to think with, which is what Ghast is for.
  - Small life: the ghost mark, drawn by hand, peeking over the object; hover shows a tiny chip in Geist Mono with a real file name from the example project (e.g. `why.txt`).
  - Caption: "Ghast keeps your design work, and the reasons, in one place."

### 2. The dream (one screen, then the manifesto runs on)
- **Layout:** a serif headline, regular weight, about 56px, two lines, tight leading, over a second sculpture that echoes the hero's silhouette in a different material (stone in the hero, cloud here). A second small animal (a dove) and another ".txt" chip. Then the manifesto column begins underneath.
- **Ours:** headline "Every design starts as a reason." The object is **`public/photos/taihu.webp`**, a pale Taihu limestone scholar's rock that arches like a cloud (The Met, CC0), echoing the hero stone in another material. Chip: `first-sketch.txt`.

### 3. The manifesto (several screens of one narrow column)
- **Layout:** centred column about 330px wide. Body paragraphs in the serif, about 17px, dark grey, leading about 1.2, 18px between paragraphs, each paragraph two or three lines. Every few paragraphs a **statement** on its own: the same serif at about 34px (or 48px for the biggest one), black, two or three lines, with a screen's worth of air around it.
- **Rhythm (theirs, for reference):** statement about what the company is for → short history in three beats (stories, the printing press, "In 1991, the Web arrived.") → statement "For a moment, the Internet was beautiful." → four paragraphs of what went wrong, each starting "We built…" → the biggest statement "Another world is possible." → statement naming the product as the answer → three paragraphs each starting "A place that/where…" → statement inviting the reader to picture a familiar place → one line on the balance it offers → statement "This is Sublime." → a warm line to whoever read this far → the big button.
- **Ours (draft, the owner to approve):**
  - Statement: "Designers make thousands of decisions a project."
  - History, three beats: "We used to keep them in sketchbooks." / "Then in files, named final_v7." / "Now they vanish into chats, comments and version history nobody reads."
  - Statement: "For a while, the work explained itself."
  - What went wrong, each starting "We…": "We kept the pictures and lost the reasons." / "We rebuilt the same ideas because nobody wrote down why they failed." / "We handed our work to AI tools that knew what we made but not why." / "We were asked to prove the work was ours, with nothing but the result."
  - Biggest statement: "Keep the why."
  - Statement: "Ghast is a place for the reasons behind your work."
  - Three "A place…": "A place where every capture carries one line about why." / "A place where the directions you dropped still teach you something." / "A place your tools can read, and you can always take with you."
  - Statement: "Think of the wall in a studio, covered in prints."
  - Line: "Everything in view, and every pin with a reason."
  - Statement: "This is Ghast."
  - Warm line: "If you read this far, you already keep a why or two. Welcome."

### 4. The big soft button
- **Layout:** a very large pill (about 430x124 at 1920), light grey fill, the action in grey sans at about 60px, lowercase. On hover the fill becomes a photograph (sky) and the words turn white. Under it, two tiny serif lines ("Built for minds that wander. And wonder.").
- **Ours:** "Get Ghast". On hover the fill becomes a real photograph of a designer's wall of prints (ours), words white. Under it: "Free for one person, forever. Open source."

### 5. The turn (one screen)
- **Layout:** one big line in light grey sans (#999), about 34px, three lines, centred, scroll-faded. It speaks straight to the reader and flips the category ("…knowledge worker? you are a creative human being.").
- **Ours:** "Not a mood board. Not a file server. A memory for how you design."

### 6-10. Features, one per screen
Each feature screen has the same skeleton: a **small heading** in grey sans (about 15px, three short lines, centred), a **caption** under it in light grey (about 11px, four short lines), a tiny grey **"try now" pill**, and **real content cards scattered around the heading** in a composition that changes per feature. Cards are real items at their true aspect ratio on white, with a faint border or none, and a tiny label.

6. **Save** ("save anything that makes you go 'whoa'"): a straight horizontal row of seven cards running off both edges, each a different kind, each labelled under it in the serif, in parentheses: (text) (article) (PDF) (social) (podcast) (audio) (website). Under the row, a line of small import-source logos, a tiny caption about importing, "try now".
   - **Ours:** "Capture anything, with one line about why." Row of real blocks from the example project: (screen) (sketch) (Figma version) (commit) (note) (link) (decision). Under it: "Already keep things elsewhere? Bring in Are.na, Pinterest, Eagle or a folder." (list only importers that exist when it ships.)
7. **Discover** ("save one idea, discover 100 more"): one card in the middle carrying a small blue "reference" pill, five cards scattered around it each with a pale "related" tag.
   - **Ours:** "Every decision, with what led to it." Middle: one decision card from the example project with a green "decision" pill; around it, the captures it cites, each tagged "evidence"; one dropped direction tagged "dead end".
8. **Search** ("find the thing, however you remember it"): a wide pale search field with a query being typed, result cards appearing above and below it.
   - **Ours:** "Find it by why, not by file name." The field types a real reason from the example project, and the matching capture appears.
9. **Create** ("create with what you save"): a loose ring of mixed cards (pictures, sticky notes in pale yellow and pale green, quote cards, one photographed object), caption about using saved things in other tools.
   - **Ours:** "Give your agents your taste." A ring of the example project's principles and decisions, with a small terminal-like card showing an agent reading them (real output from Ghast's memory tools). Caption: "Claude, Cursor or any MCP client reads your design memory, with a token you can revoke."
10. **Publish** ("effortlessly build your public library"): three fanned stacks of cards, each with a collection title in the serif and a count in parentheses, e.g. "Design Inspiration (49)". Caption: private by default, no likes, no comments.
    - **Ours:** "Share a room, or prove the process." Three stacks: a public room, a project's signed process, a decision log; counts are real. Caption: "Private by default. No likes, no followers count, no pressure."

### 11. People really love it
- **Layout:** small grey heading, then one rounded light-grey video card: a circular face cut-out of the person on the left, the product behind, a white play button. Clicking opens a white full-screen lightbox (close X top left) with the video. Several different testimonials and a founder video and a product walkthrough appear in that lightbox.
- **Ours:** only real people, with permission. Until there are some: one video of the maker explaining why Ghast exists, and one screen recording of a capture, start to finish (the site already has this film). Heading: "Why it exists."

### 12. Closing note
- **Layout:** a block of tiny grey sans lines, centred (five short stanzas), then a slightly larger grey two-line closer.
- **Ours:** "When everyone has the same tools, your reasons are your advantage. / A colour you chose and why. A layout you dropped and why. / Ghast is where those live. / So the next time you start, you start from what you know." Closer: "You start from a reason."

### 13. Last call
- **Layout:** the big soft button again, with one tiny line under it ("it's free until you can't live without it").
- **Ours:** "Get Ghast" / "Free for one person, forever."

### 14. Footer
- **Layout:** one tiny grey line above ("…a labor of love by a laid-back team… get to know us through our archives"), then a rounded light-grey panel about half the page wide, radius about 24px: the logo mark at top left, the wordmark centred, the two bar pills, then four short columns of tiny grey links, and a tiny copyright line.
- **Ours:** line: "Made by a designer who kept losing the why. Read the colophon." Panel columns: App (Mac, Windows, Linux, Web) · Ghast (Pricing, Manifesto, Changelog, Colophon) · Compare (Are.na, Sublime, Figma's history) · Source (GitHub, Privacy, Terms).

## Pages it links to (to mirror where Ghast has an equivalent)
iOS app · browser extension · zines · pricing · tutorials · terms · privacy · manifesto · ethos · wall of love · how-I-use-it series · how is this different (compare) · socials. Ours now: pricing, manifesto, changelog, colophon, privacy, terms, download; to add: compare pages, an agents quickstart, a students page.

## What not to carry over
Their copy, pictures, videos, fonts and code; their lime accent and blue pills (ours: one flat green, and greys); lowercase everywhere (ours: sentence case); anything we cannot honestly claim (testimonials, user counts).

## Elements worth borrowing from two more recordings

The owner also recorded bluesky.social (42 s) and raindrop.io (27 s), saying: "I don't really like Raindrop's website but some elements are interesting." The structure above (from the first recording) stays the spine. These are **elements** to work into it, in our own words, pictures and styling. Cut frames with `site/scripts/reference-frames.sh`; in this cloud session they are in the scratchpad under `ref-f4ba8009-…/key` (Bluesky) and `ref-0ea9e2af-…/key` (Raindrop).

### From Bluesky's site
- **Real controls, not whole screenshots.** Features are shown as small fragments of the real interface (a post card, a "Who can reply" panel with an Everyone/Nobody switch, a "Content filtering" table with Hide/Warn/Show segmented controls, a moderation-list row with a Subscribe button), two or three overlapping each other beside the text. They read as the product, crisp and legible.
  - **Ours:** use real fragments of Ghast: the island asking "Why?", a block with its italic why, the "Never share" toggle, a token row with Revoke, a direction card with "Chose / Dead end", a signed mark with its hash. Rendered from the app, at true size, not mock-ups.
- **Alternating two-column features** on a full-bleed colour field: heading and two lines of text on one side, the overlapping fragments on the other, sides swapping per feature.
  - **Ours:** only if it fits the reference spine; our field is the page colour, not a brand blue.
- **A white panel that answers "how is this different?"** set on the page: a headline, a paragraph, then two cards: one plain-language explainer (theirs is a comic), one deep technical paper with a named author.
  - **Ours:** "How is Ghast different?" (a short illustrated explainer, drawn by hand) and "How the record is signed" (the technical write-up in `ghast/docs`).
- **An ecosystem grid** ("locked open, not closed"): cards of real projects built on the open protocol, each a screenshot, a name, one line, "See project".
  - **Ours:** later, when real: agents and tools that read Ghast's design memory, and community-made importers. Never invented.
- **A dark developer panel:** a large pull-quote from a named person on one side; on the other, a small carousel of developer actions (1 / 4, arrows), each a short line and a link ("Get started with the API"); a slow ticker of short claims along the bottom edge.
  - **Ours:** "For agents and developers": quickstart cards for Claude Code, Cursor and any MCP client, the API docs and the source. A quote only from a real person who said it.
- **Footer:** the mark at left, three short columns (product, links, contact), a one-line legal note ("…is a Public Benefit Corporation") and three small social icons.
- **Not ours:** the gradient cards (teal-to-navy, coral-to-yellow), the italic emphasis inside headlines, the cloud-sky hero background, the press logo strip unless we are actually featured.

### From Raindrop's site
- **Feature accordions that swap the picture.** A heading and two lines, then a short list of sub-features (small icon + label). The active one opens on a pale tinted background with a sentence and "Learn more", and the screenshot beside it changes to match. Moving down the list walks through the product.
  - **Ours:** "Keep the why" with Capture / The island / Say it out loud; "Directions" with Branch / Chose / Dead end / Decision log; "Design memory" with Principles / Never share / Tokens and the read log. Each item swaps a real app picture.
- **Labelled view chips over a collage**: small pills (List, Headlines, Grid) placed over a loose stack of real cards, showing that one library has several views.
  - **Ours:** Blocks, Timeline, Evolution, Decisions, Themes as pills over a stack of the example project's real blocks.
- **Plain two-up blurbs:** pairs of short sections side by side, each a heading, two or three sentences and one or two small links (theirs: "Safe & secure" with Security & privacy and GitHub links; "No limits. Starting from $0" with Compare plans).
  - **Ours:** "Yours, on your computer" (Privacy, Source) beside "Free for one person, forever" (Pricing); "Your agents, your rules" beside "Proof you made it" (Verify).
- **"Access everywhere":** one line listing every platform as inline links, then one picture of the same library on a laptop, a tablet and a phone side by side.
  - **Ours:** "Mac, Windows, Linux, and any browser." with the real app on desktop and the web app on a phone.
- **"But wait, there's more":** a 3 × 3 grid of small items, each a tiny icon, a bold label and one line. Plain, dense, honest; it lists real features without making each a big card.
  - **Ours:** Voice whys, Figma versions, Git history, Folders, Export studio, Look back, Rooms for agents, Undo everything, Import (as real).
- **Footer:** language picker, two short link columns, and a small sign-off naming the maker and their city.
- **Not ours:** the painted brush-stroke blobs behind sections, the "New: AI Assistant" chip, the busy pastel highlight boxes.

### How these fit the spine
Keep the reference spine (hero, manifesto, button, the turn, features one per screen, video, closing, last call, footer). Inside **Features**, use Bluesky's real-control fragments as the cards around each heading, and Raindrop's accordion for any feature with several parts. After the features and before the video, add Raindrop's two-up blurbs and the "But wait, there's more" grid. Put Bluesky's "How is Ghast different?" panel and the developer panel between the video and the closing note.

### From Are.na's site (owner's recording, 50 s)
Frames in this cloud session: scratchpad `ref-arena/key` (43 key frames). Are.na is the closest in spirit to Ghast; several of its moves fit our spine better than the reference's.

- **Dark by default, four themes.** The page follows the system theme and the footer has a "Theme: System / Dark / Dawn / Light" picker. Each theme changes the whole page, including the footer's colour (pale lavender in one, deep navy in another).
  - **Ours:** Ghast already has light and dark; add the footer theme picker (System, Light, Dark) and keep it to those until a third theme earns its place.
- **A definition as the hero, with a blank to fill.** A tiny glyph mark, then "Are.na is", then a lettered list (a., b.) of two plain definitions, and **c. is a "+" button**: the reader is invited to add their own. Under it, one paragraph with **one live, bold number** (how long it has existed) and two small buttons.
  - **Ours:** an option for the hero or the manifesto's opening: "Ghast is / a. Where your design work keeps its reasons / b. A memory your tools can read / c. +" (the "+" opens a one-line field: "Ghast is…", saved nowhere, just a moment of play). Live number: only a true one, e.g. how many days since Ghast's first commit.
- **One narrow left-aligned column, small type, hairline rules.** All text sits in a single column about a sixth of the way in from the left, about 13 to 15px, with full-width hairlines between sections and a lot of black around it. Section titles are just bold small text ("How it works", "Pricing", "API", "The secret").
  - **Ours:** this is the plainest, least AI-looking layout of all the references. Use it for the second half of the page (after the features): how it works, vision, pricing, agents, principles.
- **"How it works" as a vertical stepper beside the real product.** A large desktop window of the real app with a phone overlapping its lower left corner; to the right, a thin vertical line with five steps (Capture, Arrange, Search, Connect, Network). The active step is white with one line under it; the others are grey. Choosing a step swaps both pictures (desktop and phone) to that step; it also advances on its own.
  - **Ours:** steps "Capture, Say why, Choose, Remember, Share", each swapping a real desktop picture and the web app on a phone. This can replace the reference's five one-per-screen features if the page runs long.
- **A real, working demo.** Under "No ads, no personalized recommendations" (three short paragraphs), a dark framed panel shows a grid of real blocks; a row of real search terms scrolls slowly across a search field that types one ("spatial discontinuity"); clicking goes to the real search results page.
  - **Ours:** under a short "No feed, no likes, no scores" block, the example project's real blocks in a framed grid, with a search field that types real reasons from it; clicking opens the web app on the example project. Honest and live, not a video.
- **"Long-term vision"** in plain paragraphs: who builds it, how many people, how it is paid for, with real numbers and a link to the business model.
  - **Ours:** who makes Ghast, that it is free and open source with no investors, what teams will pay for one day, and a link to the colophon and pricing. Real numbers only.
- **Pricing as a quiet list**, not cards: rows with a chevron, a small icon, the plan name, one line, and the price right-aligned ("Free / forever", "$70 / year or $7 / month"). "See what's included" expands below; "Compare all plans" links out.
  - **Ours:** two rows: "Ghast · Every individual · Free / forever" and "Teams · In preview · Free while in preview", then "See what's included" and "Pricing".
- **API** paragraph with two outline buttons ("View API documentation", "SDK, MCP, and other resources").
  - **Ours:** "For agents" paragraph with two outline buttons: "Connect an agent" (the quickstart) and "Source and API".
- **"The secret": four numbered principles**, each a bold title and two or three sentences.
  - **Ours:** four of Ghast's own principles, e.g. "1. Keep the why. 2. Keep the dead ends. 3. Your work is yours. 4. Tools should read your taste, not replace it." Each with two plain sentences.
- **Editorial strip:** a label and one line on the left, then a sideways row of article cards (picture, title, author, date), with grey placeholder shapes while they load.
  - **Ours:** later, when there is writing: case studies of real decision logs, and the changelog.
- **Footer:** the glyph and a one-line description; four columns (Discover, Product, Company, Support); a bottom row with app-store icons, the theme picker, legal links (Terms, Privacy, DMCA, Colophon) and **"…is entirely set in [typeface], a custom typeface by [foundry]"**.
  - **Ours:** same shape; the last line: "Set in Bricolage Grotesque, for what Ghast says, and Instrument Serif, for what it argues and for the words you write. Why these." (on the site since December 2026)

### Putting the four references together
- **Top half (the reference's spine):** the bar, the hero with the malachite stone, the dream with the Taihu stone, the manifesto, the big button, the turn.
- **Middle (features):** Are.na's "How it works" stepper with the real app, using Bluesky's real-control fragments where a step needs a close-up and Raindrop's accordion for a step with parts. Then Are.na's live, real search demo.
- **Bottom half (Are.na's quiet column):** "No feed, no likes, no scores"; long-term vision; pricing as a list; for agents; the four principles; the video "Why it exists"; Raindrop's "But wait, there's more" grid; the closing note; the last call; the footer with the theme picker and the type line.
