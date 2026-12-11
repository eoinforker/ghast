import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Ghast obsidian & warm paper surfaces (see ghast/src/core/look.ts).
 * The native shell boots on obsidian to avoid a harsh white flash in dark mode;
 * `syncNativeStatusBar()` in `ghast/src/renderer/native-bridge.ts` immediately
 * reconciles the system status bar to Light (#ffffff), Dark (#0d0d0d),
 * Dusk (#161b26), Dawn (#f4ede1), or a custom paper surface after hydration.
 */
const GHAST_OBSIDIAN = '#0d0d0d';
const GHAST_PAPER = '#fcfbf9';

const liveServerUrl = process.env.GHAST_DEV_URL?.trim();
const isDev = Boolean(liveServerUrl) || process.env.NODE_ENV === 'development';

const config: CapacitorConfig = {
  appId: 'app.ghast.mobile',
  appName: 'Ghast',
  webDir: '../ghast/dist/web/app',
  backgroundColor: GHAST_OBSIDIAN,

  server: {
    // Keep internal WebView origin distinct from the external `ghast://` deep link scheme.
    hostname: 'app.ghast.mobile',
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: [
      'ghast.app',
      '*.ghast.app',
      'ghast.eoinfr7.workers.dev',
    ],
    ...(liveServerUrl ? { url: liveServerUrl, cleartext: liveServerUrl.startsWith('http://') } : {}),
  },

  ios: {
    scheme: 'Ghast',
    contentInset: 'automatic',
    backgroundColor: GHAST_OBSIDIAN,
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: false,
  },

  android: {
    backgroundColor: GHAST_OBSIDIAN,
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: isDev,
  },

  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: GHAST_OBSIDIAN,
    },
    Keyboard: {
      resize: 'body' as const,
      style: 'DARK' as const,
      resizeOnFullScreen: true,
    },
    SplashScreen: {
      launchShowDuration: 350,
      launchAutoHide: true,
      launchFadeOutDuration: 220,
      // Dark obsidian default; light-mode launch uses GHAST_PAPER (#fcfbf9) in
      // native Android values/styles.xml and iOS LaunchScreen.storyboard.
      backgroundColor: isDev ? GHAST_PAPER : GHAST_OBSIDIAN,
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
  },
};

export default config;
