// The design memory API: what Ghast has learned of a person's taste, read by
// the agents they allow, from the private copy of their archive.
//
// Two kinds of caller, never mixed:
//
//   the person, with their session:   /api/memory/tokens (make, list, revoke,
//                                     preview what a token would see) and
//                                     /api/memory/log (what agents read)
//   an agent, with a memory token:    /api/memory, /principles, /decisions,
//   (or a team's token, gorg_, which   the same addresses, answered from the
//   reads the team's memory instead)  team's memory (src/teams.ts)
//                                     /rejected, /why, /check, /directions,
//                                     /decision-log, and /mcp (the
//                                     same as MCP over HTTP)
//
// A memory token is not a session: it opens nothing but these addresses, only
// reads, only the projects it names, and ends when it expires or is revoked.
// It is stored as its SHA-256 and shown once. Every read is written down for
// the person: when, which token, what was asked, and which blocks were cited.
// A block the person marked never share, and a principle they struck out,
// never leave here. The memory itself is worked out by src/core/memory.ts,
// the same code the app and the agent server on a computer use.

import type { DB, Stmt } from './app';
import { fromRecords, Memory } from '../../src/core/memory';
import { MEMORY_TOOLS, MEMORY_TOOL_NAMES, MemorySource, callMemoryTool, memoryFor, narrow, projectFor } from '../../src/core/memorytools';
import { memoryMarkdown, citedIn } from '../../src/core/memory';
import { buildStandards } from '../../src/core/standards';
import { designTokensJSON } from '../../src/core/brand';

export const TOKEN_PREFIX = 'gmem_';
/** A team's agent token: the same addresses, the team's memory. Made and checked by src/teams.ts. */
export const ORG_PREFIX = 'gorg_';
const TOKEN = /^gmem_[\w-]{43}$/;
const ID = /^[a-f0-9]{24}$/;
/** The most live tokens one account may hold, the longest one may last, and how many reads are kept. */
export const MEMORY_LIMITS = { tokens: 20, days: 365, reads: 2000, projects: 100 };
const PRIVATE = { 'cache-control': 'private, no-store' };

interface Token { id: string; user_id: string; name: string; projects: string; created_at: string; expires_at: string; revoked_at: string | null; last_used_at: string | null; suspended_at: string | null }
type RateName = 'memoryToken' | 'memoryOwner' | 'memoryIP';

/** Whoever an agent's token reads for: a person, or a team. Where its memory comes from, and where its reads are written down. */
export interface Reader {
  kind: 'person' | 'team';
  source(): Promise<MemorySource>;
  record(what: string, project: string | null, ids: string[], status?: number): Promise<void>;
}

export interface MemoryDeps {
  db: DB;
  one<T = any>(sql: string, ...v: unknown[]): Promise<T | null>;
  many<T = any>(sql: string, ...v: unknown[]): Promise<T[]>;
  run(sql: string, ...v: unknown[]): Promise<unknown>;
  need(req: Request): Promise<{ id: string; handle: string }>;
  hit(req: Request, name: RateName, subject?: string): Promise<void>;
  fail(status: number, message: string, extra?: Record<string, unknown>): never;
  json(data: unknown, status?: number, headers?: Record<string, string>): Response;
  body<T = any>(req: Request): Promise<T>;
  now(): number;
  id(): string;
  secret(): string;
  sha256(s: string): Promise<string>;
  /** A team's token (gorg_): the reader it opens, or a refusal. Without it such a token is refused like any other stranger. */
  team?(req: Request, raw: string): Promise<Reader>;
}

const bearer = (req: Request) => /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
const scopeOf = (projects: string): string[] | null => { if (projects === '*') return null; try { const v = JSON.parse(projects); return Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string') : []; } catch { return []; } };
const name = (v: unknown) => (typeof v === 'string' ? v : '').replace(/[\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);

/** The memory as an agent is given it: without the words-to-match lists, which are Ghast's own workings. */
const shown = (m: Memory) => ({ ...m, principles: m.principles.map(({ pos: _p, neg: _n, ...p }) => p), rejected: m.rejected.map(({ neg: _n, ...r }) => r) });

export function createMemory(d: MemoryDeps) {
  const { db, one, many, run, fail, json } = d;
  const iso = (ms = d.now()) => new Date(ms).toISOString();

  /** Whoever the token an agent sent reads for, if it is a live one. Each way it can fail says so, in words an agent can pass on. */
  async function agent(req: Request): Promise<Reader> {
    const raw = bearer(req);
    if (raw && raw.startsWith(ORG_PREFIX) && d.team) return d.team(req, raw);
    const t = await personal(req, raw);
    return { kind: 'person', source: () => sourceFor(t.user_id, scopeOf(t.projects)), record: (what, project, ids, status) => record(t, what, project, ids, status) };
  }
  async function personal(req: Request, raw: string | undefined): Promise<Token> {
    if (!raw || !raw.startsWith(TOKEN_PREFIX)) return fail(401, 'This needs a memory token. The person makes one in Ghast: Settings, Agents.');
    if (!TOKEN.test(raw)) { await d.hit(req, 'memoryIP'); return fail(401, 'That isn’t a memory token.'); }
    const t = await one<Token>('SELECT t.*, u.suspended_at FROM memory_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?', await d.sha256(raw));
    if (!t) { await d.hit(req, 'memoryIP'); return fail(401, 'That memory token isn’t one this service knows.'); }
    if (t.revoked_at) return fail(401, 'That memory token was revoked.', { revoked: true });
    if (t.expires_at <= iso()) return fail(401, 'That memory token has expired.', { expired: true });
    if (t.suspended_at) return fail(401, 'This account is suspended.');
    await d.hit(req, 'memoryToken', t.id);
    // When it was last used moves at most once a minute.
    if (!t.last_used_at || Date.parse(t.last_used_at) < d.now() - 60_000) await run('UPDATE memory_tokens SET last_used_at = ? WHERE id = ?', iso(), t.id);
    return t;
  }

  /** What a token may be shown: the account's private copy, narrowed to its projects, with nothing marked never share. */
  async function sourceFor(user: string, allowed: string[] | null): Promise<MemorySource> {
    const rows = await many<{ kind: string; id: string; project: string; data: string }>("SELECT kind, id, project, data FROM sync_records WHERE user_id = ? AND gone = 0 AND kind IN ('entry', 'project', 'room', 'settings')", user);
    const records = rows.flatMap(r => { try { const v = JSON.parse(r.data); return [{ kind: r.kind, id: r.id, project: r.project, fields: v.f ?? {} }]; } catch { return []; } });
    const all = fromRecords(records);
    return { ...narrow(all, allowed), edits: all.edits, now: d.now(), allowed };
  }

  async function record(t: Token, what: string, project: string | null, ids: string[], status = 200) {
    await run('INSERT INTO memory_reads (user_id, token_id, token_name, at, what, project, blocks, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      t.user_id, t.id, t.name, iso(), what.slice(0, 60), (project ?? '').slice(0, 200), JSON.stringify(ids.slice(0, 200)), status);
    if (Math.random() < 0.05) await run('DELETE FROM memory_reads WHERE user_id = ? AND id <= (SELECT id FROM memory_reads WHERE user_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?)', t.user_id, t.user_id, MEMORY_LIMITS.reads);
  }

  /** One read by an agent: answered from the private copy, and written down whatever the outcome. */
  async function read(t: Reader, what: string, rawProject: unknown, answer: (src: MemorySource, project: string | null) => { body: unknown; cited: string[] }): Promise<Response> {
    const src = await t.source();
    let project: string | null;
    try { project = projectFor(src, rawProject); }
    catch (e) { await t.record(what, typeof rawProject === 'string' ? rawProject : null, [], 403); return fail(403, (e as Error).message); }
    let out: { body: unknown; cited: string[] };
    try { out = answer(src, project); }
    catch (e) { await t.record(what, project, [], 400); return fail(400, (e as Error).message); }
    await t.record(what, project, out.cited);
    return json(out.body, 200, PRIVATE);
  }

  /** MCP over HTTP: one JSON-RPC message in, one out. Stateless, read-only, the memory tools only. */
  async function mcp(req: Request, t: Reader): Promise<Response> {
    const msg = await d.body(req).catch(() => null) as any;
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one JSON-RPC 2.0 message.' } }, 400);
    if (msg.id === undefined || msg.id === null) return new Response(null, { status: 202 });
    const reply = (result: unknown) => json({ jsonrpc: '2.0', id: msg.id, result }, 200, PRIVATE);
    switch (msg.method) {
      case 'initialize':
        return reply({ protocolVersion: typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion.slice(0, 20) : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: t.kind === 'team' ? 'ghast-team-memory' : 'ghast-memory', version: '1' },
          instructions: t.kind === 'team'
            ? 'Ghast holds a team’s design memory: principles, decisions, dead ends and their reasons, from the work its members chose to share. Projects are named handle/Project, by whose they are. Read get_design_memory before designing, and check_against_memory before building a proposal. Quoted words are the named member’s own. Never invent a reason.'
            : 'Ghast holds a designer’s design memory: principles, decisions, dead ends and their reasons, learned from their own archive. Read get_design_memory before designing, and check_against_memory before building a proposal. Quoted words are the designer’s own. Never invent a reason.' });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: MEMORY_TOOLS });
      case 'tools/call': {
        const tool = String(msg.params?.name ?? ''), args = msg.params?.arguments ?? {};
        if (!MEMORY_TOOL_NAMES.has(tool)) return reply({ content: [{ type: 'text', text: `Unknown tool: ${tool.slice(0, 60)}` }], isError: true });
        const src = await t.source();
        try {
          const a = callMemoryTool(tool, args, src);
          await t.record(`mcp:${tool}`, a.project, a.cited);
          return reply({ content: [{ type: 'text', text: a.text }] });
        } catch (e) {
          await t.record(`mcp:${tool}`, typeof args?.project === 'string' ? args.project : null, [], 403);
          return reply({ content: [{ type: 'text', text: (e as Error).message }], isError: true });
        }
      }
      default: return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found.' } }, 200, PRIVATE);
    }
  }

  const tokenOut = (t: Token) => ({ id: t.id, name: t.name, projects: scopeOf(t.projects) ?? '*', createdAt: t.created_at, expiresAt: t.expires_at, revokedAt: t.revoked_at, lastUsedAt: t.last_used_at,
    live: !t.revoked_at && t.expires_at > iso() });

  return {
    /** What goes with an account: its tokens and the record of what they read. */
    forget: (user: string): Stmt[] => [db.prepare('DELETE FROM memory_tokens WHERE user_id = ?').bind(user), db.prepare('DELETE FROM memory_reads WHERE user_id = ?').bind(user)],
    /** A new password ends every token too: whoever had the old one may have made one. */
    revokeAll: (user: string, at: string): Stmt => db.prepare('UPDATE memory_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(at, user),

    /** Live structured Standards + W3C Design Tokens for a project (used by the Figma plugin and integrations). */
    async standardsApi(req: Request, url: URL): Promise<Response> {
      if (req.method !== 'GET') return fail(405, 'Only reading.');
      const raw = bearer(req);
      let src: MemorySource;
      if (raw && (raw.startsWith(TOKEN_PREFIX) || raw.startsWith(ORG_PREFIX))) {
        const t = await agent(req);
        src = await t.source();
      } else {
        const user = await d.need(req);
        src = await sourceFor(user.id, null);
      }
      const requested = (url.searchParams.get('project') ?? '').trim();
      const projects = src.projects.filter(p => !p.archived && !p.example).map(p => p.name);
      const scope = requested ? projectFor(src, requested) : null;
      const doc = buildStandards({ entries: src.entries, projects: src.projects, rooms: src.rooms, edits: src.edits, scope, audience: 'self', now: src.now });
      const tokens = JSON.parse(designTokensJSON(doc));
      return json({
        project: scope,
        title: scope ?? 'All standards',
        projects,
        palette: doc.palette,
        brand: doc.brand,
        principles: doc.principles.filter(p => !p.struck).map(p => ({ text: p.text, cites: p.cites.length })),
        tokens,
      }, 200, PRIVATE);
    },

    async api(req: Request, parts: string[], url: URL): Promise<Response> {
      const m = req.method, [a, b, c] = parts;
      // The person: their tokens and the record of reads. A memory token opens none of this.
      if (a === 'tokens' || a === 'log') {
        if ((bearer(req) ?? '').startsWith(TOKEN_PREFIX) || (bearer(req) ?? '').startsWith(ORG_PREFIX)) return fail(401, 'A memory token can only read the memory.');
        const user = await d.need(req);
        if (a === 'log' && !b && m === 'GET') {
          const most = Math.min(Math.max(Number(url.searchParams.get('limit')) || 100, 1), 500);
          const rows = await many<any>('SELECT token_id, token_name, at, what, project, blocks, status FROM memory_reads WHERE user_id = ? ORDER BY id DESC LIMIT ?', user.id, most);
          return json({ reads: rows.map(r => { let ids: string[] = []; try { ids = JSON.parse(r.blocks); } catch { /* none */ } return { token: r.token_id, name: r.token_name, at: r.at, what: r.what, project: r.project || null, ids, status: r.status }; }) }, 200, PRIVATE);
        }
        if (a === 'tokens' && !b && m === 'GET') return json({ tokens: (await many<Token>('SELECT * FROM memory_tokens WHERE user_id = ? ORDER BY created_at DESC', user.id)).map(tokenOut) }, 200, PRIVATE);
        if (a === 'tokens' && !b && m === 'POST') {
          await d.hit(req, 'memoryOwner', user.id);
          const p = await d.body(req);
          const label = name(p.name) || 'An agent';
          const days = Number(p.days);
          if (!Number.isInteger(days) || days < 1 || days > MEMORY_LIMITS.days) fail(400, `Choose how long it lasts: 1 to ${MEMORY_LIMITS.days} days.`);
          let projects: string[] | null;
          if (p.projects === '*') projects = null;
          else if (Array.isArray(p.projects) && p.projects.length && p.projects.length <= MEMORY_LIMITS.projects && p.projects.every((x: unknown) => typeof x === 'string' && x.trim() && x.length <= 200)) projects = [...new Set<string>(p.projects.map((x: string) => x.trim()))];
          else return fail(400, 'Say which projects it may read: some by name, or "*" for all of them.');
          const live = (await one<{ n: number }>('SELECT COUNT(*) AS n FROM memory_tokens WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?', user.id, iso()))!.n;
          if (live >= MEMORY_LIMITS.tokens) fail(403, `There are ${MEMORY_LIMITS.tokens} live tokens already. Revoke one first.`, { limit: true });
          const token = TOKEN_PREFIX + d.secret(), t: Token = { id: d.id(), user_id: user.id, name: label, projects: projects ? JSON.stringify(projects) : '*', created_at: iso(), expires_at: iso(d.now() + days * 86_400_000), revoked_at: null, last_used_at: null, suspended_at: null };
          await run('INSERT INTO memory_tokens (id, user_id, token_hash, name, projects, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)', t.id, user.id, await d.sha256(token), t.name, t.projects, t.created_at, t.expires_at);
          // The token itself is in this answer and nowhere else, ever.
          return json({ ...tokenOut(t), token }, 201, PRIVATE);
        }
        if (a === 'tokens' && b && ID.test(b)) {
          const t = (await one<Token>('SELECT * FROM memory_tokens WHERE id = ? AND user_id = ?', b, user.id)) ?? fail(404, 'No such token.');
          if (!c && m === 'DELETE') { if (!t.revoked_at) await run('UPDATE memory_tokens SET revoked_at = ? WHERE id = ?', iso(), t.id); return json({ ok: true, revoked: true }, 200, PRIVATE); }
          // What an agent holding this token would be given, read by its owner. Not an agent's read, so not written down as one.
          if (c === 'preview' && m === 'GET') {
            const src = await sourceFor(user.id, scopeOf(t.projects));
            const project = projectFor(src, url.searchParams.get('project'));
            return json({ project, text: memoryMarkdown(memoryFor(src, project)), tools: MEMORY_TOOLS.map(x => x.name) }, 200, PRIVATE);
          }
        }
        return fail(404, 'There is nothing at that address.');
      }

      // An agent, with a memory token. Read-only, whatever it sends.
      if (a === 'mcp' && !b) {
        if (m === 'GET' || m === 'DELETE') return fail(405, 'This MCP server answers POST only.');
        if (m !== 'POST') return fail(405, 'Not here.');
        return mcp(req, await agent(req));
      }
      if (m !== 'GET' && !(a === 'check' && m === 'POST')) return fail(405, 'The memory is read-only.');
      const t = await agent(req);
      const q = (k: string) => url.searchParams.get(k) ?? '';
      const tool = (name: string, args: Record<string, unknown>) => (src: MemorySource) => { const r = callMemoryTool(name, args, src); return { body: { project: r.project, text: r.text, blocks: r.cited, ...(r.check ? { check: r.check } : {}) }, cited: r.cited }; };
      if (!a) return read(t, 'memory', q('project'), (src, project) => { const mem = memoryFor(src, project); return { body: { memory: shown(mem), text: memoryMarkdown(mem), allowed: src.allowed ?? '*' }, cited: citedIn(mem) }; });
      if (a === 'principles' && !b) return read(t, 'principles', q('project'), tool('get_principles', { project: q('project'), topic: q('topic') }));
      if (a === 'decisions' && !b) return read(t, 'decisions', q('project'), tool('get_decisions', { project: q('project'), topic: q('topic') }));
      if (a === 'rejected' && !b) return read(t, 'rejected', q('project'), tool('get_rejected', { project: q('project'), topic: q('topic') }));
      if (a === 'why' && !b) return read(t, 'why', q('project'), tool('why_was', { project: q('project'), what: q('what') || q('q') }));
      if (a === 'directions' && !b) return read(t, 'directions', q('project'), tool('list_directions', { project: q('project') }));
      if (a === 'decision-log' && !b) return read(t, 'decision-log', q('project'), tool('get_decision_log', { project: q('project') }));
      if (a === 'standards' && !b) return read(t, 'standards', q('project'), tool('get_standards', { project: q('project') }));
      if (a === 'check' && !b) { const p = await d.body(req); return read(t, 'check', p.project, tool('check_against_memory', { project: p.project, description: p.description })); }
      return fail(404, 'There is nothing at that address.');
    },
  };
}
