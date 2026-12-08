import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { UpdateState, linkInArgs, linkRoute, linkURL, newer, parseLink, routeLink, updateMode, updateRow } from '../src/core/update';

const release = require('../scripts/release.cjs') as {
  plan(env: Record<string, string | undefined>, platform: string, tmp?: string): any;
  redact(p: any): any;
  notes(changelog: string, version: string): string | null;
  checksums(dir: string): string;
  tagProblem(tag: string, version: string): string | null;
  signingNote(reports: any[]): string;
};
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('whether a copy of Ghast may update itself', () => {
  const shipped = { packaged: true, testing: false, stamp: 'auto', platform: 'darwin' };

  it('never looks under test, from source, or in a build nobody stamped', () => {
    expect(updateMode({ ...shipped, testing: true })).toBe('off');
    expect(updateMode({ ...shipped, packaged: false })).toBe('off');
    expect(updateMode({ ...shipped, stamp: undefined })).toBe('off');
    expect(updateMode({ ...shipped, stamp: true })).toBe('off');
    expect(updateMode({ ...shipped, stamp: 'yes' })).toBe('off');
  });

  it('goes as far as the stamp says, and no further', () => {
    expect(updateMode(shipped)).toBe('auto');
    expect(updateMode({ ...shipped, stamp: 'notify' })).toBe('notify');
    expect(updateMode({ ...shipped, platform: 'win32' })).toBe('auto');
  });

  it('is the person’s to turn off', () => {
    expect(updateMode({ ...shipped, setting: false })).toBe('off');
    expect(updateMode({ ...shipped, setting: true })).toBe('auto');
    expect(updateMode({ ...shipped, setting: undefined })).toBe('auto');
  });

  it('on Linux only an AppImage replaces itself', () => {
    expect(updateMode({ ...shipped, platform: 'linux', appImage: true })).toBe('auto');
    expect(updateMode({ ...shipped, platform: 'linux', appImage: false })).toBe('notify');
    expect(updateMode({ ...shipped, platform: 'linux' })).toBe('notify');
  });

  it('knows a later version from an earlier one', () => {
    expect(newer('0.7.0', '0.7.1')).toBe(true);
    expect(newer('0.7.0', '0.10.0')).toBe(true);
    expect(newer('0.9.9', '1.0.0')).toBe(true);
    expect(newer('0.7.0', '0.7.0')).toBe(false);
    expect(newer('0.7.1', '0.7.0')).toBe(false);
    expect(newer('1.0.0-beta.1', '1.0.0')).toBe(true);
    expect(newer('1.0.0', '1.0.0-beta.1')).toBe(false);
    expect(newer('1.0.0-beta.2', '1.0.0-beta.10')).toBe(true);
    expect(newer('0.7.0', 'latest')).toBe(false);
    expect(newer('0.7.0', '')).toBe(false);
  });

  it('says one thing in the menu, and only when there is something to do', () => {
    const s = (patch: Partial<UpdateState>): UpdateState => ({ mode: 'auto', phase: 'idle', ...patch });
    expect(updateRow(undefined)).toBeNull();
    expect(updateRow(s({}))).toBeNull();
    expect(updateRow(s({ phase: 'checking' }))).toBeNull();
    expect(updateRow(s({ phase: 'downloading', version: '0.8.0' }))).toBeNull();
    expect(updateRow(s({ phase: 'ready', version: '0.8.0' }))).toEqual({ text: 'Ghast 0.8.0 is ready', action: 'restart', button: 'Restart' });
    expect(updateRow(s({ mode: 'notify', phase: 'available', version: '0.8.0' }))).toEqual({ text: 'Ghast 0.8.0 is out', action: 'download', button: 'Get it' });
    // Never a restart in a copy that can't install, never anything in one that doesn't update.
    expect(updateRow(s({ mode: 'notify', phase: 'ready', version: '0.8.0' }))).toBeNull();
    expect(updateRow(s({ mode: 'off', phase: 'ready', version: '0.8.0' }))).toBeNull();
    expect(updateRow(s({ phase: 'ready' }))).toBeNull();
  });
});

describe('ghast:// links', () => {
  it('open a public room or a person', () => {
    expect(parseLink('ghast://room/ada/brand-guidelines')).toEqual({ at: 'room', handle: 'ada', slug: 'brand-guidelines' });
    expect(parseLink('ghast://person/ada')).toEqual({ at: 'person', handle: 'ada' });
    expect(parseLink('ghast://person/@ada/')).toEqual({ at: 'person', handle: 'ada' });
    expect(parseLink('GHAST://Room/Ada/Brand-Guidelines')).toEqual({ at: 'room', handle: 'ada', slug: 'brand-guidelines' });
  });

  it('drop anything that is not exactly that', () => {
    for (const bad of [
      '', 'ghast://', 'ghast://room', 'ghast://room/ada', 'ghast://person/ada/extra', 'ghast://room/ada/x/y',
      'ghast://settings', 'ghast://room/ada/slug?next=file:///etc/passwd', 'ghast://room/ada/slug#frag',
      'ghast://room/../../etc', 'ghast://room/a/slug', 'ghast://room/ada/sl ug', 'ghast://room/ada/%2e%2e',
      'https://room/ada/slug', 'file:///ghast://room/ada/slug', 'ghast:room/ada/slug', `ghast://room/ada/${'a'.repeat(61)}`,
      `ghast://person/${'a'.repeat(300)}`, 'ghast://room/ada/<script>',
    ]) expect(parseLink(bad), bad).toBeNull();
    expect(parseLink(undefined as any)).toBeNull();
  });

  it('go to the window as a route and come back the same', () => {
    for (const url of ['ghast://room/ada/brand-guidelines', 'ghast://person/ada']) {
      const link = parseLink(url)!;
      expect(linkURL(link)).toBe(url);
      expect(routeLink(linkRoute(link))).toEqual(link);
    }
    // The window's other routes are not links.
    expect(routeLink('review')).toBeNull();
    expect(routeLink('')).toBeNull();
    expect(routeLink('island')).toBeNull();
    expect(routeLink('room/ada')).toBeNull();
  });

  it('are found among the arguments of a second launch', () => {
    expect(linkInArgs(['C:\\Ghast\\Ghast.exe', '--allow-file-access', 'ghast://room/ada/refs'])).toEqual({ at: 'room', handle: 'ada', slug: 'refs' });
    expect(linkInArgs(['/opt/Ghast/ghast', '--no-sandbox'])).toBeNull();
    expect(linkInArgs(['ghast', '--flag=ghast://room/ada/refs'])).toBeNull();
    expect(linkInArgs(['ghast', 'ghast://nonsense', 'ghast://person/ada'])).toEqual({ at: 'person', handle: 'ada' });
  });
});

describe('how a build is signed', () => {
  const mac = { MAC_CERTIFICATE_P12: 'QUJD', MAC_CERTIFICATE_PASSWORD: 'pw' };
  const key = { APPLE_API_KEY_P8: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----', APPLE_API_KEY_ID: 'ABC123DEFG', APPLE_API_ISSUER: '11111111-2222-3333-4444-555555555555' };
  const appleID = { APPLE_ID: 'someone@example.com', APPLE_APP_SPECIFIC_PASSWORD: 'abcd-efgh-ijkl-mnop', APPLE_TEAM_ID: 'TEAM123456' };
  const azure = { AZURE_TENANT_ID: 't', AZURE_CLIENT_ID: 'c', AZURE_CLIENT_SECRET: 's', AZURE_SIGNING_ENDPOINT: 'https://eus.codesigning.azure.net', AZURE_SIGNING_ACCOUNT: 'acct', AZURE_SIGNING_PROFILE: 'prof', AZURE_SIGNING_PUBLISHER: 'Ghast' };
  const R = { GHAST_RELEASE: '1', GITHUB_REPOSITORY: 'someone/ghast' };

  it('with no secrets, builds unsigned on every system and says so', () => {
    const m = release.plan(R, 'darwin'), w = release.plan(R, 'win32'), l = release.plan(R, 'linux');
    expect(m.signed).toBe(false);
    expect(m.config.mac).toEqual({ identity: '-', hardenedRuntime: false, notarize: false });
    expect(m.notices.join(' ')).toMatch(/UNSIGNED/);
    expect(m.updates).toBe('notify');
    expect(w.signed).toBe(false);
    expect(w.config.win).toBeUndefined();
    expect(w.notices.join(' ')).toMatch(/UNSIGNED/);
    expect(w.updates).toBe('notify');
    expect(l.notices).toEqual([]);
    expect(l.updates).toBe('auto');
    for (const p of [m, w, l]) expect(p.errors).toEqual([]);
  });

  it('stamps nothing outside a release, so a build made by hand never updates', () => {
    for (const platform of ['darwin', 'win32', 'linux']) {
      const p = release.plan({ ...mac, ...key, ...azure }, platform);
      expect(p.updates).toBeNull();
      expect(p.config.extraMetadata).toBeUndefined();
    }
    expect(release.plan({ ...R, ...mac, ...key }, 'darwin').config.extraMetadata.ghastUpdates).toBe('auto');
  });

  it('says who made the package without an address written down anywhere', () => {
    // No placeholder and nobody's mailbox in package.json: the website is the repository the build came from.
    const pkg = JSON.parse(read('package.json'));
    expect(JSON.stringify(pkg)).not.toMatch(/example\.(com|org)|@[\w-]+\.\w+/);
    expect(pkg.author).toEqual({ name: 'Ghast' });
    expect(pkg.homepage).toBeUndefined();
    expect(pkg.build.linux.maintainer).toBe('The Ghast contributors'); // a .deb will not build without one
    expect(release.plan({ GHAST_REPOSITORY: 'someone/ghast' }, 'linux').config.extraMetadata).toEqual({ homepage: 'https://github.com/someone/ghast' });
    const lost = release.plan({}, 'linux');
    expect(lost.config.extraMetadata).toBeUndefined();
    expect(lost.notices.join(' ')).toMatch(/GHAST_REPOSITORY/);
  });

  it('signs and notarizes a Mac build with an App Store Connect key', () => {
    const p = release.plan({ ...R, ...mac, ...key }, 'darwin', '/tmp/x');
    expect(p.signed && p.notarized).toBe(true);
    expect(p.env.CSC_LINK).toBe('QUJD');
    expect(p.env.CSC_KEY_PASSWORD).toBe('pw');
    expect(p.env.APPLE_API_KEY).toBe(path.join('/tmp/x', 'AuthKey_ABC123DEFG.p8'));
    expect(p.files).toEqual([{ path: p.env.APPLE_API_KEY, contents: key.APPLE_API_KEY_P8 + '\n' }]);
    // The config in package.json already asks for the hardened runtime; nothing is turned off.
    expect(p.config.mac).toBeUndefined();
    expect(p.notices).toEqual([]);
    expect(p.updates).toBe('auto');
  });

  it('or with an Apple ID', () => {
    const p = release.plan({ ...R, ...mac, ...appleID }, 'darwin');
    expect(p.notarized).toBe(true);
    expect(p.env.APPLE_TEAM_ID).toBe('TEAM123456');
    expect(p.files).toEqual([]);
    expect(p.updates).toBe('auto');
  });

  it('says when a Mac build is signed but cannot be notarized, and names what is missing', () => {
    const p = release.plan({ ...R, ...mac, APPLE_API_KEY_ID: 'ABC123DEFG' }, 'darwin');
    expect(p.signed).toBe(true);
    expect(p.notarized).toBe(false);
    expect(p.config.mac).toEqual({ notarize: false });
    expect(p.notices.join(' ')).toMatch(/NOT notarized.*APPLE_API_KEY_ID/);
    expect(p.updates).toBe('notify');
  });

  it('ignores notarization secrets when there is no certificate to sign with', () => {
    const p = release.plan({ ...R, ...key }, 'darwin');
    expect(p.signed).toBe(false);
    expect(p.env.APPLE_API_KEY).toBeUndefined();
    expect(p.files).toEqual([]);
  });

  it('signs Windows with Azure, or with a certificate file', () => {
    const a = release.plan({ ...R, ...azure }, 'win32');
    expect(a.signed).toBe(true);
    expect(a.config.win.azureSignOptions).toEqual({ publisherName: 'Ghast', endpoint: 'https://eus.codesigning.azure.net', codeSigningAccountName: 'acct', certificateProfileName: 'prof' });
    expect(a.env).toMatchObject({ AZURE_TENANT_ID: 't', AZURE_CLIENT_ID: 'c', AZURE_CLIENT_SECRET: 's' });
    expect(a.updates).toBe('auto');
    const f = release.plan({ ...R, WIN_CERTIFICATE_PFX: 'UEZY', WIN_CERTIFICATE_PASSWORD: 'pw' }, 'win32');
    expect(f.signed).toBe(true);
    expect(f.env).toEqual({ WIN_CSC_LINK: 'UEZY', WIN_CSC_KEY_PASSWORD: 'pw' });
    const half = release.plan({ ...R, AZURE_TENANT_ID: 't', AZURE_CLIENT_ID: 'c' }, 'win32');
    expect(half.signed).toBe(false);
    expect(half.notices.join(' ')).toMatch(/only AZURE_TENANT_ID, AZURE_CLIENT_ID set/);
  });

  it('treats an empty secret as absent (GitHub passes unset secrets as empty strings)', () => {
    const p = release.plan({ ...R, MAC_CERTIFICATE_P12: '', WIN_CERTIFICATE_PFX: '  ' }, 'darwin');
    expect(p.signed).toBe(false);
    expect(release.plan({ ...R, WIN_CERTIFICATE_PFX: '  ' }, 'win32').signed).toBe(false);
  });

  it('can be told to stop rather than ship unsigned', () => {
    const strict = { ...R, GHAST_REQUIRE_SIGNING: '1' };
    expect(release.plan(strict, 'darwin').errors).toHaveLength(1);
    expect(release.plan({ ...strict, ...mac }, 'darwin').errors).toHaveLength(1); // signed, not notarized
    expect(release.plan({ ...strict, ...mac, ...key }, 'darwin').errors).toEqual([]);
    expect(release.plan(strict, 'win32').errors).toHaveLength(1);
    expect(release.plan({ ...strict, ...azure }, 'win32').errors).toEqual([]);
    expect(release.plan(strict, 'linux').errors).toEqual([]);
  });

  it('never prints a secret', () => {
    const secrets = { ...mac, ...key, ...appleID, ...azure, WIN_CERTIFICATE_PFX: 'UEZY', WIN_CERTIFICATE_PASSWORD: 'winpw' };
    for (const platform of ['darwin', 'win32']) {
      const text = JSON.stringify(release.redact(release.plan({ ...R, ...secrets }, platform)));
      for (const v of ['QUJD', '"pw"', 'BEGIN PRIVATE KEY', 'abcd-efgh', 'UEZY', 'winpw', '"s"']) expect(text, v).not.toContain(v);
    }
  });

  it('adds a line to the release page for each unsigned build', () => {
    expect(release.signingNote([{ notices: [] }, {}])).toBe('');
    expect(release.signingNote([release.plan(R, 'darwin'), release.plan(R, 'linux')])).toMatch(/Before installing.*UNSIGNED/s);
  });
});

describe('the changelog and the tag', () => {
  const log = '# Changelog\n\nIntro.\n\n## 0.8.0 (2027-01-10)\n\nNewer.\n\n- one\n\n## [0.7.0] - 2026-12-01\n\nFirst.\n\n### Added\n\n- a thing\n\n## 0.6.0\n\n[0.7.0]: https://example.com\n';

  it('gives one version’s notes and nothing else', () => {
    expect(release.notes(log, '0.8.0')).toBe('Newer.\n\n- one');
    expect(release.notes(log, '0.7.0')).toBe('First.\n\n### Added\n\n- a thing');
    expect(release.notes(log, '0.6.0')).toBeNull(); // a heading with nothing under it is not notes
    expect(release.notes(log, '0.9.0')).toBeNull();
    expect(release.notes(log, '0.7')).toBeNull();
  });

  it('CHANGELOG.md has notes for the version in package.json', () => {
    const text = release.notes(read('CHANGELOG.md'), pkg.version);
    expect(text, `CHANGELOG.md needs a "## ${pkg.version}" section`).toBeTruthy();
    expect(text!.length).toBeGreaterThan(80);
  });

  it('a tag releases exactly the version in package.json', () => {
    expect(release.tagProblem('v0.7.0', '0.7.0')).toBeNull();
    expect(release.tagProblem('v1.0.0-beta.1', '1.0.0-beta.1')).toBeNull();
    expect(release.tagProblem('v0.7.1', '0.7.0')).toMatch(/package\.json says 0\.7\.0/);
    expect(release.tagProblem('0.7.0', '0.7.0')).toMatch(/not a release tag/);
    expect(release.tagProblem('v0.6.0.412', '0.7.0')).toMatch(/not a release tag/); // the old Margin scheme
    expect(release.tagProblem('', '0.7.0')).toMatch(/not a release tag/);
  });

  it('checksums cover the installers and only those', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-sums-'));
    for (const f of ['Ghast-0.7.0-mac-arm64.dmg', 'Ghast-0.7.0-win-x64.exe', 'Ghast-0.7.0-linux-x86_64.AppImage', 'latest.yml', 'Ghast-0.7.0-win-x64.exe.blockmap', 'signing-darwin.json']) fs.writeFileSync(path.join(dir, f), f);
    const lines = release.checksums(dir).trim().split('\n');
    expect(lines.map(l => l.split('  ')[1])).toEqual(['Ghast-0.7.0-linux-x86_64.AppImage', 'Ghast-0.7.0-mac-arm64.dmg', 'Ghast-0.7.0-win-x64.exe']);
    // sha256("Ghast-0.7.0-win-x64.exe"), so the format is the one `shasum -a 256 -c` checks.
    expect(lines[2]).toMatch(/^[0-9a-f]{64}  Ghast-0\.7\.0-win-x64\.exe$/);
    fs.rmSync(dir, { recursive: true });
  });
});

describe('what gets packaged', () => {
  const build = pkg.build;

  it('names every installer the way the website and the updater expect', () => {
    expect(build.artifactName).toBe('Ghast-${version}-${os}-${arch}.${ext}');
    const targets = (t: any[]) => t.map(x => typeof x === 'string' ? x : x.target).sort();
    expect(targets(build.mac.target)).toEqual(['dmg', 'zip']); // the zip is what a Mac updates from
    expect(targets(build.win.target)).toEqual(['nsis']);
    expect(targets(build.linux.target)).toEqual(['AppImage', 'deb']);
    for (const t of build.mac.target) expect(t.arch.sort()).toEqual(['arm64', 'x64']);
  });

  it('publishes nowhere by itself, and points the updater at GitHub without naming anyone', () => {
    // The feed is the repository the build was made in, told to the packager at build time; a draft is all it may ever make.
    expect(build.publish).toBeUndefined();
    expect(JSON.stringify(pkg)).not.toMatch(/"owner"|"repo"|"repository"/);
    expect(release.plan({ GHAST_RELEASE: '1', GITHUB_REPOSITORY: 'someone/ghast' }, 'linux').config.publish).toEqual({ provider: 'github', owner: 'someone', repo: 'ghast', releaseType: 'draft' });
    expect(release.plan({ GHAST_REPOSITORY: 'someone/ghast' }, 'linux').config.publish).toMatchObject({ owner: 'someone', repo: 'ghast' });
    expect(release.plan({}, 'linux').config.publish).toBeNull();
    expect(release.plan({ GITHUB_REPOSITORY: 'not a slug; rm -rf' }, 'linux').config.publish).toBeNull();
    // A release that doesn't know where it lives would ship an app that can never update.
    expect(release.plan({ GHAST_RELEASE: '1' }, 'linux').errors).toHaveLength(1);
    expect(read('scripts/release.cjs')).toMatch(/publish: 'never'/);
  });

  it('claims ghast:// on every system', () => {
    expect(build.protocols).toEqual([{ name: 'Ghast', schemes: ['ghast'], role: 'Viewer' }]);
    expect(build.linux.mimeTypes).toBeUndefined(); // the packager adds x-scheme-handler/ghast itself; listing it again repeats it
    expect(read('src/main/main.ts')).toMatch(/setAsDefaultProtocolClient\('ghast'\)/);
  });

  it('has every file the config points at', () => {
    for (const f of [build.icon, build.win.icon, build.mac.entitlements, build.mac.entitlementsInherit]) expect(fs.existsSync(path.join(__dirname, '..', f)), f).toBe(true);
    for (const n of [16, 24, 32, 48, 64, 128, 256, 512]) expect(fs.existsSync(path.join(__dirname, '..', build.linux.icon, `${n}x${n}.png`)), `${n}`).toBe(true);
    // An .ico is a count of images, then one 16-byte entry each.
    const ico = fs.readFileSync(path.join(__dirname, '..', build.win.icon));
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i] || 256);
    expect(sizes).toEqual([16, 24, 32, 48, 64, 128, 256]);
  });

  it('is signed for the hardened runtime with what Ghast actually uses', () => {
    expect(build.mac.hardenedRuntime).toBe(true);
    expect(build.mac.identity).toBeUndefined(); // null here would switch signing off for good
    const plist = read(build.mac.entitlements);
    for (const k of ['cs.allow-jit', 'cs.disable-library-validation', 'automation.apple-events']) expect(plist).toContain(`com.apple.security.${k}`);
  });

  it('the release workflow asks only for secrets the script reads, and the guide lists them all', () => {
    const yml = fs.readFileSync(path.join(__dirname, '../../.github/workflows/ghast-release.yml'), 'utf8');
    const script = read('scripts/release.cjs'), guide = read('docs/RELEASING.md');
    const asked = [...new Set([...yml.matchAll(/secrets\.([A-Z0-9_]+)/g)].map(m => m[1]))].filter(n => n !== 'GITHUB_TOKEN');
    expect(asked.length).toBeGreaterThan(10);
    for (const name of asked) {
      expect(script, `${name} is passed by the workflow but never read`).toContain(name);
      expect(guide, `${name} is not explained in RELEASING.md`).toContain(`\`${name}\``);
    }
    // Drafts only: the workflow must never publish or mark a release as latest.
    expect(yml).toMatch(/gh release create[^\n]*--draft/);
    expect(yml).not.toMatch(/--latest(?!=false)/);
    expect(yml).not.toMatch(/--publish (always|onTag)/);
  });

});
