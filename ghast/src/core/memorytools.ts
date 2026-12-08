// The design memory as an agent asks for it: the tools, their words, and
// what each one answers. The same code answers the agent server on the
// person's computer (src/mcp/server.ts) and the hosted memory API
// (service/src/memory.ts), so an agent reads the same thing either way.
//
// Nothing here decides who may read. The caller hands over only what the
// grant allows: blocks of the projects it names, none marked never share.
// Every answer says which blocks it cited, so the caller can keep a record
// of what was read.

import { ask, reason } from './ask';
import { Room } from './rooms';
import { decisionLog, directionsText, logMarkdown } from './directions';
import { buildStandards, citedBy, standardsMarkdown } from './standards';
import { Entry, ProjectMeta, displayTitle } from './types';
import {
  Check, Memory, buildMemory, checkAgainst, checkMarkdown, citeOf, citeText, citedIn, decisionsAbout, memoryMarkdown, principlesAbout, rejectedAbout, wordsOf,
} from './memory';

/** Where the agent server on a computer writes down what agents read, beside the archive's own files. The app shows it on the Memory page. */
export const READS_FILE = 'agent-reads.json';
/** One read by an agent on this computer: when, which tool, which project, the ids of the blocks cited. Never the words. */
export interface AgentRead { at: string; tool: string; project: string | null; ids: string[]; via: 'local'; client?: string; refused?: string }

/** What an agent may be shown: already narrowed to what the grant allows. */
export interface MemorySource {
  entries: Entry[]; projects: ProjectMeta[]; rooms: Room[]; edits: unknown; now?: number;
  /** The projects the grant names, or null for all of them. Said to the agent, so it knows what it cannot see. */
  allowed: string[] | null;
}
export interface ToolAnswer {
  text: string; cited: string[]; project: string | null; isError?: boolean;
  /** check_against_memory's verdicts as data: each with its reason, the blocks that say so and how sure it is. */
  check?: Check;
}

const PROJECT = { type: 'string', description: 'A project’s name. Leave out for the whole archive the grant allows.' };
export const MEMORY_TOOLS = [
  { name: 'get_design_memory', description: 'The designer’s design memory, as Ghast has learned it from their own archive: principles (with what they confirmed, pinned), decisions and turning points, what was tried and dropped and why, recurring themes, colours and type from kept work, references. Every line cites the blocks it came from with the designer’s own words in quotes. Read this before designing or building anything for them, and build in this taste.', inputSchema: { type: 'object', properties: { project: PROJECT }, additionalProperties: false } },
  { name: 'get_principles', description: 'Only the designer’s principles, each with how Ghast came to it and the blocks that show it. Pinned ones were confirmed by the designer; struck-out ones are never given.', inputSchema: { type: 'object', properties: { project: PROJECT, topic: { type: 'string', description: 'Optional: only principles that speak to this, e.g. "motion" or "colour".' } }, additionalProperties: false } },
  { name: 'get_decisions', description: 'Decisions and turning points about a topic, with the designer’s reasons and what else was considered.', inputSchema: { type: 'object', properties: { topic: { type: 'string', description: 'e.g. "navigation", "onboarding". Leave out for all of them.' }, project: PROJECT }, additionalProperties: false } },
  { name: 'get_rejected', description: 'What was tried, considered and dropped about a topic, and why. Use it to avoid proposing what the designer already turned down.', inputSchema: { type: 'object', properties: { topic: { type: 'string' }, project: PROJECT }, additionalProperties: false } },
  { name: 'why_was', description: 'Why something is the way it is: give a block’s id (or the first 8 characters of it, as cited) or a topic, and get the designer’s own reasons, with the blocks they are in.', inputSchema: { type: 'object', properties: { what: { type: 'string', description: 'A block id, or words like "the dark rail" or "why no stars".' }, project: PROJECT }, required: ['what'], additionalProperties: false } },
  { name: 'list_directions', description: 'The directions (named branches) the designer took in a project: which are open, which was chosen and which were abandoned as dead ends, each with the designer’s reason in quotes. Do not bring back an abandoned direction without asking.', inputSchema: { type: 'object', properties: { project: PROJECT }, additionalProperties: false } },
  { name: 'get_decision_log', description: 'A project’s decision log: every decision, direction chosen and dead end, in order, each with the designer’s own reason in quotes and the blocks that are its evidence. Read it to know why the design is the way it is before changing it.', inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'A project’s name.' } }, required: ['project'], additionalProperties: false } },
  { name: 'check_against_memory', description: 'Check a proposed design against the designer’s memory before building it: which principles it keeps, which it goes against, and which dead ends it walks back into, each with its reason, the blocks that say so and how sure the reading is (high, medium or low). It reads the design ideas a proposal names (scores and ratings, speed, notifications, folders…), not the words it shares, so “add star ratings” meets a decision against stars and “add a toggle” meets nothing for the word “add”. Read the cited blocks before deciding.', inputSchema: { type: 'object', properties: { description: { type: 'string', description: 'The proposed design in a few sentences.' }, project: PROJECT }, required: ['description'], additionalProperties: false } },
  { name: 'get_standards', description: 'The designer’s standards for a project, or for all their work: their principles, the palette and type in use, their decisions and dead ends, as one document (the same one they read in Ghast and may publish). Every line cites the captures it stands on, with the designer’s own words in quotes. Read it before designing or building anything for them.', inputSchema: { type: 'object', properties: { project: PROJECT }, additionalProperties: false } },
];
export const MEMORY_TOOL_NAMES = new Set(MEMORY_TOOLS.map(t => t.name));

/** Which project an agent meant, among those it may read: as named, or the one whose name holds the words. Null for the whole grant. */
export function projectFor(src: MemorySource, raw: unknown): string | null {
  const want = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!want) return null;
  const names = [...new Set([...src.projects.map(p => p.name), ...src.entries.map(e => e.project)])].filter(n => !src.allowed || src.allowed.includes(n));
  const real = names.find(n => n.toLowerCase() === want) ?? names.find(n => n.toLowerCase().includes(want));
  if (!real) throw new Error(`There is no project called "${raw}" that this agent may read.${names.length ? ` It may read: ${names.join(', ')}.` : ''}`);
  return real;
}

export function memoryFor(src: MemorySource, project: string | null): Memory {
  return buildMemory({ entries: src.entries, projects: src.projects, rooms: src.rooms, edits: src.edits, scope: project, audience: 'agent', now: src.now });
}

const allowedLine = (src: MemorySource) => src.allowed ? `\n\nThis agent may read only: ${src.allowed.join(', ')}.` : '';

/** Answers one memory tool. Throws with a sentence an agent can act on when the call can't be answered. */
export function callMemoryTool(name: string, args: any, src: MemorySource): ToolAnswer {
  const a = args && typeof args === 'object' ? args : {};
  const project = projectFor(src, a.project);
  const m = memoryFor(src, project);
  const topic = typeof a.topic === 'string' ? a.topic.slice(0, 200) : '';
  switch (name) {
    case 'get_design_memory':
      return { text: memoryMarkdown(m) + allowedLine(src), cited: citedIn(m), project };
    case 'get_principles': {
      const principles = principlesAbout(m, topic);
      return { text: memoryMarkdown({ ...m, principles }, ['principles']), cited: citedIn({ principles }), project };
    }
    case 'get_decisions': {
      const decisions = decisionsAbout(m, topic);
      const text = decisions.length ? memoryMarkdown({ ...m, decisions }, ['decisions']) : `No decisions${topic ? ` about “${topic}”` : ''} are recorded.`;
      return { text, cited: citedIn({ decisions }), project };
    }
    case 'get_rejected': {
      const rejected = rejectedAbout(m, topic);
      const text = rejected.length ? memoryMarkdown({ ...m, rejected }, ['rejected']) : `Nothing${topic ? ` about “${topic}”` : ''} is recorded as tried and dropped.`;
      return { text, cited: citedIn({ rejected }), project };
    }
    case 'why_was': {
      const what = String(a.what ?? '').trim().slice(0, 300);
      if (!what) throw new Error('Say what to look up: a block id, or a few words.');
      const pool = project ? src.entries.filter(e => e.project === project) : src.entries;
      // An id, or the first characters of one as memory cites it.
      const id = /^[0-9a-f-]{6,36}$/i.test(what) ? what.toUpperCase() : '';
      const byId = id ? pool.filter(e => e.id.toUpperCase().startsWith(id)) : [];
      if (byId.length === 1) {
        const e = byId[0], c = citeOf(e);
        const holds = m.principles.filter(p => p.cites.some(x => x.id === e.id));
        const lines = [`# ${displayTitle(e)}`, `${c.at}, in ${e.project}. ${e.kind}${e.pivot ? ', marked as a turning point' : ''}. Id ${e.id}.`,
          wordsOf(e) ? `The designer’s words: “${wordsOf(e)}”` : 'The designer wrote no reason for this one. Do not invent one.',
          e.alternatives?.trim() ? `Considered instead: ${e.alternatives.trim()}` : '',
          holds.length ? `Memory draws on it for: ${holds.map(p => p.text).join(' · ')}` : ''];
        return { text: lines.filter(Boolean).join('\n\n') + '\n', cited: [e.id], project };
      }
      const found = ask(what, pool, project).hits.filter(h => h.because !== 'near').slice(0, 6);
      const by = new Map(pool.map(e => [e.id, e]));
      if (!found.length) return { text: `Nothing in the memory speaks to “${what}”. The designer may never have written why; do not invent a reason.`, cited: [], project };
      const text = `# Why: ${what}\nThe blocks that answer, best first, with the designer’s own words. Ghast found them by ${found[0].because === 'picked' ? 'a model’s pick' : 'matching words'}; it wrote none of the reasons.\n\n` + found.map(h => {
        const e = by.get(h.id)!;
        return `- ${displayTitle(e)} ${citeText(citeOf(e))}${e.alternatives?.trim() ? ` Considered instead: ${e.alternatives.trim()}` : ''} (${reason(h, by)})`;
      }).join('\n') + '\n';
      return { text, cited: found.map(h => h.id), project };
    }
    case 'list_directions': {
      const projects = project ? src.projects.filter(p => p.name === project) : src.projects;
      const cited = projects.flatMap(p => decisionLog(p, src.entries).items.filter(i => i.kind === 'merged' || i.kind === 'abandoned').map(i => i.id!).filter(Boolean));
      return { text: directionsText(projects, src.entries), cited, project };
    }
    case 'get_decision_log': {
      if (!project) throw new Error('Say which project’s decision log to read.');
      const p = src.projects.find(x => x.name === project) ?? { name: project };
      const log = decisionLog(p, src.entries);
      return { text: logMarkdown(log) + (log.items.length ? '' : '\nNothing has been decided in this project yet.\n'), cited: [...new Set(log.items.flatMap(i => [...(i.id ? [i.id] : []), ...i.evidence.map(e => e.id)]))], project };
    }
    case 'check_against_memory': {
      const description = String(a.description ?? '').trim().slice(0, 4000);
      if (!description) throw new Error('Describe the proposed design in a few sentences.');
      const c = checkAgainst(m, description);
      return { text: checkMarkdown(c, description), cited: [...new Set([...c.keeps, ...c.breaks].flatMap(v => v.cites.map(x => x.id)))], project, check: c };
    }
    case 'get_standards': {
      const doc = buildStandards({ entries: src.entries, projects: src.projects, rooms: src.rooms, edits: src.edits, scope: project, audience: 'agent', now: src.now });
      return { text: standardsMarkdown(doc) + allowedLine(src), cited: citedBy(doc), project };
    }
  }
  throw new Error(`Unknown tool: ${name}`);
}

/** What a grant leaves an agent: only the projects it names, never a block marked never share, rooms holding only what is left. */
export function narrow(all: { entries: Entry[]; projects: ProjectMeta[]; rooms: Room[] }, allowed: string[] | null): { entries: Entry[]; projects: ProjectMeta[]; rooms: Room[] } {
  const ok = (p: string) => !allowed || allowed.includes(p);
  const entries = all.entries.filter(e => !e.neverShare && ok(e.project));
  const ids = new Set(entries.map(e => e.id));
  return { entries, projects: all.projects.filter(p => ok(p.name)), rooms: all.rooms.map(r => ({ ...r, ids: r.ids.filter(id => ids.has(id)) })) };
}

// MARK: Connecting an agent

export interface LocalServer { command: string; args: string[]; env: Record<string, string> }
export interface AgentConfigs { claudeCode: string; cursor: string; generic: string }
const sh = (s: string) => /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * What to paste into an agent to connect it: on this computer, the agent server started by the agent itself (stdio);
 * from anywhere, the hosted memory over HTTP with a token. Claude Code takes a command, Cursor and other MCP clients a
 * JSON file. The token is put in only where it is needed, as a header.
 */
export function agentConfigs(how: { local: LocalServer } | { remote: { url: string; token: string } }): AgentConfigs {
  if ('local' in how) {
    const { command, args, env } = how.local;
    const server = { command, args, env };
    return {
      claudeCode: `claude mcp add ghast ${Object.entries(env).map(([k, v]) => `-e ${k}=${sh(v)}`).join(' ')} -- ${[command, ...args].map(sh).join(' ')}`,
      cursor: JSON.stringify({ mcpServers: { ghast: server } }, null, 2),
      generic: JSON.stringify({ mcpServers: { ghast: { type: 'stdio', ...server } } }, null, 2),
    };
  }
  const url = `${how.remote.url.replace(/\/+$/, '')}/api/memory/mcp`, auth = `Bearer ${how.remote.token}`;
  return {
    claudeCode: `claude mcp add --transport http ghast-memory ${sh(url)} --header ${sh(`Authorization: ${auth}`)}`,
    cursor: JSON.stringify({ mcpServers: { 'ghast-memory': { url, headers: { Authorization: auth } } } }, null, 2),
    generic: JSON.stringify({ mcpServers: { 'ghast-memory': { type: 'http', url, headers: { Authorization: auth } } } }, null, 2),
  };
}
