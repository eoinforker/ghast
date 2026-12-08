// The process, in public: a project's trail from first capture to what
// shipped, the directions tried and why each was chosen or let go, and a
// "verified by Ghast" mark on every picture and why the service attested.
// Plus what carries it elsewhere: a card to embed in a portfolio (an iframe),
// a badge (an SVG), and the page anyone can check a mark on (/verify).
//
// Every page here is plain HTML with no scripts, like the rest of the public
// pages. Every word from an archive is escaped. A mark never says more than
// its line proves: this exact picture and why were in this account by then.

import { Check, Receipt, receiptOut, utc, whatWord, whyText } from '../../src/core/attest';
import type { Trail, TrailStep } from '../../src/core/process';
import type { PublicRoom } from './app';
import { Site, count, coverAttr, coverFor, cut, day, empty, esc, hero, page, roomPath } from './pages';

/** Each block's marks: its picture and why together, and its picture alone when that was seen earlier. */
export type ProcessMarks = Record<string, { why?: Receipt; picture?: Receipt }>;
export interface ProcessKey { id: string; key: string; dev: boolean }
/** A public project's process, as its page and /api/process give it. */
export interface Process { room: PublicRoom; trail: Trail; marks: ProcessMarks; key: ProcessKey | null }
/** One project under Work on a person's page. */
export interface WorkItem {
  slug: string; title: string; note: string; covers: string[]; count: number; updatedAt: string; path: string;
  first?: string; shipped?: { id: string; at: string; file?: string };
  counts: Trail['counts'];
  /** How many of its blocks carry a mark. */
  verified: number;
}

export const processPath = (r: { handle: string; slug: string }) => `${roomPath(r)}/process`;
const verifyPath = (hash: string) => `/verify/${hash}`;
const enc = encodeURIComponent;

/** The process as JSON: the marks written out as receipts anyone can check. */
export const processJSON = (p: Process) => ({
  room: p.room, trail: p.trail, key: p.key,
  marks: Object.fromEntries(Object.entries(p.marks).map(([id, m]) => [id, { ...(m.why ? { why: receiptOut(m.why) } : {}), ...(m.picture ? { picture: receiptOut(m.picture) } : {}) }])),
});

export function workItem(p: Process): WorkItem {
  const shipped = p.trail.shipped ? p.trail.steps.find(s => s.block === p.trail.shipped!.id) : undefined;
  return { slug: p.room.slug, title: p.room.title, note: p.room.note, covers: p.room.covers, count: p.room.count, updatedAt: p.room.updatedAt, path: processPath(p.room),
    ...(p.trail.first ? { first: p.trail.first } : {}), ...(p.trail.shipped ? { shipped: { ...p.trail.shipped, ...(shipped?.file ? { file: shipped.file } : {}) } } : {}),
    counts: p.trail.counts, verified: Object.keys(p.marks).length };
}

const SEAL = `<svg class="seal-i" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2 9.6 2.6l2.1-.2.6 2 1.8 1.1-.7 2 .7 2-1.8 1.1-.6 2-2.1-.2L8 14.8l-1.6-1.4-2.1.2-.6-2-1.8-1.1.7-2-.7-2 1.8-1.1.6-2 2.1.2Z" fill="currentColor"/><path d="m5.4 8.2 1.8 1.7 3.5-3.6" fill="none" stroke="var(--seal-ink,#fff)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const TICK = `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.2 6.3 2.4 2.3 5.2-5.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** The mark on one step: a small tick beside its date that links to the page that checks it; what was seen and exactly when is in its title. One line under the page's title says how many there are. */
function seal(handle: string, m: ProcessMarks[string] | undefined, hasFile: boolean, hasWhy: boolean): string {
  if (!m) return '';
  const tick = (r: Receipt, what: string) => { const says = `Verified by Ghast: this exact ${what} was in @${handle}’s account by ${utc(r.at)}. It does not say who made it.`; return `<a class="tick" href="${verifyPath(r.hash)}" title="${esc(says)}" aria-label="${esc(says)}">${TICK}</a>`; };
  return [m.picture ? tick(m.picture, 'picture') : '', m.why ? tick(m.why, whatWord({ file: hasFile, why: hasWhy })) : ''].join('');
}

const KIND: Record<TrailStep['kind'], string> = { capture: 'Captured', why: 'Kept with a reason', decision: 'Decided', opened: 'Direction opened', merged: 'Chosen', abandoned: 'Dead end' };
const STATE: Record<string, string> = { open: 'Open', merged: 'Chosen', abandoned: 'Dead end' };

const CSS = `
.pp-facts{grid-template-columns:repeat(3,minmax(0,1fr))}
.pp-h2{margin:clamp(52px,7vw,92px) 0 clamp(18px,2.4vw,28px);font:650 clamp(24px,2.6vw,34px)/1.1 var(--display);letter-spacing:-.035em}
.pp-h2 small{display:block;margin-top:10px;font:400 15px/1.45 var(--sans);letter-spacing:0;color:var(--ink2);max-width:40em}
.dirs{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:0 28px}
.dir{display:grid;align-content:start;gap:10px;padding:18px 0 22px;border-top:1px solid var(--line)}
.dir b{font:650 20px/1.15 var(--display);letter-spacing:-.025em;overflow-wrap:anywhere}.dir.abandoned b{text-decoration:line-through;text-decoration-thickness:1px;text-decoration-color:var(--ink3)}
.dir i{font-size:19px;line-height:1.35;color:var(--ink);overflow-wrap:anywhere}.dir small{font:400 12px/1.4 var(--sans);letter-spacing:0;text-transform:none;color:var(--ink3)}
.dir small b{font-weight:500;color:var(--ink2)}
.trail{position:relative;display:grid;gap:0;margin:0;padding:0 0 0 clamp(26px,3vw,40px);list-style:none}
.trail:before{content:"";position:absolute;left:clamp(8px,1vw,13px);top:10px;bottom:10px;width:2px;background:var(--line)}
.st{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 22px;padding:20px 0;border-bottom:1px solid var(--line)}
/* Three marks on the line: a hollow ring for a capture, a filled ink dot for a direction, a filled green dot for a decision. */
.st:before{content:"";position:absolute;left:calc(-1 * clamp(26px,3vw,40px) + clamp(3px,.6vw,7px));top:27px;width:12px;height:12px;border-radius:50%;background:var(--paper);box-shadow:inset 0 0 0 2px var(--ink3)}
.st.opened:before,.st.merged:before,.st.abandoned:before{background:var(--ink)}.st.decision:before{background:var(--g-deep)}
.st .meta{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 12px;font:400 12px/1.4 var(--sans);letter-spacing:0;text-transform:none;color:var(--ink3)}
.st .meta b{font-weight:500;color:var(--ink2)}.st .meta .on{color:var(--ink2)}.st .meta .flag{color:var(--ink2)}
.tick{display:inline-grid;place-items:center;width:18px;height:18px;margin:-3px -3px -3px 0;border-radius:50%;color:var(--g-deep)}@media(hover:hover) and (pointer:fine){.tick:hover{background:var(--pill)}}.tick:focus-visible{outline:2px solid var(--g-deep);outline-offset:1px}
.vline{margin-top:12px;font-size:14px;color:var(--ink2)}.vline a{text-decoration:underline;text-underline-offset:3px}.vline .tick{vertical-align:-3px;margin-right:4px}
.st h3{font:600 clamp(18px,1.6vw,21px)/1.2 var(--display);letter-spacing:-.02em;overflow-wrap:anywhere}.st.abandoned h3{text-decoration:line-through;text-decoration-thickness:1px;text-decoration-color:var(--ink3)}
.st .w{margin-top:6px;font-size:clamp(18px,1.7vw,21px);line-height:1.35;overflow-wrap:anywhere;text-wrap:pretty;display:block}.st .alt{margin-top:6px;font-size:13.5px;color:var(--ink2)}.st .none{margin-top:6px;font-size:13.5px;color:var(--ink3)}
.st .shot{grid-row:2/span 3;grid-column:2;width:clamp(96px,14vw,200px);align-self:start}.st .shot img{width:100%;height:auto;box-shadow:0 0 0 1px var(--line)}
.st.shipped .shot{width:clamp(140px,24vw,340px)}
.unseen{margin-top:10px;font:400 12.5px/1.4 var(--sans);color:var(--ink3)}
.carry{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}
.carry>div{display:grid;align-content:start;gap:10px;padding:18px 0;border-top:1px solid var(--line)}.carry b{font:600 16px/1.2 var(--display)}.carry p{font-size:14px;color:var(--ink2)}
.carry code,.code{display:block;padding:12px;border-radius:var(--r);background:var(--paper);box-shadow:0 0 0 1px var(--line);font:400 12px/1.5 var(--mono);color:var(--ink2);white-space:pre-wrap;overflow-wrap:anywhere;user-select:all}
.carry img{max-width:100%;height:auto}
.work .chans{margin-top:0}
.honest{margin-top:clamp(40px,5vw,64px);padding:22px;border-radius:10px;background:var(--raised);font-size:14.5px;color:var(--ink2);max-width:52em}.honest b{color:var(--ink);font-weight:500}.honest a{text-decoration:underline;text-underline-offset:3px}
@media(max-width:620px){.pp-facts{grid-template-columns:1fr 1fr}.st{grid-template-columns:1fr}.st .shot{grid-row:auto;grid-column:1;width:min(100%,260px)}}
`;

function step(handle: string, s: TrailStep, m: ProcessMarks[string] | undefined, owned: boolean): string {
  const flags = [s.first ? '<span class="flag">First capture</span>' : '', s.shipped ? '<span class="flag">Shipped</span>' : '', s.pivot ? '<span class="flag">Turning point</span>' : ''].join('');
  const ticks = s.kind === 'opened' ? '' : seal(handle, m, !!s.file, !!whyText(s.why));
  const meta = `<p class="meta"><b>${esc(day(s.at))}</b>${ticks}<span>${esc(KIND[s.kind])}</span>${s.direction && s.kind !== 'opened' ? `<span class="on">on ${esc(s.direction.name)}</span>` : ''}${flags}</p>`;
  const words = s.why ? `<i class="w">${esc(s.why)}</i>` : s.kind === 'merged' || s.kind === 'abandoned' ? '<p class="none">No reason written.</p>' : '';
  const shot = s.file ? `<span class="shot"><img src="/files/${esc(s.file)}" alt="${esc(s.title)}"${s.w && s.h ? ` width="${s.w}" height="${s.h}"` : ''} loading="lazy" decoding="async"></span>` : '';
  const marks = s.kind === 'opened' || m ? '' : owned ? '<p class="unseen">Not attested: the service has no line for this exact picture and why.</p>' : '';
  return `<li class="st ${s.kind}${s.shipped ? ' shipped' : ''}"${s.block ? ` id="b-${esc(s.block)}"` : ''}>${meta}<div><h3>${esc(s.title || 'Untitled')}</h3>${words}${s.alternatives ? `<p class="alt">Also on the table: ${esc(s.alternatives)}</p>` : ''}${marks}</div>${shot}</li>`;
}

/** A project's process page: its cover, the plain facts, its directions, the trail with a mark on every step that has one, and how to carry it elsewhere. */
export function processPage(s: Site, p: Process): string {
  const r = p.room, t = p.trail, path = processPath(r), abs = s.origin + path, verified = Object.keys(p.marks).length;
  const shipped = t.shipped ? t.steps.find(x => x.block === t.shipped!.id) : undefined;
  const fact = (k: string, v: string) => `<div><span class="label">${k}</span><b>${v}</b></div>`;
  const facts = [fact('First capture', esc(day(t.first ?? '')) || '—'), fact('Shipped', shipped ? esc(day(shipped.at)) : '—'),
    fact('Directions', t.counts.directions ? `${t.counts.directions} <small>${t.counts.chosen} chosen · ${t.counts.abandoned} let go</small>` : 'One line')];
  const marked = t.steps.filter(x => x.kind !== 'opened').length;
  const vline = p.key ? `<p class="vline"><span class="tick">${TICK}</span>${verified} of ${count(marked, 'step')} verified by Ghast · <a href="#how">how to check</a></p>`
    : '<p class="vline">Not on this service: it signs nothing, so no step here carries a mark.</p>';
  const dirs = t.directions.length ? `<h2 class="pp-h2">Directions tried<small>Each one the designer opened, and why they chose it or let it go, in their own words.</small></h2><div class="dirs">${t.directions.map(d =>
    `<div class="dir ${d.state}"><b>${esc(d.name)}</b>${d.reason ? `<i>${esc(d.reason)}</i>` : d.state === 'open' ? '' : '<p class="none">No reason written.</p>'}<small><b>${STATE[d.state]}</b> · ${esc(day(d.at))}${d.closedAt ? ` to ${esc(day(d.closedAt))}` : ''} · ${count(d.blocks, 'block')}</small></div>`).join('')}</div>` : '';
  const badge = `${s.origin}${path}/badge.svg`;
  const carry = `<h2 class="pp-h2">Carry it elsewhere<small>For a portfolio or a CV. Each opens this page, where every mark can be checked.</small></h2><div class="carry">
<div><b>A link</b><p>Unfurls as a card wherever a link is pasted.</p><code>${esc(abs)}</code></div>
<div><b>A badge</b><p><img src="${esc(path)}/badge.svg" alt="Process verified by Ghast" height="24"></p><code>${esc(`[![Process verified by Ghast](${badge})](${abs})`)}</code></div>
<div><b>A card to embed</b><p>A small frame with the trail and its marks. It runs no scripts.</p><code>${esc(`<iframe src="${abs}/embed" width="420" height="300" style="border:0;border-radius:10px" title="${r.title}, its process on Ghast" loading="lazy"></iframe>`)}</code></div></div>`;
  const honest = `<aside class="honest" id="how"><b>What a mark proves.</b> Each mark is a line the Ghast service signed when it first saw that exact picture and why in @${esc(r.handle)}’s account. It proves they existed there by that time, and that nothing in them has changed since. It does not prove who made them, or that they were made at that moment. Directions opened carry no mark: they are the designer’s record. <a href="/verify">How to check a mark yourself</a>.${p.key?.dev ? ' This service signs with a development key: its marks mean nothing outside it.' : ''}</aside>`;
  return page(s, {
    title: `${r.title}: the process · ${r.name}`, desc: `How ${r.title} was made: ${count(t.counts.blocks, 'step')}, ${count(t.counts.directions, 'direction')} tried${p.key ? `, ${verified} verified by Ghast` : ''}. Kept by ${r.name} as the work happened.`,
    path, type: 'article', image: { src: `${path}/og.png`, w: 1200, h: 630, alt: `${r.title}, its process by ${r.name}${p.key ? ', verified by Ghast' : ''}` }, open: `person/${r.handle}`, css: CSS,
    foot: `<li><a href="/verify">Check a mark</a></li><li><a href="/report${roomPath(r)}" rel="nofollow">Report this project</a></li>`,
  }, `<div class="top">${hero(r, `<span class="by"><a href="/${enc(r.handle)}">${esc(r.name)}</a> · the process</span><h1>${esc(r.title)}</h1>`, r.covers)}${vline}${r.note ? `<p class="words">${esc(r.note)}</p>` : ''}
<div class="facts pp-facts">${facts.join('')}</div></div>
${dirs}
<h2 class="pp-h2">The trail<small>Everything kept, in the order it was made, from the first capture to what shipped. Words in italics are the designer’s own.</small></h2>
${t.steps.length ? `<ol class="trail">${t.steps.map(x => step(r.handle, x, x.block ? p.marks[x.block] : undefined, !!p.key)).join('\n')}</ol>` : empty('Nothing on this trail yet.')}
${honest}
${carry}`);
}

/** The card a portfolio embeds: the cover, the title, the plain counts, a strip of the trail with its marks, and a way to the page. No scripts, and it may be framed anywhere. */
export function embedPage(s: Site, p: Process): string {
  const r = p.room, t = p.trail, path = processPath(r), verified = Object.keys(p.marks).length, c = coverFor(r);
  const dots = t.steps.slice(-40).map(x => `<i class="${x.kind}${x.block && p.marks[x.block] ? ' v' : ''}${x.shipped ? ' s' : ''}" title="${esc(`${day(x.at)} · ${KIND[x.kind]}: ${x.title}`)}"></i>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(r.title)}: the process · Ghast</title><style>
:root{color-scheme:light dark;--paper:#fbfbf9;--card:#fff;--ink:#121212;--ink2:color-mix(in srgb,var(--ink) 70%,transparent);--ink3:color-mix(in srgb,var(--ink) 50%,transparent);--g:#0c7a57;--bad:#c8442f;--line:color-mix(in srgb,var(--ink) 12%,transparent)}
@media(prefers-color-scheme:dark){:root{--paper:#0f0f0e;--card:#181817;--ink:#ededea;--g:#34c58a;--bad:#ff7b72}}
*{box-sizing:border-box;margin:0;padding:0}body{background:transparent;color:var(--ink);font:400 14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:inherit;text-decoration:none}.card{display:grid;grid-template-rows:auto 1fr;min-height:100vh;border-radius:10px;overflow:hidden;background:var(--card);box-shadow:0 0 0 1px var(--line)}
.top{padding:18px 18px 16px;color:var(--on)}.top small{display:block;font:500 12px/1.2 system-ui,sans-serif;opacity:.86}.top b{display:block;margin-top:6px;font:600 22px/1.12 system-ui,sans-serif;letter-spacing:-.03em;overflow-wrap:anywhere}
.body{display:grid;align-content:space-between;gap:12px;padding:14px 18px 16px}.n{display:flex;flex-wrap:wrap;gap:4px 14px;font:400 12px/1.3 ui-monospace,Menlo,monospace;color:var(--ink2)}
.dots{display:flex;flex-wrap:wrap;gap:5px}.dots i{width:10px;height:10px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--ink3)}.dots i.v{background:var(--g);box-shadow:none}.dots i.abandoned{border-radius:0;transform:rotate(45deg) scale(.85)}.dots i.abandoned.v{background:var(--bad)}.dots i.s{outline:2px solid #ffe270;outline-offset:1px}
.foot{display:flex;justify-content:space-between;align-items:center;gap:10px}.seal{display:inline-flex;align-items:center;gap:6px;color:var(--g);font:600 12.5px/1 system-ui,sans-serif}.go{font:500 13px/1 system-ui,sans-serif;padding:8px 12px;border-radius:999px;background:var(--ink);color:var(--paper)}
</style></head><body><a class="card" href="${esc(s.origin + path)}" target="_blank" rel="noopener"><div class="top" style="${esc(`background:${c.css};--on:${c.ink}`)}"><small>${esc(r.name)} · @${esc(r.handle)}</small><b>${esc(cut(r.title, 70))}</b></div>
<div class="body"><p class="n"><span>${count(t.counts.blocks, 'step')}</span><span>${count(t.counts.directions, 'direction')} tried</span>${t.first ? `<span>since ${esc(day(t.first))}</span>` : ''}</p><div class="dots" aria-label="The trail">${dots}</div>
<div class="foot"><span class="seal">${SEAL.replace('var(--seal-ink,#fff)', '#fff')} ${p.key ? `${verified} verified by Ghast` : 'Kept with Ghast'}</span><span class="go">See the process</span></div></div></a></body></html>`;
}

/** The badge: two halves, like the ones on a README. Plain SVG with system type, nothing loaded from anywhere. */
export function badgeSVG(p: Process): string {
  const left = 'Ghast process', right = p.key ? `${Object.keys(p.marks).length} verified · ${count(p.trail.counts.directions, 'direction')}` : count(p.trail.counts.blocks, 'step');
  const w = (t: string) => Math.round(t.length * 6.6 + 20), lw = w(left) + 16, rw = w(right), all = lw + rw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${all}" height="24" viewBox="0 0 ${all} 24" role="img" aria-label="${esc(`${left}: ${right}`)}"><title>${esc(`${left}: ${right}, ${p.room.title} by @${p.room.handle}`)}</title>
<clipPath id="r"><rect width="${all}" height="24" rx="12"/></clipPath><g clip-path="url(#r)"><rect width="${lw}" height="24" fill="#16171b"/><rect x="${lw}" width="${rw}" height="24" fill="#0c7a57"/></g>
<g transform="translate(8 5) scale(.13)" fill="#fcfbf9"><path fill-rule="evenodd" d="M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2ZM46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z"/></g>
<g font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif" font-size="11.5" font-weight="600" fill="#fcfbf9"><text x="${26}" y="16">${esc(left)}</text><text x="${lw + 10}" y="16">${esc(right)}</text></g></svg>`;
}

const VCSS = `
.vbig{display:flex;align-items:center;gap:14px;margin-top:8px;font:700 clamp(30px,4vw,52px)/1 var(--display);letter-spacing:-.045em}.vbig.ok{color:var(--g-deep)}.vbig.bad{color:var(--bad)}
.vclaim{margin-top:16px;max-width:40em;font-size:clamp(16px,1.5vw,19px);line-height:1.45;color:var(--ink)}
.vgrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(20px,3vw,44px);margin-top:clamp(30px,4vw,52px)}
.checks{display:grid;gap:8px;margin:0;padding:0;list-style:none}.checks li{display:flex;gap:10px;align-items:baseline;padding:10px 0;border-bottom:1px solid var(--line);font-size:14.5px}
.checks b{flex:none;font:500 12px/1 var(--sans);letter-spacing:0;text-transform:none;padding:4px 7px;border-radius:999px}.checks .p b{background:color-mix(in srgb,var(--g-deep) 15%,transparent);color:var(--g-deep)}.checks .f b{background:color-mix(in srgb,var(--bad) 15%,transparent);color:var(--bad)}
.vshot img{max-width:100%;height:auto;box-shadow:0 0 0 1px var(--line)}.vshot i{display:block;margin-top:14px;font-size:20px;line-height:1.35}.vshot p{margin-top:10px;font-size:14px;color:var(--ink2)}.vshot a{text-decoration:underline;text-underline-offset:3px}
.vh{margin:clamp(40px,5vw,64px) 0 14px;font:650 22px/1.2 var(--display);letter-spacing:-.03em}.steps{display:grid;gap:10px;max-width:46em;padding-left:22px;color:var(--ink2);font-size:15px}.steps code{font:400 13px/1.4 var(--mono);color:var(--ink)}
.code{display:block;padding:12px 14px;border-radius:var(--r);background:var(--raised);box-shadow:0 0 0 1px var(--line);font:400 12.5px/1.55 var(--mono);color:var(--ink2);white-space:pre-wrap;overflow-wrap:anywhere;user-select:all}
.vform{display:flex;gap:8px;max-width:640px;margin-top:22px}.vform input{flex:1;font-family:var(--mono);font-size:14px}.vform .pill{height:46px}
@media(max-width:820px){.vgrid{grid-template-columns:1fr}.vform{flex-direction:column}}
`;

export interface VerifyView {
  receipt: Receipt; content: { block: string; file: string; why: string };
  page: { handle: string; slug: string; title: string; name: string; blockTitle: string };
  checks: Check[]; ok: boolean;
}
/** /verify: how a mark is checked, by hand or with the script; and with a line, that line checked here, step by step, with what it shows. */
export function verifyPage(s: Site, key: { id: string; key: string; dev: boolean } | null, v: VerifyView | null, asked = ''): string {
  const how = `<h2 class="vh">Check it yourself</h2>
<p class="plain">This page ran the checks on the Ghast service. To check without trusting the service, use the public key and the steps below, or the script, which does them and nothing else (Node 20 or later, no packages).</p>
<ol class="steps">
<li>Hash the picture’s bytes with SHA-256. Its file is named by that hash.</li>
<li>Make the content text, four lines joined by a newline: <code>ghast-content/1</code>, <code>block &lt;id&gt;</code>, <code>file &lt;picture hash, or nothing&gt;</code>, <code>why &lt;the why, line endings as \\n, trimmed&gt;</code>. Its SHA-256 must be the line’s <code>content</code>.</li>
<li>Make the statement, eight lines: <code>ghast-attest/1</code>, then <code>key</code>, <code>account</code>, <code>handle</code>, <code>block</code>, <code>content</code>, <code>at</code> and <code>prev</code>, each with its value after one space. Its SHA-256 must be the line’s <code>hash</code>.</li>
<li>Check the line’s <code>sig</code> (base64url) is an Ed25519 signature of the statement by the key published at <a href="/.well-known/ghast-key">/.well-known/ghast-key</a>${key ? ` (id <code>${esc(key.id)}</code>)` : ''}.</li>
<li>A whole log, which only its account can read, also chains: each line’s <code>prev</code> is the hash of the line before, and the first one’s is 64 zeros.</li>
</ol>
<p class="code" style="margin-top:18px;max-width:46em">curl -O ${esc(s.origin)}/verify/ghast-verify.mjs\nnode ghast-verify.mjs ${esc(s.origin)}/verify/${v ? esc(v.receipt.hash) : '&lt;line hash&gt;'}${key ? ` --key ${esc(key.key)}` : ''}</p>
<h2 class="vh">What a mark proves, and what it does not</h2>
<p class="plain">It proves that this exact picture and why were in this account on this Ghast service by the time on the line, and that not a byte of them has changed since. It does not prove who made the picture or wrote the why, that the work is original, or that it was made at that moment: only that it existed by then. The service holds a key and could lie about the time it writes; what it cannot do is change a line after it signed it.${key?.dev ? ' <b>This service signs with a development key. Its marks mean nothing outside it.</b>' : ''}</p>
<form class="vform" method="get" action="/verify"><input name="line" aria-label="The line’s hash" placeholder="A line’s hash: 64 hex characters" value="${esc(asked)}" pattern="[a-f0-9]{64}" required><button class="pill ink">Check</button></form>`;
  if (!v) return page(s, { title: 'Check a mark · Ghast', desc: 'How anyone checks a “verified by Ghast” mark, without taking Ghast’s word for it.', path: '/verify', css: VCSS },
    `<div class="top"><span class="label">Verified by Ghast</span><h1>Check a mark</h1><p class="plain">${asked ? 'There is no public line with that hash. A line is shown only when its picture and why are on a page someone made public with its process.' : 'Every mark on a Ghast process page links to its line. Open one, or put its hash below.'}</p></div>${key ? '' : '<p class="plain">This service has no signing key, so it makes no marks.</p>'}${how}`);
  const r = v.receipt, c = v.content, back = `${processPath(v.page)}#b-${enc(c.block)}`, what = whatWord({ file: !!c.file, why: !!whyText(c.why) });
  return page(s, { title: `${v.ok ? 'Verified' : 'Does not verify'}: ${v.page.blockTitle || 'a block'} · Ghast`, desc: `Ghast saw this exact ${what} in @${r.handle}’s account by ${utc(r.at)}.`, path: verifyPath(r.hash), css: VCSS, type: 'article',
    ...(c.file ? { image: { src: `/files/${c.file}`, alt: v.page.blockTitle || v.page.title } } : {}) },
    `<div class="top"><span class="label">Verified by Ghast · line ${esc(r.hash.slice(0, 12))}</span><p class="vbig ${v.ok ? 'ok' : 'bad'}">${v.ok ? `${SEAL.replace('class="seal-i" width="14" height="14"', 'width="44" height="44"').replace('var(--seal-ink,#fff)', 'var(--paper)')} Verified` : 'Does not verify'}</p>
<p class="vclaim">${v.ok ? `Ghast saw this exact ${esc(what)} in <a href="/${enc(r.handle)}">@${esc(r.handle)}</a>’s account by <b>${esc(utc(r.at))}</b>. It does not say who made ${c.file ? 'it' : 'them'}.` : 'At least one check failed. Do not rely on this mark.'}</p></div>
<div class="vgrid"><div><ul class="checks">${v.checks.map(k => `<li class="${k.ok ? 'p' : 'f'}"><b>${k.ok ? 'pass' : 'fail'}</b><span>${esc(k.says)}</span></li>`).join('')}</ul>
<h2 class="vh">The line</h2><p class="code">${esc(`${r.key ? '' : ''}${receiptOut(r).statement}\nhash ${r.hash}\nsig ${r.sig}`)}</p><p class="plain" style="margin-top:10px"><a href="/api/attest/${esc(r.hash)}">As JSON</a></p></div>
<div class="vshot">${c.file ? `<a href="/files/${esc(c.file)}"><img src="/files/${esc(c.file)}" alt="${esc(v.page.blockTitle)}"></a>` : ''}${whyText(c.why) ? `<i>${esc(whyText(c.why))}</i>` : ''}<p>${esc(v.page.blockTitle || 'Untitled')}, in <a href="${back}">${esc(v.page.title)}</a> by ${esc(v.page.name)}.</p></div></div>
${how}`);
}

/** The Work section of a person's page: the projects whose process they chose to show, each a cover card with its trail in figures. */
export function workSection(handle: string, work: WorkItem[]): string {
  if (!work.length) return '';
  return `<section class="work" aria-label="Work"><h2 class="pp-h2" style="margin-top:clamp(40px,5vw,64px)">Work<small>Projects shown with their process: the directions tried and why, each picture and why with a mark anyone can check.</small></h2><div class="chans">${work.map(w => {
    const r = { handle, slug: w.slug };
    return `<a class="cover-card" href="${processPath(r)}"><span class="art n${Math.min(4, w.covers.length)}" ${coverAttr(coverFor(r))} aria-hidden="true">${w.covers.slice(0, 4).map((f, i) => `<img class="p${i}" src="/files/${esc(f)}" alt="" loading="lazy" decoding="async">`).join('')}</span><span class="body"><b>${esc(w.title)}</b><span>${count(w.counts.blocks, 'step')} · ${count(w.counts.directions, 'direction')} · ${w.verified} verified</span><span>${w.first ? esc(day(w.first)) : ''}${w.shipped ? ` to ${esc(day(w.shipped.at))}` : ''}</span></span></a>`;
  }).join('\n')}</div></section>`;
}
export const WORK_CSS = CSS;
