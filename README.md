# Ghast

**Keep why you designed it that way.**
Your reasons add up to your own standards.

Ghast is a free, open-source archive for designers and artists — and for anyone inspired by art, design, collecting, building a brand or following their own identity. Save the work and references you care about in one tap, with an optional line about why. Over time those lines — and the descriptions on your projects — become your standards: the principles you hold to, the colours and type you keep choosing, the decisions you made and the dead ends you won't repeat, each one traced back to the work it came from.

![A project in Ghast (Light)](ghast/docs/project.png)

| | |
|---|---|
| ![Dark](ghast/docs/dark.png) | ![Dusk](ghast/docs/dusk.png) |
| ![Dawn](ghast/docs/dawn.png) | ![Standards](ghast/docs/standards.png) |
| ![Block detail](ghast/docs/block.png) | ![Settings and custom themes](ghast/docs/settings.png) |

| Phone | Add sheet |
|---|---|
| ![Phone dark](ghast/docs/phone-dark.png) | ![Phone add sheet](ghast/docs/phone-add.png) |

- **Keep without friction.** Save images, video, files, notes, voice notes or rich click-to-play links (YouTube, Vimeo, TikTok, Figma, Spotify, articles and more) in one tap. Add a why in the same moment or leave it for later; a project's own description counts as the why for everything inside it.
- **Bring your existing archive.** Import channels from Are.na or import any local folder — each subfolder becomes a project with its files' original dates kept.
- **Stay consistent.** A Standards page for every project and for all your work, written from your own captures and reasons. No questionnaire, no template.
- **One presentation, four themes plus custom.** A content-first square grid, framed plain-text blocks and serif whys across Light, Dark, Dusk, Dawn, System, or a restrained custom theme locked to quiet paper tones and WCAG AA contrast.
- **Publish what you make.** Rooms and pages that look like the work, with the process behind it if you choose, signed as yours.
- **Give your agents your standards.** Claude Code, Cursor or any MCP client reads your design memory, with a token you can revoke and a record of every read.

## Pricing

- **Ghast is free.** No subscriptions, no feed, no likes, no counts.
- **Your desktop library is unlimited**, because it lives as plain files on your own disk.
- **Synced storage** includes 10 GB free when you sign in. Extra synced storage beyond the free allowance will be billed at what it costs us, with nothing on top (coming soon).

Mac, Windows, Linux, the web and Android (including sharing straight into Ghast from other apps).

## What's here

| Folder | What |
|---|---|
| [`ghast/`](ghast) | The app (Electron, React, TypeScript), its web build, the agent server, and the hosted service (`ghast/service`, a Cloudflare Worker with D1 and KV). Start with [`ghast/README.md`](ghast/README.md). |
| [`android/`](android) | The Android app shell (Capacitor) with native share-sheet capture into Ghast. |
| [`site/`](site) | The website: hand-written HTML and CSS, built by one Node script. See [`site/README.md`](site/README.md). |
| [`Resources/Demo/`](Resources/Demo) | The example projects that ship with the app. |
| [`docs/`](docs) | Research on the field: what other tools do, where they fall short, and what designers are building for themselves. |

The design rules live with the app: [`ghast/docs/TASTE.md`](ghast/docs/TASTE.md) (the bar, and decisions on UI and motion), [`BRAND.md`](ghast/docs/BRAND.md), [`MOTION.md`](ghast/docs/MOTION.md), [`POSITIONING.md`](ghast/docs/POSITIONING.md).

## Run it

```
cd ghast
npm install
npm start          # the app
npm test           # unit tests
node build.mjs     # build
```

The website: `node site/build.mjs`, then open `site/public/index.html` through any static server.

## Deploy

The service and web app deploy to Cloudflare from `ghast/service` (`npx wrangler deploy` after `node build.mjs` in `ghast/`). The website is served by a small Worker (`site/worker`) from a KV namespace: `node site/worker/upload.mjs`, then `npx wrangler deploy` in `site/worker`. Pushing to `main` deploys both through GitHub Actions once the repository has `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.

## Licence

MIT. See [LICENSE](LICENSE).
