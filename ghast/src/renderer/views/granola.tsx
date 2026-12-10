import { useMemo, useRef, useState } from 'react';
import { parseGranola } from '../../core/granola';
import { Entry } from '../../core/types';
import { AppState, call } from '../api';
import { Sheet } from './sheets';

/**
 * Granola meeting notes import: paste notes or drop a Granola Markdown / JSON export,
 * preview the meeting note and extracted decisions, choose the project, and bring them in.
 */
export function GranolaSheet({ state, current, onClose, onOpen, toast }: {
  state: AppState; current: string | null; onClose: () => void; onOpen: (project: string) => void; toast: (t: string) => void;
}) {
  const names = state.projects.filter(p => !p.archived && !p.example).map(p => p.name);
  const [into, setInto] = useState(current && names.includes(current) ? current : names[0] ?? state.settings.currentProject);
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const items = useMemo(() => parseGranola(raw), [raw]);
  const decisions = items.filter(i => i.kind === 'decision').length;

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    try { setRaw(await f.text()); } catch { toast('Could not read that file'); }
  };

  const bringIn = async () => {
    if (!items.length || !into || busy) return;
    setBusy(true);
    let added = 0;
    try {
      for (const item of items) {
        const made = await call<Entry | null>('addNote', into, {
          kind: item.kind,
          title: item.title,
          body: item.body,
          ...(item.rationale ? { rationale: item.rationale } : {}),
          ...(item.alternatives ? { alternatives: item.alternatives } : {}),
          tags: item.tags,
        });
        if (made?.id) added++;
      }
      onClose();
      if (added) {
        toast(`${added} ${added === 1 ? 'note' : 'notes'} brought in from Granola`);
        onOpen(into);
      }
    } finally { setBusy(false); }
  };

  return (
    <Sheet title="Import from Granola" onClose={onClose} wide>
      <p className="set-note">Paste a Granola meeting note, or choose a Markdown or JSON export. Decisions and reasons discussed in the meeting come in alongside the note.</p>
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <button className="btn quiet" onClick={() => file.current?.click()}>Choose file (.md, .txt, .json)</button>
        <input ref={file} type="file" accept=".md,.txt,.json,text/markdown,text/plain,application/json" hidden onChange={e => readFile(e.target.files?.[0])} />
      </div>
      <textarea
        className="cp-note"
        rows={8}
        aria-label="Granola notes"
        placeholder={'# Design critique\n\n## Decisions\n- Decided: Keep the sidebar collapsed by default because the work needs the full width instead of nested menus.'}
        value={raw}
        onChange={e => setRaw(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 'var(--r)', background: 'var(--fill)', border: 0 }}
      />
      {names.length > 0 && (
        <div className="saved-chips" role="radiogroup" aria-label="Into project" style={{ marginTop: 14, padding: 0 }}>
          {names.slice(0, 6).map(p => (
            <button key={p} type="button" role="radio" aria-checked={into === p} className={into === p ? 'on' : ''} onClick={() => setInto(p)}>{p}</button>
          ))}
        </div>
      )}
      {items.length > 0 && (
        <p className="set-note" role="status" style={{ marginTop: 14 }}>
          Ready to import {items.length} {items.length === 1 ? 'reference' : 'references'}{decisions ? ` (including ${decisions} ${decisions === 1 ? 'decision' : 'decisions'})` : ''} into <b>{into}</b>.
        </p>
      )}
      <div className="row" style={{ marginTop: 16 }}>
        <span />
        <button className="btn primary" disabled={!items.length || busy} onClick={bringIn}>{busy ? 'Importing…' : 'Bring in'}</button>
      </div>
    </Sheet>
  );
}
