import { useEffect, useMemo, useState } from 'react';
import { Entry, displayTitle, isVideoFile } from '../../core/types';
import { media } from '../api';
import { Icon, I } from '../parts';

/**
 * A project, shown one capture at a time. The work at its own shape, the
 * why under it, and nothing else: for a screen in a room, or for reading
 * back what you made in the order you made it. Arrows move, Escape is the
 * grid's, a click on the work opens the block.
 */
export function Slides({ entries, onOpen }: { entries: Entry[]; onOpen: (id: string, e: React.MouseEvent) => void }) {
  const shown = useMemo(
    () => entries.filter(e => !!e.imageFile || isVideoFile(e.mediaFile) || !!e.body.trim() || !!e.link),
    [entries],
  );
  const [at, setAt] = useState(0);
  const last = Math.max(0, shown.length - 1);

  useEffect(() => { setAt(a => Math.min(a, last)); }, [last]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); setAt(a => Math.min(a + 1, last)); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); setAt(a => Math.max(a - 1, 0)); }
      else if (e.key === 'Home') setAt(0);
      else if (e.key === 'End') setAt(last);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [last]);

  if (!shown.length) return <div className="slides slides-empty"><p>Nothing to present yet. Keep something, then come back.</p></div>;

  const e = shown[at];
  const video = !e.imageFile && isVideoFile(e.mediaFile);
  const why = (e.rationale || '').trim();
  const words = (e.body || '').trim();

  return (
    <div className="slides" role="region" aria-label="Slides">
      <figure className="slide" key={e.id}>
        <div className="slide-work" onClick={ev => onOpen(e.id, ev)} title={displayTitle(e)}>
          {e.imageFile
            ? <img src={media(e.imageFile)} alt={displayTitle(e)} decoding="async" />
            : video
              ? <video src={media(e.mediaFile)} controls playsInline preload="metadata" />
              : <div className="slide-words">{words || e.link}</div>}
        </div>
        {(why || e.title) && (
          <figcaption>
            {e.title ? <b>{e.title}</b> : null}
            {why ? <em>{why}</em> : null}
          </figcaption>
        )}
      </figure>
      <div className="slide-nav">
        <button className="slide-step" onClick={() => setAt(a => Math.max(a - 1, 0))} disabled={at === 0} aria-label="Previous"><Icon d={I.left} size={16} /></button>
        <span className="slide-count" aria-live="polite">{at + 1} / {shown.length}</span>
        <button className="slide-step" onClick={() => setAt(a => Math.min(a + 1, last))} disabled={at === last} aria-label="Next"><Icon d={I.right} size={16} /></button>
      </div>
    </div>
  );
}
