/**
 * Zero-dependency progressive-enhancement bridge for Capacitor 7 mobile builds.
 *
 * Detects the Capacitor native runtime via `(window as any).Capacitor?.isNativePlatform?.()`
 * and safely falls back to standard Web APIs (`navigator.vibrate`, `navigator.share`,
 * `<meta name="theme-color">`) when running in a browser or Electron.
 */

export type HapticStyle = 'light' | 'medium' | 'success' | 'selection';

interface CapacitorListenerHandle {
  remove(): Promise<void> | void;
}

interface CapacitorHapticsPlugin {
  impact?(options: { style: 'HEAVY' | 'MEDIUM' | 'LIGHT' }): Promise<void>;
  notification?(options: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }): Promise<void>;
  selectionStart?(): Promise<void>;
  selectionChanged?(): Promise<void>;
  selectionEnd?(): Promise<void>;
}

interface CapacitorStatusBarPlugin {
  setStyle?(options: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }): Promise<void>;
  setBackgroundColor?(options: { color: string }): Promise<void>;
}

interface CapacitorKeyboardPlugin {
  addListener?(
    eventName: 'keyboardWillShow' | 'keyboardDidShow',
    listenerFunc: (info: { keyboardHeight?: number }) => void,
  ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
  addListener?(
    eventName: 'keyboardWillHide' | 'keyboardDidHide',
    listenerFunc: () => void,
  ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
  setStyle?(options: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }): Promise<void>;
}

interface CapacitorSplashScreenPlugin {
  hide?(options?: { fadeOutDuration?: number }): Promise<void>;
}

interface CapacitorSharePlugin {
  canShare?(): Promise<{ value: boolean }>;
  share?(options: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }): Promise<{ activityType?: string }>;
}

interface CapacitorFilesystemPlugin {
  writeFile?(options: {
    path: string;
    data: string;
    directory: string;
  }): Promise<{ uri: string }>;
}

interface CapacitorAppPlugin {
  addListener?(
    eventName: 'appUrlOpen',
    listenerFunc: (event: { url?: string }) => void,
  ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
  addListener?(
    eventName: 'backButton',
    listenerFunc: (event: { canGoBack?: boolean }) => void,
  ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
  getLaunchUrl?(): Promise<{ url?: string } | undefined>;
  minimizeApp?(): Promise<void>;
}

interface CapacitorGhastPlugin {
  chrome?(options: { dark: boolean; color?: string }): Promise<void>;
  tick?(): Promise<void>;
  leave?(): Promise<void>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    Haptics?: CapacitorHapticsPlugin;
    StatusBar?: CapacitorStatusBarPlugin;
    Keyboard?: CapacitorKeyboardPlugin;
    SplashScreen?: CapacitorSplashScreenPlugin;
    Share?: CapacitorSharePlugin;
    Filesystem?: CapacitorFilesystemPlugin;
    App?: CapacitorAppPlugin;
    Ghast?: CapacitorGhastPlugin;
  };
}

const OVERLAY_SELECTOR =
  '.scrim, .pop, .pal-scrim, .quick, .settings, .focus, .disc-detail-scrim, .disc-detail-sheet, [role="dialog"][aria-modal="true"]';
const OVERLAY_CLOSE_SELECTOR =
  'button[aria-label="Close"], button[aria-label^="Close "], .f-close, .nc-x, .disc-detail-close';

let splashHidden = false;
let autoShellCleanup: (() => void) | null = null;

function getCapacitor(): CapacitorGlobal | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

/** Returns true only when running inside a native Capacitor iOS or Android shell. */
export function isNativeMobile(): boolean {
  try {
    return Boolean(getCapacitor()?.isNativePlatform?.());
  } catch {
    return false;
  }
}

/**
 * Triggers subtle tactile feedback.
 * Uses `@capacitor/haptics` inside native iOS/Android shells and falls back to
 * `navigator.vibrate` on supporting mobile browsers. Never throws.
 */
export function nativeHaptic(style: HapticStyle = 'light'): void {
  const cap = getCapacitor();
  if (isNativeMobile()) {
    const haptics = cap?.Plugins?.Haptics;
    if (haptics) {
      if (style === 'selection') {
        if (typeof haptics.selectionChanged === 'function') {
          void Promise.resolve(haptics.selectionChanged()).catch(() => {});
          return;
        }
        if (typeof haptics.impact === 'function') {
          void Promise.resolve(haptics.impact({ style: 'LIGHT' })).catch(() => {});
          return;
        }
      }
      if (style === 'success' && typeof haptics.notification === 'function') {
        void Promise.resolve(haptics.notification({ type: 'SUCCESS' })).catch(() => {});
        return;
      }
      if (typeof haptics.impact === 'function') {
        const impactStyle = style === 'light' ? 'LIGHT' : 'MEDIUM';
        void Promise.resolve(haptics.impact({ style: impactStyle })).catch(() => {});
        return;
      }
    }
    if (typeof cap?.Plugins?.Ghast?.tick === 'function') {
      void Promise.resolve(cap.Plugins.Ghast.tick()).catch(() => {});
      return;
    }
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const pattern =
        style === 'success' ? [12, 36, 18] : style === 'medium' ? 20 : style === 'selection' ? 6 : 10;
      navigator.vibrate(pattern);
    }
  } catch {
    // Vibration is unsupported or blocked without user activation.
  }
}

function normalizeHex(input: string, fallback: string): string {
  const raw = input.trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    const r = raw[1], g = raw[2], b = raw[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

/**
 * Hides the native Capacitor SplashScreen cleanly after the first browser paint.
 * Safe no-op on web or when `@capacitor/splash-screen` is absent; never throws.
 */
export function hideNativeSplash(): void {
  if (splashHidden || !isNativeMobile()) return;
  const splash = getCapacitor()?.Plugins?.SplashScreen;
  if (!splash || typeof splash.hide !== 'function') return;
  splashHidden = true;

  const finish = () => {
    try {
      void Promise.resolve(splash.hide?.({ fadeOutDuration: 220 })).catch(() => {});
    } catch {
      // Ignore native bridge errors during splash dismissal.
    }
  };

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(finish));
  } else {
    setTimeout(finish, 0);
  }
}

/**
 * Keeps the browser `<meta name="theme-color">`, native Capacitor StatusBar,
 * and native Keyboard appearance synchronized with Ghast's active paper/obsidian
 * surface (`Light`, `Dark`, `Dusk`, `Dawn`, or custom themes).
 */
export function syncNativeStatusBar(dark: boolean, bgHex: string): void {
  const hex = normalizeHex(bgHex, dark ? '#0d0d0d' : '#ffffff');

  if (typeof document !== 'undefined' && document.head) {
    try {
      const existing = Array.from(
        document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
      );
      if (existing.length > 0) {
        const primary = existing[0];
        primary.removeAttribute('media');
        primary.setAttribute('content', hex);
        for (let i = 1; i < existing.length; i++) {
          existing[i].remove();
        }
      } else {
        const meta = document.createElement('meta');
        meta.name = 'theme-color';
        meta.content = hex;
        document.head.appendChild(meta);
      }
    } catch {
      // Ignore DOM errors in non-browser environments.
    }
  }

  if (!isNativeMobile()) return;
  hideNativeSplash();
  const plugins = getCapacitor()?.Plugins;
  const statusBar = plugins?.StatusBar;
  if (statusBar) {
    // In @capacitor/status-bar: Style.Dark renders light icons on a dark bar;
    // Style.Light renders dark icons on a light bar.
    if (typeof statusBar.setStyle === 'function') {
      void Promise.resolve(statusBar.setStyle({ style: dark ? 'DARK' : 'LIGHT' })).catch(() => {});
    }
    if (typeof statusBar.setBackgroundColor === 'function') {
      void Promise.resolve(statusBar.setBackgroundColor({ color: hex })).catch(() => {});
    }
  }
  const keyboard = plugins?.Keyboard;
  if (keyboard && typeof keyboard.setStyle === 'function') {
    try {
      void Promise.resolve(keyboard.setStyle({ style: dark ? 'DARK' : 'LIGHT' })).catch(() => {});
    } catch {
      // Keyboard appearance sync is optional (iOS only).
    }
  }
  if (typeof plugins?.Ghast?.chrome === 'function') {
    void Promise.resolve(plugins.Ghast.chrome({ dark, color: hex })).catch(() => {});
  }
}

/**
 * Listens for `@capacitor/keyboard` show/hide events and toggles the `kbd-open`
 * class on `document.documentElement` so floating bottom chrome stays clear of
 * the software keyboard. Gracefully no-ops on web or when the plugin is absent.
 */
export function installNativeKeyboardListener(): () => void {
  if (!isNativeMobile() || typeof document === 'undefined') return () => {};
  const keyboard = getCapacitor()?.Plugins?.Keyboard;
  if (!keyboard || typeof keyboard.addListener !== 'function') return () => {};

  let disposed = false;
  const setOpen = (open: boolean) => {
    if (disposed || typeof document === 'undefined') return;
    try {
      document.documentElement.classList.toggle('kbd-open', open);
    } catch {
      // Ignore DOM errors in detached contexts.
    }
  };

  let showHandle: Promise<CapacitorListenerHandle | undefined> | null = null;
  let hideHandle: Promise<CapacitorListenerHandle | undefined> | null = null;

  try {
    showHandle = Promise.resolve(
      keyboard.addListener('keyboardWillShow', () => setOpen(true)),
    ).catch(() => undefined);
    hideHandle = Promise.resolve(
      keyboard.addListener('keyboardWillHide', () => setOpen(false)),
    ).catch(() => undefined);
  } catch {
    return () => {};
  }

  return () => {
    disposed = true;
    try {
      document.documentElement.classList.remove('kbd-open');
    } catch {
      // Ignore cleanup errors.
    }
    if (showHandle) {
      void showHandle.then(handle => handle?.remove?.()).catch(() => {});
    }
    if (hideHandle) {
      void hideHandle.then(handle => handle?.remove?.()).catch(() => {});
    }
  };
}

function findTopOverlay(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const matches = Array.from(document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR));
  for (let i = matches.length - 1; i >= 0; i--) {
    const el = matches[i];
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') continue;
    return el;
  }
  return null;
}

/**
 * Listens for Android hardware / gesture back via `@capacitor/app` (`backButton`),
 * closing open modals, sheets, menus, or Focus before navigating back to Library
 * or minimizing the app. Gracefully no-ops on web or when the plugin is absent.
 */
export function installNativeBackButtonListener(): () => void {
  if (!isNativeMobile() || typeof document === 'undefined') return () => {};
  const plugins = getCapacitor()?.Plugins;
  const appPlugin = plugins?.App;
  if (!appPlugin || typeof appPlugin.addListener !== 'function') return () => {};

  let disposed = false;
  let handlePromise: Promise<CapacitorListenerHandle | undefined> | null = null;

  const onBack = () => {
    if (disposed || typeof document === 'undefined') return;
    try {
      if (document.querySelector('.ps-scrim')) {
        document.dispatchEvent(new CustomEvent('ghast-phone-close'));
        return;
      }

      const over = findTopOverlay();
      if (over) {
        const active = document.activeElement;
        const target =
          active instanceof HTMLElement && active !== document.body && over.contains(active)
            ? active
            : over;
        target.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
        // Fallback: if the overlay did not dismiss via Escape, click its active close control.
        const fallbackClose = () => {
          if (disposed || !over.isConnected || over.hidden) return;
          const closeBtn = over.querySelector<HTMLElement>(OVERLAY_CLOSE_SELECTOR);
          if (closeBtn) closeBtn.click();
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(fallbackClose);
        } else {
          setTimeout(fallbackClose, 0);
        }
        return;
      }

      const backCrumb = document.querySelector<HTMLElement>('.crumb-back');
      if (backCrumb && !backCrumb.hidden) {
        backCrumb.click();
        return;
      }

      const libTab = document.querySelector<HTMLButtonElement>('.dock .tile.lib');
      if (libTab && !libTab.classList.contains('on')) {
        libTab.click();
        return;
      }

      if (typeof appPlugin.minimizeApp === 'function') {
        void Promise.resolve(appPlugin.minimizeApp()).catch(() => {});
      } else if (typeof plugins?.Ghast?.leave === 'function') {
        void Promise.resolve(plugins.Ghast.leave()).catch(() => {});
      }
    } catch {
      // Never allow native back handling errors to crash the WebView.
    }
  };

  try {
    handlePromise = Promise.resolve(
      appPlugin.addListener('backButton', onBack),
    ).catch(() => undefined);
  } catch {
    return () => {};
  }

  return () => {
    disposed = true;
    if (handlePromise) {
      void handlePromise.then(handle => handle?.remove?.()).catch(() => {});
    }
  };
}

function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'ghast-share.png';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode blob'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

function isCancelError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
  const msg = 'message' in err && typeof err.message === 'string' ? err.message : '';
  return name === 'AbortError' || /cancel|dismiss/i.test(msg);
}

/**
 * Shares a generated file (such as a Story Card PNG) using the native iOS/Android
 * share sheet when available, progressively falling back to Web Share API Level 2.
 *
 * Returns `true` if the share sheet completed, or `false` if sharing was cancelled
 * or unavailable (allowing callers to fall back to a file download if appropriate).
 */
export async function nativeShareFile(
  blob: Blob,
  filename: string,
  title: string,
  text?: string,
): Promise<boolean> {
  const safeName = sanitizeFilename(filename);
  const plugins = getCapacitor()?.Plugins;

  // 1. Native Capacitor path when both Filesystem and Share plugins are present.
  if (
    isNativeMobile() &&
    typeof plugins?.Filesystem?.writeFile === 'function' &&
    typeof plugins?.Share?.share === 'function'
  ) {
    try {
      const data = await blobToBase64(blob);
      const written = await plugins.Filesystem.writeFile({
        path: `ghast-share-${Date.now()}-${safeName}`,
        data,
        directory: 'CACHE',
      });
      await plugins.Share.share({
        title,
        ...(text ? { text } : {}),
        files: [written.uri],
        dialogTitle: title,
      });
      return true;
    } catch (err) {
      if (isCancelError(err)) return false;
      // Fall through to Web Share API if native file write/share failed.
    }
  }

  // 2. Web Share API Level 2 (iOS Safari, Android Chrome, and modern native WebViews).
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof File !== 'undefined'
    ) {
      const file = new File([blob], safeName, { type: blob.type || 'application/octet-stream' });
      const payload: ShareData = {
        files: [file],
        title,
        ...(text ? { text } : {}),
      };
      if (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] })) {
        await navigator.share(payload);
        return true;
      }
    }
  } catch (err) {
    if (isCancelError(err)) return false;
  }

  return false;
}

function isShareDeepLink(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^ghast:\/\/share(?:[/?#]|$)/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed, 'https://ghast.app');
    if (parsed.protocol === 'ghast:' && parsed.hostname.toLowerCase() === 'share') return true;
    if (parsed.pathname === '/app/share' || parsed.pathname === '/app/share/') return true;
    if (parsed.pathname.startsWith('/app') && parsed.searchParams.has('share')) return true;
  } catch {
    return false;
  }
  return false;
}

/**
 * Listens for native `ghast://share?...` deep links dispatched via Capacitor's
 * `@capacitor/app` (`appUrlOpen` and cold-start `getLaunchUrl`) as well as custom
 * `ghast:share-url` window events. Returns an unsubscribe cleanup function.
 */
export function installNativeShareListener(onShareUrl: (url: string) => void): () => void {
  let disposed = false;
  let lastUrl = '';
  let lastAt = 0;

  const deliver = (raw: string | undefined) => {
    if (disposed || typeof raw !== 'string') return;
    const url = raw.trim();
    if (!url || !isShareDeepLink(url)) return;
    const now = Date.now();
    if (url === lastUrl && now - lastAt < 1500) return;
    lastUrl = url;
    lastAt = now;
    try {
      onShareUrl(url);
    } catch {
      // Keep listener resilient against consumer callback errors.
    }
  };

  let handlePromise: Promise<CapacitorListenerHandle | undefined> | null = null;
  const appPlugin = isNativeMobile() ? getCapacitor()?.Plugins?.App : undefined;

  if (appPlugin) {
    if (typeof appPlugin.addListener === 'function') {
      handlePromise = Promise.resolve(
        appPlugin.addListener('appUrlOpen', event => deliver(event?.url)),
      ).catch(() => undefined);
    }
    if (typeof appPlugin.getLaunchUrl === 'function') {
      void Promise.resolve(appPlugin.getLaunchUrl())
        .then(launch => deliver(launch?.url))
        .catch(() => {});
    }
  }

  const onWindowEvent = (event: Event) => {
    const detail = (event as CustomEvent<{ url?: string } | string>).detail;
    const url = typeof detail === 'string' ? detail : detail?.url;
    deliver(url);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('ghast:share-url', onWindowEvent);
  }

  const stopShell = ensureNativeShellReady();

  return () => {
    disposed = true;
    stopShell?.();
    if (typeof window !== 'undefined') {
      window.removeEventListener('ghast:share-url', onWindowEvent);
    }
    if (handlePromise) {
      void handlePromise.then(handle => handle?.remove?.()).catch(() => {});
    }
  };
}

/**
 * Installs Capacitor native shell listeners (`@capacitor/keyboard` visibility
 * class toggling, `@capacitor/app` Android back-button overlay dismissal, and
 * first-paint `@capacitor/splash-screen` hide). Idempotent and safe on web.
 */
export function installNativeShellListeners(): () => void {
  if (!isNativeMobile()) return () => {};
  hideNativeSplash();
  const stopKeyboard = installNativeKeyboardListener();
  // When legacy custom Android `Plugins.Ghast` is active, `phone.tsx` handles its `back` event;
  // otherwise `@capacitor/app` owns hardware/gesture back.
  const hasLegacyBack = Boolean(getCapacitor()?.Plugins?.Ghast);
  const stopBack = hasLegacyBack ? () => {} : installNativeBackButtonListener();

  return () => {
    stopKeyboard();
    stopBack();
  };
}

function ensureNativeShellReady(): (() => void) | null {
  if (!isNativeMobile() || typeof document === 'undefined') return null;
  if (autoShellCleanup) {
    hideNativeSplash();
    return null;
  }
  const stop = installNativeShellListeners();
  autoShellCleanup = () => {
    autoShellCleanup = null;
    stop();
  };
  return autoShellCleanup;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && isNativeMobile()) {
  ensureNativeShellReady();
}
