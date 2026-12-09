# The Ghast service

Accounts, each account's private archive, and the rooms and projects people
share. The app is local-first: nothing reaches this service until someone
signs in. Then a private copy of their archive is kept here, readable only
with their session, so it is on every computer they sign in on; and a room
or project they share gets a page. The threat model for both is in
[../SECURITY.md](../SECURITY.md).

One dependency-free fetch handler (`src/app.ts`) that runs on Cloudflare
Workers with D1 and R2 (or KV), and on Node with SQLite and a folder for
local development and tests.

## What it does

| | |
|---|---|
| Accounts | handle, email, password (PBKDF2-SHA256, salted). Delete your account and its rooms and pictures go with it. |
| Sessions | tokens are stored hashed and end ninety days after they were last used. Sign out here, or everywhere. |
| Email | confirming an address and resetting a password, through Resend. Off until configured, and the answers say so. |
| Private archive | `/api/sync/…`: versioned records (blocks, projects, boards, rooms, travelling settings) and files by SHA-256 in 8 MB parts, 200 MB a file, 10 GB an account. Every address needs the session token; none is public. See "The private archive". |
| Rooms | `PUT /api/rooms/:slug` shares or updates one, publicly or with `visibility: "link"` at an address nobody could guess (`/s/:link`); `DELETE` makes it private. A project is shared the same way, with `what: "project"`. |
| Pictures | content-addressed by SHA-256, so a picture is stored once. PNG, JPEG, WebP and GIF only, 10 MB each. What a file is, is read from its bytes, not from what the upload calls it. |
| Limits | 500 blocks and 500 MB of pictures a room; 200 rooms and 2 GB of pictures an account. Tries at signing up, signing in and uploading are counted. |
| People | follow and unfollow; `/api/following` is only who you chose. `GET /api/followers` (signed in) is who follows you: `{ people: [{ handle, name, since, followed }] }`, told to you alone; the number is on your own `GET /api/me` only, and no page shows it. `PATCH /api/me { name?, bio?, place?, link?, facts?, keepsakes? }` changes your own page; see "The profile". `GET /api/kept/:handle` is what someone kept from other people, as far as their public rooms show it. |
| Connections | a block kept from someone else's room carries where it came from, and the original counts it. `GET /api/u/:handle/:slug/:block` is one block as its page shows it: `{ room, block, index, total, prev?, next?, rooms }`, where `rooms` are the public rooms it was connected to. The block's first owner is told once: `GET /api/connections` (signed in) is `{ connections: [{ handle, name, slug, room, block, title, words, at }], until }`, the ones not yet shown, oldest first, twelve at a time; `POST /api/connections/seen { until }` says they were shown, and they are never given again. See "The profile". |
| Reports | anyone can report a public room; an admin with the secret can take a room down, block its pictures, or suspend an account. |
| Design memory | `/api/memory/…`: what Ghast has learned of a person's taste, worked out from their private archive by `src/core/memory.ts`, read by the agents they allow with memory tokens (read-only, scoped to projects, revocable, every read written down), as JSON or as MCP over HTTP. See "Design memory". |
| Teams | `/api/teams/…`: Ghast for teams, the only paid layer, in free preview. Owner, admins, members and guests; invitations; shares read from each member's private copy; the team's space, memory, agent tokens, record of reads, retention and OIDC single sign-on. See "Ghast for teams". |
| The process record | Every picture and why that reaches an account (synced or shared) gets one line in that account's append-only, hash-chained log, signed with the service's Ed25519 key. A public project can show its process (`/:handle/:slug/process`) with a mark on each step anyone can check at `/verify`. See "The verified process". |
| Ghast in a browser | `/app`: the built web app (`dist/web/app`, uploaded with the Worker as static assets), served by `src/web.ts` with its own strict policy. `/api/web/…` signs in and out with a cookie instead of a token. See "Ghast in a browser". |
| Pages | `/`, `/:handle`, `/:handle/:slug` and `/:handle/:slug/:block` are plain HTML with no scripts, in the website's design. So are the two with a form: `/reset` and `/report/:handle/:slug`. See "The public pages". |

## Run it here

    npm run service            # http://localhost:8787, data in .ghast-service
    GHAST_SERVICE=http://localhost:8787 npm start

`npm test` covers the handler; `npm run e2e:service` drives the app against it.
The local server reads the same settings as the Worker from the environment
(`ADMIN_SECRET=dev npm run service`).

## Where it runs

Deployed on Cloudflare Workers at https://ghast.eoinfr7.workers.dev, with a D1
database (`ghast`) and, because R2 is not switched on for the account yet,
pictures in a Workers KV namespace (`ghast-files`). The Worker accepts either;
`wrangler.toml` says how to move to R2.

To deploy a change:

    cd service
    npx wrangler deploy

There is no separate schema step: see Migrations below.

## Settings

All optional. Plain ones go under `[vars]` in `wrangler.toml`; secrets are set
with `npx wrangler secret put NAME` and never written down.

| | |
|---|---|
| `ADMIN_SECRET` (secret) | Opens `/api/admin`. Without it those addresses answer 404. Use a long random value. |
| `RESEND_API_KEY` (secret), `MAIL_FROM` | Turn email on. Both are needed; `MAIL_FROM` must be on a domain verified with Resend. |
| `PUBLIC_URL` | This service's own address: where links in emails, feeds, the sitemap and link previews point. Falls back to the address the request came to. |
| `SITE_URL` | The website's address. The pages link to its download, manifesto, changelog, privacy and terms; without it those links are left out. |
| `REQUIRE_VERIFIED_EMAIL` | `1`: uploading and publishing need a confirmed address. Ignored while email is off. |
| `MAX_ACCOUNT_BYTES`, `MAX_ROOM_BYTES`, `MAX_ROOMS` | The size limits for what is published, if the defaults above don't suit. |
| `ATTEST_KEY` (secret) | The Ed25519 key the process record is signed with: PKCS#8, base64. Make one with `node scripts/attest-key.mjs` and put it straight into `npx wrangler secret put ATTEST_KEY`; keep no other copy. Without it nothing is attested and process pages say so. The local server makes a development key in its data folder (`attest-key.txt`) and says it is one. Changing the key leaves old marks checkable only against the old public key, so keep that public key published somewhere if it is ever changed. |
| `TEAM_MAX_TEAMS`, `TEAM_MAX_PEOPLE`, `TEAM_MAX_SHARES`, `TEAM_MAX_TOKENS`, `TEAM_MAX_INVITES` | Ghast for teams: teams one person may own (5), people in a team (50), shares in a team (500), live team tokens (20), open invitations (50). Configuration only, there to stop misuse; no plan sells more. |
| `MAX_ARCHIVE_BYTES` | How much one account's private archive may hold: records and files together. 10 GB (`10737418240`) unless set. It is there to stop abuse and nothing else. |

## For the app: what is new

Everything the app already calls answers as before, with a few fields added.
Errors are still `{ "error": "a sentence to show" }`, sometimes with more
beside it.

The app uses these (`ghast/src/main/online.ts`): `/api/status` before
offering a password reset or a confirmation link; `mail` after sign-up;
`/api/me` for the address and whether it is confirmed; `/api/verify/send`;
`/api/password/forgot`; `/api/me/password`; `/api/logout/all`;
`DELETE /api/me`; `/api/report`; and on publishing, `dropped` and a 415
with `notAPicture`, which it counts as a picture skipped. It does not yet
page through results (`limit`, `cursor`), show `usage` against `limits`, or
show the reason a room of yours was taken down. In full:

**What this service can do.** `GET /api/status` →
`{ email, requireVerifiedEmail, reportReasons, limits }`. Ask before offering
"Forgot password?" or "Confirm your email": when `email` is false the service
has no sender and those can't work.

**Confirming an email address.**
- `POST /api/signup` and `POST /api/login` now also return `emailVerified`.
  Sign-up returns `mail`: `"sent"`, `"off"` (no sender here) or `"failed"`.
- `GET /api/me` also returns `email`, `emailVerified`, `usage: { bytes, rooms }`
  and `limits`. Its rooms include ones taken down, marked
  `takenDown: { at, reason }`; nobody else is shown those.
- `POST /api/verify/send` (signed in) sends the link again. 501 with
  `mail: "off"` when there is no sender.
- The link opens `/verify?token=…` in the browser, which confirms it. The app
  only has to read `emailVerified` from `/api/me` afterwards.
- With `REQUIRE_VERIFIED_EMAIL=1`, uploads and `PUT /api/rooms/:slug` answer
  403 with `needsVerification: true` until then.

**Resetting a password.** `POST /api/password/forgot { email }` always answers
`{ ok, message }` when email is on, whether or not the address has an account
(501 with `mail: "off"` when it isn't). The emailed link opens `/reset?token=…`,
a page with one field; the person chooses a password there and signs in again
in the app. Nothing else is needed from the app. (`POST /api/password/reset
{ token, password }` does the same for a client that has the token.) A reset
signs every device out.

**Changing a password, signing out everywhere.**
- `POST /api/me/password { current, password }` → a new `{ token, handle, name }`
  to keep in place of the old one. Every other session ends.
- `POST /api/logout/all` ends every session of the account, this one included.
- A session unused for ninety days ends; the app already treats 401 as
  "signed out".

**Reporting a room.** `POST /api/report { handle, slug, reason, details?, block? }`
→ 201. `reason` is one of `reportReasons`. Signing in is optional. Public
room pages link to a form that does the same.

**Limits the app may meet.**
- 429 with `retryAfter` (seconds) and a `Retry-After` header: too many tries.
  Uploads allow 1,500 an hour per account, so publishing a full room fits.
- 415 on `PUT /api/files/:hash` with `notAPicture: true`: the bytes are not a
  PNG, JPEG, WebP or GIF, whatever the file is called (a `.png` that is really
  something else). Worth treating as "skipped", like a picture over 10 MB,
  rather than failing the whole room. A picture sent under the wrong one of
  the four types is kept and served as what it is.
- 413 on `PUT /api/files/:hash`: the account's space is full. 413 on
  `PUT /api/rooms/:slug`: that room's pictures are over the room limit.
- 403 on `PUT /api/rooms/:slug` with `takenDown: true`: the room was taken
  down by a moderator and can't be published at that address again. 403 with
  `limit`: the account has its most rooms already.
- 403 on sign-in with `suspended: true`.
- `PUT /api/rooms/:slug` still keeps the first 500 blocks of a longer room,
  and now says `dropped: n` when it left some out.

**Pages of results.** `GET /api/explore`, `/api/u/:handle`, `/api/following`
and `/api/u/:handle/:slug` take `?limit=` and `?cursor=`. When there is more,
the answer has `next`; pass it back as `cursor`. Without `limit` the first
three return what they always did (48, 60 and 60 rooms) plus `next`, and a room
returns all its blocks. A profile also has `roomCount`: its public rooms, or, on
its owner's own `/api/me`, every room they have published or shared by link.

## The profile

`GET /api/u/:handle` is someone's page: `{ handle, name, bio, place, link,
joined, rooms, roomCount, open: { blocks, whys } }`, `followed` when the one
asking is signed in, and `facts` and `keepsakes` only while their owner shows
them. How many follow them, and how many they follow, are not on it: those
two numbers are on the owner's own `GET /api/me` and nowhere else.

- `place` is one line of sixty characters at most. `link` is an `http` or
  `https` address or it is empty.
- `open` is what anyone could count from the public rooms themselves:
  blocks, and how many of them have a why.
- `facts: { kept, whys, rooms, since }` are four figures about the
  owner's whole archive, sent by their app only when they switched it on.
  Whatever is sent, only those four are kept. `PATCH /api/me { facts: null }`
  takes them off the page.
- `keepsakes: [{ kind, at, title? }]` are firsts (`why`, `room`, `pivot`,
  `told`, `connection`, `year`), one of each at most, sent only when
  switched on. Never a block's id or project. `null` takes them off.
- A `PATCH` changes only the fields it names.
- The page at `/:handle` draws the person's ghost from the handle
  (`src/core/avatar.ts`, the same code the app uses) and shows no count of
  followers. `/:handle?show=kept` is the same page with what they kept.

**Connections.** When a room is published publicly, each block in it that
carries `via: { handle, slug, id }` and names a real block in a public room
of that person makes one row for them, once per room and block. The title
kept is the owner's own block's; `said` on the block (280 characters) is
the connector's words and is stored nowhere else and shown on no page. A
room shared by link tells nobody. Rows not yet shown go when the room is
made private or deleted, and all of them go with either account.

## The private archive

Everything here answers only `Authorization: Bearer <session>` and only
about that session's account. Answers are `Cache-Control: private, no-store`.

| | |
|---|---|
| `GET /api/sync` | `{ seq, records, bytes, limit, chunk, blobMax }`: where the account stands. |
| `POST /api/sync/push { records }` | Up to 200 records, each `{ kind, id, project?, fields, stamps }`. `kind` is `entry`, `project`, `board`, `room` or `settings`. Every field has a stamp (`<13-digit ms>-<device>`); the later stamp wins field by field, so a push can be repeated or arrive in any order. `fields._gone: true` deletes: the record becomes a tombstone holding nothing else, not even its project's name. Answers `{ seq, applied, refused: [{ kind, id, why }] }`; one bad record doesn't refuse the rest. 413 with `full: true` when the account is at its limit (deletes are still taken). |
| `GET /api/sync/pull?since=<cursor>&limit=` | `{ records, cursor, more }`: what changed after the cursor, in order, each record whole. Start from `0`. A push's records all carry one revision, taken in the same transaction as the writes, so a pull never sees half of one. |
| `POST /api/sync/blobs/missing { hashes }` | `{ missing }`: which of up to 1,000 SHA-256 hashes this account doesn't hold complete. It says nothing about any other account. |
| `PUT /api/sync/blobs/:hash/:n?size=<whole file>` | One part: 8 MB, or what is left for the last. A file is `ceil(size / 8 MB)` parts, 200 MB at most. A one-part file must hash to its name; a longer one is checked by the app that brings it down. Answers `{ parts, have, done }`. |
| `GET /api/sync/blobs/:hash` | `{ size, parts, type, have, done }`, to pick an upload up where it stopped. |
| `GET /api/sync/blobs/:hash/:n` | That part's bytes, once the file is complete. Always `application/octet-stream`, `nosniff`, sandboxed. |
| `DELETE /api/sync/blobs/:hash` | Lets a file go. |

On Workers KV every part is its own value, well inside KV's 25 MB. Parts are
named `s-<account>-<hash>-<n>`; the published pictures' store, and `/files/`,
never hold them. Deleting an account deletes its records at once, marks its
files dead (unreachable at once), and removes their bytes forty at a time on
that request and on each `POST /api/admin/sweep`.

## Design memory

What Ghast has learned of a person's taste (`src/memory.ts`, built by
`../src/core/memory.ts`, the same code the app and the agent server on a
computer use), read by agents the person allows. There are two kinds of
caller, never mixed: the person, with their session, and an agent, with a
memory token. The threat model is in [../SECURITY.md](../SECURITY.md),
"Design memory for agents".

**The person** (session; a memory token is refused here):

| | |
|---|---|
| `GET /api/memory/tokens` | `{ tokens: [{ id, name, projects, createdAt, expiresAt, revokedAt, lastUsedAt, live }] }`. Never the token. |
| `POST /api/memory/tokens { name, projects, days }` | Makes one. `projects` is a list of project names, or `"*"` for all; `days` is 1 to 365. 201 with `token` (`gmem_` and 43 characters), shown this once and stored only as its SHA-256. 403 with `limit: true` at twenty live tokens. |
| `DELETE /api/memory/tokens/:id` | Revokes it. The next read with it is 401 with `revoked: true`. |
| `GET /api/memory/tokens/:id/preview?project=` | `{ project, text }`: exactly what an agent holding it is given by `get_design_memory`. Not counted as an agent's read. |
| `GET /api/memory/log?limit=` | `{ reads: [{ token, name, at, what, project, ids, status }] }`, newest first: every read with a live token, and every refusal of one. Block ids, never words. The last 2,000 are kept. |

**An agent** (`Authorization: Bearer gmem_…`; a session is refused here):

| | |
|---|---|
| `GET /api/memory?project=` | `{ memory, text, allowed }`: the whole memory as JSON and as Markdown. Without `project`, everything the token may read. |
| `GET /api/memory/principles?project=&topic=` | `{ project, text, blocks }`, and the same shape for the rest. |
| `GET /api/memory/decisions?topic=&project=`, `GET /api/memory/rejected?topic=&project=` | Decisions with their reasons and what else was considered; what was tried and dropped. |
| `GET /api/memory/why?what=&project=` | A block's own reasons by its id (or its first 8 characters, as cited), or the blocks that answer a topic. |
| `GET /api/memory/directions?project=` | `{ project, text, blocks }`: the project's directions (or every project's the token may read), open, chosen or abandoned, each with the person's reason once closed. |
| `GET /api/memory/decision-log?project=` | The same shape: a project's decision log, every decision, merge and abandonment in order with its reason and the ids of its evidence. `project` is required (400 without, and written down). |
| `GET /api/memory/standards?project=` | The same shape: the standards (principles, palette, type, decisions, dead ends) as one Markdown document, every line citing its blocks. Without `project`, across everything the token may read. |
| `POST /api/memory/check { description, project? }` | Which principles a proposed design keeps or breaks, and which dead ends it walks back into, with citations. Changes nothing. |
| `POST /api/memory/mcp` | MCP over HTTP: one JSON-RPC message in, one out, stateless. `initialize`, `tools/list` and `tools/call` for the nine memory tools (with `list_directions`, `get_decision_log` and `get_standards`); nothing writes. A notification is 202. `GET` is 405. |

- **Refusals.** No token, a session, a cookie, a token in the address or
  a malformed token: 401. A revoked or expired token: 401 with `revoked` or
  `expired`. A project the token doesn't name: 403, written down. Too many
  reads: 429 (600 an hour a token; sixty tokens made an hour an account).
- **No schema change** came with directions: they travel inside the
  project's and the blocks' existing sync records, and the two new reads
  are written to `memory_reads` like the rest (`what` is `directions` or
  `decision-log`).
- **What is never given:** a block marked never share (`neverShare` on its
  record), and a principle the person struck out (the settings record's
  `memory`).
- **Tokens end** at their expiry, when revoked, when the password is
  changed or reset, when the account is suspended, and with the account.

## Ghast for teams

Teams, from `src/teams.ts`, with the rules in `../src/core/teams.ts`,
`../src/core/plans.ts` and `../src/core/oidc.ts`. Migration `0008_teams`.
The threat model is in [../SECURITY.md](../SECURITY.md), "Ghast for teams".
Every address needs a session and answers `private, no-store`; a team
answers 404 to anyone not in it.

| | |
|---|---|
| `GET /api/plans` | `{ plans, billing, limits }`. `billing` is `{ state: "preview", provider: null, checkout: false, says }`. |
| `GET /api/teams`, `POST /api/teams { name }` | Your teams, with your role, counts, plan and billing; make one (you are its owner). |
| `GET`, `PATCH { name?, retentionDays? }`, `DELETE { confirm: <name> }` `/api/teams/:id` | The team and its people (a guest is shown only themselves); rename and retention (owner, admin); close (owner). |
| `GET /api/teams/:id/space` | Every share you may see, read now from its owner's private copy: its blocks (title, why, picture hash), directions and decision log, or `available: false` when it is no longer there. Written down as a read. |
| `GET /api/teams/:id/files/:hash` | A picture in the space, only when a share you may see holds that hash. One part (8 MB) at most. |
| `GET /api/teams/:id/memory?project=` | The team's design memory, projects named `handle/Project`, with `owners` (whose each cited block is). Written down. |
| `POST /api/teams/:id/shares { what, ref, direction? }`, `GET …/shares/mine`, `DELETE …/shares/:share` | Share a project (`ref` its name), room (`ref` its id) or direction of yours; 400 with `notSynced` when it isn't in your private copy. Withdraw your own; an owner or admin may take any out. |
| `GET`, `POST { role, email?, days?, uses?, shares? }`, `DELETE /:invite` `/api/teams/:id/invites` | Invitations (owner, admin). `POST` answers `token` (`ginv_`, once) and `link` (`/app/#join=<token>`), and `mail` when sent to an address. A guest's invitation names the shares they will see. |
| `POST /api/teams/peek { token }`, `POST /api/teams/join { token }` | What an invitation is for, and accepting it. One to an address opens only for that address. |
| `PATCH { role }`, `DELETE` `/api/teams/:id/members/:handle` | Change a role, remove someone, or leave (yourself). What a person shared leaves with them; tokens they made are revoked. |
| `PUT /api/teams/:id/guests/:handle { shares }` | What a guest sees. |
| `POST /api/teams/:id/transfer { handle }` | The owner hands the team on and stays an admin. |
| `GET`, `POST { name, projects, days }`, `DELETE /:token` `/api/teams/:id/tokens` | Team tokens (owner, admin): `gorg_`, shown once. An agent uses one on `/api/memory/…` and `/api/memory/mcp` exactly as a person's token, answered from the team's memory. |
| `GET /api/teams/:id/log`, `GET /api/teams/:id/audit` | Reads of the team's memory and space (everything for the owner and admins; for a member, those that cited their blocks); what was done in the team (owner, admin). Both kept for `retentionDays` (0: always). |
| `PUT { kind: "oidc", issuer, clientId, domain?, required }`, `DELETE`, `POST …/sso/start` `/api/teams/:id/sso` | Single sign-on. The provider's discovery document is fetched when it is set. `start` answers the provider's address; it sends the person back to `/sso/callback`, a page here. `kind: "saml"` is 501. |

**SSO, as built.** OpenID Connect, authorization code with PKCE, as a
public client (no client secret is stored anywhere). The ID token is
checked with WebCrypto: RS256 or ES256 by a published key, issuer,
audience, expiry, nonce. A domain, when set, must be the address's, and
confirmed by the provider. The link lasts thirty days for a team that
requires it; the owner is never required, so a wrong setting can't lock a
team. Not built: SAML (`SAMLConfig` in `../src/core/oidc.ts` is the
interface it would fill), confidential clients, SCIM provisioning.

**Billing, as built: nothing.** Teams are free in preview; no payment
provider is connected and nothing in the service or app takes a card. To
connect one (Stripe, Paddle or the like) would take:

1. A price, decided and said on the website first, and owners told before
   anything is charged. Individuals stay free.
2. A `billing` state per team beyond `preview` (`trial`, `active`,
   `past_due`, `cancelled`) and the provider's customer and subscription
   ids, in a new migration; `plans.ts` would gain the price.
3. Checkout hosted by the provider (no card ever touches this service),
   started from a team's Settings by its owner, and a customer portal link.
4. A webhook endpoint that checks the provider's signature with a secret
   (`wrangler secret put`), is idempotent by event id, and updates
   `teams.billing`.
5. What happens when payment stops, decided and written down: a team never
   loses what its members shared (it is theirs), and individuals are never
   affected. At most, team features pause.
6. Tax, invoices, refunds and terms reviewed by someone qualified.

## The verified process

What the service can honestly say about a person's process, and how anyone
checks it without taking its word. The rules are `../src/core/attest.ts` and
`../src/core/process.ts`; the log is `src/attest.ts`; the pages are
`src/process.ts` and `src/og.ts`. The threat model is in
[../SECURITY.md](../SECURITY.md), "The verified process record".

**What a mark proves:** this exact picture and why were in this account on
this service by this time, unchanged since. Not who made them, not that they
are original, not that they were made then: only that they existed by then.

**The log.** When an entry is pushed to the private archive, or a block is
put on a shared page, the service works out its content hash. If that
account's log has no line for it, it appends one, signed. One line per
content per account: a why written later is new content and a new line, and
the earlier one stays. Hashes and times only.

| | |
|---|---|
| `GET /.well-known/ghast-key` | `{ alg: "Ed25519", id, key, dev, … }`: the public key as base64url of its 32 raw bytes, and its id (the first 16 hex of the SHA-256 of those bytes). 404 when the service has no key. |
| `GET /api/attest/log?after=&limit=` | Your own log, whole, oldest first (session only): `{ key, lines: [{ seq, source, statement, key, account, handle, block, content, at, prev, hash, sig }], next }`. |
| `GET /api/attest/:hash` | One line, for anyone, only when its picture and why are on a public process page: `{ receipt, content: { block, file, why }, page, key }`. Anything else, including a line that exists: 404. |
| `GET /api/process/:handle/:slug` | A public project's process, when its owner shows it: `{ room, trail, marks: { <block>: { why?, picture? } }, key }`. |
| `GET /api/u/:handle` | Now also `work`: the projects shown with their process, newest first. Empty until chosen. |
| `PUT /api/rooms/:slug` | With `what: "project"`, `visibility: "public"` and `work: true`, also takes `process: { directions, shipped? }` and each block's `process: { kind, direction?, closes?, evidence?, keptAt?, pivot?, alternatives?, commit? }`, cleaned as data. Anything else keeps none of it. Answers `work: true` when it was kept. |

**Pages.** `/:handle/:slug/process` (the trail, the directions tried and why,
a mark on every step, how to carry it elsewhere); `/:handle/:slug/process/embed`
(a card for a portfolio's `<iframe>`, the only page that may be framed);
`/:handle/:slug/process/badge.svg`; `/:handle/:slug/process/og.png` (1200 ×
630, what a link unfurls as, drawn here into a PNG with no image library);
`/verify` (how to check a mark, with a form for a line's hash) and
`/verify/:hash` (that line checked here, step by step);
`/verify/ghast-verify.mjs` (the script). `/verify?token=` still confirms an
email address.

**Checking a mark yourself.** The script is `../scripts/verify-ghast.mjs`
(Node 20 or later, no packages), served byte for byte at
`/verify/ghast-verify.mjs` (a test holds the two together; after changing
it, run `node scripts/verify-script.cjs`):

    curl -O https://<service>/verify/ghast-verify.mjs
    node ghast-verify.mjs https://<service>/verify/<line hash> --key <public key>

It does this, and you can do it by hand:

1. Hash the picture's bytes, fetched from the page (`/files/<hash>`), with
   SHA-256.
2. Make the content text: four lines joined by `\n`, no newline at the end:

       ghast-content/1
       block <block id>
       file <the picture's SHA-256, or nothing>
       why <the why: \r\n and \r made \n, then trimmed>

   Its SHA-256 (lowercase hex) must be the line's `content`.
3. Make the statement: eight lines joined by `\n`, no newline at the end:

       ghast-attest/1
       key <key id>
       account <account id>
       handle <handle>
       block <block id>
       content <content hash>
       at <time, as toISOString writes it>
       prev <the previous line's hash, or 64 zeros>

   Its SHA-256 must be the line's `hash`.
4. Check `sig` (base64url) is an Ed25519 signature of the statement's UTF-8
   bytes by the public key, and that the key's id is the line's `key`.
5. For a whole log (your own): each line's `prev` is the `hash` of the line
   before, the first is 64 zeros, every line is of one account, and `at`
   never goes backwards.

Pin the key: pass the public key you already trust with `--key`, rather
than reading it from the service each time.

## Ghast in a browser

`src/web.ts` wraps the handler. Nothing it does touches a request that
carries `Authorization`, so the desktop app is unchanged.

| | |
|---|---|
| `GET /app/…` | The app's files. The page, the manifest and the worker: `no-cache`. The script and stylesheet are named for their contents and the fonts never change: a year, `immutable`. Icons: a day. Every file has an `ETag`. The page is sent with `default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin` and no camera, microphone or location. Every other file is sent with `default-src 'none'`. |
| `GET /api/web/session` | `{ signedIn, handle?, name?, csrf?, site, app }`. `csrf` is the second value a changing request carries in `x-ghast-csrf`: the first 40 hex of SHA-256 of `ghast-csrf\n<session>`, so it is stored nowhere and ends with the session. |
| `POST /api/web/signup`, `/api/web/login` | As `/api/signup` and `/api/login`, but the session goes into `Set-Cookie: __Host-ghast=…; Path=/; Max-Age=7776000; HttpOnly; Secure; SameSite=Strict` and the answer carries only `csrf`. |
| `POST /api/web/logout` | Ends the session, drops the cookie, and sends `Clear-Site-Data: "cache", "storage"`. |
| `GET /api/arena/v3/channels/:slug`, `…/:slug/contents?per&page`, `GET /api/arena/picture?u=` | Are.na, for the web app's Import from Are.na (`src/arena.ts`), since its page may ask nothing but this address. A narrow pass-through: GET only, signed in, counted per account (`arenaUser`) and caller (`arenaIP`); only a channel and its pages on `api.are.na` (v3), and pictures only from `images.are.na`. Redirects are not followed. Are.na's `X-RateLimit-*` and `Retry-After` come back as they are. A personal access token for a private channel comes in `X-Arena-Token` and goes on as `Authorization: Bearer`; it is never stored, and the log line has no headers. Under test, `GHAST_ARENA_API` points the local server's requests at a stand-in. |
| `POST /web/follow`, `/web/keep` | The two plain forms on a public page for someone signed in (`csrf` as a hidden field). Not signed in: a 303 to `/app/?then=<the page>`, which comes back after signing in. Keep copies the block, and its picture, into the reader's private archive as one new block in Inbox. |

With the cookie, every other `/api/…` request is the same request with the
session as its token. One that changes something (anything but GET and HEAD)
is refused with 403 unless it carries `x-ghast-csrf` for that session and
the browser says it came from this site (`Sec-Fetch-Site: same-origin`, or,
from a browser that sends no such header, an `Origin` naming this host). A
401, signing out everywhere and deleting the account also drop the cookie.

To run it here: `node build.mjs`, then `npm run service` and open
http://localhost:8787/app/. `dev.ts` finds `dist/web` beside itself
(`GHAST_WEB` says where else). On Workers, `[assets]` in `wrangler.toml`
uploads `dist/web` with the Worker; build before deploying.

## The public pages

`src/pages.ts` draws them and `src/feeds.ts` writes what machines read. They
share the website's look (`site/src`): the same colours, type, floating
navigation and footer, with every style inline.

| | |
|---|---|
| `/`, `/explore` | Public rooms, newest change first. |
| Signed in on the web | Every page links to the app (*Open in Ghast*, opening that person or room there). A person's page has a Follow form and a block's page a Keep form for whoever is signed in; those copies are never cached (`no-store`), send no referrer and may post only back here. Nobody signed in sees the same page as before. |
| `/:handle` | A person: their ghost, name, a line in their own words, where from, the plain facts, keepsakes if shown, and their rooms. `?show=kept` lists what they kept from other people instead. |
| `/:handle/:slug` | A room: every block in an even grid, each linking to its own page. |
| `/s/:link` | A room or project shared by link: the same blocks on one read-only page. In no list or feed, `noindex`, never cached, sends no referrer. 404 for anything but the exact link. `/report/s/:link` reports it. |
| `/:handle/:slug/:block` | One block: the picture large, the owner's why, its facts, the public rooms of other people who connected it, and the blocks before and after it. |
| `/:handle/feed.json`, `/:handle/feed.xml` | JSON Feed 1.1 and RSS 2.0 of the sixty newest blocks in all of a person's public rooms. |
| `/:handle/:slug/feed.json`, `.xml` | The same for one room. |
| `/:handle/:slug/process` | A public project's process, when its owner chose to show it. See "The verified process". |
| `/sitemap.xml`, `/robots.txt` | Every public room and its owner (up to 5,000 rooms); the API, the forms and one-time links are disallowed. |

- **Nothing from anywhere else.** Every page is sent with
  `default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'`:
  no scripts at all, and pictures and fonts only from this address. So the
  website's fonts, icon and preview card (`site/public/fonts`, `favicon.svg`,
  `og.png`) are bundled into the Worker and served from `/fonts/...`,
  `/favicon.svg` and `/og.png`. Run without them (as the tests do) and the
  pages fall back to system fonts and ask for none of it.
- **Link previews.** Open Graph and Twitter tags with absolute addresses. The
  picture is real: a block's own picture, a room's first picture, a person's
  newest room's first picture, and `og.png` when there is none. The service
  does not draw a card of its own; that would need an image library.
- **404 and 410.** An address where nothing was ever public answers 404. One
  where something was answers 410 Gone: a room its owner unpublished (only
  the address is remembered, in the `gone` table, until it is published again
  or the account is deleted), a room taken down, a suspended account. The
  page reads the same in each case and never says which. The API still
  answers 404, as the app expects.
- **Caching.** Pages: `max-age=60, stale-while-revalidate=300`. Feeds: five
  minutes. Sitemap and robots: an hour. Pictures and fonts: a year, immutable.
  Forms and the API: `no-store`. Errors: `no-cache`. Everything cacheable has
  an `ETag` and answers 304 to `If-None-Match`.
- **Feeds are ordered by when the thing was made**, which is the only date a
  block has. An old capture added to a room today appears by its old date.

To look at them, run the service here (below), publish a room to it, and open
the address it prints.

## Moderation

Every call carries `Authorization: Bearer $ADMIN_SECRET`.

    GET  /api/admin/reports?status=open            # or dismissed, actioned; ?limit, ?cursor
    POST /api/admin/reports/:id   {"status":"dismissed"}
    POST /api/admin/takedown      {"handle":"mira","slug":"brand","reason":"…","files":true}
    POST /api/admin/restore       {"handle":"mira","slug":"brand"}
    POST /api/admin/suspend       {"handle":"mira","reason":"…"}
    POST /api/admin/unsuspend     {"handle":"mira"}
    POST /api/admin/sweep         # delete stored pictures no room uses and no account owns

A takedown hides the room from everyone but its owner, who is told the reason
and can't publish over it. With `"files": true` its pictures also stop being
served anywhere and can't be uploaded again; the answer says how many were
blocked and how many were deleted from storage. Browsers that already have a
picture keep their copy (pictures are served as never-changing), and so may a
cache in front of the Worker: purge it if one is added. Suspending signs the
account out, refuses sign-in and hides its profile and rooms.

## Security

The trust boundaries, and what is knowingly left open, are in
[SECURITY.md](../../SECURITY.md) at the top of the repository. For whoever
runs this:

- `ADMIN_SECRET` should be long and random (`openssl rand -hex 32`). Wrong
  guesses are counted per address, and an address over the limit is refused
  even with the right secret until the window ends.
- Set `PUBLIC_URL`. Without it, links in emails are built from the address a
  request came to, which off Cloudflare is whatever `Host` the caller sent.
- Emails never contain an account's name or bio, only its handle: an account
  can be made with someone else's address.
- On Workers the forgot-password lookup and email happen after the answer
  (`ctx.waitUntil`), so the answer's timing says nothing. The local server
  waits for them.
- Workers Logs may keep full request addresses, including the token in a
  `/verify` or `/reset` link. The service's own log line never has it.

## Migrations

`migrations/` holds numbered SQL files; `schema.sql` is the whole current
schema, for reading and for making a new database in one go (its last line
marks every migration as applied). A test checks the two agree.

The runner (`src/migrate.ts`) applies what a database hasn't had yet, one file
per transaction, and records it in `_migrations`. The Worker runs it the first
time it handles a request after starting, so `wrangler deploy` is the whole
release; the local server runs it at start. A database from before migrations
existed is brought up to date the same way.

To change the schema:

1. Add `migrations/000N_what.sql`. One statement per semicolon, comments on
   their own lines. Never edit a file that has been applied anywhere.
2. Add it to the list at the top of `src/worker.ts`.
3. Make the same change in `schema.sql` and add the id to its last line.

## The log

One JSON line per request: time, method, path, status, milliseconds, a short
hash of the caller's address, and the handle when signed in. Never the query
string (emailed links carry their token there), headers, bodies, passwords,
tokens, email addresses or the address itself. `[observability]` in
`wrangler.toml` keeps the lines in Workers Logs. Rate-limit counters are
keyed by the same kind of hash, not by address.

## Not there yet

- Email has never been sent for real from here: the Resend adapter is tested
  against a stand-in, and no key or sending domain is set up. Until one is,
  addresses stay unconfirmed and a forgotten password can't be recovered.
- Changing the email address on an account.
- The admin side is an API only; there is no screen for it, and nobody is
  notified when a report arrives. Someone has to look.
- Rate limits count in D1, a write per counted request. Fine at this size;
  Cloudflare's own rate limiting in front is still worth having before a
  launch, and nothing here stops a flood of reads.
- Workers' free plan allows fifty calls out per request. Listing and
  publishing now stay well under it, but deleting pictures is done forty at a
  time, so storage freed by a large room or a deleted account is reclaimed
  over later requests (or by `/api/admin/sweep`).
- No comments, and no private or invite-only rooms: a room is public or it's only on your computer.
- Teams: no payment provider (see "Ghast for teams"), no SAML, no SCIM, no
  email to a member when they are removed, and a picture in a team's space
  larger than one part (8 MB) is listed with its title but not served.
