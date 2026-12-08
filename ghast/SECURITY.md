# Private sync and sharing: the threat model

This page is about one thing: the copy of a person's archive that Ghast
keeps in their account when they sign in, and the pages they share from it.
How to report a problem, and the boundaries of the rest of Ghast (the
window, the agent server, releases), are in
[../SECURITY.md](../SECURITY.md).

It says what is protected, from whom, how, and what is not protected. The
last part matters as much as the first.

## What is kept, and where

| | On the computer | In the account (when signed in, with the private copy on) |
|---|---|---|
| Blocks: titles, words, the why, links, dates, marks, where a capture came from (app, window title, the path of the file or repository), the direction it was kept on, when its why was kept, the commit it shares, and on a decision the direction it closed and its evidence (block ids) | `Archive/entries.json` | One record per block |
| Projects: name, about, cover, Figma file, whether it is shared, its directions (names, dates, open, chosen or let go, a git branch's name) and the current one | `Archive/projects.json` | One record per project |
| A project's repository and followed folders | `Archive/projects.json` | Never sent: they are places on one computer |
| Theme boards and rooms | `Archive/themes.json` | One record per board, one per room |
| Pictures, recordings, captured pages, voice notes, the original behind a crop | `Archive/images/` | One blob per file, named by the SHA-256 of its bytes |
| Settings that travel: documenting mode and its numbers, design tools, look-back day, theme, how a picture was last framed, the design memory's edits (pinned, struck out, reworded, written) | `Archive/settings.json` | One record |
| The AI key, the Figma token, the session token, the shortcut, the current project, the screenshot folder | `Archive/settings.json` (keys sealed by the keychain) | Never sent |
| Whether agents on this computer may read the design memory, and what they read (`agent-reads.json`) | `Archive/settings.json`, `Archive/agent-reads.json` | Never sent |
| Memory tokens: a name, the projects, dates, and the SHA-256 of the token; what was read with each | | `memory_tokens`, `memory_reads`, made only when the person makes a token |
| The examples that came with Ghast | the app itself | Never sent |
| Anything in a project switched to *Keep on this computer only* | as above | Never sent, and removed if it was there |
| What this computer remembers of the last agreement with the service (`sync.json`: stamps, short hashes, file hashes, a random name for this computer) | beside the archive, not in it | Never sent, except the stamps |

Nothing is sent without an account. A fresh install makes no request about
the person's work. Signing in turns the private copy on, and the sheet says
so before the button is pressed. A session that was already signed in when
this arrived sends nothing until the person turns *Private copy* on in
Settings.

## Who it is protected from

**1. Anyone without the account's session.** This is the main line, and
it is tested hardest (`test/sync.test.ts`, "attacked"; `test/e2e-sync.cjs`).

- Every address under `/api/sync` needs `Authorization: Bearer <session>`.
  Without one, with a wrong one, with one that was signed out, with the
  token in the address or a cookie, or with the admin secret, the answer
  is 401 and says nothing.
- There is no public address for a record or a private file. `/files/…`
  serves only the separate store of pictures people published; a private
  file is not in it, under its hash or under the name it is stored by.
  Pages, feeds, the sitemap, explore, a profile and `/api/u/…` are built
  from shared rooms only and never read the archive's tables.
- A session token is 256 random bits, stored on the service only as its
  SHA-256, sent only as a header (so no cross-site request can use it),
  and kept on the computer sealed by the system keychain. It ends ninety
  days after last use, on sign-out, and on a password change or reset.
- Private answers are `Cache-Control: private, no-store`, so nothing
  between the service and the app keeps a copy. Private files are served as
  `application/octet-stream` with `nosniff` and a sandboxing policy: opened
  in a browser by someone holding the token, they still run nothing.

**2. Another account on the same service.**

- Every query names the account from the session, never from the request.
  A record or file is keyed by account, so the same id or the same bytes in
  two accounts are two things. Another signed-in account gets 404 for a
  file's hash, cannot delete or overwrite by reusing ids, and
  `blobs/missing` answers only about the asker's own files, so it cannot
  be used to learn whether someone else holds a file.
- Stored bytes are named `s-<account>-<hash>-<part>`. The account in the
  name comes from the session.

**3. The service's own public face and its moderators.** The admin secret
opens reports, takedowns and suspensions of *shared* rooms. No admin
address reads an archive. Deleting an account deletes its records at once,
makes its files unreachable at once, and deletes their bytes in the sweeps
that follow (forty at a time, because a Worker may only make so many calls).

**4. What comes back from the service.** The app treats records it pulls
as data, not as instructions (`src/core/sync.ts`, `apply`; tested in
`test/sync-core.test.ts`):

- a file is a name and a hash, never a path; a name with a separator is
  dropped, and a downloaded file is kept only if its SHA-256 is the one the
  record named;
- a project's name must be one a project may have, and its record's id
  must be the hash of that name;
- only the settings that travel are taken, and only as the kind of value
  they are: a pulled record cannot set the service address, a key, the
  session, or the shortcut;
- field names that every object answers to (`__proto__`, `constructor`)
  are refused on both sides.

This limits what a compromised service, or a second computer with a
tampered copy of the app, can do to this one: it can change or delete the
person's blocks (that is what sync is), but it cannot write outside
`images/`, run anything, or read the keys.

**5. Mistakes that would delete everything.** A delete travels, so:

- if the archive folder is found empty at start where the memory of it
  says there were twenty blocks or more (a new disk, a folder cleared by
  hand), Ghast brings the archive down again rather than deleting it
  everywhere;
- deleting a block in the app keeps its picture until the delete can no
  longer be undone; Undo puts the block back on every computer.

## In a browser

Ghast at `/app` is the same private copy, read and written from a browser
(`src/web`, `service/src/web.ts`; tested in `test/web.test.ts` and
`test/e2e-web.cjs`).

- **The session is a cookie no script can read**: `__Host-ghast`,
  HttpOnly, Secure, SameSite=Strict. The service turns it back into the
  same session token; nothing else about the archive changes.
- **A change needs a second value.** Every request that changes something
  carries `x-ghast-csrf` (or, from a public page's Follow and Keep forms,
  a hidden field), derived from the session and told only to the app's own
  page, and must come from this site as far as the browser says.
- **The browser keeps a copy** of the archive, and of the pictures added
  there, in IndexedDB, so it opens at once and works offline. It stays in
  that browser until the person signs out there: closing the tab does not
  remove it. Signing out ends the session, drops the cookie, asks the
  browser to clear the site's storage, and deletes the database and caches
  itself. On a shared computer, sign out.
- The page may load only its own files and talk only to this address;
  its worker keeps only the app's own files, never anything from `/api` or
  `/files`.

## Sharing

A room or a project is private, shared by link, or public.

- **By link.** The address is `/s/<43 characters>`: 256 random bits from
  the service's own generator. It is the whole of the permission; there is
  no other way to find the page. It is in no list, profile, feed or
  sitemap, is not at `/<handle>/<slug>`, is served `noindex`, `no-store`
  and `no-referrer`, and links nowhere that would hand the address to
  another site without `rel="noreferrer"`. A wrong link is a 404 that
  looks like any other. The link stays the same while the page stays
  shared by link, and dies the moment the page is made private or public.
- **Read-only.** The page is plain HTML with no scripts and no forms,
  under `default-src 'none'`. Nothing can be changed through it.
- **What is on it** is a copy made when it was shared or updated: the
  blocks' titles, whys, words, links, project name, dates and pictures.
  Blocks of a project kept on this computer only are left out, and the app
  says how many.
- Its pictures are in the public picture store, at `/files/<sha-256>`,
  like a public room's. See below.
- A shared page can be reported, and taken down by a moderator, like a
  public room.

## The verified process record

The service keeps, for each account, an append-only log of the pictures
and whys it has seen (`src/core/attest.ts`, `service/src/attest.ts`), and
signs each line with an Ed25519 key. A public project's process page puts a
"verified by Ghast" mark on each step, which anyone can check.

- **What is claimed is exactly what is proven.** A line says: this exact
  picture (its SHA-256) and this why were in this account on this service
  by this time. Every mark, page and script says that, and says it does not
  prove who made them, that they are original, or that they were made then.
- **The log holds no content.** A line is a content hash, a block id, a
  time, the previous line's hash and a signature. A why's words and a
  picture's bytes are never in it. Someone with the database learns when an
  account's blocks first arrived, and can test a guessed picture and why
  against a hash; they learn nothing else.
- **Nothing is public by default.** A line is served to anyone only when
  its picture and why are on a public project whose owner turned on *Show
  the process*. Synced blocks, rooms, projects shared by link, projects
  public without their process, and blocks marked never share (which are
  never sent to a page) have lines nobody else can read: `/api/attest/<hash>`
  and `/verify/<hash>` answer 404, the same as for a hash that does not
  exist. Turning the process off, unpublishing or taking it down stops the
  lines being shown at once.
- **The key.** `ATTEST_KEY` is a Worker secret (PKCS#8, made by
  `scripts/attest-key.mjs`); its public half is at `/.well-known/ghast-key`
  with its id. Without a key nothing is signed and the pages say so. The
  local server makes a development key and its document says `dev: true`;
  the pages say its marks mean nothing elsewhere. Pin the key you trust:
  the script takes `--key`, so a service that swapped its key would fail.
- **The chain.** Each line names the hash of the one before. A line
  changed, removed or moved breaks the chain at that point
  (`verifyChain`). Only the account can read its whole log
  (`GET /api/attest/log`), so only it can check the chain end to end.
- **The framed card.** `/:handle/:slug/process/embed` is the one page any
  site may frame (`frame-ancestors *`). It has no scripts, no forms and no
  action; every other page still refuses to be framed.

## Design memory for agents

What Ghast has learned of a person's taste (`src/core/memory.ts`) can be
read by agents they allow. From the account, that is `/api/memory/…`
(`service/src/memory.ts`; tested in `test/memory-service.test.ts`, "attacked",
and `test/e2e-memory.cjs`).

- **A memory token is not a session.** It is `gmem_` and 256 random bits,
  made by the person in the app (Settings, Agents, or *Connect an agent*),
  shown once, and stored only as its SHA-256. It opens the memory's read
  addresses and MCP over HTTP, and nothing else: not `/api/sync`, not the
  account, not the list of tokens or the record of reads. A session opens
  none of the agent addresses; a cookie, a token in the address or a
  malformed token is 401.
- **Scoped.** A token names the projects it may read, or all of them. The
  memory it is given is built from those projects' blocks only; asking for
  another project is a 403, and is written down.
- **Read-only.** Nothing but GET, the check (a POST that changes nothing)
  and MCP, whose tools only read. There is no tool that writes.
- **Ends.** At its expiry (1 to 365 days, chosen when it is made), the
  moment it is revoked, when the password is changed or reset (whoever had
  the old password may have made one), when the account is suspended, and
  with the account, which also deletes the record of reads. At most twenty
  live tokens an account; 600 reads an hour a token.
- **Written down.** Every read with a live token, and every refusal of
  one, is kept for the person (`GET /api/memory/log`, the Memory page):
  when, which token, what was asked, which project, the ids of the blocks
  cited. Never the words. The last 2,000 are kept.
- **Never share, struck out.** A block the person marked never share is
  left out before anything is worked out, so no principle, citation,
  decision or search can reach it. A principle they struck out is never
  given. Both are held in the private copy (the block's `neverShare`, the
  settings' `memory`), so every computer and the service agree.
- **Directions and the decision log** are read the same way: `GET
  /api/memory/directions`, `GET /api/memory/decision-log?project=`, and
  `list_directions` and `get_decision_log` over MCP, with a memory token
  only, for its projects only, read-only, every read written down. A
  decision marked never share is left out before the log is built: an
  abandoned direction whose reason is held back is listed with no reason
  (*No reason the agent may read*), and its block is never cited. On the
  computer the two tools answer only while *Agents on this computer* is on.
- **On the computer, one switch for the whole agent server.** Every tool of
  `dist/mcp.js`, not only the memory's, answers only while *Agents on this
  computer* is on (`settings.agents.local`), and `add_note` files nothing
  until then. Every call, refused or not, is written to `agent-reads.json`
  (tested in `test/memory.test.ts`, the agent server, and `test/e2e.cjs`).
  The switch is the person's word, not a lock: any program running as them
  can read the archive's files directly.
- **Directions arrive as data.** From another computer or the service, a
  project's directions are kept only as ids, names (60 characters), dates,
  one of three states and a branch name of safe characters; a current
  direction must be one of them and open. A block's direction, commit,
  close and evidence are kept only as ids and dates (`cleanDirections`,
  `cleanVersioning`). The decision log's page escapes every word and runs
  nothing (`default-src 'none'`).
- **What the person's edits may be** is checked wherever they arrive
  (`cleanEdits`): known fields, keys of a set shape, short words, and never
  a field every object answers to.

## Ghast for teams

A team reads what its members chose to share (`service/src/teams.ts`,
rules in `src/core/teams.ts`; tested in `test/teams-service.test.ts`,
"handled roughly", and `test/e2e-teams.cjs`).

- **Nothing is shared by default.** A share is a revocable grant of one
  project, room or direction, read from its owner's private copy at the
  moment of reading. It ends when withdrawn, when its owner leaves or is
  removed, or becomes a guest. A block marked never share, an example, the
  settings and every other project are never in it.
- **A team is invisible to outsiders.** Every team address answers the
  same 404 to anyone not in it, whether it exists or not; a session is
  required for all of them. Ids are 96 random bits.
- **Roles.** Only the owner makes admins or hands the team on; admins
  manage members and guests, never admins or the owner. A guest sees only
  the shares named for them: not the list of people, not the record, and
  brings nothing in. The space, memory and pictures are narrowed to that.
- **Invitations** are `ginv_` and 256 random bits, shown once, stored as a
  hash, put after `#` in the link so no server logs them, used once by
  default and for at most thirty days, and revocable. One sent to an
  address opens only for the account with that address (confirmed, where
  the service can send email). The email carries the inviter's handle,
  never the team's name, which is typed by someone.
- **Pictures** are served from a member's private copy only when a share
  the asker may see holds that exact hash; only the four picture types,
  sandboxed, `private` cache.
- **Team tokens** (`gorg_`) are made only by the owner or an admin, shown
  once, stored as a hash, scoped to one team and to named projects,
  read-only, and open nothing but the memory addresses (not `/api/sync`,
  not `/api/teams`, not a person's tokens). They end when revoked,
  expired, when their maker's password changes, or when their maker
  leaves, is removed or stops being an admin. Every read, and every
  refusal, is written down with the handles whose blocks it cited; a member
  sees the reads that cited theirs.
- **Retention** deletes reads and admin events older than the team's
  setting (7 days to 10 years, or never).
- **Single sign-on** checks the ID token's signature against the
  provider's published keys (RS256 or ES256 only; never `none` or a shared
  secret), issuer, audience, expiry, issue time and the nonce of a sign-in
  started by that account, with PKCE, a state used once within ten minutes,
  an optional domain whose address the provider confirmed, and one
  identity per account per team. The owner is never locked out by it.
- **Deleting an account** takes it out of every team with its shares; a
  team it owned passes to its longest-standing admin, else member, or
  closes.

## What is not protected

These are true today. They are decisions or unfinished work.

- **The private copy is not end-to-end encrypted.** It is protected by the
  sign-in, not by a key only the person holds. Whoever runs the service,
  and Cloudflare, which stores it, can read it; so could anyone who broke
  into either. It is encrypted in transit (HTTPS; the app refuses to sign
  in over plain `http://` except to this computer) and at rest by
  Cloudflare, which is not the same thing. A project that must not be
  readable by the operator belongs under *Keep on this computer only*.
- **Whoever has the password has the archive.** There is no second factor.
  With email off there is no recovery either. Signing in is limited per
  address and per handle.
- **A file of several parts is not checked by the service.** A file up to
  8 MB must hash to its name before it is stored. A longer one (a
  recording) is stored in 8 MB parts, and the service cannot hash 200 MB
  in one go, so it trusts the name; the app that brings it down checks the
  whole file and throws it away if it does not match. A person can
  therefore store bytes in their own account under a wrong name. Nobody
  else can read them.
- **A tombstone remains.** A deleted block leaves its random id and the
  time it was deleted, so other computers delete it too. Nothing else of
  it stays: not its words, not its project's name. A project that was
  synced and then kept on this computer only leaves a tombstone named by a
  hash of its name, which someone holding the database could test guesses
  against.
- **Turning the private copy off does not remove it.** It stops sending
  and receiving on that computer. The copy stays until the account is
  deleted, or projects are switched to this computer only. There is no
  "remove the copy and keep the account" yet.
- **Keeping a project on one computer removes it from the others.** That
  is what the switch says, and the sheet asks first, but it is a delete on
  every other signed-in computer.
- **A shared page's pictures can be fetched by anyone who knows their
  hash**, without the link, for as long as the page is shared (and until
  the next sweep after). The hash is of the bytes, so it is known only to
  someone who already has the picture. `POST /api/files/missing` tells a
  signed-in account whether the public store holds a hash, by the same
  reasoning.
- **A profile counts public rooms only.** A room shared by link is in no
  one else's count; only its owner's own answer (`/api/me`) includes it.
- **A link is a secret in a URL.** It is in the browser history of
  whoever opened it, and in whatever they pasted it into. Platform logs
  (Workers Logs) may record it; the service's own log line leaves it out.
- **Two computers writing the same field at the same moment**: the later
  clock wins, and clocks can be wrong. A stamp is never earlier than any
  stamp the computer has seen, so a slow clock cannot make new edits lose
  to old ones for long, but a clock set far in the future wins until the
  others catch up to it.
- **An agent reads what it is given, and then it is the agent's.** The
  memory is the person's words and Ghast's reading of them; once a token
  reads it, where it goes next is between the person and their agent.
  A revoked token stops the next read, not what was already read.
- **Never share is about agents and pages, not the private copy.** A block
  marked never share is still in the account's private copy, like
  everything else; it is never served from there to an agent or put on a
  page.
- **The service is trusted for the time it writes.** It could sign a false
  time when it first writes a line; what it cannot do is change a line after
  signing it without the key's signature failing. Nothing anchors the log
  outside the service yet (no transparency log, no timestamping authority).
- **A mark does not say who made the work.** Anyone can sync a picture they
  did not make. The mark says when it was in their account, nothing more.
- **The log's public lines show their position.** A public line carries the
  hash of the line before it; that says nothing of what the line before
  was, but two public lines of one account show they are not adjacent.
- **A team member can copy what they see.** Sharing with a team is
  showing; withdrawing stops future reads, not what someone already saved.
- **SAML is not built**, and OIDC is a public client with PKCE only: a
  provider that insists on a client secret can't be used yet. Nothing
  provisions or deprovisions accounts from the provider (no SCIM).
- **Limits are for abuse only**: 10 GB an account (`MAX_ARCHIVE_BYTES`),
  200 MB a file, 256 KB a record, and generous hourly counts. An account
  that is full keeps everything on the computer; it only stops sending.
- **The quota counts what an upload says it will be**, at its first part,
  so an abandoned upload holds its space until it is finished or deleted.

## Where each claim is tested

| Claim | Test |
|---|---|
| 401 on every archive address without the right token; other accounts, public addresses, other methods, deleted and suspended accounts | `test/sync.test.ts`, "private archive: attacked" |
| Tombstones hold nothing; the quota; parts and resuming; two pushes on one record | `test/sync.test.ts` |
| A link is unguessable, read-only, unlisted, and dies when it should | `test/sync.test.ts`, "shared by link" |
| A local-only project never leaves, in any form; what arrives is read as data; an archive that went missing is not deleted everywhere | `test/sync-core.test.ts` |
| Two real copies of the app against a real service; then the service's database and files are searched for what must not be there | `test/e2e-sync.cjs` |
| The browser's cookie, its second value, a form from a page with no referrer, and sign-out leaving nothing stored | `test/web.test.ts`, `test/e2e-web.cjs` |
| A memory token reads only its projects, only reads, opens nothing else, and ends when revoked, expired, after a new password or with the account; never share and struck principles never leave; every read written down | `test/memory-service.test.ts`, "attacked"; `test/e2e-memory.cjs` |
| The agent server on a computer refuses the memory until allowed, and never gives a block marked never share by any tool | `test/memory.test.ts`, "the agent server on this computer" |
| Directions and the decision log reach an agent only with a live token for that project, read-only, written down, never with a block marked never share; on a computer only once allowed | `test/memory-service.test.ts`, "directions and the decision log"; `test/directions.test.ts`, "design memory" and "the agent server on this computer" |
| Directions and versioning fields from another computer are read as data; the log's page is escaped | `test/directions.test.ts`, "data that arrives" and "the decision log" |
| A tampered hash, time or content, a forged signature, another key, and a reordered, cut or mixed log do not verify | `test/attest.test.ts`, "attest: hostile"; `test/process-service.test.ts`, "hostile" |
| A private block's line, words and picture are on no page; lines of synced, link-shared and unpublished projects are nobody else's; every page escapes the archive's words; only the card may be framed | `test/process-service.test.ts`, "hostile"; `test/e2e-process.cjs` |
| A mark is checked independently with the published script and by hand; a backdated copy fails | `test/e2e-process.cjs` |
| A member never reads another member's private archive; a removed member loses the space, memory and pictures at once and their shares leave; a guest sees only their shares; team tokens are scoped to their team and projects and open nothing else; invitations bound to an address; a stranger's guesses get 404 | `test/teams-service.test.ts`, "handled roughly"; `test/e2e-teams.cjs` |
| An ID token forged, for another issuer, client or sign-in, expired, unsigned or HMAC-signed is refused | `test/teams.test.ts`, "oidc"; `test/teams-service.test.ts`, "single sign-on" |
