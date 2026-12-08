// Packages Ghast for the system this runs on, signing it when the keys are there
// and saying so loudly when they are not. Nothing here publishes anything.
//
//   node scripts/release.cjs plan              what would be built and signed, as JSON
//   node scripts/release.cjs build [--dir]     package into release/ (--dir: the app folder only, no installers)
//   node scripts/release.cjs notes [version]   that version's part of CHANGELOG.md
//   node scripts/release.cjs checksums <dir>   write SHA256SUMS.txt for the installers in <dir>
//   node scripts/release.cjs check-tag <tag>   fail unless the tag is v<version in package.json>
//
// The keys are read from the environment; docs/RELEASING.md says which and how to get them.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
const pkg = () => JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const has = (env, ...names) => names.every(n => typeof env[n] === 'string' && env[n].trim() !== '');
const some = (env, ...names) => names.filter(n => has(env, n));

/**
 * Decides, from the environment alone, how this system's build is signed.
 * Returns the changes to electron-builder's config, the environment it
 * needs, files to write first (a key that has to exist on disk), and what
 * to tell whoever is watching. Pure: it reads and writes nothing.
 *
 * `updates` is the stamp the app reads to decide whether it may update
 * itself: "auto" only when the build can really replace itself, "notify"
 * when it can only say a newer one exists, and none at all outside a
 * release (GHAST_RELEASE=1), so a build made by hand never looks.
 */
function plan(env, platform, tmp = os.tmpdir()) {
  const out = { platform, signed: false, notarized: false, route: 'none', updates: null, config: {}, env: {}, files: [], notices: [], errors: [] };
  const release = env.GHAST_RELEASE === '1';

  if (platform === 'darwin') {
    if (has(env, 'MAC_CERTIFICATE_P12')) {
      out.signed = true; out.route = 'developer-id';
      out.env.CSC_LINK = env.MAC_CERTIFICATE_P12.trim();
      out.env.CSC_KEY_PASSWORD = env.MAC_CERTIFICATE_PASSWORD ?? '';
      const key = ['APPLE_API_KEY_P8', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'], id = ['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'];
      if (has(env, ...key)) {
        // notarytool wants the key as a file.
        const file = path.join(tmp, `AuthKey_${env.APPLE_API_KEY_ID.trim().replace(/[^A-Za-z0-9]/g, '')}.p8`);
        out.files.push({ path: file, contents: env.APPLE_API_KEY_P8.trim() + '\n' });
        Object.assign(out.env, { APPLE_API_KEY: file, APPLE_API_KEY_ID: env.APPLE_API_KEY_ID.trim(), APPLE_API_ISSUER: env.APPLE_API_ISSUER.trim() });
        out.notarized = true; out.route += ' + notarized with an App Store Connect key';
      } else if (has(env, ...id)) {
        Object.assign(out.env, { APPLE_ID: env.APPLE_ID.trim(), APPLE_APP_SPECIFIC_PASSWORD: env.APPLE_APP_SPECIFIC_PASSWORD.trim(), APPLE_TEAM_ID: env.APPLE_TEAM_ID.trim() });
        out.notarized = true; out.route += ' + notarized with an Apple ID';
      } else {
        out.config.mac = { notarize: false };
        const part = [...some(env, ...key), ...some(env, ...id)];
        out.notices.push(`The Mac build is signed but NOT notarized${part.length ? ` (only ${part.join(', ')} set; a route needs all three of its secrets)` : ''}. macOS will still refuse to open it without a trip to System Settings.`);
      }
    } else {
      // No certificate: sign ad hoc, so Apple silicon Macs will run it at all, and promise nothing more.
      out.config.mac = { identity: '-', hardenedRuntime: false, notarize: false };
      out.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
      out.notices.push('The Mac build is UNSIGNED (no MAC_CERTIFICATE_P12). People will have to allow it by hand in System Settings, and it cannot update itself.');
    }
    if (release) out.updates = out.signed && out.notarized ? 'auto' : 'notify';
  }

  else if (platform === 'win32') {
    const azure = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_SIGNING_ENDPOINT', 'AZURE_SIGNING_ACCOUNT', 'AZURE_SIGNING_PROFILE', 'AZURE_SIGNING_PUBLISHER'];
    if (has(env, ...azure)) {
      out.signed = true; out.route = 'azure trusted signing';
      out.config.win = { azureSignOptions: { publisherName: env.AZURE_SIGNING_PUBLISHER.trim(), endpoint: env.AZURE_SIGNING_ENDPOINT.trim(), codeSigningAccountName: env.AZURE_SIGNING_ACCOUNT.trim(), certificateProfileName: env.AZURE_SIGNING_PROFILE.trim() } };
      for (const n of azure.slice(0, 3)) out.env[n] = env[n].trim();
    } else if (has(env, 'WIN_CERTIFICATE_PFX')) {
      out.signed = true; out.route = 'certificate file';
      out.env.WIN_CSC_LINK = env.WIN_CERTIFICATE_PFX.trim();
      out.env.WIN_CSC_KEY_PASSWORD = env.WIN_CERTIFICATE_PASSWORD ?? '';
    } else {
      const part = some(env, ...azure);
      out.notices.push(`The Windows installer is UNSIGNED${part.length ? ` (Azure signing needs all seven settings; only ${part.join(', ')} set)` : ' (no AZURE_* settings and no WIN_CERTIFICATE_PFX)'}. SmartScreen will warn before it runs.`);
    }
    if (release) out.updates = out.signed ? 'auto' : 'notify';
  }

  else {
    // Linux packages are not signed. An AppImage replaces itself; a .deb is told where the new one is (the app decides which it is).
    out.route = 'not applicable';
    if (release) out.updates = 'auto';
  }

  // Where the app will look for newer builds: this repository's releases. Without one the build carries no update feed at all.
  const slug = /^([\w.-]+)\/([\w.-]+)$/.exec((env.GHAST_REPOSITORY || env.GITHUB_REPOSITORY || '').trim());
  out.config.publish = slug ? { provider: 'github', owner: slug[1], repo: slug[2], releaseType: 'draft' } : null;
  // The package's website is the repository it was built from, worked out here so no address has to be written into package.json.
  const meta = { ...(out.updates ? { ghastUpdates: out.updates } : {}), ...(slug ? { homepage: `https://github.com/${slug[1]}/${slug[2]}` } : {}) };
  if (Object.keys(meta).length) out.config.extraMetadata = meta;
  if (!slug && platform === 'linux') out.notices.push('The repository this was built from is not known, so the packages carry no website and a .deb cannot be made. Set GHAST_REPOSITORY to owner/name.');
  if (release && !slug) out.errors.push('A release has to know its repository: set GITHUB_REPOSITORY (GitHub Actions does) or GHAST_REPOSITORY to owner/name.');
  if (env.GHAST_REQUIRE_SIGNING === '1' && platform !== 'linux' && !(out.signed && (platform !== 'darwin' || out.notarized)))
    out.errors.push('GHAST_REQUIRE_SIGNING is set, and this build would not be fully signed.');
  return out;
}

/** The plan with every secret value replaced, safe to print. */
function redact(p) {
  return { ...p, env: Object.fromEntries(Object.entries(p.env).map(([k, v]) => [k, /AUTO_DISCOVERY|KEY_ID|ISSUER|TEAM_ID|^APPLE_API_KEY$/.test(k) ? v : v ? '(set)' : '(empty)'])), files: p.files.map(f => ({ path: f.path, contents: '(secret)' })) };
}

/** One version's section of the changelog, without its heading. Null when it has none. */
function notes(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const heading = l => /^##\s+\[?v?([^\]\s]+)\]?/.exec(l)?.[1];
  const start = lines.findIndex(l => heading(l) === version);
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (end < 0) end = lines.length;
  // Link definitions at the foot of the file belong to no section.
  const body = lines.slice(start + 1, end).filter(l => !/^\[[^\]]+\]:\s/.test(l)).join('\n').trim();
  return body || null;
}

const INSTALLERS = /\.(dmg|zip|exe|AppImage|deb)$/;
/** "hash  name" for each installer, the format `shasum -a 256 -c` reads. */
function checksums(dir) {
  return fs.readdirSync(dir).filter(f => INSTALLERS.test(f)).sort()
    .map(f => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')}  ${f}`).join('\n') + '\n';
}

/** A tag releases exactly the version in package.json, or nothing. */
function tagProblem(tag, version) {
  if (!/^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(tag)) return `"${tag}" is not a release tag. Use v${version}.`;
  if (tag !== `v${version}`) return `The tag is ${tag} but package.json says ${version}. Change the version, add it to CHANGELOG.md, commit, then tag v<that version>.`;
  return null;
}

/** Says it where it will be seen: the log, the run's annotations, and the run's summary page. */
function announce(p) {
  const ci = process.env.GITHUB_ACTIONS === 'true';
  const say = (kind, text) => {
    const bar = '!'.repeat(78);
    console.log(`\n${bar}\n  ${kind === 'error' ? 'STOPPED' : 'NOTICE'}: ${text}\n${bar}\n`);
    // An everyday build is expected to be unsigned; only a release makes a fuss on the run's page.
    if (ci && (kind === 'error' || process.env.GHAST_RELEASE === '1')) console.log(`::${kind} title=Ghast signing::${text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
    if (process.env.GITHUB_STEP_SUMMARY && (kind === 'error' || process.env.GHAST_RELEASE === '1')) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `> **${kind === 'error' ? 'Stopped' : 'Notice'}:** ${text}\n\n`);
  };
  for (const n of p.notices) say('warning', `${n} See ghast/docs/RELEASING.md.`);
  for (const e of p.errors) say('error', e);
  if (!p.notices.length && !p.errors.length && p.platform !== 'linux') console.log(`Signing: ${p.route}.`);
}

/** owner/name of the GitHub repository this checkout came from, if it can be told. */
function originSlug() {
  try {
    const url = require('node:child_process').execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const m = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(\.git)?$/.exec(url);
    return m ? `${m[1]}/${m[2]}` : '';
  } catch { return ''; }
}

async function build(argv) {
  if (!process.env.GITHUB_REPOSITORY && !process.env.GHAST_REPOSITORY) process.env.GHAST_REPOSITORY = originSlug();
  const p = plan(process.env, process.platform, process.env.RUNNER_TEMP || os.tmpdir());
  announce(p);
  if (p.errors.length) process.exit(1);
  for (const f of p.files) fs.writeFileSync(f.path, f.contents, { mode: 0o600 });
  // The names this script reads must not leak into the packager under another meaning; set exactly what the plan says.
  for (const k of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD', 'APPLE_API_KEY']) delete process.env[k];
  Object.assign(process.env, p.env);

  const builder = require('electron-builder');
  // Only the differences: the packager lays them over the "build" section of package.json itself.
  const config = { ...p.config };
  const base = pkg().build;
  // GHAST_OUT builds somewhere else, for trying the packaging without touching release/.
  if (process.env.GHAST_OUT) config.directories = { ...base.directories, output: path.resolve(process.env.GHAST_OUT) };
  if (process.env.GHAST_ELECTRON_DIST) config.electronDist = path.resolve(process.env.GHAST_ELECTRON_DIST);
  try {
    const made = await builder.build({ projectDir: root, config, publish: 'never', dir: argv.includes('--dir') });
    const outDir = path.resolve(root, (config.directories ?? base.directories).output);
    // What was done, beside what was made, so the release can say it.
    fs.writeFileSync(path.join(outDir, `signing-${p.platform}.json`), JSON.stringify({ platform: p.platform, signed: p.signed, notarized: p.notarized, route: p.route, updates: p.updates, feed: !!p.config.publish, notices: p.notices }, null, 2) + '\n');
    console.log(made.map(f => path.relative(root, f)).join('\n'));
  } finally {
    for (const f of p.files) fs.rmSync(f.path, { force: true });
  }
}

/** What the release page adds under the changelog when a build went out unsigned. */
function signingNote(reports) {
  const lines = reports.flatMap(r => r.notices ?? []);
  if (!lines.length) return '';
  return `\n\n---\n\n**Before installing.** ${lines.join(' ')}\n`;
}

async function main() {
  const [cmd, ...argv] = process.argv.slice(2);
  if (cmd === 'plan') { const p = plan(process.env, argv[0] || process.platform); console.log(JSON.stringify(redact(p), null, 2)); process.exitCode = p.errors.length ? 1 : 0; }
  else if (cmd === 'build') await build(argv);
  else if (cmd === 'notes') {
    const version = (argv[0] || pkg().version).replace(/^v/, '');
    const text = notes(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), version);
    if (!text) { console.error(`CHANGELOG.md has nothing under "## ${version}". Write what changed before releasing.`); process.exit(1); }
    // With a folder of signing-*.json reports, the notes also say which builds are unsigned.
    const dir = argv[1];
    const reports = dir && fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^signing-\w+\.json$/.test(f)).sort().map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : [];
    process.stdout.write(text + signingNote(reports) + '\n');
  }
  else if (cmd === 'checksums') { const dir = argv[0] || path.join(root, 'release'); const text = checksums(dir); fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), text); process.stdout.write(text); }
  else if (cmd === 'check-tag') { const problem = tagProblem(argv[0] ?? '', pkg().version); if (problem) { console.error(problem); process.exit(1); } console.log(`${argv[0]} matches package.json.`); }
  else { console.error('Usage: node scripts/release.cjs plan | build [--dir] | notes [version] [reports dir] | checksums <dir> | check-tag <tag>'); process.exit(2); }
}

module.exports = { plan, redact, notes, checksums, tagProblem, signingNote };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
