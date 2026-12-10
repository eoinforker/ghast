# Ghast, for developers

The desktop app: Electron, TypeScript, React 19. The archive is a folder of
plain files on the person's computer; there is no server the app needs.
With an account, a private copy of it is kept on the service, so it is on
every computer they sign in on, and a room or project can be shared from it.

What Ghast is and does is in the [top-level README](../README.md). How it
fits together, the data model, where everything is on disk and what leaves
the computer is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The look
and the arrangement of the interface is in [docs/BRAND.md](docs/BRAND.md):
read it before changing anything visible.

| | |
|---|---|
| ![A project (Light)](docs/project.png) | ![Dark](docs/dark.png) |
| ![Dusk](docs/dusk.png) | ![Dawn](docs/dawn.png) |
| ![The library](docs/home.png) | ![A block](docs/block.png) |
| ![Standards](docs/standards.png) | ![A project's timeline](docs/timeline.png) |
| ![Personal garden](docs/garden.png) | ![Settings](docs/settings.png) |
| ![Onboarding](docs/onboarding-you.png) | ![What do you make](docs/onboarding-make.png) |
| ![The palette](docs/palette.png) | ![Web gate with live themes](docs/signin.png) |
| ![Phone (Dark)](docs/phone-dark.png) | ![Phone add sheet](docs/phone-add.png) |

The screenshots live in `docs/` across Light, Dark, Dusk, and Dawn at desktop (1440×900) and phone (390×844) viewports.

## Run it

Needs Node 22 or later.

```bash
npm install
npm start              # build, then open the app
npm run typecheck      # tsc --noEmit
npm test               # unit tests (vitest)
npm run e2e            # the real app, end to end
npm run e2e:service    # the app against a local copy of the service
npm run e2e:sync       # two copies of the app as two computers, syncing through it
npm run e2e:rewards    # the profile, keepsakes, seasons and a connection said once
npm run e2e:web        # Ghast in a browser, a phone, a public page, and the desktop on one account
npm run e2e:memory     # design memory: edits, the agent server, a token, the API and MCP, revoked
npm run e2e:directions # version control: two directions, one let go, one chosen, the log and the diff of reasons
npm run e2e:process    # the verified process: marks written as blocks sync, the public pages, one mark checked by the script
npm run e2e:teams      # Ghast for teams with three accounts: invite, share, the team's memory, a guest, someone removed
npm run e2e:standards  # a project as its standards: corrected, exported, read by an agent, published, on a phone
npm run look           # screenshots of every view into shots/
npm run look:web       # the same for the browser (node scripts/look-web.cjs <dir> 390x844 dark)
node scripts/audit.cjs # names, reach and contrast, on every surface (add: dark, 1024x700)
npm run service        # the service on http://localhost:8787
npm run dist           # installers for the system you are on, unsigned
```

The end-to-end runs, `look` and `audit` need a display. On Linux without
one: `node build.mjs && xvfb-run -a node test/e2e.cjs`. `look` and `audit`
resize the real window, so give xvfb a screen larger than the window:
`xvfb-run -a -s "-screen 0 2000x1400x24" node scripts/look.cjs shots 1920x1200 dark`.
`e2e:service` also covers the account's upkeep (password, deleting, a report) and
what a window may not ask main for. There are four more runs with no npm script: `test/e2e-grid.cjs` (selection,
carrying, undo, a 5,000-entry archive), `test/e2e-studio.cjs` (the
export studio), `test/e2e-media.cjs` (trimming, film export, cropping, a spoken
why, the map's undo and steering) and `test/e2e-gaps.cjs` (examples, the app's own menus, the
dock, sealed keys, and what Linux can and can't do; with `xprop`,
`xdotool` and `xterm` installed it also runs the X11 tracker for real).

`node build.mjs` bundles everything into `dist/` with esbuild; there is no
watch mode. Change, `npm start`, look.

### Environment variables

| | |
|---|---|
| `GHAST_HOME` | Use this folder for the app's data instead of the real one. Always set it when experimenting, so your own archive is left alone. |
| `GHAST_DOCS` | Where handoffs, tellings and shared rooms are written, instead of Documents. |
| `GHAST_TEST=1` | No tray, no global key listener, no updates and no default service. The end-to-end tests run this way. |
| `GHAST_SERVICE` | The service to talk to, e.g. `http://localhost:8787`. |
| `GHAST_SYNC_EVERY` | With `GHAST_TEST`: how often private sync looks, in milliseconds (a minute otherwise). |
| `GHAST_ARCHIVE` | For the agent server: which archive to read. |
| `GHAST_AS`, `GHAST_FRONT`, `GHAST_VAULT`, `GHAST_FAKE_AI`, `GHAST_FAKE_HEARD`, `GHAST_SAVE_TO`, `GHAST_BACKDROP` | Test seams, honoured only with `GHAST_TEST`: pretend to be another system with no permissions, pretend the app in front can't be known (`wayland`, `tools` or `desktop`), stand in for a keychain on a machine that has none (`test`), stand in for a model's reply and for what a model heard in a voice note, and where Save and the backdrop chooser go instead of a dialog. |

## Layout

```
src/core        Pure logic, no Electron. The archive, what a capture is, when to
                capture and when to stay quiet, threads and chapters, tellings,
                rooms, Ask, selection and undo, update and link rules.
src/main        Electron's main process: capture, the island, sources (folders,
                git, Figma), the service client, updates, and main.ts, which
                holds the table of everything a window may ask for.
src/preload     The one door between a window and the main process.
src/renderer    The windows. app.tsx is the shell, views/*.tsx the views,
                parts.tsx shared pieces, ghost.tsx the ghost. styles.css is
                layout; ghast.css is the skin; chrome.css is the window's
                edge and what the keyboard is owed.
src/mcp         The server agents use to read the archive (MCP over stdio).
src/web         Ghast in a browser: the same windows with backend.ts behind them in
                place of Electron, the sign-in page, the manifest and the worker.
service         The hosted service. See service/README.md.
test            *.test.ts are vitest; e2e*.cjs drive the real app with Playwright.
scripts         look.cjs, look-web.cjs, audit.cjs, big.cjs, release.cjs, icons.cjs;
                verify-ghast.mjs (checks a "verified by Ghast" mark, served by the
                service as it is), verify-script.cjs (copies it into the service),
                attest-key.mjs (makes the service's signing key).
docs            BRAND.md, ARCHITECTURE.md, RELEASING.md and the screenshots.
```

## How to work in it

- **Logic goes in `src/core` and gets a unit test.** Core never imports
  Electron, touches the network, or reads the clock unless it is handed one.
  That is what keeps it testable; `src/main` is the thin part that has the
  computer's powers.
- **A window asks, the main process does.** To give the interface something
  new, add a handler to the table in `wireIPC()` in `src/main/main.ts` and
  call it with `call('name', …)` from `src/renderer/api.ts`. Treat every
  argument as something to check: names of pictures go through
  `archive.mediaPath`, which only ever looks inside the archive.
- **The window keeps no truth.** State is sent whole from the main process
  whenever the archive or settings change.
- **If you change something visible, look at it.** `npm run look`, then open
  the pictures, in light and dark. `docs/BRAND.md` is the bar.
- **Style.** Dense TypeScript, short comments that say why rather than what.
  No new dependencies without a good reason: the app has three at runtime.

### Rules that are not up for negotiation

1. **Local-first, private by default.** The archive on the computer is the
   archive: everything works with no account and no connection. Nothing
   leaves the computer until the person signs in. Then a private copy is
   kept in their account, readable only with their session, and nothing in
   it is seen by anyone else unless they share it. A project can be kept on
   one computer only. If a change adds a network request, it goes in the
   table in ARCHITECTURE.md and needs a reason to exist; if it touches the
   private copy, it goes in [SECURITY.md](SECURITY.md) too.
2. **Ghast never writes the why.** `rationale` is only ever set from what
   the person typed. A model's description goes in `ai`, apart from it.
3. **No streaks, scores or guilt.**
4. **Captures keep square corners in grids**, and are never restyled.

## Tests

| | |
|---|---|
| `test/core.test.ts` | The archive and the logic in `src/core`: detection, quiet mode, threads, tellings, rooms. |
| `test/interaction.test.ts`, `test/ask.test.ts` | The rules behind the interface (selection, undo, zoom) and Ask. |
| `test/service.test.ts` | The whole service, on SQLite in memory, including a section that attacks it. |
| `test/sync.test.ts` | The private archive and sharing by link on the service: records, files in parts, the quota, and every way in without the token. |
| `test/sync-core.test.ts` | The rules of sync between two pretend computers and the real service handler: edits both ways, deletes, offline, a project that never leaves, and what arrives read as data. |
| `test/frame.test.ts`, `test/places.test.ts`, `test/polish.test.ts`, `test/hostile.test.ts` | The export studio's arithmetic; the map's offers, notes and overview and what a room is for; shortcuts, Tab in a sheet and the colours' contrast; the app handled roughly (see BRAND.md). |
| `test/release.test.ts` | Packaging and signing decisions, changelog notes, update rules. |
| `test/gaps.test.ts` | Examples never counted as the person's work, throughlines without filler, the app in front on Linux, sealed keys, one matcher for the palette and search, a flat icon. |
| `test/security.test.ts` | What pages written to disk do with text from elsewhere, `ghast://` links, the agent server's limits, and the workflows' handling of secrets. |
| `test/e2e.cjs`, `test/e2e-service.cjs`, `test/e2e-grid.cjs`, `test/e2e-studio.cjs`, `test/e2e-gaps.cjs` | The built app, driven like a person would. |
| `test/site.test.ts` | The website in `site/`: its brand rules, honest downloads, and that no page scrolls sideways (where a Chromium is to hand). |
| `test/media.test.ts` | The GIF encoder (read back by a decoder written apart from it), the MP4 and WebM containers, trimming, cropping, a voice kept as WAV, steering the map, and redo. |
| `test/e2e-media.cjs` | A recording cut by keys and by pointer and exported as GIF, WebM and MP4 (each read back), a picture cropped, changed, taken off and put back, a why said on the island through a pretend microphone, and the map undone, redone, deleted from and steered. |
| `test/rewards.test.ts` | The gentle rewards as rules: a handle's ghost, keepsakes that exist only once they happen, weeks tended that never go down, a year ago today, the seasons' letters. |
| `test/profile.test.ts` | The profile on the service: what is shown only when chosen, the page for `/:handle`, what was kept, and a connection said once. |
| `test/e2e-rewards.cjs` | The same in the built app against a local service: a page with no account, the shelf, a letter exported through the studio, the profile on the web, two people. |
| `test/web.test.ts` | The service's side of Ghast in a browser: the cookie session and its second value, the app at `/app` and its policy, Follow and Keep from a public page, a private file as a browser asks for it. |
| `test/e2e-web.cjs` | Ghast in Chromium against a local service: sign up, add by note, link, upload, drop and paste, a why, a room made public, the connection lost and found, sign out and in, the desktop app on the same account, Follow and Keep from a public page, and the same archive on a phone. |
| `test/memory.test.ts` | Design memory as rules: what is learned from the example project and that every claim cites its blocks, the person's edits, never share, checking a proposal, the agent tools, the config to connect an agent, records read as data, and the agent server refusing until allowed. |
| `test/memory-service.test.ts` | The memory API on the service: tokens, reads, MCP over HTTP, the record of reads, and a section that attacks it (no token, a session, wrong scope, revoked, expired, a new password, another account, never share and struck principles, limits). |
| `test/standards.test.ts` | Standards as rules: built from the memory with every claim citing its blocks, the person's edits, what is said when thin or empty, what may leave (never share, struck out, a project kept on this computer only, the examples), the room it is published through and never read back as rules, the document as the service keeps it (attacked), Markdown, the printable page, the sheet held to the system, and `get_standards`. |
| `test/standards-service.test.ts` | A standards room page on the service: kept as data it cleaned, drawn as the standards page with each citation opening its block, by link, a hostile document, and migration 0009. |
| `test/e2e-standards.cjs` | The example project as its standards: every section, a principle reworded, one pinned, one struck, one written, a capture marked never share, the same on the Memory page, exported, read with `get_standards`, the library's standards, published through the account and read in a browser at a desk and on a phone, light and dark, then made private. |
| `test/e2e-memory.cjs` | The example project kept as the person's own: its memory built and corrected on the Memory page, the agent server refused then allowed, a token made, the memory read through the HTTP API and MCP over HTTP, the reads shown, the token revoked and refused, and the page in a browser on a phone. |
| `test/directions.test.ts` | Design version control as rules: a why kept as a commit and several under one, directions opened, switched, merged and abandoned only with a reason, the history and the diff of reasons, the decision log and its pages (escaped), git branches and Figma versions on their directions, an abandoned direction as a dead end in the memory, the two agent tools and what they never give, and directions travelling between two computers with a tampered record read as data. |
| `test/e2e-directions.cjs` | A project worked in two directions in the built app: captures on each, a why kept on a block's page and on the island, two kept under one why, one let go and one chosen with reasons, the decision log read and exported (Markdown, a page, the studio, Tell), the two compared and the reasons between two versions, a real git branch named for a direction, the agent server's two tools, and the same log on a phone, carried by the private copy. |
| `test/attest.test.ts` | The verified process record as rules: a block's content hash, a signed line, a chained log, and what breaks them (a tampered hash, time or content, a forged signature, another key, a log reordered, cut or mixed); a project's trail from first capture to what shipped, and its process read as data. |
| `test/process-service.test.ts` | The process record on the service: lines written as blocks sync and are shared, once and chained; a project's process shown only when chosen; Work; the page, card, badge, link picture and `/verify`; the script served as it is here; and a section that attacks it (private blocks, lines of what isn't public, a line tampered with in the database, a reordered log, escaping, a process kept only for a public project). |
| `test/e2e-process.cjs` | The built app against a local service: the private copy attested as it arrives, a project made public and its process shown from its sheet, Work in People and the process with its marks, the page, card (framed by another site), badge and link picture light and dark at 1360 and 390, one mark checked by the published script with the key pinned and by hand, a backdated copy refused, a never-share block on no page, and the process turned off. |
| `test/teams.test.ts` | Ghast for teams as rules: roles and who may give which, invitations, what a project, room or direction share lets a team see (never never-share or examples), the team's memory merged under each person's handle, the app's one door to team addresses, plans said honestly, and OIDC ID tokens checked (RS256 and ES256) against every way one can be wrong. |
| `test/teams-service.test.ts` | Teams on the service: making one in the free preview, invitations by link and email, shares read from the sharer's private copy, the space, pictures and memory, team tokens on the memory API, the record of reads, retention, handing on, single sign-on against a stand-in identity provider, and a section that attacks it (another member's private archive, a removed member, a guest past their shares, tokens out of scope or of another team, a stranger's guesses, deleted accounts). |
| `test/e2e-teams.cjs` | Three accounts: a team made from the dock, an invitation by link opened in a browser, a project shared from its sheet, the space and the team's memory showing it, a guest who sees only Margin, a team token read by an agent and written down, a member removed and refused everywhere at once, and the team on a phone, light and dark. |
| `test/e2e-sync.cjs` | Two copies of the built app as two computers on one account, then the service's database and files searched for anything that should not be there. |
| `test/rebuild.test.ts` | Optional-why saving, project descriptions counting as whys and feeding Standards, folder import into subfolder projects, rich click-to-play link embeds, and restrained custom themes with WCAG AA contrast guarantees. |

CI (`.github/workflows/ghast.yml`) runs the type check, the unit tests and
every end-to-end run on every push, then builds unsigned installers for the
three systems as artifacts. `audit.cjs` and `look.cjs` are run by hand.

## For agents

Tell → Agent context → *Show setup*, or *Connect an agent* on the Memory
page, gives the config to paste into Claude Code, Cursor or any MCP client.
The server is `dist/mcp.js`, run with Electron's own Node. Tools:
`list_projects`, `get_context`, `recent_captures`, `search_captures`,
`get_capture`, `how_it_evolved`, `list_rooms`, `get_room` and `add_note`;
and the design memory, `get_design_memory`, `get_principles`,
`get_decisions`, `get_rejected`, `why_was` and `check_against_memory`,
for version control `list_directions` and `get_decision_log`, and
`get_standards`, the standards page as one document.
Every one of them, old and new, answers only while *Agents on this
computer* is switched on (the Memory page, or Settings, Agents), and every
call, refused or not, is written down. No tool gives a block marked never
share.

**Design version control** (`src/core/directions.ts`): a capture kept with
its why is a commit (several can be kept under one why), a direction is a
named branch of a project, chosen or let go only with a reason, and every
decision, merge and abandonment is in the project's decision log, the
*Decisions* page. A git branch named `direction/<name>` is a direction; a
Figma version named `[name] label` lands on one. See ARCHITECTURE.md,
"Design version control".

**Design memory** (`src/core/memory.ts`) is what Ghast has learned of the
person's taste: principles, decisions, dead ends, colour, type and
references, worked out from their own blocks with no model, every claim
citing the blocks it came from. The Memory page shows it, per project or
for everything, to pin, strike out, reword or add to. A cloud agent reads
it from the account with a memory token (`/api/memory`, or MCP over HTTP
at `/api/memory/mcp`): see `service/README.md`, "Design memory".

**Standards** (`src/core/standards.ts`) are a project, or the whole
library, read as its own guidelines: the principles, the palette and type
in use, the decisions and the dead ends, from the same memory and corrected
the same way, every line citing its captures. A *Standards* tab beside
Decisions, and one in the library. It is copied or saved as Markdown,
opened as a printable page, and published as a room page through the
account (public or by link), the same look, never with what was struck out
or marked never share. See ARCHITECTURE.md, "Standards".

To try it by hand:

```bash
node build.mjs
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | GHAST_ARCHIVE=/path/to/Archive node dist/mcp.js
```

## AI is optional

Everything works with no key. With your own Anthropic or Gemini key
(Settings), Ghast adds a one-line description of what it sees in a capture,
to make search better, and can help plan an Ask. It never writes a reason.
The key is kept sealed by the system's keychain, like the Figma token and
the sign-in, and a window is only ever told that one is held.

## Permissions, and what each system can do

- **Mac:** Screen Recording (to capture), Accessibility (to notice the
  double tap and press copy), Automation (to read a browser's address).
- **Windows:** none asked. Apps running as administrator can't be read by
  the double tap unless Ghast is too.
- **Linux:** none asked.

Three things differ by system, all in `src/main/platform.ts` with their
rules in `src/core/front.ts`:

| | Mac | Windows | Linux |
|---|---|---|---|
| Which app is in front (quiet mode and reminders stand on it) | `lsappinfo` | one long-lived PowerShell | X11 only: `xprop`, or `xdotool` if that is all there is. Nothing is installed or bundled. On Wayland, or with neither tool, `FrontTracker.support` says why, and the first run and Settings say it instead of offering Quiet and Remind |
| A browser's address at capture time | AppleScript, per browser | UI Automation: the address bar of the browser in front, read at capture time by a small PowerShell of its own, which is given up on if it doesn't answer. Written against the documented API and not yet run on a Windows machine | Not read. Nothing there gives it without an accessibility bridge Ghast doesn't ship |
| Keys in `settings.json` | Keychain | DPAPI | the desktop's keyring through Electron's `safeStorage`; with none, kept as typed, and Settings says so |

On X11 under a window manager that keeps no `_NET_ACTIVE_WINDOW` (rare),
Ghast notices after a few tries and says the same as on Wayland.

## Releasing

[docs/RELEASING.md](docs/RELEASING.md). In short: raise the version in
`package.json`, write its section in `CHANGELOG.md`, push a `v<version>`
tag, and publish the draft the workflow makes.

## Not built yet

Finer film editing (cutting out the middle, speed ramps, zooming on
clicks with a smooth cursor), the Figma plugin bridge, coding-session hooks
and the phone inbox. Recordings are trimmed and exported as MP4, WebM or GIF,
pictures are cropped, and a why can be said aloud: see BRAND.md, "Films,
crops and a voice".
