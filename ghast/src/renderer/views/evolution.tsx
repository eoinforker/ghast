import { useEffect, useMemo, useRef, useState } from 'react';
import { directionsOf, reasonsBetween } from '../../core/directions';
import { Thread } from '../../core/sense';
import { Entry, ProjectMeta, displayTitle } from '../../core/types';
import { fmtDay, media } from '../api';
import { Empty } from '../parts';
import { DirectionsStage, Reasons } from './decisions';

interface Box { x: number; y: number; w: number; h: number } // 0…1 of the picture

/**
 * How one thing changed, as a diff of reasons. Pick a thread, then either wipe between two versions, or point at a
 * detail and follow just that part through every version; under it, every why kept between the two, in order. Or
 * pick two directions of the project and see each as it last was, with every reason on each.
 */
export function Evolution({ threads, active, setActive, onOpen, meta, entries }: { threads: Thread[]; active: string | null; setActive: (id: string) => void; onOpen: (id: string) => void; meta?: ProjectMeta; entries?: Entry[] }) {
  const withPics = useMemo(() => threads.filter(t => t.entries.filter(e => e.imageFile).length >= 2), [threads]);
  const dirs = directionsOf(meta);
  // Two directions are asked for as "dirs:<a>:<b>"; the first two the project has, by default.
  const pair = active?.startsWith('dirs:') ? active.split(':').slice(1, 3) : null;
  const thread = pair ? undefined : withPics.find(t => t.id === active) ?? withPics[0];
  const firstPair = dirs.length >= 2 ? `dirs:${dirs[dirs.length - 2].id}:${dirs[dirs.length - 1].id}` : null;
  if (!thread && !(pair && meta && entries)) {
    if (firstPair && meta && entries) return <Evolution threads={threads} active={firstPair} setActive={setActive} onOpen={onOpen} meta={meta} entries={entries} />;
    return <Empty title="Nothing has a second version yet">
      <p>When you capture the same Figma frame, page or file again, or name captures alike (“Card v1”, “Card v2”), Ghast lines the versions up here.</p>
    </Empty>;
  }
  return (
    <div className="evo">
      <nav className="evo-list">
        {firstPair && <>
          <h4>Directions</h4>
          <button className={pair ? 'on' : ''} onClick={() => setActive(firstPair)}>
            <span className="t">Compare two directions</span>
            <span className="m">{dirs.length} directions · side by side, with their reasons</span>
          </button>
        </>}
        {withPics.length > 0 && <h4>What evolved</h4>}
        {withPics.map(t => (
          <button key={t.id} className={t.id === thread?.id ? 'on' : ''} onClick={() => setActive(t.id)}>
            <span className="t">{t.title}</span>
            <span className="m">{t.entries.length} versions · {fmtDay(t.entries[0].createdAt)} → {fmtDay(t.entries[t.entries.length - 1].createdAt)}</span>
          </button>
        ))}
      </nav>
      {pair && meta && entries ? <DirectionsStage meta={meta} entries={entries} a={pair[0]} b={pair[1]} setPair={(a, b) => setActive(`dirs:${a}:${b}`)} onOpen={onOpen} />
        : thread && <ThreadStage key={thread.id} thread={thread} onOpen={onOpen} meta={meta} entries={entries} />}
    </div>
  );
}

function ThreadStage({ thread, onOpen, meta, entries }: { thread: Thread; onOpen: (id: string) => void; meta?: ProjectMeta; entries?: Entry[] }) {
  const versions = useMemo(() => thread.entries.filter(e => e.imageFile), [thread]);
  const [a, setA] = useState(0);
  const [b, setB] = useState(versions.length - 1);
  const [mode, setMode] = useState<'wipe' | 'side' | 'detail'>('wipe');
  const [split, setSplit] = useState(0.5);
  const [box, setBox] = useState<Box | null>(null);
  const A = versions[a], B = versions[b];

  return (
    <div className="evo-stage">
      <header>
        <div>
          <h2>{thread.title}</h2>
          <p className="quiet">{thread.basis} · {thread.entries.length} versions over {span(thread)}</p>
        </div>
        <div className="seg">
          <button className={mode === 'wipe' ? 'on' : ''} onClick={() => setMode('wipe')}>Wipe</button>
          <button className={mode === 'side' ? 'on' : ''} onClick={() => setMode('side')}>Side by side</button>
          <button className={mode === 'detail' ? 'on' : ''} onClick={() => setMode('detail')}>Follow a detail</button>
        </div>
      </header>

      <div className="evo-strip">
        {versions.map((e, i) => (
          <button key={e.id} className={`${i === a ? 'a' : ''} ${i === b ? 'b' : ''}`} title="Click: compare from here. Shift-click: compare to here."
            onClick={ev => { if (ev.shiftKey) { if (i > a) setB(i); } else if (i < b) setA(i); else setB(i); }}
            onDoubleClick={() => onOpen(e.id)}>
            <img src={media(e.imageFile)} loading="lazy" alt="" />
            <span>{fmtDay(e.createdAt)}</span>
            {i === a && <i className="tag">From</i>}{i === b && i !== a && <i className="tag">To</i>}
          </button>
        ))}
      </div>

      {mode === 'wipe' && A && B && (
        <div className="wipe" onPointerMove={e => { if (e.buttons === 1 || e.pointerType === 'mouse') { const r = e.currentTarget.getBoundingClientRect(); setSplit(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); } }}>
          <img className="under" src={media(B.imageFile)} alt="" draggable={false} />
          <div className="over" style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }}><img src={media(A.imageFile)} alt="" draggable={false} /></div>
          <div className="handle" style={{ left: `${split * 100}%` }} />
          <span className="lab l">{fmtDay(A.createdAt)}</span><span className="lab r">{fmtDay(B.createdAt)}</span>
        </div>
      )}
      {mode === 'side' && A && B && (
        <div className="side">
          {[A, B].map(e => <figure key={e.id} onDoubleClick={() => onOpen(e.id)}><img src={media(e.imageFile)} alt="" /><Words e={e} /></figure>)}
        </div>
      )}
      {mode === 'detail' && A && (
        <div className="detail">
          <Marquee entry={A} box={box} setBox={setBox} />
          {box ? (
            <div className="crops">
              {versions.map(e => (
                <figure key={e.id} onDoubleClick={() => onOpen(e.id)}>
                  <Crop entry={e} box={box} />
                  <Words e={e} />
                </figure>
              ))}
            </div>
          ) : <p className="hint">Drag over the part you care about. Ghast shows that same part in every version.<br /><span className="quiet">Works best when the versions are the same frame.</span></p>}
        </div>
      )}
      {mode !== 'detail' && mode !== 'side' && <div className="evo-words">{[A, B].filter(Boolean).map(e => <Words key={e.id} e={e} />)}</div>}
      {meta && entries && A && B && A.id !== B.id && <section className="evo-between" aria-label="Every why in between">
        <span className="f-label">Every why in between, {fmtDay(A.createdAt)} → {fmtDay(B.createdAt)}</span>
        <Reasons steps={reasonsBetween(meta, entries, A.id, B.id)} onOpen={onOpen} empty="No reason was kept between these two. What changed is in the pictures only." />
      </section>}
    </div>
  );
}

function Words({ e }: { e: Entry }) {
  return (
    <figcaption className="words-of">
      <span className="d">{fmtDay(e.createdAt)} · {displayTitle(e)}</span>
      {e.rationale.trim() ? <span className="why">{e.rationale.trim()}</span> : <span className="quiet">No why written.</span>}
    </figcaption>
  );
}

function span(t: Thread): string {
  const ms = Date.parse(t.entries[t.entries.length - 1].createdAt) - Date.parse(t.entries[0].createdAt);
  const d = Math.round(ms / 86400_000);
  return d < 1 ? 'a day' : d === 1 ? '1 day' : d < 14 ? `${d} days` : `${Math.round(d / 7)} weeks`;
}

/** The picture you point at. */
function Marquee({ entry, box, setBox }: { entry: Entry; box: Box | null; setBox: (b: Box | null) => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const at = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  return (
    <div className="marquee"
      onPointerDown={e => { start.current = at(e); e.currentTarget.setPointerCapture(e.pointerId); setBox(null); }}
      onPointerMove={e => { const s = start.current; if (!s) return; const p = at(e); setBox({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }); }}
      onPointerUp={() => { start.current = null; if (box && (box.w < 0.02 || box.h < 0.02)) setBox(null); }}>
      <img src={media(entry.imageFile)} alt="" draggable={false} />
      {box && <div className="box" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
    </div>
  );
}

/** The same part of another version. */
function Crop({ entry, box }: { entry: Entry; box: Box }) {
  const [ratio, setRatio] = useState(entry.width && entry.height ? entry.width / entry.height : 0);
  useEffect(() => {
    if (ratio) return;
    const img = new Image();
    img.onload = () => setRatio(img.naturalWidth / img.naturalHeight);
    img.src = media(entry.imageFile);
  }, [entry.id]);
  const W = 260;
  if (!ratio) return <div className="crop" style={{ width: W, height: 120 }} />;
  // The box is in fractions of the picture; scale the picture so the box is W wide.
  const imgW = W / box.w, imgH = imgW / ratio;
  const H = Math.min(360, imgH * box.h);
  return (
    <div className="crop" style={{ width: W, height: H }}>
      <img src={media(entry.imageFile)} alt="" loading="lazy" draggable={false} style={{ width: imgW, height: imgH, transform: `translate(${-box.x * imgW}px, ${-box.y * imgH}px)` }} />
    </div>
  );
}
