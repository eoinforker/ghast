import { useEffect, useMemo, useState } from 'react';
import { FrameStyle, wrapLines } from '../../core/frame';
import { Letter, buildYearInReview, currentMonthLetter, letterFor, letterName, seasons, yearReviewHTML } from '../../core/rewards';
import { Entry } from '../../core/types';
import { call, fmtDay, media } from '../api';
import { Empty, Icon, I, press } from '../parts';
import { Studio } from './studio';

const SERIF = '"Ghast Display"', SANS = '"Ghast Sans"', MONO = '"Ghast Label"';
const full = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

async function bitmapOf(file: string): Promise<ImageBitmap | null> {
  try { const bytes = await call<Uint8Array | null>('readMedia', file); return bytes ? await createImageBitmap(new Blob([bytes as BlobPart])) : null; } catch { return null; }
}

/**
 * A letter as one page: paper, the month's name, its figures in a sentence, then each why in the serif beside the
 * picture it was written on. This is what the export studio frames. The words are the same ones as on the page.
 */
async function letterPage(l: Letter): Promise<ImageBitmap> {
  await Promise.all([`500 60px ${SERIF}`, `italic 400 34px ${SERIF}`, `400 24px ${SANS}`, `400 15px ${MONO}`].map(f => document.fonts.load(f).catch(() => {})));
  const W = 1200, PAD = 96, inner = W - PAD * 2, INK = '#16171b', INK2 = 'rgba(22,23,27,.7)', INK3 = 'rgba(22,23,27,.6)', LINE = 'rgba(22,23,27,.16)';
  const whys = l.whys.slice(0, 6), pics = new Map<string, ImageBitmap>();
  for (const w of whys) if (w.imageFile) { const b = await bitmapOf(w.imageFile); if (b) pics.set(w.id, b); }
  const also: ImageBitmap[] = [];
  for (const p of l.pictures.slice(0, 5)) { const b = await bitmapOf(p.imageFile); if (b) also.push(b); }
  const m = new OffscreenCanvas(1, 1).getContext('2d')!;
  const lines = (text: string, font: string, most: number) => { m.font = font; return wrapLines(text, t => m.measureText(t).width, inner, most); };
  type Op = (ctx: OffscreenCanvasRenderingContext2D, y: number) => void;
  const ops: { h: number; draw: Op }[] = [];
  const text = (rows: string[], font: string, color: string, size: number, lead: number, after: number) => ops.push({ h: rows.length * lead + after, draw: (ctx, y) => { ctx.font = font; ctx.fillStyle = color; rows.forEach((t, i) => ctx.fillText(t, PAD, y + i * lead + size * 0.9)); } });
  text(['MONTHLY RECAP'], `400 15px ${MONO}`, INK3, 15, 20, 18);
  text(lines(l.season.title, `500 60px ${SERIF}`, 2), `500 60px ${SERIF}`, INK, 60, 66, 20);
  text(lines(l.opening, `400 24px ${SANS}`, 3), `400 24px ${SANS}`, INK2, 24, 34, 54);
  for (const w of whys) {
    const b = pics.get(w.id);
    if (b) { const k = Math.min(inner / b.width, 400 / b.height, 1), pw = Math.round(b.width * k), ph = Math.round(b.height * k);
      ops.push({ h: ph + 22, draw: (ctx, y) => { ctx.drawImage(b, PAD, y, pw, ph); ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.strokeRect(PAD + 0.5, y + 0.5, pw - 1, ph - 1); } }); }
    text(lines(w.words, `italic 400 34px ${SERIF}`, 7), `italic 400 34px ${SERIF}`, INK, 34, 45, 12);
    text(lines(`${full(w.at)} · ${w.title} · ${w.project}`.toUpperCase(), `400 15px ${MONO}`, 1), `400 15px ${MONO}`, INK3, 15, 20, 56);
  }
  if (also.length) {
    const h = 150;
    ops.push({ h: h + 56, draw: (ctx, y) => { let x = PAD; for (const b of also) { const pw = Math.min(260, Math.round(b.width * (h / b.height))); if (x + pw > W - PAD) break; ctx.drawImage(b, x, y, pw, h); ctx.strokeStyle = LINE; ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, h - 1); x += pw + 12; } } });
  }
  ops.push({ h: 34, draw: (ctx, y) => { ctx.fillStyle = LINE; ctx.fillRect(PAD, y, inner, 1); } });
  text(['KEPT WITH GHAST. WORDS IN ITALICS ARE THEIR WRITER’S OWN.'], `400 15px ${MONO}`, INK3, 15, 20, 0);
  const H = PAD * 2 + ops.reduce((n, o) => n + o.h, 0);
  const c = new OffscreenCanvas(W, H), ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fcfbf9'; ctx.fillRect(0, 0, W, H); ctx.textBaseline = 'alphabetic';
  let y = PAD;
  for (const o of ops) { o.draw(ctx, y); y += o.h; }
  return c.transferToImageBitmap();
}

/**
 * Recap & Year in review. Each month and year gets a quiet letter made from your own whys and pictures,
 * plus a live Year in Review poster you can download or print. Nothing is written for you.
 */
export function Seasons({ entries, frame, onOpen, toast }: { entries: Entry[]; frame?: FrameStyle; onOpen: (id: string) => void; toast: (t: string) => void }) {
  const list = useMemo(() => seasons(entries), [entries]);
  const live = useMemo(() => currentMonthLetter(entries), [entries]);
  const yearReview = useMemo(() => buildYearInReview(entries), [entries]);
  const [open, setOpen] = useState<string | null>(null);
  const letter = useMemo(() => open === 'now' ? live : open && open !== 'year' ? letterFor(entries, open) : null, [entries, open, live]);
  const [page, setPage] = useState<{ bitmap: ImageBitmap; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && open !== 'year' && !letter) setOpen(null); }, [open, letter]);
  const firsts = useMemo(() => new Map(list.map(s => { const l = letterFor(entries, s.id); return [s.id, l] as const; })), [list, entries]);

  const downloadYearHTML = () => {
    if (!yearReview) return;
    const html = yearReviewHTML(yearReview);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghast-my-${yearReview.year}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(`Saved My ${yearReview.year} poster`);
  };

  if (page) return (
    <div className="focus framing">
      <div className="focus-top">
        <button className="round" onClick={() => setPage(null)} aria-label="Back to the recap"><Icon d={I.back} /></button>
        <span className="where"><button onClick={() => { setPage(null); setOpen(null); }}>Recap</button> / <button onClick={() => setPage(null)}>{letter?.season.title}</button> / Frame</span>
      </div>
      <Studio page={page} saved={frame} toast={toast} onClose={() => setPage(null)} />
    </div>
  );

  if (open === 'year' && yearReview) {
    return (
      <article className="letter" aria-label={`My ${yearReview.year}, year in review`}>
        <button className="link" onClick={() => setOpen(null)}>All recaps</button>
        <header>
          <span className="f-label">Year in review{yearReview.inProgress ? ' · so far' : ''}</span>
          <h2>My {yearReview.year}</h2>
          <p className="lt-open">{yearReview.kept.toLocaleString()} references kept across {yearReview.projects.length} {yearReview.projects.length === 1 ? 'collection' : 'collections'}, over {yearReview.weeks} active {yearReview.weeks === 1 ? 'week' : 'weeks'}. {yearReview.whys.toLocaleString()} with a why in your own words.</p>
          {yearReview.palette.length > 0 && (
            <div style={{ display: 'flex', height: 22, borderRadius: 'var(--r)', overflow: 'hidden', boxShadow: '0 0 0 1px var(--line)', margin: '14px 0 16px' }} aria-label="Colours of the year">
              {yearReview.palette.map(hex => <span key={hex} style={{ flex: 1, background: hex }} title={hex} />)}
            </div>
          )}
          <div className="row">
            <button type="button" className="btn primary" onClick={downloadYearHTML}><Icon d={I.out} size={14} />Download poster (.html)</button>
            <button type="button" className="btn" onClick={() => window.print()}>Print / Save PDF</button>
          </div>
        </header>
        {yearReview.highlights.map(h => (
          <section className="lt-why" key={h.id}>
            {h.imageFile && <figure {...press(() => onOpen(h.id), `Open ${h.title}`)}><img src={media(h.imageFile)} loading="lazy" alt={h.title} /></figure>}
            {h.why && <blockquote>{h.why}</blockquote>}
            <cite>{h.pivot && <span className="turn">Turning point</span>}{fmtDay(h.at)} · <button onClick={() => onOpen(h.id)}>{h.title}</button> · {h.project}</cite>
          </section>
        ))}
        <dl className="lt-ends">
          {yearReview.projects.slice(0, 5).map(p => (
            <div key={p.name} style={{ display: 'contents' }}>
              <dt>{p.name}</dt>
              <dd>{p.count} kept · {p.whys} with a why</dd>
            </div>
          ))}
        </dl>
        <footer><p className="quiet small">Put together locally from your own saves, whys, and colours. Nothing was sent anywhere to make it.</p></footer>
      </article>
    );
  }

  if (letter) {
    const s = letter.season;
    return (
      <article className="letter" aria-label={`${s.title}, monthly recap`}>
        <button className="link" onClick={() => setOpen(null)}>All recaps</button>
        <header>
          <span className="f-label">{open === 'now' ? 'This month so far' : `Monthly recap · the ${s.kind}`}</span>
          <h2>{s.title}</h2>
          <p className="lt-open">{letter.opening}</p>
          <div className="row"><button className="btn lt-frame" disabled={busy} onClick={async () => { setBusy(true); try { setPage({ bitmap: await letterPage(letter), title: letterName(s) }); } catch { toast('The recap couldn’t be drawn.'); } setBusy(false); }}><Icon d={I.frame} size={14} />{busy ? 'Drawing…' : 'Frame for sharing'}</button></div>
        </header>
        {letter.whys.map(w => (
          <section className="lt-why" key={w.id}>
            {w.imageFile && <figure {...press(() => onOpen(w.id), `Open ${w.title}`)}><img src={media(w.imageFile)} loading="lazy" alt={w.title} /></figure>}
            <blockquote>{w.words}</blockquote>
            <cite>{w.pivot && <span className="turn">Turning point</span>}{fmtDay(w.at)} · <button onClick={() => onOpen(w.id)}>{w.title}</button> · {w.project}</cite>
          </section>
        ))}
        {!letter.whys.length && <p className="quiet lt-open">No why was written in this {s.kind}. The pictures are here; the reasons are still only yours to write.</p>}
        {letter.pictures.length > 0 && <section className="lt-also"><span className="f-label">{letter.whys.length ? 'Also kept' : 'Kept'}</span><div>{letter.pictures.map(p => <img key={p.id} src={media(p.imageFile)} loading="lazy" alt={p.title} title={`${fmtDay(p.at)} · ${p.title}`} {...press(() => onOpen(p.id), `Open ${p.title}`)} />)}</div></section>}
        <dl className="lt-ends">
          {letter.first && <><dt>It began with</dt><dd><button onClick={() => onOpen(letter.first!.id)}>{letter.first.title}</button><small>{fmtDay(letter.first.at)}</small></dd></>}
          {letter.last && <><dt>The last thing kept</dt><dd><button onClick={() => onOpen(letter.last!.id)}>{letter.last.title}</button><small>{fmtDay(letter.last.at)}</small></dd></>}
          {letter.figures.turns > 0 && <><dt>Turning points</dt><dd>{letter.figures.turns}</dd></>}
        </dl>
        <footer><p className="quiet small">Put together locally from your own whys and pictures. Nothing in it was written for you, and nothing was sent anywhere to make it.</p></footer>
      </article>
    );
  }

  if (!list.length && !live && !yearReview) return (
    <Empty title="No recap yet">
      <p className="quiet">Keep a few references with a line of why each, and your monthly recap and Year in Review gather them here — what you kept, and what you kept saying.</p>
    </Empty>
  );
  return (
    <div className="seasons">
      <p className="quiet">A quiet recap for each month and your Year in Review, made locally from your own saves and whys.</p>
      <div className="season-list">
        {yearReview && (
          <button key="year" className="season-row year" onClick={() => setOpen('year')}>
            <span><span className="f-label">Year in review{yearReview.inProgress ? ' · so far' : ''}</span><b>My {yearReview.year}</b></span>
            <p>{yearReview.kept.toLocaleString()} kept · {yearReview.whys.toLocaleString()} whys · {yearReview.weeks} active {yearReview.weeks === 1 ? 'week' : 'weeks'}</p>
            <span className="season-pics">{yearReview.highlights.filter(h => h.imageFile).slice(0, 4).map(h => <img key={h.id} src={media(h.imageFile!)} loading="lazy" alt="" />)}</span>
          </button>
        )}
        {live && (
          <button key="now" className="season-row month" onClick={() => setOpen('now')}>
            <span><span className="f-label">This month so far</span><b>{live.season.title}</b></span>
            <p>{live.opening}</p>
            <span className="season-pics">{[...live.whys.filter(w => w.imageFile).map(w => w.imageFile!), ...live.pictures.map(p => p.imageFile)].slice(0, 4).map(f => <img key={f} src={media(f)} loading="lazy" alt="" />)}</span>
          </button>
        )}
        {list.map(s => {
          const l = firsts.get(s.id), pics = l ? [...l.whys.filter(w => w.imageFile).map(w => w.imageFile!), ...l.pictures.map(p => p.imageFile)].slice(0, 4) : [];
          return (
            <button key={s.id} className={`season-row ${s.kind}`} onClick={() => setOpen(s.id)}>
              <span><span className="f-label">{s.kind === 'year' ? 'The year' : 'The month'}</span><b>{s.title}</b></span>
              <p>{l?.opening}</p>
              <span className="season-pics">{pics.map(f => <img key={f} src={media(f)} loading="lazy" alt="" />)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
