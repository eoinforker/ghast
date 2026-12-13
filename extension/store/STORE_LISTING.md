# Ghast Browser Extension: Store Submission Kit

Ready-to-paste metadata, listing copy, permission justifications, privacy declarations, and submission checklists for the **Chrome Web Store** (Chrome, Arc, Brave, Edge) and **Firefox Add-ons (AMO)**.

---

## Listing Metadata

- **Extension Name:** `Ghast: Keep what you love`
- **Version:** `1.3.0`
- **Short Summary (113 / 132 chars):**
  `Hover any image or right-click any image, quote, or link to save it straight into your private Ghast collections.`
- **Chrome Web Store Category:** `Workflow & Planning` (or `Productivity`)
- **Firefox AMO Categories:** `Bookmarks`, `Photos, Music & Videos`
- **Homepage / Website URL:** `https://ghast-site.eoinfr7.workers.dev/`
- **Privacy Policy URL:** `https://ghast-site.eoinfr7.workers.dev/privacy/`
- **Support Email:** `hello@ghast.app`
- **Support URL:** `https://ghast-site.eoinfr7.workers.dev/download/#extension`
- **Firefox Gecko Add-on ID:** `ghast-clipper@eoinforker.dev` (`strict_min_version: 121.0`)

---

## Full Store Description

Save images, quotes, links, and full pages straight into your private Ghast library without breaking your reading flow.

Ghast is a calm visual library, spatial board, and digital garden for the things you collect. The browser extension connects your desktop browser directly to your collections so every reference lands in the right place along with a line on why it caught your eye.

### Ways to clip

- **Hover any image:** Click the quiet `+ Keep` pill in the top-right corner of any photograph or artwork to save it immediately (can be turned off anytime in the popup).
- **Toolbar clipper (`Alt+Shift+S` on Windows/Linux, `Ctrl+Shift+S` on macOS):** Pick or create a collection, keep the page's featured image, and jot down a one-line "Why this?" note. Press `Enter` to save immediately.
- **Right-click anything:** Save an image, highlighted quote, link, or current page directly to your last-used collection.
- **Instant visual feedback:** The extension badge flashes a green check mark when your item is safely synced.

### Built to stay quiet and private

- Private by default: everything you clip goes directly to your own Ghast account (or your own self-hosted Ghast server).
- No ads, no tracking scripts, no analytics beacons, and no browsing history collection.
- Lightweight Manifest V3 extension with zero remote code and Shadow DOM isolation so the hover pill never alters page layouts.
- Works seamlessly with Ghast on macOS, iOS, Android, and the web, with static HTML export whenever you want to take your archive with you.

---

## Single-Purpose Description (Chrome Web Store Privacy Tab)

> Allows signed-in Ghast users to save web images, highlighted quotes, links, and pages (with an optional personal note) into their private Ghast collections via the toolbar popup, right-click context menu, keyboard shortcut, or image hover button.

---

## Permission Justifications (Chrome Web Store & Firefox AMO Reviewers)

### `activeTab`
Used only when the user explicitly clicks the Ghast toolbar icon or presses the keyboard shortcut (`Alt+Shift+S` / `Ctrl+Shift+S`) to read the active tab's URL and page title so the clipper popup can prefill the item being saved.

### `storage`
Stores user preferences locally in `chrome.storage.local`: the user's Ghast session token, handle, server host URL (defaulting to `https://ghast.eoinfr7.workers.dev`), last-used collection name, cached list of collection names, generated extension device ID, and the hover-save toggle preference. No browsing history is stored.

### `contextMenus`
Registers four right-click menu items (`Save image to Ghast`, `Save quote to Ghast`, `Save link to Ghast`, and `Save page to Ghast`) so users can clip content directly from the browser context menu.

### `scripting`
Invoked on demand only when the user opens the toolbar popup on an `http://` or `https://` tab. Runs a small read-only function on the active tab to read `og:image`, `twitter:image`, or the largest visible raster image URL and `og:title` so the user can preview and optionally attach the page's featured image. Never injects remote scripts or modifies page DOM during this inspection.

### Host Permissions (`https://ghast.eoinfr7.workers.dev/*`, `https://*/*`, `http://*/*`)
- `https://ghast.eoinfr7.workers.dev/*`: Required to authenticate the user (`/api/login`, `/api/logout`), list their collections (`/api/sync/pull`), upload clipped image blobs (`/api/sync/blobs/missing`, `/api/sync/blobs/:hash/:part`), and save clipped entries (`/api/sync/push`).
- `https://*/*` and `http://*/*`: Required for two user-initiated features: (1) injecting `content.js` to display the optional Shadow DOM `+ Keep` hover pill on qualifying images across the web (which users can toggle off in the popup), and (2) fetching the raw bytes of an image the user explicitly chooses to clip in the service worker (`background.js`) so the image can be saved as a private archive copy even if the third-party host uses hotlink protection or restricts CORS. The extension never reads cookies, never scrapes pages automatically, and never transmits data unless the user explicitly initiates a clip.

### Remote Code Declaration
**No remote code is used.** All JavaScript (`background.js`, `content.js`, `popup.js`), HTML (`popup.html`), CSS, and PNG icons are bundled directly inside the extension package. No `eval()`, `new Function()`, or remotely hosted scripts are loaded.

### Data Usage / Privacy Practices Disclosure
- **User data collected:** Authentication credentials (sent directly to the user's chosen Ghast server on sign-in to obtain a session token) and user-selected website content (URLs, titles, selected quotes, and images that the user explicitly clicks to save).
- **Data NOT collected:** Browsing history, keystrokes, analytics, telemetry, financial data, health data, or location data.
- **Certifications:** Data is never sold to third parties, never used for advertising or profiling, and never used outside the extension's single clipping purpose.

---

## Promotional Assets Included (`extension/store/`)

| File | Dimensions | Store Slot |
| --- | --- | --- |
| `extension/icons/icon128.png` | `128 x 128` | Store listing icon (Chrome Web Store & Firefox AMO) |
| `extension/store/promo-1-clip.png` | `1280 x 800` | Screenshot 1: Hover `+ Keep` pill & toolbar clipper popup |
| `extension/store/promo-2-board.png` | `1280 x 800` | Screenshot 2: Clipped items landing in the Ghast library |
| `extension/store/promo-tile-440x280.png` | `440 x 280` | Chrome Web Store small promo tile |

---

## 5-Step Submission Guide

### Chrome Web Store (Chrome, Arc, Brave, Edge)

1. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) and click **New Item**.
2. Upload `site/public/downloads/ghast-extension.zip` (Manifest V3 clean package with `manifest.json` at the archive root and `browser_specific_settings` stripped for zero warnings).
3. On the **Store listing** tab, paste the Name, Summary, and Full Description from above, select category **Workflow & Planning**, upload `extension/icons/icon128.png`, `promo-1-clip.png`, `promo-2-board.png`, and `promo-tile-440x280.png`, and set the homepage and support email (`hello@ghast.app`).
4. On the **Privacy practices** tab, paste the Single-Purpose Description and each Permission Justification above, select **No, I am not using remote code**, declare the Privacy Policy URL (`https://ghast-site.eoinfr7.workers.dev/privacy/`), and check the three data-use compliance boxes.
5. Click **Save draft**, verify there are zero validation warnings, and click **Submit for review**.

### Firefox Add-ons (AMO)

1. Open the [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) and click **Submit a New Add-on** -> **On this site**.
2. Upload `site/public/downloads/ghast-extension-firefox.zip` (includes `browser_specific_settings.gecko` with ID `ghast-clipper@eoinforker.dev`, `strict_min_version: 121.0`, and MV3 `background.scripts` for clean Firefox 121+ validation).
3. When asked whether source code requires build steps, select **No** (all JS/HTML/CSS is human-readable and unminified).
4. Paste the Name, Summary, Full Description, Categories, Privacy Policy URL (`https://ghast-site.eoinfr7.workers.dev/privacy/`), and Support Email (`hello@ghast.app`), and upload `promo-1-clip.png` and `promo-2-board.png` as screenshots.
5. Review the automated linter summary (0 errors expected) and click **Submit Version** for AMO review.
