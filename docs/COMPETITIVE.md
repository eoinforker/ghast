# Competitive teardown: what the shipped apps can do that Ghast can't (yet)

December 2026. Written from the **decompiled** Are.na 2.0.2, Cosmos.so 2.33.0 and Pinterest
14.25.0 builds (see `report/security-report.html`), matched against Ghast's source at
`dd1aa79`. Every competitor claim below is something read out of their code or API, not a
feature-page promise; every Ghast claim was checked in this repository.

The existing `GAPS-APP.md` judges *craft*, screen by screen, against references. This file is
the other axis: **capability**. What can a person do in their app that a person cannot yet do in
Ghast, and which of those are worth building.

---

## 1. Capability matrix

`●` full, `◐` partial, `–` absent. Ghast column verified in source.

| Capability | Are.na | Cosmos | Pinterest | Ghast | Note |
|---|---|---|---|---|---|
| Capture image / video / note / file / link | ● | ● | ● | ● | Ghast adds voice notes |
| One-line *why* on every capture | – | – | – | ● | Ghast's core, nobody else asks |
| Nested collections (collection in collection) | ● groups | ● subclusters | ● sections | ◐ | projects are flat (`Entry.project`) |
| Block-to-block connections | ● connections | ◐ related | – | ● | Ghast: explicit `links` + `[[mentions]]` + backlinks |
| Comments / critique on a block | ● `/v3/blocks/{id}/comments` | – | ● | – | **gap** |
| Public channels / rooms | ● | ● | ● | ● | |
| Public API for the owner's data | ● REST+GraphQL, OAuth apps | ◐ GraphQL, introspection off | ◐ | ● | Ghast: MCP + tokens + read log; no OAuth apps |
| RSS / JSON feed per collection | ● `/feed/rss` | – | – | ● | `service/src/feeds.ts` |
| Presentation / slides view | ● `/slides`, speaker notes | ◐ canvas | – | – | **gap** |
| Free-form spatial canvas | – | ● `InfiniteCanvasScreen` | – | ◐ | Ghast has the garden Map, not a canvas |
| Visual similarity ("more like this") | – | ● segmentation, visual search | ● Lens | ◐ | Ghast has colour search in `routes`/search |
| Colour search | – | ● | ◐ | ● | `/app/search?color=` |
| Multi-select and bulk act | ● | ● | ● | ● | `core/select.ts` |
| Import from another service | – | – | – | ● | Are.na channels + folders |
| Export to plain files / static site | ◐ channel export | – | ● data export | ● | |
| Offline-first, local files | – | – | ◐ | ● | |
| Team / shared standards | ● groups | ● collaborators | ◐ | ● | |
| Following people | ● | ● | ● | ● | |
| Activity stream, no counts | – | – | – | ● | by positioning |
| Push / notifications | ● | ● | ● | ◐ | calm activity rather than notifications |
| Browser extension capture | – | ● | ● | ● | |
| Native share-sheet capture | ● (WebView) | ● | ● | ● | Android shell |
| Deep link *capture* (`scheme://save?url=`) | – | ● `cosmos://` | ● `pinit://` | ◐ | `ghast://` only opens rooms/people (`main.ts` `openLink`) |
| Share target on the web (PWA) | – | – | – | ● | `manifest.webmanifest` |
| Email / digest of what changed | – | – | ● | ◐ | activity page only |
| Discovery surface (trending, search people) | ● explore | ● trending | ● home feed | ◐ | `people.tsx`, no discovery by design |

## 2. Where Ghast is already ahead

Confirmed in source, not assumed:

- **The why.** Are.na, Cosmos and Pinterest all caption; none records a reason as a first-class
  object, and none distils one. `core/why.ts`, `core/standards.ts`.
- **Standards as a page and as an API.** Cosmos has "clusters", Are.na has "channels"; neither
  produces the owner's principles with citations, nor serves them to an agent with a read log
  (`core/memorytools.ts`, `service/src`).
- **Local-first with a real archive on disk** (`core/store.ts`), plus sync and static export.
- **Speed.** A block opens in 213 ms (measured in `GAPS-APP.md`) against Are.na's live page.
- **Feeds done properly** (RSS + JSON per room and per person) — Are.na has RSS, Cosmos and
  Pinterest do not.
- **Import that keeps dates** (`core/importers.ts`, `core/arena.ts`).

## 3. Ten moves, in the order I would ship them

Each: what the reference actually does, why it matters for Ghast, the concrete move, effort.

**1. Critique on a block or a room (Are.na).**
Are.na ships `GET/POST /v3/blocks/{id}/comments` and `DELETE /v3/comments/{id}`, with comment
counts in every block payload. Ghast has no comment object at all.
*Move:* `Comment { id, entryId, authorHandle, body, at }` in `core/types.ts`, appended to the
room's log in `service/src/app.ts`, rendered under the work on the block page only when a room
is published. One line per person, no threads, no counts. Effort: M. **Best single gap to
close** — POSITIONING lists critique as one of the social jobs.

**2. A slides view (Are.na `/slides` + `/slides/notes`).**
Are.na turns any channel into a presentation with speaker notes, reachable by URL.
*Move:* `/app/p/<project>/slides`, one capture per screen at its real shape with the why under it
in italic, arrow keys, `n` toggles notes, `Esc` returns to the grid. No new data. Effort: S–M.

**3. "More like this" inside the library (Cosmos visual search, Pinterest Lens).**
Cosmos runs segmentation on pins (`/v3/pins/{pinUid}/segmentation/sam/`) and has visual search;
Pinterest has Lens. Ghast has colour search but nothing per-capture.
*Move:* the block page's Related already has a same-project/same-week fallback (`GAPS-APP.md`
#18). Extend it with a palette-distance + aspect-ratio + why-similarity ranking computed locally
(`core/palette.ts`, `core/sense.ts`) — no model, no key. Effort: M.

**4. Capture by URL scheme (Cosmos `cosmos://`, Pinterest `pinit://`).**
Both register a scheme that saves from outside the app; Ghast's `ghast://` only opens rooms and
people (`main.ts` `openLink`).
*Move:* accept `ghast://save?url=…&why=…` in `openLink`, route it to the existing capture path
and focus the island with the link pre-filled. The extension, Shortcuts and other apps can then
save without the window. Effort: S. **Cheapest visible win.**

**5. Collection nesting (Cosmos subclusters, Are.na groups, Pinterest sections).**
Cosmos has `GetClusterCanCreateSubcollection` and nested paths; Ghast's `Entry.project` is a
single string.
*Move:* allow a project to name a parent in its own sheet, render one level of children in the
project header, and keep filters flat. Effort: M.

**6. An OAuth application model (Are.na Doorkeeper apps).**
Are.na lets a person register an app, grant `read`/`write`, and revoke it; Ghast has MCP tokens
but no third-party app story.
*Move:* promote MCP tokens into named tokens with scope + last-read, shown in Settings. Data
already exists in `core/memorytools.ts`. Effort: S–M.

**7. A slow digest (Are.na/Pinterest notifications, done calmly).**
Ghast keeps an activity page; nothing reaches a person who is away.
*Move:* one weekly email per person, "three things your team kept, one why worth reading",
opt-in, no counts. Effort: M (needs mail).

**8. A public "compare / migrate" path (no one has this).**
Nobody imports from the others well. Ghast already has the Are.na importer.
*Move:* add Pinterest CSV and Cosmos export importers next to it, with the same date-preserving
promise. Effort: S–M.

**9. Room-to-room reference with credit (Are.na channels referencing channels; positioning's
"building on").**
Ghast links blocks, not rooms.
*Move:* allow a why or note to cite `[[room:<id>]]`, resolved to a quiet link on the published
page, provenance shown from `core/provenance.ts`. Effort: S.

**10. A canvas, only if it earns its place (Cosmos).**
Cosmos's `InfiniteCanvasScreen` is a free arrange space; Ghast's Map is a generated view.
*Move:* let a project be *arranged* on the Map (drag positions stored per project), not a second
canvas. Effort: M.

## 4. Branding everywhere: one line, every surface

The brand doc (`ghast/docs/BRAND.md`, v6) and the site spec (`site/README.md`) agree on the line.
The shipped surfaces do not. Counted in this repository:

| Line | Where | Count |
|---|---|---|
| "Keep what you love." | site `<title>`, OG alt, extension name, brand page sample | 22 |
| "Keep why you designed it that way" | app copy, README sections, site spec | 14 |
| "Keep why you made it that way" | root `README.md` hero | 1 |
| "Collect what moves you." | `service/src/pages.ts` OG alt | 2 |

`site/README.md` is explicit: *the hero line is "Keep why you designed it that way."* The site's
`<title>` and social card still say "Keep what you love.", and the root README says "made".
That is the cheapest brand win: one promise on the site, in the OG card, in the extension name,
and in the README.

Surface audit:

| Surface | Title/mark | Promise line | Social card | Gap |
|---|---|---|---|---|
| Marketing site | Ghast. Keep what you love. | hero correct | `og.png` ✔ | title/OG drift; `og:url` is a workers.dev preview |
| Web app (`/app/`) | "Ghast" | none | none | **no description, no OG/Twitter tags** — a shared room link unfurls bare |
| Desktop app | Ghast | window/wordmark ✔ | n/a | fine |
| Android | "Ghast" | n/a | store listing | fine |
| Extension | "Ghast: Keep what you love" | same drift | n/a | name should match the one line |
| Figma plugin | "Ghast" | n/a | n/a | fine |
| MCP / API | — | "design memory" | n/a | name the capability consistently |

## 5. What not to copy

- **Feeds, likes, follower counts** (Cosmos trending, Pinterest home feed). Ghast's positioning
  says no attention network; discovery should stay a page, not a stream.
- **Ads and boosts** (Pinterest `/v3/boosts/*`) — no inventory in a local-first app.
- **Brand/shop pages** (Cosmos `BrandProfileScreen`) until a room needs a catalogue.
- **Glass, gradients, mesh** — already codified in `BRAND.md`; the competitor builds are full of
  them (Cosmos's canvas chrome, Pinterest's sheets) and v6 deliberately avoids them.

## 6. How to check any of this

- Competitor inventories: `report/security-report.html`, `endpoints/*.md`,
  `notes/cosmos_operations.txt` (147 ops), `notes/arena_operations.txt` (279 ops).
- Are.na's API: live `https://api.are.na/v3/openapi.json` (41 paths) and the copy shipped in the
  APK, `unpack/arena/apktool_dec/assets/public/developers/all.md`.
- Ghast claims: the file named in each row, at `dd1aa79`.
