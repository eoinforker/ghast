<div align="center">
  <img src="ghast/assets/icon-256.png" alt="The Ghast mark: a quiet white ghost silhouette on a deep ink tile" width="72" height="72" />
  <h1>ghast</h1>
  <p><strong>Keep why you designed it that way.</strong></p>
  <p>Save the work, notes, and references you care about with one line about why.<br />Over time those lines add up to your own standards, a personal digital garden, and a design memory your agents can read.</p>
  <p>
    <a href="#what-it-is">What it is</a> &middot;
    <a href="#what-you-get">What you get</a> &middot;
    <a href="#themes-and-surfaces">Themes</a> &middot;
    <a href="#personal-garden">Personal garden</a> &middot;
    <a href="#working-on-it">Working on it</a> &middot;
    <a href="#deploy">Deploy</a>
  </p>
</div>

<br />

<p align="center">
  <img src="ghast/docs/project.png" alt="A project in Ghast (Light): Glasshouse" width="100%" />
  <br />
  <sub><em>A project in Ghast: the work at its own shape, your why in italics underneath, and the standards your reasons add up to.</em></sub>
</p>

## What it is

Ghast is a free, local-first archive and digital garden for designers, artists, writers, and makers — anyone collecting references, keeping a studio notebook, or building a body of work with a point of view.

Capture images, video, notes, voice notes, or rich links in one tap, with an optional line about why. Over time those lines — together with your project descriptions — become your **Standards**: the principles you hold to, the colours and type you keep returning to, the decisions you made, and the dead ends you won’t repeat, each traced back to the work it came from.

Everything lives as plain files on your own computer. There are no feeds, no follower counts, no likes, and no ads. An optional account adds private sync across devices and lets you publish rooms or a standalone personal garden on the web. Open source under the MIT licence.

**Why people switch:** the library on your own disk has no limit and costs nothing; 10 GB syncs
free, and storage beyond that is billed at cost with the price shown first. Every capture can carry
one line about why, and those lines become your own standards. Nothing is held back for a paid plan,
and nothing is counted on your page.

## What you get

| Surface | What it does |
|---|---|
| **Blocks & whys** | Save pictures, video, notes, files, or click-to-play links (YouTube, Vimeo, Figma, Spotify, articles, and more) in one tap, or hand a link in from outside with `ghast://save?url=…&why=…`. Write a why in the moment or during a quiet weekly look-back. |
| **Standards** | Automatically distilled from your own captures and reasons — per project and across your whole library. No questionnaire, no template. |
| **Digital garden** | Grow notes across `Seed`, `Growing`, and `Evergreen` stages with `[[Title]]` bidirectional links, a gallery Index, and an architectural studio Map. |
| **Notes on published work** | A signed-in person leaves one line under a published collection, with their handle, and no counts. Plain forms, no scripts. |
| **Slides** | Any collection as one capture at a time, at its own shape, the why under it, arrows to move. |
| **Standalone personal site** | Turn your public profile into your own quiet site (`Name · Rooms · Garden · Feed`) with readable essay pages, drop-in room embeds, and one-click static `garden.html` export. |
| **Design memory (MCP)** | Connect Claude Code, Cursor, or any MCP client to your standards and cited captures — local or over HTTPS, with revocable tokens and a read log. |
| **Import & own** | Bring in public Are.na channels or any local folder (preserving original dates). Export plain files or a standalone HTML garden anytime. |

## Against what people use now

| | Are.na | Cosmos | Pinterest | Ghast |
|---|---|---|---|---|
| The model | Channels of blocks | Clusters of images | Boards and a feed | Collections, each capture with its why |
| The reason kept | Caption | None | None | One line, per capture, distilled into standards |
| Where it lives | Their server | Their server | Their server | Plain files on your disk, synced if you want |
| Publishing | Channel page, RSS | Cluster page | Profile | Room, garden, standards page, RSS/JSON, embed, static export |
| For your tools | Public API | GraphQL | None | MCP, with tokens you can revoke and a read log |
| What it costs | Free / paid | Free / subscription | Ads | Free; storage beyond 10 GB at cost |

## Themes and surfaces

Four distinct paper stocks — **Light** (gallery white & emerald), **Dark** (obsidian & mint), **Dusk** (twilight slate & warm amber), and **Dawn** (archival linen & terracotta) — plus **System** and restrained custom paper/accent tuning locked to WCAG AA contrast.

| | |
|---|---|
| ![Explore, light](ghast/docs/explore-light.png) | ![Explore, dark](ghast/docs/explore-dark.png) |
| ![Explore on a phone](ghast/docs/explore-phone.png) | ![The gate](ghast/docs/gate-light.png) |
| ![A project in the light paper](ghast/docs/project.png) | ![Dark](ghast/docs/dark.png) |
| ![Dusk](ghast/docs/dusk.png) | ![Dawn](ghast/docs/dawn.png) |
| ![Standards](ghast/docs/standards.png) | ![Onboarding](ghast/docs/onboarding-you.png) |
| ![What do you make](ghast/docs/onboarding-make.png) | ![Streamlined settings](ghast/docs/settings.png) |

## Personal garden

Publish rooms or turn on **Standalone site mode** to present your work and writing as your own calm publication — an Evergreen editorial shelf paired with a ruled Growing & Seeds ledger, zero scripts, and zero vanity metrics.

![Personal garden standalone page](ghast/docs/garden.png)

| Phone (Dark) | Phone add sheet |
|---|---|
| ![Phone dark](ghast/docs/phone-dark.png) | ![Phone add sheet](ghast/docs/phone-add.png) |

## Pricing

- **Ghast is free.** No subscriptions, no feeds, no likes, no follower counts.
- **Your desktop library is unlimited**, stored as plain files on your own disk.
- **Synced storage** includes 10 GB free when you sign in. Extra synced storage beyond the free allowance will be billed at cost with nothing on top (coming soon).

Available for macOS, Windows, Linux, the web, and Android (including native share-sheet capture).

## Working on it

| Folder | What |
|---|---|
| [`ghast/`](ghast) | The app (Electron, React 19, TypeScript), its browser build, the local MCP agent server, and the hosted service (`ghast/service`, a Cloudflare Worker with D1 and KV). Start with [`ghast/README.md`](ghast/README.md). |
| [`android/`](android) | The Android app shell (Capacitor) with native share-sheet capture into Ghast. |
| [`site/`](site) | The marketing site: hand-written HTML and CSS built by one Node script. See [`site/README.md`](site/README.md). |
| [`Resources/Demo/`](Resources/Demo) | The example projects that ship with the app. |
| [`docs/`](docs) | Field research and design notes. |

The craft and architecture rules live with the app: [`ghast/docs/TASTE.md`](ghast/docs/TASTE.md), [`BRAND.md`](ghast/docs/BRAND.md), [`MOTION.md`](ghast/docs/MOTION.md), and [`ARCHITECTURE.md`](ghast/docs/ARCHITECTURE.md).

The market work sits beside them: [`MARKET.md`](ghast/docs/MARKET.md) (the proposition, the
comparison, what makes it memorable), [`COMPETITIVE.md`](ghast/docs/COMPETITIVE.md) (what the
shipped Are.na, Cosmos and Pinterest apps can do and how we answer it), [`SURFACES.md`](ghast/docs/SURFACES.md)
(every screen, motion and asset, judged against the best reference), and
[`COMPARISON.md`](ghast/docs/COMPARISON.md) (the same screens side by side).

### Run it

Needs Node 22 or later:

```bash
cd ghast
npm install
npm start          # build and open the desktop app
npm test           # unit & craft test suites (vitest)
npm run typecheck  # tsc --noEmit
npm run build      # bundle desktop, service, MCP, and web app
```

The marketing site:

```bash
node site/build.mjs
```

Then serve `site/public/` through any static server.

## Deploy

The hosted service and web app deploy to Cloudflare from `ghast/service` (`npx wrangler deploy` after `node build.mjs` in `ghast/`). The marketing site deploys via `site/worker` (`node site/worker/upload.mjs`, then `npx wrangler deploy` in `site/worker`). Pushing to `main` deploys both through GitHub Actions once `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets are configured.

## Licence

MIT. See [LICENSE](LICENSE).

<p align="center">
  <sub>ghast &middot; keep why you made it that way.</sub>
</p>
