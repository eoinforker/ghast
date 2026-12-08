# Ghast

**Keep why you designed it that way.**
Your reasons add up to your own standards.

Ghast is a free, open-source app for designers. Capture your work as it happens, with one line about why. Over time those lines become your standards: the principles you hold to, the colours and type you keep choosing, the decisions you made and the dead ends you won't repeat, each one traced back to the work it came from.

- **Stay consistent.** A Standards page for every project and for all your work, written from your own captures and reasons. No questionnaire, no template.
- **Write down how you work, while you work.** Double-tap a key, draw round anything, say why. Directions, decisions and dead ends are kept as you go.
- **Publish what you make.** Rooms and pages that look like the work, with the process behind it if you choose, signed as yours.
- **Give your agents your standards.** Claude Code, Cursor or any MCP client reads your design memory, with a token you can revoke and a record of every read.

Mac, Windows, Linux and the web. Your files stay on your computer; your account keeps a private copy only if you sign in. No feed, no likes, no counts.

## What's here

| Folder | What |
|---|---|
| [`ghast/`](ghast) | The app (Electron, React, TypeScript), its web build, the agent server, and the hosted service (`ghast/service`, a Cloudflare Worker with D1 and KV). Start with [`ghast/README.md`](ghast/README.md). |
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
