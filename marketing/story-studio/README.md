# Ghast Story Studio

Programmatic Instagram Story (`1080x1920`) and Feed Carousel (`1080x1350`) generator built with `playwright-core` and local Chromium.

Every asset renders directly from HTML/CSS using Ghast's real typography (`ABC Diatype` and `Paper Mono` from `site/public/fonts/`), Ghast's real Ghost mark SVG, and uncropped high-resolution photography from `site/public/photos/`.

## Usage

Render all 5 launch assets into `marketing/story-studio/out/`:

```bash
node marketing/story-studio/generate.mjs
```

Render a single asset while iterating:

```bash
node marketing/story-studio/generate.mjs --only=02-story-taste-drop
```

Write to a custom output folder without copying to the scratch launch-kit directory:

```bash
node marketing/story-studio/generate.mjs --out=./preview --no-copy
```

## Launch Assets

| File | Format | Purpose |
| --- | --- | --- |
| `01-story-wedge.png` | `1080x1920` (9:16) | Obsidian competitive wedge manifesto + nocturnal 3-frame strip |
| `02-story-taste-drop.png` | `1080x1920` (9:16) | Warm Paper asymmetric 4-photo gallery + sampled hex colour swatches |
| `03-story-garden.png` | `1080x1920` (9:16) | Deep studio Obsidian spatial board / live digital garden + `@handle` pill |
| `04-carousel-cover.png` | `1080x1350` (4:5) | Editorial launch carousel slide 1 with uncropped diptych |
| `05-carousel-compare.png` | `1080x1350` (4:5) | Warm Paper & Obsidian comparison table (Ghast vs. Cosmos, Are.na, Pinterest) |

## Design System

- **Obsidian:** `#0f0f0e`
- **Warm Paper:** `#f6f4ef`
- **Malachite Accent:** `#0c7a57` (on paper), `#13a876` (on obsidian)
- **Display Typography:** lowercase `ABC Diatype` Medium (`-0.038em` to `-0.042em` tracking)
- **Metadata / Swatches / URLs:** `Paper Mono`
- **Photography:** exact natural aspect ratios preserved with crisp 1px subtle hairlines and generous museum margins
