// What the pages Ghast writes to disk do with text that came from somewhere else:
// a block kept from a stranger's public room, a note an agent filed, a pasted link.
import { describe, expect, it } from 'vitest';
import { publishPage } from '../src/core/rooms';
import { LENSES, renderHTML, skeleton } from '../src/core/story';
import { linkInArgs, parseLink } from '../src/core/update';
import { newEntry } from '../src/core/types';
import { GhastMCP } from '../src/mcp/server';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const bad = '"><script>alert(1)</script>';
const entry = (link: string) => { const e = newEntry('link', 'Brand'); e.title = bad; e.rationale = bad; e.body = bad; e.label = bad; e.link = link; e.alternatives = bad; return e; };

describe('pages written to disk', () => {
  it('a shared room links only to the web, and escapes everything it shows', () => {
    const html = publishPage(bad, bad, [entry('javascript:alert(1)'), entry('data:text/html,<script>alert(1)</script>'), entry('vscode://evil/run'), entry('https://example.com/a?b="c')], f => `files/${f}`, bad);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/href="(?!https?:\/\/)/i);
    expect(html).toContain('<a href="https://example.com/a?b=&quot;c" rel="noopener noreferrer">');
  });

  it('a telling links only to the web, and escapes everything it shows', () => {
    const entries = [entry('javascript:alert(1)'), entry('https://example.com/')];
    entries[0].previewURL = 'javascript:alert(2)';
    entries.forEach(e => { e.pivot = true; e.imageFile = 'a.png'; });
    const pages = LENSES.map(l => renderHTML(skeleton(l.id, 'Brand', entries)));
    for (const html of pages) {
      expect(html).not.toMatch(/<script/i);
      expect(html).not.toMatch(/href="(?!https?:\/\/)/i);
    }
    expect(pages.some(html => html.includes('href="https://example.com/"'))).toBe(true);
  });
});

describe('links from outside', () => {
  it('ghast:// opens a person or a room and nothing else', () => {
    expect(parseLink('ghast://room/mira/brand')).toEqual({ at: 'room', handle: 'mira', slug: 'brand' });
    for (const l of ['ghast://room/mira/brand?x=1', 'ghast://room/mira/brand#x', 'ghast://room/../..', 'ghast://room/mira/..%2f..', 'ghast://settings', 'ghast://room/mira/brand/extra',
      'ghast://person/mira/brand', 'ghast://room/mira/<script>', 'file:///etc/passwd', 'https://example.com', 'ghast://room/' + 'a'.repeat(300) + '/b', 'ghast://room/mira/brand\n--inspect'])
      expect(parseLink(l), l).toBeNull();
    // A second launch's arguments: switches smuggled beside the link are not links.
    expect(linkInArgs(['ghast', '--inspect=0.0.0.0:9229', '--gpu-launcher=calc.exe', 'ghast://person/mira'])).toEqual({ at: 'person', handle: 'mira' });
    expect(linkInArgs(['ghast', '--renderer-cmd-prefix=x', 'ghast://nope'])).toBeNull();
  });
});

describe('the agent server', () => {
  it('keeps only web addresses as the link of a note an agent files', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-mcp-'));
    fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ agents: { local: true } }));
    const mcp = new GhastMCP(root);
    const file = (link: string) => { mcp.call('add_note', { project: 'Brand', title: link, link }); return JSON.parse(fs.readFileSync(path.join(root, 'entries.json'), 'utf8')).find((e: any) => e.title === link); };
    expect(file('https://example.com/pr/1').link).toBe('https://example.com/pr/1');
    for (const l of ['javascript:alert(1)', 'vscode://evil.ext/run', 'file:///etc/passwd', 'cursor://x']) expect(file(l).link, l).toBe('');
    // It reads pictures by name from the archive's own folder, wherever an entry says its picture is.
    const entries = JSON.parse(fs.readFileSync(path.join(root, 'entries.json'), 'utf8'));
    fs.writeFileSync(path.join(root, 'secret.png'), 'not for agents');
    entries[0].imageFile = '../secret.png';
    fs.writeFileSync(path.join(root, 'entries.json'), JSON.stringify(entries));
    const out = new GhastMCP(root).call('get_capture', { id: entries[0].id });
    expect(out.content.some((c: any) => c.type === 'image')).toBe(false);
    expect(JSON.stringify(out)).not.toContain('not for agents');
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('the workflows', () => {
  const dir = path.join(__dirname, '..', '..', '.github', 'workflows');
  const read = (f: string) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
  /** The text of every run: script in a workflow (single-line and block). */
  const scripts = (yml: string) => {
    const out: string[] = [], lines = yml.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);
      if (!m) continue;
      if (!/^[|>]/.test(m[2])) { out.push(m[2]); continue; }
      const depth = m[1].length + (lines[i].trimStart().startsWith('- ') ? 2 : 0);
      let body = '';
      while (i + 1 < lines.length && (!lines[i + 1].trim() || lines[i + 1].search(/\S/) > depth)) body += lines[++i] + '\n';
      out.push(body);
    }
    return out;
  };

  it('Ghast’s workflows never leave a token on disk, never paste text from outside into a script, and never run on a fork’s terms', () => {
    for (const f of ['ghast-release.yml', 'ghast.yml', 'android.yml']) {
      const yml = read(f);
      const checkouts = yml.match(/uses: actions\/checkout@[^\n]+\n(\s+with: [^\n]+)?/g) ?? [];
      expect(checkouts.length, f).toBeGreaterThan(0);
      for (const c of checkouts) expect(c, f).toContain('persist-credentials: false');
      expect(yml, f).not.toMatch(/pull_request_target|workflow_run/);
      expect(yml, f).toMatch(/^permissions:\n  contents: read$/m);
      const run = scripts(yml);
      expect(run.length, f).toBeGreaterThan(3);
      // Only fixed values may be written straight into a script; anything else goes through env.
      for (const s of run) for (const e of s.match(/\$\{\{[^}]*\}\}/g) ?? []) expect(e, `${f}: ${e} inside a script`).toMatch(/^\$\{\{ *(matrix\.\w+|runner\.\w+) *\}\}$/);
    }
  });

  it('the release hands each signing secret only to the system that signs with it, and only one job may write', () => {
    const yml = read('ghast-release.yml');
    const uses = [...yml.matchAll(/^\s+(\w+): \$\{\{ (.*secrets\.(\w+).*) \}\}$/gm)];
    expect(uses.length).toBeGreaterThan(10);
    for (const [, name, expr, secret] of uses) {
      expect(name).toBe(secret);
      expect(expr, name).toBe(`runner.os == '${/^(MAC|APPLE)_/.test(name) ? 'macOS' : 'Windows'}' && secrets.${name} || ''`);
    }
    // No secret anywhere else, and nothing but the drafting job may write to the repository.
    expect(yml.match(/secrets\./g)!.length).toBe(uses.length);
    expect(yml.match(/contents: write/g)).toHaveLength(1);
    expect(yml.indexOf('contents: write')).toBeGreaterThan(yml.indexOf('  draft:'));
    // The job that signs installs from the lockfile, not from a cache other runs can fill.
    const pkg = yml.slice(yml.indexOf('  package:'), yml.indexOf('  draft:'));
    expect(pkg).not.toMatch(/cache: npm/);
    expect(pkg).toMatch(/npm ci/);
  });
});
