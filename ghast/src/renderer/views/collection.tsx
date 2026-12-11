import { useMemo, useRef, useState } from 'react';
import { StarterWork, startersFor } from '../../core/starters';
import { Entry, ProjectMeta, ThemeBoard, byTime, displayTitle, isAutomatic, validProjectName } from '../../core/types';
import { call, media } from '../api';
import { useLayer, useLeave, useScrim, useSheetDrag } from '../dialog';
import { Mark } from '../ghost';
import { Icon, I } from '../parts';
import { orderProjectEntries } from './home';
import './collection.css';

const CHECK = 'M3.2 8.4 6.6 11.8 12.8 4.4';

function craftGuess(name: string): string | null {
  const s = name.toLowerCase();
  if (/poster|print|zine|flyer|book/.test(s)) return 'posters';
  if (/ui|ux|app|interface|web|product|screen/.test(s)) return 'interfaces';
  if (/type|font|letter|serif|sans/.test(s)) return 'type';
  if (/brand|logo|identity|mark|packaging/.test(s)) return 'brand';
  if (/art|paint|draw|sketch|photo|shoot/.test(s)) return 'art';
  if (/garden|note|field|journal|diary|read|essay/.test(s)) return 'garden';
  if (/space|room|arch|interior|home|light/.test(s)) return 'spaces';
  if (/film|video|cinema|motion|frame/.test(s)) return 'film';
  return null;
}

/**
 * Cosmos-inspired New Collection sheet: one big borderless title field, a single privacy switch,
 * and one full-width button reachable right above the mobile keyboard.
 */
export function NewCollectionSheet({ existing, canShare, onCreate, onClose }: {
  existing: string[]; canShare?: boolean;
  onCreate: (name: string, isPrivate: boolean) => Promise<void> | void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [priv, setPriv] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(0.36);
  useLeave(scrim);
  useSheetDrag(box, onClose);

  const clean = name.replace(/\s+/g, ' ').trim();
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!clean || busy) return;
    if (!validProjectName(clean)) { setErr(`A collection can’t be called “${clean}”.`); return; }
    if (existing.some(x => x.toLowerCase() === clean.toLowerCase())) { setErr(`You already have a collection called ${clean}.`); return; }
    setBusy(true); setErr('');
    try { await onCreate(clean, priv); }
    finally { setBusy(false); }
  };

  return (
    <div className="scrim nc-scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form ref={box as any} tabIndex={-1} className="sheet nc-sheet" role="dialog" aria-modal aria-label="New collection" onSubmit={submit}>
        <div className="nc-grab" aria-hidden />
        <header className="nc-head">
          <button type="button" className="nc-x" onClick={onClose} aria-label="Close"><Icon d={I.close} size={15} /></button>
          <h2>New collection</h2>
          <span className="nc-sp" aria-hidden />
        </header>
        <div className="nc-mid">
          <input
            autoFocus
            className="nc-input"
            aria-label="Collection name"
            placeholder="Name your collection"
            value={name}
            maxLength={60}
            onChange={e => { setName(e.target.value); if (err) setErr(''); }}
          />
          {err && <p className="nc-err" role="alert">{err}</p>}
        </div>
        <div className="nc-foot">
          <button type="button" role="switch" aria-checked={priv} className="nc-priv" onClick={() => setPriv(v => !v)}>
            <span>
              <b>Make private</b>
              <small>{priv ? 'Only you can see it until you share.' : canShare ? 'Starts as a live public garden you can share.' : 'Private until you sign in to share.'}</small>
            </span>
            <span className={`toggle ${priv ? 'on' : ''}`} aria-hidden><i /></span>
          </button>
          <button type="submit" className="btn primary nc-go" disabled={!clean || busy}>{busy ? 'Creating…' : 'Create collection'}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * After naming a collection, suggest matching items from the user's library — or craft-matched starter
 * studies on Day 1 — each with one-tap +, so a new collection never feels like an empty dead end.
 */
export function SuggestedFill({ project, allEntries, onAdd }: {
  project: string; allEntries: Entry[];
  onAdd: (entryId: string) => Promise<void> | void;
}) {
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  const picks = useMemo(() => {
    const words = project.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 2);
    const pool = allEntries.filter(e => !e.example && !isAutomatic(e) && e.project !== project);
    if (!pool.length) return [];
    const scored = pool.map(e => {
      const hay = `${e.title} ${e.rationale} ${e.body} ${e.project} ${(e.tags ?? []).join(' ')}`.toLowerCase();
      const score = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
      return { e, score };
    });
    const matched = scored.filter(x => x.score > 0).sort((a, b) => b.score - a.score || byTime(b.e, a.e)).map(x => x.e);
    const list = matched.length ? matched : [...pool].sort(byTime).reverse();
    return list.slice(0, 6);
  }, [project, allEntries]);

  const starters: StarterWork[] = useMemo(() => picks.length ? [] : startersFor(craftGuess(project)).slice(0, 4), [picks.length, project]);

  const keepStarter = async (s: StarterWork) => {
    setAdded(prev => new Set(prev).add(s.id));
    const bytes = new TextEncoder().encode(s.svg);
    await call('keepPicture', project, `${s.title}.svg`, bytes, 'image/svg+xml', '');
  };

  if (picks.length) {
    return (
      <section className="sug-fill" aria-label="Suggested from your library">
        <div className="sug-head">
          <b>Suggested from your library</b>
          <span>Tap + to bring into {project}</span>
        </div>
        <div className="sug-grid">
          {picks.map(e => {
            const done = added.has(e.id);
            return (
              <div key={e.id} className="sug-card">
                <div className="sug-media">
                  {e.imageFile
                    ? <img src={media(e.imageFile)} alt={displayTitle(e)} loading="lazy" />
                    : <span className="sug-words">{(e.body || displayTitle(e)).slice(0, 90)}</span>}
                  <button
                    type="button"
                    className={`sug-plus ${done ? 'on' : ''}`}
                    aria-label={done ? `Added ${displayTitle(e)}` : `Add ${displayTitle(e)} to ${project}`}
                    disabled={done}
                    onClick={async () => {
                      setAdded(prev => new Set(prev).add(e.id));
                      await onAdd(e.id);
                    }}
                  >
                    <Icon d={done ? CHECK : I.plus} size={14} />
                  </button>
                </div>
                <span className="sug-title">{displayTitle(e)}</span>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section className="sug-fill" aria-label="Starter ideas">
      <div className="sug-head">
        <b>Starter ideas for {project}</b>
        <span>Tap + to keep one and start your grid</span>
      </div>
      <div className="sug-grid">
        {starters.map(s => {
          const done = added.has(s.id);
          return (
            <div key={s.id} className="sug-card">
              <div className="sug-media">
                <img src={s.src} alt={s.title} loading="lazy" />
                <button
                  type="button"
                  className={`sug-plus ${done ? 'on' : ''}`}
                  aria-label={done ? `Added ${s.title}` : `Add ${s.title} to ${project}`}
                  disabled={done}
                  onClick={() => keepStarter(s)}
                >
                  <Icon d={done ? CHECK : I.plus} size={14} />
                </button>
              </div>
              <span className="sug-title">{s.title}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Cosmos-inspired "Add to…" collection picker sheet for phone & desktop:
 * Create new collection at top, then each collection with its thumbnail, count, and circular check.
 */
export function AddToSheet({ ids, currentProject, projects, entries, themes, onPick, onNewCollection, onClose }: {
  ids: string[]; currentProject?: string; projects: ProjectMeta[]; entries: Entry[]; themes?: Record<string, ThemeBoard>;
  onPick: (projectName: string) => Promise<void> | void;
  onNewCollection: () => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(0.36);
  useLeave(scrim);
  useSheetDrag(box, onClose);

  const list = useMemo(() => {
    const active = projects.filter(p => !p.archived && !p.example);
    return active.map(p => {
      const items = orderProjectEntries(entries.filter(e => e.project === p.name && !isAutomatic(e)), themes?.[p.name]);
      const pic = p.cover?.file ?? items.find(e => e.imageFile)?.imageFile;
      return { name: p.name, count: items.length, pic, priv: !p.pub };
    });
  }, [projects, entries, themes]);

  const activeName = picked ?? currentProject;

  return (
    <div className="scrim nc-scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="sheet addto-sheet" role="dialog" aria-modal aria-label="Add to collection">
        <div className="nc-grab" aria-hidden />
        <header className="nc-head">
          <button type="button" className="nc-x" onClick={onClose} aria-label="Close"><Icon d={I.close} size={15} /></button>
          <h2>{ids.length > 1 ? `Add ${ids.length} items to…` : 'Add to collection'}</h2>
          <span className="nc-sp" aria-hidden />
        </header>
        <div className="addto-list">
          <button type="button" className="addto-row addto-new" onClick={() => { onClose(); onNewCollection(); }}>
            <span className="addto-thumb addto-plus-box"><Icon d={I.plus} size={18} /></span>
            <span className="addto-copy"><b>Create new collection</b><small>Give it a name and start filling it</small></span>
          </button>
          {list.map(c => {
            const on = c.name === activeName;
            return (
              <button
                key={c.name}
                type="button"
                className={`addto-row ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={async () => {
                  setPicked(c.name);
                  await onPick(c.name);
                  onClose();
                }}
              >
                <span className={`addto-thumb ${c.pic ? '' : 'is-empty'}`}>
                  {c.pic ? <img src={media(c.pic)} alt="" /> : <Mark size={16} />}
                </span>
                <span className="addto-copy">
                  <b>{c.name}</b>
                  <small>{c.count} {c.count === 1 ? 'item' : 'items'}{c.priv ? ' · Private' : ' · Shared'}</small>
                </span>
                <span className={`addto-check ${on ? 'on' : ''}`} aria-hidden>{on && <Icon d={CHECK} size={12} />}</span>
              </button>
            );
          })}
        </div>
        <div className="addto-foot">
          <button type="button" className="btn primary nc-go" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Clean 1-screen Extension & quick-capture sheet (4th line of the + menu).
 */
export function ExtensionSheet({ onClose, toast }: { onClose: () => void; toast: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(0.36);
  useLeave(scrim);
  useSheetDrag(box, onClose);
  const origin = typeof location !== 'undefined' ? location.origin : 'https://ghast.eoinfr7.workers.dev';
  const bookmarklet = `javascript:void(window.open('${origin}/app/share?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank'))`;

  return (
    <div className="scrim nc-scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="sheet ext-sheet" role="dialog" aria-modal aria-label="Save from anywhere">
        <div className="nc-grab" aria-hidden />
        <header className="nc-head">
          <button type="button" className="nc-x" onClick={onClose} aria-label="Close"><Icon d={I.close} size={15} /></button>
          <h2>Save from anywhere</h2>
          <span className="nc-sp" aria-hidden />
        </header>
        <div className="ext-body">
          <div className="ext-item">
            <b>Browser extension (Chrome, Arc, Brave, Edge &amp; Firefox)</b>
            <p>Right-click any image, quote, or link anywhere on the web to save it straight into your collections, or click the toolbar icon to add an optional note.</p>
            <div className="ext-acts">
              <a className="btn primary" href="https://ghast-site.eoinfr7.workers.dev/downloads/ghast-extension.zip" download="ghast-extension.zip">Download extension (.zip)</a>
            </div>
            <p>1. Unzip <code>ghast-extension.zip</code>. 2. Open <code>chrome://extensions</code> and turn on Developer mode. 3. Click Load unpacked and select the folder (in Firefox, use <code>about:debugging</code>).</p>
          </div>
          <div className="ext-item">
            <b>One-click bookmarklet</b>
            <p>No install needed: drag or copy this into your bookmarks bar to save any web page into Ghast in one click.</p>
            <div className="ext-acts">
              <a className="btn" href={bookmarklet} onClick={e => { e.preventDefault(); navigator.clipboard?.writeText(bookmarklet); toast('Bookmarklet copied'); }}>Save to Ghast</a>
              <button type="button" className="btn quiet" onClick={() => { navigator.clipboard?.writeText(bookmarklet); toast('Bookmarklet copied'); }}>Copy snippet</button>
            </div>
          </div>
          <div className="ext-item">
            <b>Phone share sheet</b>
            <p>Add Ghast to your home screen from your browser menu — then share any link, photo, or post straight into Ghast.</p>
          </div>
          <div className="ext-item">
            <b>Desktop app</b>
            <p>Double-tap ⌘ or Ctrl in any app to capture areas, videos, and screenshots locally — unlimited library, always yours.</p>
          </div>
        </div>
        <div className="ext-foot">
          <button type="button" className="btn primary nc-go" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
