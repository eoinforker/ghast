import { useMemo, useRef, useState } from 'react';
import { Entry, ProjectMeta, ThemeBoard, isAutomatic, validProjectName } from '../../core/types';
import { media } from '../api';
import { useLayer, useLeave, useScrim, useSheetDrag } from '../dialog';
import { Mark } from '../ghost';
import { Icon, I } from '../parts';
import { orderProjectEntries } from './home';
import './collection.css';

const CHECK = 'M3.2 8.4 6.6 11.8 12.8 4.4';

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
              <small>{priv ? 'Only you can see it until you share.' : canShare ? 'Starts as a public collection you can share.' : 'Private until you sign in to share.'}</small>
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
            <p>Add Ghast to your home screen from your browser menu, then share any link, photo, or post straight into Ghast.</p>
          </div>
          <div className="ext-item">
            <b>Desktop app</b>
            <p>Double-tap ⌘ or Ctrl in any app to capture areas, videos, and screenshots locally. Unlimited library, always yours.</p>
          </div>
        </div>
        <div className="ext-foot">
          <button type="button" className="btn primary nc-go" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
