import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Ghast Studio Ink & Warm Paper surfaces.
 * The native shell boots on Studio Ink (#121212) in dark mode and Warm Paper (#FBFBF9)
 * in light mode to avoid a harsh flash before hydration.
 *
 * Why `server.url` points directly to the hosted service (`https://ghast.eoinfr7.workers.dev/app/`):
 * Signing in sets `__Host-ghast`, an HttpOnly, SameSite=Strict cookie bound to the
 * service's own host. Loading a bundled local origin (`capacitor://` or `https://localhost`)
 * would prevent the WebView from sending `__Host-ghast` on API requests. Loading from
 * the service host keeps sign-in, CSRF checks, and the PWA service worker working
 * identically to a browser without ever exposing session tokens to native code.
 * (Matches `android/capacitor.config.json` and `android/README.md`.)
 */
const GHAST_STUDIO_INK = '#121212';
const GHAST_WARM_PAPER = '#FBFBF9';
const GHAST_PRODUCTION_URL = 'https://ghast.eoinfr7.workers.dev/app/';

const liveServerUrl = (process.env.GHAST_DEV_URL || process.env.GHAST_SERVICE)?.trim();
const useBundledWebDir = process.env.GHAST_BUNDLED === '1';
const resolvedServerUrl = useBundledWebDir
  ? undefined
  : liveServerUrl
    ? `${liveServerUrl.replace(/\/+$/, '')}${liveServerUrl.includes('/app') ? '' : '/app/'}`
    : GHAST_PRODUCTION_URL;
const isDev = Boolean(liveServerUrl) || process.env.NODE_ENV === 'development';

const config: CapacitorConfig = {
  appId: 'app.ghast.mobile',
  appName: 'Ghast',
  webDir: '../ghast/dist/web/app',
  backgroundColor: GHAST_STUDIO_INK,

  server: {
    // Keep internal WebView fallback origin distinct from the external `ghast://` deep link scheme.
    hostname: 'app.ghast.mobile',
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: [
      'ghast.app',
      '*.ghast.app',
      'ghast.eoinfr7.workers.dev',
    ],
    ...(resolvedServerUrl
      ? { url: resolvedServerUrl, cleartext: resolvedServerUrl.startsWith('http://') }
      : {}),
  },

  ios: {
    scheme: 'Ghast',
    contentInset: 'never',
    backgroundColor: GHAST_STUDIO_INK,
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: false,
  },

  android: {
    backgroundColor: GHAST_STUDIO_INK,
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: isDev,
  },

  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: GHAST_STUDIO_INK,
    },
    Keyboard: {
      resize: 'body' as const,
      style: 'DEFAULT' as const,
      resizeOnFullScreen: true,
    },
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      launchFadeOutDuration: 220,
      // Studio Ink (#121212) default; light-mode launch uses Warm Paper (#FBFBF9)
      // in native LaunchScreen.storyboard.
      backgroundColor: isDev ? GHAST_WARM_PAPER : GHAST_STUDIO_INK,
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
  },
};

export default config;
