// Ghast in the Android app: the share sheet, and what the phone's own gestures and bars need from the page.
// Absent in a browser (shell.ts says so), so nothing here runs there.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, I } from '../renderer/parts';
import { call, keepShared, projectNames, currentProject, Shared1, tell, tellUndo, web } from './backend';
import { keepWhy } from '../core/directions';
import { onPhone, shell, Waiting } from './shell';

const RECENT = 'ghast.phone.recent', HELD = 'ghast.phone.held';
const read = <T,>(key: string, fallback: T): T => { try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return v ?? fallback; } catch { return fallback; } };
const write = (key: string, v: unknown) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* nothing kept */ } };
const recentProjects = (): string[] => { const v = read<unknown>(RECENT, []); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; };
const usedProject = (name: string) => write(RECENT, [name, ...recentProjects().filter(n => n !== name)].slice(0, 12));
/** Saved before signing in: the why given for these, kept with them until there is an archive to put them in. */
interface Held { ids: string[]; why: string }
const held = (): Held | null => { const h = read<any>(HELD, null); return h && Array.isArray(h.ids) && typeof h.why === 'string' ? h : null; };

/** Last used first, then the one new things land in, then the rest as the library lists them. */
export const orderProjects = (all: string[], recent: string[], current: string) => {
  const open = new Set(all), out: string[] = [];
  for (const n of [...recent, current, ...all]) if (open.has(n) && !out.includes(n)) out.push(n);
  return out;
};

const URL_IN = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/i;
/** Words shared from another app: an address (with the words around it as its label), or a note. */
export function readShared(text: string, subject = ''): Shared1 {
  const t = text.trim(), m = URL_IN.exec(t);
  if (!m) return { body: subject.trim() && !t.includes(subject.trim()) ? `${subject.trim()}\n\n${t}` : t };
  const rest = t.replace(m[0], '').replace(/\s+/g, ' ').trim().replace(/[\s:–—-]+$/, '');
  return { link: m[0], label: subject.trim() || rest || m[0].replace(/^https?:\/\//i, '').replace(/\/$/, '') };
}

/** What waits, as the archive keeps it. Pictures are read from the phone; a picture that can't be read is left out. */
async function thingsOf(waiting: Waiting[]): Promise<Shared1[]> {
  const out: Shared1[] = [];
  for (const w of waiting) {
    if (w.kind === 'text') out.push(readShared(w.text ?? '', w.subject));
    else { const file = await shell.file(w); if (file) out.push({ file }); }
  }
  return out;
}

/** Is a sheet, a menu, the palette or a block's page open over the work? */
const overlay = () => document.querySelector<HTMLElement>('.scrim, .pop, .pal-scrim, .quick, .settings, .focus');

export function Phone({ phase }: { phase: 'boot' | 'gate' | 'app' }) {
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [n, setN] = useState(0); // bumped when something new arrives
  const keeping = useRef(false);
  const look = () => shell.pending().then(setWaiting);

  // The launch screen goes once the page is drawn. The bars take the page's colour, and change with it.
  useEffect(() => {
    if (!onPhone || phase === 'boot') return;
    requestAnimationFrame(() => shell.ready());
    const paint = () => {
      const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(document.body).backgroundColor);
      const hex = m ? '#' + m.slice(1, 4).map(v => (+v).toString(16).padStart(2, '0')).join('') : undefined;
      const theme = document.documentElement.dataset.theme;
      shell.chrome(theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches, hex);
    };
    paint();
    const mo = new MutationObserver(paint), mq = matchMedia('(prefers-color-scheme: dark)');
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    mq.addEventListener('change', paint);
    return () => { mo.disconnect(); mq.removeEventListener('change', paint); };
  }, [phase]);

  useEffect(() => {
    if (!onPhone || phase === 'boot') return;
    look();
    return shell.on('shared', () => { setHidden(false); setN(x => x + 1); look(); });
  }, [phase]);

  // What waits: kept at once if it was saved before signing in, otherwise the sheet opens. Signed out, the sheet opens too,
  // and what is saved waits with its why until the archive is open.
  useEffect(() => {
    if (!onPhone || !waiting.length) { setOpen(false); return; }
    const h = held(), have = new Set(waiting.map(w => w.id));
    const early = h ? waiting.filter(w => h.ids.includes(w.id)) : [];
    const rest = waiting.filter(w => !early.some(e => e.id === w.id));
    if (h && !h.ids.some(id => have.has(id))) write(HELD, null);
    if (phase === 'app' && early.length && !keeping.current) {
      keeping.current = true;
      (async () => {
        const into = currentProject(), ids = await keepShared(into, await thingsOf(early), h!.why).catch(() => []);
        if (ids.length) {
          await shell.done(early.map(w => w.id)); write(HELD, null); usedProject(into);
          tellUndo(`What you shared is in ${into}`, ids);
        }
        keeping.current = false;
        look();
      })();
    }
    setOpen((phase === 'app' || phase === 'gate') && rest.length > 0);
  }, [waiting, phase, n]);

  // The back gesture: close what is open, else go back to the library, else hand back to the phone.
  useEffect(() => {
    if (!onPhone) return;
    return shell.on('back', () => {
      if (document.querySelector('.ps-scrim')) { document.dispatchEvent(new CustomEvent('ghast-phone-close')); return; }
      const over = overlay();
      if (over) {
        const at = (document.activeElement && document.activeElement !== document.body ? document.activeElement : over) as HTMLElement;
        at.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return;
      }
      const lib = document.querySelector<HTMLButtonElement>('.dock .tile.lib');
      if (lib && !lib.classList.contains('on')) { lib.click(); return; }
      shell.leave();
    });
  }, []);

  if (!onPhone || phase === 'boot') return null;
  const h = held(), rest = waiting.filter(w => !h?.ids.includes(w.id));
  if (open && rest.length) return <ShareSheet key={rest.map(w => w.id).join()} waiting={rest} signedIn={phase === 'app'} onClose={async (kept, fromShare) => {
    setOpen(false);
    // Closed without saving: let it go, as a share sheet does.
    if (!kept) await shell.done(rest.map(w => w.id));
    await look();
    if (kept && fromShare) shell.leave();
  }} />;
  if (phase === 'gate' && waiting.length && !hidden) return (
    <div className="ps-banner" role="status">
      <Icon d={I.inbox} size={16} />
      <div><b>What you shared is saved on this phone.</b><span>Sign in and it goes into your archive.</span></div>
      <button className="icon" aria-label="Hide" onClick={() => setHidden(true)}><Icon d={I.close} size={12} /></button>
    </div>
  );
  return null;
}

function ShareSheet({ waiting, signedIn, onClose }: { waiting: Waiting[]; signedIn: boolean; onClose: (kept: boolean, fromShare: boolean) => void }) {
  const [files, setFiles] = useState<Map<string, { file: File; url: string; w: number; h: number }>>(new Map());
  const [why, setWhy] = useState('');
  const projects = useMemo(() => signedIn ? orderProjects(projectNames(), recentProjects(), currentProject()) : [], [signedIn]);
  const [into, setInto] = useState(projects[0] ?? '');
  const [busy, setBusy] = useState<'' | 'saving' | 'saved'>('');
  const [leaving, setLeaving] = useState(false);
  const fromShare = waiting.some(w => w.source === 'share');
  const words = waiting.filter(w => w.kind === 'text').map(w => readShared(w.text ?? '', w.subject));
  const pictures = waiting.filter(w => w.kind === 'image');

  useEffect(() => {
    let live = true;
    const made: string[] = [];
    (async () => {
      for (const w of pictures) {
        const file = await shell.file(w);
        if (!file || !live) continue;
        const url = URL.createObjectURL(file); made.push(url);
        const img = new Image(); img.src = url;
        await img.decode().catch(() => {});
        if (live) setFiles(m => new Map(m).set(w.id, { file, url, w: img.naturalWidth || 1, h: img.naturalHeight || 1 }));
      }
    })();
    return () => { live = false; for (const u of made) URL.revokeObjectURL(u); };
  }, []);

  // Leaving is a quick fade (MOTION.md 3.9); the sheet is gone when it ends.
  const close = (kept: boolean) => { setLeaving(true); setTimeout(() => onClose(kept, fromShare), 120); };
  useEffect(() => {
    const k = () => { if (!busy) close(false); };
    document.addEventListener('ghast-phone-close', k);
    return () => document.removeEventListener('ghast-phone-close', k);
  });

  const ready = pictures.every(w => files.has(w.id));
  const save = async () => {
    if (busy || !ready || (signedIn && !into)) return;
    setBusy('saving');
    if (!signedIn) {
      // No archive yet: the phone keeps the things, the page keeps the why, and both go in at sign-in.
      const h = held();
      write(HELD, { ids: [...(h?.ids ?? []), ...waiting.map(w => w.id)], why: why.trim() || h?.why || '' });
      shell.tick(); setBusy('saved');
      setTimeout(() => close(true), 500);
      return;
    }
    const things: Shared1[] = [...pictures.flatMap(w => files.get(w.id) ? [{ file: files.get(w.id)!.file }] : []), ...words];
    const ids = await keepShared(into, things, why).catch(() => [] as string[]);
    if (!ids.length) { setBusy(''); tell('That couldn’t be kept. It is still on this phone.'); return; }
    await shell.done(waiting.map(w => w.id));
    usedProject(into);
    shell.tick();
    setKept(ids);
    setBusy('saved');
  };
  // One tap: what was shared is kept at once, in the project last used. The sheet then says where it went; a project
  // chip moves it, and the why is an optional line that never holds the save up. Left alone, the sheet closes itself.
  const [kept, setKept] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (signedIn && ready && !busy) save(); }, [ready]);
  useEffect(() => {
    if (busy !== 'saved' || touched) return;
    const t = setTimeout(() => { tellUndo(`Kept in ${into}`, kept); close(true); }, 4000);
    return () => clearTimeout(t);
  }, [busy, touched, into]);
  const moveTo = async (p: string) => { setInto(p); setTouched(true); if (kept.length) { await call('move', kept, p); usedProject(p); } };
  const done = async () => {
    if (kept.length && why.trim()) await call('updateMany', kept, keepWhy({ rationale: '' }, why, Date.now()));
    tellUndo(why.trim() ? `Kept in ${into}, with its why` : `Kept in ${into}`, kept);
    close(true);
  };

  const n = pictures.length + words.length;
  return (
    <div className={`ps-scrim ${leaving ? 'leaving' : ''}`} onClick={e => { if (e.target === e.currentTarget && !busy) close(false); }}>
      <form className="ps-sheet" role="dialog" aria-modal="true" aria-label="Keep in Ghast" onSubmit={e => { e.preventDefault(); if (busy === 'saved') done(); else save(); }}>
        {busy === 'saved' && <p className="ps-kept" role="status">Kept in <b>{into}</b></p>}
        <i className="ps-handle" aria-hidden />
        <div className={`ps-things ${n === 1 ? 'one' : ''}`}>
          {pictures.map(w => { const f = files.get(w.id); return f
            ? <img key={w.id} src={f.url} alt={w.name || 'A shared picture'} style={{ aspectRatio: `${f.w} / ${f.h}` }} />
            : <span key={w.id} className="ps-wait" role="img" aria-label="Reading the picture" />; })}
          {words.map((t, i) => 'link' in t
            ? <div key={i} className="ps-link"><b>{t.label}</b><span>{t.link.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</span></div>
            : <blockquote key={i} className="ps-note">{'body' in t ? t.body.slice(0, 400) : ''}</blockquote>)}
        </div>
        <input className="ps-why" enterKeyHint="done" value={why} onChange={e => { setWhy(e.target.value); setTouched(true); }} onFocus={() => setTouched(true)} placeholder="Why this?" aria-label="Why this? Optional" maxLength={4000} />
        {signedIn
          ? <div className="ps-into" role="radiogroup" aria-label="Into project">
              {projects.map(p => <button type="button" key={p} role="radio" aria-checked={p === into} className={p === into ? 'on' : ''} onClick={() => busy === 'saved' ? moveTo(p) : setInto(p)}>{p}</button>)}
            </div>
          : <p className="ps-say">You’re not signed in. It waits on this phone, with its why, until you are.</p>}
        <button type="submit" className="btn primary ps-save" disabled={busy === 'saving' || !ready || (signedIn && !into)} aria-busy={busy === 'saving'}>
          {busy === 'saving' ? 'Saving…' : busy === 'saved' ? 'Done' : n > 1 ? `Save ${n}` : 'Save'}
        </button>
      </form>
    </div>
  );
}
