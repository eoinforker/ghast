import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Entry, displayTitle, isVideoFile } from '../../core/types';
import { notesMarkdown, slideDeck, slidesFileSlug } from '../../core/slides';
import { call, media } from '../api';
import { Icon, I } from '../parts';
import './slides.css';

/**
 * A project, shown one capture at a time. The work at its own shape, the
 * why under it, and nothing else: for a screen in a room, or for reading
 * back what you made in the order you made it. Arrows move, N toggles
 * speaker notes, Escape returns to the grid, a click on the work opens the block.
 */
export function Slides({ entries, project, onOpen, onExit }: {
  entries: Entry[];
  project?: string;
  onOpen: (id: string, e: React.MouseEvent) => void;
  onExit?: () => void;
}) {
  const shown = useMemo(() => slideDeck(entries), [entries]);
  const [at, setAt] = useState(0);
  const last = Math.max(0, shown.length - 1);
  const e = shown[Math.min(at, last)];
  const [showNotes, setShowNotes] = useState(false);
  const [draft, setDraft] = useState(() => e?.notes ?? '');
  const saved = useRef(e?.notes ?? '');
  const projectName = project || shown[0]?.project || 'Slides';

  useEffect(() => { setAt(a => Math.min(a, last)); }, [last]);
  // The note follows the slide before paint, so opening notes never flashes the last slide's words.
  useLayoutEffect(() => {
    const notes = e?.notes ?? '';
    setDraft(notes);
    saved.current = notes;
  }, [e?.id]);

  const commit = () => {
    if (!e || saved.current === draft) return;
    saved.current = draft;
    void call('update', e.id, { notes: draft });
  };

  const toggleNotes = () => {
    if (showNotes) commit();
    setShowNotes(v => !v);
  };

  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        if (showNotes) { commit(); setShowNotes(false); }
        else onExit?.();
        return;
      }
      if (ev.key === 'n' || ev.key === 'N') { ev.preventDefault(); toggleNotes(); return; }
      if (ev.key === 'ArrowRight' || ev.key === ' ' || ev.key === 'PageDown') { ev.preventDefault(); setAt(a => Math.min(a + 1, last)); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); setAt(a => Math.max(a - 1, 0)); }
      else if (ev.key === 'Home') setAt(0);
      else if (ev.key === 'End') setAt(last);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [last, showNotes, onExit, draft, e?.id, e?.notes]);

  if (!shown.length) return <div className="slides slides-empty"><p>Nothing to present yet. Keep something, then come back.</p></div>;

  const video = !e.imageFile && isVideoFile(e.mediaFile);
  const why = (e.rationale || '').trim();
  const words = (e.body || '').trim();

  const exportNotes = () => {
    const deck = shown.map(x => x.id === e.id ? { ...x, notes: draft } : x);
    const blob = new Blob([notesMarkdown(projectName, deck)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slidesFileSlug(projectName)}-slides-notes.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className={`slides${showNotes ? ' with-notes' : ''}`} role="region" aria-label="Slides">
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
      {showNotes && (
        <aside className="slide-notes" aria-label="Speaker notes">
          <label>
            <span>Speaker notes</span>
            <textarea
              value={draft}
              rows={3}
              placeholder="Notes for this slide, kept private to you."
              onChange={ev => setDraft(ev.target.value)}
              onBlur={commit}
              onKeyDown={ev => {
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); (ev.target as HTMLTextAreaElement).blur(); }
              }}
            />
          </label>
        </aside>
      )}
      <div className="slide-nav">
        <div className="slide-steps">
          <button className="slide-step" onClick={() => { commit(); setAt(a => Math.max(a - 1, 0)); }} disabled={at === 0} aria-label="Previous"><Icon d={I.left} size={16} /></button>
          <span className="slide-count" aria-live="polite">{at + 1} / {shown.length}</span>
          <button className="slide-step" onClick={() => { commit(); setAt(a => Math.min(a + 1, last)); }} disabled={at === last} aria-label="Next"><Icon d={I.right} size={16} /></button>
        </div>
        <div className="slide-actions">
          <button type="button" className={`slide-quiet${showNotes ? ' on' : ''}`} aria-pressed={showNotes} onClick={toggleNotes} title="Toggle speaker notes (N)">Notes</button>
          <button type="button" className="slide-quiet" onClick={exportNotes} title="Download speaker notes"><Icon d={I.download} size={13} />Export notes</button>
        </div>
      </div>
    </div>
  );
}
