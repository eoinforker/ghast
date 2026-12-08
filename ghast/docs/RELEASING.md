# Releasing Ghast

How a version of Ghast gets from this repository onto people's computers,
what has to be set up once, and what to check each time.

## The short version

1. Raise `version` in `ghast/package.json`.
2. Write what changed under a `## <version>` heading in `ghast/CHANGELOG.md`.
3. Commit, merge to `main`.
4. Tag that commit `v<version>` and push the tag (or use **Actions → Ghast
   release → Run workflow**, which releases the version in `package.json`
   without a tag; GitHub makes the tag when the draft is published).
5. Wait for the run. Open its summary page: it says which builds were
   signed, and repeats the notes and checksums.
6. Open **Releases**, find the draft, download and try the builds, then
   press **Publish**. Until then nothing is public and no installed copy of
   Ghast knows the version exists.

The workflow (`.github/workflows/ghast-release.yml`) never publishes. It
drafts. A run for a version whose release is already published stops; a run
for a version that is still a draft replaces the draft's files.

## What a release contains

| File | For |
|---|---|
| `Ghast-<v>-mac-arm64.dmg`, `Ghast-<v>-mac-x64.dmg` | Installing on a Mac (Apple silicon, Intel) |
| `Ghast-<v>-mac-arm64.zip`, `Ghast-<v>-mac-x64.zip` | What a Mac updates itself from. Not for people |
| `Ghast-<v>-win-x64.exe` | The Windows installer. Installs for one person, no administrator needed |
| `Ghast-<v>-linux-x86_64.AppImage` | Linux, runs anywhere, updates itself |
| `Ghast-<v>-linux-amd64.deb` | Debian and Ubuntu. Says when a newer one is out; does not replace itself |
| `latest-mac.yml`, `latest.yml`, `latest-linux.yml`, `*.blockmap` | What the updater reads. Do not delete or rename them |
| `SHA256SUMS.txt` | Checksums of every installer: `shasum -a 256 -c SHA256SUMS.txt` |

The website's download page finds these by name. If a name changes, change
the patterns in `site/src/pages/download.html` too.

## Signing: what to set up once

Without any of this the workflow still works. It builds unsigned, says so
in capitals in the log, as a warning on the run and in the draft's notes,
and the app inside is told it cannot update itself (it only says a newer
version is out). To refuse to draft anything unsigned, tick
**require_signing** when running the workflow by hand.

Secrets go in **GitHub → the repository → Settings → Secrets and variables →
Actions → New repository secret**. Names must match exactly. Run
`npm run release:plan` in `ghast/` with the same names in the environment
to see what a build would do; it prints no secret values.

### Mac

A Mac build needs two things: a signature (a certificate) and notarization
(Apple scanning the build and vouching for it). Both need membership of the
Apple Developer Program (99 USD a year, developer.apple.com/programs).
Enrolling as an organisation takes a D-U-N-S number and some days.

**The certificate**

| Secret | What it is |
|---|---|
| `MAC_CERTIFICATE_P12` | A *Developer ID Application* certificate with its private key, exported as .p12, base64 encoded |
| `MAC_CERTIFICATE_PASSWORD` | The password chosen when exporting it |

How to get it:

1. On a Mac, open **Keychain Access → Certificate Assistant → Request a
   Certificate From a Certificate Authority**. Save the request to disk.
2. At developer.apple.com/account → **Certificates** → **+** → **Developer
   ID Application**. Upload the request, download the `.cer`, double-click
   it so it lands in the keychain. Only the Account Holder can make this
   kind of certificate.
3. In Keychain Access, under **My Certificates**, find *Developer ID
   Application: <name> (<team id>)*, open it so the private key shows,
   select both, right-click → **Export 2 items…** → `.p12`, set a password.
4. `base64 -i certificate.p12 | pbcopy` and paste as `MAC_CERTIFICATE_P12`.
   Delete the .p12 afterwards; keep a copy somewhere safe and offline.

It must be *Developer ID Application*. "Apple Development", "Mac App
Distribution" and "Developer ID Installer" certificates will not work.

**Notarization, the recommended way: an App Store Connect API key**

| Secret | What it is |
|---|---|
| `APPLE_API_KEY_P8` | The whole contents of the `AuthKey_XXXXXXXXXX.p8` file, including the BEGIN and END lines |
| `APPLE_API_KEY_ID` | The key's ID, ten characters |
| `APPLE_API_ISSUER` | The issuer ID, a UUID shown above the list of keys |

At appstoreconnect.apple.com → **Users and Access → Integrations → App
Store Connect API → Team Keys → +**. Access: **Developer** is enough. The
.p8 can be downloaded once. Use a team key, not an individual key.

**Notarization, the other way: an Apple ID**

| Secret | What it is |
|---|---|
| `APPLE_ID` | The Apple ID's email address |
| `APPLE_APP_SPECIFIC_PASSWORD` | An app-specific password from account.apple.com → Sign-In and Security → App-Specific Passwords. Not the account's own password |
| `APPLE_TEAM_ID` | The ten-character team ID from developer.apple.com/account → Membership details |

Set one route's three secrets, not both. If both are set the API key is
used. If the certificate is set and neither route is complete, the build is
signed but not notarized, and the run says so: macOS will still stop people
opening it.

What the signature allows is in `assets/entitlements.mac.plist`: what
Electron needs, loading the key listener, and sending Apple Events (to read
the front window's title). Screen Recording and Accessibility are asked of
the person by macOS and need nothing here.

### Windows

Windows shows a SmartScreen warning for any installer it does not trust.
Trust comes from a signature. There are two ways; set one.

**Azure Trusted Signing (recommended)**

Microsoft's signing service (also called Artifact Signing in newer Azure
pages): about 10 USD a month, no hardware token, and SmartScreen trusts it
straight away. Check on Microsoft's page whether it is open to your country
and kind of account before starting; eligibility has been limited.

| Secret | What it is |
|---|---|
| `AZURE_TENANT_ID` | Directory (tenant) ID of the Microsoft Entra directory |
| `AZURE_CLIENT_ID` | Application (client) ID of an app registration made for signing |
| `AZURE_CLIENT_SECRET` | A client secret of that app registration |
| `AZURE_SIGNING_ENDPOINT` | The account's region endpoint, such as `https://eus.codesigning.azure.net` |
| `AZURE_SIGNING_ACCOUNT` | The Trusted Signing account's name |
| `AZURE_SIGNING_PROFILE` | The certificate profile's name |
| `AZURE_SIGNING_PUBLISHER` | The certificate's subject name (CN), exactly: what Windows will show as the publisher |

How to get them, in the Azure portal:

1. Create a **Trusted Signing account** (this gives the account name and
   the endpoint for its region).
2. Under it, complete **Identity validation** (a person or an
   organisation; this is the step that takes days).
3. Create a **Certificate profile** of type *Public Trust*. Its subject
   name is `AZURE_SIGNING_PUBLISHER`.
4. In **Microsoft Entra ID → App registrations → New registration**, make
   an app for the workflow. Note its tenant and client IDs; under
   **Certificates & secrets** make a client secret.
5. On the Trusted Signing account, **Access control (IAM) → Add role
   assignment → Trusted Signing Certificate Profile Signer**, assigned to
   that app registration.

All seven must be set, or the build is unsigned and the run names the ones
it found.

**A certificate file**

| Secret | What it is |
|---|---|
| `WIN_CERTIFICATE_PFX` | A code-signing certificate with its key as .pfx, base64 encoded (`base64 -w0 cert.pfx`) |
| `WIN_CERTIFICATE_PASSWORD` | Its password |

Since June 2023 certificate authorities issue code-signing keys on hardware
tokens or in cloud vaults, which cannot be exported to a file, so this
route only suits a certificate you already hold as a file. An ordinary
(OV) certificate also has to earn SmartScreen's trust over many downloads.

### Linux

Nothing to set up. AppImages and .deb files are not signed here; the
checksums are the check.

## Updates inside the app

Ghast updates itself with `electron-updater` from this repository's GitHub
releases (`src/main/update.ts`, rules in `src/core/update.ts`).

- It looks half a minute after launch and every six hours, at the newest
  **published, non-prerelease** release. It sends nothing about the person
  or their work; it is a plain request to GitHub.
- A newer build is fetched in the background. Then Ghast's menu (the gear
  in the dock) shows one row, "Ghast x.y.z is ready", with a Restart
  button, and the tray menu gains one item. Nothing restarts on its own. An
  update left alone goes in the next time Ghast is quit.
- Settings has **Look for new versions**, which turns all of it off.
- **Help → Check for Updates…** looks now and answers either way.

Whether a copy may update is decided when it is packaged. The release
workflow stamps `ghastUpdates` into the packaged `package.json`:

| Stamp | When | What the app does |
|---|---|---|
| `auto` | Mac signed and notarized; Windows signed; Linux | Fetches and installs (a .deb only announces) |
| `notify` | An unsigned Mac or Windows release | Says "Ghast x.y.z is out" with a button to the releases page |
| none | `npm run dist` by hand, `npm start`, tests | Never looks. The updater is not even loaded |

A Mac cannot install an update that is not signed, which is why unsigned
builds only announce. Once signing is set up, the first signed release has
to be installed by hand; every release after that arrives by itself.

The repository has to be **public** for any of this to work (the website's
download buttons too): installed copies have no token to read a private
repository's releases.

## Links into the app

`ghast://room/<handle>/<slug>` opens a public room in the app and
`ghast://person/<handle>` a person. The scheme is claimed by the
installed app only (Info.plist on a Mac, the .deb's desktop entry on Linux,
and by Ghast itself the first time it runs on Windows or from an AppImage);
a copy run from source never takes it. Anything else
after `ghast://` is ignored; the rules and their tests are in
`src/core/update.ts` and `test/release.test.ts`. Nothing on the website or the
public pages links this way yet.

## Icons

`npm run icons` (in `ghast/`) redraws every icon from the ghost:
`assets/icon.png` (1024, the master; the Mac `.icns` is made from it when
packaging), `assets/icon.ico` (Windows: 16, 24, 32, 48, 64, 128, 256),
`assets/icons/<n>x<n>.png` (Linux: 16 to 512) and the tray images. It needs
Chrome or Playwright's Chromium.

## Trying the packaging without releasing

```
cd ghast
npm run release:plan                 # what would be signed, from the environment
npm run dist                         # installers for this system, unsigned, in release/
npm run dist:dir                     # just the app folder, faster
GHAST_OUT=/tmp/ghast-out npm run dist   # somewhere other than release/
```

A build made this way never looks for updates. To try the updater for
real, add `GHAST_RELEASE=1 GHAST_REPOSITORY=<owner>/<name>` and install the
result alongside a published release with a higher version.

Every push also runs `.github/workflows/ghast.yml`, which tests Ghast and
packages it unsigned on all three systems, so a packaging mistake shows up
before release day. Its builds are attached to the run.

## Before pressing Publish

- [ ] The run's summary shows no "UNSIGNED" or "NOT notarized" notice you
      did not expect.
- [ ] Mac: open the .dmg on a Mac that has never run Ghast. It opens with
      no warning beyond "downloaded from the Internet". Capture something:
      Screen Recording is asked for once.
- [ ] Windows: run the installer on a clean machine. No SmartScreen
      warning; Ghast is in the Start menu; uninstalling leaves the archive.
- [ ] Linux: `chmod +x` the AppImage and run it; install the .deb.
- [ ] On each: an older installed Ghast offers this version after it is
      published (try with a prerelease first if unsure).
- [ ] Open `ghast://person/<a real handle>` from a browser's address bar.
- [ ] The notes read well to someone who does not build Ghast.

## What the packages say about who made them

In `ghast/package.json`:

- There is no `homepage`. `scripts/release.cjs` gives each package the
  address of the repository it was built from (`GITHUB_REPOSITORY`, or
  the `origin` remote), and the .deb shows that as its website. To point
  somewhere else, add `homepage` once the website has a domain.
- `author` is `Ghast`, with no address, and `build.linux.maintainer` is
  `The Ghast contributors`: the .deb needs a maintainer, and there is no
  mailbox to name. Put a real contact address in `build.linux.maintainer`
  (`Name <address>`) once one exists; a distribution's archive would ask
  for it.
- `build.copyright` (`Copyright © 2026 Ghast`): the legal owner's name, to
  be set by whoever that is.
- `build.appId` (`app.ghast.desktop`): fine as it is, but it can never
  change after the first release without breaking updates and, on a Mac,
  the permissions people have granted.

## Things to know

- **Versions only go up.** The updater ignores anything not newer than what
  is installed, and a published release is never edited by the workflow.
- **Prereleases** (`1.0.0-beta.1`) are drafted as prereleases and are not
  offered to installed copies.
- **Windows on ARM and Linux on ARM** are not built. The x64 Windows build
  runs on ARM under emulation.
