# Ghast for Android

The phone app: Ghast's web app in a [Capacitor](https://capacitorjs.com) shell (MIT), with what only a phone has
around it. The habit it is for: you see something in another app, press Share, choose Ghast, type why, and it is in
your archive.

- **Share to Ghast** from any app: a picture, several pictures, a link or words. A small sheet shows what was shared,
  one line for "Why?", the project (the one you used last comes first) and Save. Signed out, the sheet still opens and
  what you save waits on the phone, with its why, until you sign in.
- **The add button** offers Take a photo (the phone's camera app) and Choose photos (the system's photo picker), and
  both open the same sheet. Neither needs a permission: the app asks for nothing but the network.
- A light tap under the finger on save, the back gesture, the bars and the launch screen in the page's colour, light
  or dark as the system is, and Undo on everything the sheet keeps.
- **No connection:** what is kept goes into the archive on the phone at once and is sent when the connection is back,
  as the web app always does.

## How it is put together

```
android/
  capacitor.config.json   app id so.ghast.app, the service's /app as the page, the offline page
  shell/offline.html      shown only if the very first open has no connection
  scripts/sync.mjs        writes www/ and runs `cap sync android`
  android/                the Gradle project (Android Studio opens this folder)
    app/src/main/java/so/ghast/app/
      MainActivity.java   launch screen, edge-to-edge padding, the back gesture, receiving shares
      GhastPlugin.java    the page's one door to the phone: window.Capacitor.Plugins.Ghast
      Inbox.java          shared things kept in the app's own files until the page has them
```

The page side is in the web app: `ghast/src/web/shell.ts` (the door, absent in a browser) and
`ghast/src/web/phone.tsx` (the sheet, the back gesture, the bars). See "Ghast on Android" in
`ghast/docs/ARCHITECTURE.md`.

**Why the app opens the page from the service rather than carrying a copy.** Signing in sets `__Host-ghast`, a cookie
that is HttpOnly, SameSite=Strict and bound to the service's own host. A copy of the page served from inside the app
would have an address of its own (`https://localhost`), so the cookie would never be sent with its requests and the
service would refuse them as coming from another site. Opened from the service, the page is on the cookie's own host:
sign-in, the cookie and the second value against forged requests all work exactly as in a browser, and the app is never
handed a token. The page's service worker keeps it for opening offline after the first visit; Capacitor's bridge is
added to the page as it starts (a document-start script), so the page's strict policy needs no change. The cost: the
page is the deployed one, so a change to `ghast/src/web` reaches the app when `deploy.yml` deploys it, without a new
app release, and the first open needs a connection.

## Build it

Needs Node 24 or later, JDK 21 and the Android SDK (platform 37, build tools 37).

```bash
cd android
npm ci
node scripts/sync.mjs                         # www/ and the Capacitor sync
cd android && ./gradlew assembleDebug         # app/build/outputs/apk/debug/app-debug.apk
./gradlew bundleRelease                       # app/build/outputs/bundle/release/app-release.aab (unsigned)
```

`adb install -r app/build/outputs/apk/debug/app-debug.apk` puts it on a phone with USB debugging on.

**Against a local service** (never a real account for trying things out): run the service on this computer
(`cd ghast && node build.mjs && npm run service`), then

```bash
GHAST_SERVICE=http://localhost:8787 node scripts/sync.mjs
cd android && ./gradlew assembleDebug && adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8787 tcp:8787                 # the phone's localhost:8787 is this computer's
```

Plain http is allowed to `localhost` in debug builds only (`app/src/debug`). The address is written into the copy of the
config inside the Android project, never into `capacitor.config.json`; run `node scripts/sync.mjs` without it to go
back to the real service.

## In CI

`.github/workflows/android.yml` runs on every push to `main` that touches `android/` or `ghast/src/web`, and by hand
(Actions, Android, Run workflow). It builds the web app, syncs Capacitor and builds the debug APK and the release
bundle, uploaded as the run's artifacts `ghast-android-debug-apk` and `ghast-android-release-aab`. Each build's version
code is the run number; its version name is the one in `ghast/package.json`.

## Signing for Google Play

Off until you turn it on. Google Play signs the app people download with its own key (Play App Signing); you sign what
you upload with an **upload key**, which can be replaced through Play support if it is ever lost.

1. **Make the upload key**, once, on your own computer, and keep the file and both passwords in your password manager:

   ```bash
   keytool -genkeypair -v -keystore ghast-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
   ```

2. **Add it as four repository secrets** (GitHub, the repository, Settings, Secrets and variables, Actions, New
   repository secret), or with the GitHub CLI:

   ```bash
   base64 -w0 ghast-upload.jks | gh secret set ANDROID_UPLOAD_KEYSTORE   # on a Mac: base64 -i ghast-upload.jks | gh secret set …
   gh secret set ANDROID_UPLOAD_STORE_PASSWORD      # the keystore's password
   gh secret set ANDROID_UPLOAD_KEY_ALIAS           # upload
   gh secret set ANDROID_UPLOAD_KEY_PASSWORD        # the key's password (the same as the keystore's unless you chose another)
   ```

3. **That turns signing on.** The next run of the Android workflow signs `app-release.aab` with the upload key and says
   so on its summary page; without the secrets it says the bundle is unsigned. The key is written to the runner's
   temporary folder for the build and deleted after it. To sign on your own computer instead, set
   `GHAST_UPLOAD_KEYSTORE` (the path to the .jks), `GHAST_UPLOAD_STORE_PASSWORD`, `GHAST_UPLOAD_KEY_ALIAS` and
   `GHAST_UPLOAD_KEY_PASSWORD` before `./gradlew bundleRelease`.

## Publishing on Google Play

1. A Google Play developer account (play.google.com/console, a one-time fee and identity checks). A new personal
   account must run a closed test with at least 12 testers for 14 days before it can publish to everyone.
2. Create the app: name Ghast, default language, app (not game), free.
3. Turn signing on (above), run the Android workflow, download `ghast-android-release-aab` and upload the `.aab` to an
   internal or closed testing track. Accept Play App Signing when asked.
4. The store listing: a short and a full description, the icon (512 x 512, from `ghast/assets/icon.png`), a feature
   graphic (1024 x 500) and at least two phone screenshots.
5. App content: a privacy policy URL (the website's privacy page), the Data safety form (an account: email and name;
   what a person keeps, stored on the service; nothing shared with third parties; no tracking), content rating, target
   audience (not children), no ads.
6. Promote the release from testing to production when the closed test is done.

Every later release: run the workflow (a push to `main` does it), upload the new bundle to the track. A change only to
the web app needs no new app release: the app opens the page the service serves.

## What has been checked

- The debug APK and the release bundle build from a clean checkout (Gradle 9.8, Android Gradle Plugin 9.4, compile and
  target SDK 37, minimum SDK 26). The built manifest asks only for the network, and lists the share target for
  `image/*` and `text/plain` (one) and `image/*` (several).
- The share sheet, end to end against a local service, in a phone-sized browser with the door stood in for: signed
  out (saved with its why, kept until sign-up, then put in), signed in (the project chosen, last used first next
  time, Undo), closed without saving, the back gesture, the camera row on the add button.
- Not checked here: the app on an emulator or a phone (the build machine has no hardware virtualisation). Worth doing
  by hand before the first release: share one picture, several pictures, a link from a browser and words from notes;
  take a photo; turn on airplane mode, share, turn it off; switch the system to dark.
