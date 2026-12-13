// Ghast Hover-Save Content Script: quiet, Shadow DOM-isolated "+ Keep" pill on hovered images.
(() => {
  if (window.__ghastHoverSaveLoaded) return;
  window.__ghastHoverSaveLoaded = true;

  // Never inject on Ghast itself.
  const host = (location.hostname || '').toLowerCase();
  if (
    host === 'ghast.eoinfr7.workers.dev' ||
    host === 'ghast-site.eoinfr7.workers.dev' ||
    host.endsWith('.ghast.app') ||
    document.querySelector('meta[name="application-name"][content="Ghast"]')
  ) {
    return;
  }

  const MIN_DISPLAY_W = 160;
  const MIN_DISPLAY_H = 120;
  const MIN_NATURAL_W = 200;
  const MIN_NATURAL_H = 150;
  const HIDE_DELAY_MS = 180;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const GHOST_PATH = 'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2ZM46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z';

  let enabled = true;
  let activeImg = null;
  let hideTimer = null;
  let hostEl = null;
  let btnEl = null;
  let overBtn = false;
  const savedUrls = new Set();
  const savingUrls = new Set();

  try {
    chrome.storage.local.get(['hoverSave'], data => {
      if (data && data.hoverSave === false) {
        enabled = false;
        hidePill();
      }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.hoverSave) return;
      enabled = changes.hoverSave.newValue !== false;
      if (!enabled) hidePill();
    });
  } catch {
    // Default to enabled if storage is unavailable.
  }

  function resolveImgSrc(img) {
    if (!img) return '';
    const raw = (img.currentSrc || img.getAttribute('src') || '').trim();
    if (!raw) return '';
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(raw)) return raw;
    try {
      const u = new URL(raw, location.href);
      return /^https?:$/i.test(u.protocol) ? u.href : '';
    } catch {
      return '';
    }
  }

  function isQualifyingImage(img) {
    if (!img || img.tagName !== 'IMG' || !img.isConnected) return false;
    if (!img.complete) return false;
    const nw = img.naturalWidth || 0;
    const nh = img.naturalHeight || 0;
    if (nw < MIN_NATURAL_W || nh < MIN_NATURAL_H) return false;
    const src = resolveImgSrc(img);
    if (!src || /\.svg(?:$|\?)/i.test(src)) return false;
    const rect = img.getBoundingClientRect();
    if (rect.width < MIN_DISPLAY_W || rect.height < MIN_DISPLAY_H) return false;
    if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) return false;
    return true;
  }

  function findHoveredImage(target, clientX, clientY) {
    if (target instanceof HTMLImageElement && isQualifyingImage(target)) return target;
    if (typeof document.elementsFromPoint === 'function') {
      const stack = document.elementsFromPoint(clientX, clientY);
      for (const el of stack) {
        if (el instanceof HTMLImageElement && isQualifyingImage(el)) return el;
        // Stop looking deep behind opaque modal backdrops or unrelated containers.
        if (el === document.body || el === document.documentElement) break;
      }
    }
    if (target instanceof Element) {
      const nested = target.querySelector?.('img');
      if (nested instanceof HTMLImageElement && isQualifyingImage(nested)) {
        const r = nested.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          return nested;
        }
      }
    }
    return null;
  }

  function createGhostIcon() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '8 4 104 108');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', GHOST_PATH);
    svg.appendChild(path);
    return svg;
  }

  function ensurePill() {
    if (hostEl && btnEl) return;
    hostEl = document.createElement('ghast-hover-save');
    hostEl.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;pointer-events:none;display:none;';
    const shadow = hostEl.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      .ghast-pill {
        all: initial;
        box-sizing: border-box;
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 30px;
        padding: 0 12px 0 10px;
        border: 0;
        border-radius: 999px;
        background: rgba(18, 18, 18, 0.9);
        color: #FBFBF9;
        font: 500 12.5px/1 -apple-system, BlinkMacSystemFont, "Inter", "Helvetica Neue", system-ui, sans-serif;
        letter-spacing: -0.01em;
        cursor: pointer;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24), 0 0 0 1px rgba(251, 251, 249, 0.14);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        transition: background-color 140ms ease, color 140ms ease, transform 120ms ease, opacity 140ms ease;
        user-select: none;
        white-space: nowrap;
      }
      .ghast-pill:hover {
        background: #121212;
      }
      .ghast-pill:active {
        transform: scale(0.96);
      }
      .ghast-pill.saved {
        background: #0D7A56;
        color: #FBFBF9;
        cursor: default;
        padding: 0 12px;
        box-shadow: 0 6px 20px rgba(13, 122, 86, 0.32), 0 0 0 1px rgba(251, 251, 249, 0.16);
      }
      @media (prefers-color-scheme: dark) {
        .ghast-pill.saved {
          background: #34C58A;
          color: #071B13;
          box-shadow: 0 6px 20px rgba(52, 197, 138, 0.28), 0 0 0 1px rgba(7, 27, 19, 0.18);
        }
      }
      .ghast-pill.error {
        background: #B93815;
        color: #FBFBF9;
        padding: 0 12px;
      }
      .ghast-pill svg {
        display: block;
        width: 13px;
        height: 13px;
        flex: none;
      }
    `;
    btnEl = document.createElement('button');
    btnEl.type = 'button';
    btnEl.className = 'ghast-pill';
    btnEl.setAttribute('aria-label', 'Save image to Ghast');

    btnEl.addEventListener('mouseenter', () => {
      overBtn = true;
      clearHideTimer();
    });
    btnEl.addEventListener('mouseleave', () => {
      overBtn = false;
      scheduleHide();
    });
    btnEl.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
    });
    btnEl.addEventListener('click', onPillClick);

    shadow.appendChild(style);
    shadow.appendChild(btnEl);
    (document.documentElement || document.body).appendChild(hostEl);
  }

  function renderPillState(srcUrl, errMsg = '') {
    if (!btnEl) return;
    const isSaved = savedUrls.has(srcUrl);
    btnEl.classList.toggle('saved', isSaved);
    btnEl.classList.toggle('error', !!errMsg);
    btnEl.disabled = isSaved;
    if (isSaved) {
      btnEl.replaceChildren(document.createTextNode('✓ Kept'));
      btnEl.setAttribute('aria-label', 'Kept in Ghast');
    } else if (errMsg) {
      btnEl.replaceChildren(document.createTextNode(errMsg));
      btnEl.setAttribute('aria-label', 'Retry saving image to Ghast');
    } else {
      btnEl.replaceChildren(createGhostIcon(), document.createTextNode('+ Keep'));
      btnEl.setAttribute('aria-label', 'Save image to Ghast');
    }
  }

  function positionPill(img) {
    if (!hostEl || !btnEl || !img || !img.isConnected) return;
    const rect = img.getBoundingClientRect();
    if (rect.width < MIN_DISPLAY_W || rect.height < MIN_DISPLAY_H) {
      hidePill();
      return;
    }
    hostEl.style.display = 'block';
    const pillW = btnEl.offsetWidth || 76;
    const pillH = btnEl.offsetHeight || 30;
    const top = Math.max(8, Math.min(window.innerHeight - pillH - 8, rect.top + 10));
    const left = Math.max(8, Math.min(window.innerWidth - pillW - 8, rect.right - pillW - 10));
    hostEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }

  function clearHideTimer() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function hidePill() {
    clearHideTimer();
    activeImg = null;
    overBtn = false;
    if (hostEl) hostEl.style.display = 'none';
  }

  function scheduleHide() {
    clearHideTimer();
    hideTimer = setTimeout(() => {
      if (!overBtn) hidePill();
    }, HIDE_DELAY_MS);
  }

  async function onPillClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!activeImg) return;
    const img = activeImg;
    const srcUrl = resolveImgSrc(img);
    if (!srcUrl || savedUrls.has(srcUrl) || savingUrls.has(srcUrl)) return;

    // 0ms optimistic flip to ✓ Kept before the upload round-trip completes.
    savingUrls.add(srcUrl);
    savedUrls.add(srcUrl);
    renderPillState(srcUrl);
    positionPill(img);

    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'save-image',
        srcUrl,
        pageUrl: location.href,
        pageTitle: document.title || '',
        alt: (img.alt || '').trim(),
      });
      if (!resp || !resp.ok) {
        savedUrls.delete(srcUrl);
        if (activeImg === img) {
          renderPillState(srcUrl, resp?.fallback ? '' : 'Retry');
          positionPill(img);
        }
      }
    } catch {
      savedUrls.delete(srcUrl);
      if (activeImg === img) {
        renderPillState(srcUrl, 'Retry');
        positionPill(img);
      }
    } finally {
      savingUrls.delete(srcUrl);
    }
  }

  document.addEventListener(
    'mousemove',
    e => {
      if (!enabled || e.buttons !== 0) return;
      if (overBtn) return;
      const img = findHoveredImage(e.target, e.clientX, e.clientY);
      if (img) {
        clearHideTimer();
        const srcUrl = resolveImgSrc(img);
        if (!srcUrl) return;
        ensurePill();
        if (activeImg !== img) {
          activeImg = img;
          renderPillState(srcUrl);
        }
        positionPill(img);
      } else if (activeImg) {
        scheduleHide();
      }
    },
    { passive: true },
  );

  window.addEventListener('scroll', hidePill, { passive: true, capture: true });
  window.addEventListener('resize', hidePill, { passive: true });
  document.addEventListener('mouseleave', scheduleHide, { passive: true });
})();
