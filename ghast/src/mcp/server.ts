#!/usr/bin/env node
// ghast-mcp: gives a coding agent the design context directly, so nobody
// has to drag screenshots into a chat and forget one. It reads the same
// archive the app does (plain files), and can file a note back into it.
// Every tool answers only while the person has switched Agents on this
// computer on in Ghast (settings.agents.local), and every call is written down.
//
// Speaks MCP over stdio (JSON-RPC 2.0, one message per line). No dependencies.

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as readline from 'node:readline';
import { Archive } from '../core/store';
import { ROOMS_KEY, ROOM_KINDS, kindOf, roomContext } from '../core/rooms';
import { threads } from '../core/sense';
import { contextBlock, entryMarkdown, renderMarkdown, skeleton } from '../core/story';
import { Entry, KIND_LABEL, byTime, displayTitle, hasWhy, isAutomatic, isKeyMoment, newEntry, searchText } from '../core/types';
import { AgentRead, MEMORY_TOOLS, MEMORY_TOOL_NAMES, READS_FILE, callMemoryTool, narrow } from '../core/memorytools';
export { READS_FILE } from '../core/memorytools';

export function defaultArchive(): string {
  if (process.env.GHAST_ARCHIVE) return process.env.GHAST_ARCHIVE;
  const home = os.homedir();
  const base = process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : process.platform === 'win32' ? (process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'))
    : (process.env.XDG_CONFIG_HOME ?? path.join(home, '.config'));
  return path.join(base, 'Ghast', 'Archive');
}

const TOOLS = [
  { name: 'list_projects', description: 'List the design projects in the Ghast archive, with how many moments each has and when it was last touched.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_context', description: 'The design context for a project, ready to build from: where the design stands now (latest version of each thing), the decisions and the designer\'s reasons, what was tried and dropped, and references. Call this first before building anything for a project. Lines marked "Why" are the designer\'s own words; "Ghast saw" lines are machine observations. Never invent a reason that is not written down.', inputSchema: { type: 'object', properties: { project: { type: 'string' }, since: { type: 'string', description: 'ISO date. Only what is new since then.' } }, required: ['project'], additionalProperties: false } },
  { name: 'recent_captures', description: 'The most recent captures in a project (what the designer was just looking at), newest last, with file paths you can open and where each came from.', inputSchema: { type: 'object', properties: { project: { type: 'string' }, limit: { type: 'number', description: 'Default 8.' }, include_automatic: { type: 'boolean' } }, required: ['project'], additionalProperties: false } },
  { name: 'search_captures', description: 'Search captures by words in their titles, the designer\'s notes, captured text and where they came from. Optionally limit to one project.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, project: { type: 'string' }, limit: { type: 'number' } }, required: ['query'], additionalProperties: false } },
  { name: 'get_capture', description: 'One capture in full, including its picture so you can look at it, its source link, the designer\'s why, and the other versions of the same thing.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false } },
  { name: 'how_it_evolved', description: 'How one thing changed over time: every captured version of the same frame, page or file, oldest first, with what the designer said at each step.', inputSchema: { type: 'object', properties: { project: { type: 'string' }, name: { type: 'string', description: 'Part of the thing\'s name, e.g. "checkout" or "logo". Omit to list everything that has several versions.' } }, required: ['project'], additionalProperties: false } },
  { name: 'list_rooms', description: 'List the designer\'s rooms: collections that cut across projects. Each says what it is: guidelines (rules to follow), standing context (read before building), references (ideas to borrow, never copy) or a plain collection. Read the relevant room before you build.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_room', description: 'Everything in one room, in the designer\'s order, with their own reasons and the file paths of the pictures. It opens by saying what kind of room it is and what that asks of you. Use for brand guidelines and standing context that apply whatever the project.', inputSchema: { type: 'object', properties: { room: { type: 'string', description: 'The room\'s name, or part of it' } }, required: ['room'] } },
  { name: 'add_note', description: 'File a note or decision into the project, for example what you built and what the designer asked for. Only record a "why" the designer actually stated; never write one yourself.', inputSchema: { type: 'object', properties: { project: { type: 'string' }, title: { type: 'string' }, body: { type: 'string' }, why: { type: 'string', description: 'The designer\'s stated reason, quoted. Leave out if they gave none.' }, kind: { type: 'string', enum: ['note', 'decision', 'iteration'] }, link: { type: 'string' } }, required: ['project', 'title'], additionalProperties: false } },
];

export class GhastMCP {
  private archive: Archive;
  /** The agent that started this server, as it named itself. Only for the record of what was read. */
  private client = '';
  constructor(root: string) {
    this.archive = new Archive(root);
    const demo = process.env.GHAST_DEMO;
    if (demo) this.archive.mediaFallbacks.push(f => f.startsWith('demo-') && fs.existsSync(path.join(demo, f.slice(5))) ? path.join(demo, f.slice(5)) : null);
  }

  private project(name: string): Entry[] {
    this.archive.load();
    const wanted = String(name ?? '').trim().toLowerCase();
    const real = this.archive.projects.find(p => p.name.toLowerCase() === wanted) ?? this.archive.projects.find(p => p.name.toLowerCase().includes(wanted));
    if (!real) throw new Error(`No project called "${name}". Projects: ${this.archive.projects.map(p => p.name).join(', ') || 'none yet'}.`);
    return this.archive.entriesOf(real.name).filter(e => !e.neverShare);
  }
  /** Every block an agent may be shown: none the person marked never share. */
  private shareable(): Entry[] { return this.archive.entries.filter(e => !e.neverShare); }

  /** Writes down what was read, by which tool, and when: the last 500 reads. Never the words, only the blocks' ids. */
  private record(r: Omit<AgentRead, 'at' | 'via'>) {
    const file = path.join(this.archive.root, READS_FILE);
    let list: AgentRead[] = [];
    try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(v)) list = v; } catch { /* none yet */ }
    list.push({ at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), via: 'local', ...(this.client ? { client: this.client } : {}), ...r, ids: r.ids.slice(0, 200) });
    try { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(list.slice(-500))); fs.renameSync(tmp, file); } catch { /* a read is still answered */ }
  }

  private pathOf = (f: string) => this.archive.mediaPath(f);

  call(name: string, args: any): { content: any[] } {
    const text = (t: string) => ({ content: [{ type: 'text', text: t }] });
    // Nothing is read, and nothing filed, until the person has let agents on this computer in, in Ghast. They can take that back there, at once.
    this.archive.load();
    if (!this.archive.settings.agents?.local) {
      this.record({ tool: String(name ?? '').slice(0, 60), project: null, ids: [], refused: 'not allowed' });
      throw new Error('The designer hasn’t let agents on this computer read their Ghast archive or its design memory. They can, in Ghast: Memory, then Connect an agent (or Settings, Agents).');
    }
    if (MEMORY_TOOL_NAMES.has(name)) {
      const rooms = this.archive.themes[ROOMS_KEY]?.groups ?? [];
      const src = { ...narrow({ entries: this.archive.entries, projects: this.archive.projects, rooms }, null), edits: this.archive.settings.memory, allowed: null };
      const a = callMemoryTool(name, args, src);
      this.record({ tool: name, project: a.project, ids: a.cited });
      return text(a.text);
    }
    switch (name) {
      case 'list_projects': {
        this.archive.load();
        const lines = this.archive.projects.filter(p => !p.archived).map(p => {
          const list = this.archive.entriesOf(p.name).filter(e => !e.neverShare);
          const last = list[list.length - 1];
          // An agent is told which projects came with Ghast, so it doesn't take them for the designer's own work.
          return `- ${p.name}${p.example ? ' (an example that came with Ghast, not the designer’s own work)' : ''}: ${list.length} moments, ${list.filter(hasWhy).length} with a reason${last ? `, last ${last.createdAt.slice(0, 10)}` : ''}${p.about ? `. ${p.about}` : ''}`;
        });
        return text(lines.join('\n') || 'The archive is empty.');
      }
      case 'get_context': {
        const list = this.project(args.project);
        if (!list.length) return text('Nothing has been captured in this project yet.');
        const since = args.since ? Date.parse(args.since) : undefined;
        const scoped = since ? list.filter(e => Date.parse(e.createdAt) >= since) : list;
        const md = renderMarkdown(skeleton('agent', list[0].project, scoped), { bare: true, media: f => this.pathOf(f) ?? f });
        return text(md);
      }
      case 'recent_captures': {
        const list = this.project(args.project).filter(e => args.include_automatic || !isAutomatic(e));
        const picked = list.slice(-(Math.min(Math.max(Number(args.limit) || 8, 1), 40)));
        return text(picked.length ? contextBlock(picked[0].project, picked, this.pathOf) + '\nIDs: ' + picked.map(e => e.id).join(', ') : 'No captures yet.');
      }
      case 'search_captures': {
        this.archive.load();
        const words = String(args.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
        let list = args.project ? this.project(args.project) : this.shareable().sort(byTime);
        list = list.filter(e => { const t = searchText(e); return words.every(w => t.includes(w)); });
        const picked = list.slice(-(Math.min(Number(args.limit) || 12, 40)));
        if (!picked.length) return text('Nothing matches.');
        return text(picked.map(e => `- [${e.id}] ${displayTitle(e)} (${e.project}, ${KIND_LABEL[e.kind].toLowerCase()}, ${e.createdAt.slice(0, 10)})${e.rationale.trim() ? ` — Why: ${e.rationale.trim().replace(/\s+/g, ' ')}` : ''}`).join('\n'));
      }
      case 'get_capture': {
        this.archive.load();
        const e = this.archive.get(String(args.id));
        if (!e || e.neverShare) throw new Error('No capture with that id.');
        const content: any[] = [{ type: 'text', text: entryMarkdown(e, { bare: true, media: f => this.pathOf(f) ?? f }) + (e.pivot ? 'Marked by the designer as a turning point.\n' : '') }];
        const t = threads(this.project(e.project)).find(t => t.entries.some(x => x.id === e.id));
        if (t) content.push({ type: 'text', text: `One of ${t.entries.length} versions of "${t.title}" (${t.basis.toLowerCase()}): ${t.entries.map(x => `${x.id === e.id ? '→ ' : ''}${x.createdAt.slice(0, 10)} [${x.id}]`).join(', ')}` });
        const file = e.imageFile ? this.pathOf(e.imageFile) : null;
        if (file && /\.(png|jpe?g|webp|gif)$/i.test(file) && fs.statSync(file).size < 4_500_000) {
          const ext = path.extname(file).slice(1).toLowerCase();
          content.push({ type: 'image', data: fs.readFileSync(file).toString('base64'), mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` });
        }
        return { content };
      }
      case 'how_it_evolved': {
        const list = this.project(args.project);
        const all = threads(list);
        const want = String(args.name ?? '').trim().toLowerCase();
        if (!want) return text(all.length ? all.map(t => `- ${t.title}: ${t.entries.length} versions, ${t.entries[0].createdAt.slice(0, 10)} → ${t.entries[t.entries.length - 1].createdAt.slice(0, 10)}`).join('\n') : 'Nothing here has more than one version yet.');
        const t = all.find(t => t.title.toLowerCase().includes(want)) ?? all.find(t => t.entries.some(e => searchText(e).includes(want)));
        if (!t) return text(`Nothing called "${args.name}" has several versions. Try how_it_evolved without a name to list what does.`);
        return text(`# ${t.title}: ${t.entries.length} versions (${t.basis.toLowerCase()})\n\n` + t.entries.map(e => entryMarkdown(e, { bare: true, media: f => this.pathOf(f) ?? f })).join(''));
      }
      case 'list_rooms': {
        this.archive.load();
        const rooms = this.archive.themes[ROOMS_KEY]?.groups ?? [];
        const kind = (r: typeof rooms[number]) => ROOM_KINDS.find(k => k.id === kindOf(r))!.name.toLowerCase();
        return text(rooms.map(r => `- ${r.title} (${kind(r)}): ${r.ids.length} block${r.ids.length === 1 ? '' : 's'}${r.note ? `. ${r.note}` : ''}`).join('\n') || 'No rooms yet.');
      }
      case 'get_room': {
        this.archive.load();
        const rooms = this.archive.themes[ROOMS_KEY]?.groups ?? [];
        const wanted = String(args.room ?? '').trim().toLowerCase();
        const room = rooms.find(r => r.title.toLowerCase() === wanted) ?? rooms.find(r => r.title.toLowerCase().includes(wanted));
        if (!room) throw new Error(`No room called "${args.room}". Rooms: ${rooms.map(r => r.title).join(', ') || 'none yet'}.`);
        return text(roomContext(room, this.shareable(), f => this.pathOf(f)));
      }
      case 'add_note': {
        this.archive.load();
        const kind = ['note', 'decision', 'iteration'].includes(args.kind) ? args.kind : 'note';
        const e = newEntry(kind, String(args.project));
        e.title = String(args.title ?? '').trim(); e.body = String(args.body ?? ''); e.rationale = String(args.why ?? '').trim();
        // An agent's link is shown in the app as something to click: only a web address is kept as one.
        const link = String(args.link ?? '').trim();
        e.link = /^https?:\/\//i.test(link) ? link.slice(0, 2000) : ''; e.origin = 'agent'; e.agent = 'MCP';
        this.archive.add(e); this.archive.flush();
        return text(`Filed in ${e.project} as ${e.id}.`);
      }
    }
    throw new Error(`Unknown tool: ${name}`);
  }

  handle(msg: any): any | null {
    const reply = (result: any) => ({ jsonrpc: '2.0', id: msg.id, result });
    const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
    if (msg.id === undefined) return null; // a notification
    switch (msg.method) {
      case 'initialize':
        this.client = typeof msg.params?.clientInfo?.name === 'string' ? msg.params.clientInfo.name.replace(/[^\w .\-]/g, '').slice(0, 60) : '';
        return reply({ protocolVersion: msg.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'ghast', version: '0.7.0' }, instructions: 'Ghast holds a designer\'s process: captures, decisions and their reasons. Call get_context for a project before building from it, and get_design_memory (or check_against_memory) before designing anything, so the work is in the designer\'s taste. Reasons come only from the designer\'s own words.' });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: [...TOOLS, ...MEMORY_TOOLS] });
      case 'tools/call':
        try { const out = this.call(msg.params?.name, msg.params?.arguments ?? {}); if (!MEMORY_TOOL_NAMES.has(msg.params?.name)) this.record({ tool: String(msg.params?.name ?? '').slice(0, 60), project: typeof msg.params?.arguments?.project === 'string' ? msg.params.arguments.project.slice(0, 200) : null, ids: typeof msg.params?.arguments?.id === 'string' ? [msg.params.arguments.id.slice(0, 60)] : [] }); return reply(out); }
        catch (e) { return reply({ content: [{ type: 'text', text: (e as Error).message }], isError: true }); }
      default: return fail(-32601, `Method not found: ${msg.method}`);
    }
  }
}

if (require.main === module) {
  const server = new GhastMCP(defaultArchive());
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', line => {
    if (!line.trim()) return;
    let msg: any;
    try { msg = JSON.parse(line); } catch { return process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); }
    const out = server.handle(msg);
    if (out) process.stdout.write(JSON.stringify(out) + '\n');
  });
  rl.on('close', () => process.exit(0));
}

void isKeyMoment;
