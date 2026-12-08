# designeer.xyz: research notes for Ghast

Researched 2026-12-08. Sources: designeer.xyz sitemap.xml, robots.txt and ai.txt (fetched directly); third-party write-ups (stork.ai, Peerlist, Product Hunt listings, toolify); web searches on individual listings. **Limitation:** every HTML and `.md` page on designeer.xyz sits behind a Cloudflare bot challenge (HTTP 403 "Just a moment...") and the Wayback Machine was unreachable from this environment, so item pages could not be read. The item list below is complete (all 935 slugs from the sitemap), but descriptions come from my knowledge of the well-known items plus targeted searches. Items marked "Unverified" could only be identified by slug; they need a human visit before any decision. Licences marked "(verify)" are from memory and must be checked against the repo before use.

## 1. What designeer.xyz is

- **What:** "Designeer: bringing the best of the internet together." A free, hand-curated catalogue of design-engineering references: websites, tools, resources, portfolios, and a feed of recent work from X. It mostly links out; it has no original tutorials or assets.
- **Who runs it:** Dhruv Jaradi, a single curator (publisher named in /ai.txt; X: @dhruvtwt_; Peerlist: jdhruv14, which describes him as "21 | Engineer"; personal site jdhruv.tech). He also posts his own work, which appears in the Finds feed. Contact: hello@designeer.xyz. Third-party listings date the Product Hunt launch to 25 Sept 2026.
- **Audience:** Design engineers, UI designers and front-end developers. The taste is web/UI craft: shadcn ecosystems, motion, shaders, ASCII and dither, landing-page galleries, and design-engineer portfolios. The sponsor page claims about 5.4K daily visitors across 160 countries (self-reported).
- **Sections (sitemap counts):** Finds 183 (X posts from 139 handles), Inspiration 149, Resources 212, Tools 191, Portfolios 203. Filters: category, colour, price; motion-heavy sites get preview recordings. Signing in (free) gives favourites, folders and submission tracking.
- **How things get in:** Through the free /submit form, with editorial review "for craft, utility, clarity and relevance"; acceptance is not guaranteed. Featured placement costs $49/week. Sponsorships cost $100 (Silver), $150 (Gold) or $250 (Diamond) a month, are labelled, and "buy visibility, not listing". Corrections and removals go to hello@designeer.xyz.
- **Agent-friendly:** Every page has a `.md` twin. robots.txt allows all assistant and training crawlers. ai.txt asks for attribution and links. This is close to Ghast's own "context for agents" value, so the curator is likely to welcome Ghast's MCP story.

## 2. Should Ghast be listed, and how

**Yes: submit Ghast to /tools, free, under Design and Productivity (and AI if there is a filter for it).** It fits the curator's taste (craft, open source, agent context) and the audience (design engineers who already use Claude Code and Cursor; Claude Code, Cursor, Zed, OpenCode, Warp, Raycast and the DESIGN.md tools are all listed). How:
1. **Submission:** name Ghast; one line in the site's register: "Keep why you designed it that way. Your standards, worked out from your own work, readable by your agents." Category Tools, Design/Productivity; price Free, open source; platforms Mac/Windows/Linux and web. Use a short screen recording, because the site shows previews for motion-heavy items: capture, then one line of why, then the Memory page, then Claude reading it over MCP.
2. **Lead with the agent angle** for this audience. Name the concrete thing: "your design memory as an MCP server and a DESIGN.md, with revocable tokens".
3. **Finds:** post a short clip on X showing a capture becoming a principle, and tag or DM @dhruvtwt_. The Finds feed is sourced from X posts.
4. **Portfolios:** once public rooms and profiles are good, suggest one or two designers' Ghast profiles for /portfolios. Their published process is the differentiator.
5. **Do not pay** for Featured or Sponsor until the free listing has shown whether this audience converts. $49/week is cheap enough to test once around a launch.
6. Also submit to the peer directories listed on designeer: OpenAlternative (as an OSS alternative), designeng-tools, designengineer-tools, desengs.com, isthereanytool, everywhere-tools, linkstore, the agent-skills directories, and toools.design (2,500 tools, not on designeer but the same kind of site).

## 3. Patterns: what designers are building for themselves (unmet needs)

1. **Design context for agents is the hottest category.** There are at least nine listings for it: DESIGN.md generators and catalogues (designmd-me, designmd-supply, getdesign-md, hyperbrowser-design-md), skill registries (typeui-sh, skills, agent-skills directory, skillsync, ui-skills), taste skills (impeccable, hallmark) and agent-driven design apps (open-design). **Every one of them infers standards from finished output (scraping a URL) or ships generic taste. None captures the designer's own reasons over time.** That gap is exactly Ghast's: standards earned from your captures, cited, living, with a revocable token and a read log. Ghast should speak their file format (DESIGN.md and SKILL.md) so it plugs into this ecosystem rather than standing outside it.
2. **The "anti-AI-slop" and human-made movement** (hallmark, impeccable, umanmade, the ASCII, dither and tactile trends, and hand-curated directories like designeer itself). Designers want proof of taste and of human authorship. Ghast's signed process record is that proof; market it to this crowd as "show how you got there".
3. **Saving others' work is crowded; keeping your own reasons is empty.** There are dozens of inspiration galleries, plus save-design, Cosmos, Are.na, Pinterest, Designspiration and bookmark tools. Nobody on the list keeps the designer's own process.
4. **Capture tools are everywhere** (CleanShot X, Screen Studio, cursorful, recordly, bettershot, screan, record-polish-share). Designers already capture constantly; what's missing is the one line of "why" and somewhere for it to accumulate. Integrate with these tools; don't replace them.
5. **Portfolios as personal sites** (203 portfolio listings, plus ogfolio, folios-gallery, wall-of-portfolios, perfolios, macfolio). Design engineers hand-build portfolios to show craft. They rarely show process, because writing it up afterwards is costly. Ghast rooms could be the "process" layer behind such a portfolio (embed or link).
6. **The shadcn-style "copy-in registry" culture** (dozens of *-cn and *-ui kits). Ownership and portability matter to this audience. Ghast's open source code, local-first desktop app and exportable memory fit that value.
7. **Learning resources on craft** (Devouring Details, animations.dev, UI Playbook, Laws of UX, Refactoring UI) are popular. People pay to learn *how others decide*. Public Ghast rooms with reasons are the free, first-person version of this.

## 4. Full catalogue tables

Class key: RIVAL (overlaps Ghast's jobs), ALLY (integration or channel), RESOURCE (could help build Ghast; licence noted), INSPIRATION (pattern worth learning), IRRELEVANT.

### Tools (/tools) (190 items)

| Item (slug) | What it is | Maker | Price / licence | Class | Relevance to Ghast |
|---|---|---|---|---|---|
| svgomg | SVG optimiser (web UI for SVGO) | Jake Archibald | Free, MIT | RESOURCE | Run on Ghast's generated icon SVGs (scripts/icons.cjs). |
| claude-code | Anthropic's terminal coding agent | Anthropic | Paid plans | ALLY | Primary MCP client for design memory; ship a Claude Code setup snippet. |
| regexr | Regex playground | gskinner | Free | IRRELEVANT | Dev utility. |
| cursor | AI code editor | Anysphere | Freemium | ALLY | MCP client; target for memory tokens. |
| squoosh | Image compression web app | Google Chrome Labs | Free, Apache-2.0 | INSPIRATION | Side-by-side compare slider is a good pattern for Evolution views. |
| zed | Code editor with AI and MCP | Zed Industries | Free/OSS (GPL/AGPL) | ALLY | MCP context servers can read design memory. |
| fffuel | Generators for SVG backgrounds/gradients | fffuel (Sébastien Noël) | Free, outputs free to use | RESOURCE | Background textures for marketing site; check per-generator terms. |
| v0 | Prompt-to-UI generator | Vercel | Freemium | ALLY | Consumer of design context; Ghast memory as v0 prompt context. |
| ui-camera | Unverified: UI screenshot/camera tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| bolt-new | Prompt-to-app builder | StackBlitz | Freemium | ALLY | Agent that could read memory over MCP. |
| ray-so | Code screenshot generator | Raycast | Free | INSPIRATION | One-purpose beautiful export; model for Ghast export studio presets. |
| vite | Frontend build tool | Evan You/VoidZero | Free, MIT | IRRELEVANT | Ghast uses esbuild; fine as is. |
| biome | JS/TS linter+formatter | Biome team | Free, MIT/Apache | IRRELEVANT | Dev tooling. |
| transform | Code conversion (JSON to TS etc.) | Ritesh Kumar | Free, MIT | IRRELEVANT | Dev utility. |
| playwright | Browser automation | Microsoft | Free, Apache-2.0 | IRRELEVANT | Already used (playwright-core) for look scripts. |
| playgrnd | Unverified: playground tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| buildertools | Unverified: builder tools list | Unknown | Unknown | IRRELEVANT | Could not verify. |
| anim8 | Unverified: animation tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| nuqs | Type-safe URL state for React | François Best | Free, MIT | IRRELEVANT | Only if web app adopts Next. |
| dotforge | Unverified: dotfile/agent config tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| better-t-stack | TS full-stack scaffolder CLI | Aman Varshney | Free, MIT | IRRELEVANT | Scaffolding. |
| asciinator | ASCII art generator | Unknown | Unverified | IRRELEVANT | Part of ASCII trend (see patterns). |
| ai-stack | Unverified: AI tool stack list | Unknown | Unknown | IRRELEVANT | Could not verify. |
| vessa | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| alumnium | AI test automation over Playwright/Selenium | Alumnium team | Free, MIT | IRRELEVANT | Testing. |
| icoon | Unverified: icon tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| vercel-doctor | Unverified: Vercel config checker | Unknown | Unknown | IRRELEVANT | Could not verify. |
| design-minis | Unverified: small design utilities | Unknown | Unknown | IRRELEVANT | Could not verify. |
| oss-perks | List of perks for OSS projects | Unknown | Free | RESOURCE | Ghast is OSS: check for free hosting/signing/CI credits. |
| vinext | Unverified: Next.js-on-Vite variant | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ascii-kracked-devs | ASCII art tool | Unknown | Unverified | IRRELEVANT | ASCII trend. |
| evlog | Unverified: event logging lib | Unknown | Unknown | IRRELEVANT | Could not verify. |
| dither-lab | Image dithering tool | Unknown | Unverified | IRRELEVANT | Dither trend; nice-to-have export filter. |
| web-kits-audio | UI sound kit for web | Unknown | Unverified | INSPIRATION | Sound feedback on capture; check licence before use. |
| hallmark | Anti-AI-slop design skill for agents (build/audit/study, can lock design.md) | Nutlope (Hassan El Mghari) | Free, MIT | ALLY | Its "study" mode outputs a design.md; Ghast's memory is the personal, evidence-based version. Feed Ghast principles into Hallmark audits. |
| nue | Web framework/design-engineering toolkit | Tero Piirainen | Free, MIT | IRRELEVANT | Framework. |
| tooooools | Unverified: tools directory | Unknown | Unknown | INSPIRATION | Peer directory; listing target. |
| screan | Unverified: screen recorder | Unknown | Unknown | ALLY | If a recorder, captures could import into Ghast. |
| umami | Privacy-first web analytics | Umami Software | OSS MIT / hosted paid | RESOURCE | Fits "no counts on a person's page"; use for ghast site analytics only. |
| postspark | Turns code/text/tweets into share images | PostSpark | Freemium | INSPIRATION | Export-to-social card pattern for rooms. |
| torph | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| x-ai-bot | Unverified: X bot | Unknown | Unknown | IRRELEVANT | Could not verify. |
| drawably | Unverified: drawing tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| tracwell | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| mesurer | Unverified: on-screen measuring tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| render-labs | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| dialkit | Unverified: dial/knob UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| fetchrly | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| butterfly | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| launch-shots | Unverified: launch screenshot generator | Unknown | Unknown | INSPIRATION | Export presets. |
| corne | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| dray | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| shiori | Bookmark/read-later app (several apps share the name) | Unconfirmed | Unconfirmed | RIVAL (weak) | Saving links isn't Ghast's job; differentiate on "why" + standards. |
| open-source-together | Find collaborators for OSS | Unknown | Free | ALLY | Recruit contributors for Ghast. |
| refero | Design reference library (screens, flows, styles) with MCP for agents | Refero team | Paid tiers; MCP on paid | RIVAL (partial) / ALLY | Gives agents generic references; Ghast gives agents *your* standards. Pair: Refero = what others did, Ghast = what you decided. |
| designmd-me | DESIGN.md generator/library (exact product unconfirmed) | Unconfirmed | Unconfirmed | RIVAL (agent-context job) | Generates DESIGN.md from a URL/brand; static and inferred. Ghast: living, cited, from your captures. Ghast should export DESIGN.md. |
| ascii-studio | ASCII art studio | Unknown | Unverified | IRRELEVANT | ASCII trend. |
| tabbied | Generative pattern artwork maker | Tabbied | Free/paid prints | IRRELEVANT | Art generator. |
| open-design | Local-first OSS "Claude Design alternative" desktop app; drives your coding agent with DESIGN.md systems | nexu-io | Free, Apache-2.0 | ALLY (strong) / adjacent rival | Huge (tens of thousands of stars). Consumes DESIGN.md; Ghast memory export would plug straight in. Differentiate: it generates, Ghast remembers. |
| rynix-studio | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| designmd-supply | OSS DESIGN.md generator from brand data (Context.dev) | Unconfirmed maker | Free, OSS | RIVAL (agent-context job) | Brand-scraped. Ghast's is first-person and evidence-backed. |
| getdesign-md | Catalogue + CLI (npx getdesign add) of DESIGN.md files from public sites; frontend for VoltAgent awesome-design-md | VoltAgent | Free, MIT | ALLY / INSPIRATION | Distribution channel: let Ghast users publish their memory as a DESIGN.md that such catalogues can list. |
| mascofast | Unverified: mascot generator | Unknown | Unknown | IRRELEVANT | Could not verify. |
| hyperbrowser-design-md | Extract a site's design into DESIGN.md via Hyperbrowser | Hyperbrowser | Free tool / paid API | RIVAL (weak) | Extraction from outputs vs Ghast's reasons from process. |
| screenshot-studio | Screenshot beautifier | Unknown | Unverified | INSPIRATION | Export presets. |
| replay | Unverified: session replay/recording | Unknown | Unknown | IRRELEVANT | Could not verify. |
| aura | AI landing page/UI generator (aura.build) | Aura | Freemium | ALLY | Agent consumer of design context. |
| neuform | Unverified: AI UI generator | Unknown | Unknown | ALLY | If AI generator, consumer of memory. |
| convergence-ui | Unverified: UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| typeui-sh | CLI + registry of design-system SKILL.md files for coding agents; Chrome DESIGN.md extractor | Bergside (Zoltán Szőgyényi) | CLI MIT (older versions were paid) | RIVAL (agent-context job) / ALLY | Template skills ("Modern") vs Ghast's earned standards. Ghast should write .agents/skills/design-system/SKILL.md too. |
| space-bin | Unverified (no search hits) | Unknown | Unknown | IRRELEVANT | Could not verify. |
| webclaw | Unverified: web scraping for agents | Unknown | Unknown | IRRELEVANT | Could not verify. |
| nute | Unverified: notes app | Unknown | Unknown | IRRELEVANT | Could not verify. |
| schedual | Unverified: scheduling | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ghostex | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| is-agentic-com | Unverified: agent-readiness checker | Unknown | Unknown | INSPIRATION | Check ghast site's llms.txt/agent readiness. |
| herdr | Unverified: agent orchestration | Unknown | Unknown | IRRELEVANT | Could not verify. |
| raycast | Mac (now Windows) launcher with extensions and AI | Raycast | Freemium | ALLY (strong) | Raycast extension for one-line capture ("why") and memory search. |
| ghostty | GPU terminal | Mitchell Hashimoto | Free, MIT | IRRELEVANT | Terminal. |
| soubi | Unverified: setup/gear list | Unknown | Unknown | IRRELEVANT | Could not verify. |
| agentcn | shadcn-style registry of AI agent recipes | Community | Free, OSS | IRRELEVANT | Agent code recipes. |
| warp | AI terminal | Warp | Freemium | ALLY | MCP client. |
| cleanshot-x | Mac screenshot/recording app | MTW | Paid (one-off/subscription) | ALLY (strong) | Most designers' capture tool; watch its save folder / accept drag-in so a CleanShot capture becomes a Ghast capture + one-line why. |
| skills | Agent skills directory (skills.sh style) | Vercel / community | Free | ALLY | Publish a "ghast-memory" skill there. |
| mcpcn | shadcn registry related to MCP UI | shadcn-labs | Free, OSS | IRRELEVANT | Components. |
| granola | AI meeting notes | Granola | Freemium | INSPIRATION | Capture-in-the-background then enhance-with-AI; same "record as you work" ethos for meetings. |
| localsend | Local network file sharing | LocalSend | Free, Apache-2.0 | IRRELEVANT | Could inspire LAN sync for teams. |
| integrations-sh | Unverified: integrations directory | Unknown | Unknown | IRRELEVANT | Could not verify. |
| canario | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| fx | Unverified: effects tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| cooldock | Unverified: Mac dock tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| hyperframes | Unverified: video/frame tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| foglamp | Unverified (no search hits) | Unknown | Unknown | IRRELEVANT | Could not verify. |
| supaste | Unverified: clipboard tool | Unknown | Unknown | ALLY | If clipboard history, possible capture source. |
| distill | Unverified (no search hits) | Unknown | Unknown | IRRELEVANT | Could not verify. |
| runey | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| agentation | React toolbar to click/annotate live UI and hand structured notes to coding agents; MCP server | Benji Taylor | Free, OSS | ALLY / INSPIRATION | Annotations are "why"-shaped feedback; could log to Ghast as decisions. |
| revone | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| zen-browser | Firefox-based browser | Zen team | Free, MPL-2.0 | IRRELEVANT | Browser. |
| opencode | OSS terminal coding agent | SST | Free, MIT | ALLY | MCP client. |
| impeccable | Design skill for coding agents (20 commands, anti-patterns), successor to frontend-design skill | Paul Bakaus | Free, Apache-2.0 (verify) | ALLY / INSPIRATION | Generic taste; Ghast supplies personal taste. Impeccable could read Ghast memory as its "context". |
| rexa-db | Unverified: DB tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| screen-studio | Mac screen recorder with auto-zoom | Adam Pietrasiak | Paid | ALLY | Recordings as captures; video in rooms. |
| skillsync | Name shared by several skill-sync tools (Claude/Cursor/Codex) | Various | Mostly free/OSS | ALLY | Ghast skill would propagate via these. |
| bb | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| remotion | React video framework | Remotion | Free for individuals/small cos; company licence paid | RESOURCE (licence check) | Could render "process films" from timelines; Ghast org size likely within free tier, confirm. |
| capacity | Capacity Desktop: Mac prompt-to-app builder, local projects | Capacity | Free in beta, BYOK | IRRELEVANT | App builder. |
| davinci-resolve | Video editor | Blackmagic | Free / Studio paid | IRRELEVANT | Video. |
| lafys | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| descript | Text-based video editor | Descript | Freemium | INSPIRATION | Edit-by-transcript; reasons as editable text. |
| gifski | High-quality GIF encoder | Kornel Lesiński | Free, AGPL (app paid on Mac App Store) | RESOURCE (licence check) | AGPL: call as separate binary only if at all. |
| efecto | Unverified: effects tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| arc-labs | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| slant-it | Unverified: perspective mockup tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| remocn | Remotion components in shadcn style | Unknown | Unverified | IRRELEVANT | Video components. |
| scira | OSS AI search engine | Zaid Mukaddam | Free, AGPL | IRRELEVANT | Search. |
| kombai | AI agent for frontend from designs | Kombai | Freemium | ALLY | Design-to-code agent; MCP consumer. |
| bettershot | Unverified: screenshot tool | Unknown | Unknown | ALLY | Capture source if it saves files. |
| recordly | Unverified: screen recorder | Unknown | Unknown | ALLY | Capture source. |
| causal | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ciele | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| cursorful | Screen recorder with cursor zoom (browser) | Unknown | Freemium | ALLY | Capture source. |
| tokokino | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| vercel | Hosting platform | Vercel | Freemium | IRRELEVANT | Hosting. |
| prequel | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| cloudflare | CDN/edge platform | Cloudflare | Freemium | IRRELEVANT | Hosting. |
| netlify | Hosting | Netlify | Freemium | IRRELEVANT | Hosting. |
| genmotion | Unverified: AI motion generator | Unknown | Unknown | IRRELEVANT | Could not verify. |
| tldraw | Infinite canvas SDK + app | tldraw | SDK licence: free with watermark / paid commercial | INSPIRATION / RESOURCE (licence) | Canvas for Map/rooms; SDK not OSS for commercial without licence. |
| railway | App hosting | Railway | Paid | IRRELEVANT | Hosting. |
| fly-io | App hosting | Fly.io | Paid | IRRELEVANT | Hosting. |
| excalidraw | Hand-drawn whiteboard | Excalidraw | Free, MIT | RESOURCE / ALLY | MIT; embeddable for sketches inside rooms; .excalidraw import as capture. |
| obsidian | Local-first markdown notes | Obsidian | Free personal; paid sync/publish | RIVAL (adjacent) / INSPIRATION | Many designers keep process notes here. Learn: local files, plugins, Publish. Differentiate: visual captures + generated standards + agent tokens. |
| linear | Issue tracking | Linear | Freemium | INSPIRATION | Quality bar; decision log could link to issues. |
| figma | Design tool | Figma | Freemium | ALLY (strong) | Plugin: capture frame + one-line why; read Figma variables into palette/type. |
| framer | Website builder | Framer | Freemium | ALLY | Publish rooms/portfolio; plugin capture. |
| make-design | Unverified: AI design tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| penpot | OSS design tool | Kaleidos | Free, MPL-2.0 | ALLY | Open-source sibling; plugin API; natural partner audience. |
| spline | 3D design tool | Spline | Freemium | IRRELEVANT | 3D. |
| design-dev | Unverified: design-to-dev tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| record-polish-share | Unverified: record/polish/share video tool | Unknown | Unknown | ALLY | Capture source. |
| agent-skills-directory-for-claude-code-cursor-an | Directory of agent skills for Claude Code/Cursor | Unknown | Free | ALLY | Listing target for a Ghast skill. |
| linkstore-the-app-store-for-the-web | Directory of web apps | Unknown | Free | ALLY | Listing target. |
| cue | Curated component library for AI builders; MCP in paid tier | aloksiva (Peerlist) | Paid | IRRELEVANT | Components. |
| tactile-ui | Unverified: tactile UI kit | Unknown | Unknown | INSPIRATION | Tactile trend. |
| pic2svg | Raster to SVG converter | Unknown | Unverified | IRRELEVANT | Utility. |
| becharts | Unverified: charts | Unknown | Unknown | IRRELEVANT | Could not verify. |
| uwarp | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| woblo | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| norval | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ascii-magic | ASCII art tool | Unknown | Unverified | IRRELEVANT | ASCII trend. |
| handoff | Unverified: design handoff tool | Unknown | Unknown | RIVAL (unverified) | If it hands design intent to devs/agents, overlaps job 4. |
| diar-muradi | A designer's tool/listing (maker also appears in Finds) | Diar Muradi | Unknown | IRRELEVANT | Could not verify. |
| moody | Unverified: moodboard tool | Unknown | Unknown | RIVAL (weak, unverified) | Mood boards are not Ghast's job. |
| localeditor | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| raylight | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| mockshot | Unverified: mockup screenshot tool | Unknown | Unknown | INSPIRATION | Export presets. |
| particle-logo | Unverified: particle logo animator | Unknown | Unknown | IRRELEVANT | Could not verify. |
| emoj-si | Unverified: emoji tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| vecsnap | Unverified: vector snapshot | Unknown | Unknown | IRRELEVANT | Could not verify. |
| exodeui | Unverified: UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| dashboardblocks | Dashboard UI blocks | Unknown | Unverified | IRRELEVANT | Components. |
| sfxmint | Unverified: sound effects | Unknown | Unknown | IRRELEVANT | Could not verify. |
| picontap | Unverified: icon tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| design-toolkit | Probably "Designer Toolkit": colour picker, font grabber, contrast, colour-blind sim, with history | Unconfirmed | Free | INSPIRATION | Auto-history of picked colours is a mini version of Ghast's palette memory. |
| enhance-place | Unverified: image enhancer | Unknown | Unknown | IRRELEVANT | Could not verify. |
| vector-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| novastart | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| rap-with-ai | AI rap generator | Unknown | Unknown | IRRELEVANT | Off-topic (sponsor-like). |
| trueproxies | Proxy service | Unknown | Paid | IRRELEVANT | Off-topic (sponsor-like). |
| kvish | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| linger | Unverified (no search hits; likely inspiration saver) | Unknown | Unknown | RIVAL (weak, unverified) | Saving vs keeping reasons. |
| typical | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| unrust | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| feega | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| nyx-ui | Unverified: UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| face-swap-ai | Face-swap AI | Unknown | Paid | IRRELEVANT | Off-topic (sponsor-like). |
| deep-swap-ai | Face-swap AI | Unknown | Paid | IRRELEVANT | Off-topic (sponsor-like). |
| xshots | Unverified: X post screenshots | Unknown | Unknown | IRRELEVANT | Could not verify. |
| vanta-supply | Unverified: assets supply | Unknown | Unknown | IRRELEVANT | Could not verify. |
| one-design | Unverified (no search hits) | Unknown | Unknown | RIVAL (unverified) | Name suggests personal design system; check by hand. |
| pantograph | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| hue-tf | Unverified: colour tool | Unknown | Unknown | IRRELEVANT | Could not verify. |
| atoll | Unverified (possibly Mac notch utility) | Unknown | Unknown | IRRELEVANT | Could not verify. |
| fm-1-emulator | Unverified: synth/radio emulator | Unknown | Unknown | IRRELEVANT | Could not verify. |
| moru | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| queryable | Unverified: on-device photo search | Unknown | Unknown | INSPIRATION | Local semantic search over captures. |
| sandbook | Unverified (no search hits) | Unknown | Unknown | IRRELEVANT | Could not verify. |
| whisper-notes | Local Whisper voice notes | Unknown | Paid | INSPIRATION | Voice "why" instead of typing. |
| save-design | Design inspiration workspace: save sites, see tech stack, tags, folders, share with clients | Violetta | Free (PH) | RIVAL (weak) | Saves others' work; Ghast keeps your own work and reasons. |

### Resources (/resources) (211 items)

| Item (slug) | What it is | Maker | Price / licence | Class | Relevance to Ghast |
|---|---|---|---|---|---|
| fontshare | Free fonts from Indian Type Foundry | ITF | Free incl. commercial, ITF Free Font License (no resale/redistribution of files) | RESOURCE | OK to use in app and site; don't bundle for redistribution beyond the app without reading FFL. |
| forgeui | Unverified: UI components | Unknown | Unknown | IRRELEVANT | Could not verify. |
| klim | Klim Type Foundry | Kris Sowersby | Paid licences | INSPIRATION | Gold standard for type specimen and essay pages; not free. |
| fontsource | Self-hostable npm font packages | Fontsource | Packaging MIT; each font keeps own licence (mostly OFL) | RESOURCE (in use) | Ghast already uses Geist and Newsreader via Fontsource (both OFL). |
| shadcn-ui | Copy-in React components on Radix/Base UI | shadcn | Free, MIT | RESOURCE | Usable; but Ghast has its own hand-built look. Borrow patterns, not styling. |
| wakamai-fondue | Inspect a font's features | Roel Nieskens | Free | RESOURCE | Check OpenType features for memory's type extraction. |
| base-ui | Unstyled React primitives | MUI/Base UI team | Free, MIT | RESOURCE | Accessible primitives (menus, dialogs) without imposing style; good fit for React 19 app. |
| utopia | Fluid type/space scale calculator | Trys Mudford & James Gilyead | Free | RESOURCE | Fluid scale for public rooms/site. |
| radix | Unstyled primitives + colours + icons | WorkOS | Free, MIT | RESOURCE | Radix Colors scales useful for room themes. |
| velvetyne | Libre type foundry | Velvetyne collective | Free, OFL (most) | RESOURCE | Display faces for room templates; check each font's file. |
| 21st-dev | Community registry of shadcn-style components + Magic AI | 21st.dev | Free registry; components carry own licences | RESOURCE (per item) | Check each component. |
| departure-mono | Pixel monospace font | Helena Zhang | Free, OFL | RESOURCE | Usable; could suit the signed-record/ledger view. |
| motion-primitives | Animated React components | ibelick | Free, MIT | RESOURCE | Usable. |
| oklch | OKLCH colour picker | Evil Martians | Free, MIT | RESOURCE | Express extracted palettes in OKLCH in memory and DESIGN.md export. |
| react-bits | Animated React components | David Haz | MIT + Commons Clause | RESOURCE (restricted) | Can use inside Ghast (not selling the components themselves); fine for OSS app; avoid copying into a sold kit. |
| color-review | Contrast checker | Unknown | Free | RESOURCE | Contrast checks on extracted palettes. |
| component-gallery | Catalogue of components across design systems | Iain Bean | Free | INSPIRATION | Naming conventions; reference. |
| numberflow | Animated number transitions | Maxwell Barvian | Free, MIT | IRRELEVANT | Ghast counts nothing on profiles; maybe stats in app. |
| huetone | Accessible colour palette builder (LCH) | Alexey Ardov | Free, MIT | RESOURCE | Model for showing a person's palette with contrast. |
| fancy-components | Playful React components | Daniel Petho | Free, MIT | RESOURCE | Usable sparingly. |
| apca | Advanced Perceptual Contrast Algorithm | Myndex | apca-w3 licence restrictive (not plain OSS) | RESOURCE (licence check) | Use WCAG 2 ratios or check licence before shipping APCA. |
| opensource-ui | Unverified: OSS UI list | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ramps | Unverified: colour ramp generator | Unknown | Unknown | RESOURCE (unverified) | Check. |
| atmos | Unverified: atmospheric gradients | Unknown | Unknown | IRRELEVANT | Could not verify. |
| spectrum-ui | Unverified UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| amicro | Unverified: microinteractions | Unknown | Unknown | IRRELEVANT | Could not verify. |
| three-js | 3D library | mrdoob | Free, MIT | IRRELEVANT | 3D. |
| painterly | Unverified: painterly shader/effects | Unknown | Unknown | IRRELEVANT | Could not verify. |
| react-three-fiber | React renderer for three.js | Poimandres | Free, MIT | IRRELEVANT | 3D. |
| drei | R3F helpers | Poimandres | Free, MIT | IRRELEVANT | 3D. |
| bencho | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| shadcnblocks | Premium shadcn blocks | shadcnblocks | Free + paid | IRRELEVANT | Marketing blocks. |
| blender | 3D suite | Blender Foundation | Free, GPL | IRRELEVANT | 3D. |
| blocks-so | Free shadcn blocks | Unknown | Free, MIT (verify) | IRRELEVANT | Marketing blocks. |
| gltf-report | glTF inspector/optimiser | Don McCurdy | Free, MIT | IRRELEVANT | 3D. |
| 8bitcn | 8-bit styled shadcn components | Unknown | Free, MIT (verify) | IRRELEVANT | Retro trend. |
| poly-haven | HDRIs, textures, models | Poly Haven | Free, CC0 | RESOURCE | CC0; usable anywhere. |
| book-of-shaders | Shader tutorial book | Patricio Gonzalez Vivo & Jen Lowe | Free to read | IRRELEVANT | Learning. |
| evil-charts | Chart components | Unknown | Unverified | IRRELEVANT | Charts. |
| compute-toys | WebGPU shader playground | Unknown | Free | IRRELEVANT | Shaders. |
| coss-ui | Component library (Cal.com's coss) | Cal.com | Free, OSS | RESOURCE | Check licence per repo. |
| rare-ui | Unverified UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| shaderfrog | Shader composer | Andy Ray | Free | IRRELEVANT | Shaders. |
| shadercn | Shaders in shadcn style | Unknown | Unverified | IRRELEVANT | Shaders. |
| beui | Unverified UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| paper-shaders | Zero-dependency shader components | Paper (paper.design) | Apache-2.0 since v0.0.77 (earlier PolyForm Shield) | RESOURCE | Usable, pin >=0.0.77. Note Paper is itself a design tool (rival to Figma), not to Ghast. |
| openshaders | Unverified OSS shaders | Unknown | Unknown | IRRELEVANT | Could not verify. |
| cult-ui | Animated shadcn components | Nolly | Free, MIT | RESOURCE | Usable. |
| orbkit | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| daisyui | Tailwind component classes | Pouya Saadeghi | Free, MIT | IRRELEVANT | Not Tailwind. |
| lucide | Icon set | Lucide community | Free, ISC | RESOURCE | Best fit if hand-drawn icons run out; ISC is permissive. |
| heroui | React UI library | HeroUI | Free, MIT | IRRELEVANT | Opinionated look. |
| kibo-ui | shadcn extension components (Gantt, kanban, etc.) | Hayden Bleasel | Free, MIT | RESOURCE | Kanban/timeline parts could inform Timeline. |
| phosphor | Icon family (6 weights) | Helena Zhang & Tobias Fried | Free, MIT | RESOURCE | Strong match for a quiet, crafted look. |
| magic-ui | Animated components | Dillion Verma | Free, MIT (Pro paid) | RESOURCE | Marketing site only. |
| iconify | Unified icon framework across sets | Vjacheslav Trushkin | Framework MIT; each set keeps own licence | RESOURCE (per set) | Check set licence. |
| rune-icons | Unverified icon set | Unknown | Unknown | IRRELEVANT | Could not verify. |
| aceternity-ui | Animated components | Manu Arora | Free + Pro; custom licence | RESOURCE (licence check) | Check terms. |
| icon-museum | Gallery of app icons | Unknown | Free to browse | INSPIRATION | App icon reference. |
| animate-ui | Animated shadcn components | Unknown | Free, MIT (verify) | RESOURCE | Check. |
| flyonui | Tailwind components | ThemeSelection | Free, MIT | IRRELEVANT | Tailwind. |
| tabler-icons | Icon set (5k+) | Paweł Kuna | Free, MIT | RESOURCE | Usable. |
| tailgrids | Tailwind components | TailGrids | Free + paid | IRRELEVANT | Tailwind. |
| heroicons | Icon set | Tailwind Labs | Free, MIT | RESOURCE | Usable. |
| flowbite | Tailwind components | Flowbite | Free, MIT + Pro | IRRELEVANT | Tailwind. |
| material-symbols | Google variable icon font | Google | Free, Apache-2.0 | RESOURCE | Usable. |
| bootstrap-icons | Icon set | Bootstrap | Free, MIT | RESOURCE | Usable. |
| hyperui | Free Tailwind components | Mark Mead | Free, MIT | IRRELEVANT | Tailwind. |
| preline-ui | Tailwind components | Preline | Free, MIT (+ fair use for Pro) | IRRELEVANT | Tailwind. |
| remix-icon | Icon set | Remix Design | Custom Remix Icon License v1.0 (Jan 2026); Fedora calls it non-free | RESOURCE (avoid) | Unclear terms; prefer Lucide/Phosphor. |
| float-ui | Tailwind components | Unknown | Free, MIT | IRRELEVANT | Tailwind. |
| iconoir | Icon set | Luca Burgio | Free, MIT | RESOURCE | Usable. |
| ionicons | Icon set | Ionic | Free, MIT | RESOURCE | Usable. |
| meraki-ui | Tailwind components | Unknown | Free | IRRELEVANT | Tailwind. |
| tremor | Dashboard components | Tremor (Vercel) | Free, Apache-2.0 | IRRELEVANT | Dashboards. |
| simple-icons | Brand logos | Simple Icons | CC0 (logos are trademarks) | RESOURCE | Integration logos (Figma, Claude); respect brand rules. |
| thesvg | Unverified: SVG logos | Unknown | Unknown | IRRELEVANT | Could not verify. |
| headless-ui | Unstyled components | Tailwind Labs | Free, MIT | RESOURCE | Alternative to Base UI. |
| feather | Icon set | Cole Bemis | Free, MIT | RESOURCE | Usable (Lucide is its maintained fork). |
| base-cn | Unverified: shadcn on Base UI | Unknown | Unknown | IRRELEVANT | Could not verify. |
| easy-ui | Templates/components | Unknown | Free, MIT (verify) | IRRELEVANT | Check. |
| carbon-icons | IBM icon set | IBM | Free, Apache-2.0 | RESOURCE | Usable. |
| boxicons | Icon set | Atisa | CC BY 4.0 icons / MIT code (verify current) | RESOURCE (attribution) | Requires attribution. |
| eldora-ui | Animated components | Unknown | Free, MIT (verify) | IRRELEVANT | Check. |
| mx-icons | Unverified icon set | Unknown | Unknown | IRRELEVANT | Could not verify. |
| velora-ui | Unverified UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| eva-icons | Icon set | Akveo | Free, MIT | RESOURCE | Usable. |
| watermelon-ui | Unverified UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| devicon | Dev tech logos | Devicon | Free, MIT | IRRELEVANT | Dev logos. |
| beautiful-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| css-gg | Pure-CSS icons | Astrit | Free, MIT | RESOURCE | Usable. |
| hexter-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| lightswind | Unverified UI kit | Unknown | Unknown | IRRELEVANT | Could not verify. |
| hugeicons | Icon set | Hugeicons | Free Stroke Rounded set MIT; Pro paid | RESOURCE | Free set usable under MIT. |
| reverse-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| reicon | Unverified icon set | Unknown | Unknown | IRRELEVANT | Could not verify. |
| iconsax | Icon set | Vuesax | Free (own licence, commercial allowed; verify) | RESOURCE (licence check) | Check. |
| smooth-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| icons0 | Unverified icon search | Unknown | Unknown | IRRELEVANT | Could not verify. |
| tailark | Tailwind marketing blocks | Méschac Irung | Free + Pro | IRRELEVANT | Tailwind. |
| heroicons-animated | Animated Heroicons | Unknown | Unverified (Heroicons MIT) | RESOURCE (verify) | Check. |
| ui-layouts | Layout components | Unknown | Free, MIT (verify) | IRRELEVANT | Check. |
| kokonut-ui | Components | Kokonut | Free, MIT + Pro | IRRELEVANT | Check. |
| lucide-animated | Animated Lucide icons | Unknown | Unverified (Lucide ISC) | RESOURCE (verify) | Nice for capture/save micro-feedback. |
| nex-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| icons-download | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ninja-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| icon-foundry | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| sera-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| inkword | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| nucleo-the-ultimate-icon-bundle | Nucleo icon bundle | Nucleo | Paid (some free) | RESOURCE (paid) | Not needed. |
| re-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| iconsdb | Icon database | IconsDB | Free (varies) | IRRELEVANT | Low quality. |
| syntax-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| shadcn-cssinjs | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| transitions | Unverified: CSS transitions collection | Unknown | Unknown | INSPIRATION | Check. |
| 23rd | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| oneko | Cat that follows cursor | adryd325 | Free, MIT | IRRELEVANT | Easter egg. |
| rolling-number | Unverified | Unknown | Unknown | IRRELEVANT | Counts not wanted. |
| annnimate | Unverified: animation resource | Unknown | Unknown | IRRELEVANT | Could not verify. |
| getlayers | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| scritto | Unverified: handwriting font/effect | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ogimagecn | OG image components | Unknown | Unverified | RESOURCE (verify) | OG images for public rooms. |
| dither-kit | Dither effects | Unknown | Unverified | IRRELEVANT | Dither trend. |
| shieldcn | Badges in shadcn style | Unknown | Unverified | IRRELEVANT | Badges. |
| unlumen-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| bearnie | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| fluid-functionalism | Unverified: design essay/kit | Unknown | Unknown | INSPIRATION | Check. |
| termcn | Terminal-style components | Unknown | Unverified | IRRELEVANT | Terminal trend. |
| framecn | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| emailcn | Email components (shadcn style) | Unknown | Unverified | RESOURCE (verify) | Ghast sends email (rooms/teams); check. |
| startercn | Starters | Unknown | Unverified | IRRELEVANT | Starters. |
| pdfcn | PDF components | Unknown | Unverified | RESOURCE (verify) | Signed process record as PDF. |
| editorcn | Editor components | Unknown | Unverified | IRRELEVANT | Check. |
| shadcn-labs | shadcn experiments org | shadcn-labs | Free, OSS | IRRELEVANT | Components. |
| frameblox | Framer blocks | Unknown | Paid | IRRELEVANT | Framer. |
| nexvyn-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| gradient-spin | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| libraries-dev | Unverified: library directory | Unknown | Unknown | IRRELEVANT | Could not verify. |
| sona-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| colorion-text-effects | Text effects | Unknown | Unverified | IRRELEVANT | Effects. |
| dot-matrix | Dot matrix effects/font | Unknown | Unverified | IRRELEVANT | Trend. |
| srcl | Sacred Computer terminal-aesthetic React components | Jimmy Lee (internet-development) | Free, MIT | INSPIRATION | Monospace, ledger-like look for signed records. |
| prompt-kit | Components for AI chat interfaces | ibelick | Free, MIT | RESOURCE | If Ghast adds an "ask your memory" UI. |
| shoogle | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| interior-dev | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| soundcn | UI sound components | Unknown | Unverified | RESOURCE (verify) | Capture sound. |
| cuelume | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| canvas-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| odyssey-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| spell-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| skiper-ui | Animated components | Unknown | Free + paid | IRRELEVANT | Check. |
| devl | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| uiuno | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| vengeance-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| sensory-ui | Unverified: haptics/sound UI | Unknown | Unknown | INSPIRATION | Check. |
| amacro | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| evil-buttons | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| componentry | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| great-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| ruru-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| shadcn-studio | shadcn themes/blocks | Unknown | Free + paid | IRRELEVANT | Themes. |
| animated-shadcn-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| pin-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| loading-dev | Unverified: loaders | Unknown | Unknown | IRRELEVANT | Could not verify. |
| uicapsule | UI components (React) | Unknown | Paid/free | IRRELEVANT | Check. |
| space-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| paceui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| boardui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| toolcraft | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| animata | Animated components | Unknown | Free, MIT (verify) | IRRELEVANT | Check. |
| noicess | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| motion | Animation library (React/JS) | Matt Perry | Free, MIT | RESOURCE | Best fit for app motion; MIT. |
| gsap | Animation library | GreenSock (Webflow) | Free incl. commercial under GSAP "no charge" licence; not OSS; bars use in tools competing with Webflow | RESOURCE (licence check) | Probably fine but prefer Motion for an OSS app. |
| rive | Interactive animation editor + runtimes | Rive | Runtimes MIT; editor freemium | RESOURCE | Brand mark animation. |
| lottie | After Effects JSON animation | Airbnb / LottieFiles | lottie-web MIT | RESOURCE | Usable. |
| easing-wizard | Easing curve generator | Unknown | Free | RESOURCE | Tuning motion. |
| morphrig | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| theatre-js | Motion design editor for web | Theatre.js | Core Apache-2.0, Studio AGPL | RESOURCE (licence check) | Core only. |
| morphicons | Unverified: morphing icons | Unknown | Unknown | IRRELEVANT | Could not verify. |
| glimm | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| devouring-details | Interactive essays on interaction design | Rauno Freiberg | Paid | INSPIRATION | Craft bar for interactions. |
| textmotion | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| bezel | Device mockup/frames tool | Unknown | Unverified | INSPIRATION | Export presets. |
| lotiqlab | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| discover-useful-apps-ai-tools-websites | Directory | Unknown | Unknown | IRRELEVANT | Directory. |
| kobra-react-input-otp-component | OTP input component | Unknown | Unverified | IRRELEVANT | Auth only. |
| cubby-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| kumo | Cloudflare's component library | Cloudflare | OSS (verify) | IRRELEVANT | Check. |
| soralabs-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| atelier-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| macos-icon-gallery | Gallery of macOS app icons | Unknown | Free to browse | INSPIRATION | For Ghast's Mac icon. |
| obsidianui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| planes | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| glassy-ui | Glassmorphism components | Unknown | Unverified | IRRELEVANT | Glass trend. |
| typefree | Unverified: free fonts | Unknown | Unknown | RESOURCE (verify) | Check per-font licence. |
| components | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| creative-ui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| illos-dev | Unverified: illustrations | Unknown | Unknown | RESOURCE (verify) | Check licence. |
| uiable | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| caret | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| craftwork | Design asset store | Craftwork | Free + paid | RESOURCE (licence check) | Check. |
| boseui | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| waylume | Unverified | Unknown | Unknown | IRRELEVANT | Could not verify. |
| microinteraction-examples-in-css-javascript | Microinteraction examples | Unknown | Free | INSPIRATION | Patterns. |
| koira-template | Template | Unknown | Unverified | IRRELEVANT | Template. |
| iro-zukan | Japanese colour encyclopaedia | Unknown | Free to browse | INSPIRATION | Named-colour reference for palette naming. |
| paper-plane-send | Send-button animation | Unknown | Unverified | IRRELEVANT | Micro. |
| appetite-ui | UI components | Unknown | Unverified | IRRELEVANT | Check. |
| soundkit-ui | UI sounds | Unknown | Unverified | RESOURCE (verify) | Check licence. |
| starship-flight-profile | Interactive flight profile visual | Unknown | Free | INSPIRATION | Timeline visual inspiration. |

### Inspiration (/inspiration) (148 items)

| Item (slug) | What it is | Maker | Price / licence | Class | Relevance to Ghast |
|---|---|---|---|---|---|
| 60fps | Mobile interaction video gallery | 60fps | Free + paid | INSPIRATION | Motion references. |
| awwwards | Web design awards | Awwwards | Free/paid | INSPIRATION | Ghast site could submit; jury model. |
| cosmos | Visual discovery/curation app (clusters, collections) | Cosmos | Free; Premium $8/mo | RIVAL (adjacent) | Collecting others' images vs keeping your own reasons; learn from its calm, no-likes feel. |
| curated-design | Curated web design gallery | Unknown | Free | INSPIRATION | Gallery. |
| layers | Designer portfolio + community | Layers | Freemium | RIVAL (publishing job) | Social portfolio. Ghast: process + reasons, no counts. |
| minimal-gallery | Minimal web design gallery | Unknown | Free | INSPIRATION | Gallery. |
| mobbin | App UI screens/flows library, with MCP | Mobbin | Paid | ALLY | Reference library; Ghast keeps your decisions about what you took from it. |
| saaspo | SaaS landing page gallery | Unknown | Free | INSPIRATION | Landing references for ghast site. |
| seesaw | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| ogfolio | Portfolio gallery | Unknown | Free | INSPIRATION | Portfolio patterns. |
| supahero | Hero section gallery | Unknown | Free | INSPIRATION | Hero for ghast site. |
| imageory | Image reference gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| backgrounds-supply | Background assets | Unknown | Unknown | RESOURCE (verify) | Check licence. |
| venust-backgrounds | Background assets | Unknown | Unknown | RESOURCE (verify) | Check licence. |
| details | UI details gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| sombra | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| dribbble | Designer shots community | Dribbble | Freemium | RIVAL (publishing job) | Performance for likes; Ghast is quiet, with reasons. |
| behance | Adobe portfolio network | Adobe | Free | RIVAL (publishing job) | Case studies written after the fact; Ghast's are built while working. |
| recent-design | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| navbar-design | Navbar gallery | Unknown | Free | INSPIRATION | Gallery. |
| footer-design | Footer gallery | Unknown | Free | INSPIRATION | Gallery. |
| land-book | Landing page gallery | Land-book | Free/paid | INSPIRATION | Gallery. |
| collect-ui | UI by category gallery | Unknown | Free | INSPIRATION | Gallery. |
| siteinspire | Curated web design | SiteInspire | Free | INSPIRATION | Gallery. |
| lapa-ninja | Landing pages | Lapa Ninja | Free/paid | INSPIRATION | Gallery. |
| ux-archive | Mobile flows archive | Unknown | Free | INSPIRATION | Gallery. |
| screenlane | Mobile UI screens | Screenlane | Free/paid | INSPIRATION | Gallery. |
| flowbase | Webflow components | Flowbase | Paid | IRRELEVANT | Webflow. |
| hover-states | Interaction showcase | Hover States | Free/paid | INSPIRATION | Gallery. |
| saasframe | SaaS UI library | SaaSFrame | Free/paid | INSPIRATION | Gallery. |
| landingfolio | Landing pages | Landingfolio | Free/paid | INSPIRATION | Gallery. |
| pttrns | Mobile patterns | Pttrns | Free/paid | INSPIRATION | Gallery. |
| one-page-love | One-page sites | Rob Hope | Free | INSPIRATION | Gallery; also newsletter listing target. |
| designspiration | Visual inspiration search | Designspiration | Free | RIVAL (weak) | Saving others' images. |
| best-website-gallery | Gallery | Unknown | Free | INSPIRATION | Gallery. |
| inspiration-grid | Design blog/gallery | Inspiration Grid | Free | INSPIRATION | Gallery. |
| scrnshts | App store screenshot gallery | Unknown | Free | INSPIRATION | Gallery. |
| are-na | Collaborative research/collection platform (channels, blocks), no likes | Are.na | Free; Premium paid | RIVAL (closest culture) / ALLY | Ghast already studies it. Differentiate: your own work + reasons + generated standards + agents. Integration: import an Are.na channel as references; publish a room to Are.na. |
| appinspo | App screens | Unknown | Free | INSPIRATION | Gallery. |
| dark-mode-design | Dark mode gallery | Unknown | Free | INSPIRATION | Gallery. |
| pinterest | Image pinboard network | Pinterest | Free | RIVAL (weak) | Algorithmic feed is what Ghast rejects. |
| navbar-gallery | Navbar gallery | Unknown | Free | INSPIRATION | Gallery. |
| posts-design | Social post designs | Unknown | Unknown | INSPIRATION | Gallery. |
| loadmo-re | Loading/motion gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| inspora-design | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| cta-gallery | CTA gallery | Unknown | Free | INSPIRATION | Gallery. |
| desengs-com | Design engineers directory | Unknown | Free | ALLY | Listing target / audience. |
| isthereanytool | Tools directory | Unknown | Free | ALLY | Listing target. |
| designeng-tools | Design engineering tools directory | Unknown | Free | ALLY | Listing target. |
| bestdesignsonx-com | Best designs posted on X | Unknown | Free | INSPIRATION | Gallery. |
| design-bookmark | Unverified: designer bookmarks (no exact product found) | Unknown | Unknown | RIVAL (weak, unverified) | Bookmarks vs reasons. |
| rebrand-gallery | Rebrands gallery (before/after) | Unknown | Free | INSPIRATION | Before/after = Evolution; rebrand write-ups show demand for "why". |
| curations | Unverified curated lists | Unknown | Unknown | INSPIRATION | Gallery. |
| landing-love | Landing gallery | Unknown | Free | INSPIRATION | Gallery. |
| motionimo | Motion design gallery | Unknown | Free | INSPIRATION | Gallery. |
| before-click | Ad-to-landing gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| swiped | Ad/marketing swipe file | Unknown | Unknown | INSPIRATION | Gallery. |
| landdding | Landing gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| designengineer-tools | Design engineer tools directory | Unknown | Free | ALLY | Listing target. |
| insposite | Gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| loader-buttons | Loader buttons | Unknown | Unknown | INSPIRATION | Micro. |
| what-ships | Unverified: what teams ship (changelog gallery?) | Unknown | Unknown | INSPIRATION | If changelogs, relates to process publishing. |
| greatstuff | Unverified | Unknown | Unknown | INSPIRATION | Gallery. |
| great-apps | App gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| curated-domains | Domain names gallery | Unknown | Unknown | IRRELEVANT | Domains. |
| sections-wtf | Sections gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| browse-cool | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| folios-gallery | Portfolio gallery | Unknown | Unknown | INSPIRATION | Portfolio patterns. |
| wwwtf-site | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| early | Unverified | Unknown | Unknown | INSPIRATION | Gallery. |
| openalternative | Directory of OSS alternatives | Piotr Kulpinski | Free | ALLY (strong) | List Ghast as OSS alternative to Are.na/Sublime/Notion-for-designers. |
| everywhere-tools | Tools directory | Unknown | Unknown | ALLY | Listing target. |
| jessy-in-s-gallery | Personal gallery | Jessy | Free | INSPIRATION | Personal gallery format. |
| wall-of-portfolios | Portfolio wall | Unknown | Free | ALLY | Listing for published Ghast profiles. |
| detail-design | UI detail gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| betwn-studios | Studio site | Betwn | N/A | INSPIRATION | Studio. |
| saas-landing-page | Landing gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| best-saas-web-designs | Landing gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| a1 | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| uibook | UI gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| dev-chauhan | Personal site/gallery | Dev Chauhan | N/A | INSPIRATION | Personal. |
| godly | Astronomically good web design gallery | Godly | Free | INSPIRATION | Video-preview gallery pattern. |
| herogrids | Hero gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| maxibestof | Web design gallery | Maxibestof | Free | INSPIRATION | Gallery. |
| nicelydone | SaaS UI/flows library | Nicelydone | Free/paid | INSPIRATION | Gallery. |
| crafio | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| interface-craft | Interface craft essays/resource | Josh Puckett (unconfirmed) | Unknown | INSPIRATION | Craft writing. |
| ui-labs | UI experiments | Unknown | Unknown | INSPIRATION | Experiments. |
| uiwtf | UI gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| lab01 | Unverified experiments | Unknown | Unknown | INSPIRATION | Experiments. |
| ui-playbook | Component documentation playbook | Rauno Freiberg | Free | INSPIRATION | How to document UI decisions. |
| refactoring-ui | Book on UI design tactics | Adam Wathan & Steve Schoger | Paid | INSPIRATION | Principles format. |
| practical-typography | Online type book | Matthew Butterick | Free (pay what you want) | INSPIRATION | Type rules; memory "type" section tone. |
| web-dev | Google web.dev | Google | Free | IRRELEVANT | Dev docs. |
| inclusive-components | Accessible component patterns | Heydon Pickering | Free | RESOURCE | Accessibility reference. |
| josh-comeau | CSS/React tutorials | Josh W. Comeau | Free + paid courses | INSPIRATION | Explainer craft. |
| design-books | Design book list | Unknown | Free | INSPIRATION | Reading. |
| learn-kernels | Unverified learning resource | Unknown | Unknown | IRRELEVANT | Could not verify. |
| design-system-checklist | Design system checklist | Unknown | Free | INSPIRATION | What a person's standards page could cover. |
| learn-ui | Learn UI Design course | Erik Kennedy | Paid | INSPIRATION | Education. |
| design-spells | Magic design details gallery | Unknown | Free | INSPIRATION | Details. |
| good-ui | UI patterns backed by A/B tests | Jakub Linowski | Free/paid | INSPIRATION | Evidence-cited patterns, like Ghast's cited memory. |
| abduzeedo | Design blog | Abduzeedo | Free | INSPIRATION | Press target. |
| ux-collective | Medium design publication | UX Collective | Free | ALLY | Press target (it covered DESIGN.md). |
| smashing-magazine | Web design magazine | Smashing | Free/paid | ALLY | Press target. |
| codrops | Creative front-end tutorials | Codrops | Free | INSPIRATION | Press target. |
| muzli | Design inspiration feed/extension | InVision/Muzli | Free | INSPIRATION | Press target. |
| boxes-and-arrows | UX journal | Boxes and Arrows | Free | INSPIRATION | Essays. |
| web-designer-depot | Design blog | WDD | Free | INSPIRATION | Press target. |
| designmodo | Design blog/tools | Designmodo | Free/paid | INSPIRATION | Press target. |
| 99designs-discover | Design marketplace gallery | 99designs | Free | IRRELEVANT | Marketplace. |
| interfaces | Unverified: interface essays/gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| making-software | Reference manual on how software is made (visual explainers) | Dan Hollick | Paid | INSPIRATION | Explainer illustration quality. |
| visual-rambling | Visual essays | Unknown | Unknown | INSPIRATION | Essays. |
| degreeless-design | Self-taught design resources | Unknown | Free | INSPIRATION | Audience. |
| svg-guide | SVG guide | Unknown | Free | RESOURCE | Reference. |
| animations-dev | Animation course | Emil Kowalski | Paid | INSPIRATION | Motion craft. |
| ui-skills | Agent skills for UI (constraints for agents building interfaces) | ibelick (unconfirmed) | Free | RIVAL (weak) / ALLY | Generic rules for agents; Ghast gives personal rules. |
| ai-for-ui | AI for UI resource | Unknown | Unknown | INSPIRATION | Check. |
| ui-land | UI gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| laws-of-ux | UX laws reference | Jon Yablonski | Free | INSPIRATION | Principle cards format. |
| user-interface-wiki | UI wiki | Unknown | Free | INSPIRATION | Reference. |
| the-shape-of-ai | Living catalogue of AI interaction patterns | Emily Campbell | Free | INSPIRATION | Patterns for memory/agent UI (citations, trust indicators). |
| mkdir-curated-design-inspiration-directories | List of inspiration directories | Unknown | Free | ALLY | Listing target. |
| deck-gallery | Pitch deck gallery | Unknown | Free | INSPIRATION | Gallery. |
| umanmade | Human-made (non-AI) work showcase (unconfirmed) | Unknown | Unknown | ALLY / INSPIRATION | Ghast's signed process record proves human authorship: strong fit. |
| vibrant-design | Gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| macfolio | Portfolio as macOS desktop | Unknown | Unknown | INSPIRATION | Portfolio pattern. |
| onepromptdesign | One-prompt AI design gallery | Unknown | Unknown | INSPIRATION | AI-output gallery; the opposite of documented process. |
| watercolor-art-gallery | Watercolour art gallery | Unknown | Unknown | INSPIRATION | Art. |
| dotstore | Dot-art gallery/store | Unknown | Unknown | INSPIRATION | Dot trend. |
| perfolios | Portfolio gallery | Unknown | Unknown | INSPIRATION | Portfolio patterns. |
| coolest | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| ui-sections | Sections gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| design-details | Design Details podcast/site | Brian Lovin & Marshall Bock (orig.) | Free | INSPIRATION | Press/podcast target. |
| gaki | Unverified | Unknown | Unknown | INSPIRATION | Check. |
| fahmi-auliya | Personal gallery | Fahmi Auliya | N/A | INSPIRATION | Personal. |
| bookcrumbs | Unverified: book quotes/highlights | Unknown | Unknown | INSPIRATION | Check. |
| pills-design | Pill UI gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| goodest | Unverified gallery | Unknown | Unknown | INSPIRATION | Gallery. |
| everyday-life-in-ascii | ASCII art project | Unknown | Unknown | INSPIRATION | ASCII trend. |
| stamp | Unverified | Unknown | Unknown | INSPIRATION | Check. |
| multi-chain-selector | Crypto UI component showcase | Unknown | Unknown | IRRELEVANT | Crypto. |
| iota | Unverified | Unknown | Unknown | INSPIRATION | Check. |
| petals | Unverified | Unknown | Unknown | INSPIRATION | Check. |
| nyx-studio | Studio | Unknown | N/A | INSPIRATION | Studio. |
| profiles-gallery | Profile page gallery | Unknown | Unknown | INSPIRATION | Ghast profile page references. |
| liquid-glass-design | Liquid glass (Apple) design gallery | Unknown | Unknown | INSPIRATION | Trend. |


### Portfolios (/portfolios, 203 items)
Personal sites of designers and design engineers. Examples: Emil Kowalski, Rauno Freiberg, Paco Coursey, Gavin Nelson, Adam Argyle, Sarah Drasner, Jhey Tompkins, Lynn Fisher, shadcn, Benji Taylor, and about 190 others. **Class: INSPIRATION (as a group), and a potential early-user and ambassador list.** These are exactly the "design engineers with taste" who would try Ghast. Several (Emil Kowalski, Rauno Freiberg, Benji Taylor of Agentation) also make listed tools. Full slug list:

emil-kowalski, rauno-freiberg, paco-coursey, gavin-nelson, adam-argyle, sarah-drasner, jhey-tompkins, lynn-fisher, yogesh, shadcn, li, arlan-marat, ashish-kashyap, bakemono, emmanuel-hong, fara-yan, flora-guo, glenn-hitchcock, dominik-kandrav, hardik-pandya, noman-ijaz, julien-thibeaut, jia-chen, michelle-liu, yuhang-lu, lyle-klyne, marcelo-chaman-mallqui, marijana-pavlini, michael-alexander, nick-jones, stuart-regan, vijay-verma, benji-taylor, aniket-pawar, aaron-mahlke, grizz, alistair-smith, david-umoru, fabian-arbor, praveen-juge, lokendra-kushwah, jakub-krehel, ishaan-dey, tushaar-mehta, kai-nair, paolo-nessim, ashish-gogula, ruru, harsh-singh, rohit-singh-rawat, preet-suthar, maze, siddharth, sam, dhruv-suthar, rahul-singh-bhadoriya, manu-arora, swami-malode, shawn-dsilva, shivam, rohit-mehta, ratnesh-chipre, shivraj-roy, vansh-nagar, harsh-jadhav, aaryan, atharvsinh-jadav, divyansh-swarnkar, gurbinder, ashutosh-singh, palak-sharma, aman-shakya, mihir-aman-raj, prasanjit-dey, ch-nh-i, sophie-manalo, abhinav-kale, karaan, ram, victor-williams, umesh-nagare, gautam, atharva-mhaske, janina, unlimited-studio, manish-kumar, dhruv, sahil-singh, nexvyn, syed-subhan, jay, chidu, connor-hepburn, pratham, offgrid, daniel-white, sasha-balandina, timothy-maarv, soren-blank, ozzy, utsav-gupta, saurabh-sharma, iteration, josh-puckett, mery-kaftar, lele-zhang, pranathi-peri, airla-fan, mariana-castilho, evil-rabbit, dominik-martin, tom, dan-hollick, anthony-fu, paul-bakaus, aditya-sur, raphael-salaja, ana-howard, jakub-antal-k, henry-heffernan, wojtek-witkowski, akash-bhadange, aiden-bai, shu-ding, danilo-woznica, daryl-ginn, gunnar-gray, todd-hamilton, zaid-mukaddam, kartik-labhshetwar, saurabh, daryl-patigas, sanyam-punia, bobby-giangeruso, tanmay-makode, rion, hardik, paras, diar-muradi, james-clements, raksha-tated, aditya-ojha, garvit-singla, soyakil, weekone, ishika-jagatramka, krutik-raut, arun-kumaar-sreenivasan, dhrubaraj-pati, long-wang, soumyadeep-dey, naved-alam, nabin-khair, vooks, glyph-co, zara-okafor, atishay-tuli, henning-birgersson, kalypso, vikas-acharya, hal-lee, jackson-barnes, lusmu-template, kaiyu-hsu, shaahid, dev-chauhan, jonatan-robin, david-pukha, orca-web-portfolio, juan-di-nella, brian-palmieri, anurag, mannan-kochar, shai-krishna, maxim-bortnikov, prakhar-singh, lohit-kumar, mihir-jaiswal, ivan-pambudi, design-signal, noman-qureshi, bikash-sahu, kate-fm, bimanshu-vatsa, 6g-studio, samuel-yeboah-asi, wen-weng, milan-seitler, harsh-chalwadi, utkarsh-pandey, dn-websites, andres-lopez, naudigabriel-ochoa, naresh-khatri, arthur-henrique, jash-parmar, sakshi, aashish-lal, ambuj-raj, matthew-trent, sadegh-parizad, craft-studio

### Finds (/finds, 183 items)
A feed of X posts (shots, motion and UI experiments) from 139 handles, filterable by category and colour. The most frequent posters are sucodeee, oriku175 and kshvbgde (5 each), then zzzzshawn, dhruvtwt (the curator) and ayushsoni-io (4 each). **Class: INSPIRATION/ALLY.** This is how work gets onto the site: post Ghast clips on X. These creators share work-in-progress publicly, which is the habit Ghast turns into kept process.

### Static pages
/info (about), /submit, /sponsor, /privacy, /terms, /licence, /refunds, /cookies: these are site policy pages. /licence says rights in listed work stay with the people who made it.

## 5. Rivals: how Ghast differentiates

| Rival | Overlapping job | How Ghast differentiates |
|---|---|---|
| **DESIGN.md generators and catalogues** (designmd-me, designmd-supply, getdesign-md, hyperbrowser-design-md) | 4 (agent context), 1 (consistency) | They scrape a finished site into a static file, a guess at the what without the why. Ghast's memory comes from your captures and reasons as you work. It cites them, updates itself, and is served over MCP with revocable tokens and a read log. **But also export DESIGN.md**, so Ghast is the best source of that file, not an alternative to it. |
| **TypeUI** (typeui-sh) | 4 | Template skills ("pull modern") vs standards you earned. Write `.agents/skills/design-system/SKILL.md` from Ghast memory. |
| **Refero** (with MCP) | 4 (partly) | Refero gives agents *other people's* references; Ghast gives *your* decisions and dead ends. Complementary. Pitch: "Refero for what's out there, Ghast for what you decided." |
| **Hallmark / Impeccable / ui-skills** | 1, 4 | Generic anti-slop taste rules. Ghast is personal taste with evidence. These skills could *consume* Ghast memory, so treat them as partners. |
| **Open Design** (nexu) | 4 (adjacent) | It generates designs with your agent; Ghast remembers why. Same local-first, open source values. Make Ghast memory a design-system source it can load. |
| **Are.na** | 3 (publish), social model | Closest in culture (no likes, channels). Are.na collects; Ghast keeps your own work with its reasons and turns them into standards. Already studied in research_notes. |
| **Cosmos, Pinterest, Designspiration, save-design, Shiori, moodboard tools** | none directly | Saving others' images is "not a mood board, not a bookmark manager" territory per POSITIONING. Don't compete; let references come in as captures with a why. |
| **Dribbble, Behance, Layers** | 3 (publish) | Performance-for-numbers platforms. Ghast: quiet, nothing counted, process included, signed. |
| **Obsidian** | 2 (document how I work) | Where many designers write process notes today. Ghast: visual-first captures, one line at capture time, generated standards, agents. Possible import (markdown vault) or export. |
| Unverified possible rivals: handoff, one-design, linger, moody, design-bookmark, space-bin | ? | Visit by hand. |

## 6. Allies and integrations (ranked)

1. **Claude Code, Cursor, Zed, OpenCode, Warp, v0, Bolt, Aura, Kombai** (MCP clients and agents). Publish copy-paste MCP setup per client. These are the readers of Ghast memory.
2. **DESIGN.md / SKILL.md ecosystem** (getdesign-md, Open Design, TypeUI, skills directories, skillsync). Add "Export as DESIGN.md (Google Labs spec, Apache-2.0) and SKILL.md". Tokens in YAML front matter come from palette and type; the Markdown body holds principles, decisions and dead ends with citations back to captures. Submit a `ghast-memory` skill to skills directories.
3. **Figma** (plugin: capture the selected frame plus one line of why; read variables into palette and type) and **Penpot** (OSS sibling, plugin API).
4. **CleanShot X, Screen Studio and other recorders.** Watch a folder or accept a share target, so that a screenshot becomes a capture that asks for one line of why.
5. **Raycast.** An extension with "Capture with why", "Search my memory" and "Copy my palette".
6. **Agentation.** UI annotations are reasons; offer to log them as decisions.
7. **Are.na and Mobbin/Refero.** Import references as captures with provenance.
8. **Excalidraw** (MIT). Embed or import sketches into rooms.
9. **Directories and press:** OpenAlternative, designeng-tools, designengineer-tools, desengs, isthereanytool, linkstore, UX Collective, Smashing, One Page Love, the Design Details podcast.
10. **umanmade** (if it is a human-made showcase, as the name suggests). Pair it with the signed process record.

## 7. Resources usable to build Ghast (licence checked where stated)

Ghast is React 19 + Electron, built with esbuild. It uses Fontsource Geist and Newsreader and hand-drawn icons from `scripts/icons.cjs`, and no UI library.

**Safe (permissive, checked or well-established):**
- Icons: **Lucide** (ISC), **Phosphor** (MIT), **Tabler** (MIT), **Iconoir** (MIT), **Heroicons** (MIT), **Hugeicons free Stroke Rounded set** (MIT, confirmed on hugeicons.com licence page; Pro is not), Material Symbols (Apache-2.0), Carbon (Apache-2.0), Bootstrap, Feather, Eva, Ionicons and css.gg (MIT), **Simple Icons** (CC0, but logos are trademarks) for integration logos.
- Primitives: **Base UI**, **Radix** (incl. Radix Colors), **Headless UI** (all MIT). **shadcn/ui**, Motion Primitives, Cult UI, Kibo UI, Magic UI free and prompt-kit (MIT) are for patterns; Ghast's look should stay its own.
- Motion: **Motion** (MIT), Lottie web (MIT), Rive runtimes (MIT), Theatre.js core (Apache-2.0; Studio is AGPL).
- Shaders: **Paper Shaders** (Apache-2.0 since v0.0.77, no attribution needed; pin at least that version).
- Fonts: **Departure Mono** (OFL), **Velvetyne** faces (mostly OFL; check each), **Fontshare** (ITF Free Font License, free for commercial use, no reselling the files), Fontsource (already used; packaging MIT, fonts OFL).
- Colour and type tools: OKLCH picker (MIT), Huetone (MIT), Utopia, Wakamai Fondue, SVGOMG. Express palettes in OKLCH in the memory and DESIGN.md export.
- 3D textures: Poly Haven (CC0). Accessibility: Inclusive Components (reference).
- Analytics for the marketing site: **Umami** (MIT, self-host), in keeping with "nothing counted".

**Use with care:**
- React Bits: MIT + Commons Clause. Fine inside the app; don't resell the components.
- Remix Icon: custom licence since Jan 2026, which Fedora deems non-free. Avoid.
- APCA: the apca-w3 licence is restrictive. Use WCAG 2 ratios unless the licence is cleared.
- GSAP: free "no charge" licence, not open source. Prefer Motion for an OSS app.
- Remotion: free for individuals and small companies, paid for larger ones. Confirm before rendering "process films" with it.
- gifski: AGPL. Only as a separate binary, if at all.
- tldraw SDK: commercial use needs a licence or a watermark. Prefer Excalidraw (MIT).
- Aceternity, Iconsax, Boxicons (attribution), Craftwork, and the unverified *-cn kits: read the licence first.

## 8. Best inspiration

- **ai.txt and per-page `.md` twins on designeer itself.** Ghast's public rooms and standards pages should ship a `.md` twin and an llms.txt, so any agent can read published standards without MCP.
- **The Shape of AI** (Emily Campbell). Patterns for citations, trust indicators and "why did the AI say this", for the memory page.
- **UI Playbook, Laws of UX, Good UI.** Short, cited principle cards. Good UI ties each pattern to evidence, as Ghast ties principles to captures.
- **Rebrand Gallery.** Before and after with reasons, i.e. Ghast Evolution as a public format.
- **Granola.** Records in the background and adds structure later. The capture experience should feel like this.
- **ray.so, PostSpark, screenshot studios, Bezel.** One-purpose, beautiful export presets for the export studio.
- **Squoosh's comparison slider** for direction (branch) comparisons.
- **Godly and designeer's own motion previews.** Rooms should show motion work as motion.
- **Whisper Notes and Queryable.** A spoken "why" and local semantic search over captures.
- **Designer Toolkit's colour-pick history.** A tiny proof that people want their choices remembered.

## 9. Recommendations ranked by value to Ghast

1. **Export the design memory as DESIGN.md (Google Labs spec) and SKILL.md**, with citations. This connects Ghast to the fastest-growing category on the site (Open Design, getdesign, TypeUI, Claude Code skills). Positioning: "the only DESIGN.md written from how you actually work".
2. **Submit Ghast to designeer /tools for free, with a motion preview and the agent-context angle.** Post a clip on X for Finds. Submit the same day to OpenAlternative and the design-engineering directories.
3. **Capture integrations where designers already capture**: a CleanShot/Screen Studio folder watch, a Figma plugin and a Raycast extension. Each one asks for a single line of why.
4. **Ship MCP setup snippets per client** (Claude Code, Cursor, Zed, OpenCode, Warp), and publish a `ghast-memory` skill to the skills directories.
5. **Give public rooms and standards pages `.md` twins and an llms.txt**, as designeer does.
6. **Market the signed process record to the anti-slop and human-made crowd** (hallmark, impeccable, umanmade): "proof you designed it".
7. **Recruit early users from the 203 portfolios and the Finds posters.** These design engineers already share work in progress; Ghast keeps the reasons. Offer them a "process" room to link from their portfolio.
8. **Adopt Phosphor or Lucide (permissive) only if the hand-drawn icons stall; use Motion for animation and Paper Shaders (Apache-2.0) for any hero.** Avoid Remix Icon and APCA until their licences are cleared.
9. **Visit the unverified possible rivals by hand** (handoff, one-design, linger, moody, design-bookmark, space-bin, sandbook, distill, foglamp). The site was blocked to automated fetching.
10. Consider a $49 Featured week only around a major launch, and only once the free listing has given a baseline.
