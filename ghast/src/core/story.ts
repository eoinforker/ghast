// Telling it. Capturing and telling are two separate jobs: the same
// archive can become context for a coding agent, a weekly update for
// stakeholders, or a case study cut for a particular audience.
//
// Ghast builds the skeleton: which moments, in what order, under which
// headings, with the designer's own words quoted. It never writes the
// reasons. Where a reason is missing the skeleton says so and asks.

import { byTime } from './types';
import { Thread, chapters, threads } from './sense';
import { Entry, KIND_LABEL, displayTitle, hasWhy, isAutomatic, isKeyMoment, isVideoFile } from './types';

export type LensID = 'decisions' | 'agent' | 'update' | 'craft' | 'strategy' | 'visual' | 'range' | 'talk' | 'film';

export interface Lens { id: LensID; name: string; for: string; blurb: string }

export const LENSES: Lens[] = [
  { id: 'decisions', name: 'Decision log', for: 'Anyone who asks why', blurb: 'Every decision, direction chosen and dead end, in order, with its reason and the work it stands on. What a case study tries to be.' },
  { id: 'agent', name: 'Agent context', for: 'Your coding agent', blurb: 'Where the design stands, what was decided and why, and what not to try again.' },
  { id: 'update', name: 'Stakeholder update', for: 'Your team, this week', blurb: 'The decisions since last time, what changed, and what needs an answer.' },
  { id: 'craft', name: 'Speed and craft', for: 'A startup', blurb: 'How fast it moved, what was built, and the details that were sweated.' },
  { id: 'strategy', name: 'Problem and judgement', for: 'A larger company', blurb: 'The problem, the evidence, the trade-offs and the calls you made.' },
  { id: 'visual', name: 'Visual design', for: 'A craft-led team', blurb: 'The look: how it started, how each piece evolved, where it landed.' },
  { id: 'range', name: 'Range', for: 'Showing breadth', blurb: 'Every kind of work in the project, one strong moment each.' },
  { id: 'talk', name: 'Presentation', for: 'A room', blurb: 'An outline to talk through, one moment a slide.' },
  { id: 'film', name: 'Launch film', for: 'A video', blurb: 'A shot list from your recordings and final screens.' },
];

export interface Section {
  heading: string;
  /** What only the designer can write here. */
  ask?: string;
  entries: Entry[];
  /** Before-and-after pairs to show. */
  threads?: Thread[];
}

export interface Skeleton {
  lens: Lens; project: string; title: string; summary: string; sections: Section[];
  /** How many of the moments used have a reason in the designer's words. */
  explained: number; used: number;
}

const has = (e: Entry, re: RegExp) => re.test(`${e.tab ?? ''} ${e.ai?.topic ?? ''} ${(e.tags ?? []).join(' ')} ${e.title}`);
const RESEARCH = /research|interview|problem|brief|insight|user|testing|test|feedback|finding|survey|study/i;
const VISUAL = /identity|brand|logo|visual|type|colou?r|icon|motion|illustration|style|look|mark/i;
const OUTCOME = /testing|test|feedback|result|launch|ship|release|website|present|outcome|metric/i;

function pick(list: Entry[], n: number, score: (e: Entry) => number): Entry[] {
  return [...list].map(e => ({ e, s: score(e) })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s).slice(0, n).map(x => x.e).sort(byTime);
}
const base = (e: Entry) => (e.pivot ? 6 : 0) + (e.favorite ? 3 : 0) + (hasWhy(e) ? 3 : 0) + (e.kind === 'decision' ? 3 : 0) + (e.imageFile ? 1 : 0) - (isAutomatic(e) ? 4 : 0);

export function skeleton(lensID: LensID, project: string, all: Entry[], opts: { since?: number; now?: number } = {}): Skeleton {
  const lens = LENSES.find(l => l.id === lensID)!;
  const entries = all.filter(e => e.project === project).sort(byTime);
  const th = threads(entries);
  const multi = th.filter(t => t.entries.length >= 3 && t.entries.some(e => e.imageFile));
  const decisions = entries.filter(e => e.kind === 'decision' || e.pivot);
  const dead = entries.filter(e => e.verdict === 'deadEnd' || /dead end/i.test(e.title + ' ' + e.rationale));
  const latest = (t: Thread) => t.entries[t.entries.length - 1];
  let sections: Section[] = [];
  let summary = '';

  switch (lensID) {
    case 'decisions': {
      // The log, as a telling: what was chosen and let go, in order, then the work each stands on.
      const closing = entries.filter(e => e.closes);
      const byId = new Map(entries.map(e => [e.id, e]));
      const evidence = [...new Set(closing.flatMap(e => e.evidence ?? []))].map(id => byId.get(id)).filter((e): e is Entry => !!e).sort(byTime);
      sections = [
        { heading: 'Directions chosen', entries: closing.filter(e => e.closes!.how === 'merged') },
        { heading: 'Decisions', entries: decisions.filter(e => !e.closes), ask: 'For each: the call, then the reason. What was given up, if anything.' },
        { heading: 'Turning points, in pictures', entries: entries.filter(e => e.pivot && e.imageFile && e.kind !== 'decision') },
        { heading: 'Dead ends', entries: [...closing.filter(e => e.closes!.how === 'abandoned'), ...dead.filter(e => !e.closes)], ask: 'What each one ruled out.' },
        { heading: 'The work it stands on', entries: evidence },
      ];
      summary = 'Every decision, direction chosen and dead end, with the reason in the designer’s words and the work behind it.';
      break;
    }
    case 'agent': {
      const state = th.map(latest).filter(e => e.imageFile).sort(byTime).slice(-12);
      const stateIDs = new Set(state.map(e => e.id));
      const recentKey = entries.filter(e => isKeyMoment(e) && !stateIDs.has(e.id) && e.imageFile).slice(-6);
      sections = [
        { heading: 'Where the design stands', entries: [...state, ...recentKey].sort(byTime), ask: 'The latest version of each thing. Build from these, not from earlier ones.' },
        { heading: 'Decisions and reasons', entries: entries.filter(e => (e.kind === 'decision' || e.pivot || hasWhy(e)) && !isAutomatic(e)).slice(-40) },
        { heading: 'Tried and dropped', entries: dead, ask: 'Don’t bring these back without asking.' },
        { heading: 'References', entries: entries.filter(e => e.kind === 'link' || e.kind === 'inspiration').slice(-12) },
      ];
      summary = 'Context for a coding agent: the current state, the decisions behind it, and the dead ends.';
      break;
    }
    case 'update': {
      const now = opts.now ?? Date.now();
      const since = opts.since ?? now - 7 * 86400_000;
      const week = entries.filter(e => Date.parse(e.createdAt) >= since && Date.parse(e.createdAt) <= now);
      const weekIDs = new Set(week.map(e => e.id));
      const moved = th.filter(t => t.entries.filter(e => weekIDs.has(e.id)).length >= 1 && t.entries.length >= 2 && t.entries.some(e => e.imageFile));
      sections = [
        { heading: 'Decided', entries: week.filter(e => e.kind === 'decision' || e.pivot || (hasWhy(e) && !isAutomatic(e) && e.kind !== 'text')), ask: 'One line each is enough. Lead with the call, then the reason.' },
        { heading: 'What changed', entries: [], threads: moved.slice(0, 6) },
        { heading: 'Tried and dropped', entries: week.filter(e => dead.includes(e)) },
        { heading: 'Needs an answer', entries: week.filter(e => /\?\s*$/.test(e.title.trim()) || /\?\s*$/.test(e.rationale.trim())), ask: 'What do you need from the people reading this?' },
      ];
      summary = `What moved between ${day(new Date(since).toISOString())} and ${day(new Date(now).toISOString())}.`;
      break;
    }
    case 'craft': {
      const builds = entries.filter(e => e.kind === 'iteration' || e.kind === 'recording');
      sections = [
        { heading: 'The idea, fast', entries: pick(entries.slice(0, Math.max(8, Math.ceil(entries.length * 0.2))), 3, base), ask: 'One or two sentences: what you set out to make and for whom.' },
        { heading: 'Built, not just drawn', entries: pick(builds, 8, e => base(e) + 2 + (e.verdict === 'keep' ? 2 : 0)), ask: 'What you built yourself, and how quickly each round went.' },
        { heading: 'Details that were sweated', entries: [], threads: multi.slice(0, 4), ask: 'Pick the detail you care most about and say why it took several tries.' },
        { heading: 'Dead ends, kept short', entries: dead.slice(-4) },
        { heading: 'Shipped', entries: pick(entries.filter(e => has(e, OUTCOME)), 4, base), ask: 'What went out, and what you’d do next week.' },
      ];
      summary = 'Cut for a small team that wants to see pace, building and taste.';
      break;
    }
    case 'strategy': {
      sections = [
        { heading: 'The problem', entries: pick(entries.filter(e => has(e, RESEARCH)).slice(0, 30), 4, base), ask: 'Who has this problem, and how do you know?' },
        { heading: 'What the evidence said', entries: pick(entries.filter(e => e.kind === 'text' || has(e, RESEARCH)), 5, e => base(e) + (e.kind === 'text' ? 2 : 0)) },
        { heading: 'The calls, and what they cost', entries: pick(decisions, 8, e => base(e) + (e.alternatives.trim() ? 4 : 0)), ask: 'For each: what you chose, what you gave up, who disagreed.' },
        { heading: 'What didn’t work', entries: dead.slice(-4), ask: 'What each dead end ruled out.' },
        { heading: 'Outcome', entries: pick(entries.filter(e => has(e, OUTCOME)), 4, base), ask: 'What changed for the people using it. Numbers if you have them; say so if you don’t.' },
      ];
      summary = 'Cut for a team that wants to see the reasoning: the problem, the trade-offs and your judgement.';
      break;
    }
    case 'visual': {
      const vis = entries.filter(e => has(e, VISUAL) && e.imageFile);
      sections = [
        { heading: 'Where the look started', entries: pick(entries.filter(e => (e.kind === 'inspiration' || e.kind === 'link' || has(e, VISUAL)) && e.imageFile).slice(0, 20), 4, base), ask: 'What you were looking at, and what you took from it.' },
        { heading: 'How each piece evolved', entries: [], threads: multi.slice(0, 6), ask: 'One line under each: what changed and why it’s better.' },
        { heading: 'The system', entries: pick(vis, 8, base) },
        { heading: 'Where it landed', entries: pick(entries.filter(e => e.imageFile && !isAutomatic(e)).slice(-25), 5, e => base(e) + (isVideoFile(e.mediaFile) ? 2 : 0)) },
      ];
      summary = 'Cut for people who will look before they read.';
      break;
    }
    case 'range': {
      const byKind = new Map<string, Entry[]>();
      for (const e of entries) {
        if (isAutomatic(e)) continue;
        const k = e.tab?.trim() || KIND_LABEL[e.kind];
        if (!byKind.has(k)) byKind.set(k, []);
        byKind.get(k)!.push(e);
      }
      sections = [...byKind].filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 8)
        .map(([k, l]) => ({ heading: k, entries: pick(l, 2, base), ask: undefined as string | undefined }));
      if (sections[0]) sections[0].ask = 'One strong moment per kind of work. Say what your part in each was.';
      summary = 'One project, every kind of work in it.';
      break;
    }
    case 'talk': {
      const ch = chapters(entries.filter(e => !isAutomatic(e)));
      sections = ch.slice(0, 12).map(c => ({
        heading: c.title || `${day(c.from)} – ${day(c.to)}`,
        entries: pick(c.entries, 3, base),
        ask: c.lead && hasWhy(c.lead) ? undefined : 'What’s the one thing to say on this slide?',
      })).filter(s => s.entries.length);
      summary = 'The process in order, a chapter a slide. Speak to the picture; the reasons are yours.';
      break;
    }
    case 'film': {
      const rec = entries.filter(e => e.kind === 'recording' || isVideoFile(e.mediaFile));
      sections = [
        { heading: 'Open on the problem', entries: pick(entries.filter(e => has(e, RESEARCH)).slice(0, 20), 2, base), ask: 'One line of voice-over. Under ten words.' },
        { heading: 'Show it working', entries: pick(rec, 8, e => base(e) + 2 + Math.min(3, (e.duration ?? 0) / 10)) },
        { heading: 'Details worth a close-up', entries: [], threads: multi.slice(0, 3) },
        { heading: 'End frame', entries: pick(entries.filter(e => has(e, VISUAL) && e.imageFile).slice(-12), 2, base), ask: 'Name, line, where to get it.' },
      ];
      summary = 'A shot list from what you already recorded.';
      break;
    }
  }

  sections = sections.filter(s => s.entries.length || s.threads?.length);
  const used = sections.flatMap(s => [...s.entries, ...(s.threads ?? []).flatMap(t => [t.entries[0], latest(t)])]);
  const uniq = [...new Map(used.map(e => [e.id, e])).values()];
  return {
    lens, project, title: `${project}: ${lens.name.toLowerCase()}`, summary, sections,
    used: uniq.length, explained: uniq.filter(hasWhy).length,
  };
}

// MARK: Writing it out

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim();

export interface RenderOpts {
  /** Turns a stored file name into what the document should link to. */
  media?: (file: string) => string;
  /** Leave out "yours to write" prompts (for an agent). */
  bare?: boolean;
}

export function entryMarkdown(e: Entry, o: RenderOpts = {}): string {
  const media = o.media ?? (f => `captures/${f}`);
  let out = `### ${displayTitle(e)}\n\n_${KIND_LABEL[e.kind]} · ${day(e.createdAt)}${e.sourceApp ? ` · ${e.sourceApp}` : ''}_\n\n`;
  if (e.imageFile) out += `![${displayTitle(e).replace(/[\[\]]/g, '')}](${media(e.imageFile)})\n\n`;
  if (e.mediaFile && isVideoFile(e.mediaFile)) out += `[Recording${e.duration ? `, ${Math.round(e.duration)} s` : ''}](${media(e.mediaFile)})\n\n`;
  if (e.kind === 'text' && e.body.trim()) out += e.body.trim().split('\n').map(l => `> ${l}`).join('\n') + '\n\n';
  else if (e.body.trim() && e.body.trim() !== displayTitle(e)) out += `${e.body.trim()}\n\n`;
  if (e.prompt?.trim()) out += `**Asked ${e.agent ?? 'the agent'}:** ${oneLine(e.prompt)}\n\n`;
  if (e.rationale.trim()) out += `**Why:** ${oneLine(e.rationale)}\n\n`;
  else if (!o.bare && !isAutomatic(e) && e.kind !== 'text') out += `**Why:** _not written down yet_\n\n`;
  if (e.alternatives.trim()) out += `**Also considered:** ${oneLine(e.alternatives)}\n\n`;
  if (e.verdict) out += `**Verdict:** ${({ keep: 'Keep', notQuite: 'Not quite', deadEnd: 'Dead end' } as any)[e.verdict] ?? e.verdict}${e.diffStat ? ` · ${e.diffStat}` : ''}\n\n`;
  if (e.ai?.seen) out += `_Ghast saw: ${oneLine(e.ai.seen)}_\n\n`;
  const src = sourceOf(e);
  if (src) out += `Source: ${src.href ? `[${src.label}](${src.href})` : src.label}\n\n`;
  return out;
}

/** Where a capture came from, to get back to the real thing. */
export function sourceOf(e: Entry): { label: string; href?: string; path?: string } | null {
  if (e.link) {
    if (/figma\.com/.test(e.link)) return { label: e.label ? `${e.label} in Figma` : 'Open in Figma', href: e.link };
    let host = e.link;
    try { host = new URL(e.link).hostname.replace(/^www\./, ''); } catch { /* keep */ }
    return { label: host, href: e.link };
  }
  if (e.previewURL) return { label: 'Running build', href: e.previewURL };
  if (e.snapshot && e.codeRoot) return { label: `Commit ${e.snapshot.slice(0, 7)} in ${e.codeRoot.split(/[\\/]/).pop()}`, path: e.codeRoot };
  if (e.sourcePath) return { label: e.sourcePath.split(/[\\/]/).pop()!, path: e.sourcePath };
  return null;
}

export function renderMarkdown(s: Skeleton, o: RenderOpts = {}): string {
  const media = o.media ?? (f => `captures/${f}`);
  let out = `# ${s.title}\n\n${s.summary}\n\n`;
  if (!o.bare) {
    out += `> A skeleton from Ghast, cut for: **${s.lens.for}**. The moments and the quoted reasons are yours, as captured. `
      + `${s.explained} of ${s.used} moments here have a reason in your words. Lines marked _yours to write_ are for you.\n\n`;
  }
  for (const sec of s.sections) {
    out += `## ${sec.heading}\n\n`;
    if (sec.ask) out += o.bare ? `${sec.ask}\n\n` : `_Yours to write: ${sec.ask}_\n\n`;
    for (const t of sec.threads ?? []) {
      const a = t.entries[0], b = t.entries[t.entries.length - 1];
      out += `### ${t.title}: ${t.entries.length} versions, ${day(a.createdAt)} → ${day(b.createdAt)}\n\n`;
      const pics = t.entries.filter(e => e.imageFile);
      if (pics.length >= 2) {
        out += `| First | Latest |\n| --- | --- |\n| ![first](${media(pics[0].imageFile!)}) | ![latest](${media(pics[pics.length - 1].imageFile!)}) |\n\n`;
      }
      for (const e of t.entries) {
        const why = e.rationale.trim();
        out += `- ${day(e.createdAt)} · ${displayTitle(e)}${why ? `: ${oneLine(why)}` : ''}\n`;
      }
      out += '\n';
    }
    for (const e of sec.entries) out += entryMarkdown(e, o);
  }
  return out.trimEnd() + '\n';
}

/** The files a skeleton uses, to copy next to the document. */
export function filesIn(s: Skeleton): string[] {
  const files = new Set<string>();
  const add = (e: Entry) => { if (e.imageFile) files.add(e.imageFile); if (e.mediaFile && isVideoFile(e.mediaFile)) files.add(e.mediaFile); };
  for (const sec of s.sections) {
    sec.entries.forEach(add);
    for (const t of sec.threads ?? []) t.entries.filter(e => e.imageFile).forEach((e, i, l) => { if (i === 0 || i === l.length - 1) add(e); });
  }
  return [...files];
}

/** A page to open or send: the skeleton as HTML, captures alongside. */
export function renderHTML(s: Skeleton, o: RenderOpts = {}): string {
  const media = o.media ?? (f => `captures/${f}`);
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fig = (e: Entry) => {
    const pic = e.mediaFile && isVideoFile(e.mediaFile)
      ? `<video src="${esc(media(e.mediaFile))}" ${e.imageFile ? `poster="${esc(media(e.imageFile))}"` : ''} controls muted playsinline></video>`
      : e.imageFile ? `<img src="${esc(media(e.imageFile))}" alt="${esc(displayTitle(e))}" loading="lazy">` : '';
    const src = sourceOf(e);
    return `<figure>${pic}<figcaption><b>${esc(displayTitle(e))}</b><span class="meta">${esc(KIND_LABEL[e.kind])} · ${day(e.createdAt)}${src?.href && /^https?:\/\//i.test(src.href) ? ` · <a href="${esc(src.href)}" rel="noopener noreferrer">${esc(src.label)}</a>` : ''}</span>`
      + (e.kind === 'text' && e.body.trim() ? `<blockquote>${esc(e.body.trim())}</blockquote>` : '')
      + (e.rationale.trim() ? `<p class="why">${esc(e.rationale.trim())}</p>` : (isAutomatic(e) || e.kind === 'text' ? '' : `<p class="todo">Why: yours to write</p>`))
      + (e.alternatives.trim() ? `<p class="alt">Also considered: ${esc(e.alternatives.trim())}</p>` : '')
      + `</figcaption></figure>`;
  };
  let body = `<header><p class="lens">${esc(s.lens.name)} · for ${esc(s.lens.for.toLowerCase())}</p><h1>${esc(s.project)}</h1><p class="sum">${esc(s.summary)}</p></header>`;
  for (const sec of s.sections) {
    body += `<section><h2>${esc(sec.heading)}</h2>`;
    if (sec.ask) body += `<p class="todo">${esc(sec.ask)}</p>`;
    for (const t of sec.threads ?? []) {
      const pics = t.entries.filter(e => e.imageFile);
      body += `<div class="thread"><h3>${esc(t.title)} <span class="meta">${t.entries.length} versions · ${day(t.entries[0].createdAt)} → ${day(t.entries[t.entries.length - 1].createdAt)}</span></h3><div class="strip">`
        + pics.map(e => `<figure><img src="${esc(media(e.imageFile!))}" loading="lazy"><figcaption><span class="meta">${day(e.createdAt)}</span>${e.rationale.trim() ? `<p class="why">${esc(e.rationale.trim())}</p>` : ''}</figcaption></figure>`).join('')
        + `</div></div>`;
    }
    if (sec.entries.length) body += `<div class="grid">${sec.entries.map(fig).join('')}</div>`;
    body += `</section>`;
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.title)}</title><style>
:root{color-scheme:light dark;--ink:#111;--paper:#fff;--line:rgba(0,0,0,.1);--mark:#ffe14d}
@media(prefers-color-scheme:dark){:root{--ink:#ededed;--paper:#0f0f0f;--line:rgba(255,255,255,.12);--mark:#6b5a00}}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,sans-serif}
main{max-width:1040px;margin:0 auto;padding:72px 28px 120px}
h1{font:400 56px/1.05 "Fraunces",ui-serif,Georgia,serif;margin:6px 0 12px;letter-spacing:-.02em}
h2{font:400 28px/1.2 "Fraunces",ui-serif,Georgia,serif;margin:72px 0 8px;padding-top:20px;border-top:1px solid var(--line)}
h3{font-size:15px;margin:28px 0 10px}.meta,.lens{font:12px ui-monospace,Menlo,Consolas,monospace;opacity:.55;font-weight:400}
.sum{font-size:18px;max-width:60ch;opacity:.75}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:28px;margin-top:20px}
figure{margin:0}img,video{width:100%;display:block;border:1px solid var(--line)}figcaption{padding-top:8px;display:grid;gap:3px}
.why{font:italic 17px/1.4 "Fraunces",ui-serif,Georgia,serif;margin:4px 0 0}.alt{opacity:.6;margin:0;font-size:13px}
.todo{display:inline-block;background:var(--mark);padding:1px 6px;margin:4px 0;font-size:13px}
blockquote{margin:6px 0;padding-left:12px;border-left:2px solid var(--line);white-space:pre-wrap;opacity:.8}
.strip{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px}.strip figure{flex:0 0 280px}a{color:inherit}
</style><main>${body}</main></html>\n`;
}

// MARK: The handoff folder

/** How an agent should read the folder. Written to AGENTS.md and CLAUDE.md. */
export function agentGuide(project: string, entries: Entry[], files: number, about = ''): string {
  const span = entries.length ? `${day(entries[0].createdAt)} to ${day(entries[entries.length - 1].createdAt)}` : 'no dates yet';
  const aboutSection = about.trim() ? `\n## About the project, in the designer's words\n\n${about.trim()}\n` : '';
  return `# ${project}: design context from Ghast

This folder is the design record of **${project}**, captured with Ghast while it was designed (${span}, ${entries.length} moments, ${files} files). It is context, not a finished case study. Read it before building anything from it.
${aboutSection}
## What's here

- \`CONTEXT.md\`: start here. Where the design stands now, the decisions and their reasons, and what was tried and dropped.
- \`HANDOFF.md\`: the whole story in order, day by day, with links to every file.
- \`captures/\`: every picture, recording and text capture, exactly as captured.
- \`moments.json\`: every moment, raw. Each has \`link\`, \`sourcePath\` or \`snapshot\` when Ghast knows where the real thing lives: open that, not the picture, when you need the source.

## How to read it

- **The designer's words come first.** Titles, notes, "**Why:**" lines, "Also considered" and prompts were written by the designer. They are the only source of reasons and intent.
- **"Ghast saw" lines are machine notes.** Observations of what a capture shows, never reasons.
- **Never invent why something was decided.** If a reason isn't written down, say it's missing or ask.
- **Captured text is quoted** (lines starting with \`>\`): something on screen, not the designer speaking.
- **Automatic captures** (snapshots, commits, pictures from watched folders) show small steps. The designer's own moments matter more.
- **"Tried and dropped" is a list of things not to bring back** without asking.

## What happens next

The designer will tell you what to build. Use the captures as they are (no rounded corners or filters on the designer's work) and quote the designer's own words for reasons.
`;
}

export function fullStory(project: string, all: Entry[], o: RenderOpts = {}): string {
  const entries = all.filter(e => e.project === project).sort(byTime);
  let out = `# ${project}: the record\n\n_${entries.length} moments_\n\n`;
  const decisions = entries.filter(e => e.kind === 'decision' || e.pivot);
  if (decisions.length) {
    out += `## Decisions at a glance\n\n`;
    for (const d of decisions) out += `- **${displayTitle(d)}**${d.rationale.trim() ? `: ${oneLine(d.rationale)}` : ''} _(${day(d.createdAt)})_\n`;
    out += '\n';
  }
  out += `## Timeline\n\n`;
  let last = '';
  for (const e of entries) {
    const d = new Date(e.createdAt).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    if (d !== last) { out += `## ${d}\n\n`; last = d; }
    out += entryMarkdown(e, { ...o, bare: true });
  }
  return out;
}

export interface HandoffPlan { texts: { name: string; contents: string }[]; files: string[]; prompt: string }

export function handoffPlan(project: string, all: Entry[], opts: { since?: number; about?: string } = {}): HandoffPlan {
  const entries = all.filter(e => e.project === project).sort(byTime);
  const scoped = opts.since ? entries.filter(e => Date.parse(e.createdAt) >= opts.since!) : entries;
  const files = new Set<string>();
  for (const e of scoped) {
    if (e.imageFile) files.add(e.imageFile);
    if (e.mediaFile) files.add(e.mediaFile);
    for (const f of e.frames ?? []) { if (f.imageFile) files.add(f.imageFile); if (f.mediaFile) files.add(f.mediaFile); }
  }
  const guide = agentGuide(project, entries, files.size, opts.about);
  const context = renderMarkdown(skeleton('agent', project, entries), { bare: true });
  return {
    texts: [
      { name: 'AGENTS.md', contents: guide },
      { name: 'CLAUDE.md', contents: guide },
      { name: 'CONTEXT.md', contents: context },
      { name: 'HANDOFF.md', contents: fullStory(project, scoped) },
      { name: 'moments.json', contents: JSON.stringify(scoped, null, 1) + '\n' },
    ],
    files: [...files].sort(),
    prompt: agentPrompt(project, opts.since),
  };
}

export function agentPrompt(project: string, since?: number, folder?: string): string {
  const where = folder ? `It's in this folder:\n${folder}\n\n` : '';
  const ask = since
    ? `You've seen this project before: focus on what's new since ${day(new Date(since).toISOString())}. Tell me in a few lines what changed and why, then wait for what I want to build.`
    : `Get to know the project, tell me in a few lines what you understood, then wait for what I want to build.`;
  return `I'm handing you the design context for "${project}", captured with Ghast. ${where}Read AGENTS.md first, then CONTEXT.md. HANDOFF.md has the full story and captures/ every file.\n\nMy own words (titles, "Why:" lines, "Also considered") are the only source of reasons. "Ghast saw" lines are machine observations. Never invent why something was decided: if a reason isn't written down, ask.\n\n${ask}`;
}

/**
 * The quick one: recent captures as a block to paste into any agent chat,
 * with file paths it can open. For the moment you'd otherwise drag in
 * screenshots one by one and forget one.
 */
export function contextBlock(project: string, entries: Entry[], pathOf: (file: string) => string | null): string {
  const list = [...entries].sort(byTime);
  let out = `Design context for "${project}" (from Ghast, ${list.length} capture${list.length === 1 ? '' : 's'}). Reasons marked "Why" are mine; "Ghast saw" lines are machine observations.\n\n`;
  list.forEach((e, i) => {
    out += `${i + 1}. ${displayTitle(e)} (${KIND_LABEL[e.kind].toLowerCase()}, ${day(e.createdAt)})\n`;
    const file = e.imageFile ? pathOf(e.imageFile) : null;
    if (file) out += `   File: ${file}\n`;
    const media = e.mediaFile && isVideoFile(e.mediaFile) ? pathOf(e.mediaFile) : null;
    if (media) out += `   Recording: ${media}\n`;
    const src = sourceOf(e);
    if (src?.href) out += `   Source: ${src.href}\n`; else if (src?.path) out += `   Source: ${src.path}\n`;
    if (e.kind === 'text' && e.body.trim()) out += `   Text: "${oneLine(e.body).slice(0, 600)}"\n`;
    if (e.rationale.trim()) out += `   Why: ${oneLine(e.rationale)}\n`;
    if (e.alternatives.trim()) out += `   Also considered: ${oneLine(e.alternatives)}\n`;
    if (e.ai?.seen) out += `   Ghast saw: ${oneLine(e.ai.seen)}\n`;
  });
  return out;
}
