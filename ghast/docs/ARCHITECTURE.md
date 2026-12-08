# How Ghast fits together

Three programs and a website, sharing very little:

```
  on the person's computer                              on the internet
 ┌──────────────────────────────────────────────┐
 │  Ghast, the app (Electron)                   │      ┌───────────────────────────┐
 │   windows ── preload ── main process ────────┼─────▶│  The service              │
 │   (React)    one door    capture, sources,   │ only │  Cloudflare Worker        │
 │                          island, sync        │ when │  D1 (rows), R2/KV (files) │
 │                              │               │signed│  accounts, each account's │
 │                              ▼               │  in  │  private archive, shared  │
 │                    the archive: a folder     │      │  rooms and their pages    │
 │                    of plain files            │      └───────────────────────────┘
 │                              ▲               │      ┌───────────────────────────┐
 │  ghast-mcp (stdio) ──────────┘               │      │  The website (static)     │
 │   started by the person's coding agent       │      │  site/public              │
 └──────────────────────────────────────────────┘      └───────────────────────────┘
```

- **The app** captures, keeps and shows. It owns the archive.
- **The agent server** (`ghast-mcp`) is a second, small process that reads
  the same folder so a coding agent can ask for design context.
- **The service** holds accounts, a private copy of each account's archive
  (so it is on every computer that person signs in on), and the rooms and
  projects they chose to share. The app works fully without it. It also
  serves **Ghast in a browser** at `/app`: the same windows, reading and
  writing that private copy, for someone signed in away from their computer.
- **The website** is static pages. It talks to nothing but GitHub's public
  API, from the visitor's browser, to find the newest download.

## The code

```
ghast/
  src/core/       Pure logic. No Electron, no network, no clock it wasn't handed.
                  Everything here is unit tested (test/*.test.ts).
    types.ts        the data model: Entry, ProjectMeta, ThemeBoard, Settings
    store.ts        Archive: reads and writes the folder
    rooms.ts        rooms, and a room as one HTML page
    story.ts        tellings: the same archive cut for different readers
    sense.ts        threads (versions of one thing), chapters, throughlines
    ask.ts          Ask: finding captures from a question
    memory.ts       design memory: a person's taste worked out from their archive
                    (principles, decisions, dead ends, colour, type, references),
                    every claim citing its blocks; their edits; checking a proposal
    standards.ts    a project or the library as its own standards, from the memory: the
                    document, Markdown, the printable page, what may leave, the room it is
                    published through. standardslook.ts is the one sheet it is drawn in
    memorytools.ts  the memory as agent tools, shared by the agent server and the
                    service, and the config to connect an agent
    directions.ts   design version control: a why kept as a commit, directions
                    (named branches) chosen or let go with a reason, the history
                    and the diff of reasons, the decision log, git and Figma
    detect.ts, gesture.ts, quiet.ts, questions.ts
                    what a capture is, the double tap, when to capture and
                    when to stay quiet, the look-back questions
    select.ts, undo.ts, zoom.ts, map.ts, palette.ts, firstrun.ts
                    the rules behind the interface (undo.ts keeps undo and redo;
                    map.ts also steers the map by a question, with Ask's matcher)
    film.ts, crop.ts, voice.ts
                    a recording's cut and how it is exported, a crop kept beside
                    its original, a why said aloud (and the WAV it is kept as)
    gif.ts, mp4.ts, webm.ts
                    a small GIF encoder, and the MP4 and WebM containers that the
                    window's own encoder's frames are put in: nothing native
    front.ts        whether the app in front can be known here, and reading
                    what X11's tools print
    secret.ts       how a key is sealed in settings.json
    gitlog.ts       parsing `git log`
    update.ts       update rules and ghast:// links
    sync.ts         private sync: the archive as records, noticing and stamping a
                    change, folding in what arrives. syncstatus.ts is its few words
    rewards.ts      the profile's plain facts, weeks tended, keepsakes, the seasons'
                    letters, "a year ago today", and the line for a connection
    avatar.ts, keepsakeart.ts
                    a person's ghost, drawn from their handle, and the keepsakes'
                    small objects: data, so the app and the web page draw the same
  src/main/       Electron's main process: the only code with the computer's powers.
    main.ts         windows, menus, tray, and the table of what a window may ask for
    capture.ts      the gesture, the overlay, recording, page previews, imports
    island.ts       the small card at the top of the screen
    sources.ts      watched folders, the screenshot folder, git, Figma versions
    online.ts       the app's side of the service: the account, sharing
    sync.ts         private sync: pull, push, files up and down (rules in core/sync.ts)
    ai.ts           the optional model calls
    media.ts        a crop cut beside its original, a film's cut kept, an exported
                    film saved, a voice note kept (and written out, with a key that
                    listens)
    update.ts       electron-updater, behind the rules in core/update.ts
    platform.ts, clip.ts
                    what differs between macOS, Windows and Linux
    vault.ts        the system keychain, for the keys Ghast holds
  src/preload/    The one door between a window and the main process.
  src/renderer/   The windows (React 19): app.tsx is the shell, views/*.tsx.
  src/mcp/        The agent server.
  src/web/        Ghast in a browser: backend.ts answers the windows' calls from the
                  account over HTTP (what main.ts does on a computer), store.ts keeps
                  the archive in IndexedDB, gate.tsx is signing in, sw.js the worker.
  service/        The hosted service. Its own README explains it.
  test/           vitest unit tests; e2e.cjs, e2e-service.cjs and e2e-sync.cjs (two copies
                  of the app as two computers) drive the real app.
  scripts/        look.cjs (screenshots every view), release.cjs, icons.cjs
site/             The website: src/ is assembled into public/ by build.mjs.
```

`node build.mjs` bundles six things with esbuild into `ghast/dist`:
`main.js`, `preload.js`, `renderer.js` (with `index.html` and fonts),
`mcp.js`, `service-dev.js` (the service on Node, for local runs), and
`web/app/` (Ghast in a browser: one script and one stylesheet named for
their contents, the page, the manifest, the icons, the fonts and the worker).

## The data model

Everything a person makes is an **entry**: one moment in a project.
`src/core/types.ts` is the source of truth; this is the shape of it.

| Field | What it is |
|---|---|
| `id` | A UUID. |
| `kind` | `capture`, `decision`, `inspiration`, `note`, `snapshot`, `figma`, `text`, `recording`, `iteration`, `link`. |
| `project` | The project's name. Projects are identified by name. |
| `createdAt` | ISO-8601, no fractions. |
| `title`, `body` | What it is called, and its words if it has any. |
| `rationale` | **The why. Only ever written by the person.** |
| `alternatives` | What else was considered. |
| `link`, `sourcePath`, `codeRoot` + `snapshot` | The way back to the real thing: a Figma frame or page, a file, a commit. |
| `imageFile`, `mediaFile`, `frames` | File names inside `images/`. Never paths. |
| `crop` | A picture cut down: the rectangle in the original's pixels and the original's file name. `imageFile` is then the cut. |
| `trim` | Where a recording starts and ends, in seconds. The film is never cut. |
| `voice` | A why said aloud: a WAV's file name, its length, its loudness as bars, and, only if a key that listens is set, what the model heard (`heard`). Never written into `rationale`. |
| `width`, `height` | The picture's size, for layout and comparison. |
| `sourceApp`, `windowTitle`, `label` | Where it was captured. |
| `origin` | How it arrived: `gesture`, `manual`, `auto`, `screenshots`, `folder`, `git`, `figma-history`, `agent`, `import`. Only the first two cost the person anything. |
| `ai` | What a model saw in the picture, if a key is set: facts, never a reason. Kept apart from the person's words. |
| `via` | Kept from someone else's public room: `{ handle, slug, id }`. |
| `pivot`, `favorite`, `tags` | Marks the person made. |
| `neverShare` | The person said never share it: it is never given to an agent (by any tool, on this computer or from the account) and never put on a shared page, a handoff or a telling. It stays in the archive and the private copy. |
| `colours` | The colours the picture is made of, read by the window (`core/cover.ts`'s `extractColours`) and kept on the block, for the design memory's palette. Facts about the picture, like `ai`. |
| `direction` | The direction it was kept on (`core/directions.ts`): one of its project's `directions`. None is the project's own line. |
| `keptAt`, `commit` | When the why was first kept with it (a commit), and, for blocks kept together under one why, the commit they share. The why is still only ever `rationale`, the person's. |
| `closes`, `evidence` | On a decision: the direction it chose (`merged`) or let go (`abandoned`), and the blocks it stands on. |
| `example` | True on the blocks shipped with Ghast to look around in. They are shown, marked, and never counted as the person's own work: totals, throughlines and look-backs are built from `own(entries)`. |

Around entries:

- A **project** (`ProjectMeta`) has a name, an "about", and optional
  sources: a git repository, folders to follow, a Figma file. It may be
  kept on this computer only (`localOnly`), or shared as one page (`pub`). The two
  shipped with Ghast carry `example: true`. One request (`removeExamples`)
  takes out every shipped block and each example project left empty; an
  example project the person put work of their own in stays, as theirs.
- A project's **directions** (`directions`: id, name, when opened, `open`,
  `merged` or `abandoned`, when and by which decision block it was closed,
  and `from: 'git'` with its `branch` when it is one) and the one work
  goes on now (`direction`). Both travel with the project's record.
- A **theme board** per project (`ThemeBoard`) is how its map is arranged:
  groups of entry ids with a title, a note and a position.
- A **room** is a group that cuts across projects (brand guidelines,
  references, standing context for agents). Rooms are stored as the theme
  board under the key `@rooms`. A room that was shared also carries
  `pub: { slug, url, at, how? }`: public, or `how: 'link'` for an address
  nobody could guess.
- **Settings** hold the current project, the documenting mode, the
  shortcut, appearance, the optional keys and sign-in, and whether a
  private copy is kept in the account (`sync`). They also hold the
  keepsakes (firsts that happened, each kept once), the most weeks tended
  ever counted, and what one account chose to show on its public page.
  These three stay on the computer they were made on; they are not among
  the settings that travel. The design memory's edits (`memory`: pinned,
  struck out, reworded and written principles) do travel. Whether agents on
  this computer may use the agent server (`agents.local`) does not.

Derived things are never stored: threads (versions of one thing), chapters,
throughlines, related blocks and tellings are worked out from entries each
time, by `src/core`.

## Where everything is on disk

The archive is one folder, `Archive`, inside the app's data folder:

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/Ghast/Archive` |
| Windows | `%APPDATA%\Ghast\Archive` |
| Linux | `~/.config/Ghast/Archive` (or under `$XDG_CONFIG_HOME`) |

| File | Holds |
|---|---|
| `entries.json` | Every entry, as an array. Optional fields are added over time; an older archive opens as it is. |
| `images/` | Pictures, recordings and captured pages, named by time: `20261208-091500-ab3de.png`. |
| `projects.json` | The projects, in order, with their sources. |
| `themes.json` | Theme boards by project name, and the rooms under `@rooms`. |
| `settings.json` | Settings. The AI key, the Figma token and the service session token are sealed with the system keychain (`enc:` and base64, through Electron's `safeStorage`). Values an older version left as typed are sealed the first time they are read. Where there is no keychain (a Linux desktop with no keyring) they stay as typed, and Settings says so. |
| `agent-reads.json` | What agents read through the agent server here: when, which tool, which project, the ids of the blocks cited. Written by the agent server, shown on the Memory page, never sent. |
| `.seeded` | An empty marker: the two example projects were added once. Removing them does not bring them back. |

Writes replace a file in one move. The app watches `entries.json`, so a
note the agent server files appears without a restart.

Beside the archive folder, not in it, is `sync.json`: what this computer
last agreed with the account (see "Private sync"). A copied archive folder
does not bring it along, and deleting it only means the next sync compares
everything again.

Outside the archive, Ghast writes only where the person asked:

| What | Where |
|---|---|
| A handoff for an agent | `Documents/Ghast Handoff/<project>/` (`AGENTS.md`, `CLAUDE.md`, `CONTEXT.md`, `moments.json`, `captures/`) |
| A telling | `Documents/Ghast/<project>/<lens>/` |
| A room as a page to send | `Documents/Ghast Shared/<room>/` (`index.html`, `files/`) |
| A picture saved or dragged out | Wherever it was put |

Environment variables for development and tests: `GHAST_HOME` moves the data
folder, `GHAST_DOCS` moves the Documents folder, `GHAST_TEST=1` turns off the
tray, the global listeners, updates and the default service,
`GHAST_SERVICE` points the app at another copy of the service, and
`GHAST_SYNC_EVERY` (milliseconds, tests only) is how often sync looks.

## The app: window, door, main process

The windows are ordinary web pages with no Node and context isolation on.
`src/preload/preload.ts` gives them one object, `window.ghast`:

- `call(method, ...args)`: asks the main process for one of the handlers in
  the table in `wireIPC()` (`src/main/main.ts`). There is no other channel in.
- `on(channel, fn)`: listens to one of four named channels out (`state`,
  `route`, `island:state`, `recording:stop`).
- `pathOf(file)` and `dragOut(file)`: for files dropped in and dragged out.

The main process sends the whole state (`snapshot()`) to every window when
the archive or settings change; the windows keep no truth of their own.

Pictures reach a window through one custom scheme, `ghast-media:`

- `ghast-media://m/<file name>`: a file from `images/`, by name only. One
  that a block names but that is not on this computer yet is fetched from
  the account, checked against its hash, kept, and then served;
- `ghast-media://shot/<id>`: a frozen screen during a capture;
- `ghast-media://r/<sha-256>`: a public picture, fetched from the service by
  the main process, so a window itself never loads anything from the network.

There are three kinds of window: the main one, the island (a small
always-on-top card), and the capture overlay. All load the same
`index.html` with a different hash.

## The agent server

`dist/mcp.js` is started by the person's own agent (Claude Code, Cursor,
Codex) from a config the app shows under Tell → Agent context → Show setup.
It speaks MCP over stdin and stdout, one JSON-RPC message per line, opens no
port and has no dependencies. `GHAST_ARCHIVE` tells it where the archive is;
otherwise it uses the default folder above.

Nine tools: `list_projects`, `get_context`, `recent_captures`,
`search_captures`, `get_capture` (with the picture), `how_it_evolved`,
`list_rooms`, `get_room`, and one that writes, `add_note`. A note filed by
an agent is marked `origin: 'agent'`, and the tool's own description tells
the agent to record a why only if the person said it.

Nine more read the design memory (below): `get_design_memory`,
`get_principles`, `get_decisions`, `get_rejected`, `why_was`,
`check_against_memory`, for design version control `list_directions`
and `get_decision_log`, and `get_standards` (below).

Every tool, the nine and the nine, answers only while the person has
switched *Agents on this computer* on (`settings.agents.local`); until
then each call is refused, nothing is read and nothing is filed. Every
call, refused or not, is written to `agent-reads.json`. No tool, old or
new, gives a block marked never share.

It never talks to the network. What the agent then does with what it read
is between the person and their agent.

## Design memory

What Ghast has learned of a person's taste, for them to correct and for the
agents they allow to build in it (`src/core/memory.ts`). It is worked out
from the archive each time, never stored, and no model is involved: the
same blocks and edits always give the same memory.

- **Principles** come from rules (blocks in a guidelines room, or tagged
  principle or rule), from patterns in the whys (*too loud*, *X, not Y*,
  *never X*, *always X*), from words the reasons keep coming back to (three
  reasons or more, on two days or more), and from the person (written by
  them). Each says how Ghast came to it and cites its blocks: id, date,
  project, and the person's own words.
- **Decisions** (decisions and turning points, with what else was
  considered), **dead ends** (alternatives not chosen; blocks whose why
  says it was dropped, *too* something, a dead end), **themes**, **colour**
  (the `colours` of pictures kept with a word or a mark, merged with
  `core/cover.ts`), **type** named in the person's words, **references**.
- **The person's edits** (`MemoryEdits`, in settings as `memory`): pinned,
  struck out, put in their own words, written by them. Struck principles
  are never given to an agent. Blocks marked `neverShare` are left out
  before anything is worked out.
- **Checking a proposal** matches its words against each principle's
  subject and against what the person turned down, minding what the
  proposal itself refuses ("no spinners"). It says it is a word match.
- **Agents** read it through `src/core/memorytools.ts`: the eight tools, and
  `narrow`, which leaves only what a grant allows. The agent server on the
  computer and the service's `/api/memory` call the same code.
- **The Memory page** (`src/renderer/views/memory.tsx`) builds it in the
  window from the state it already has, on the desktop and on the web, and
  reads the colours of kept pictures that have none yet (`setColours`).
  *Connect an agent* writes the config for Claude Code, Cursor or any MCP
  client (`agentConfigs`) and shows what the agent will be given.

## Standards

A project, or the whole library, read as its own standards: a designer's
guidelines for one person (`src/core/standards.ts`). It is the design memory
laid out as a document, never anything new: the principles (each with the
captures it cites, small, and the reasons in the person's words), the
palette of kept pictures with where each colour was seen, the typefaces
named in the reasons, the decisions newest first, the dead ends, and one
line of how it was made (from how many captures, how many with a why, and
that no model wrote it, except principles a model suggested and the person
accepted). Empty and thin states say what to do next in one line.

- **Corrected as the memory is.** Pin, strike out, put in your words, add
  your own, never share: the same `MemoryEdits`, so the Memory page and the
  Standards view always agree.
- **One sheet** (`src/core/standardslook.ts`, the system's tokens only)
  draws it in the app (adopted as a constructed sheet, which a browser's
  Content-Security-Policy allows), on the published page and on the
  printable page.
- **What may leave** (`shareableStandards`): built for an agent's eyes, so
  nothing struck out, no suggestion not accepted, no block marked never
  share, nothing of a project kept on this computer only, never the
  examples. It is what is exported (`standardsOut`: Markdown, or one
  printable page with its pictures and faces beside it; downloaded in a
  browser), what `get_standards` and `/api/memory/standards` answer, and
  what is published.
- **Published through a room.** The first publish makes a room of kind
  guidelines marked `standards: <project>` (`*` for the library) holding the
  blocks the standards cite; sharing that room, from the view or from the
  room itself, works the standards out again and sends them with
  `what: 'standards'`. The service keeps the document as data it cleaned
  (`cleanStandards`, `rooms.standards`, migration 0009) and draws
  `service/src/standards.ts` at the room's address, or at its link. A room
  that publishes standards is never read back as rules by the memory.

## Design version control

The archive holds every moment; `src/core/directions.ts` gives it the shape
of a history that reads like version control, with the person's reasons as
the commit messages. Nothing here is stored that the archive did not already
hold except the directions and a few marks on blocks, and nothing is
written for the person.

- **A commit** is a capture kept with its why. The why is `rationale`, as
  ever; `keepWhy` adds `keptAt` the first time. Several blocks kept with one
  why (the selection's *Keep with one why*) share a `commit` id.
  `commitsOf` reads them back. The island and the block's page say *Kept
  with a reason*.
- **A direction** is a named branch of a project, opened from the line over
  its blocks or the Decisions page, and current until another is chosen.
  `placeOnDirection` puts every new block on the current direction
  (`Archive.add`, and the browser's backend); histories (git, Figma) say
  where their blocks go themselves.
- **Merged or abandoned, only with a reason.** `closeDirection` refuses
  without one, and otherwise makes a decision block (`closes`, `evidence`:
  the blocks chosen, or the direction's latest work), titled by Ghast
  (*Chose X*, *Dead end: X*) with the reason in the person's words. An
  abandoned direction is a dead end in the design memory (`how:
  'abandoned'`), and never one of its decisions.
- **The history of reasons** (`history`) is every why, decision, direction
  opened, chosen and let go, in order. `reasonsBetween` is Evolution's diff
  of reasons: what was kept after one point and up to another, on the lines
  that led to the later one. `compareDirections` sets two directions side
  by side: their blocks, latest pictures and reasons.
- **The decision log** (`decisionLog`, `logMarkdown`, `logHTML`) is every
  decision, merge and abandonment with its reason and evidence. The
  Decisions page shows it; `logOut` writes it to `Documents/Ghast/<project>/
  Decision log/` with its pictures (downloaded in a browser); the window
  draws it as one page for the export studio; Tell has a *Decision log*
  lens. Blocks marked never share are left out of everything that leaves.
- **Git and Figma.** `pullGit` reads branches named `direction/<name>` (or
  `directions/`, `dir/`): their own commits go on that direction, and a
  merge of one (`Merge branch 'direction/…'`) closes it as chosen, with the
  merge's message as its reason only when one was written. A Figma named
  version called `[name] label` or `direction/name: label` lands on that
  direction (`gitPlan`, `figmaVersion`).
- **Agents** get `list_directions` and `get_decision_log` among the memory
  tools, behind the same switch on a computer and the same tokens on the
  service.

## The verified process

As AI makes screens cheap, what a person chose and why is the scarce thing.
The service can say one honest thing about it: *this exact picture and why
were in this account by this time.* `src/core/attest.ts` is the rule;
`service/src/attest.ts` keeps the log; `src/core/process.ts` lays out a
project's trail.

- **The log.** When a block reaches the service (synced, or put on a shared
  page) and its content has not been seen in that account before, the
  service appends one line: the SHA-256 of `contentText` (block id, the
  picture's SHA-256, the why), when, and the hash of the line before. The
  line (`statementText`) is signed with the service's Ed25519 key
  (`ATTEST_KEY`, a Worker secret; a development key made and kept in the
  data folder by `dev.ts`). One line per content per account, so a why
  edited later is a new line, and the first one stays. Hashes and times
  only: no picture, no word. Blocks kept from someone else and shipped
  examples are not attested. It goes with the account.
- **What it proves**, and nothing more: those bytes and that why existed in
  that account by then, unchanged since. Not who made them, not that they
  are original, not that they were made then. The service could lie about
  the time it writes; it cannot change a line after signing it, and the
  chain (`verifyChain`) shows a line removed or moved to anyone holding the
  log (only its account: `GET /api/attest/log`).
- **The process.** A public project whose owner turns on *Show the process*
  (its sheet; `Shared.work`) is sent with each block's `blockProcessOf`
  (kind, direction, what it closed, evidence) and the project's directions
  (`projectProcessOf`). The service keeps them only for such a project.
  `trailOf` makes the trail: every block in order, directions opened where
  they were, the first capture and what shipped marked (`shippedOf`: the
  named block, else the evidence of the last direction chosen, else the
  latest picture on the project's own line). Each block's mark is the
  earliest line naming its picture and why, and its picture alone when that
  came first.
- **Where it is seen.** `/:handle/:slug/process` (the page), `/embed` (the
  only page that may be framed), `/badge.svg`, `/og.png` (drawn by
  `service/src/og.ts` without an image library), Work on `/:handle` and in
  People (`views/process.tsx`), and `/verify` and `/verify/<line>`, with the
  script `scripts/verify-ghast.mjs` served byte for byte at
  `/verify/ghast-verify.mjs`.
- **Never shown:** a line whose picture and why are on no public process
  page. A block marked never share is never sent, so its line never is.

## Ghast for teams

The only paid layer, in free preview (`src/core/plans.ts`: two plans, no
payment provider, `BILLING.checkout` is false). Rules in
`src/core/teams.ts` and `src/core/oidc.ts`; the service side in
`service/src/teams.ts` (migration `0008_teams`); the app in
`src/renderer/views/team.tsx`.

- **A share is a grant, not a copy.** `team_shares` names one project (by
  name), room (by id) or direction (project and direction id) in its
  owner's private copy. Each read of the space or memory loads the owners'
  `sync_records` and narrows them with `recordsFor`: never a block marked
  never share, never an example, never settings (only the struck principles
  are taken, so the team never gives one anyone struck). Withdrawing,
  leaving, being removed or becoming a guest deletes the grant. Nothing is
  copied, so nothing lingers.
- **The team's memory** is `teamSource`: every share's records through
  `fromRecords`, projects renamed `handle/Project`, a block once however
  many shares hold it, and a map of whose each block is. The same
  `memoryFor`, `callMemoryTool` and Markdown as a person's memory.
- **Who may.** `can(role, action)` and `mayManage`; a team answers 404 to
  anyone not in it. A guest's shares are `team_guest_shares`.
- **Agents.** A `gorg_` token (`team_tokens`) is accepted by
  `/api/memory/…`: `service/src/memory.ts` asks `teams.reader` for a
  `Reader` (where its memory comes from, where its reads are written), so
  the same addresses and MCP answer from the team's memory. Reads go to
  `team_reads` with the handles cited; admin actions to `team_events`; both
  pruned by the team's `retention_days`.
- **Pictures** in the space come from the sharer's private copy through
  `/api/teams/:id/files/:hash`, only when a share the asker may see holds
  that hash; the desktop app fetches them with its session through
  `ghast-media://t/…`, a browser with its cookie.
- **The app's door.** One bridge method, `teamCall(method, path, body)`,
  in `main.ts` and `web/backend.ts`, sends only paths `teamPathOK` accepts.
- **Single sign-on.** OIDC authorization code with PKCE, no client secret;
  the ID token checked with WebCrypto (`verifyIdToken`). It links the
  account to the provider's subject for that team; a team that requires it
  keeps everyone but its owner out of its space until a link younger than
  thirty days exists. SAML is an interface only (`SAMLConfig`), refused
  with 501.

## The service

One fetch handler with no dependencies (`service/src/app.ts`). On Cloudflare
it runs as a Worker with a D1 database and R2 or KV for pictures
(`service/src/worker.ts`); on Node it runs on SQLite and a folder
(`service/src/local.ts`, `dev.ts`) for development and tests.

| Table | Holds |
|---|---|
| `users` | handle, email, name, bio, where from, a link, password hash, when the address was confirmed, suspension; and, only while their owner shows them, the archive's plain facts and the keepsakes, as JSON |
| `sessions` | SHA-256 of a session token, whose it is, when it ends |
| `rooms` | one public room: owner, slug, title, note, dates, takedown |
| `blocks` | a room's blocks in order: title, why, kind, body, link, project, date, picture hash, size, and `via_*` when it was kept from someone else |
| `files` | one row per stored picture: SHA-256, who uploaded it first, type, size, whether it is blocked |
| `follows` | who follows whom |
| `connections` | that someone put a block kept from you into a public room of theirs, with their words on it if any, and whether you have been shown it yet (it is shown once) |
| `email_tokens` | SHA-256 of one-time links for confirming an address or resetting a password |
| `reports` | reports of rooms |
| `rate_limits` | counters for the abuse limits, keyed by a hash |
| `gone` | addresses of rooms that were unpublished, so their page says 410 |
| `sync_records` | the private archive: one row per block, project, board, room or settings, per account, with the revision it last changed in |
| `sync_state` | each account's revision counter |
| `memory_tokens` | a memory token: its owner, name, the projects it may read (or `*`), when it was made, when it ends, whether it was revoked, when it was last used, and the SHA-256 of the token |
| `memory_reads` | what an agent read with a token: when, which token, what it asked, which project, the ids of the blocks cited, and whether it was refused |
| `sync_blobs`, `sync_parts` | the private archive's files, by SHA-256 and account, and which 8 MB parts of each have arrived |
| `attest_log` | the process record: per account, append-only, one signed line per picture and why the first time it arrived (content hash, time, previous line's hash, signature). Hashes and times only. `blocks.content`/`picture` find a published block's line; `rooms.work`/`process` and `blocks.process` hold a project's process only while its owner shows it |

Published pictures are stored once under the SHA-256 of their bytes. A
private file is stored per account, in parts named for the account, the
hash and the part, and is never in the published store.

The API is under `/api`; `/api/sync/…` is the private archive and answers
only the session it belongs to. `/api/memory/…` is the design memory: its
tokens and the record of reads answer only the session, and its reads
answer only a memory token (`service/src/memory.ts`). Everything else is the public face: `/`
(explore), `/:handle`, `/:handle/:slug`, `/:handle/:slug/:block`, feeds, a
sitemap, `/s/:link` (a room or project shared by link), and three small
pages with a purpose (`/verify`, `/reset`, `/report/...`). Pages
are plain HTML with inline styles and no scripts. `service/README.md` has
the endpoints, settings, moderation and migrations.

The app's side is `src/main/online.ts`. Sharing a room or project is: hash
its pictures, ask which hashes the service lacks, upload those, then send
it as one JSON document, public or by link. Making it private deletes it.

## Private sync

When someone is signed in with the private copy on, `src/main/sync.ts`
keeps the whole archive in their account. The rules are in
`src/core/sync.ts`; the threat model is in [../SECURITY.md](../SECURITY.md).

- **Records.** Each block, project, theme board and room, and the settings
  that travel, is one small record: `{ kind, id, project, fields, stamps }`.
  Every field carries the stamp it was last written with: a clock reading
  that only goes up, then a random name for the computer.
- **Later stamp wins, field by field**, in the app and on the service by
  the same rule, so the order things arrive in never matters and sending
  twice changes nothing. A delete is a field (`_gone`); a deleted record is
  a tombstone that holds nothing else.
- **Noticing a change.** `sync.json` remembers a short hash of every field
  as last agreed. Whatever no longer hashes the same was changed here and
  gets a new stamp; whatever is no longer here was deleted. Nothing else in
  the app has to tell sync anything, so a note the agent server filed
  travels too.
- **A cycle**: stamp what changed here; pull everything after the cursor
  and fold it in; upload the files the service lacks, in 8 MB parts,
  picking up where a broken upload stopped; push the changed records, at
  most a hundred at a time; delete from the service the files nothing names
  any more. It runs at start, when the window is come back to, every
  minute, and a moment after anything changes.
- **The service** gives each push one revision number per account, in the
  same transaction as its writes. `GET /api/sync/pull?since=` returns what
  changed after a cursor, in order. Two pushes that meet on one record both
  land: a write names the revision it read, and the loser merges again.
- **Files** are fetched when first looked at, and the smaller ones (up to
  25 MB) in the background, two at a time. Each is checked against its
  hash before it is kept.
- **Offline** is not an error. Changes wait in `sync.json`; the menu says
  *Offline, will catch up*.
- **Kept on this computer only.** A project with `localOnly` is left out
  of every record: its blocks, its board, itself, and its blocks' places in
  rooms. Switching it on for a project that was synced sends tombstones,
  which removes it from the account and from every other computer.
- **Never sent**: keys, the session, the shortcut, the current project,
  repositories and followed folders (places on one computer), and the
  examples every copy already has.

## Ghast in a browser

The windows in `src/renderer` don't know what is behind `window.ghast`. In
the browser build, `src/web/install.ts` puts `src/web/backend.ts` there
before anything else runs, and it answers the same calls:

- **The archive is the account's private copy.** On sign-in the browser
  pulls every record, folds it in with the rules in `src/core/sync.ts`, and
  keeps the result in IndexedDB (`src/web/store.ts`), so the next visit
  opens at once, before the service has answered. What is changed here is
  stamped and pushed by the same rules as on a computer; a dropped
  connection only changes the line in the menu to *Offline, will catch up*.
- **Files.** Pictures added in the browser are kept in IndexedDB and sent
  in 8 MB parts, as on a computer. Everything else is drawn from
  `/api/sync/file/:hash`, which answers only this account's session and
  says what a file is from its bytes.
- **What needs a computer** (capturing the screen, recording, a repository,
  a followed folder, Figma versions, the island, a handoff folder,
  cropping, exporting a film, saying a why aloud) is not offered. A film's
  cut can be changed, and a voice note played, in the browser too. The windows check `onWeb` (`src/renderer/api.ts`) and say one
  sentence with a link to the download page in its place (`OnComputer`); a
  call that slips through answers `That needs Ghast on a computer.`
- **Adding** works by the add menu (a note, a link, files chosen), dropping
  files on the window, and pasting a picture, words or an address anywhere
  outside a field.
- **The session is a cookie**, `__Host-ghast`: HttpOnly, Secure,
  SameSite=Strict, so no script in the page can read it and no other site
  can send it. `service/src/web.ts` turns it back into the bearer token the
  rest of the service reads. Every request that changes something must also
  carry `x-ghast-csrf`, a value derived from the session that only the
  app's own page is told, and come from this site as far as the browser
  says. The desktop app keeps its bearer token; a request that carries one
  is never looked at for a cookie.
- **Signing out** ends the session on the service, drops the cookie, and
  answers with `Clear-Site-Data: "cache", "storage"`; the page also deletes
  its database and its caches itself. The worker (`sw.js`) only ever keeps
  the app's own files, never anything from `/api` or `/files`.
- **On a phone** the dock is a labelled pill floating over the bottom of the work, with the add button as its own circle beside it, the block page is
  one column (the thing, then its words), and the map pans and zooms by
  touch. `src/web/web.css` holds everything that differs.
- **The public pages stay script-free.** Someone signed in on the web sees
  the same page with an *Open in Ghast* link and two plain forms, Follow
  and Keep, posting to `/web/follow` and `/web/keep` with the same second
  value as a hidden field. Keep puts a copy into the reader's own private
  archive, where every app they are signed in on picks it up.

## Ghast on Android

`android/` at the top of the repository is a Capacitor shell (see its README). It opens the web app from the service
(`/app`), not a copy inside the app, because the session is the `__Host-ghast` cookie: HttpOnly, SameSite=Strict and
bound to the service's own host, so only a page served from that host can be signed in. The service worker keeps the
page for opening with no connection; the very first open with none shows a page of the app's own.

Beside the page the shell puts one door, `window.Capacitor.Plugins.Ghast` (`GhastPlugin.java`), which
`src/web/shell.ts` reads and `src/web/phone.tsx` uses:

- **The share target.** A picture, several pictures, a link or words shared from any app are copied into the app's own
  files (`Inbox.java`) at once, since a shared address is only readable for a moment. The page shows the share sheet
  (what was shared, "Why?", the project, last used first, Save) and keeps them with `keepShared` in `backend.ts`, which
  writes the archive down before the phone lets go of its copy. Sync sends them as anything else. Signed out, the sheet
  still opens; what is saved waits on the phone with its why and goes in at sign-in.
- **The add button** also offers the phone's camera app and its photo picker; neither needs a permission. What comes
  back opens the same sheet.
- **The phone's own parts:** a light haptic on save, the back gesture (closes what is open, then back to the library,
  then back to the phone), the launch screen until the page is drawn, and the bars in the page's colour.

Nothing new leaves the phone: the page talks to the service exactly as it does in a browser.

## What leaves the computer, and when

Nothing, until one of these. Each row is a decision the person makes.

| When | What is sent | To |
|---|---|---|
| Never, without an account | Nothing. A fresh install with no keys and no account makes no requests about the person's work. | |
| A release build is running and "Look for new versions" is on (the default) | A request for the newest release. Nothing about the person or the archive. | GitHub |
| A link is captured | The page at that link is loaded once, out of sight, to keep a picture and its title. | That website |
| An AI key is set (Settings) | Each new capture's picture, with the app and window it came from, to get one factual line about it. For Ask: the question and one line per capture (date, kind, title, why). | Anthropic or Google, with the person's own key |
| A Gemini key is set, and a why is said aloud on the island | That voice note's sound, to be written out. With a Claude key nothing is sent: Claude doesn't take sound, so the note stays a voice. | Google, with the person's own key |
| A Figma token and file are set for a project | The token and the file's id, to read its named versions and their thumbnails. | Figma |
| People is opened, or a `ghast://` link is followed | Requests to read public rooms. No account needed, nothing about the archive. | The service |
| Signing up or in | Handle, email, password, display name. | The service |
| Ghast is used in a browser | The same as signing in with *Private copy* on, from that browser; and a copy of the archive is kept in that browser until it signs out. | The service |
| Signed in, with *Private copy* on (signing in turns it on, and says so first; Settings turns it off) | The archive: every block with its words, why, link, dates and where it was captured; projects, theme boards, rooms; pictures, recordings, voice notes and the original behind a crop, up to 200 MB each; the settings that travel. Not keys, not repositories or followed folders, not the examples, and nothing of a project kept on this computer only. | The service, where only that account's session can read it |
| A room or project is shared, or updated | Its blocks: title, the why, kind, words, link, project name, date, and the pictures. Blocks kept from someone else go without the person's own why, link or project; blocks of a project kept on this computer only are left out. | The service, then anyone with the link, or anyone |
| A project's or the library's standards are published, or updated | The standards as one document (principles in the person's words, colours, typefaces named, decisions, dead ends, each citing its blocks) and the blocks it cites, as for a room. Never what was struck out, a suggestion not accepted, a block marked never share, a project kept on this computer only, or the examples. | The service, then anyone with the link, or anyone |
| Follow, keep, report | Who is followed; the report. Keeping a block downloads it. | The service |
| Your profile is saved | Name, the line in your own words, where you are from, a link. Nothing of the archive. | The service, then anyone |
| *Show the plain facts of your archive* is switched on (Edit profile; off until chosen, per account) | Four figures: blocks kept, whys written, rooms open, the date of the first block. Sent again when they change and your page is opened or a room is published. | The service, then anyone |
| *Show your keepsakes* is switched on (the same) | For each keepsake: which it is, its date and the title of the block it came from. Not the block, its id or its project. | The service, then anyone |
| A block kept from someone else is in a room made public | As above; and what you wrote as its why goes, once, to the person the block came from. It is on no page. | The service, then that one person |
| An account is looked after (Settings, or "Forgot your password?") | The email address for a reset link; the old and new password; a request to confirm the address, sign out everywhere or delete the account. Nothing from the archive. | The service |
| A project's directions and decisions, signed in with *Private copy* on | They are part of the archive: the project's record carries its directions, and each block its direction, commit and what it closed. Nothing more than the row above. | The service, where only that account's session can read it |
| The decision log is saved or opened as a page | Nothing: it is written into Documents (or downloaded, in a browser). | |
| A memory token is made (the Memory page or Settings, signed in), and an agent reads with it | Making one: its name, the projects and how long it lasts. Reading: nothing more leaves the computer; the service works the memory out from the private copy and gives it to whoever holds the token, then writes down what was read. | The service, then the agent holding the token |
| Hand off with "Open in Claude" | The prompt and the handoff folder's path, as a `claude://` link. | The Claude app on the same computer |

Things that never leave: anything at all without an account; with one,
the keys, a project kept on this computer only, and anything an agent reads
through the agent server (that goes to the agent over a local pipe, and
from there wherever the agent sends it). An agent on this computer reads
the design memory only once the person switches that on. The private copy is private, not
secret from whoever runs the service: it is not end-to-end encrypted.

What the service keeps about a visitor: one log line per request with the
path, status, time, and a short hash of the caller's address; and counters
for the abuse limits keyed by the same kind of hash.

## Releases and updates

`scripts/release.cjs` packages with electron-builder: dmg and zip for both
Mac architectures, an NSIS installer for Windows, an AppImage and a .deb.
`.github/workflows/ghast-release.yml` runs it for a version tag and drafts a
GitHub release; a person publishes it. `docs/RELEASING.md` is the guide.

The app looks for updates only in a build that workflow stamped, and
replaces itself only when the build was signed. Otherwise it says a newer
version exists and links to it.

## Where to read next

- `docs/BRAND.md`: the design language and how the interface is arranged.
- `service/README.md`: the service in detail.
- `docs/RELEASING.md`: making a release, and every secret it can use.
- `../../SECURITY.md`: trust boundaries and what is knowingly left open.
- `../SECURITY.md`: the threat model for private sync and sharing.
