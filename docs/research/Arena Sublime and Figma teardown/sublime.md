# Sublime (sublime.app): product, website, app and business teardown

Research date: 2026-12-08. Facts are current unless a date is given. Watch for name collisions: "Sublime" search results are dominated by Sublime Text, Sublime Security, Sublime Systems, and an unrelated "Sublime" AI journal on Product Hunt (`producthunt.com/products/sublime-2`, launched July 2025). None of those are sublime.app. The company's legal name is **Sublime Internet, Inc.** Its earlier name was **Startupy**.

## Positioning, copy and homepage structure

### Takeaway
Sublime calls itself "a second brain with a soul". The tone is lowercase, warm and anti-attention-economy. It talks to "creative people", not knowledge workers. AI is barely named on the homepage: features are framed as human outcomes ("save one idea, discover 100 more", "find the thing, however you remember it"). Every section ends with the same "try now" CTA.

### Cited Findings
- The page title, OG title and hero read "Sublime — A second brain with a soul", with the subline "inspiration is everywhere. and nowhere." The hero has two CTAs, login and "try now". The hero image is a stone-and-flowers logo. — [sublime.app](https://sublime.app)
- The meta description takes a plainer SEO line: "a personal knowledge management tool designed to help you save, organize, and create with everything that inspires you", plus "Trusted by leading thinkers and creatives worldwide." — [sublime.app HTML](https://sublime.app)
- The homepage runs in this order. Each section's headline is a benefit, and each ends with "try now":
  1. Hero.
  2. Intro: sublime gives "your ideas one place to grow". It calls "knowledge work" a misnomer and addresses users as creative people.
  3. Capture: "save anything that makes you go 'whoa'". Covers the web, the extension and iOS, with 11 content types listed (PDF, social, podcast, audio, website, video, highlight, image, book, text, article).
  4. Import: "already saving stuff elsewhere?" Kindle, X, Instagram, Readwise and Raycast.
  5. Discover: "save one idea, discover 100 more". It surfaces hand-curated related ideas that other people found interesting, and preview cards are labelled "related".
  6. Search: "find the thing, however you remember it". You can search by context, feeling or half-remembered detail.
  7. Create: "create with what you save". Covers Google Docs, ChatGPT, Claude, and Canvas (an infinite whiteboard).
  8. Public library: "effortlessly build your public library". No likes or comments. Real-looking example collections are shown with counts: "My Canon (27)", "Design Inspiration (49)", "The Art of Writing (31)".
  9. "people really love sublime". Instead of testimonials, this is a philosophy block: users are "scavengers first", "you start from a point of view".
  10. Pricing tease: "it's free until you can't live without it."
  11. Footer: "a labor of love by a laid-back team that takes ideas seriously".
  — [sublime.app](https://sublime.app)
- The homepage never uses "Connections" or "Discover" as feature names. The feature is described only as "related" ideas. (I found no evidence that a feature called "Sublime Connections" or "Sublime Connect" exists in current copy.) — [sublime.app](https://sublime.app)
- The footer IA reads like a culture site as much as a SaaS site:
  - Product: iOS app, browser extension, zines (on Metalabel).
  - Company: pricing, a YouTube tutorials playlist, terms, privacy.
  - About: a manifesto at /clouds, an "ethos" (published as a Sublime card), a "wall of love" (published as a Sublime collection), a "how I sublime" series (also a collection), and "how is this different?" at /compare.
  - Connect: X, Instagram, LinkedIn, a public Slack, Substack, YouTube.
  — [sublime.app](https://sublime.app)
- Dogfooding: About pages such as the ethos, the wall of love and "how I sublime" are published as Sublime cards and collections, not as static marketing pages. — [sublime.app](https://sublime.app)
- The manifesto at /clouds is short and lyrical, with one line per beat. It moves from the history of how ideas spread, to the early web, to its critique of the attention economy and "markets for likes", to "another world is possible", to Sublime as a space for "focus, creation, serendipity, solitude, and community" (compared to a favourite coffee shop), and closes with an invitation to be "one of us". It does not mention AI. — [sublime.app/clouds](https://sublime.app/clouds)
- The /compare hub has pages for Notion, Are.na, MyMind, Apple Notes, Readwise, Evernote and Raindrop. — [sublime.app/compare](https://sublime.app/compare)
- Versus Are.na: Sublime says Are.na has "Brooklyn designer energy", a grid, and keyword-only search, and that you must pick a channel when adding a block. Sublime pitches save-first/organize-later, multi-collection cards, notes, Canvas, an extension screenshot tool, a web and PDF highlighter, Kindle/Readwise import, and podcast capture through the "Podcast Magic" companion app. It claims embeddings and OCR power conversational search. It concedes that Are.na is better if your content is mostly visual and you only need basic archiving. — [sublime.app/compare/arena](https://sublime.app/compare/arena)
- Versus mymind: Sublime says "Sublime rejects the idea that AI tagging alone is enough". It favours intentional collections plus semantic search, social and public modes, and "related ideas" while you write. It concedes mymind suits passive visual collecting. — [sublime.app/compare/mymind](https://sublime.app/compare/mymind)
- April 2024: the founder admitted people like the "vibe" but don't know what Sublime does, and wrote a "show, don't tell" post. In it she called Sublime "less PKM and more CKM" (communal knowledge management), and said profile pages work as a "think-in-bio". — [Substack, Apr 20 2024](https://sublimeinternet.substack.com/p/what-does-sublime-actually-do)

### Inferences
- The copy pattern is a benefit headline in plain lowercase, a single CTA repeated, and real collections with counts as proof. Ghast could copy that structure and replace "whoa" with design-process language such as "why", decision and room.
- Sublime's long-running struggle to explain itself, which the founder admits, is an opening. A product with a crisp job ("remember why you made each design decision") can out-explain a "second brain with a soul".
- Sublime treats its marketing as content inside its own product. Ghast could publish its own decision log or rooms publicly as its About and changelog.

### Gaps
- I found no "Sublime Connect" or "Sublime Connections" branding. It may be older naming or a misremembering.
- I could not read the /ethos card text or the wall-of-love content in detail.

## Visual design system and craft

### Takeaway
The site is a hand-built Vite/React app, not a template. It pairs one licensed display face (Control Upright, a variable font) with Times New Roman and the system UI-rounded face. The palette is soft greys plus a neon lime green, hot pink and electric blue. Corners are large and rounded. It uses UI sound effects and video. The brand imagery (stones, flowers, clouds) and zines/merch make it feel crafted.

### Cited Findings
- Fonts are a self-hosted variable "Control Upright" (`/fonts/control-upright.woff2`, weight 100–900) as the display face, the system stack with the `ss12` stylistic set as `--font-sans`, `ui-rounded` as `--font-rounded`, and "Times New Roman" as `--font-times-new-roman`. — [sublime.app CSS](https://sublime.app/assets/index-C1kDUA8_.css) (inspected 2026-12-08)
- Colour tokens (with light and dark variants):
  - Greens: `--color-green-2:#cbffa6` (pale neon lime) and `--color-green-1:#38744d`.
  - Washes: `#e5fbd4` and `#d9f7c3`.
  - Signal green: `--color-green-signal:#27ff39`.
  - Accents: `--color-pink:#ff40ff`, `--color-blue:#0af`, `--color-red:#ff193f`.
  - Neutrals: "silver-cloud" `#f8f8f8`, light `#fafbfc`.
  - The token names ("silver-cloud", "ribbon-selected") echo the cloud/manifesto metaphor. The dark mode uses a GitHub-like palette (`#0d1117`, `#e6edf3`).
  — [sublime.app CSS](https://sublime.app/assets/index-C1kDUA8_.css)
- The radius scale is generous: sm 10px, md 15px, lg 20px, xl 25px, 2xl 30px, 4xl 40px. Cards are soft and pill-like. — [sublime.app CSS](https://sublime.app/assets/index-C1kDUA8_.css)
- The bundle includes `use-sound`, so there are UI sound effects. Videos (`site.webm`, `card-video.mp4`, `testimonials-preview.mp4`) show the product in motion. There is a Tolt affiliate script (an affiliate/referral program). The landing OG image is `/images/landing.jpg`. — [sublime.app HTML](https://sublime.app)
- Real user content appears as named collections with item counts ("My Canon (27)" and so on) and as "related" card previews. The "how I sublime" series of member videos is linked as proof. — [sublime.app](https://sublime.app)
- The brand extends to print and objects: "Whoa" zines (production around $6–7k against around $15k revenue, per the founder), a candle (featured in Lenny's holiday gift guide), and Metalabel releases. — [Mehdeeka, Dec 9 2025](https://mehdeeka.substack.com/p/sublime-brand-deep-dive); [sublime.app footer](https://sublime.app)

### Inferences
- The "crafted" signal comes from a few choices: one distinctive variable display font against a deliberately plain serif and system face, a nonstandard accent palette (lime, magenta) instead of SaaS blue, sound, physical artifacts, and the founder's voice. Ghast can get there with similar discipline at near-zero cost, for example an open-licence characterful font plus a single unusual accent.
- The dark-mode token values look borrowed from GitHub Primer, so the in-app dark mode is probably less bespoke than the marketing.

### Gaps
- I did not view rendered screenshots, so the motion/scroll behaviour and the illustration style (stones, clouds) are inferred from asset names and copy rather than seen.

## Core product loops, features and AI

### Takeaway
The loop is capture → card → collection (many-to-many, save first and organize later) → "related" cards from your own and other people's libraries → semantic search → create (Canvas, export to LLMs via MCP) → optionally publish public collections. AI is used underneath (embeddings, OCR, summaries/"insights", MCP) but is presented as taste, memory and serendipity, not as "AI". Platforms are web, a Chrome extension and iOS. There is no Android app.

### Cited Findings
- The unit is the "card". Cards go into "collections", which the founder treats as intentions or questions, and one card can sit in many collections, so there are no tags. Related cards from other users' libraries enable "choose your own adventure" browsing. Smart search works by description. Public collections live on a profile, and you can follow people. Kindle and Readwise import were supported in 2024. — [Substack, Apr 2024](https://sublimeinternet.substack.com/p/what-does-sublime-actually-do)
- Capture works through the web, a Chrome extension (including screenshots) and iOS. There is a built-in web and PDF highlighter, and podcast capture through the Podcast Magic companion app. — [sublime.app/compare/arena](https://sublime.app/compare/arena)
- The iOS app (v3.2.0, Nov 13 2026) handles links, highlights, notes, articles, books, podcasts, videos, images and PDFs. Recent additions are reader mode, dark mode, an Offprint integration and subtype filtering. The listing says bulk edit and upload are not available. — [App Store](https://apps.apple.com/app/sublime-internet/id6449081538)
- Integrations are Kindle, X, Instagram, Readwise and Raycast. Export goes to "Claude or any LLM (via MCP)", CSV or ZIP. The pricing page also lists "insights & summaries" and "related cards, search & discovery" as metered features. — [sublime.app/pricing](https://sublime.app/pricing)
- Sublime MCP lets users chat with Claude grounded in their saved readings, highlights and bookmarks. The founder calls it "a rudimentary example of boutique intelligence". Her AI thesis is that "artfully curated contexts matter more than powerful models" and "By default, AI is a homogenization machine". She also previews Metal, a third-party tool by David Anastácio that brings Sublime collections into projects. — [Substack, Nov 21 2026](https://sublimeinternet.substack.com/p/boutique-intelligence-general-intelligence)
- In 2024 the founder said AI would be added "in a way that doesn't feel lame". — [Substack, Apr 2024](https://sublimeinternet.substack.com/p/what-does-sublime-actually-do)
- Third-party directories label it an "AI knowledge manager for creative work" on Chrome Extension, Web and iOS. — [ToolFinder](https://toolfinder.com/tools/sublime)
- Product posts in recent months are mostly about Reader Mode (Oct 2026). Most other Substack posts are editorial, such as the "Humanmaxxing" interview series and essays. — [Substack archive](https://sublimeinternet.substack.com/archive)
- The CSS bundle contains Scalar (API reference UI) styles, which suggests a public API docs surface. — [sublime.app CSS](https://sublime.app/assets/index-C1kDUA8_.css) (inference from code; unconfirmed)

### Inferences
- Sublime is text- and reading-first: highlights, books, podcasts, articles. Visual and design workflows are secondary, and Sublime itself concedes Are.na and mymind are better for visual collecting. Nothing ties saves to the work they fed (projects, versions, decisions).
- MCP export is premium-only and positioned as "chat with your library". Sublime does not offer agent-readable structured memory such as decisions or rationale. Ghast's "design memory AI agents can read" can be free and structured, for example decision logs with a "why" field.
- Note that "related" content from other people's libraries depends on network density. Designers working on private client projects cannot use a public commons for confidential work.

### Gaps
- I found no detailed, current documentation of how "insights & summaries" work or of Canvas capabilities.
- I could not confirm a desktop app, Firefox/Safari extensions, or Android. The 2024 comments asked for all three, and no source shows them shipping.

## Community, content strategy, founder, team, funding

### Takeaway
Sublime is a founder-led, newsletter-driven community business run by Sari Azout. It has a small team, a roughly $2.4M pre-seed raised from many small cheques, a large Substack audience, and a public Slack. It grows through essays, zines, events and creator sponsorships rather than paid acquisition.

### Cited Findings
- Founder: Sari Azout, based in Miami Beach. — [Round Funded](https://www.roundfunded.com/en/investor/sari-azout)
- Timeline: founded as Startupy in 2021, rebranded to Sublime in 2023, about 18 months of private beta, public launch on April 11, 2025. — [Mehdeeka, Dec 2025](https://mehdeeka.substack.com/p/sublime-brand-deep-dive)
- Dec 2022: about $2.4M raised; a team of about six (three senior engineers, a head of product, a designer, and Azout); 500+ people had paid for access to her curated database; a "Season Zero" beta; a "build slow" philosophy of waiting for product-market fit before scaling. — [Mercury Meridian, Dec 2022](https://mercury.com/blog/sari-azout-startupy)
- The pre-seed came "mostly from small checks from a lot of different people". Crunchbase lists Betaworks among the investors. Tracxn lists $1.3M, which conflicts with the $2.4M figure. — [search summary of Crunchbase](https://www.crunchbase.com/organization/startupy); [Tracxn](https://tracxn.com/d/companies/sublime/__9qAVRq69o92jfW-T9EZ6hKHlztf6hKWP-7VSGDvO4uU) (unverified details; the sources conflict)
- Apr 2024: a waitlist of about 30,000, admitting "a few hundred" per week, with founding badges capped at 1,000 and pay-what-feels-right premium pricing. — [Substack, Apr 2024](https://sublimeinternet.substack.com/p/what-does-sublime-actually-do)
- Dec 2025 figures:
  - Members: about 1,000 paying members at the end of beta, and later (per a Reddit post) over 1,100 paid and about 15,000 free.
  - Audience: about 63k subscribers to the Sublime Substack and about 79k to Azout's personal Substack. The public Slack has about 1,800 members, with no community manager.
  - Team: LinkedIn lists 2–10 employees.
  - Growth: Azout says the first 1,000 paying customers came from Substack. Other channels are Reddit posts (r/SaaS, r/productivityapps, r/PKMS, r/raycastapp), small podcast and creator sponsorships (for example Wild Geese), member-hosted events, and the "How I Sublime" YouTube series.
  - Reach: X has 9k followers (Sublime) and 23.9k (Azout). YouTube has 1.2k subscribers.
  - The author criticises heavy dependence on the founder's personal brand.
  — [Mehdeeka, Dec 9 2025](https://mehdeeka.substack.com/p/sublime-brand-deep-dive)
- Content in late 2026:
  - Interview and essay series: "Humanmaxxing" (Packy McCormick, Nadia Asparouhova, Zoe Scaman), "26 people on their favorite reads", "boutique intelligence > general intelligence".
  - Events: a "saloon archive series" of five events (Oct 2026).
  — [Substack archive](https://sublimeinternet.substack.com/archive)
- Positioning in interviews: Sublime is "a knowledge management tool, bridges to other minds, or a human-curated search engine". — [Pins newsletter interview](https://pins.substack.com/p/sari-azout)

### Inferences
- The moat is taste and community rather than technology. The paying base is small (around 1,100 paid by late 2025, roughly $75k+ ARR minimum by the Mehdeeka author's estimate), so the business is fragile and founder-dependent.
- The network effect ("related" from other libraries) only works at density in Sublime's core genres: essays, tech/creator culture, writing. It is thin for specific design-craft niches.

### Gaps
- I found no audited 2026 user, paid-member or revenue numbers.
- The investor list could not be confirmed from primary sources.

## Business model and pricing

### Takeaway
Freemium with annual-only paid plans: Basic is free with every feature listed only as "Limited", Premium is $75/yr, Premium+ is $100/yr, and Lifetime is $400. The paid perks mix software with community (events, Substack membership, zines, investor updates). There is no team plan.

### Cited Findings
- Basic (free) lists every feature as "Limited", with no numbers given: cards, collections and canvases; privacy and collaboration; related cards, search and discovery; insights and summaries; integrations. — [sublime.app/pricing](https://sublime.app/pricing)
- Premium is $75/yr: unlimited everything, advanced privacy, all integrations, and MCP/CSV/ZIP export. — [sublime.app/pricing](https://sublime.app/pricing)
- Premium+ is $100/yr and marked "most popular". It adds members-only events, a paid Substack membership, merch and zine discounts, and an archives vault. — [sublime.app/pricing](https://sublime.app/pricing)
- Lifetime is $400. It adds a 1:1 concierge onboarding call and investor updates. — [sublime.app/pricing](https://sublime.app/pricing)
- No monthly plan, team plan, or stated AI usage limits. The same prices appear as iOS in-app purchases. — [sublime.app/pricing](https://sublime.app/pricing); [App Store](https://apps.apple.com/app/sublime-internet/id6449081538)
- There is an affiliate program via Tolt, and ToolFinder members get 20% off the first year. — [sublime.app HTML](https://sublime.app); [ToolFinder](https://toolfinder.com/tools/sublime)

### Inferences
- With a $75 annual minimum, no monthly option, and vague "Limited" free limits, the paywall is friction for trialists. A free, open-source tool wins on this axis outright.
- With no team or workspace plan, design teams and studios are unserved.

### Gaps
- The exact free-tier caps (number of cards, searches, related cards) are not published.

## What users love and complain about

### Takeaway
Public feedback is sparse but warm. People love the calm, no-likes atmosphere and the StumbleUpon-like serendipity. The complaints that do surface are about privacy being paywalled, the $75 upfront price, and missing bulk operations and platforms. I found no meaningful Hacker News, Reddit or Product Hunt discussion of sublime.app.

### Cited Findings
- App Store: 4.1/5 from 33 ratings. Praise includes "the most magical online space & community", comparisons to early StumbleUpon, and the calm no-likes design. A Nov 2025 complaint says making a collection private required subscribing and that $75 is too much before knowing whether you'll use it. — [App Store](https://apps.apple.com/app/sublime-internet/id6449081538)
- The App Store listing notes that bulk edit and upload are not available. — [App Store](https://apps.apple.com/app/sublime-internet/id6449081538)
- Chrome Web Store: 5.0 from 13 ratings, as surfaced by search. Reviews include "perfect addition to my second brain workflow" and praise for surfacing "more of the good stuff". — [Chrome Web Store](https://chromewebstore.google.com/detail/sublime/fnliebffpgomomjeflboommgbdnjadbh/reviews) (via search snippet)
- 2024 community comments asked for Android, a Firefox extension, and desktop. — [Substack comments, Apr 2024](https://sublimeinternet.substack.com/p/what-does-sublime-actually-do)
- Hacker News: no threads about sublime.app found. All results were about Sublime Text. — [HN search results](https://news.ycombinator.com/item?id=23311093)
- Product Hunt: `producthunt.com/products/sublime` is Sublime Text, and `sublime-2` is an unrelated AI journal. I found no sublime.app launch page. — [PH sublime-2](https://www.producthunt.com/p/sublime-2/sublime)
- Analyst critique: founder-brand dependence, a "performance" of conviction, and possible community noise at scale. — [Mehdeeka, Dec 2025](https://mehdeeka.substack.com/p/sublime-brand-deep-dive)

### Inferences
- The small number of public ratings (33 on iOS, 13 on Chrome) shows a niche audience despite a large newsletter following. The product's reach lags the founder's media reach.
- No evidence was found on performance or AI-quality complaints. That reflects missing data, not proof of quality.

### Gaps
- No Reddit threads were retrievable, even though Sublime itself posted on r/PKMS and r/productivityapps. Direct comparisons with Are.na, mymind or Readwise from users remain unsourced.

## Weaknesses and gaps a newcomer (Ghast) could exploit

### Takeaway
Sublime is a beautifully branded reading-and-inspiration commons for writers and thinkers. It is not a working designer's process tool. It has no notion of projects, versions, decisions or rationale. Its visual handling is admittedly weaker than Are.na and mymind. Privacy, export to agents and unlimited use all sit behind a $75/yr paywall, and it is closed source with no team plans, no Android and no desktop.

### Cited Findings (supporting evidence, already cited above)
- Visual-first users are pointed to Are.na and mymind by Sublime's own compare pages. — [compare/arena](https://sublime.app/compare/arena); [compare/mymind](https://sublime.app/compare/mymind)
- Privacy and MCP export are paywalled, and "Limited" free tiers are unspecified. — [pricing](https://sublime.app/pricing); [App Store review](https://apps.apple.com/app/sublime-internet/id6449081538)
- iOS, web and Chrome only. No bulk edit or upload. — [App Store](https://apps.apple.com/app/sublime-internet/id6449081538); [ToolFinder](https://toolfinder.com/tools/sublime)
- The founder admits the product is hard to explain. — [Substack, Apr 2024](https://sublimeinternet.substack.com/p/what-does-sublime-actually-do)
- The AI thesis is "curated context > model", and MCP is called "rudimentary". — [Substack, Nov 2026](https://sublimeinternet.substack.com/p/boutique-intelligence-general-intelligence)

### Inferences
- **Process, not inspiration.** Sublime captures what inspires you. Ghast can capture what you did and why: captures with a one-line why, decision logs and rooms. No competitor here models decisions.
- **Agent memory as a free, first-class format.** Sublime validates the "boutique intelligence" thesis but ships it as premium, "rudimentary" chat-with-library. Ghast can make structured, open, local-first design memory (decisions, rationale, project context) readable by any agent for free. That beats Sublime on its own stated thesis.
- **Private-by-default for client work.** Sublime's serendipity relies on public libraries, and privacy costs money. Designers under NDA need private rooms and team sharing for free.
- **Teams and studios.** There is no team plan anywhere in Sublime, so Ghast's projects and rooms fill that gap.
- **Patterns worth borrowing:**
  - One-line lowercase benefit headlines, each ending in a CTA.
  - Real collections with counts as social proof.
  - Publishing About, ethos and wall-of-love pages inside the product (dogfooding).
  - A manifesto page.
  - Compare pages that concede the competitor's strengths, which builds credibility.
  - One characterful display font plus plain system and serif faces, an unexpected accent colour, sound, and physical artifacts such as zines.
  - Community events hosted by members.
  - Newsletter-led growth with interview series.
- **Risks to avoid:** Sublime's vagueness ("second brain with a soul") and its dependence on the founder's personal brand.

### Gaps
- Without hands-on use I could not assess performance, search quality, or the quality of "related" results for design content specifically.
