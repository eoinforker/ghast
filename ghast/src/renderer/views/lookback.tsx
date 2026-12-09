import { useEffect, useMemo, useRef, useState } from 'react';
import { Question, questionsFor } from '../../core/questions';
import { Ago, agoToday, wroteWhy } from '../../core/rewards';
import { Entry, displayTitle, hasWhy, isAutomatic, own } from '../../core/types';
import { call, fmtDay, media } from '../api';
import { Empty, Ghost, Icon, I, press } from '../parts';
import { fromWork, useCover, workStyle } from '../cover';

const SKIP_KEY = 'ghast.skipped';
const loadSkipped = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(SKIP_KEY) ?? '[]')); } catch { return new Set(); } };
const AGO_KEY = 'ghast.ago';
const agoAway = (): string[] => { try { const v = JSON.parse(localStorage.getItem(AGO_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/**
 * A year ago today (a month ago, while the archive is young): what was kept that day, with the why if there was one.
 * It is only ever here, at the head of the look-back, for whoever comes to look. It is never a notification, it is
 * not counted in the dock, and once put away it stays away.
 */
function AgoCard({ ago, onOpen, onAway }: { ago: Ago; onOpen: (id: string) => void; onAway: () => void }) {
  const lead = ago.entries[0], why = wroteWhy(lead) ? (lead.rationale.trim() || lead.body.trim()) : '';
  return (
    <aside className="ago" aria-label={ago.label}>
      <div className="ago-pics">{ago.entries.slice(0, 3).map(e => (
        <figure key={e.id} {...press(() => onOpen(e.id), `Open ${displayTitle(e)}`)}>{e.imageFile ? <img src={media(e.imageFile)} alt="" /> : <div className="q-words">{(e.body || e.prompt || displayTitle(e)).slice(0, 120)}</div>}</figure>
      ))}</div>
      <div className="ago-say">
        <span className="f-label">{ago.label} · {new Date(ago.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
        <b>{displayTitle(lead)}{ago.entries.length > 1 ? `, and ${ago.entries.length - 1} more` : ''}</b>
        {why && <em>{why}</em>}
        <button className="link" onClick={() => onOpen(lead.id)}>Open it · {lead.project}</button>
      </div>
      <button className="icon" onClick={onAway} aria-label="Put this away" title="Put this away"><Icon d={I.close} size={12} /></button>
    </aside>
  );
}

import { Mascot } from '../ghost';

/**
 * The look-back. Ghast asks about specific moments; the designer answers
 * in a line or two. Includes an optional keyboard-first "Add a why" stage
 * for captures waiting for a why. Ghast only asks: every answer is saved as yours.
 */
export function LookBack(props: { entries: Entry[]; all?: Entry[]; projects?: string[]; example?: boolean; onOpen: (id: string) => void; toast: (t: string) => void; onBack?: () => void }) {
  // Only the person's own work is looked back on. In a project that came with Ghast there is nothing of theirs to ask about.
  const mine = useMemo(() => own(props.entries), [props.entries]);
  if (props.example && !mine.length) return <Empty plain title="Nothing to look back on here"><p className="quiet">This is an example project. The look-back asks about work that is yours, in a project of your own.</p></Empty>;
  return <Asking entries={mine} all={props.all ?? props.entries} projects={props.projects ?? []} onOpen={props.onOpen} toast={props.toast} onBack={props.onBack} />;
}

function Asking({ entries, all, projects, onOpen, toast, onBack }: { entries: Entry[]; all: Entry[]; projects: string[]; onOpen: (id: string) => void; toast: (t: string) => void; onBack?: () => void }) {
  // Looked for across everything the person has kept, not only this project: the day is the whole archive's.
  const [away, setAway] = useState(agoAway);
  const found = useMemo(() => agoToday(all), [all]), ago = found && !away.includes(found.id) ? found : null;
  const putAway = () => { if (!found) return; const next = [...away, found.id].slice(-60); localStorage.setItem(AGO_KEY, JSON.stringify(next)); setAway(next); };
  const [scope, setScope] = useState<'week' | 'all' | 'whys'>('week');
  const [skipped, setSkipped] = useState(loadSkipped);
  const [skippedWhys, setSkippedWhys] = useState<Set<string>>(() => new Set());
  const [text, setText] = useState('');
  const [done, setDone] = useState(0);
  const [smiling, setSmiling] = useState(false);
  // What was answered this sitting, for the keepsake at the end: the blocks, and the words.
  const [said, setSaid] = useState<{ ids: string[]; text: string }[]>([]);
  const box = useRef<HTMLTextAreaElement>(null);

  const waiting = useMemo(() => entries.filter(e => !hasWhy(e) && !isAutomatic(e) && !skippedWhys.has(e.id)), [entries, skippedWhys]);
  const since = scope === 'week' ? latest(entries) - 7 * 86400_000 : undefined;
  const questions = useMemo(() => questionsFor(entries, { since, skipped, limit: 30 }), [entries, scope, skipped]);
  const q: Question | undefined = questions[0];
  const curWhy: Entry | undefined = waiting[0];
  const byID = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);
  useEffect(() => { setText(''); box.current?.focus(); }, [scope === 'whys' ? curWhy?.id : q?.id, scope]);

  const pulseSmile = () => { setSmiling(true); window.setTimeout(() => setSmiling(false), 1200); };
  const week = entries.filter(e => !since || Date.parse(e.createdAt) >= since);
  const stats = { n: week.length, hand: week.filter(e => !isAutomatic(e)).length, why: week.filter(hasWhy).length };

  const skip = () => {
    if (!q) return;
    const next = new Set(skipped); next.add(q.id);
    localStorage.setItem(SKIP_KEY, JSON.stringify([...next].slice(-500)));
    setSkipped(next);
  };
  const save = async () => {
    if (!q || !text.trim()) return;
    await call('answer', q, text);
    setDone(d => d + 1); setSaid(l => [...l, { ids: q.entryIDs, text: text.trim() }]);
    pulseSmile();
    toast('Saved in your words');
    // A saved answer removes the question on its own; a note answer needs marking.
    if (q.save.to === 'note') skip();
  };
  const saveWhyItem = async () => {
    if (!curWhy || !text.trim()) return;
    const line = text.trim();
    await call('keepWhy', curWhy.id, line);
    setDone(d => d + 1); setSaid(l => [...l, { ids: [curWhy.id], text: line }]);
    pulseSmile();
    toast('Why kept');
  };
  const skipWhyItem = () => {
    if (!curWhy) return;
    setSkippedWhys(s => { const n = new Set(s); n.add(curWhy.id); return n; });
  };

  return (
    <div className="lookback">
      {ago && <AgoCard ago={ago} onOpen={onOpen} onAway={putAway} />}
      <header>
        <div className="seg">
          <button className={scope === 'week' ? 'on' : ''} onClick={() => setScope('week')}>The last week</button>
          <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>Whole project</button>
          <button className={scope === 'whys' ? 'on' : ''} onClick={() => setScope('whys')}>Add a why{waiting.length ? ` (${waiting.length})` : ''}</button>
        </div>
        {/* What the stretch holds, while there are questions; once caught up, the keepsake says it without numbers. */}
        {scope !== 'whys' && q && <p className="lb-stats">{stats.n} moments · {stats.hand} by you · {stats.why} with a why</p>}
        {scope === 'whys' && curWhy && <p className="lb-stats">{waiting.length} waiting for a why</p>}
      </header>

      {scope === 'whys' ? (
        !curWhy ? (
          done > 0 ? (
            <Keepsake entries={entries} said={said} byID={byID} toast={toast} onBack={onBack} />
          ) : (
            <Empty title="All caught up"><p className="quiet">Every capture here already has a why.</p></Empty>
          )
        ) : (
          <article className="why-stage" key={curWhy.id}>
            <div className="ws-pic" {...press(() => onOpen(curWhy.id), `Open ${displayTitle(curWhy)}`)}>
              {curWhy.imageFile ? <img src={media(curWhy.imageFile)} alt={displayTitle(curWhy)} />
                : <div className="q-words">{(curWhy.body || curWhy.prompt || curWhy.link || displayTitle(curWhy)).slice(0, 320)}</div>}
            </div>
            <div className="ws-meta">
              <b>{displayTitle(curWhy)}</b>
              <span>{fmtDay(curWhy.createdAt)} · {curWhy.project}</span>
            </div>
            <div className="ws-input">
              <Mascot size={36} smile={smiling} />
              <textarea ref={box} value={text} rows={2} aria-label="Why did you keep this?" placeholder="Why did you keep this?"
                onChange={e => setText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) saveWhyItem(); }
                  else if (e.key === 'ArrowRight' && !text) { e.preventDefault(); skipWhyItem(); }
                  else if (e.key === 'Escape' && onBack) { e.preventDefault(); onBack(); }
                }} />
            </div>
            {projects.length > 1 && (
              <div className="saved-chips ws-chips" role="radiogroup" aria-label="Move to project">
                {[curWhy.project, ...projects.filter(p => p !== curWhy.project)].slice(0, 6).map(p => (
                  <button key={p} role="radio" aria-checked={p === curWhy.project} className={p === curWhy.project ? 'on' : ''}
                    onClick={async () => { if (p !== curWhy.project) { await call('move', [curWhy.id], p); toast(`Moved to ${p}`); } }}>{p}</button>
                ))}
              </div>
            )}
            <div className="ws-bar">
              <button className="btn primary" disabled={!text.trim()} onClick={saveWhyItem}>Save &amp; next</button>
              <button className="btn quiet" onClick={skipWhyItem}>Skip</button>
              <button className="btn quiet" onClick={() => onOpen(curWhy.id)}>Open</button>
              <span className="ws-keys">Enter save · → skip · Esc done</span>
            </div>
          </article>
        )
      ) : !q ? (
        done > 0 ? (
          <Keepsake entries={entries} said={said} byID={byID} toast={toast} onBack={onBack} />
        ) : (
          <Empty title={entries.length ? 'Nothing to ask' : 'Nothing here yet'}>
            <p className="quiet">{entries.length ? (scope === 'week' ? 'Nothing from this week needs your words. Try the whole project.' : 'Everything worth explaining already has your words on it.') : 'Questions appear once the project has captures.'}</p>
          </Empty>
        )
      ) : (
        <article className="question" key={q.id}>
          <div className={`q-pics n${q.entryIDs.length}`}>
            {q.entryIDs.map(id => {
              const e = byID.get(id);
              if (!e) return null;
              return (
                <figure key={id} {...press(() => onOpen(id), 'Open this block')}>
                  {e.imageFile ? <img src={media(e.imageFile)} alt="" /> : <div className="q-words">{(e.body || e.prompt || displayTitle(e)).slice(0, 280)}</div>}
                  <figcaption>{fmtDay(e.createdAt)} · {displayTitle(e)}</figcaption>
                </figure>
              );
            })}
          </div>
          <div className="q-ask">
            <div className="q-meta">
              <span className="q-left">Question {done + 1} of {done + questions.length}</span>
              <div className="q-progress"><i style={{ width: `${Math.round((done / (done + questions.length)) * 100)}%` }} /></div>
            </div>
            <h2>{q.text}</h2>
            {q.kind !== 'gap' && q.kind !== 'evolution' && existing(byID.get(q.entryIDs[0])) && <p className="q-have">You wrote: <em>{existing(byID.get(q.entryIDs[0]))}</em></p>}
            <textarea ref={box} value={text} rows={3} placeholder="A line or two, in your words." onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }} />
            <div className="row">
              <button className="btn primary" disabled={!text.trim()} onClick={save}>Save answer</button>
              <button className="btn quiet" onClick={skip}>Skip</button>
              <span className="quiet small">Ghast only asks. It never answers for you.</span>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}

const existing = (e?: Entry) => e?.rationale.trim() || '';
/** The week is counted back from the latest capture, so a project you return to still has one. */
const latest = (entries: Entry[]) => entries.reduce((m, e) => Math.max(m, Date.parse(e.createdAt)), 0) || Date.now();

/**
 * Caught up: a keepsake, not a score. One card in the colour of the project's pictures, the stretch's dates, the
 * pictures that were answered side by side, and the best of what was written, in the person's own italic. No
 * numbers. It can be kept as a picture, drawn exactly as it is shown.
 */
function Keepsake({ entries, said, byID, toast, onBack }: { entries: Entry[]; said: { ids: string[]; text: string }[]; byID: Map<string, Entry>; toast: (t: string) => void; onBack?: () => void }) {
  const project = entries[0]?.project ?? 'Ghast';
  const answered = [...new Set(said.flatMap(s => s.ids))].map(id => byID.get(id)).filter((e): e is Entry => !!e);
  const files = answered.filter(e => e.imageFile).map(e => e.imageFile!).slice(0, 4);
  const best = said.reduce((a, b) => b.text.length > a.length && b.text.length < 180 ? b.text : a, said[0]?.text ?? '');
  const times = answered.map(e => Date.parse(e.createdAt)).filter(Number.isFinite);
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const span = times.length ? (day(Math.min(...times)) === day(Math.max(...times)) ? day(Math.min(...times)) : `${day(Math.min(...times))} – ${day(Math.max(...times))}`) : day(Date.now());
  const cover = useCover(project, files);
  const [busy, setBusy] = useState(false);
  const keep = async () => {
    setBusy(true);
    try {
      // The card as it is on the page: the flat colour, the pictures edge to edge in one row, the words in the cover's ink.
      const W = 1080, H = 1440, P = 80, c = new OffscreenCanvas(W, H), ctx = c.getContext('2d')!;
      const css = getComputedStyle(document.documentElement), own = fromWork(cover);
      // The colour only if the pictures gave one; otherwise the quiet mat, with the words in ink.
      const fill = own ? cover.fill : css.getPropertyValue('--card-2').trim() || '#f4f4f1', ink = own ? cover.ink : css.getPropertyValue('--ink').trim() || '#121212';
      ctx.fillStyle = fill; ctx.fillRect(0, 0, W, H);
      const pics = (await Promise.all(files.map(async f => { const b = await call<Uint8Array | null>('readMedia', f); return b ? createImageBitmap(new Blob([b as BlobPart])) : null; }))).filter((p): p is ImageBitmap => !!p);
      const gap = 8, w = pics.length ? (W - P * 2 - gap * (pics.length - 1)) / pics.length : 0, h = pics.length > 2 ? w * 1.25 : w * .75, top = 260;
      pics.forEach((p, i) => {
        const x = P + i * (w + gap), k = Math.max(w / p.width, h / p.height);
        ctx.save(); ctx.beginPath(); ctx.rect(x, top, w, h); ctx.clip(); ctx.drawImage(p, x + (w - p.width * k) / 2, top, p.width * k, p.height * k); ctx.restore();
      });
      const serif = css.getPropertyValue('--serif').trim(), display = css.getPropertyValue('--display').trim(), sans = css.getPropertyValue('--sans').trim();
      ctx.fillStyle = ink; ctx.font = `500 32px ${sans}`; ctx.fillText(span, P, 120);
      ctx.font = `500 84px ${display}`; ctx.fillText(project, P, 210);
      ctx.font = `italic 48px ${serif}`;
      const words = `“${best}”`.split(' '), lines: string[] = []; let line = '';
      for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > W - P * 2 && line) { lines.push(line); line = w; } else line = t; }
      if (line) lines.push(line);
      if (best) lines.slice(0, 5).forEach((l, i) => ctx.fillText(l, P, top + (pics.length ? h + 110 : 60) + i * 62));
      const png = await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer();
      const out = await call<{ path?: string; error?: string } | null>('pageOut', png, 'save', `${project} · ${span}`);
      if (out?.error) toast(out.error); else if (out) toast('Kept as a picture');
    } catch { toast('That picture couldn’t be made.'); }
    setBusy(false);
  };
  return (
    <div className="cheer keepsake-moment">
      <figure className={`keepsake ${fromWork(cover) ? '' : 'mat'}`} style={workStyle(cover)} aria-label={`${project}, ${span}`}>
        <span className="ks-dates">{span}</span>
        <b>{project}</b>
        {files.length > 0 && <span className={`ks-pics n${files.length}`} aria-hidden>{files.map(f => <img key={f} src={media(f)} alt="" draggable={false} />)}</span>}
        {best && <q>{best}</q>}
      </figure>
      <h2>Caught up</h2>
      <p>Every question from this stretch has an answer.</p>
      <div className="row ks-acts">
        <button className="btn primary" disabled={busy} onClick={keep}>{busy ? 'Making it…' : 'Save as picture'}</button>
        {onBack && <button className="btn" onClick={onBack}>Back to the project</button>}
      </div>
    </div>
  );
}
