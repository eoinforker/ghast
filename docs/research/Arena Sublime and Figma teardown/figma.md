# Figma teardown: website, brand, product loops, community, business, and gaps for Ghast

Research date: 2026-12-08. Facts are dated where they come from an earlier period. Sources were fetched or searched during this session. Forum and review material is anecdotal sentiment, not verified policy.

## 1. Website: homepage structure, copy, how product is shown, and why it feels human-made

### Takeaway
As of December 2026, figma.com is built around one platform claim ("Build with the full-stack creative canvas"). Below the hero, the page goes AI agent, then one workspace, then craft, then handoff, then social proof, then community templates. The look comes from a 2024 in-house identity: a custom typeface, a 29-colour palette of flat colour blocks, "jumbo" vector primitives and principled motion. It feels authored because it is opinionated and is visibly built in Figma by a named in-house team. It is not assembled from generic stock UI.

### Cited Findings
**Homepage, section by section (live page, Dec 2026)** — [figma.com](https://www.figma.com/)
- Nav: Products mega-menu, grouped "Design and explore" / "Build and ship products". It lists Figma Design, Make, Weave, Dev Mode, Motion, Specs, FigJam, Slides, Draw, Sites and Buzz. Then Solutions (use cases, roles, organisations), Community (Events, User groups, Customer stories), Resources (Blog, Plugins, UI kits, Templates, Learn) and Pricing. Right side: "Log in", "Contact sales", "Get started for free".
- Hero: "Build with the full-stack creative canvas" with a single CTA, "Get started". The hero is an 8-slide carousel.
- Logo bar: "Trusted by teams at" Airbnb, Atlassian, Dropbox, Duolingo, GitHub, Mercado Libre, Microsoft, Netflix, Pentagram, Slack, Stripe, NYT and Zoom, as a looping marquee.
- AI section: "Move fast in the right direction on an AI-native canvas". Teammates and AI agents share context. The agent is positioned as "your built-in creative collaborator".
- Workspace: "One workspace for your entire product development process". Two cards: "Design anything you can imagine" and "Build with intention".
- Craft showcase: "Powerfully expressive. Incredibly precise." A carousel of six feature visuals shows cursor-driven vector editing, typography and Weave node workflows.
- Handoff: "Start with design context. Build with consistency." (CTA to Make).
- Proof: "The products you love are designed in Figma", a customer quote, and "95% of the Fortune 500 uses Figma" (data as of March 2025).
- Community: "Explore what you can do in Figma / Browse resources made by the community", with a category carousel of templates (UI kits, portfolios, icons and others).
- Tone: short, declarative, confident headlines, "Explore …" CTAs, and heavy use of AI and enterprise credibility.

**Web system (Nov 2024)** — [Figma blog: Updating our web system](https://www.figma.com/blog/updating-our-web-system-for-a-new-era/)
- The team audited real component usage with a script. The main "Flex" layout component went from 48 to 24 variants. Centred text was removed, so left alignment is the default.
- Variables and theme modes replaced separate light and dark components. Breakpoints use shared XS–XXL names in both design and code.
- Page building blocks: layout templates, product heroes that combine illustration, motion and real product UI, a graphic prefooter featuring each product, and a closing sign-up CTA.
- More than 50 CTA button prototypes were tested in context. A "deconstructed" button was killed because its hover expansion broke layouts.
- Palette: 29 colours, 25 of them usable as web backgrounds. Body text is only black or white. Form errors use three reds for accessibility.
- Motion timing and easing were specified in Figma and handed to developers, which cut QA tuning.
- Quote: "We used to have design files with comment bubbles all over the place." Closing line: "the best tools are those that fade into the background."

**Brand refresh (Sept 2024)** — [Figma blog: Evolving our visual language](https://www.figma.com/blog/figma-on-figma-evolving-our-visual-language/)
- Four pillars: versatile primitives, dynamic compositions, an expanded palette built on variables, and integrated motion.
- Colour: the purple stays, joined by bold primaries, neons and muted earth tones. There are three hero schemes (Core, Warm, Cool). Each pairs two vibrant primaries with four secondaries and has light and dark modes. Colours sit side by side with no black outlines, which gives a "vibrating" contrast. Principles: "tonal vibrancy" and "adaptive schemes". Maximalist schemes are kept for emphasis.
- Illustration: "jumbo" vector primitives (blobs through representational forms) with oversized corner nodes, all built in Figma. Primitives have activation states: passive (solid), activated (pattern) and hyper-activated (wider spectrum).
- Composition moves: Overlap, Reveal, Clustering and Multi-move. They map to ideation, designing and building.
- Motion (Gilles Desmadrille): three principles, Craft (snappy), Interactivity (responds to input) and Freeform (camera and parallax). Core moves are selection, activation and transformation. A dashed marquee border signals collaboration.
- Product is often shown abstractly. The illustrations borrow UI idioms (selection handles, inspect, stickies, canvas) rather than screenshots.
- Damien Correll: "Enduring visual identities should be thought of as languages, not systems."
- The work was done by the in-house Brand Studio with Buck (out-of-home campaign) and Nimble (narrative).
- Coverage framed the concept as the playground as a metaphor for the canvas. The palette mixes bold primaries, neons and earthy tones, and Correll argued that a brand "owning" one colour is unrealistic in 2024 — [Creative Bloq](https://www.creativebloq.com/design/figmas-unapologetically-jumbo-new-identity-draws-inspiration-from-the-playground); [It's Nice That](https://www.itsnicethat.com/features/figma-brand-refresh-graphic-design-spotlight-160924)

**Type history**
- Whyte (with its inktrap variant, by Dinamo) was the brand face from 2019. Figma Sans, a contemporary grotesque by Grilli Type, replaced it in 2024. The family has Text, Display, Condensed and Mono cuts, plus Figma Hand by OH no Type — [Figma blog: Story of Figma Sans](https://figma.com/blog/the-story-of-creating-figma-sans/); [type-01](https://type-01.com/figma-rebrands-with-a-fresh-custom-font-by-grilli-type/); [Dinamo Whyte](https://abcdinamo.com/typefaces/whyte)
- Legacy Whyte still lingers in old Figma templates and breaks for users, a small brand-debt artefact — [Figma forum](https://forum.figma.com/ask-the-community-7/bug-whyte-font-is-missing-from-slides-template-9412)
- Config 2026 had its own visual identity, themed "digital tools, human expression" — [Figma blog (KR)](https://www.figma.com/ko-kr/blog/the-visual-identity-behind-config-2026/)

### Inferences
- The "human-made" feel comes from a few things. Brand work is published as process stories with named makers, and the "Figma on Figma" series doubles as product marketing. There are deliberate constraints: left-aligned text, black or white body text, and a fixed palette. The primitives are drawn with the product's own idioms (nodes, selection boxes, marquee). Ghast can copy this approach by publishing its own design decisions as Ghast captures ("Ghast on Ghast"). That also demonstrates the product.
- The 2026 homepage is noticeably more AI- and enterprise-led than the 2024 brand posts. Craft and community now sit below the fold. A designer-first tool can occupy the "craft and process, for the individual designer" tone Figma has moved away from.

### Gaps
- I could not read exact hex values or token names for the 29-colour palette.
- I did not fetch the individual product pages (Make, Sites, Dev Mode) section by section. Only the homepage nav and the Config recap describe them.
- I could not confirm whether the hero carousel uses video or interactive canvas versus static images. Fetched alt text suggests static images.

## 2. Product loops: multiplayer, FigJam, Dev Mode, Make/Sites/Buzz/Weave/Motion, AI and designer reaction, version history and rationale

### Takeaway
Figma has grown from one multiplayer design editor into a suite of 11 or more products sold through seats and AI credits. The 2026 strategy is an "AI-native", "full-stack creative canvas" where code is a design material and an agent sits on the canvas. Version history and branching are still built for reverting and merging. Nothing captures why a decision was made. Rationale lives in comments, Jira links and annotations.

### Cited Findings
- Product line-up (Dec 2026): Figma Design, Make, Weave, Dev Mode, Motion, Specs, FigJam, Slides, Draw, Sites, Buzz — [figma.com nav](https://www.figma.com/)
- Seat gating: Full seats get everything. Make is Full-seat only. Sites and Motion are Beta and Full-seat only. Buzz and Specs are Beta on all seats. Dev seats get Dev Mode, FigJam, Slides, Buzz and Specs. Collab seats get FigJam, Slides, Buzz and Specs. Viewers are free with basic inspect — [Figma pricing](https://www.figma.com/pricing/)
- Config 2026 (June 23–25, SF):
  - Code layers turn any layer into interactive code; waitlist, early access from July.
  - Figma Motion is a timeline-and-keyframes tool that exports CSS/JSON/React/MP4/GIF and is MCP-compatible.
  - The agent builds shader fills from text or a reference image.
  - Generative plugins let users describe a tool and have it built.
  - Weave tools offer node-based generative workflows.
  - The Figma agent gains skills, connectors (Notion, Slack, GitHub) and attachments. It launched to everyone the day before Config.
  - Agent chats are visible to teammates by default.
  - Framing: "code is a design material", with "design versus code" called a "false debate".
  - The recap does not mention memory, version history or branching.
  - Source: [Figma Config 2026 recap](https://www.figma.com/blog/config-2026-recap/); [TNW](https://thenextweb.com/news/figma-config-code-layers-ai-skills-plugins-animations)
- Q3 2026 usage signals: more than 80% of customers paying over $10K/yr used AI credits by end of October. MCP server usage tripled quarter on quarter, and write-back usage quadrupled. The share of AI work run on Figma's own post-trained design model more than doubled since July. CEO Dylan Field: "As code becomes a commodity, value is moving up the stack to design" — [24/7 Wall St](https://247wallst.com/cards/figma-q3-2026-earnings-fig-01m6m6dtbrf86hqs4ytzy14kj9)
- AI trust incident (July 2024): the "Make Design" AI feature was pulled after it produced near-copies of Apple's Weather app. Andy Allen of Not Boring Software found it. Field blamed third-party models and design systems, then took responsibility for weak QA under Config deadline pressure — [TechCrunch](https://techcrunch.com/2024/07/02/figma-disables-its-ai-design-feature-that-appeared-to-be-ripping-off-apples-weather-app/); [9to5Mac follow-up](https://9to5mac.com/2024/07/19/figma-explains-why-ai-kept-making-copies-of-apples-weather-app/)
- Version history is "more or less a chronological list of autosaves", and the diff view is limited. Branching is on higher tiers only, and Figma advises against using it for small or time-sensitive changes. Branch creation and merges create checkpoints — [Figma best practices: branching](https://www.figma.com/best-practices/branching-in-figma/); [LogRocket](https://blog.logrocket.com/ux-design/how-to-use-figma-branching-properly/); [Zeplin](https://blog.zeplin.io/UX-design-version-control)
- There are long-running user requests for "git-like versioning", sub-branches, and branching inside Make. Make versions store full history including prompts, and high version counts can hurt performance — [Figma forum: git-like versioning](https://forum.figma.com/suggest-a-feature-11/git-like-versioning-27857/index2.html); [Make branching request](https://forum.figma.com/suggest-a-feature-11/figma-make-structured-version-control-iteration-branching-for-ai-workflows-51303); [Make versioning limits](https://forum.figma.com/ask-the-community-7/figma-make-versioning-limits-44337)
- Teams' rationale workaround: explore in a branch, get approval, merge, then paste Dev Mode links into Jira. The "why" lives outside Figma — [Figma forum: version control management](https://forum.figma.com/report-a-problem-6/figma-version-control-management-55335)
- Figma's own web team uses Dev Mode annotations as the "single source" for handoff. Before that, they relied on comment bubbles — [Figma blog](https://www.figma.com/blog/updating-our-web-system-for-a-new-era/)

### Inferences
- Figma is pulling design toward code and agents. Its context for agents covers the current state of files, design systems, and attachments or connectors. None of these are a durable, structured record of decisions and abandoned directions. That gap fits Ghast's "design memory AI agents can read" exactly. Ghast could expose it through MCP, which Figma's own customers are adopting fast (MCP usage tripled quarter on quarter).
- Branching is paywalled and meant for heavy, merge-oriented work. Ghast's "directions" can be lightweight, free and about reasoning rather than merging files.

### Gaps
- I did not verify launch dates for Make, Sites, Buzz and Draw (believed to be Config, May 2025) or the Weave origin (believed to be the Weavy acquisition, late 2025) within this session. Treat them as unverified.
- I found no official statement on version history retention per plan. The pricing page table was garbled and showed "30 days" without a clear column.

## 3. Community and network effects

### Takeaway
Figma's growth engine is bottom-up. Free use and community files bring in students and individual designers, and non-designers then fill the multiplayer files. About two-thirds of monthly users are not designers. Community templates, plugins, Friends of Figma and Config (now including Config India) keep the ecosystem sticky.

### Cited Findings
- More than 13M MAU as of Q1 2025 (S-1), about 85% outside the US, and only about a third of them designers — [The Register](https://www.theregister.com/2025/07/01/figma_files_to_go_public/); [Figma newsroom](https://www.figma.com/newsroom/)
- About two-thirds of MAU were non-designers as of the quarter ended Dec 31, 2025 — [Figma newsroom](https://www.figma.com/newsroom/)
- More than 220 Friends of Figma groups worldwide, per the 2024 year in review. The groups are "run by the community, for the community" — [Figma 2024 recap](https://www.figma.com/blog/figma-2024-we-shipped-it-you-shaped-it/); [friends.figma.com](https://friends.figma.com)
- A third-party tracker counts more than 2,500 plugins and 220 widgets. This is not an official count — [Fig Stats via Product Hunt](https://www.producthunt.com/products/fig-stats/makers)
- Plugin developers objected to a change in how plugin users are counted, saying it would push new developers to quit. This shows creator-programme friction — [Figma forum](https://forum.figma.com/ask-the-community-7/new-method-for-counting-plugin-users-will-force-a-large-number-of-new-plugin-developers-to-quit-27122)
- The first Config India was announced for Bengaluru on Oct 15, 2026 — [Figma Config 2026 recap/coverage](https://www.figma.com/de-de/blog/figma-deepens-investment-in-india/)
- The homepage uses community templates as a funnel ("Browse resources made by the community"). The pricing page lists education discounts — [figma.com](https://www.figma.com/); [pricing](https://www.figma.com/pricing/)

### Inferences
- Ghast can borrow several of these patterns: free unlimited individual use, shareable public artefacts (published process records as community "files"), local meetups, and process stories with named makers. An open-source licence also turns plugin-style contributions into a community loop without Figma's marketplace gatekeeping.

### Gaps
- I found no official 2026 figures for plugin count, creator payouts or Friends of Figma chapters. I also found no current numbers on the education programme.

## 4. Business model, pricing, IPO and Adobe history

### Takeaway
Figma is a public, seat-plus-AI-credit SaaS growing about 40% a year at roughly $1.5B 2026 revenue. Its gross margin is being squeezed by AI inference, and its stock is far below the IPO-day peak. The March 2025 seat model and the 2026 AI-credit allowances are the main pricing levers, and both are friction points with users.

### Cited Findings
- Adobe's ~$20B acquisition was abandoned in Dec 2023 after EU and UK regulatory opposition, and Adobe paid a $1B termination fee — [Fortune](https://fortune.com/2025/07/01/figma-ipo-s-1-after-20-billion-adobe-deal-abandoned-dylan-field/)
- S-1 filed July 1, 2025 (NYSE: FIG). 2024 revenue was $749M (+48%) — [The Register](https://www.theregister.com/2025/07/01/figma_files_to_go_public/); [SEC S-1/A](https://www.sec.gov/Archives/edgar/data/1579878/000162828025035381/figma-sx1a.htm)
- IPO on July 31, 2025, priced at $33. The stock opened at $85 and closed at $115.50 (about +250%). Market cap estimates range from about $48B fully diluted to about $68–70B — [Morningstar](https://www.morningstar.com/stocks/figmas-250-ipo-pop-puts-spotlight-underwriters-pricing); [Crunchbase News](https://news.crunchbase.com/public/saas-figma-first-day-ipo-trading-triples/); [Renaissance Capital](https://www.renaissancecapital.com/IPO-Center/News/112482/figma-flies-up-250-percent-in-largest-ever-pop-for-a-billion-dollar-ipo)
- Q3 2026, reported Nov 4, 2026, per [24/7 Wall St](https://247wallst.com/cards/figma-q3-2026-earnings-fig-01m6m6dtbrf86hqs4ytzy14kj9) and [Crypto Briefing](https://cryptobriefing.com/figma-q3-2026-revenue-391m-up-43/):
  - Revenue was $391.4M, up 43% year on year.
  - FY26 guidance is about $1.5B, and Q4 guidance is $402–404M.
  - NDR is 131%. 16,566 customers pay over $10K and 1,717 pay over $100K.
  - Non-GAAP gross margin is 82%, down from 86%, because of AI infrastructure costs. GAAP operating loss was $119.2M.
  - The stock fell about 10% after the report and hit a 52-week low of $16.28 (about $7.5B market cap) on Nov 19, 2026.
  - Some outlets give a different earnings date (Nov 8), so check the 8-K.
- Seat model (effective at renewals from March 11, 2025): Collab, Dev and Full seats. The Dev and Collab seats kept the prices of the old Dev Mode and FigJam seats. The increase fell on the Full seat — [Figma Help](https://help.figma.com/hc/en-us/articles/27468498501527)
- Current list prices — [Figma pricing](https://www.figma.com/pricing/):
  - Professional: Full $16, Dev $12, Collab $3 per month.
  - Organization (annual): $55 / $25 / $5.
  - Enterprise (annual): $90 / $35 / $5.
  - Starter is free.
  - Third-party trackers put the Organization Full seat at $45 before the change and Enterprise at $75 — [UserJot](https://userjot.com/blog/figma-pricing-2025-plans-seats-costs-explained); [AlternativeTo](https://alternativeto.net/news/2024/12/figma-to-increase-subscription-plans-and-pricing-up-to-33-in-2025)
- AI credits — [Figma pricing](https://www.figma.com/pricing/):
  - Starter: 150 a day, up to 500 a month.
  - Professional Full: 3,000 a month. Organization Full: 3,500. Enterprise Full: 4,250.
  - Dev and Collab seats: 500 a month.
  - Extra credits are available as pay-as-you-go or subscription add-ons.

### Inferences
- Figma's money comes from organisations: high NDR and large customers. Individual designers and students are an acquisition channel, not the revenue base. AI costs are pushing Figma to meter creative iteration. A free, local-first tool with no per-iteration cost is the structural opposite.

### Gaps
- I did not read the S-1 directly for exact language on the risks of bottom-up adoption or the Adobe fee accounting.

## 5. What designers love and complain about

### Takeaway
People still love Figma's core craft and multiplayer. The complaints, which grew through 2025–2026, cluster around billing and seats, metered AI credits that punish iteration, unreliable AI output, performance regressions, bloat and half-finished betas, and a sense that Figma now serves enterprises and AI rather than designers. Penpot is the usual open-source escape route, but migration is lossy.

### Cited Findings
- AI credit backlash (Mar–Apr 2026 forum thread, "Figma Make AI Credit Limits Not Feasible"):
  - Top-ups at about $0.024 per credit look expensive next to the 3,000 credits bundled with a $16 seat.
  - One user says 3,000 credits vanished in under 8 hours of work.
  - Teams pay for credits on every Full seat even when only 2–3 of 11 seats use AI.
  - Quote: "the product encourages rapid iteration, while the pricing discourages iteration."
  - Requests: rollover, a fair-use cap, a design-only licence.
  - Source: [Figma forum](https://forum.figma.com/share-your-feedback-26/figma-make-ai-credit-limits-not-feasible-51713/index10.html)
- AI quality: users report that about half of AI outputs are incorrect or "fake UI". Some suspect Make quality drops near the credit limit. Others say "overhyped and underdelivered" — [forum: incorrect outputs](https://forum.figma.com/report-a-problem-6/ongoing-issues-with-figma-ai-incorrect-or-fake-ui-outputs-51430); [credit-limit quality](https://forum.figma.com/share-your-feedback-26/does-figma-make-quality-drops-off-when-nearing-monthly-credit-limit-50543); [overhyped](https://forum.figma.com/share-your-feedback-26/figma-ai-overhyped-and-underdelivered-39411)
- Performance and bloat (2026): one user calls the app "borderline unusable" (March 2026). Another post says fix rendering before adding features (January 2026). Others ask "Has Figma become too feature heavy" and point to broken, half-baked betas. A June 2026 post says Figma has "lost its way" to an AI-driven roadmap — [forum: performance advice](https://forum.figma.com/report-a-problem-6/unsolicited-humble-advice-to-figma-focus-on-application-performance-49628); [feature heavy](https://forum.figma.com/ask-the-community-7/has-figma-become-too-feature-heavy-56680); [half-baked betas](https://forum.figma.com/ask-the-community-7/so-many-things-in-beta-broken-or-half-baked-in-figma-design-what-s-up-53689); [lost its way](https://forum.figma.com/share-your-feedback-26/poor-figma-you-ve-lost-you-re-way-55233)
- An r/FigmaDesign thread from Jan 2025, "Disappointed in Figma", says the focus on AI and Slides departs from what designers need. A Figma employee replied that they were following the thread — [Reddit mirror](https://redlib.ssps.io/r/FigmaDesign/comments/1hxgg9y/disappointed_in_figma_thoughts)
- Reasons designers leave are mostly billing: seats added unnoticed, a hard-to-find cancel button, paying for developer access, and where files are stored. They rarely leave over the editor itself. Penpot can't open .fig files and needs an exporter plugin. Plugin-dependent teams should stay — [Hackceleration](https://hackceleration.com/labs/switch/figma); [Dupple](https://dupple.com/learn/figma-alternatives); [Open Design](https://open-design.ai/blog/figma-alternatives/)
- An HN discussion, "Penpot: The Open-Source Figma", exists. I did not read the thread itself — [HN mirror](https://hn.nuxt.dev/item/46064757)

### Inferences
- The strongest pain is economic and directional, not about craft. Ghast should not compete on editing. It should be explicitly free, predictable, local and designer-first, and it should never meter iteration.

### Gaps
- I gathered almost no first-hand 2026 Reddit or X sentiment. Search returned mostly Figma's own forum. I did not read Hacker News threads directly.

## 6. Gaps a free, local-first, open-source companion (Ghast) could exploit

### Takeaway
Figma keeps the current state of designs and increasingly feeds AI agents. It does not keep the reasoning: why a direction was chosen, what was rejected, and who decided. That reasoning is scattered across comments, branches, Jira and Slack, and it sits behind paid seats, cloud lock-in and metered AI. Ghast's captures with a one-line "why", decision logs, agent-readable memory and a verified process record target exactly that unowned layer.

### Cited Findings
- No built-in rationale capture. Rationale goes into comments, annotations and Jira links — [Figma forum](https://forum.figma.com/report-a-problem-6/figma-version-control-management-55335); [Figma web-system post](https://www.figma.com/blog/updating-our-web-system-for-a-new-era/)
- Version history is a list of autosaves. Branching is paywalled, merge-oriented and discouraged for small changes. Make history balloons with prompts — [Figma branching guide](https://www.figma.com/best-practices/branching-in-figma/); [Make versioning](https://forum.figma.com/ask-the-community-7/figma-make-versioning-limits-44337)
- Agent context in Figma is attachments, connectors and skills, and agent chats are team-visible by default. There is no durable decision memory — [Config 2026 recap](https://www.figma.com/blog/config-2026-recap/)
- Customers are rapidly adopting MCP with Figma (usage tripled quarter on quarter) — [24/7 Wall St](https://247wallst.com/cards/figma-q3-2026-earnings-fig-01m6m6dtbrf86hqs4ytzy14kj9)
- The AI-copying incident (2024) and "fake UI" complaints show that provenance and trust matter. Users want to know where an output came from — [TechCrunch](https://techcrunch.com/2024/07/02/figma-disables-its-ai-design-feature-that-appeared-to-be-ripping-off-apples-weather-app/); [forum](https://forum.figma.com/report-a-problem-6/ongoing-issues-with-figma-ai-incorrect-or-fake-ui-outputs-51430)
- Files live in Figma's cloud and are hard to migrate, and storage location is a stated reason people leave — [Hackceleration](https://hackceleration.com/labs/switch/figma)

### Inferences
- Opportunities for Ghast:
  1. **Agent-readable design memory over MCP.** Decisions, rejected directions and the "why" sit beside Figma's own MCP server, so coding agents get intent and not just pixels.
  2. **Free, unlimited "directions".** Ghast can offer lightweight branching of reasoning that Figma paywalls and discourages for small changes.
  3. **A verified, human-authored process record.** This answers AI-provenance anxiety and helps portfolios and case studies, especially for students on the free tier.
  4. **Local-first and file-based.** Process memory survives seat changes, plan downgrades, or leaving Figma for Penpot.
  5. **No metered iteration.** Ghast can be the opposite of AI credits.
  6. **Designer-first tone.** Figma's site has moved toward AI and enterprise.
- Brand patterns to learn (not copy):
  - A strict, small palette with flat colour blocks and black or white text.
  - A custom-feeling primitive vocabulary drawn from the product's own UI idioms. For Ghast these could be the capture frame, the "why" line and the decision node.
  - Left-aligned, short declarative headlines.
  - Motion built on product verbs (select, activate, transform).
  - Process stories with named makers.
  - Showing the real product, not abstract AI imagery.

### Gaps
- I found no quantitative survey on how designers document rationale today. The evidence here is anecdotal forum posts.
