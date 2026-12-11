import { useState } from 'react';
import { AppState, call, downloadPage } from '../api';
import { Icon, I } from '../parts';
import { ExtensionSheet } from './collection';
import './onboarding.css';

const PHOTO = 'M2.5 3.5h11v9h-11ZM2.5 10.5l3-3 3 3 2-2 3 3M10.5 6.2h.01';
const CHECK = 'M3.5 8.5l3 3 6-7';

/**
 * A library with nothing in it yet, in a browser: bring in what you already have, or start fresh, in one calm panel
 * of tiles. In a brand-new library the example sits beside them as its own tile, its poster on it, to look round in
 * first. Only what a browser can really do is offered.
 */
export function LibraryStart({ project, fresh, onAdd, onExample }: { project: string; fresh: boolean; onAdd: (what: 'note' | 'link') => void; onExample?: () => void }) {
  const pick = (method: string) => () => call(method, project);
  return (
    <div className={`start lib-start lib-v2 ${fresh ? 'fresh' : ''}`}>
      <h2>{fresh ? 'Start your library.' : `Nothing in ${project} yet.`}</h2>
      <p>{fresh ? 'Bring in what you already have, or start with a note or link.' : 'Bring something in, or drop a file anywhere on the page.'}</p>
      <div className={`lib-tiles ${fresh && onExample ? 'with-example' : ''}`}>
        <button type="button" className="lib-tile" onClick={pick('pickFiles')}><Icon d={I.clip} size={18} /><b>Files</b></button>
        <button type="button" className="lib-tile" onClick={pick('pickPhotos')}><Icon d={PHOTO} size={18} /><b>Photos</b></button>
        <button type="button" className="lib-tile" onClick={() => onAdd('note')}><Icon d={I.note} size={18} /><b>Write a note</b></button>
        <button type="button" className="lib-tile" onClick={() => onAdd('link')}><Icon d={I.link} size={18} /><b>Paste a link</b></button>
        {fresh && onExample && <button type="button" className="lib-tile lib-example" onClick={onExample}>
          <img src="/app/example/dow-lily.webp" width={223} height={560} alt="" />
          <b>Look round the example</b><span>Glasshouse, six posters and why</span>
        </button>}
      </div>
    </div>
  );
}

/**
 * A short list for someone new, in the corner: each step ticks itself when it is done, and closing it closes it for
 * good (the choice travels with the account). It says only what can be done here, or where to get the rest.
 */
const EXT_KEY = 'ghast.started.ext';
const readExtDone = () => { try { return localStorage.getItem(EXT_KEY) === '1'; } catch { return false; } };
const markExtDone = () => { try { localStorage.setItem(EXT_KEY, '1'); } catch { /* private mode */ } };

export function GettingStarted({ state, onNote, onExample, onProject, onExtension, toast, inline }: { state: AppState; onNote: () => void; onExample: () => void; onProject: () => void; onExtension?: () => void; toast?: (t: string) => void; inline?: boolean }) {
  const phone = () => matchMedia('(max-width: 640px)').matches;
  // On a phone it is a small row at the top of the library, never something over the foot of the screen.
  const [open, setOpen] = useState(() => !inline && !phone());
  const [extDone, setExtDone] = useState(readExtDone);
  const [extSheet, setExtSheet] = useState(false);
  // On a phone the list folds back to its pill once a step is taken, so the page it opens is not covered.
  const take = (run: () => void) => () => { if (phone()) setOpen(false); run(); };
  const started = state.settings.started ?? {};
  const get = downloadPage();
  const save = (patch: typeof started) => call('saveSettings', { started: { ...started, ...patch } });
  const openExtension = () => {
    markExtDone();
    setExtDone(true);
    if (onExtension) onExtension();
    else setExtSheet(true);
  };
  const steps: { id: string; label: string; done: boolean; run: () => void; href?: string }[] = [
    { id: 'why', label: 'Keep something, with why', done: state.entries.some(e => !e.example && e.rationale.trim()), run: onNote },
    { id: 'example', label: 'Look round the example', done: !!started.example || state.projects.some(p => p.example), run: onExample },
    { id: 'project', label: 'Make a project', done: state.projects.some(p => !p.example && p.name !== 'Inbox'), run: onProject },
    { id: 'extension', label: 'Save from anywhere (browser extension)', done: extDone, run: openExtension },
    ...(get ? [{ id: 'computer', label: 'Get Ghast for your computer', done: !!started.computer, run: () => save({ computer: true }), href: get }] : []),
  ];
  const done = steps.filter(s => s.done).length;
  if (started.closed || (done === steps.length && !extSheet)) return null;
  const close = <button type="button" className="icon" onClick={() => save({ closed: true })} aria-label="Close getting started for good" title="Close"><Icon d={I.close} size={12} /></button>;
  const extModal = extSheet ? <ExtensionSheet onClose={() => setExtSheet(false)} toast={toast ?? (() => {})} /> : null;
  if (!open && inline) return <><div className="started-row"><button type="button" className="started-open" onClick={() => setOpen(true)} aria-expanded={false}>Getting started <span>{done} of {steps.length}</span><Icon d={I.right} size={12} /></button>{close}</div>{extModal}</>;
  if (!open) return <><button type="button" className="started-pill" onClick={() => setOpen(true)} aria-expanded={false}>Getting started <span>{done} of {steps.length}</span></button>{extModal}</>;
  return (
    <>
      <section className={`started started-v2 ${inline ? 'inline' : ''}`} aria-label="Getting started">
        <header>
          <h3><button type="button" className="started-fold" onClick={() => setOpen(false)} aria-expanded title="Fold it away">Getting started <span>{done} of {steps.length}</span></button></h3>
          {close}
        </header>
        <ul>
          {steps.map(s => {
            const body = <><i className={s.done ? 'on' : ''} aria-hidden="true">{s.done && <Icon d={CHECK} size={10} />}</i><span>{s.label}</span><Icon d={I.right} size={12} /></>;
            return <li key={s.id} className={s.done ? 'done' : ''}>
              {s.href ? <a href={s.href} target="_blank" rel="noopener" onClick={take(s.run)} aria-label={`${s.label}${s.done ? ', done' : ''}`}>{body}</a>
                : <button type="button" onClick={take(s.run)} aria-label={`${s.label}${s.done ? ', done' : ''}`}>{body}</button>}
            </li>;
          })}
        </ul>
      </section>
      {extModal}
    </>
  );
}
