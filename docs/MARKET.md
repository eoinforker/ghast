# The market Ghast is in, and why it wins

December 2026. Written from what the reference apps actually ship (their decompiled Are.na 2.0.2,
Cosmos.so 2.33.0 and Pinterest 14.25.0 builds — see `docs/COMPETITIVE.md` and
`report/security-report.html`) and from what this repository does today.

## The sentence

**Ghast is where a designer keeps their work and the reason behind it, every day: a private library
that becomes their standards, a garden they can publish, and memory their tools can read.**

The promise on every surface: **Keep why you designed it that way.**

## Who it is for

Designers and artists first — people with a body of work and a point of view. Then anyone who
collects with intent: writers, makers, small studios, people building a brand of their own. Teams
are people working together, never seats to sell.

## The value proposition, in the person's words

1. **Keep everything, for free, on your own disk.** The desktop library has no limit because it is
   your disk. Nothing is held back for a paid plan.
2. **One line about why, as you work.** Notes in the moment, not a write-up afterwards. Those lines
   add up to your standards, cited back to the work they came from.
3. **The same library everywhere.** Sign in and the private copy follows you to the web and the
   phone; 10 GB free, more at cost, with the price shown before you pay.
4. **Publish what you make.** A room, a garden, a collection of standards — as your own quiet site,
   with feeds, an embed and a static export.
5. **Your agents can read it.** Strava-grade MCP tokens, a read log, local or over HTTPS.

## Against the three, on the axes that decide

| | **Are.na** | **Cosmos** | **Pinterest** | **Ghast** |
|---|---|---|---|---|
| The model | Channels of blocks, connected | Clusters of images, canvas | Boards, feed, ads | Collections + the **why** |
| Capture | Web + WebView app | Native app, deep links | Everywhere, extension | Island, drag, extension, `ghast://save`, share sheet |
| Reason recorded | Caption | None | None | **First-class, per capture, distilled** |
| Find by memory | Text search | Visual search, colour | Lens, feed | Palette, colour, questions over titles and whys |
| Publish | Channel page, RSS | Cluster page | Profile | Room, garden, standards page, RSS/JSON, embed, static export |
| Agents | Public API (OAuth, v3) | GraphQL, introspection off | None for people | **MCP with tokens and a read log** |
| Money | Free / paid plans | Free / subscription | Ads | **Free; storage at cost** |
| Data | Their server | Their server | Their server | **Plain files on your disk** |
| Noise | None | Feed-ish discovery | Ads, counts, feed | No feed, no counts, no ads |

What their code says about the gap, in three lines: Are.na has **comments and slides** (blocks carry
`/comments`, channels become `/slides`); Cosmos has **clusters, collaborators, search and a
subscription** (147 GraphQL operations, RevenueCat); Pinterest has **reach and measurement** (79 REST
paths, Tink for local data, an ad stack). None of the three keeps a reason as data, and none hands
your standards to an agent.

## What makes it memorable

A brand is a set of things people can say to each other. These are the dots worth connecting:

- **The why under the work.** A person's sentence in italic serif below their own picture. Nobody
  else has it; it is the whole product in one line.
- **The island.** Double-tap, drop, a why asked in place, Enter. Three moves, and the moment people
  describe when they tell someone about Ghast.
- **The ghost.** One drawn mark, used four times and no more: the dock, the window while it opens,
  the wink when something is kept, the one page that says the window could not be drawn.
- **"Tended with Ghast."** The quiet signature at the foot of every published garden.
- **Four papers.** Light, Dark, Dusk, Dawn — a library that feels like paper stock, not a theme.
- **Standards as a page.** A project that opens as its own principles, palette, type, decisions and
  dead ends, each cited.
- **Slides and notes.** A collection presented one capture at a time; one line of critique under the
  work, with a handle.
- **Free, with storage at cost.** A pricing sentence a person can repeat without checking a table.

## Brandable system, kept strict

- **Name and mark:** Ghast; the ghost silhouette on ink. No mascot in every corner.
- **Line:** *Keep why you designed it that way.* One line, every surface, including OG cards.
- **Type:** Inter (display), Allo (interface), Newsreader (statements and the person's words), Paper
  Mono (machine data only), all SIL OFL with licences beside them.
- **Colour:** the person's own pictures supply it; one malachite accent; four papers; AA contrast.
- **Voice:** plain, specific, short. No "X, kept." cadence, no triads, no eyebrows, no numbered
  section labels, no mesh, no glass, no shimmer. `test/made.test.ts` holds it.
- **Motion:** two durations, one curve family, fades and colour; a press darkens; nothing travels.

## Launch narrative, in order

1. **The line, then the proof.** Site hero says the job; the gate shows real work with a why.
2. **Explore is the shop window.** Curated gardens and public rooms open before sign-in; every card
   can be kept.
3. **The island is the demo.** A ten-second recording of capture → why → Enter is the whole story.
4. **Standards is the argument.** One project opened as its standards, cited, readable by an agent.
5. **Publish is the payoff.** A room as a quiet site, with feeds and an export.
6. **Free is the close.** No feature behind a plan; storage at cost, said plainly.

Surfaces that must carry the same line and card: marketing site, web app and its OG, room/person/
standards OG cards, extension listing and popup, Android shell and store listing, Figma plugin,
README, and the MCP page.

## Proof points to repeat (all measurable)

- A block opens in 213 ms; Are.na's live block page is about five times slower.
- The first capture with a why takes under thirty seconds, with nothing to read first.
- 10 GB synced free; beyond that at cost, per GB, shown before paying.
- A thousand captures still read as one person's: the library keeps real shapes, the timeline keeps
  order, the palette finds by memory.
- Everything exports: plain files, a static `garden.html`, RSS and JSON.

## Where to stay ahead next

1. **Connections as rows** on a block page, and **owner + age** on a garden card (Are.na).
2. **Speaker notes** with Slides, exportable (Are.na parity, then past it).
3. **A visible search field** in the library head, with the palette still the keyboard path (Cosmos).
4. **Import from Pinterest and Cosmos**, beside Are.na, with dates kept — the migration story none of
   them tells.
5. **Room-to-room credit**, so building on someone's standards is a first-class act.

The bar for every one of them: would a designer screenshot it and send it to a friend, is there
nothing to take away, and is it the same as everything beside it. If a screen is merely correct, it
isn't done.
