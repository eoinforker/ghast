// A person's standards: a project (or the whole library) read as its own
// brand guidelines, for one person. The principles they hold, the palette and
// type in use, the decisions taken and the dead ends not to walk back into,
// all worked out from their own captures and reasons by the design memory
// (src/core/memory.ts), every claim citing the blocks it stands on. No model
// writes any of it. The person corrects it the way they correct the memory
// (pin, strike out, put in their words, add their own, never share); those
// edits are the memory's, so both pages always agree.
//
// Here: the shape of the document, how it is built from the memory, what it
// says when there is little or nothing yet, and the same document as
// Markdown, as a printable page, and as what is sent when it is published as
// a room page (src/main/online.ts, src/web/backend.ts, service/src/standards.ts).
// For anyone but the person (a page, an export, an agent) it is built for an
// agent's eyes: nothing struck out, no suggestion not accepted, no block
// marked never share, nothing of a project kept on this computer only.

import { BRAND_APPROVALS, BrandSpec, COLOUR_ROLES, cleanBrand, contrastReport, hasBrandContent } from './brand';
import { Cite, MemoryInput, PrincipleFrom, buildMemory, citeOf, isDroppedEntry } from './memory';
import { FILLER, STOP } from './sense';
import { STANDARDS_CSS } from './standardslook';
import { Room, addRoom } from './rooms';
import { Entry, ProjectMeta } from './types';

// MARK: The shape of it

export interface StdPrinciple {
  key: string;
  /** The principle. When `said`, the person's own sentence (or theirs reworded): set in their italic. */
  text: string; said: boolean;
  from: PrincipleFrom;
  /** How Ghast came to it, in a few words. */
  basis: string;
  pinned?: boolean; struck?: boolean; edited?: boolean;
  cites: Cite[];
}
export interface StdSwatch { hex: string; cites: Cite[] }
export interface StdFace { name: string; liked: boolean; cites: Cite[] }
export interface StdTheme { name: string; cites: Cite[] }
export interface StdDecision { title: string; why: string; alternatives: string; pivot: boolean; cite: Cite }
export interface StdDeadEnd { what: string; why: string; how: 'considered' | 'dropped' | 'abandoned'; cite: Cite }
/** A candidate principle surfaced when several whys say much the same thing without a principle yet. */
export interface PrincipleOffer { key: string; word: string; text: string; cites: Cite[] }

export interface Standards {
  v: 1;
  /** A project's name, or null for the whole library. */
  scope: string | null;
  /** The project's own description, in the person's words, if it has one. */
  about?: string;
  example: boolean;
  /** When it was worked out (ISO). */
  built: string;
  /** Blocks read, and how many carry the person's own words. */
  captures: number; worded: number;
  /** Principles a model suggested and the person accepted: the only words in it a model proposed. */
  suggested: number;
  /** Structured brand guidelines blocks (cover metadata, colour roles, type scale, voice, do's/don'ts, logos). */
  brand?: BrandSpec;
  principles: StdPrinciple[];
  palette: StdSwatch[];
  type: StdFace[];
  themes?: StdTheme[];
  decisions: StdDecision[];
  deadEnds: StdDeadEnd[];
}

export const SECTIONS = [
  { id: 'principles', name: 'Principles', note: 'Principles drawn from your whys, in your own sentences, each with the references behind it.' },
  { id: 'palette', name: 'Palette', note: 'Confirmed brand colours with roles and contrast, plus colours drawn from kept pictures.' },
  { id: 'type', name: 'Type', note: 'Type scale and typefaces named in your reasons, with the references behind them.' },
  { id: 'themes', name: 'Recurring themes', note: 'Subjects and tags that keep returning across your references.' },
  { id: 'decisions', name: 'Decisions', note: 'What was chosen, newest first, and why, with what else was on the table.' },
  { id: 'dead-ends', name: 'Tried and dropped', note: 'What was tried and let go, so nobody walks back into it.' },
] as const;
export type SectionID = typeof SECTIONS[number]['id'];

/** What each section says when it has nothing yet: one line, and what to do next. */
export const EMPTY: Record<SectionID, string> = {
  principles: 'None yet. A principle comes from the same idea said in two reasons or more, from a reference tagged principle, or from one written here.',
  palette: 'No colours yet. Confirm a brand colour or keep a picture with a why.',
  type: 'No typefaces named yet. Add a type role or name a typeface in a why, like “Inter is too cold here”.',
  themes: 'No recurring themes yet. When two or more references share a subject or tag, it shows here.',
  decisions: 'No decisions yet. Mark a reference Chosen or as a decision, with a reason.',
  'dead-ends': 'Nothing tried and dropped yet. Mark an item Dropped, or let an alternative go, and it is kept here.',
};

const MOST = { cites: 4, decisions: 24, deadEnds: 24 };

/** Builds the standards for a project, or the whole library (scope null), from the memory: the same blocks and edits always give the same page. */
export function buildStandards(input: MemoryInput): Standards {
  const m = buildMemory(input);
  const about = input.scope ? input.projects?.find(p => p.name === input.scope)?.about?.trim() : '';
  // A suggestion not accepted is the model's, not the person's: it waits on the Memory page.
  // The project description (`about`) introduces the project only — it is never promoted into a principle or synthetic why.
  const principles = m.principles.filter(p => !p.suggested).map(p => ({
    key: p.key, text: p.text, said: p.said, from: p.from, basis: p.basis, cites: p.cites.slice(0, MOST.cites),
    ...(p.pinned ? { pinned: true } : {}), ...(p.struck ? { struck: true } : {}), ...(p.edited ? { edited: true } : {}),
  }));
  const seen = new Set<string>();
  const deadEnds = m.rejected.slice().reverse().filter(r => { const k = `${r.cite.id}:${r.how}`; return !seen.has(k) && !!seen.add(k); })
    .slice(0, MOST.deadEnds).map(r => ({ what: r.what, why: r.why && r.why !== r.what ? r.why : '', how: r.how, cite: r.cite }));
  const themes: StdTheme[] = m.themes.slice(0, 10).map(t => ({ name: t.term, cites: t.cites.slice(0, MOST.cites) }));
  return {
    v: 1, scope: input.scope, ...(about ? { about } : {}), example: m.example, built: m.built, captures: m.blocks, worded: m.worded,
    suggested: principles.filter(p => p.from === 'suggested' && !p.struck).length,
    ...(m.brand ? { brand: m.brand } : {}),
    principles,
    palette: m.palette.map(s => ({ hex: s.hex, cites: s.cites.slice(0, MOST.cites) })),
    type: m.type.map(t => ({ name: t.name, liked: t.liked, cites: t.cites.slice(0, MOST.cites) })),
    themes,
    decisions: m.decisions.slice().reverse().slice(0, MOST.decisions).map(d => ({ title: d.title, why: d.why, alternatives: d.alternatives, pivot: d.pivot, cite: d.cite })),
    deadEnds,
  };
}

const OFFER_STOP = new Set([...STOP, ...FILLER, 'really', 'feels', 'feeling', 'looks', 'looking', 'makes', 'making', 'thing', 'things', 'stuff', 'piece', 'work', 'works', 'working', 'reference', 'design', 'image', 'photo', 'picture', 'style', 'great', 'nice', 'good', 'love', 'loved', 'want', 'wanted', 'using', 'used', 'keep', 'kept', 'more', 'very', 'much', 'just', 'here', 'there', 'this', 'that', 'with', 'from', 'into', 'about', 'would', 'could', 'should', 'because', 'maybe', 'almost', 'still', 'also']);
const stem = (w: string) => w.length > 5 && w.endsWith('ing') ? w.slice(0, -3) : w.length > 4 && w.endsWith('ed') ? w.slice(0, -2) : w.length > 4 && w.endsWith('es') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const whyTerms = (text: string): { stem: string; raw: string }[] => {
  const out = new Map<string, string>();
  for (const raw of text.toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').split(/\s+/)) {
    if (raw.length < 4 || OFFER_STOP.has(raw) || /^\d+$/.test(raw)) continue;
    const s = stem(raw);
    if (s.length < 3 || OFFER_STOP.has(s)) continue;
    if (!out.has(s)) out.set(s, raw);
  }
  return [...out].map(([s, raw]) => ({ stem: s, raw }));
};

/**
 * Surfaces candidate principles when two or three whys say much the same thing (sharing concrete words outside the
 * built-in concepts list) so a person is offered their first principle rather than left waiting on "no principle yet".
 * Dropped entries are excluded so rejected ideas are never proposed as principles.
 */
export function offerPrinciples(entries: Entry[], existing: StdPrinciple[], dismissed: Set<string> = new Set(), minCount?: number): PrincipleOffer[] {
  const liveCount = existing.filter(p => !p.struck).length;
  const need = minCount ?? (liveCount === 0 ? 2 : 3);
  const covered = new Set<string>();
  const existingWords = new Set<string>();
  for (const p of existing) {
    for (const c of p.cites) covered.add(c.id);
    for (const t of whyTerms(p.text)) existingWords.add(t.stem);
  }
  const worded = entries.filter(e => !e.neverShare && e.origin !== 'auto' && !isDroppedEntry(e) && e.rationale?.trim().length >= 8);
  const byStem = new Map<string, { raw: string; list: Entry[] }>();
  for (const e of worded) {
    for (const { stem: s, raw } of whyTerms(e.rationale)) {
      const g = byStem.get(s) ?? { raw, list: [] };
      g.list.push(e);
      byStem.set(s, g);
    }
  }
  const ranked = [...byStem.entries()]
    .filter(([s, g]) => g.list.length >= need && !existingWords.has(s) && !dismissed.has(`offer:${s}`))
    .filter(([, g]) => g.list.filter(e => !covered.has(e.id)).length >= Math.min(2, need))
    .sort((a, b) => b[1].list.length - a[1].list.length || a[0].localeCompare(b[0]));

  const out: PrincipleOffer[] = [];
  const usedEntries = new Set<string>();
  for (const [s, g] of ranked) {
    if (out.length >= 2) break;
    const fresh = g.list.filter(e => !usedEntries.has(e.id));
    if (fresh.length < Math.min(2, need)) continue;
    const best = [...g.list].sort((a, b) => {
      const score = (x: Entry) => {
        const len = x.rationale.trim().length;
        return (len >= 18 && len <= 130 ? 20 : 0) - Math.abs(len - 64) * 0.1;
      };
      return score(b) - score(a) || b.createdAt.localeCompare(a.createdAt);
    })[0];
    const line = best.rationale.trim().split(/(?<=[.!?])\s+/)[0].trim();
    const text = /[.!?…]$/.test(line) ? line : `${line}.`;
    out.push({ key: `offer:${s}`, word: g.raw, text, cites: g.list.slice(-MOST.cites).reverse().map(citeOf) });
    for (const e of g.list) usedEntries.add(e.id);
  }
  return out;
}

/** Every block the standards cite, once, in the order they are first cited (including brand logos and do/don't images). */
export function citedBy(s: Standards): string[] {
  const out = new Set<string>();
  for (const p of s.principles) if (!p.struck) for (const c of p.cites) out.add(c.id);
  for (const x of s.palette) for (const c of x.cites) out.add(c.id);
  for (const x of s.type) for (const c of x.cites) out.add(c.id);
  for (const x of s.themes ?? []) for (const c of x.cites) out.add(c.id);
  for (const d of s.decisions) out.add(d.cite.id);
  for (const d of s.deadEnds) out.add(d.cite.id);
  for (const c of s.brand?.colours ?? []) if (c.citeId) out.add(c.citeId);
  for (const t of s.brand?.typeScale ?? []) if (t.citeId) out.add(t.citeId);
  for (const p of s.brand?.pairs ?? []) { if (p.doId) out.add(p.doId); if (p.dontId) out.add(p.dontId); }
  for (const l of s.brand?.logos ?? []) if (l.entryId) out.add(l.entryId);
  return [...out];
}

// MARK: What it says

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const long = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };
const roleLabel = (r: string) => COLOUR_ROLES.find(([id]) => id === r)?.[1] ?? r;
const approvalLabel = (a?: string) => BRAND_APPROVALS.find(([id]) => id === a)?.[1] ?? '';

/** "How this was made", in one line: from how many captures, how many with a why, and that no model wrote it. */
export function howMade(s: Standards, who: 'you' | 'designer' = 'you'): string {
  const by = who === 'you' ? 'you' : 'the designer';
  const model = s.suggested ? `No model wrote it, except ${plural(s.suggested, 'principle')} a model suggested and ${by} accepted.` : 'No model wrote it.';
  return `From ${plural(s.captures, 'reference')}, ${s.worded} with a why. ${model}`;
}

/** When there is little or nothing to go on: what to do next, in one line. Empty when the page stands on its own. */
export function nextStep(s: Pick<Standards, 'scope' | 'captures' | 'worded' | 'principles' | 'brand'>): string {
  if (hasBrandContent(s.brand)) return '';
  if (!s.captures) return s.scope ? `Nothing kept in ${s.scope} yet. Add a reference, and write one line about why.` : 'Nothing of your own yet. Add a reference, and write one line about why.';
  if (!s.worded) return 'No reasons yet. Add one line of why to a reference, and your standards begin.';
  const live = s.principles.filter(p => !p.struck).length;
  if (!live) return `Thin so far: ${plural(s.worded, 'reason')}, and no principle yet. Write one of your own, or say the same thing in two whys.`;
  if (s.worded < 6) return `Thin so far: ${plural(s.worded, 'reason')}. A few more whys will fill this in.`;
  return '';
}

/** Whether a section has anything in it. */
export function has(s: Standards, id: SectionID): boolean {
  switch (id) {
    case 'principles': return s.principles.some(p => !p.struck);
    case 'palette': return (s.brand?.colours?.length ?? 0) > 0 || s.palette.length > 0;
    case 'type': return (s.brand?.typeScale?.length ?? 0) > 0 || s.type.length > 0;
    case 'themes': return (s.themes?.length ?? 0) > 0;
    case 'decisions': return s.decisions.length > 0;
    case 'dead-ends': return s.deadEnds.length > 0;
  }
}

export const titleOf = (s: Pick<Standards, 'scope'>) => s.scope ?? 'Every project';
const DEAD: Record<StdDeadEnd['how'], string> = { considered: 'Considered, not chosen', dropped: 'Tried and dropped', abandoned: 'A direction let go' };
export const deadEndKind = (how: StdDeadEnd['how']) => DEAD[how];
const BASIS_FOR_OTHERS = (p: StdPrinciple) => p.from === 'yours' ? 'Written by the designer' : p.from === 'suggested' ? 'Suggested by a model, accepted by the designer' : p.edited ? `In the designer’s words · ${p.basis}` : p.basis;
/** How a principle came to be, for the person (who wrote "you") or anyone else (the designer). */
export const basisOf = (p: StdPrinciple, who: 'you' | 'designer') => who === 'designer' ? BASIS_FOR_OTHERS(p) : p.from === 'yours' ? p.basis : p.from === 'suggested' ? 'Suggested by a model, accepted by you' : p.edited ? `In your words · ${p.basis}` : p.basis;

// MARK: As Markdown

const one = (t: string) => t.replace(/\s*\n+\s*/g, ' ').trim();
const ref = (c: Cite) => `[${c.id.slice(0, 8)} · ${c.at}]`;
const quoted = (c: Cite) => c.words ? ` “${one(c.words)}”` : '';

/** The standards as Markdown: to keep, to send, for an agent. Quoted words are the designer's; everything else is Ghast's record. */
export function standardsMarkdown(s: Standards, o: { media?: (id: string) => string | null } = {}): string {
  const live = s.principles.filter(p => !p.struck);
  const pic = (c: Cite) => { const m = o.media?.(c.id); return m ? ` ![](${m})` : ''; };
  const b = s.brand;
  const metaParts = [b?.client ? `Client: ${b.client}` : '', b?.version ? `Version ${b.version}` : '', b?.approval ? approvalLabel(b.approval) : ''].filter(Boolean);
  const out = [`# ${titleOf(s)}: standards`];
  if (metaParts.length) out.push(metaParts.join(' · '));
  if (s.about) out.push(`_“${one(s.about)}”_`);
  out.push(`${howMade(s, 'designer')} Worked out by Ghast on ${s.built.slice(0, 10)} from the designer’s own captures and reasons. Quoted words are the designer’s own; every line cites the captures it stands on as [id · date].${s.example ? ' This is an example project that came with Ghast, not the designer’s own work.' : ''}`);
  out.push('## Principles');
  out.push(live.length ? live.map((p, i) => `${i + 1}. ${p.said ? `“${p.text}”` : p.text}${p.pinned ? ' (pinned)' : ''} _${BASIS_FOR_OTHERS(p)}_${p.cites.map(c => `\n   - ${ref(c)} ${c.title}${quoted(c)}${pic(c)}`).join('')}`).join('\n') : EMPTY.principles);
  out.push('## Palette');
  const brandCols = (b?.colours ?? []).map(c => {
    const cr = contrastReport(c.hex);
    return `- **${c.name}** \`${c.hex}\` (${roleLabel(c.role)}, ${cr.bestRatio}:1 ${cr.grade})${c.note ? ` — ${c.note}` : ''}`;
  });
  const extCols = s.palette.map(x => `- \`${x.hex}\`, from ${x.cites.map(c => `${c.title} ${ref(c)}`).join(', ')}`);
  out.push(brandCols.length || extCols.length ? [...brandCols, ...extCols].join('\n') : EMPTY.palette);
  out.push('## Type');
  const brandTypes = (b?.typeScale ?? []).map(t => `- **${t.role}**: ${t.family}${[t.weight, t.size, t.lineHeight].filter(Boolean).length ? ` (${[t.weight, t.size, t.lineHeight].filter(Boolean).join(' / ')})` : ''}`);
  const extTypes = s.type.map(t => `- **${t.name}**${t.liked ? '' : ' (spoken of as not right)'}${t.cites.map(c => `\n  - ${ref(c)} ${c.title}${quoted(c)}`).join('')}`);
  out.push(brandTypes.length || extTypes.length ? [...brandTypes, ...extTypes].join('\n') : EMPTY.type);
  if (b?.voice) {
    const vLines: string[] = [];
    if (b.voice.summary) vLines.push(b.voice.summary);
    if (b.voice.traits?.length) vLines.push(`Traits: ${b.voice.traits.join(', ')}`);
    if (b.voice.dos?.length) vLines.push(...b.voice.dos.map(x => `- **Do:** ${x}`));
    if (b.voice.donts?.length) vLines.push(...b.voice.donts.map(x => `- **Don’t:** ${x}`));
    if (vLines.length) { out.push('## Voice'); out.push(vLines.join('\n')); }
  }
  if (b?.pairs?.length) {
    out.push('## Do’s and Don’ts');
    out.push(b.pairs.map(p => `- **${p.title}** — Do: ${p.doNote || '—'} | Don’t: ${p.dontNote || '—'}`).join('\n'));
  }
  if (b?.logos?.length) {
    out.push('## Logos');
    out.push(b.logos.map(l => `- **${l.label}** — Clear space: ${l.clearSpace}${l.minSize ? ` · Min size: ${l.minSize}` : ''}${l.bg && l.bg !== 'any' ? ` · On ${l.bg} backgrounds` : ''}${l.note ? ` · ${l.note}` : ''}`).join('\n'));
  }
  out.push('## Recurring themes');
  out.push(s.themes?.length ? s.themes.map(t => `- **${t.name}**${t.cites.map(c => `\n  - ${ref(c)} ${c.title}${quoted(c)}`).join('')}`).join('\n') : EMPTY.themes);
  out.push('## Decisions');
  out.push(s.decisions.length ? s.decisions.map(d => `- ${d.cite.at} **${d.title}**${d.pivot ? ' (turning point)' : ''}${d.why ? `: “${one(d.why)}”` : ''}${d.alternatives ? ` Not chosen: “${one(d.alternatives)}”` : ''} [${d.cite.id.slice(0, 8)}]`).join('\n') : EMPTY.decisions);
  out.push('## Tried and dropped');
  out.push(s.deadEnds.length ? s.deadEnds.map(d => `- ${d.cite.at} ${DEAD[d.how]}: ${d.how === 'considered' ? `“${one(d.what)}”` : d.what}${d.why ? `, because “${one(d.why)}”` : ''} [${d.cite.id.slice(0, 8)}]`).join('\n') : EMPTY['dead-ends']);
  out.push(`---\nHow this was made: ${howMade(s, 'designer')} Kept with Ghast as the work happened.`);
  return out.join('\n\n') + '\n';
}

// MARK: As a page

export const esc = (t: string) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** What a page knows of the blocks it cites: their pictures, and where each one opens. */
export interface PageLinks {
  pic?: (id: string) => { src: string; w?: number; h?: number } | null;
  href?: (id: string) => string | null;
}

/**
 * The document as HTML (the body only, in STANDARDS_CSS's classes): the same for the printable page and the published
 * room page. Every word from the archive is escaped; the page runs nothing. Words in italics are the designer's own.
 * When `client` is true (or when the document has real content), empty sections are hidden so clients see a clean handbook.
 */
export function standardsBody(s: Standards, o: PageLinks & { who?: 'you' | 'designer'; by?: string; at?: string; client?: boolean } = {}): string {
  const who = o.who ?? 'designer';
  const b = s.brand;
  const live = s.principles.filter(p => !p.struck);
  const thumb = (c: Cite) => {
    const p = o.pic?.(c.id), inner = p ? `<img src="${esc(p.src)}" alt="${esc(c.title)}"${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ''} loading="lazy" decoding="async">` : '<span aria-hidden="true">“</span>';
    const to = o.href?.(c.id);
    return to ? `<a class="std-thumb" href="${esc(to)}" aria-label="${esc(c.title)}">${inner}</a>` : `<span class="std-thumb">${inner}</span>`;
  };
  const picImg = (id?: string, alt = '') => {
    if (!id) return '';
    const p = o.pic?.(id);
    return p ? `<img src="${esc(p.src)}" alt="${esc(alt)}"${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ''} loading="lazy" decoding="async">` : '';
  };
  const cite = (c: Cite) => `<li class="std-cite">${thumb(c)}<span class="std-ct"><small><span class="std-date">${esc(c.at)}</span><b>${esc(c.title)}</b>${s.scope === null && c.project ? `<span>in ${esc(c.project)}</span>` : ''}</small>${c.words ? `<i>${esc(c.words)}</i>` : ''}</span></li>`;
  const none = (id: SectionID) => `<p class="std-none">${esc(EMPTY[id])}</p>`;
  const next = nextStep(s);

  const hasVoice = !!(b?.voice && (b.voice.summary || b.voice.traits?.length || b.voice.dos?.length || b.voice.donts?.length));
  const hasPairs = !!(b?.pairs?.length);
  const hasLogos = !!(b?.logos?.length);
  const anyPopulated = SECTIONS.some(x => has(s, x.id)) || hasVoice || hasPairs || hasLogos;
  const hideEmpty = !!(o.client || (who === 'designer' && anyPopulated));

  const principles = live.length ? `<ol class="std-ps">${live.map((p, i) => `<li class="std-p${p.pinned ? ' pinned' : ''}"><span class="std-pn">${i + 1}</span><div class="std-pb"><p class="std-pt${p.said ? '' : ' ghast'}">${esc(p.text)}</p><span class="std-basis">${esc(basisOf(p, who))}</span>${p.cites.length ? `<ul class="std-cites">${p.cites.map(cite).join('')}</ul>` : ''}</div></li>`).join('')}</ol>` : none('principles');

  const brandSwatches = (b?.colours ?? []).map(c => {
    const cr = contrastReport(c.hex);
    return `<li class="std-sw std-sw-brand"><span class="std-chip" style="background:${esc(c.hex)}" aria-hidden="true"></span><div class="std-sw-head"><b>${esc(c.name)}</b><span class="std-role">${esc(roleLabel(c.role))}</span></div><span class="std-hex">${esc(c.hex)}</span><small class="std-contrast">${cr.bestRatio}:1 · ${cr.grade} on ${cr.bestBg === '#ffffff' ? 'light' : 'dark'}</small>${c.note ? `<small>${esc(c.note)}</small>` : ''}</li>`;
  }).join('');
  const extractedSwatches = s.palette.map(x => `<li class="std-sw"><span class="std-chip" style="background:${esc(x.hex)}" aria-hidden="true"></span><span class="std-hex">${esc(x.hex)}</span><small>Seen in ${esc(x.cites.map(c => c.title).slice(0, 2).join(', '))}${x.cites.length > 2 ? ` and ${x.cites.length - 2} more` : ''}</small><span class="std-from">${x.cites.map(thumb).join('')}</span></li>`).join('');
  const palette = brandSwatches || extractedSwatches ? `<ul class="std-sws">${brandSwatches}${extractedSwatches}</ul>` : none('palette');

  const typeScaleHtml = (b?.typeScale?.length) ? `<ul class="std-scale">${b.typeScale.map(t => `<li class="std-scale-row"><div class="std-scale-meta"><span class="std-role">${esc(t.role)}</span><b>${esc(t.family)}</b><small>${esc([t.weight, t.size, t.lineHeight].filter(Boolean).join(' · ') || 'Primary face')}</small></div><p class="std-specimen" style="font-family:'${esc(t.family)}',var(--sans)${t.weight ? `;font-weight:${esc(t.weight)}` : ''}">${esc(t.sample || 'Aa Bb Cc · The quick brown fox jumps over the lazy dog.')}</p></li>`).join('')}</ul>` : '';
  const typeFacesHtml = s.type.length ? `<ul class="std-faces">${s.type.map(t => `<li class="std-face${t.liked ? '' : ' not'}"><div class="std-face-n"><b>${esc(t.name)}</b><span>${t.liked ? `Named in ${plural(t.cites.length, 'reason')}` : 'Spoken of as not right'}</span></div><ul class="std-cites">${t.cites.map(cite).join('')}</ul></li>`).join('')}</ul>` : '';
  const type = typeScaleHtml || typeFacesHtml ? `${typeScaleHtml}${typeFacesHtml}` : none('type');

  const voiceHtml = hasVoice && b?.voice ? `<div class="std-voice">${b.voice.summary ? `<p class="std-voice-sum">${esc(b.voice.summary)}</p>` : ''}${b.voice.traits?.length ? `<ul class="std-traits">${b.voice.traits.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${(b.voice.dos?.length || b.voice.donts?.length) ? `<div class="std-voice-cols">${b.voice.dos?.length ? `<div><h3>Do</h3><ul>${b.voice.dos.map(x => `<li class="std-do">${esc(x)}</li>`).join('')}</ul></div>` : ''}${b.voice.donts?.length ? `<div><h3>Don’t</h3><ul>${b.voice.donts.map(x => `<li class="std-dont">${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>` : ''}</div>` : '';
  const pairsHtml = hasPairs && b?.pairs ? `<ul class="std-pairs">${b.pairs.map(p => `<li class="std-pair"><h3>${esc(p.title)}</h3><div class="std-pair-grid"><div class="std-pair-card do"><span class="std-badge do">Do</span>${picImg(p.doId, p.doNote)}<p>${esc(p.doNote)}</p></div><div class="std-pair-card dont"><span class="std-badge dont">Don’t</span>${picImg(p.dontId, p.dontNote)}<p>${esc(p.dontNote)}</p></div></div></li>`).join('')}</ul>` : '';
  const logosHtml = hasLogos && b?.logos ? `<ul class="std-logos">${b.logos.map(l => `<li class="std-logo"><div class="std-logo-box bg-${esc(l.bg ?? 'any')}"><div class="std-logo-clear">${picImg(l.entryId, l.label) || `<span>${esc(l.label)}</span>`}</div></div><div class="std-logo-meta"><b>${esc(l.label)}</b><small>Clear space: ${esc(l.clearSpace)}${l.minSize ? ` · Min size: ${esc(l.minSize)}` : ''}${l.bg && l.bg !== 'any' ? ` · ${l.bg} backgrounds` : ''}</small>${l.note ? `<p>${esc(l.note)}</p>` : ''}</div></li>`).join('')}</ul>` : '';

  const themes = s.themes?.length ? `<ul class="std-faces">${s.themes.map(t => `<li class="std-face"><div class="std-face-n"><b>${esc(t.name)}</b><span>${plural(t.cites.length, 'reference')}</span></div><ul class="std-cites">${t.cites.map(cite).join('')}</ul></li>`).join('')}</ul>` : none('themes');
  const decisions = s.decisions.length ? `<ol class="std-rows">${s.decisions.map(d => `<li class="std-row"><span class="std-date">${esc(d.cite.at)}</span><div class="std-rb">${d.pivot ? '<span class="std-tag">Turning point</span>' : ''}<h3>${esc(d.title)}</h3>${d.why ? `<p class="std-why">${esc(d.why)}</p>` : ''}${d.alternatives ? `<p class="std-alt">Not chosen: <i>${esc(d.alternatives)}</i></p>` : ''}${o.pic?.(d.cite.id) ? `<span class="std-from">${thumb(d.cite)}</span>` : ''}</div></li>`).join('')}</ol>` : none('decisions');
  const dead = s.deadEnds.length ? `<ol class="std-rows">${s.deadEnds.map(d => `<li class="std-row dead"><span class="std-date">${esc(d.cite.at)}</span><div class="std-rb"><span class="std-kind">${DEAD[d.how]}</span><h3>${esc(d.what)}</h3>${d.why ? `<p class="std-why">${esc(d.why)}</p>` : ''}${o.pic?.(d.cite.id) ? `<span class="std-from">${thumb(d.cite)}</span>` : ''}</div></li>`).join('')}</ol>` : none('dead-ends');

  type BlockSpec = { id: string; name: string; note: string; filled: boolean; html: string };
  const allBlocks: BlockSpec[] = [
    { ...SECTIONS[0], filled: has(s, 'principles'), html: principles },
    { ...SECTIONS[1], filled: has(s, 'palette'), html: palette },
    { ...SECTIONS[2], filled: has(s, 'type'), html: type },
    ...(hasVoice ? [{ id: 'voice', name: 'Voice', note: 'How this brand speaks, and what it never says.', filled: true, html: voiceHtml }] : []),
    ...(hasPairs ? [{ id: 'dos-donts', name: 'Do’s & Don’ts', note: 'Side-by-side guidance for applying the brand cleanly.', filled: true, html: pairsHtml }] : []),
    ...(hasLogos ? [{ id: 'logos', name: 'Logos', note: 'Approved mark versions, clear space, and minimum sizing.', filled: true, html: logosHtml }] : []),
    { ...SECTIONS[3], filled: has(s, 'themes'), html: themes },
    { ...SECTIONS[4], filled: has(s, 'decisions'), html: decisions },
    { ...SECTIONS[5], filled: has(s, 'dead-ends'), html: dead },
  ];
  const visible = hideEmpty ? allBlocks.filter(x => x.filled) : allBlocks;
  const coverMeta = [
    b?.client ? `<span class="std-cover-client">${esc(b.client)}</span>` : '',
    b?.version ? `<span class="std-cover-ver">${esc(b.version)}</span>` : '',
    b?.approval ? `<span class="std-cover-app app-${esc(b.approval)}">${esc(approvalLabel(b.approval))}</span>` : '',
  ].filter(Boolean).join('');

  return `<article class="std">
<header class="std-head">${coverMeta ? `<div class="std-cover-meta">${coverMeta}</div>` : ''}<h1>${esc(titleOf(s))}</h1>${o.by ? `<p class="std-by">Standards ${esc(o.by)}</p>` : ''}${s.about ? `<p class="std-lede said">${esc(s.about)}</p>` : `<p class="std-lede">How ${s.scope ? 'this brand is' : 'the work is'} designed, built directly from the references and reasons behind it.</p>`}${strip(s)}<p class="std-made">${esc(howMade(s, who))}${o.at ? ` Updated ${esc(long(o.at))}.` : ''}${s.example ? ' An example that came with Ghast.' : ''}</p>
<nav class="std-toc" aria-label="Sections">${visible.map(x => `<a href="#std-${x.id}">${x.name}</a>`).join('')}</nav>${next && !hideEmpty ? `<p class="std-next">${esc(next)}</p>` : ''}</header>
${visible.map(x => `<section class="std-sec" id="std-${x.id}" aria-labelledby="std-${x.id}-h"><div class="std-sec-h"><h2 id="std-${x.id}-h">${x.name}</h2><p>${esc(x.note)}</p></div><div>${x.html}</div></section>`).join('\n')}
<footer class="std-foot"><p><b>${esc(titleOf(s))}${b?.version ? ` · ${esc(b.version)}` : ''}.</b> ${esc(howMade(s, who))} Updated ${esc(long(s.built))}.</p><p>Words in italics are the designer’s own.</p></footer>
</article>`;
}

/** The palette at a glance under the title: confirmed brand colours first, else extracted palette. */
const strip = (s: Standards) => {
  const brandHex = (s.brand?.colours ?? []).map(c => ({ hex: c.hex, grow: c.role === 'primary' ? 2 : 1 }));
  const items = brandHex.length >= 2 ? brandHex : s.palette.slice(0, 8).map(x => ({ hex: x.hex, grow: Math.max(1, x.cites.length) }));
  return items.length < 2 ? '' : `<div class="std-strip" aria-hidden="true">${items.slice(0, 8).map(x => `<span style="background:${esc(x.hex)};flex-grow:${x.grow}"></span>`).join('')}</div>`;
};

/** The standards as one printable/PDF-ready guidelines page: the same look as in the app, light or dark as the reader's system is. */
export function standardsHTML(s: Standards, o: PageLinks & { fonts?: string } = {}): string {
  const f = o.fonts;
  const faces = f ? `@font-face{font-family:"Std Display";src:url("${f}inter-variable.woff2") format("woff2");font-weight:100 900}
@font-face{font-family:"Std Words";src:url("${f}newsreader-italic-variable.woff2") format("woff2");font-style:italic;font-weight:200 800}
@font-face{font-family:"Std Argue";src:url("${f}newsreader-variable.woff2") format("woff2");font-weight:200 800}
@font-face{font-family:"Std Sans";src:url("${f}allo-variable.woff2") format("woff2");font-weight:100 900}
@font-face{font-family:"Std Mono";src:url("${f}paper-mono.woff2") format("woff2");font-weight:100 800}` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data: file:; font-src 'self' file:; style-src 'unsafe-inline'"><title>${esc(titleOf(s))}: Brand Guidelines</title><style>${faces}
:root{color-scheme:light dark;--paper:#fbfbf9;--raised:#f4f4f1;--ink:#121212;--ink2:color-mix(in srgb,var(--ink) 70%,transparent);--ink3:color-mix(in srgb,var(--ink) 63%,transparent);--line:color-mix(in srgb,var(--ink) 9%,transparent);--edge:color-mix(in srgb,var(--ink) 16%,transparent);--accent:#0c7a57;--g-deep:#0c7a57;--danger:#b83b2a;--mark:#ffe270;--mark-ink:#3d3000;--r:10px;
--display:"Std Display","Inter",system-ui,sans-serif;--argue:"Std Argue","Newsreader",Georgia,serif;--serif:"Std Words","Newsreader",Georgia,serif;--sans:"Std Sans","Allo",system-ui,sans-serif;--mono:"Std Mono","Paper Mono",ui-monospace,Menlo,monospace}
@media(prefers-color-scheme:dark){:root{--paper:#0f0f0e;--raised:#161615;--ink:#ededea;--ink3:color-mix(in srgb,var(--ink) 56%,transparent);--accent:#34c58a;--g-deep:#4fd39b;--danger:#e57363}}
@media print{:root{--paper:#fff;--raised:#f5f5f2;--ink:#121212}}
html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--paper);color:var(--ink);-webkit-font-smoothing:antialiased}
${STANDARDS_CSS}</style></head><body>${standardsBody(s, { ...o, who: 'designer', client: true })}</body></html>\n`;
}

// MARK: Leaving the computer

export interface StandardsSource { entries: Entry[]; projects: ProjectMeta[]; rooms: Room[]; edits: unknown; now?: number }

/**
 * The standards as they may leave the computer (a room page, an export, an agent): for an agent's eyes, so nothing
 * struck out, no suggestion not accepted and no block marked never share; never the examples, and nothing of a
 * project kept on this computer only. With the blocks it cites, in the order cited, to go on the page beside it.
 */
export function shareableStandards(src: StandardsSource, scope: string | null): { doc: Standards; entries: Entry[] } | { error: string } {
  const p = scope ? src.projects.find(x => x.name === scope) : null;
  if (scope && !p && !src.entries.some(e => e.project === scope)) return { error: 'That project is gone.' };
  if (p?.localOnly) return { error: 'This project is kept on this computer only. Turn that off to share its standards.' };
  const here = new Set(src.projects.filter(x => x.localOnly).map(x => x.name)), shipped = new Set(src.projects.filter(x => x.example).map(x => x.name));
  const entries = src.entries.filter(e => !e.neverShare && !here.has(e.project) && (scope ? true : !e.example && !shipped.has(e.project)));
  const doc = buildStandards({ entries, projects: src.projects, rooms: src.rooms, edits: src.edits, scope, audience: 'agent', now: src.now });
  if (doc.example || p?.example) return { error: 'This is an example that came with Ghast. Its standards aren’t yours to share.' };
  const by = new Map(entries.map(e => [e.id, e]));
  return { doc, entries: citedBy(doc).map(id => by.get(id)).filter((e): e is Entry => !!e) };
}

/** The room a scope's standards are published as: marked with the scope ("*" for the whole library). */
export const STANDARDS_ALL = '*';
export const standardsKey = (scope: string | null) => scope ?? STANDARDS_ALL;
export const standardsRoomOf = (rooms: Room[], scope: string | null) => rooms.find(r => r.standards === standardsKey(scope)) ?? null;
/** The room to publish a scope's standards through, made if there is none yet: guidelines, named for what it holds. */
export function ensureStandardsRoom(rooms: Room[], scope: string | null): { rooms: Room[]; room: Room } {
  const had = standardsRoomOf(rooms, scope);
  if (had) return { rooms, room: had };
  const made = addRoom(rooms, scope ? `${scope} standards` : 'My standards', scope ? `The standards of ${scope}, from its references and reasons.` : 'My standards across every project, from my references and reasons.', 'guidelines');
  const room = { ...made.room, standards: standardsKey(scope) };
  return { rooms: made.rooms.map(r => r.id === room.id ? room : r), room };
}
/** The scope a standards room is for: a project's name, or null for the whole library. */
export const scopeOfRoom = (room: Pick<Room, 'standards'>): string | null => room.standards === STANDARDS_ALL ? null : room.standards ?? null;

// MARK: As the service keeps it

const s_ = (v: unknown, most: number) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, most) : '';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HEX = /^#[0-9a-f]{6}$/i;
function cleanCite(raw: unknown): Cite | null {
  const c: any = raw && typeof raw === 'object' ? raw : null;
  const id = s_(c?.id, 80), at = s_(c?.at, 10);
  if (!id || !/^[\w-]+$/.test(id)) return null;
  return { id, at: DATE.test(at) ? at : '', project: s_(c.project, 120), title: s_(c.title, 300), words: s_(c.words, 400) };
}
const cites = (v: unknown, most = MOST.cites) => Array.isArray(v) ? v.slice(0, most).map(cleanCite).filter((c): c is Cite => !!c) : [];
const FROM: PrincipleFrom[] = ['rule', 'pattern', 'yours', 'suggested'];

/**
 * A standards document as it may be kept and shown by the service, whatever arrived: known fields only, words cut to
 * length, nothing struck out, hex colours that are hex colours. The page escapes every word again when it draws it.
 */
export function cleanStandards(raw: unknown): Standards | null {
  const r: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!r || r.v !== 1) return null;
  const n = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 ? Math.min(v as number, 1e7) : 0;
  const built = s_(r.built, 40);
  const about = s_(r.about, 600);
  const brand = cleanBrand(r.brand);
  return {
    v: 1, scope: r.scope === null ? null : s_(r.scope, 120) || null, ...(about ? { about } : {}), example: false, built: Number.isFinite(Date.parse(built)) ? built : new Date(0).toISOString(),
    captures: n(r.captures), worded: n(r.worded), suggested: n(r.suggested),
    ...(brand ? { brand } : {}),
    principles: (Array.isArray(r.principles) ? r.principles : []).slice(0, 40).flatMap((p: any) => {
      const text = s_(p?.text, 300);
      if (!text || p?.struck === true) return [];
      return [{ key: s_(p.key, 130), text, said: p.said !== false, from: FROM.includes(p.from) ? p.from : 'pattern', basis: s_(p.basis, 160), cites: cites(p.cites), ...(p.pinned === true ? { pinned: true } : {}), ...(p.edited === true ? { edited: true } : {}) }];
    }),
    palette: (Array.isArray(r.palette) ? r.palette : []).slice(0, 8).flatMap((x: any) => HEX.test(x?.hex) ? [{ hex: String(x.hex).toLowerCase(), cites: cites(x.cites) }] : []),
    type: (Array.isArray(r.type) ? r.type : []).slice(0, 10).flatMap((t: any) => { const name = s_(t?.name, 60); return name ? [{ name, liked: t.liked !== false, cites: cites(t.cites) }] : []; }),
    themes: (Array.isArray(r.themes) ? r.themes : []).slice(0, 10).flatMap((t: any) => { const name = s_(t?.name, 60); return name ? [{ name, cites: cites(t.cites) }] : []; }),
    decisions: (Array.isArray(r.decisions) ? r.decisions : []).slice(0, MOST.decisions).flatMap((d: any) => { const c = cleanCite(d?.cite); const title = s_(d?.title, 300); return c && title ? [{ title, why: s_(d.why, 600), alternatives: s_(d.alternatives, 400), pivot: d.pivot === true, cite: c }] : []; }),
    deadEnds: (Array.isArray(r.deadEnds) ? r.deadEnds : []).slice(0, MOST.deadEnds).flatMap((d: any) => { const c = cleanCite(d?.cite); const what = s_(d?.what, 300); return c && what ? [{ what, why: s_(d.why, 600), how: (['considered', 'dropped', 'abandoned'] as const).includes(d.how) ? d.how : 'dropped', cite: c }] : []; }),
  };
}
