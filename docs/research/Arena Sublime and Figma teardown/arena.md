# Are.na: product, website, app and business teardown (as of Dec 2026)

Method note: the live pages (are.na homepage, /about, /roadmap, help.are.na, editorial post on Areal, App Store listing) were fetched on 2026-12-08. The homepage and /editorial render some lists in the browser, so a static fetch showed placeholder article cards. Ignore that artefact. Paywalled or blocked sources (Artforum founders' history, Fast Company 2018) are cited only through what search snippets showed. No Hacker News or Reddit threads came up in searches, so complaint evidence relies on App Store reviews, a Pratt IxD critique, a byline partner piece and listicles. That gap is noted below.

## 1. Positioning, copy and information architecture

### Takeaway
The homepage defines Are.na mostly by what it refuses to do: no ads, no personalized recommendations, no algorithmic feed. It pairs a plain functional line with a poetic one, then backs the voice with numbers anyone can check (years running, paying supporters, MRR). The voice works because the principles are concrete and the counts are open to checking. It reads as a small group of people talking, not a brand.

### Cited Findings
- Hero, Dec 2026: "Are.na is" leads into two lines. One is functional (online software for saving and organizing the content that matters to you). The other is poetic: "A toolkit for assembling new worlds from the scraps of the old." CTAs: Sign up and Download the app. — [Are.na homepage](https://www.are.na/)
- Community counter: "For the last 15 years and 121 days," followed by who the community is (students, designers, academics, collectors, researchers). The counter ticks in years and days, so the site's age itself becomes a proof of trust. — [Are.na homepage](https://www.are.na/)
- "How it works" has five numbered verbs, each with one line: Capture (photos, notes, files, webpages), Arrange (searchable, editable channels), Search (your channels, your network, all of Are.na), Connect (reuse content in new contexts over time), Network ("discover people through content and ideas through people"). — [Are.na homepage](https://www.are.na/)
- Principle callout: "No ads, no personalized recommendations." Content comes only from a network the user builds on purpose. Under it sit suggested search tags such as "spatial discontinuity", "surface of excess", "early internet" and "semiotics". These tags are both a taste signal and a way into search. — [Are.na homepage](https://www.are.na/)
- "Long-term vision" block: many co-founders and a small team (4 full-time across product, engineering, editorial and operations, plus 1 part-time iOS developer). The company is independent and funded entirely by members, and its only business is making Are.na worth paying for. It shows a live count of 20,516 Premium supporters and links to the business model page. — [Are.na homepage](https://www.are.na/)
- Then come Pricing (Guest free forever; Premium $7/mo or $70/yr; Plus Plus $150/yr), an API block (API docs plus SDK/MCP resources), and "The secret", a list of four numbered principles: go down rabbit holes; "if you see something, save something"; "creativity is just connecting things"; and the goal is engaging more deeply with the world, not self-improvement. After those: Editorial grid, footer. — [Are.na homepage](https://www.are.na/)
- Footer tagline: "A platform for connecting ideas and building knowledge." Columns: Discover (Explore, Search, Editorial, Community projects, Annual books, Gift Shop); Product (About & features, Pricing & plans, Roadmap, Browser extensions, Developers); Company (Team, Press archive, Editorial newsletter, Instagram, X); Support (Help Center, Contact, Feedback, Community Guidelines). Legal includes a Colophon, which says the site is set in Areal, a custom typeface by Dinamo. — [Are.na homepage](https://www.are.na/)
- The App Store copy repeats the stance as "ad-free and algorithm-free, independent since 2011". — [App Store](https://apps.apple.com/us/app/are-na/id1299153149)
- Broskoski defines the product by absence: no advertising, no algorithm driving a feed. A podcast description frames the philosophy as giving you space rather than sorting things for you. — [search results summarizing Public Infrastructure podcast](https://publicinfrastructure.org/podcast/40-arena) / [Study Hall Q+A](https://studyhall.xyz/?p=258)
- Outside descriptions include "playlists, but for ideas", "Internet memory palace", "idea thrift shop", "Pinterest for snobs" and "the thinking person's Pinterest". — [AlternativeTo](https://alternativeto.net/software/are-na/about); [byline guide](https://www.bylinebyline.com/articles/guide-to-arena); [Lummi listicle](https://staticpages.lummi.ai/blog/best-pinterest-alternatives)

### Inferences
- Homepage order: identity, then longevity proof, then mechanics (5 verbs), then refusals, then the people and money behind it, then price, then developers, then philosophy, then editorial. Money and team come before price, so the price reads as membership, not a fee.
- Why the voice works: short declaratives, numbered lists, lowercase-feeling humility, concrete numbers instead of adjectives, and philosophy stated as advice to the reader ("allow yourself..."), not as product claims. The odd search tags do the job of showing who belongs.
- For Ghast: copy the pattern of a functional line plus a manifesto line, a verb-based "how it works", and transparent counters. An open-source project could show contributors, self-hosted instances, or "decisions logged".

### Gaps
- Exact counter behavior (live-ticking vs static) and any motion on the homepage could not be verified from a static fetch.

## 2. Visual design system

### Takeaway
The visual identity is near-invisible on purpose. It has used Arial-like type since 2014, now the custom Areal (Aug 2025). Black on white, dense grids of blocks with small grey metadata, almost no chrome, illustration or brand color. The content supplies the visuals, and the plainness reads as human-made, web-native and anti-marketing.

### Cited Findings
- In 2014 Are.na simplified its interface and "adopted Arial across the board". Areal (announced Aug 21, 2025, by Johannes Breyer of Dinamo, Charles Broskoski and Meg Miller) is a revival based on the early web version of Arial (2.82), traced from screenshots. It is meant to look nearly identical: "Looking at Arial and Areal should feel like refreshing a browser page." — [Are.na Editorial: Introducing Areal](https://www.are.na/editorial/introducing-areal-are-nas-new-typeface)
- Areal features: refined stems, extra characters and ligatures, mono and semi-mono variants for UI, a variable "dark mode axis" that lightens weight on dark backgrounds, and Are.na-specific glyphs such as the stars. — [Are.na Editorial](https://www.are.na/editorial/introducing-areal-are-nas-new-typeface); [Dinamo newsletter](https://abcdinamo.com/newsletter/the-dinamo-update-areal-custom-typeface-arena)
- Stated goal: the interface should "fade into the background" so content stands out. — [Are.na Editorial](https://www.are.na/editorial/introducing-areal-are-nas-new-typeface)
- Hacker News commenters were skeptical that the difference was visible. One suggested the real motive was customization and licensing. — [HN thread mirror](https://hn.svelte.dev/item/45012995)
- iOS: a two-column grid with subtle labels "feels like a blank notebook rather than a social media feed". There are no engagement metrics or trending content. — [Pratt IxD critique, Feb 2026](https://ixd.prattsi.org/2026/02/design-critique-are-na-ios-app-2/)
- No likes, favorites or shares exist in the product. — [Wikipedia](https://en.wikipedia.org/wiki/Are.na)
- The roadmap lists shipped view modes: table view, presentation mode, reader mode, pinned blocks, channel preview, and a dark mode update. — [Are.na roadmap](https://www.are.na/roadmap)

### Inferences
- The human-made feel comes from a default-looking system font, no stock imagery or illustration, user content as the only imagery, visible metadata (who connected what, when), and a typeface story told as craft (refreshing a browser page). It works as a brand without looking like one.
- Ghast could take the same restraint (content-first, one neutral typeface, metadata as texture). An open-source project can't commission Dinamo, but it can pick an open typeface and tell its story in a colophon.

### Gaps
- Exact color tokens, grid widths, spacing and motion were not measured; a live browser inspection is needed. Typefaces before 2014 are not documented in the sources found.

## 3. Core product loops

### Takeaway
The atomic loop is: save a block (image, link, text, file, embed) into a channel, then connect that block to other channels. The same block lives in many contexts, and those connections are how people discover things. Privacy is per-channel (private, closed, open), and collaboration runs through collaborators and groups. Capture happens through the browser extension, share sheets, and the iOS and Android apps. There is a public API (now GraphQL plus an MCP/SDK listing).

### Cited Findings
- Channel privacy: Private ("only visible to you and to people you set as collaborators"); Closed (visible to everyone, only owner and collaborators add); Open (anyone with an account can add). — [Help: Channels](https://help.are.na/docs/getting-started/channels.md)
- Channels hold blocks and other channels and can be reordered by dragging. Channels can be owned by a group, where any member can add. Collaborators can view, add and remove content but not change settings. Followers you invite are added immediately, others get an invite. Invite links make anyone holding the link a collaborator. — [Help: Channels](https://help.are.na/docs/getting-started/channels.md)
- Homepage loop verbs: Capture → Arrange → Search (own channels, network, all of Are.na) → Connect (reuse in new contexts) → Network (people via content, content via people). — [Are.na homepage](https://www.are.na/)
- Scale of the connection loop: 2.48M monthly connections, 48,153 monthly active members. — [Are.na /about](https://www.are.na/about)
- Shipped features listed on the roadmap: multi-select, bulk editing, group invite links, group feeds and profiles, command palette, advanced search filters, saved searches on iOS, search by file type, table view, presentation mode, reader mode, Android app and relaunch, iOS relaunch, Safari and Firefox extensions, iOS and Android share extensions, comment mentions, weekly digest and "Sunday Review" emails, an upgraded GraphQL API, oEmbed, SPA performance work. In progress: "APIs for venn-diagram analysis", profile experiments, infrastructure migrations, better account deletion. — [Are.na roadmap](https://www.are.na/roadmap)
- Open API "to build your own applications", with SDK/MCP resources linked from the homepage. — [Are.na homepage](https://www.are.na/)
- Plus Plus adds higher API limits and bulk operations. — [Are.na /about](https://www.are.na/about)
- Daily-use examples: one user checks it more than any other site. Meg Miller uses it alongside a Google Doc for research and for photos from walks. Users find research material in others' archive channels. It "requires more attention". — [byline guide (partner content, ~2024)](https://www.bylinebyline.com/articles/guide-to-arena)
- Developers build on it: an HN user built an app that surfaces random pages from their channels. — [HN comments](https://news.ycombinator.com/threads?id=ya1sec)
- Origin concept: organize knowledge into "informational building blocks". Influenced by Ted Nelson's Computer Lib/Dream Machines and Xanadu (transclusion: one block, many contexts). — [Wikipedia](https://en.wikipedia.org/wiki/Are.na)

### Inferences
- The connection (one block in many channels) is the product's distinctive idea and its social graph at once. Ghast's capture plus a one-line "why" is a richer version of the block: Are.na blocks carry descriptions, but the "why" is optional and not structured.
- Are.na is moving into AI-readable territory (MCP/SDK listed on the homepage). Ghast's "design memory AI agents can read" is no longer a fully open lane, though Are.na's data isn't modelled around decisions.

### Gaps
- Whether the MCP server is first-party or community-built, and what it exposes, was not verified.
- The Explore page's current logic (editorial picks vs recency) was not verified.

## 4. Community, network effects and editorial culture

### Takeaway
Culture is built through editorial publishing more than through product features. Are.na Editorial runs essays and interviews, a yearly printed Annual with a one-word theme and open pitch calls, newsletters, and community projects. Its network effects are slow and taste-based. Following people and connecting blocks to others' channels means good collections compound, but there is no algorithm to bootstrap newcomers.

### Cited Findings
- Editorial: "Essays, interviews, and other forms of writing from and about the Are.na community", with email subscription and a separate editorial newsletter (Buttondown). — [Are.na Editorial](https://www.are.na/editorial); [Buttondown archive](https://buttondown.com/are.na-editorial/archive?page=1)
- Meg Miller runs editorial, including the annual book. — [Are.na /about](https://www.are.na/about)
- Annual themes: the "Are.na Annual 2025" (vol. 6, published Dec 2024) was themed "document". Vol. 7 (Dec 5, 2025) was themed "pool", edited by Meg Miller and Amirio Freeman. Vol. 8 is themed "score" (likely the 2026 edition; publication date not confirmed). Contributors respond to open calls for pitches. — [Annual 2025](https://www.are.na/editorial/introducing-the-are-na-annual-2025); [Vol. 7](https://www.are.na/editorial/introducing-the-are-na-annual-vol-7); [Vol. 8](https://www.are.na/editorial/introducing-the-are-na-annual-vol-8); [Open call vol. 7](https://www.are.na/editorial/open-call-for-pitches-for-the-are-na-annual-vol-7)
- Interview series such as "It's Not Business, It's Personal" (e.g., Yatú Espinosa), plus interviews with designers (e.g., Malte Müller). — [Are.na blog](https://are.na/blog/an-interview-with-yatu-espinosa); [Malte Müller](https://www.are.na/editorial/an-interview-with-malte-mueller)
- Institutional collaborations: Guggenheim's Åzone Futures Market (2015), Chicago Architecture Biennial (2017), Museum of Arts and Design, NEW INC, and the Vilém Flusser archives. — [Wikipedia](https://en.wikipedia.org/wiki/Are.na)
- Footer lists Community projects, Annual books and Gift Shop (merch) under Discover. — [Are.na homepage](https://www.are.na/)
- Founders say designers are drawn because "inspiration isn't always visual, it's often conceptual". — [Core77](https://www.core77.com/posts/68557/A-Digital-Platform-Advocating-the-Importance-of-Creative-Research)
- Network discovery is word-of-mouth: users share finds and follow each other's channels, and newcomers often "don't get it right away" but come back months or years later. — [byline guide](https://www.bylinebyline.com/articles/guide-to-arena)

### Inferences
- Editorial gives a product without a feed a reason to be talked about. It shows good use (channels as research) and reaches design and art audiences through print. The Annual's one-word theme is a cheap, repeatable format.
- Ghast could run an editorial track on "decision logs" or case studies built from real projects' captures, and a yearly theme. As open-source software, it can also add contributor culture, which Are.na lacks.

### Gaps
- No quantified data on how many signups come from editorial vs word-of-mouth. The community projects page was not fetched.

## 5. Business model

### Takeaway
Are.na is a bootstrapped company funded by members (When It Changed Inc.), with roughly $134K MRR in Dec 2026, about 21–22K paying members, and 4 full-time staff plus 1 part-time. It publishes its finances openly. Its only outside money was a 2018 equity crowdfunding raise on Republic (about $270K from about 850 investors, about 75% of them existing members). The free tier is capped by block count, which is the main conversion lever.

### Cited Findings
- Plans (Dec 2026): Guest free, up to 200 blocks. Premium $7/mo or $70/yr (unlimited blocks plus extra tools). Plus Plus $150/yr (higher API limits, bulk operations). — [Are.na /about](https://www.are.na/about); [homepage](https://www.are.na/). A 2026 listicle quotes "$45/yr", which conflicts with Are.na's own page and is probably outdated or wrong. — [search snippet, Creative Bloq / listicles](https://www.creativebloq.com/creative-inspiration/the-best-pinterest-alternatives-in-2026)
- Metrics on /about and /roadmap: 21,688 paying Premium members, 48,153 monthly active members, 2.48M monthly connections, MRR $134,305, goal $135,000 by Dec 31, 2026. About 47% of active members pay, and infrastructure is about 30% of expenses. — [Are.na roadmap](https://www.are.na/roadmap); [/about](https://www.are.na/about). The homepage shows 20,516 Premium supporters, which conflicts with 21,688 on /about. That may be a different metric (e.g., excluding Plus Plus) or a cached count; unresolved. — [homepage](https://www.are.na/)
- Note an internal inconsistency: the roadmap says infrastructure is "about 30% of expenses" in goals, but the expense split shows hosting and infrastructure at 14%. Published expense split: salaries 54%, taxes 21%, hosting/infra 14%, software 4%, insurance/health 4%, legal/other 3%. — [Are.na roadmap](https://www.are.na/roadmap)
- Self-description: "the only social media company whose only customers are the people who use it." — [Are.na roadmap](https://www.are.na/roadmap)
- Ethics goals: become a public benefit corporation or similar, promote ad-free business and ethical design, explore a more cooperative membership structure, fund member research grants, compensate member-investors. — [Are.na roadmap](https://www.are.na/roadmap); [/about](https://www.are.na/about)
- Crowdfunding: equity campaign on Republic, launched March 2018 with a $100 minimum. It raised $270,206 from 849 investors and closed May 26, 2018. — [Are.na announcement](https://www.are.na/editorial/announcing-crowdfunding-campaign); [Republic](https://old.republic.com/arena). Fast Company (2018): about 70% of the investment came from members, and about 10% of paying members invested. — [Fast Company](https://www.fastcompany.com/90166456/the-ad-free-user-owned-future-of-social-media) (via search snippet; page blocked). No evidence of a Wefunder raise.
- Team: Charles Broskoski and Daniel Pianetti (product/ops), Damon Zucconi (engineering), Meg Miller (editorial). Four full-time and one part-time iOS developer. — [/about](https://www.are.na/about)
- Other revenue: branded apparel / Gift Shop. — [Wikipedia](https://en.wikipedia.org/wiki/Are.na); [homepage](https://www.are.na/)
- Founding: launched August 2011 (Wikipedia infobox). Founder lists conflict within Wikipedia: Broskoski, Pianetti, Barley and Sherron in the infobox vs Broskoski, Yago and Zucconi (plus Sherron, Brewster) in the body. — [Wikipedia](https://en.wikipedia.org/wiki/Are.na)

### Inferences
- About $134K MRR spread over about 21.7K payers works out to about $6.2/month per payer, consistent with most paying annually at $70. Growth looks slow. The end-2026 goal is only about 0.5% above current MRR, which suggests revenue has plateaued.
- Openness about money is itself a trust feature that Ghast can match as an open-source project (open budget or Open Collective). A block cap is Are.na's paywall. Ghast, being free, takes away that friction entirely, which is a direct wedge for heavy designers.

### Gaps
- Growth over time (MRR history) was not found. Churn was not found.

## 6. What users love and complain about

### Takeaway
People love the calm, ad-free, algorithm-free space and its Tumblr-like community feel ("what Pinterest wishes it was"). Complaints cluster around mobile navigation and polish (historically buggy and slow; the late-2025 iOS update reportedly fixed many bugs), around newcomers not understanding what it's for, and around the effort it takes. Hacker News and Reddit discussion was thin in what search returned.

### Cited Findings
- iOS app: 5.0 rating from 386 ratings, version 2.2.5 (Dec 2026). Praise: easy to save and organize, "what Pinterest wishes it was", recaptures Tumblr, subscription worth it for no ads. One reviewer says the late-2025 UI update fixed many bugs. — [App Store](https://apps.apple.com/us/app/are-na/id1299153149)
- Older reviews: "incredibly buggy and slow" (2018); "confusing how one should go about using this app, even with the tutorial"; "why is the mobile site more functional than the app?"; "lacks fit and finish". A 2021 reviewer had been "looking for something like this since 2012 tumblr days". — [App Store reviews (search snippets)](https://apps.apple.com/us/app/are-na/id1299153149?see-all=reviews&platform=iphone)
- Pratt IxD critique (Feb 2026): the bottom nav has five unlabeled icons in mixed styles. The starburst home icon is ambiguous and the "0" notification icon is unclear. Channel pages overload metadata and "appears in" lists at equal visual weight to content. The verdict: the philosophy is right, but navigation needs work to welcome new users. — [Pratt IxD](https://ixd.prattsi.org/2026/02/design-critique-are-na-ios-app-2/)
- Onboarding confusion: "people don't get it right away" (Meg Miller). It "takes work, and I have to be intentional". Users must build their own habits. — [byline guide (partner content)](https://www.bylinebyline.com/articles/guide-to-arena)
- Visual-first users find it less visual than Pinterest; Cosmos is often suggested as the closer visual alternative. — [Creative Bloq / listicles](https://www.creativebloq.com/creative-inspiration/the-best-pinterest-alternatives-in-2026)
- HN reaction to Areal was mixed and skeptical (hard to tell from Arial). — [HN mirror](https://hn.svelte.dev/item/45012995)
- G2: praises the web clipper and the steady flow of features. — [G2](https://www.g2.com/sellers/are-na)

### Inferences
- The "what is it for" problem is built into the design. Are.na is general-purpose by intent, so it gives no workflow scaffolding. A tool with a specific job (design-process memory with decisions) avoids this.

### Gaps
- Searches turned up no substantive Reddit or Hacker News launch or complaint threads, so speed, search-quality and block-limit complaints are not well sourced. They are plausible, but treat them as unverified.

## 7. Weaknesses and gaps a newcomer (Ghast) could exploit

### Takeaway
Are.na is a general, slow-growing, closed-source, hosted service with a 200-block free cap, a tiny team, and no structure for why something was saved or what was decided. A free, open-source, designer-specific tool built around process, rationale and AI-readable memory goes after its unaddressed needs rather than its strengths (taste community, editorial, 15 years of trust).

### Cited Findings
- Free tier capped at 200 blocks; unlimited requires $70/yr. — [/about](https://www.are.na/about)
- Small team (4 FT + 1 PT iOS), and infrastructure is a major cost line. — [/about](https://www.are.na/about); [roadmap](https://www.are.na/roadmap)
- Onboarding and purpose confusion; mobile nav problems. — [byline](https://www.bylinebyline.com/articles/guide-to-arena); [Pratt IxD](https://ixd.prattsi.org/2026/02/design-critique-are-na-ios-app-2/)
- Roadmap still lists "better account deletion process" and infrastructure migrations as in progress, a sign of how much basic upkeep remains. — [roadmap](https://www.are.na/roadmap)
- Are.na is already pointing at AI/agent access (SDK/MCP links) and "venn-diagram analysis" APIs. — [homepage](https://www.are.na/); [roadmap](https://www.are.na/roadmap)

### Inferences
- Gaps to exploit: (1) Rationale-first capture. A required one-line "why" turns a moodboard into a decision record, which Are.na does not model. (2) Process structure: projects, rooms and decision logs give the scaffolding Are.na deliberately omits, which also answers "what is it for". (3) No block cap, and local-first or self-hostable data ownership, which goes beyond Are.na's "ad-free" promise to "you own it". (4) Agent-readable design memory with a schema for decisions, not just blobs. Move quickly, because Are.na has started on MCP. (5) Designer-tool integrations (Figma and similar) that a 4-person general-purpose team is unlikely to build.
- What not to fight: Are.na's cultural capital (editorial, Annual, 15-year community). Borrow the patterns instead: a manifesto-style homepage with numbered principles, transparent counters, a colophon, a printed or annual editorial artefact, and interoperability (an importer from Are.na channels via its open API would lower switching cost).

### Gaps
- No user-research data on how many Are.na users are designers using it for project work vs general inspiration. No information on export/portability quality.
