# Ghast for iOS (TestFlight & App Store Packaging)

This workspace packages Ghast's web app for **iOS** with Capacitor and an iOS Share Extension (`native-templates/ios/`).

> **Android lives in `../android/`**, not here. `android/` is the canonical Android Capacitor shell (`so.ghast.app`) with custom native `MainActivity.java`, `GhastPlugin.java`, and `Inbox.java`, and produces the distributable APK and Google Play AAB. Keeping `mobile/` focused on iOS avoids any Gradle, bundle ID, or Capacitor version conflict with `android/`.

---

## Why the shell loads `https://ghast.eoinfr7.workers.dev/app/`

`capacitor.config.ts` sets `server.url` to `https://ghast.eoinfr7.workers.dev/app/` by default—matching `android/capacitor.config.json` and `android/README.md`.

Signing into Ghast sets the `__Host-ghast` cookie, which is `HttpOnly`, `SameSite=Strict`, and strictly host-bound to the service origin. If the iOS `WKWebView` served a local bundled copy from `capacitor://app.ghast.mobile` or `https://localhost`, WebKit would refuse to send `__Host-ghast` on API requests and the service would reject them as cross-site. Opening the hosted `/app/` origin directly keeps sign-in, CSRF verification, and service-worker offline caching working identically to a browser without ever handing session tokens to native code.

---

## Packaging for iOS TestFlight

### Prerequisites (macOS)
- macOS with **Xcode 16+** and Command Line Tools
- **Node.js 20+** and **CocoaPods** (`brew install cocoapods`)
- An **Apple Developer Program** membership with App Store Connect access

### 1. Install dependencies & generate the Xcode project

```bash
cd mobile
npm install
npm run build:web       # builds ../ghast/dist/web/app (required by Capacitor's webDir)
npx cap add ios
npx cap sync ios
npx cap open ios
```

### 2. Configure signing, capabilities, and Share Extension in Xcode

1. **Signing & Capabilities (`App` target):**
   - Set **Bundle Identifier** to `app.ghast.mobile` and select your Apple Developer **Team**.
   - Add **App Groups** capability: `group.app.ghast.mobile`.
2. **Host `Info.plist` (`ios/App/App/Info.plist`):**
   - Merge section **B** of `native-templates/ios/Info-share-snippet.plist` (`CFBundleURLTypes` for `ghast://`, `LSApplicationQueriesSchemes`, and camera/photo usage descriptions).
3. **Share Extension (`GhastShareExtension` target):**
   - In Xcode: *File → New → Target → Share Extension*, named `GhastShareExtension` (`app.ghast.mobile.ShareExtension`).
   - Enable the same **App Group** (`group.app.ghast.mobile`) on `GhastShareExtension`.
   - Replace the generated `ShareViewController.swift` with `native-templates/ios/ShareViewController.swift`.
   - Merge section **A** of `native-templates/ios/Info-share-snippet.plist` (`NSExtension`) into `GhastShareExtension/Info.plist`.
4. **Launch Screen & Icons:**
   - Match Ghast surfaces: **Studio Ink** `#121212` (dark) and **Warm Paper** `#FBFBF9` (light), using the Ghast ghost mark from `ghast/assets/icon.png`.

### 3. Archive and upload to TestFlight

1. Select **Any iOS Device (arm64)** as the run destination in Xcode.
2. Bump **Version** (from `ghast/package.json`) and **Build** number on both `App` and `GhastShareExtension`.
3. Run **Product → Archive**.
4. In the Organizer window, click **Distribute App → App Store Connect → Upload**.
5. Once Apple finishes processing the build (~5–15 min), enable it in **App Store Connect → TestFlight** for internal/external testers.

---

## Local development against a local service

```bash
GHAST_DEV_URL=http://localhost:8787 npx cap sync ios
npx cap open ios
```

Re-run `npx cap sync ios` without `GHAST_DEV_URL` before archiving for TestFlight so `capacitor.config.json` inside the iOS bundle points back to `https://ghast.eoinfr7.workers.dev/app/`.
