#!/usr/bin/env node
/**
 * Ghast Story Studio
 * Programmatic editorial Instagram Story (1080x1920) & Carousel (1080x1350) renderer.
 *
 * Uses Playwright + local Chromium to render museum-grade PNGs directly from HTML/CSS
 * using Ghast's real ABC Diatype & Paper Mono fonts, Ghost mark SVG, and real high-res photography.
 *
 * Usage:
 *   node marketing/story-studio/generate.mjs
 *   node marketing/story-studio/generate.mjs --only=01-story-wedge
 *   node marketing/story-studio/generate.mjs --out=/custom/out/dir
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SITE_PUBLIC = path.join(REPO_ROOT, 'site', 'public');
const DEFAULT_OUT_DIR = path.join(__dirname, 'out');
const LAUNCH_KIT_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/6df3f6ee-38e0-48ca-933b-68ecff507c62/scratch/launch-kit';

const PLAYWRIGHT_CORE_PATH = path.join(
  REPO_ROOT,
  'ghast',
  'node_modules',
  'playwright-core',
  'index.mjs'
);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

const GHOST_MARK_PATH =
  'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2ZM46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z';

function ghostSvg(size = 32, color = 'currentColor') {
  const height = Math.round((size * 108) / 104);
  return `<svg width="${size}" height="${height}" viewBox="8 4 104 108" fill="none" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${GHOST_MARK_PATH}"/></svg>`;
}

function findChromiumExecutable() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }

  // Prefer Playwright-bundled Chromium when installed in /opt/ms-playwright
  const msPlaywrightDir = '/opt/ms-playwright';
  if (fs.existsSync(msPlaywrightDir)) {
    const entries = fs
      .readdirSync(msPlaywrightDir)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const entry of entries) {
      const candidate = path.join(msPlaywrightDir, entry, 'chrome-linux64', 'chrome');
      if (fs.existsSync(candidate)) return candidate;
      const alt = path.join(msPlaywrightDir, entry, 'chrome-linux', 'chrome');
      if (fs.existsSync(alt)) return alt;
    }
  }

  const fallbacks = [
    '/usr/bin/google-chrome',
    '/opt/google/chrome/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const bin of fallbacks) {
    if (fs.existsSync(bin)) return bin;
  }
  return undefined;
}

function baseDocument({ width, height, title, extraCss, bodyHtml }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  @font-face {
    font-family: 'ABC Diatype';
    src: url('/fonts/diatype-regular.woff2') format('woff2');
    font-weight: 400;
    font-style: normal;
    font-display: block;
  }
  @font-face {
    font-family: 'ABC Diatype';
    src: url('/fonts/diatype-medium.woff2') format('woff2');
    font-weight: 500;
    font-style: normal;
    font-display: block;
  }
  @font-face {
    font-family: 'Paper Mono';
    src: url('/fonts/paper-mono.woff2') format('woff2');
    font-weight: 400;
    font-style: normal;
    font-display: block;
  }

  :root {
    --obsidian: #0f0f0e;
    --obsidian-elev: #151513;
    --obsidian-card: #191916;
    --paper: #f6f4ef;
    --paper-soft: #edeae2;
    --malachite: #0c7a57;
    --malachite-bright: #13a876;

    --ink-light: #f6f4ef;
    --ink-light-2: rgba(246, 244, 239, 0.64);
    --ink-light-3: rgba(246, 244, 239, 0.40);
    --line-light: rgba(246, 244, 239, 0.13);

    --ink-dark: #0f0f0e;
    --ink-dark-2: rgba(15, 15, 14, 0.60);
    --ink-dark-3: rgba(15, 15, 14, 0.38);
    --line-dark: rgba(15, 15, 14, 0.13);

    --sans: 'ABC Diatype', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif;
    --mono: 'Paper Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    font-family: var(--sans);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    text-rendering: geometricPrecision;
  }

  img {
    display: block;
    max-width: 100%;
  }

  .brand-lockup {
    display: inline-flex;
    align-items: center;
    gap: 12px;
  }

  .brand-name {
    font-family: var(--sans);
    font-weight: 500;
    font-size: 28px;
    letter-spacing: -0.035em;
    line-height: 1;
    transform: translateY(-1px);
  }

  .mono-label {
    font-family: var(--mono);
    font-size: 16px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    line-height: 1;
  }

  .dot-live {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--malachite-bright);
    flex-shrink: 0;
  }

  ${extraCss}
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

/**
 * 1. 01-story-wedge.png (1080x1920)
 * Obsidian editorial typography + Ghost mark + subtle 3-frame nocturnal film strip.
 */
function renderStoryWedge() {
  return baseDocument({
    width: 1080,
    height: 1920,
    title: '01 Story Wedge',
    extraCss: `
      body {
        background: var(--obsidian);
        color: var(--ink-light);
        padding: 156px 84px 156px 84px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 28px;
        border-bottom: 1px solid var(--line-light);
      }

      .topbar-meta {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        color: var(--ink-light-3);
      }

      .middle {
        display: flex;
        flex-direction: column;
        gap: 78px;
      }

      .wedge-list {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      .wedge-line {
        font-size: 41px;
        font-weight: 400;
        line-height: 1.24;
        letter-spacing: -0.025em;
        color: var(--ink-light-2);
      }

      .wedge-line strong {
        font-weight: 500;
        color: var(--ink-light);
      }

      .hero-block {
        display: flex;
        flex-direction: column;
        gap: 34px;
      }

      .accent-rule {
        width: 56px;
        height: 2px;
        background: var(--malachite-bright);
      }

      .hero-headline {
        font-size: 120px;
        font-weight: 500;
        line-height: 0.99;
        letter-spacing: -0.042em;
        color: var(--ink-light);
      }

      .hero-headline .period {
        color: var(--malachite-bright);
      }

      .film-strip {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 16px;
        padding-top: 12px;
      }

      .film-frame {
        border: 1px solid rgba(246, 244, 239, 0.14);
        background: #080807;
        overflow: hidden;
      }

      .film-frame img {
        width: 100%;
        height: auto;
        aspect-ratio: 3 / 2;
        object-fit: cover;
        filter: saturate(0.94) brightness(1.08) contrast(1.02);
      }

      .footer {
        display: flex;
        flex-direction: column;
        gap: 24px;
        padding-top: 34px;
        border-top: 1px solid var(--line-light);
      }

      .pricing-truth {
        font-size: 32px;
        font-weight: 500;
        line-height: 1.28;
        letter-spacing: -0.025em;
        color: var(--ink-light);
      }

      .pricing-truth .muted {
        display: block;
        margin-top: 6px;
        font-size: 26px;
        color: var(--ink-light-2);
        font-weight: 400;
        letter-spacing: -0.018em;
      }

      .url-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .url-link {
        font-family: var(--mono);
        font-size: 21px;
        letter-spacing: -0.01em;
        color: var(--malachite-bright);
      }

      .platforms {
        font-family: var(--mono);
        font-size: 16px;
        letter-spacing: 0.03em;
        color: var(--ink-light-3);
      }
    `,
    bodyHtml: `
      <header class="topbar">
        <div class="brand-lockup">
          ${ghostSvg(34, '#f6f4ef')}
          <span class="brand-name">ghast</span>
        </div>
        <div class="topbar-meta">
          <span class="mono-label">visual library</span>
        </div>
      </header>

      <main class="middle">
        <div class="wedge-list">
          <p class="wedge-line">Pinterest is <strong>ads.</strong></p>
          <p class="wedge-line">Cosmos added a <strong>Shop tab.</strong></p>
          <p class="wedge-line">Are.na caps at <strong>200 blocks.</strong></p>
        </div>

        <div class="hero-block">
          <div class="accent-rule"></div>
          <h1 class="hero-headline">ghast is just<br/>your work<span class="period">.</span></h1>
        </div>

        <div class="film-strip">
          <div class="film-frame"><img src="/photos/forker-fog-lamps.webp" alt="" /></div>
          <div class="film-frame"><img src="/photos/forker-puddle.webp" alt="" /></div>
          <div class="film-frame"><img src="/photos/forker-fog-walker.webp" alt="" /></div>
        </div>
      </main>

      <footer class="footer">
        <p class="pricing-truth">Notes on every save. Zero ads.<span class="muted">Local-first · 10 GB synced free · $0.05/GB at cost.</span></p>
        <div class="url-row">
          <span class="url-link">ghast.eoinfr7.workers.dev</span>
          <span class="platforms">web · mobile · desktop</span>
        </div>
      </footer>
    `,
  });
}

/**
 * 2. 02-story-taste-drop.png (1080x1920)
 * Warm Paper editorial moodboard showcase with 4 uncropped curated photos in an
 * asymmetric gallery layout, real sampled hex colour swatches underneath, Ghost mark,
 * and "keep what stays with you."
 */
function renderStoryTasteDrop() {
  // Real hex tones sampled directly from the four photographs below
  const swatches = [
    { hex: '#202114', source: 'courtyard' },
    { hex: '#87592D', source: 'window' },
    { hex: '#746B78', source: 'lake' },
    { hex: '#5B8065', source: 'ceramic' },
    { hex: '#D8BE9E', source: 'horizon' },
  ];

  const swatchHtml = swatches
    .map(
      (s) => `
      <div class="swatch">
        <div class="swatch-chip" style="background:${s.hex};"></div>
        <span class="swatch-hex">${s.hex}</span>
      </div>`
    )
    .join('');

  return baseDocument({
    width: 1080,
    height: 1920,
    title: '02 Story Taste Drop',
    extraCss: `
      body {
        background: var(--paper);
        color: var(--ink-dark);
        padding: 146px 78px 146px 78px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--line-dark);
      }

      .topbar-right {
        font-family: var(--mono);
        font-size: 16px;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--ink-dark-3);
      }

      .gallery-stage {
        position: relative;
        width: 924px;
        height: 1038px;
        margin: 0 auto;
      }

      .art-frame {
        position: absolute;
        background: var(--paper-soft);
        border: 1px solid rgba(15, 15, 14, 0.08);
        overflow: hidden;
      }

      .art-frame img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      /* Exact natural aspect ratios preserved (zero awkward cropping):
         forker-courtyard.webp    1280x1600 (0.800) -> 476 x 595
         forker-cafe-window.webp  1280x1600 (0.800) -> 372 x 465
         forker-lake.webp         1600x955  (1.675) -> 516 x 308
         forker-coffee.webp       1200x1600 (0.750) -> 336 x 448
      */
      .frame-courtyard {
        left: 0;
        top: 0;
        width: 476px;
        height: 595px;
      }

      .frame-window {
        right: 0;
        top: 86px;
        width: 372px;
        height: 465px;
      }

      .gallery-note {
        position: absolute;
        right: 0;
        top: 20px;
        width: 372px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-family: var(--mono);
        font-size: 15px;
        letter-spacing: 0.03em;
        color: var(--ink-dark-3);
      }

      .frame-lake {
        left: 0;
        top: 642px;
        width: 516px;
        height: 308px;
      }

      .frame-coffee {
        right: 0;
        top: 590px;
        width: 336px;
        height: 448px;
      }

      .caption-micro {
        position: absolute;
        left: 0;
        top: 974px;
        font-family: var(--mono);
        font-size: 15px;
        letter-spacing: 0.02em;
        color: var(--ink-dark-3);
      }

      .bottom-block {
        display: flex;
        flex-direction: column;
        gap: 34px;
      }

      .swatches-wrap {
        padding-top: 24px;
        border-top: 1px solid var(--line-dark);
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 14px;
      }

      .swatch {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .swatch-chip {
        width: 100%;
        height: 34px;
        border: 1px solid rgba(15, 15, 14, 0.09);
      }

      .swatch-hex {
        font-family: var(--mono);
        font-size: 15px;
        letter-spacing: 0.02em;
        color: var(--ink-dark-2);
      }

      .statement-row {
        display: flex;
        flex-direction: column;
        gap: 24px;
        padding-top: 6px;
      }

      .headline {
        font-size: 78px;
        font-weight: 500;
        line-height: 0.96;
        letter-spacing: -0.038em;
        color: var(--ink-dark);
      }

      .headline .period {
        color: var(--malachite);
      }

      .footer-line {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 20px;
        border-top: 1px solid var(--line-dark);
      }

      .footer-url {
        font-family: var(--mono);
        font-size: 19px;
        color: var(--malachite);
        letter-spacing: -0.01em;
      }

      .footer-tags {
        font-family: var(--mono);
        font-size: 15px;
        color: var(--ink-dark-3);
        letter-spacing: 0.03em;
      }
    `,
    bodyHtml: `
      <header class="topbar">
        <div class="brand-lockup">
          ${ghostSvg(30, '#0f0f0e')}
          <span class="brand-name">ghast</span>
        </div>
        <span class="topbar-right">colour · light · archive</span>
      </header>

      <section class="gallery-stage">
        <div class="gallery-note">
          <span>limestone, sea, mist</span>
          <span>4 stills</span>
        </div>

        <figure class="art-frame frame-courtyard">
          <img src="/photos/forker-courtyard.webp" alt="" />
        </figure>

        <figure class="art-frame frame-window">
          <img src="/photos/forker-cafe-window.webp" alt="" />
        </figure>

        <figure class="art-frame frame-lake">
          <img src="/photos/forker-lake.webp" alt="" />
        </figure>

        <figure class="art-frame frame-coffee">
          <img src="/photos/forker-coffee.webp" alt="" />
        </figure>

        <span class="caption-micro">uncropped proportions · searched by colour</span>
      </section>

      <section class="bottom-block">
        <div class="swatches-wrap">
          ${swatchHtml}
        </div>

        <div class="statement-row">
          <h1 class="headline">keep what stays<br/>with you<span class="period">.</span></h1>
          <div class="footer-line">
            <span class="footer-url">ghast.eoinfr7.workers.dev</span>
            <span class="footer-tags">free forever · 10 GB synced</span>
          </div>
        </div>
      </section>
    `,
  });
}

/**
 * 3. 03-story-garden.png (1080x1920)
 * Deep studio obsidian showcase of a live Spatial Board / Digital Garden.
 * "arrange a board. publish your garden. own the files." + tilted frames + @handle pill.
 */
function renderStoryGarden() {
  return baseDocument({
    width: 1080,
    height: 1920,
    title: '03 Story Garden',
    extraCss: `
      body {
        background: var(--obsidian);
        color: var(--ink-light);
        padding: 146px 78px 146px 78px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        position: relative;
      }

      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--line-light);
      }

      .status-meta {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        color: var(--ink-light-3);
      }

      .headline-wrap {
        padding-top: 10px;
      }

      .headline {
        font-size: 74px;
        font-weight: 500;
        line-height: 1.04;
        letter-spacing: -0.038em;
        color: var(--ink-light);
      }

      .headline .dim {
        color: var(--ink-light-2);
      }

      .headline .period {
        color: var(--malachite-bright);
      }

      .board-viewport {
        position: relative;
        width: 924px;
        height: 980px;
        background-color: #131311;
        background-image: radial-gradient(rgba(246, 244, 239, 0.10) 1px, transparent 1px);
        background-size: 28px 28px;
        border: 1px solid var(--line-light);
        overflow: hidden;
      }

      .board-chrome {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 52px;
        padding: 0 24px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        border-bottom: 1px solid rgba(246, 244, 239, 0.08);
        background: rgba(15, 15, 14, 0.72);
        z-index: 10;
      }

      .board-title {
        font-family: var(--mono);
        font-size: 15px;
        color: var(--ink-light-2);
        letter-spacing: 0.02em;
      }

      .board-meta {
        font-family: var(--mono);
        font-size: 14px;
        color: var(--ink-light-3);
        letter-spacing: 0.03em;
      }

      .pin-card {
        position: absolute;
        background: #0b0b0a;
        border: 1px solid rgba(246, 244, 239, 0.15);
        box-shadow: 0 22px 48px rgba(0, 0, 0, 0.52);
      }

      .pin-card img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      /* Selected spatial board frame with crisp architectural corner handles */
      .pin-selected {
        border: 1.5px solid var(--malachite-bright);
        box-shadow: 0 28px 64px rgba(0, 0, 0, 0.65);
      }

      .handle {
        position: absolute;
        width: 9px;
        height: 9px;
        background: var(--obsidian);
        border: 1.5px solid var(--malachite-bright);
      }
      .handle.tl { top: -5px; left: -5px; }
      .handle.tr { top: -5px; right: -5px; }
      .handle.bl { bottom: -5px; left: -5px; }
      .handle.br { bottom: -5px; right: -5px; }

      /* Exact natural proportions for every pinned photo:
         forker-moon.webp          1066x1600 (0.666) -> 228 x 342
         forker-puddle.webp        1500x1000 (1.500) -> 324 x 216
         forker-bookshop-door.webp 1066x1600 (0.666) -> 276 x 414
         malachite.webp            1354x922  (1.469) -> 286 x 195
         forker-summit.webp        1500x1600 (0.938) -> 258 x 275
      */
      .pin-moon {
        left: 38px;
        top: 90px;
        width: 228px;
        height: 342px;
        transform: rotate(-2.2deg);
        z-index: 2;
      }

      .pin-puddle {
        right: 38px;
        top: 90px;
        width: 324px;
        height: 216px;
        transform: rotate(1.7deg);
        z-index: 2;
      }

      .pin-door {
        left: 318px;
        top: 266px;
        width: 276px;
        height: 414px;
        transform: rotate(0.3deg);
        z-index: 5;
      }

      .pin-malachite {
        left: 38px;
        bottom: 66px;
        width: 286px;
        height: 195px;
        transform: rotate(-1.5deg);
        z-index: 3;
      }

      .pin-summit {
        right: 38px;
        bottom: 64px;
        width: 258px;
        height: 275px;
        transform: rotate(2.1deg);
        z-index: 4;
      }

      .pin-note {
        position: absolute;
        left: 304px;
        top: 100px;
        width: 214px;
        padding: 18px 20px;
        background: #1a1a17;
        color: var(--ink-light);
        border: 1px solid rgba(246, 244, 239, 0.16);
        transform: rotate(-1.0deg);
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.48);
        z-index: 4;
      }

      .pin-note-text {
        font-family: var(--sans);
        font-size: 18px;
        font-weight: 400;
        line-height: 1.3;
        letter-spacing: -0.015em;
        color: var(--ink-light);
      }

      .pin-note-sub {
        margin-top: 10px;
        font-family: var(--mono);
        font-size: 12px;
        color: var(--malachite-bright);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .bottom-bar {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 24px;
      }

      .handle-row {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .handle-pill {
        display: inline-flex;
        align-items: center;
        gap: 14px;
        padding: 16px 28px;
        border-radius: 999px;
        border: 1px solid rgba(246, 244, 239, 0.22);
        background: rgba(246, 244, 239, 0.05);
      }

      .handle-url {
        font-family: var(--mono);
        font-size: 21px;
        letter-spacing: -0.01em;
        color: var(--ink-light);
      }

      .handle-url .at {
        color: var(--malachite-bright);
      }

      .handle-arrow {
        font-family: var(--mono);
        font-size: 20px;
        color: var(--ink-light-2);
      }

      .bottom-caption {
        font-family: var(--mono);
        font-size: 16px;
        color: var(--ink-light-3);
        letter-spacing: 0.02em;
      }
    `,
    bodyHtml: `
      <header class="topbar">
        <div class="brand-lockup">
          ${ghostSvg(30, '#f6f4ef')}
          <span class="brand-name">ghast</span>
        </div>
        <div class="status-meta">
          <span class="mono-label">spatial board · live garden</span>
        </div>
      </header>

      <section class="headline-wrap">
        <h1 class="headline">
          arrange a board.<br/>
          <span class="dim">publish your garden.</span><br/>
          own the files<span class="period">.</span>
        </h1>
      </section>

      <section class="board-viewport">
        <div class="board-chrome">
          <span class="board-title">nocturne / studio board</span>
          <span class="board-meta">6 items · public</span>
        </div>

        <div class="pin-card pin-moon">
          <img src="/photos/forker-moon.webp" alt="" />
        </div>

        <div class="pin-note">
          <p class="pin-note-text">late light, quiet rooms.</p>
          <p class="pin-note-sub">note · 14 oct</p>
        </div>

        <div class="pin-card pin-puddle">
          <img src="/photos/forker-puddle.webp" alt="" />
        </div>

        <div class="pin-card pin-selected pin-door">
          <img src="/photos/forker-bookshop-door.webp" alt="" />
          <span class="handle tl"></span>
          <span class="handle tr"></span>
          <span class="handle bl"></span>
          <span class="handle br"></span>
        </div>

        <div class="pin-card pin-malachite">
          <img src="/photos/malachite.webp" alt="" />
        </div>

        <div class="pin-card pin-summit">
          <img src="/photos/forker-summit.webp" alt="" />
        </div>
      </section>

      <footer class="bottom-bar">
        <div class="handle-row">
          <div class="handle-pill">
              <span class="handle-url">ghast.eoinfr7.workers.dev/<span class="at">@eoin</span></span>
            <span class="handle-arrow">&#8599;</span>
          </div>
        </div>
        <span class="bottom-caption">open without signup · export every file in one click</span>
      </footer>
    `,
  });
}

/**
 * 4. 04-carousel-cover.png (1080x1350, 4:5 IG Feed Carousel Slide 1)
 * Bold editorial launch cover with real uncropped photography diptych, Ghost mark,
 * and "your visual library, yours for good."
 */
function renderCarouselCover() {
  return baseDocument({
    width: 1080,
    height: 1350,
    title: '04 Carousel Cover',
    extraCss: `
      body {
        background: var(--obsidian);
        color: var(--ink-light);
        padding: 72px 84px 72px 84px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--line-light);
      }

      .topbar-right {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        font-family: var(--mono);
        font-size: 16px;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--malachite-bright);
      }

      /* Museum diptych: exact natural aspect ratios aligned flush at 610px height!
         forker-courtyard.webp     1280x1600 (0.800) -> 488 x 610
         forker-bookshop-door.webp 1066x1600 (0.666) -> 406 x 610
         488 + 18 + 406 = 912px (exact inner column width: 1080 - 168 = 912px!)
      */
      .diptych {
        display: flex;
        gap: 18px;
        width: 912px;
        height: 610px;
      }

      .diptych-left {
        width: 488px;
        height: 610px;
        border: 1px solid rgba(246, 244, 239, 0.11);
        overflow: hidden;
      }

      .diptych-right {
        width: 406px;
        height: 610px;
        border: 1px solid rgba(246, 244, 239, 0.11);
        overflow: hidden;
      }

      .diptych img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .headline-section {
        display: flex;
        flex-direction: column;
        gap: 28px;
        padding-top: 10px;
      }

      .headline {
        font-size: 98px;
        font-weight: 500;
        line-height: 0.99;
        letter-spacing: -0.042em;
        color: var(--ink-light);
      }

      .headline .period {
        color: var(--malachite-bright);
      }

      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 26px;
        border-top: 1px solid var(--line-light);
      }

      .footer-copy {
        font-size: 22px;
        font-weight: 400;
        letter-spacing: -0.015em;
        color: var(--ink-light-2);
      }

      .swipe-cue {
        font-family: var(--mono);
        font-size: 18px;
        letter-spacing: 0.02em;
        color: var(--malachite-bright);
      }
    `,
    bodyHtml: `
      <header class="topbar">
        <div class="brand-lockup">
          ${ghostSvg(34, '#f6f4ef')}
          <span class="brand-name">ghast</span>
        </div>
        <span class="topbar-right">
          <span>local-first · zero ads</span>
        </span>
      </header>

      <section class="diptych">
        <figure class="diptych-left">
          <img src="/photos/forker-courtyard.webp" alt="" />
        </figure>
        <figure class="diptych-right">
          <img src="/photos/forker-bookshop-door.webp" alt="" />
        </figure>
      </section>

      <section class="headline-section">
        <h1 class="headline">your visual library,<br/>yours for good<span class="period">.</span></h1>
      </section>

      <footer class="footer">
        <span class="footer-copy">notes on every save · no shop tab · 10 GB synced free</span>
        <span class="swipe-cue">compare &#8594;</span>
      </footer>
    `,
  });
}

/**
 * 5. 05-carousel-compare.png (1080x1350, 4:5 IG Feed Carousel Slide 2)
 * Warm Paper & Obsidian minimalist editorial comparison card:
 * Ghast vs. Cosmos vs. Are.na vs. Pinterest across Price, Storage, Ads & Notes, Garden & Export.
 */
function renderCarouselCompare() {
  const peers = [
    {
      name: 'Cosmos',
      price: 'Free / $72/yr',
      priceSub: '$8/mo Plus',
      storage: 'Unlimited',
      storageSub: 'cloud-only',
      ads: 'Shop tab',
      adsSub: 'no notes on saves',
      garden: 'Clusters',
      gardenSub: 'cloud-only, no HTML',
    },
    {
      name: 'Are.na',
      price: 'Free / $70/yr',
      priceSub: '$7/mo billed',
      storage: '200 blocks',
      storageSub: 'free limit',
      ads: 'Ad-free',
      adsSub: 'titles & notes',
      garden: 'Linear lists',
      gardenSub: 'no boards or app',
    },
    {
      name: 'Pinterest',
      price: 'Free',
      priceSub: 'ad-funded',
      storage: 'Unlimited',
      storageSub: 'no export',
      ads: 'Heavy ads',
      adsSub: 'AI training',
      garden: 'None',
      gardenSub: 'tracked feed',
    },
  ];

  const peerRowsHtml = peers
    .map(
      (p) => `
      <div class="cmp-row cmp-peer">
        <div class="col-tool">
          <span class="tool-name">${p.name}</span>
        </div>
        <div class="col-cell">
          <span class="cell-main">${p.price}</span>
          <span class="cell-sub">${p.priceSub}</span>
        </div>
        <div class="col-cell">
          <span class="cell-main">${p.storage}</span>
          <span class="cell-sub">${p.storageSub}</span>
        </div>
        <div class="col-cell">
          <span class="cell-main">${p.ads}</span>
          <span class="cell-sub">${p.adsSub}</span>
        </div>
        <div class="col-cell">
          <span class="cell-main">${p.garden}</span>
          <span class="cell-sub">${p.gardenSub}</span>
        </div>
      </div>`
    )
    .join('');

  return baseDocument({
    width: 1080,
    height: 1350,
    title: '05 Carousel Compare',
    extraCss: `
      body {
        background: var(--paper);
        color: var(--ink-dark);
        padding: 72px 76px 72px 76px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--line-dark);
      }

      .topbar-right {
        font-family: var(--mono);
        font-size: 16px;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--ink-dark-3);
      }

      .header-block {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .headline {
        font-size: 76px;
        font-weight: 500;
        line-height: 0.96;
        letter-spacing: -0.04em;
        color: var(--ink-dark);
      }

      .headline .period {
        color: var(--malachite);
      }

      .subhead {
        font-size: 24px;
        font-weight: 400;
        line-height: 1.32;
        letter-spacing: -0.015em;
        color: var(--ink-dark-2);
      }

      .matrix {
        display: flex;
        flex-direction: column;
        width: 100%;
      }

      .cmp-head {
        display: grid;
        grid-template-columns: 0.96fr 1.02fr 0.98fr 1.04fr 1.06fr;
        column-gap: 12px;
        padding: 0 28px 18px 28px;
        border-bottom: 1px solid var(--line-dark);
      }

      .cmp-head span {
        font-family: var(--mono);
        font-size: 14px;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--ink-dark-3);
      }

      .cmp-row {
        display: grid;
        grid-template-columns: 0.96fr 1.02fr 0.98fr 1.04fr 1.06fr;
        column-gap: 12px;
        align-items: center;
        padding: 0 28px;
      }

      .cmp-ghast {
        background: var(--obsidian);
        color: var(--ink-light);
        padding-top: 38px;
        padding-bottom: 38px;
        margin-top: 20px;
        margin-bottom: 8px;
        border-radius: 3px;
      }

      .cmp-ghast .tool-lockup {
        display: inline-flex;
        align-items: center;
        gap: 10px;
      }

      .cmp-ghast .tool-name {
        font-size: 27px;
        font-weight: 500;
        letter-spacing: -0.03em;
        color: var(--ink-light);
      }

      .cmp-ghast .cell-main {
        color: var(--ink-light);
        font-weight: 500;
      }

      .cmp-ghast .cell-main.accent {
        color: var(--malachite-bright);
      }

      .cmp-ghast .cell-sub {
        color: rgba(246, 244, 239, 0.56);
      }

      .cmp-peer {
        padding-top: 34px;
        padding-bottom: 34px;
        border-bottom: 1px solid var(--line-dark);
      }

      .cmp-peer:last-child {
        border-bottom: none;
      }

      .col-tool {
        display: flex;
        align-items: center;
      }

      .tool-name {
        font-size: 25px;
        font-weight: 500;
        letter-spacing: -0.025em;
        color: var(--ink-dark);
      }

      .col-cell {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .cell-main {
        font-size: 21px;
        font-weight: 500;
        line-height: 1.15;
        letter-spacing: -0.02em;
        color: var(--ink-dark);
      }

      .cell-sub {
        font-size: 15.5px;
        font-weight: 400;
        line-height: 1.22;
        letter-spacing: -0.01em;
        color: var(--ink-dark-2);
      }

      .footer {
        display: flex;
        flex-direction: column;
        gap: 22px;
        padding-top: 26px;
        border-top: 1px solid var(--line-dark);
      }

      .footer-note {
        font-size: 23px;
        font-weight: 400;
        letter-spacing: -0.018em;
        color: var(--ink-dark);
      }

      .footer-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .footer-url {
        font-family: var(--mono);
        font-size: 20px;
        color: var(--malachite);
        letter-spacing: -0.01em;
      }

      .footer-sub {
        font-family: var(--mono);
        font-size: 15px;
        letter-spacing: 0.03em;
        color: var(--ink-dark-3);
      }
    `,
    bodyHtml: `
      <header class="topbar">
        <div class="brand-lockup">
          ${ghostSvg(30, '#0f0f0e')}
          <span class="brand-name">ghast</span>
        </div>
        <span class="topbar-right">side by side</span>
      </header>

      <section class="header-block">
        <h1 class="headline">how the tools<br/>compare<span class="period">.</span></h1>
        <p class="subhead">Notes on every save, zero Shop tabs, and files you own.</p>
      </section>

      <section class="matrix">
        <div class="cmp-head">
          <span>Tool</span>
          <span>Price</span>
          <span>Storage</span>
          <span>Ads &amp; Notes</span>
          <span>Garden / Export</span>
        </div>

        <div class="cmp-row cmp-ghast">
          <div class="col-tool">
            <span class="tool-lockup">
              ${ghostSvg(26, '#13a876')}
              <span class="tool-name">ghast</span>
            </span>
          </div>
          <div class="col-cell">
            <span class="cell-main accent">Free forever</span>
            <span class="cell-sub">$0.05/GB at cost</span>
          </div>
          <div class="col-cell">
            <span class="cell-main">10 GB free</span>
            <span class="cell-sub">+ unlimited local</span>
          </div>
          <div class="col-cell">
            <span class="cell-main">Zero ads</span>
            <span class="cell-sub">notes on saves</span>
          </div>
          <div class="col-cell">
            <span class="cell-main">Live garden</span>
            <span class="cell-sub">+ HTML export</span>
          </div>
        </div>

        ${peerRowsHtml}
      </section>

      <footer class="footer">
        <p class="footer-note">Import Are.na channels, Pinterest boards, and Instagram saves in one click.</p>
        <div class="footer-meta">
          <span class="footer-url">ghast.eoinfr7.workers.dev</span>
          <span class="footer-sub">local-first desktop, web &amp; mobile · HTML export</span>
        </div>
      </footer>
    `,
  });
}

const ASSETS = [
  {
    id: '01-story-wedge',
    filename: '01-story-wedge.png',
    width: 1080,
    height: 1920,
    render: renderStoryWedge,
  },
  {
    id: '02-story-taste-drop',
    filename: '02-story-taste-drop.png',
    width: 1080,
    height: 1920,
    render: renderStoryTasteDrop,
  },
  {
    id: '03-story-garden',
    filename: '03-story-garden.png',
    width: 1080,
    height: 1920,
    render: renderStoryGarden,
  },
  {
    id: '04-carousel-cover',
    filename: '04-carousel-cover.png',
    width: 1080,
    height: 1350,
    render: renderCarouselCover,
  },
  {
    id: '05-carousel-compare',
    filename: '05-carousel-compare.png',
    width: 1080,
    height: 1350,
    render: renderCarouselCompare,
  },
];

function startAssetServer(pagesMap) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

      if (pagesMap.has(urlPath)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pagesMap.get(urlPath));
        return;
      }

      const rel = urlPath.replace(/^\/+/, '');
      const fullPath = path.resolve(SITE_PUBLIC, rel);
      if (!fullPath.startsWith(SITE_PUBLIC) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function parseArgs(argv) {
  const opts = { only: null, outDir: DEFAULT_OUT_DIR, copyTo: LAUNCH_KIT_DIR };
  for (const arg of argv) {
    if (arg.startsWith('--only=')) opts.only = arg.slice('--only='.length);
    else if (arg.startsWith('--out=')) opts.outDir = path.resolve(arg.slice('--out='.length));
    else if (arg === '--no-copy') opts.copyTo = null;
    else if (arg.startsWith('--copy-to=')) opts.copyTo = path.resolve(arg.slice('--copy-to='.length));
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const selected = opts.only
    ? ASSETS.filter((a) => a.id === opts.only || a.filename === opts.only)
    : ASSETS;

  if (selected.length === 0) {
    console.error(`No asset matched --only=${opts.only}. Available: ${ASSETS.map((a) => a.id).join(', ')}`);
    process.exit(1);
  }

  await fsp.mkdir(opts.outDir, { recursive: true });
  if (opts.copyTo) {
    await fsp.mkdir(opts.copyTo, { recursive: true });
  }

  const pagesMap = new Map();
  for (const asset of selected) {
    pagesMap.set(`/__render/${asset.id}.html`, asset.render());
  }

  const { server, baseUrl } = await startAssetServer(pagesMap);
  const { chromium } = await import(pathToFileURL(PLAYWRIGHT_CORE_PATH).href);
  const executablePath = findChromiumExecutable();

  let browser;
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--font-render-hinting=none',
      ],
    });

    const context = await browser.newContext({ deviceScaleFactor: 1 });
    const page = await context.newPage();

    for (const asset of selected) {
      await page.setViewportSize({ width: asset.width, height: asset.height });
      await page.goto(`${baseUrl}/__render/${asset.id}.html`, { waitUntil: 'networkidle' });

      const diagnostics = await page.evaluate(async () => {
        await document.fonts.ready;
        const loadedFonts = [...document.fonts]
          .filter((f) => f.status === 'loaded')
          .map((f) => `${f.family}:${f.weight}`);
        const images = [...document.querySelectorAll('img')].map((img) => ({
          src: img.getAttribute('src'),
          ok: img.complete && img.naturalWidth > 0,
          w: img.naturalWidth,
          h: img.naturalHeight,
        }));
        return {
          loadedFonts: [...new Set(loadedFonts)],
          images,
          scrollWidth: document.documentElement.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
        };
      });

      const broken = diagnostics.images.filter((i) => !i.ok);
      if (broken.length > 0) {
        throw new Error(`Broken images in ${asset.id}: ${JSON.stringify(broken)}`);
      }
      if (!diagnostics.loadedFonts.some((f) => f.startsWith('ABC Diatype'))) {
        throw new Error(`ABC Diatype failed to load in ${asset.id}: ${diagnostics.loadedFonts.join(', ')}`);
      }

      const outPath = path.join(opts.outDir, asset.filename);
      await page.screenshot({ path: outPath, type: 'png' });

      if (opts.copyTo) {
        await fsp.copyFile(outPath, path.join(opts.copyTo, asset.filename));
      }

      console.log(
        `[ok] ${asset.filename} (${asset.width}x${asset.height}) | fonts=[${diagnostics.loadedFonts.join(', ')}] | imgs=${diagnostics.images.length}`
      );
    }

    await context.close();
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
