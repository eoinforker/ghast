# Ghast Mobile — Capacitor 7 iOS & Android Guide

Ghast's iOS and Android apps wrap the built web app (`ghast/dist/web/app`) in a **Capacitor 7** native shell (`mobile/`), with zero-dependency progressive enhancement in [`ghast/src/renderer/native-bridge.ts`](../ghast/src/renderer/native-bridge.ts).

Running Ghast in a desktop browser or Electron never loads any Capacitor package — every native call checks `(window as any).Capacitor?.isNativePlatform?.()` and cleanly falls back to standard Web APIs (`navigator.vibrate`, `navigator.share`, `<meta name="theme-color">`).

---

## 1. Repository Layout

```text
mobile/
├── package.json                                          # Capacitor 7 plugins & scripts
├── capacitor.config.ts                                   # appId, webDir, StatusBar, Keyboard, SplashScreen
└── native-templates/
    ├── android/
    │   ├── ShareReceiverActivity.kt                      # ACTION_SEND & ACTION_SEND_MULTIPLE handler
    │   └── AndroidManifest-share-snippet.xml             # Intent filters + ghast:// deep link
    └── ios/
        ├── ShareViewController.swift                     # iOS Share Extension -> App Group -> ghast://share
        └── Info-share-snippet.plist                      # NSExtension rules + host CFBundleURLTypes

ghast/src/renderer/native-bridge.ts                       # Progressive-enhancement bridge
```

---

## 2. Prerequisites

- **Node.js 20+** and **npm 10+**
- **iOS (macOS only):** Xcode 16+, Xcode Command Line Tools (`xcode-select --install`), and CocoaPods (`brew install cocoapods`)
- **Android:** Android Studio (Ladybug or newer), Android SDK Platform 35, Android Build-Tools 35, and **JDK 17** (or JDK 21 matching your Gradle wrapper)

---

## 3. Build, Install & Sync

### 3.1 Install dependencies and build the web bundle

```bash
# 1. Install and build the Ghast web app (outputs ghast/dist/web/app)
cd ghast
npm install
npm run build

# 2. Install Capacitor 7 and official plugins in mobile/
cd ../mobile
npm install
```

### 3.2 Add native platforms (first time only)

```bash
cd mobile
npm run add:ios
npm run add:android
```

### 3.3 Sync web assets and install native dependencies

Whenever you change Ghast's web app or `capacitor.config.ts`, run:

```bash
cd mobile
npm run sync          # builds ../ghast/dist/web/app, then runs `npx cap sync`
```

Or separately:

```bash
npm run build:web     # rebuild ../ghast/dist/web/app only
npm run cap:sync      # copy web assets & update iOS Pods / Android Gradle plugins
```

#### iOS CocoaPods verification

`npx cap sync` runs `pod install` automatically, or you can run it manually if Xcode reports missing pods:

```bash
cd mobile/ios/App
pod install --repo-update
cd ../..
npm run open:ios
```

#### Android Gradle verification

```bash
cd mobile/android
./gradlew assembleDebug
cd ..
npm run open:android
```

#### Optional live-reload during development

Set `GHAST_DEV_URL` before syncing to point the native WebView at a local dev server:

```bash
GHAST_DEV_URL=http://192.168.1.42:8787/app/ npm run cap:sync
```

Always unset `GHAST_DEV_URL` and run `npm run sync` before creating a release build so the bundled offline assets in `../ghast/dist/web/app` are packaged inside the binary.

---

## 4. Wire the Android Share Sheet & Deep Links

Android apps (Instagram, Chrome, Photos, X, Pinterest, etc.) share images, videos, URLs, and notes via `ACTION_SEND` and `ACTION_SEND_MULTIPLE`.

1. **Copy `ShareReceiverActivity.kt`** into the generated Android project:
   ```bash
   cp mobile/native-templates/android/ShareReceiverActivity.kt \
      mobile/android/app/src/main/java/app/ghast/mobile/ShareReceiverActivity.kt
   ```

2. **Merge `AndroidManifest-share-snippet.xml`** into `mobile/android/app/src/main/AndroidManifest.xml`:
   - Add the `<intent-filter>` for `android:scheme="ghast"` (and optionally HTTPS App Links for `https://ghast.app/app`) inside the existing `.MainActivity` `<activity>` tag.
   - Add the `.ShareReceiverActivity` `<activity>` declaration inside `<application>` with its `ACTION_SEND` (`text/plain`, `image/*`, `video/*`) and `ACTION_SEND_MULTIPLE` (`image/*`, `video/*`) intent filters.

3. **How forwarding works:**
   - `ShareReceiverActivity` extracts `EXTRA_SUBJECT` / `EXTRA_TITLE`, splits URLs and caption text from `EXTRA_TEXT`, copies any `content://` image or video streams into `cacheDir/ghast-share/<batchId>/` (so transient URI permissions never expire), writes a `manifest.json`, and forwards `ghast://share?share=1&...` (plus `EXTRA_WEB_SHARE_PATH = "/app/?share=1&..."`) to `MainActivity`.
   - Capacitor's `@capacitor/app` plugin fires `appUrlOpen`, which `installNativeShareListener()` in `ghast/src/renderer/native-bridge.ts` delivers to Ghast's capture handler.

4. **Test via `adb`:**
   ```bash
   # Test ghast:// deep link directly
   adb shell am start -W -a android.intent.action.VIEW \
     -d "ghast://share?share=1&url=https%3A%2F%2Fghast.app&title=Ghast" \
     app.ghast.mobile

   # Test Android share intent (text + URL)
   adb shell am start -a android.intent.action.SEND -t text/plain \
     --es android.intent.extra.SUBJECT "Reference" \
     --es android.intent.extra.TEXT "https://ghast.app warm obsidian archive" \
     -n app.ghast.mobile/.ShareReceiverActivity
   ```

5. **Status bar & splash colors (light/dark):**
   - `capacitor.config.ts` starts on obsidian (`#0d0d0d`) to prevent a white flash in dark mode.
   - To support adaptive light-mode splash on Android 12+, configure `windowSplashScreenBackground` to `#fcfbf9` in `values/styles.xml` and `#0d0d0d` in `values-night/styles.xml`.

---

## 5. Wire the iOS Share Extension & App Group

iOS Share Extensions run in a separate process and communicate media payloads to the host app via an **App Group** container + the `ghast://share?...` custom URL scheme.

1. **Open the workspace in Xcode:**
   ```bash
   cd mobile && npm run open:ios
   ```

2. **Create the Share Extension target:**
   - In Xcode: **File → New → Target… → iOS → Share Extension**.
   - **Product Name:** `GhastShareExtension`
   - **Bundle Identifier:** `app.ghast.mobile.ShareExtension`
   - **Language:** Swift
   - When prompted *"Activate GhastShareExtension scheme?"*, click **Activate**.

3. **Configure App Groups on BOTH targets:**
   - Select the **`App`** target → **Signing & Capabilities** → **+ Capability** → **App Groups** → enable **`group.app.ghast.mobile`**.
   - Select the **`GhastShareExtension`** target → **Signing & Capabilities** → **+ Capability** → **App Groups** → enable the exact same **`group.app.ghast.mobile`**.

4. **Replace `ShareViewController.swift`:**
   - Copy `mobile/native-templates/ios/ShareViewController.swift` over `mobile/ios/App/GhastShareExtension/ShareViewController.swift`.
   - Delete the boilerplate `MainInterface.storyboard` reference if present (remove `NSExtensionMainStoryboard` from `GhastShareExtension/Info.plist` because `Info-share-snippet.plist` uses `NSExtensionPrincipalClass`).

5. **Merge `Info-share-snippet.plist`:**
   - Copy the `NSExtension` dictionary from `mobile/native-templates/ios/Info-share-snippet.plist` into `mobile/ios/App/GhastShareExtension/Info.plist`.
   - Copy `CFBundleURLTypes` (`ghast`), `LSApplicationQueriesSchemes`, `NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`, and `NSCameraUsageDescription` into `mobile/ios/App/App/Info.plist`.

6. **Verify `AppDelegate.swift` URL handling:**
   Capacitor 7's default `AppDelegate.swift` already forwards `application(_:open:options:)` to `ApplicationDelegateProxy.shared.application(app, open: url, options: options)`, which dispatches `appUrlOpen` to `installNativeShareListener()`.

7. **Test in Simulator or on device:**
   - Build & run the `App` scheme once so the extension registers.
   - Open **Safari** or **Photos**, tap the iOS **Share** button, and select **Ghast**.
   - Verify media files stage under `group.app.ghast.mobile/SharedInbox/<batchId>/` and Ghast opens via `ghast://share?...`.
   - You can also trigger a deep link from the host Mac:
     ```bash
     xcrun simctl openurl booted "ghast://share?share=1&url=https%3A%2F%2Fghast.app&title=Ghast"
     ```

---

## 6. Native Bridge API (`ghast/src/renderer/native-bridge.ts`)

| Export | Native Behavior (Capacitor 7) | Browser / Electron Fallback |
| --- | --- | --- |
| `isNativeMobile()` | Returns `true` when `window.Capacitor.isNativePlatform()` is true | Returns `false` |
| `nativeHaptic(style?)` | `@capacitor/haptics` (`LIGHT`, `MEDIUM`, or `SUCCESS` notification) | `navigator.vibrate(...)` no-op if unavailable |
| `syncNativeStatusBar(dark, bgHex)` | `@capacitor/status-bar` (`setStyle` + `setBackgroundColor`) + `<meta name="theme-color">` | Updates `<meta name="theme-color">` cleanly for Light / Dark / Dusk / Dawn |
| `nativeShareFile(blob, filename, title, text?)` | Writes blob to `CACHE` via `@capacitor/filesystem` and opens `@capacitor/share` (or Web Share Level 2) | `navigator.share({ files })`, returning `false` so caller can fall back to download |
| `installNativeShareListener(onShareUrl)` | Subscribes to `@capacitor/app` `appUrlOpen` + cold-start `getLaunchUrl()` for `ghast://share?...` | Listens for `ghast:share-url` custom window events; returns cleanup `() => void` |

---

## 7. App Store & Google Play Submission

### 7.1 Apple App Store (iOS)

1. **App IDs & Provisioning (Apple Developer Portal):**
   - Register App IDs for both `app.ghast.mobile` and `app.ghast.mobile.ShareExtension`, both with the **App Groups** capability (`group.app.ghast.mobile`).
   - Ensure both targets have **identical** `MARKETING_VERSION` (e.g. `0.7.0`) and `CURRENT_PROJECT_VERSION` (build number) — App Store Connect rejects builds with mismatched extension versions.
   - Ensure deployment target matches (iOS 16.0+) across `App`, `GhastShareExtension`, and `Podfile`.

2. **App Icons & Launch Screen:**
   - Place a 1024×1024 non-transparent icon in `App/Assets.xcassets/AppIcon.appiconset`.
   - Set `LaunchScreen.storyboard` background to an adaptive color asset (`#fcfbf9` Any Appearance, `#0d0d0d` Dark Appearance) so cold launch matches both Light and Dark modes.

3. **Build & Upload:**
   ```bash
   cd mobile
   NODE_ENV=production npm run sync
   npm run open:ios
   ```
   - Select **Any iOS Device (arm64)** → **Product → Archive**.
   - In **Organizer**, click **Distribute App → App Store Connect → Upload**.

4. **TestFlight & App Review Checklist:**
   - Complete App Privacy details in App Store Connect (photos/links saved by the user, account email/handle for sync, no third-party ad tracking).
   - Provide a demo reviewer account (or sign-in instructions) in App Review Notes and note that the Share Extension saves links/images into the user's private Ghast archive.
   - Confirm in-app account deletion works (Ghast already exposes `DELETE /api/me` in Settings, satisfying Apple Guideline 5.1.1(v)).

### 7.2 Google Play (Android)

1. **Generate an Upload Keystore (once, store safely outside git):**
   ```bash
   keytool -genkeypair -v \
     -keystore ghast-upload.jks \
     -alias ghast-upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

2. **Configure signing in `mobile/android/app/build.gradle`** (read passwords from environment variables or an untracked `keystore.properties` file, never commit secrets):
   ```gradle
   signingConfigs {
       release {
           storeFile file(System.getenv("GHAST_KEYSTORE_PATH") ?: "ghast-upload.jks")
           storePassword System.getenv("GHAST_KEYSTORE_PASSWORD")
           keyAlias System.getenv("GHAST_KEY_ALIAS") ?: "ghast-upload"
           keyPassword System.getenv("GHAST_KEY_PASSWORD")
       }
   }
   ```

3. **Build a signed Android App Bundle (`.aab`):**
   ```bash
   cd mobile
   NODE_ENV=production npm run sync
   cd android
   ./gradlew bundleRelease
   ```
   Output: `mobile/android/app/build/outputs/bundle/release/app-release.aab`.

4. **Upload to Google Play Console:**
   - Create app `app.ghast.mobile` and opt into **Play App Signing**.
   - Upload `app-release.aab` to **Internal testing** first, verify Share Sheet capture from Chrome/Photos/Instagram and Story Card sharing on a physical device.
   - Complete the **Data safety** form, **Content rating**, and **Account deletion URL** declarations.
   - Promote to **Closed testing → Production**.
