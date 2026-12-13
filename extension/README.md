# Ghast Browser Extension (Manifest V3)

Hover any image or right-click any image, quote, link, or page anywhere on the web to save it straight into your private Ghast collections, or open the Ghast clipper from your toolbar (`Alt+Shift+S` on Windows/Linux, `Ctrl+Shift+S` on macOS) to save the current page with its featured image and a one-line why.

## Install in Chrome, Arc, Brave, or Edge

1. Unzip `ghast-extension.zip` into a folder, then open `chrome://extensions` (`arc://extensions`, `brave://extensions`, or `edge://extensions`).
2. Turn on **Developer mode** in the top right.
3. Click **Load unpacked** and select the unzipped folder containing `manifest.json`.

Click the Ghast icon in your toolbar to sign in once. Your collections sync automatically, and your last-used collection is remembered for right-click and hover saves.

## Install in Firefox

1. Unzip `ghast-extension-firefox.zip` and open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Select `manifest.json` inside the unzipped folder.

## What you can save

- **Hover any image** -> click **+ Keep** in the top-right corner for instant one-tap saving (can be toggled in the toolbar popup)
- **Right-click an image** -> *Save image to Ghast* (uploads PNG, JPEG, WebP, or GIF directly to your private archive)
- **Highlight text & right-click** -> *Save quote to Ghast*
- **Right-click a link** -> *Save link to Ghast*
- **Right-click any page** -> *Save page to Ghast*
- **Toolbar icon or `Alt+Shift+S` (`Ctrl+Shift+S` on Mac)** -> pick or create a collection, keep the page's featured image, and add a one-line why (`Enter` saves immediately)

## Store submission kit

Ready-to-paste Chrome Web Store and Firefox Add-ons (AMO) listing copy, permission justifications, and promotional assets live in `extension/store/`.
