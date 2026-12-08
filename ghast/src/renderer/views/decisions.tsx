import { useEffect, useMemo, useRef, useState } from 'react';
import { DecisionLog, Direction, LogItem, Side, Step, compareDirections, currentDirection, decisionLog, directionsOf, logMarkdown, onLine } from '../../core/directions';
import { FrameStyle, wrapLines } from '../../core/frame';
import { Entry, ProjectMeta } from '../../core/types';
import { AppState, call, fmtDay, media, onWeb } from '../api';
import { Choose, Empty, Icon, I, Pop, press } from '../parts';
import { selection } from '../selection';
import { Studio } from './studio';
import { ShareToTeam } from './team';

/**
 * Design version control, in the window (rules in core/directions.ts). A why kept with a capture is a commit; a
 * direction is a named branch of the project; choosing one or letting one go is a decision, always with the person's
 * reason. The Decisions page is the project's decision log, the headline of what Ghast keeps: every decision, every
 * direction chosen or abandoned, in order, with the reason in the serif and the work it stands on.
 */

const LABEL: Record<Step['kind'], string> = { why: 'Kept with a reason', decision: 'Decided', opened: 'Direction', merged: 'Chosen', abandoned: 'Dead end' };
const STATE: Record<Direction['state'], string> = { open: 'Open', merged: 'Chosen', abandoned: 'Let go' };

/** Asks main (or the browser's backend) to do something to a direction; says what went wrong, in its words. */
async function act(project: string, op: unknown, toast: (t: string) => void): Promise<{ ok?: boolean; id?: string | null; error?: string }> {
  const r = await call<{ ok?: boolean; id?: string | null; error?: string }>('direction', project, op);
  if (r?.error) toast(r.error);
  return r ?? { error: 'Nothing happened.' };
}

/**
 * The end of the line under a project's head: the direction work goes on, said only when there is one, and one quiet
 * menu for what can be done from here (connect a source, try a direction, the decisions). Facts stay a row of words;
 * actions don't crowd it.
 */
export function DirectionBar({ meta, entries, onDecisions, toast, onSources }: { meta: ProjectMeta; entries: Entry[]; onDecisions: () => void; toast: (t: string) => void; onSources?: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const cur = currentDirection(meta);
  const live = directionsOf(meta).filter(d => d.state === 'open');
  const n = cur ? onLine(entries, meta.name, cur.id).filter(e => !e.closes).length : 0;
  const start = async () => { const r = await act(meta.name, { act: 'open', name }, toast); if (r.ok) { setName(''); setOpen(false); toast(`New captures go on ${name.trim()}`); } };
  return (
    <div className={`dir-bar ${cur ? 'on' : ''}`}>
      {cur ? <span className="dir-now">On <b>{cur.name}</b><em>{n} kept on it</em></span>
        : live.length ? <span className="dir-now">On the project’s own line<em>{live.length} direction{live.length === 1 ? '' : 's'} open</em></span> : null}
      <button className="round deck-more" aria-label="More for this project" title="More for this project" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={I.more} size={16} /></button>
      {open && (
        <Pop className="dir-pop" label="More for this project" onClose={() => setOpen(false)}>
          {onSources && <><button className="pop-row" onClick={() => { setOpen(false); onSources(); }}><Icon d={I.plus} size={14} /><span>Connect a source</span><em>git, a folder, Figma</em></button><hr /></>}
          <label className="f-label">Work goes on</label>
          <button className={`pop-row ${!cur ? 'on' : ''}`} onClick={async () => { await act(meta.name, { act: 'switch', id: null }, toast); setOpen(false); }}><span>The project’s own line</span></button>
          {live.map(d => <button key={d.id} className={`pop-row ${cur?.id === d.id ? 'on' : ''}`} onClick={async () => { await act(meta.name, { act: 'switch', id: d.id }, toast); setOpen(false); }}><span>{d.name}</span><em>{onLine(entries, meta.name, d.id).length}</em></button>)}
          <form className="dir-new" onSubmit={e => { e.preventDefault(); if (name.trim()) start(); }}>
            <input value={name} maxLength={60} placeholder="Try a direction: name it" aria-label="Name a new direction" onChange={e => setName(e.target.value)} />
            <button className="btn" disabled={!name.trim()}>Open</button>
          </form>
          <p className="quiet small">A direction is a branch of the project, like “dark onboarding”. What is kept goes on it, until it is chosen or let go, with a reason.</p>
          {directionsOf(meta).length > 0 && <><hr /><button className="pop-row" onClick={() => { setOpen(false); onDecisions(); }}><span>Decisions</span></button></>}
        </Pop>
      )}
    </div>
  );
}

/** Several blocks kept together with one why: one commit. Lives in the selection's bar. */
export function CommitButton({ ids, toast }: { ids: string[]; toast: (t: string) => void }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const keep = async () => {
    const r = await call<{ ok?: boolean; n?: number; error?: string }>('commit', ids, why);
    if (r?.error) { toast(r.error); return; }
    toast(`${r?.n ?? ids.length} kept with one reason`); setOpen(false); setWhy(''); selection.clear();
  };
  return (
    <span className="commit-wrap">
      <button title="Keep with one why" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={I.note} /><span>Keep with one why</span></button>
      {open && (
        <Pop className="commit-pop" label="Keep with one why" onClose={() => setOpen(false)}>
          <label className="f-label">{ids.length} kept together, with one why</label>
          <textarea autoFocus className="said-here" rows={3} value={why} placeholder="Why these? In your words." onChange={e => setWhy(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && why.trim()) { e.preventDefault(); keep(); } }} />
          <div className="row"><span className="quiet small">Each keeps this why; together they are one commit.</span><button className="btn primary" disabled={!why.trim()} onClick={keep}>Keep</button></div>
        </Pop>
      )}
    </span>
  );
}

// The italic serif is the person's (Ghast Display's italic); Ghast's own headlines are Ghast Display upright (Bricolage).
const SERIF = '"Ghast Display"', UPRIGHT = '"Ghast Display"', SANS = '"Ghast Sans"', MONO = '"Ghast Label"';
async function bitmapOf(file: string): Promise<ImageBitmap | null> {
  try { const bytes = await call<Uint8Array | null>('readMedia', file); return bytes ? await createImageBitmap(new Blob([bytes as BlobPart])) : null; } catch { return null; }
}

/** The decision log as one page, for the export studio: the same words as on the page, the reasons in the serif. */
async function logPage(log: DecisionLog): Promise<ImageBitmap> {
  await Promise.all([`500 60px ${UPRIGHT}`, `500 30px ${UPRIGHT}`, `italic 400 30px ${SERIF}`, `400 22px ${SANS}`, `400 15px ${MONO}`].map(f => document.fonts.load(f).catch(() => {})));
  const W = 1200, PAD = 96, inner = W - PAD * 2, INK = '#16171b', INK2 = 'rgba(22,23,27,.7)', INK3 = 'rgba(22,23,27,.6)', LINE = 'rgba(22,23,27,.16)', G = '#0c7a57';
  const items = log.items.filter(i => i.kind !== 'opened').slice(-8);
  const pics = new Map<string, ImageBitmap>();
  for (const i of items) for (const e of i.evidence.slice(0, 3)) if (e.imageFile && !pics.has(e.imageFile)) { const b = await bitmapOf(e.imageFile); if (b) pics.set(e.imageFile, b); }
  const m = new OffscreenCanvas(1, 1).getContext('2d')!;
  const lines = (text: string, font: string, most: number) => { m.font = font; return wrapLines(text, t => m.measureText(t).width, inner - 24, most); };
  type Op = (ctx: OffscreenCanvasRenderingContext2D, y: number) => void;
  const ops: { h: number; draw: Op }[] = [];
  const text = (rows: string[], font: string, color: string, size: number, lead: number, after: number, x = PAD) => ops.push({ h: rows.length * lead + after, draw: (ctx, y) => { ctx.font = font; ctx.fillStyle = color; rows.forEach((t, i) => ctx.fillText(t, x, y + i * lead + size * 0.9)); } });
  text(['THE DECISION LOG'], `400 15px ${MONO}`, INK3, 15, 20, 18);
  text(lines(log.project, `500 60px ${UPRIGHT}`, 2), `500 60px ${UPRIGHT}`, INK, 60, 66, 16);
  text(lines(`${log.total} decision${log.total === 1 ? '' : 's'}, ${log.reasoned} with a reason in the designer’s own words. ${log.directions.length ? `${log.directions.length} direction${log.directions.length === 1 ? '' : 's'} tried.` : ''}`, `400 22px ${SANS}`, 3), `400 22px ${SANS}`, INK2, 22, 32, 48);
  for (const i of items) {
    text([`${fmtDay(i.at).toUpperCase()} · ${LABEL[i.kind].toUpperCase()}${i.direction && i.kind === 'why' ? ` · ON ${i.direction.name.toUpperCase()}` : ''}`], `400 15px ${MONO}`, i.kind === 'abandoned' ? INK3 : G, 15, 20, 8);
    text(lines(i.title, `500 30px ${UPRIGHT}`, 2), `500 30px ${UPRIGHT}`, INK, 30, 36, 10);
    if (i.why) { const rows = lines(i.why, `italic 400 30px ${SERIF}`, 6); ops.push({ h: 0, draw: (ctx, y) => { ctx.fillStyle = G; ctx.fillRect(PAD, y + 4, 2, rows.length * 40 - 6); } }); text(rows, `italic 400 30px ${SERIF}`, INK, 30, 40, 14, PAD + 22); }
    const ev = i.evidence.filter(e => e.imageFile && pics.has(e.imageFile)).slice(0, 3);
    if (ev.length) {
      const h = 170;
      ops.push({ h: h + 18, draw: (ctx, y) => { let x = PAD; for (const e of ev) { const b = pics.get(e.imageFile!)!; const pw = Math.min(330, Math.round(b.width * (h / b.height))); if (x + pw > W - PAD) break; ctx.drawImage(b, x, y, pw, h); ctx.strokeStyle = LINE; ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, h - 1); x += pw + 14; } } });
    }
    ops.push({ h: 40, draw: (ctx, y) => { ctx.fillStyle = LINE; ctx.fillRect(PAD, y + 18, inner, 1); } });
  }
  text(['KEPT WITH GHAST AS THE WORK HAPPENED. WORDS IN ITALICS ARE THE DESIGNER’S OWN.'], `400 15px ${MONO}`, INK3, 15, 20, 0);
  const H = PAD * 2 + ops.reduce((n, o) => n + o.h, 0);
  const c = new OffscreenCanvas(W, H), ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fcfbf9'; ctx.fillRect(0, 0, W, H); ctx.textBaseline = 'alphabetic';
  let y = PAD;
  for (const o of ops) { o.draw(ctx, y); y += o.h; }
  return c.transferToImageBitmap();
}

/** A few pictures from a direction, fanned like prints. */
function Prints({ files }: { files: string[] }) {
  if (!files.length) return <span className="dir-prints none" aria-hidden />;
  return <span className="dir-prints" aria-hidden>{files.slice(-3).map((f, i) => <img key={f} className={`p${i}`} src={media(f)} alt="" loading="lazy" draggable={false} />)}</span>;
}

/** The Decisions page: the project's directions, then its decision log, and the ways to take it out. */
export function Decisions({ meta, entries, frame, onOpen, onCompare, toast, state }: {
  /** For sharing a direction with a team. */
  state?: AppState;
  meta: ProjectMeta; entries: Entry[]; frame?: FrameStyle; onOpen: (id: string) => void; onCompare: (a: string, b: string) => void; toast: (t: string) => void;
}) {
  const log = useMemo(() => decisionLog(meta, entries), [meta, entries]);
  const [closing, setClosing] = useState<{ id: string; how: 'merge' | 'abandon' } | null>(null);
  const [reason, setReason] = useState('');
  const [name, setName] = useState('');
  const [page, setPage] = useState<{ bitmap: ImageBitmap; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const reasonBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (closing) setTimeout(() => reasonBox.current?.focus(), 30); }, [closing?.id, closing?.how]);
  const cur = currentDirection(meta);
  const dirs = log.directions;

  if (page) return (
    <div className="focus framing">
      <div className="focus-top">
        <button className="round" onClick={() => setPage(null)} aria-label="Back to the decision log"><Icon d={I.back} /></button>
        <span className="where"><button onClick={() => setPage(null)}>{meta.name}</button> / <button onClick={() => setPage(null)}>Decisions</button> / Frame</span>
      </div>
      <Studio page={page} saved={frame} toast={toast} onClose={() => setPage(null)} />
    </div>
  );

  const close = async () => {
    if (!closing || !reason.trim()) return;
    const d = dirs.find(x => x.id === closing.id);
    const r = await act(meta.name, { act: closing.how, id: closing.id, reason }, toast);
    if (r.ok) { toast(closing.how === 'merge' ? `Chose ${d?.name}, with the reason` : `${d?.name} let go, with the reason`); setClosing(null); setReason(''); }
  };
  const open = async () => { const r = await act(meta.name, { act: 'open', name }, toast); if (r.ok) { toast(`New captures go on ${name.trim()}`); setName(''); } };
  const exportAs = async (format: 'md' | 'html') => {
    const r = await call<{ file?: string; folder?: string; error?: string }>('logOut', meta.name, format);
    if (r?.error) toast(r.error); else toast(format === 'html' ? (onWeb ? 'Downloaded as a page' : 'Opened as a page') : onWeb ? 'Downloaded as Markdown' : `Saved to ${r?.folder ?? 'Documents'}`);
  };
  const togglePick = (id: string) => setPick(p => p.includes(id) ? p.filter(x => x !== id) : [...p.slice(-1), id]);

  return (
    <div className="decisions">
      <header className="dl-head">
        <div>
          <h2>Why {meta.name} is the way it is</h2>
          <p className="dl-count">{log.total ? <><b>{log.reasoned} of {log.total}</b> decisions have a reason in your words.</> : 'Nothing has been decided here yet.'}{dirs.length ? ` ${dirs.length} direction${dirs.length === 1 ? '' : 's'} tried.` : ''}</p>
        </div>
        <div className="dl-out">
          <button className="btn" onClick={() => { call('copy', logMarkdown(decisionLog(meta, entries.filter(e => !e.neverShare)))); toast('Copied as Markdown'); }}><Icon d={I.copy} />Copy</button>
          <button className="btn" onClick={() => exportAs('md')}>{onWeb ? 'Download Markdown' : 'Save Markdown'}</button>
          <button className="btn" onClick={() => exportAs('html')}>{onWeb ? 'Download as a page' : 'Open as a page'}</button>
          <button className="btn dl-frame" disabled={busy || !log.items.length} onClick={async () => { setBusy(true); try { setPage({ bitmap: await logPage(decisionLog(meta, entries.filter(e => !e.neverShare))), title: `${meta.name} decision log` }); } catch { toast('The log couldn’t be drawn.'); } setBusy(false); }}><Icon d={I.frame} size={14} />{busy ? 'Drawing…' : 'Frame for sharing'}</button>
        </div>
      </header>

      {/* The log is the page: with no directions yet, it comes first and the way to open one is a quiet line under it. */}
      {dirs.length ? <>
      <section className={`dl-dirs${dirs.length ? '' : ' none'}`} aria-label="Directions">
        <div className="dl-sub"><h3>{dirs.length ? 'Directions' : 'Try another way'}</h3>{!dirs.length && <span className="quiet small">A direction keeps a second idea apart until it is chosen or let go, with a reason.</span>}
          {dirs.length >= 2 && <span className="quiet small">{pick.length === 2 ? <button className="btn" onClick={() => onCompare(pick[0], pick[1])}>Compare these two</button> : 'Pick two to compare them side by side.'}</span>}
        </div>
        <div className="dir-cards">
          {dirs.map(d => {
            const files = onLine(entries, meta.name, d.id).filter(e => e.imageFile && !e.closes).map(e => e.imageFile!);
            const isCur = cur?.id === d.id, picked = pick.includes(d.id);
            return (
              <article key={d.id} className={`dir-card ${d.state} ${isCur ? 'current' : ''} ${picked ? 'picked' : ''}`} aria-label={`${d.name}, ${STATE[d.state].toLowerCase()}`}>
                <Prints files={files} />
                <div className="dir-body">
                  <span className="dir-state">{isCur ? 'Current' : STATE[d.state]}{d.from === 'git' ? ' · git' : d.from === 'figma' ? ' · Figma' : ''}</span>
                  <h4>{d.name}</h4>
                  <span className="dir-meta">{d.blocks} block{d.blocks === 1 ? '' : 's'} · since {fmtDay(d.at)}{d.closedAt ? ` · ${d.state === 'merged' ? 'chosen' : 'let go'} ${fmtDay(d.closedAt)}` : ''}</span>
                  {d.reason && <blockquote className="said">{d.reason}</blockquote>}
                  {d.state !== 'open' && !d.reason && <p className="quiet small">No reason written.</p>}
                  <div className="dir-acts">
                    {d.state === 'open' && !isCur && <button className="btn ghost" onClick={() => act(meta.name, { act: 'switch', id: d.id }, toast)}>Work on this</button>}
                    {d.state === 'open' && <button className="btn ghost" onClick={() => { setClosing({ id: d.id, how: 'merge' }); setReason(''); }}>Choose this…</button>}
                    {d.state === 'open' && <button className="btn ghost" onClick={() => { setClosing({ id: d.id, how: 'abandon' }); setReason(''); }}>Let it go…</button>}
                    {dirs.length >= 2 && <button className={`btn ghost pick ${picked ? 'on' : ''}`} aria-pressed={picked} onClick={() => togglePick(d.id)}>{picked ? 'Picked' : 'Compare'}</button>}
                  </div>
                  {state && !meta.localOnly && !meta.example && <ShareToTeam compact state={state} what="direction" refName={meta.name} direction={d.id} title={`${meta.name}: ${d.name}`} toast={toast} />}
                  {closing?.id === d.id && (
                    <form className="dir-close" onSubmit={e => { e.preventDefault(); close(); }}>
                      <label className="f-label" htmlFor={`why-${d.id}`}>{closing.how === 'merge' ? 'We chose this one, because…' : 'A dead end, because…'}</label>
                      <textarea id={`why-${d.id}`} ref={reasonBox} className="said-here" rows={3} value={reason} maxLength={4000}
                        placeholder={closing.how === 'merge' ? 'Why this direction? In your words.' : 'What did it rule out? In your words.'} onChange={e => setReason(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setClosing(null); } if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); close(); } }} />
                      <div className="row"><button type="button" className="btn ghost" onClick={() => setClosing(null)}>Not yet</button><button className={`btn ${closing.how === 'merge' ? 'primary' : 'danger'}`} disabled={!reason.trim()}>{closing.how === 'merge' ? 'Choose it' : 'Let it go'}</button></div>
                    </form>
                  )}
                </div>
              </article>
            );
          })}
          <form className="dir-card new" onSubmit={e => { e.preventDefault(); if (name.trim()) open(); }}>
            <div className="dir-body">
              <span className="dir-state">A new direction</span>
              <input value={name} maxLength={60} aria-label="Name a new direction" placeholder="e.g. dark onboarding" onChange={e => setName(e.target.value)} />
              <span className="dir-meta">What is kept goes on it, until it is chosen or let go.</span>
              <div className="dir-acts"><button className="btn" disabled={!name.trim()}>Open it</button></div>
            </div>
          </form>
        </div>
      </section>

      <section className="dl-log" aria-label="The log">
        <div className="dl-sub"><h3>The log</h3><span className="quiet small">In order, as it happened. Words in italics are yours.</span></div>
        {!log.items.length ? <Empty title="No decisions yet"><p className="quiet">Mark a block a decision, or open a direction and choose it or let it go, with a reason. Each one lands here.</p></Empty> : (
          <ol className="dl-items">
            {log.items.map((i, n) => <Item key={`${i.kind}${i.id ?? ''}${n}`} i={i} onOpen={onOpen} />)}
          </ol>
        )}
      </section>
      </> : <>
      <section className="dl-log" aria-label="The log">
        <div className="dl-sub"><h3>The log</h3><span className="quiet small">In order, as it happened. Words in italics are yours.</span></div>
        {!log.items.length ? <Empty title="No decisions yet"><p className="quiet">Mark a block a decision, or open a direction and choose it or let it go, with a reason. Each one lands here.</p></Empty> : (
          <ol className="dl-items">
            {log.items.map((i, n) => <Item key={`${i.kind}${i.id ?? ''}${n}`} i={i} onOpen={onOpen} />)}
          </ol>
        )}
      </section>
      <section className={`dl-dirs${dirs.length ? '' : ' none'}`} aria-label="Directions">
        <div className="dl-sub"><h3>{dirs.length ? 'Directions' : 'Try another way'}</h3>{!dirs.length && <span className="quiet small">A direction keeps a second idea apart until it is chosen or let go, with a reason.</span>}
          {dirs.length >= 2 && <span className="quiet small">{pick.length === 2 ? <button className="btn" onClick={() => onCompare(pick[0], pick[1])}>Compare these two</button> : 'Pick two to compare them side by side.'}</span>}
        </div>
        <div className="dir-cards">
          {dirs.map(d => {
            const files = onLine(entries, meta.name, d.id).filter(e => e.imageFile && !e.closes).map(e => e.imageFile!);
            const isCur = cur?.id === d.id, picked = pick.includes(d.id);
            return (
              <article key={d.id} className={`dir-card ${d.state} ${isCur ? 'current' : ''} ${picked ? 'picked' : ''}`} aria-label={`${d.name}, ${STATE[d.state].toLowerCase()}`}>
                <Prints files={files} />
                <div className="dir-body">
                  <span className="dir-state">{isCur ? 'Current' : STATE[d.state]}{d.from === 'git' ? ' · git' : d.from === 'figma' ? ' · Figma' : ''}</span>
                  <h4>{d.name}</h4>
                  <span className="dir-meta">{d.blocks} block{d.blocks === 1 ? '' : 's'} · since {fmtDay(d.at)}{d.closedAt ? ` · ${d.state === 'merged' ? 'chosen' : 'let go'} ${fmtDay(d.closedAt)}` : ''}</span>
                  {d.reason && <blockquote className="said">{d.reason}</blockquote>}
                  {d.state !== 'open' && !d.reason && <p className="quiet small">No reason written.</p>}
                  <div className="dir-acts">
                    {d.state === 'open' && !isCur && <button className="btn ghost" onClick={() => act(meta.name, { act: 'switch', id: d.id }, toast)}>Work on this</button>}
                    {d.state === 'open' && <button className="btn ghost" onClick={() => { setClosing({ id: d.id, how: 'merge' }); setReason(''); }}>Choose this…</button>}
                    {d.state === 'open' && <button className="btn ghost" onClick={() => { setClosing({ id: d.id, how: 'abandon' }); setReason(''); }}>Let it go…</button>}
                    {dirs.length >= 2 && <button className={`btn ghost pick ${picked ? 'on' : ''}`} aria-pressed={picked} onClick={() => togglePick(d.id)}>{picked ? 'Picked' : 'Compare'}</button>}
                  </div>
                  {state && !meta.localOnly && !meta.example && <ShareToTeam compact state={state} what="direction" refName={meta.name} direction={d.id} title={`${meta.name}: ${d.name}`} toast={toast} />}
                  {closing?.id === d.id && (
                    <form className="dir-close" onSubmit={e => { e.preventDefault(); close(); }}>
                      <label className="f-label" htmlFor={`why-${d.id}`}>{closing.how === 'merge' ? 'We chose this one, because…' : 'A dead end, because…'}</label>
                      <textarea id={`why-${d.id}`} ref={reasonBox} className="said-here" rows={3} value={reason} maxLength={4000}
                        placeholder={closing.how === 'merge' ? 'Why this direction? In your words.' : 'What did it rule out? In your words.'} onChange={e => setReason(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setClosing(null); } if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); close(); } }} />
                      <div className="row"><button type="button" className="btn ghost" onClick={() => setClosing(null)}>Not yet</button><button className={`btn ${closing.how === 'merge' ? 'primary' : 'danger'}`} disabled={!reason.trim()}>{closing.how === 'merge' ? 'Choose it' : 'Let it go'}</button></div>
                    </form>
                  )}
                </div>
              </article>
            );
          })}
          <form className="dir-card new" onSubmit={e => { e.preventDefault(); if (name.trim()) open(); }}>
            <div className="dir-body">
              <span className="dir-state">A new direction</span>
              <input value={name} maxLength={60} aria-label="Name a new direction" placeholder="e.g. dark onboarding" onChange={e => setName(e.target.value)} />
              <span className="dir-meta">What is kept goes on it, until it is chosen or let go.</span>
              <div className="dir-acts"><button className="btn" disabled={!name.trim()}>Open it</button></div>
            </div>
          </form>
        </div>
      </section>

      </>}
    </div>
  );
}

function Item({ i, onOpen }: { i: LogItem; onOpen: (id: string) => void }) {
  return (
    <li className={`dl-item ${i.kind}`}>
      <span className="dl-dot" aria-hidden />
      <div>
        <span className="dl-when">{fmtDay(i.at)} · <b>{LABEL[i.kind]}</b>{i.pivot ? ' · turning point' : ''}{i.direction && i.kind === 'decision' ? ` · on ${i.direction.name}` : ''}</span>
        <h4>{i.id ? <button onClick={() => onOpen(i.id!)}>{i.title}</button> : i.title}</h4>
        {i.why ? <blockquote className="said">{i.why}</blockquote> : i.kind !== 'opened' && <p className="quiet small">No reason written.</p>}
        {i.alternatives && <p className="dl-alt">Also on the table: {i.alternatives}</p>}
        {i.evidence.length > 0 && <div className="dl-ev">{i.evidence.map(e => (
          <figure key={e.id} {...press(() => onOpen(e.id), `Open ${e.title}`)}>{e.imageFile ? <img src={media(e.imageFile)} alt="" loading="lazy" /> : <span className="ph">{e.title}</span>}<figcaption>{fmtDay(e.at)} · {e.title}</figcaption></figure>
        ))}</div>}
      </div>
    </li>
  );
}

/** Every reason between two points, in order: the steps of the diff of reasons. */
export function Reasons({ steps, onOpen, empty }: { steps: Step[]; onOpen: (id: string) => void; empty: string }) {
  if (!steps.length) return <p className="quiet small reasons-none">{empty}</p>;
  return (
    <ol className="reasons">
      {steps.map((s, n) => (
        <li key={n} className={s.kind}>
          <span className="dl-when">{fmtDay(s.at)} · <b>{LABEL[s.kind]}</b>{s.direction && s.kind !== 'opened' ? ` · on ${s.direction.name}` : ''}</span>
          <span className="t">{s.id ? <button onClick={() => onOpen(s.id!)}>{s.title}</button> : s.title}</span>
          {s.why && <q className="said">{s.why}</q>}
        </li>
      ))}
    </ol>
  );
}

/** Two directions side by side: what each looked like last, wiped or side by side, and every reason on each. */
export function DirectionsStage({ meta, entries, a, b, setPair, onOpen }: { meta: ProjectMeta; entries: Entry[]; a: string; b: string; setPair: (a: string, b: string) => void; onOpen: (id: string) => void }) {
  const cmp = useMemo(() => compareDirections(meta, entries, a, b), [meta, entries, a, b]);
  const [mode, setMode] = useState<'wipe' | 'side'>('side');
  const [split, setSplit] = useState(.5);
  const dirs = directionsOf(meta);
  if (!cmp) return <Empty title="Pick two directions"><p className="quiet">Compare two directions of this project, side by side, with every reason on each.</p></Empty>;
  const side = (s: Side, which: 'a' | 'b') => (
    <section className={`ds-side ${s.direction.state}`}>
      <span className="f-label">{which === 'a' ? 'This direction' : 'Against this one'}</span>
      <Choose value={s.direction.id} label={which === 'a' ? 'This direction' : 'Against this one'} options={dirs.filter(d => d.id !== (which === 'a' ? b : a)).map(d => [d.id, `${d.name} · ${STATE[d.state].toLowerCase()}`] as const)}
        set={id => which === 'a' ? setPair(id, b) : setPair(a, id)} />
      <span className="dir-meta">{s.blocks.length} block{s.blocks.length === 1 ? '' : 's'}{s.latest ? ` · last ${fmtDay(s.latest.createdAt)}` : ''}</span>
      {mode === 'side' && (s.latest ? <figure onDoubleClick={() => onOpen(s.latest!.id)}><img src={media(s.latest.imageFile)} alt={`${s.direction.name}, as it last was`} /></figure> : <p className="quiet small">No pictures on it.</p>)}
      <Reasons steps={s.steps} onOpen={onOpen} empty="No reason was kept on it." />
    </section>
  );
  return (
    <div className="evo-stage ds">
      <header>
        <div><h2>{cmp.a.direction.name} <span className="vs">and</span> {cmp.b.direction.name}</h2><p className="quiet">Two directions, as each last looked, with every reason kept on each.</p></div>
        <div className="seg">
          <button className={mode === 'wipe' ? 'on' : ''} onClick={() => setMode('wipe')} disabled={!cmp.a.latest || !cmp.b.latest}>Wipe</button>
          <button className={mode === 'side' ? 'on' : ''} onClick={() => setMode('side')}>Side by side</button>
        </div>
      </header>
      {mode === 'wipe' && cmp.a.latest && cmp.b.latest && (
        <div className="wipe" onPointerMove={e => { if (e.buttons === 1 || e.pointerType === 'mouse') { const r = e.currentTarget.getBoundingClientRect(); setSplit(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); } }}>
          <img className="under" src={media(cmp.b.latest.imageFile)} alt="" draggable={false} />
          <div className="over" style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }}><img src={media(cmp.a.latest.imageFile)} alt="" draggable={false} /></div>
          <div className="handle" style={{ left: `${split * 100}%` }} />
          <span className="lab l">{cmp.a.direction.name}</span><span className="lab r">{cmp.b.direction.name}</span>
        </div>
      )}
      <div className="ds-sides">{side(cmp.a, 'a')}{side(cmp.b, 'b')}</div>
      {cmp.shared.length > 0 && <section className="ds-shared"><span className="f-label">Meanwhile, on the project’s own line</span><Reasons steps={cmp.shared} onOpen={onOpen} empty="" /></section>}
    </div>
  );
}
