import { useEffect, useMemo, useRef, useState } from 'react';
import { firstStandard } from '../../core/firstrun';
import { Appearance } from '../../core/look';
import { addOwn, cleanEdits } from '../../core/memory';
import { startersFor } from '../../core/starters';
import { Entry, iso, validProjectName } from '../../core/types';
import { AppState, call, media, onWeb } from '../api';
import { Icon, Mark } from '../parts';
import './onboarding.css';

export { firstStandard };

/**
 * The first run, in three focused Cosmos-caliber editorial steps:
 * 1) Name your first collection (massive centered borderless input + Randomize pill + craft pills),
 * 2) Pick works from a pure visual gallery + optional 1-line why in crisp upright grotesk,
 * 3) See what your first whys already unlocked + extension / home-screen tip + 1-tap Open.
 * Every step can be skipped (Skip, or Escape to leave), resumes across reloads, and works
 * cleanly by keyboard on desktop and by thumb on phones.
 */
export type Step = 'welcome' | 'make' | 'capture' | 'standard';
export interface MakeItem { id: string; craft?: string; name: string; note: string; color: string; tint: string; icon: string }
export const MAKES: MakeItem[] = [
  { id: 'film', craft: 'film', name: 'Photography & film', note: 'Frames, light & motion', color: '#4338ca', tint: 'rgba(67, 56, 202, .11)', icon: 'M2.5 3.5h11v9h-11ZM5 3.5v9M11 3.5v9M2.5 6.5H5M2.5 9.5H5M11 6.5h2.5M11 9.5h2.5' },
  { id: 'visual', craft: 'art', name: 'Visual collection', note: 'Images, moods & taste', color: '#be185d', tint: 'rgba(190, 24, 93, .11)', icon: 'M2.5 3.5h11v9h-11ZM2.5 10.5l3-3 3 3 2-2 3 3M10.5 6.2h.01' },
  { id: 'spaces', craft: 'spaces', name: 'Spaces & objects', note: 'Rooms, form & craft', color: '#475569', tint: 'rgba(71, 85, 105, .13)', icon: 'M3.5 13.5V7a4.5 4.5 0 0 1 9 0v6.5M2 13.5h12M6.5 13.5v-3h3v3' },
  { id: 'posters', craft: 'posters', name: 'Print & art', note: 'Posters, ink & print', color: '#c2410c', tint: 'rgba(194, 65, 12, .11)', icon: 'M3 2.5h10v11H3ZM5.5 5.5h5M5.5 8h5M5.5 10.5h3' },
  { id: 'reading', craft: 'type', name: 'Reading & notes', note: 'Quotes, books & ideas', color: '#a16207', tint: 'rgba(161, 98, 7, .12)', icon: 'M3 3h10v10H3ZM5.5 6h5M5.5 8.5h5M5.5 11h3' },
  { id: 'garden', craft: 'garden', name: 'A digital garden', note: 'Links, notes & essays', color: '#15803d', tint: 'rgba(21, 128, 61, .12)', icon: 'M8 13.5V7M8 8.5c0-3 2.3-5 5-5 0 2.7-2 5-5 5ZM8 9.5c0-2.6-2-4.3-4.5-4.3 0 2.4 1.8 4.3 4.5 4.3Z' },
  { id: 'brand', craft: 'brand', name: 'Brand & identity', note: 'Colour, voice & type', color: '#0c7a57', tint: 'rgba(12, 122, 87, .12)', icon: 'M8 2.2 13.5 8 8 13.8 2.5 8ZM8 6.2v3.6M6.2 8h3.6' },
  { id: 'interfaces', craft: 'interfaces', name: 'Interfaces', note: 'Flows, states & UI', color: '#1d4ed8', tint: 'rgba(29, 78, 216, .11)', icon: 'M2 3.5h12v9H2ZM2 6.5h12M6 6.5v6' },
];

const RANDOM_NAMES = [
  'Field Notes',
  'Sunday Light',
  'Type & Paper',
  'Still Frames',
  'Quiet Rooms',
  'Material Studies',
  'Color & Form',
  'Evening Studies',
];

const REFRESH_ICON = 'M13 8a5 5 0 1 1-1.35-3.42M13 2.8v2.7h-2.7';

const PAPER_SWATCHES: { id: Exclude<Appearance, 'system' | 'custom'>; name: string; bg: string; ink: string; accent: string }[] = [
  { id: 'light', name: 'Light', bg: '#ffffff', ink: '#111111', accent: '#0c7a57' },
  { id: 'dark', name: 'Dark', bg: '#0d0d0d', ink: '#f0f0ed', accent: '#3ddba4' },
  { id: 'dusk', name: 'Dusk', bg: '#161b26', ink: '#edf0f7', accent: '#e6a253' },
  { id: 'dawn', name: 'Dawn', bg: '#f4ede1', ink: '#221c16', accent: '#a63e1e' },
];
const PREFERRED_ART = /hokusai-summit|dow-lily|delany|dow-sky-1|beardsley|byrne|aubin|harris/i;

interface Work { src: string; title: string; why?: string; hint?: string; w?: number; h?: number; file?: string; svg?: string }
interface Kept { work: Work; why: string; id?: string }

/** Real curated prints from the example project (blended in for Art and welcome preview). */
function usePool(state: AppState): Work[] {
  const [web, setWeb] = useState<Work[]>([]);
  useEffect(() => {
    if (!onWeb) return;
    fetch('/app/example/glasshouse.json').then(r => r.ok ? r.json() : []).then((list: Entry[]) => setWeb(list.filter(e => e.imageFile).map(e => ({
      src: `/app/example/${e.imageFile!.replace(/^demo-/, '').replace(/\.\w+$/, '.webp')}`, title: e.title || e.label || '', why: e.rationale, w: e.width, h: e.height, file: e.imageFile })))).catch(() => {});
  }, []);
  return useMemo(() => onWeb ? web : state.entries.filter(e => e.example && e.imageFile && /\.(jpe?g|png|webp)$/i.test(e.imageFile)).map(e => ({ src: media(e.imageFile!), title: e.title || e.label || '', why: e.rationale, w: e.width, h: e.height, file: e.imageFile })), [web, state.entries]);
}

/** Rasterizes a self-contained starter SVG to PNG bytes so it saves as a real image with extracted palette colours. */
async function svgToPng(src: string, w: number, h: number): Promise<ArrayBuffer | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = src;
    });
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/png'));
    return blob ? await blob.arrayBuffer() : null;
  } catch { return null; }
}

/** Normalizes any step persisted before onboarding was simplified to 3 steps. */
function normalizeStep(step: string | undefined, steps: Step[]): Step {
  if (step === 'you') return steps.includes('make') ? 'make' : steps[0];
  if (step === 'demo') return steps.includes('capture') ? 'capture' : steps[0];
  return step && steps.includes(step as Step) ? step as Step : steps[0];
}

export function FirstRun({ state, welcome, onAccount, onDone }: { state: AppState; welcome: boolean; onAccount?: () => void; onDone: (project: string | null) => void }) {
  const steps: Step[] = welcome ? ['welcome', 'make', 'capture', 'standard'] : ['make', 'capture', 'standard'];
  // Each step and each thing kept is written down as it happens, so a reload (a phone on a bus) picks up where it was.
  const saved = useMemo(() => loadRun(state.account?.handle), []);
  const [step, setStep] = useState<Step>(() => normalizeStep(saved?.step, steps));
  const [make, setMake] = useState<string | null>(saved?.make ?? null);
  const [customName, setCustomName] = useState<string>(saved?.name ?? '');
  const [randIdx, setRandIdx] = useState(0);
  const [kept, setKept] = useState<Kept[]>(() => (saved?.kept ?? []).map(k => {
    const e = k.id ? state.entries.find(x => x.id === k.id) : null;
    return { ...k, work: { ...k.work, src: k.work.src.startsWith('blob:') && e?.imageFile ? media(e.imageFile) : k.work.src } };
  }).filter(k => !k.work.src.startsWith('blob:')));
  useEffect(() => { saveRun(state.account?.handle, { step, make, name: customName || undefined, kept: kept.map(k => ({ work: { ...k.work, svg: undefined }, why: k.why, id: k.id })) }); }, [step, make, customName, kept]);
  const [cur, setCur] = useState<Kept | null>(null);
  const [done, setDone] = useState(false);
  const [why, setWhy] = useState('');
  const [over, setOver] = useState(false);
  const [offerKept, setOfferKept] = useState(false);
  const pool = usePool(state);
  const box = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const selectedMake = make ? MAKES.find(m => m.id === make) ?? null : null;
  const trimmedName = customName.trim();
  const project = trimmedName && validProjectName(trimmedName) ? trimmedName : selectedMake ? selectedMake.name : 'First collection';
  const perch = onWeb
    ? { src: '/app/example.jpg', title: 'Lozenge Composition, Mondrian', why: 'Four colours and a lot of white, and none of it is decoration.' }
    : pool.find(w => /mondrian|lozenge/i.test(w.title) || /mondrian/i.test(w.file || '')) ?? pool[0];

  const stepIndex = steps.indexOf(step);
  const next = () => { if (stepIndex < steps.length - 1) go(steps[stepIndex + 1]); else finish(); };
  const back = () => { if (stepIndex > 0) go(steps[stepIndex - 1]); };
  const go = (s: Step) => { setStep(s); setCur(null); setDone(false); setWhy(''); };
  const ensureProject = async (name: string) => {
    if (!state.projects.some(p => p.name === name) && validProjectName(name)) await call('createProject', name);
  };
  const pickCraft = async (id: string) => {
    const chosen = MAKES.find(m => m.id === id)!;
    const targetName = trimmedName && validProjectName(trimmedName) ? trimmedName : chosen.name;
    setMake(id);
    ensureProject(targetName).catch(() => {});
    go('capture');
  };
  const continueWithName = async () => {
    const clean = trimmedName && validProjectName(trimmedName) ? trimmedName : RANDOM_NAMES[0];
    if (!trimmedName) setCustomName(clean);
    if (!make) setMake('visual');
    ensureProject(clean).catch(() => {});
    go('capture');
  };
  const randomizeName = () => {
    const nextName = RANDOM_NAMES[randIdx % RANDOM_NAMES.length];
    setRandIdx(i => (i + 1) % RANDOM_NAMES.length);
    setCustomName(nextName);
    nameRef.current?.focus();
  };
  const finish = async () => {
    forgetRun(state.account?.handle);
    const target = make || trimmedName || kept.length ? project : null;
    if (target) await ensureProject(target).catch(() => {});
    onDone(target);
  };

  // Focus goes to the step's primary field or heading, so keyboard navigation starts immediately.
  useEffect(() => {
    const mobile = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches;
    const target = box.current?.querySelector<HTMLElement>('#fr-why')
      ?? (!mobile ? box.current?.querySelector<HTMLElement>('#fr-collection-name') : null)
      ?? box.current?.querySelector<HTMLElement>('h1');
    target?.focus({ preventScroll: true });
    box.current?.scrollTo(0, 0);
  }, [step, cur, done]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  // Your own pictures: dropped, pasted or chosen.
  const use = (f: File | null | undefined) => {
    if (!f || !/^image\//.test(f.type)) return;
    const src = URL.createObjectURL(f), img = new Image();
    img.onload = () => { setCur({ work: { src, title: f.name.replace(/\.[^.]+$/, ''), w: img.naturalWidth, h: img.naturalHeight }, why: '' }); setDone(false); setWhy(''); fileOf.current.set(src, f); };
    img.src = src;
  };
  const fileOf = useRef(new Map<string, File>());
  useEffect(() => {
    if (step !== 'capture') return;
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])][0]; if (f) { e.preventDefault(); e.stopImmediatePropagation(); use(f); } };
    window.addEventListener('paste', paste, true);
    return () => window.removeEventListener('paste', paste, true);
  }, [step]);

  // Keep: saved at once, for real, with the why if there is one. An empty why still keeps it.
  const keep = async () => {
    if (!cur) return;
    const w = why.trim(), work = cur.work;
    const k: Kept = { work, why: w };
    setKept(list => [...list, k]); setDone(true);
    try {
      await ensureProject(project);
      const f = fileOf.current.get(work.src);
      let bytes: ArrayBuffer | Uint8Array | null = null, type = f?.type || 'image/png', ext = 'png';
      if (f) { bytes = await f.arrayBuffer(); ext = f.name.split('.').pop() || 'jpg'; }
      else if (work.svg || work.src.startsWith('data:image/svg+xml')) {
        bytes = await svgToPng(work.src, work.w ?? 800, work.h ?? 620);
        if (!bytes) {
          bytes = new TextEncoder().encode(work.svg ?? decodeURIComponent(work.src.replace(/^data:image\/svg+xml;charset=utf-8,/, '')));
          type = 'image/svg+xml'; ext = 'svg';
        }
      } else if (!onWeb && work.file) {
        bytes = await call<Uint8Array | null>('readMedia', work.file);
        if (/\.png$/i.test(work.file)) { type = 'image/png'; ext = 'png'; }
        else if (/\.webp$/i.test(work.file)) { type = 'image/webp'; ext = 'webp'; }
        else { type = 'image/jpeg'; ext = 'jpg'; }
      } else {
        const blob = await (await fetch(work.src)).blob();
        bytes = await blob.arrayBuffer(); type = blob.type || 'image/jpeg'; ext = type.includes('webp') ? 'webp' : type.includes('png') ? 'png' : 'jpg';
      }
      if (!bytes) return;
      const made = await call<Entry | null>('keepPicture', project, f?.name ?? `${work.title || 'Item'}.${ext}`, bytes, type, w);
      if (made) { k.id = made.id; setKept(list => list.map(x => x === k ? { ...k } : x)); }
    } catch { /* it is shown here all the same; the project says what was kept */ }
  };

  const whys = kept.map(k => k.why).filter(Boolean);
  const standard = useMemo(() => step === 'standard' ? firstStandard(project, whys) : null, [step, project, whys.join('\n')]);
  const [offerText, setOfferText] = useState('');
  useEffect(() => { if (standard?.offered) { setOfferText(standard.text); setOfferKept(false); } }, [standard?.text, standard?.offered]);
  const keepOffered = async () => {
    const clean = (offerText || standard?.text || '').trim();
    if (!clean) return;
    await call('saveSettings', { memory: addOwn(cleanEdits(state.settings.memory), clean, iso(new Date()), project) });
    setOfferKept(true);
  };

  // Craft-matched starters: Visual collections blend curated classic prints from the example pool; every other craft gets bespoke studies.
  const craftId = selectedMake?.craft ?? make;
  const craftStarters: Work[] = useMemo(() => {
    const bespoke: Work[] = startersFor(craftId).map(s => ({ src: s.src, title: s.title, hint: s.hint, w: s.w, h: s.h, svg: s.svg }));
    if ((craftId === 'art' || !craftId) && pool.length) {
      const curated = [...pool.filter(w => PREFERRED_ART.test(w.file || w.src)), ...pool.filter(w => !PREFERRED_ART.test(w.file || w.src))];
      return [...curated.slice(0, 4), ...bespoke.slice(0, 2)];
    }
    return bespoke;
  }, [craftId, pool]);
  const used = new Set(kept.map(k => k.work.src));
  const picks = craftStarters.filter(w => !used.has(w.src)).slice(0, 6);
  const n = kept.length;
  const appearance = state.settings.appearance ?? 'system';
  const isPhone = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches;

  return (
    <div className={`fr fr-v2 ${over ? 'dropping' : ''}`} role="dialog" aria-modal="true" aria-label="Welcome to Ghast" ref={box} data-step={step}
      onDragOver={e => { if (step === 'capture' && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={e => { if (step !== 'capture') return; e.preventDefault(); e.stopPropagation(); setOver(false); use(e.dataTransfer.files[0]); }}>
      <header className="fr-top">
        <span className="fr-brand"><Mark size={18} />Ghast</span>
        <div className="fr-prog" aria-hidden="true">
          {steps.map((s, i) => <i key={s} className={i === stepIndex ? 'on' : i < stepIndex ? 'past' : ''} />)}
        </div>
        <div className="fr-top-acts">
          {stepIndex > 0 && <button type="button" className="fr-skip" onClick={back}>Back</button>}
          <button type="button" className="fr-skip" onClick={step === 'standard' ? finish : next}>{step === 'standard' ? 'Done' : 'Skip'}</button>
        </div>
      </header>
      <div className="fr-body" key={step + (cur ? 'c' : '') + (done ? 'd' : '')}>
        {step === 'welcome' && perch && (
          <section className="fr-si">
            <figure className="fr-work">
              <div className="fr-frame">
                <img src={perch.src} alt={perch.title} />
              </div>
              <figcaption><p className="fr-why-plain">{perch.why}</p><span>{perch.title}</span></figcaption>
            </figure>
            <div className="fr-form">
              <h1 tabIndex={-1}>keep what moves you.</h1>
              <p className="fr-sub">A calm place for images, films, links, and notes — private by default, free to export anytime.</p>
              <div className="fr-acts">
                <button type="button" className="fr-btn" onClick={next}>Start</button>
                {onAccount && <button type="button" className="fr-link" onClick={() => { onAccount(); }}>I have an account</button>}
              </div>
              <p className="fr-pledge">Free forever · 10 GB synced · $0.05/GB/mo extra</p>
            </div>
          </section>
        )}
        {step === 'welcome' && !perch && (
          <section className="fr-q">
            <h1 tabIndex={-1}>keep what moves you.</h1>
            <p className="fr-sub center">A calm place for images, films, links, and notes — private by default, free to export anytime.</p>
            <div className="fr-acts center"><button type="button" className="fr-btn" onClick={next}>Start</button></div>
            <p className="fr-pledge center">Free forever · 10 GB synced · $0.05/GB/mo extra</p>
          </section>
        )}

        {step === 'make' && (
          <section className="fr-q">
            <h1 tabIndex={-1}>name your first collection.</h1>
            <p className="fr-sub center">Give your first collection a name, or pick a starting point below.</p>

            <div className="fr-name-stage">
              <label className="sr" htmlFor="fr-collection-name">First collection name</label>
              <input
                id="fr-collection-name"
                ref={nameRef}
                className="fr-name-input"
                type="text"
                maxLength={60}
                placeholder="Field Notes"
                value={customName}
                onChange={e => setCustomName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    continueWithName();
                  }
                }}
              />
              <div className="fr-name-tools">
                <button type="button" className="fr-rand-pill" onClick={randomizeName}>
                  <Icon d={REFRESH_ICON} size={14} />
                  <span>Randomize</span>
                </button>
                {trimmedName && (
                  <div className="fr-enter-row">
                    <button type="button" className="fr-btn fr-continue-pill" onClick={continueWithName}>Continue</button>
                    <span className="fr-enter-hint">Press Enter</span>
                  </div>
                )}
              </div>
            </div>

            <div className="fr-crafts-wrap">
              <p className="fr-section-lbl">Or start from what you collect</p>
              <div className="fr-choices" role="group" aria-label="What are you collecting?">
                {MAKES.map(m => (
                  <button key={m.id} type="button" className={`fr-soft${make === m.id ? ' on' : ''}`} onClick={() => pickCraft(m.id)}>
                    <span className="fr-craft-ico" aria-hidden="true">
                      <Icon d={m.icon} size={15} />
                    </span>
                    <div className="fr-craft-copy">
                      <b>{m.name}</b>
                      <span>{m.note}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {!isPhone && (
              <div className="fr-paper-strip" role="radiogroup" aria-label="Paper theme">
                <span className="fr-paper-lbl">Paper</span>
                {PAPER_SWATCHES.map(sw => (
                  <button key={sw.id} type="button" role="radio" aria-checked={appearance === sw.id} className={`fr-chip-sw${appearance === sw.id ? ' on' : ''}`} onClick={() => call('saveSettings', { appearance: sw.id })}>
                    <i style={{ background: sw.bg, boxShadow: `inset 0 0 0 1px ${sw.ink}26` }} /><span>{sw.name}</span>
                  </button>
                ))}
                <button type="button" role="radio" aria-checked={appearance === 'system'} className={`fr-chip-sw${appearance === 'system' ? ' on' : ''}`} onClick={() => call('saveSettings', { appearance: 'system' })}><span>System</span></button>
              </div>
            )}
            <p className="fr-pledge center">Free forever · 10 GB synced · $0.05/GB/mo extra</p>
          </section>
        )}

        {step === 'capture' && (
          <section className="fr-capture">
            <div className="fr-cap-head">
              <h1 tabIndex={-1}>{n ? ['', 'one why kept.', 'two whys kept.', 'three whys kept.'][Math.min(n, 3)] : 'pick what catches your eye.'}</h1>
              {!cur && (
                <p className="fr-sub">
                  Choose a starter for <b>{project}</b>, drop an image, paste, or{' '}
                  <button type="button" className="fr-inline-link" onClick={() => file.current?.click()}>choose a file</button>.
                </p>
              )}
              <input ref={file} type="file" accept="image/*" hidden onChange={e => use(e.target.files?.[0])} />
            </div>
            {!cur ? (
              <div className="fr-drop">
                <div className="fr-pick" role="group" aria-label={`Starters for ${project}`}>
                  {picks.map(w => (
                    <button key={w.src} type="button" onClick={() => { setCur({ work: w, why: '' }); setDone(false); setWhy(''); }} aria-label={w.title}>
                      <img src={w.src} alt={w.title} />
                      <span className="fr-pick-cap" aria-hidden="true">{w.title}</span>
                    </button>
                  ))}
                </div>
                {/* Once something is kept there is always a way on, whether or not another is picked. */}
                {n > 0 && <div className="fr-acts fr-enough">
                  {n >= 2 ? <button type="button" className="fr-btn" onClick={() => go('standard')}>See what they add up to</button> : <button type="button" className="fr-link" onClick={() => go('standard')}>That’s enough</button>}
                </div>}
              </div>
            ) : (
              <div className="fr-cap">
                <figure className="fr-land"><img src={cur.work.src} alt={cur.work.title} /></figure>
                <div className="fr-side">
                  <p className="fr-item-title">{cur.work.title}</p>
                  {done ? <p className="fr-said">{kept[kept.length - 1]?.why || <span className="quiet">Kept in {project}.</span>}</p>
                    : <>
                      <label className="sr" htmlFor="fr-why">Add a note (optional)</label>
                      <textarea id="fr-why" rows={3} placeholder={cur.work.hint ? `Optional note — e.g. ${cur.work.hint}` : 'Add a line if you like (optional)'} spellCheck={false} value={why} onChange={e => setWhy(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); keep(); } }} />
                      <span className="fr-enter-hint">Press Enter to keep — a note is always optional</span>
                    </>}
                  {done ? (
                    <div className="fr-acts fr-pin-bottom">
                      {n < 3 && <button type="button" className={n >= 2 ? 'fr-soft-pill' : 'fr-btn'} onClick={() => { setCur(null); setDone(false); }}>Keep another</button>}
                      {n >= 2 && <button type="button" className="fr-btn" onClick={() => go('standard')}>See what they add up to</button>}
                      {n < 2 && <button type="button" className="fr-link" onClick={() => go('standard')}>That’s enough</button>}
                    </div>
                  ) : (
                    <div className="fr-acts fr-pin-bottom">
                      <button type="button" className="fr-btn" onClick={keep}>Keep</button>
                      <button type="button" className="fr-link" onClick={() => setCur(null)}>Another item</button>
                    </div>
                  )}
                </div>
              </div>
            )}
            {kept.length > (done ? 1 : 0) && (
              <div className="fr-kept">
                {(done ? kept.slice(0, -1) : kept).map((k, i) => (
                  <figure key={i}><img src={k.work.src} alt={k.work.title} />{k.why && <figcaption className="why">{k.why}</figcaption>}</figure>
                ))}
              </div>
            )}
          </section>
        )}

        {step === 'standard' && (
          <section className="fr-std">
            {standard && !standard.offered ? (
              <><p className="fr-lbl">Your first principle</p><h1 className="fr-line" tabIndex={-1}>{standard.text}</h1><p className="fr-from">Emerged from {standard.from} notes in {project}</p></>
            ) : standard?.offered ? (
              <>
                <p className="fr-lbl">These {standard.from} notes share a thread. Keep it as a principle?</p>
                {offerKept
                  ? <><h1 className="fr-line" tabIndex={-1}>{offerText || standard.text}</h1><p className="fr-from">Kept in {project}’s Standards</p></>
                  : <>
                    <h1 className="sr" tabIndex={-1}>Make it a principle</h1>
                    <textarea className="fr-offer-edit" rows={2} aria-label="Principle wording" value={offerText} onChange={e => setOfferText(e.target.value)} />
                    <div className="fr-acts"><button type="button" className="fr-soft-pill" disabled={!offerText.trim()} onClick={keepOffered}>Make it a principle</button></div>
                  </>}
              </>
            ) : whys.length ? (
              <><p className="fr-lbl">First note kept</p><h1 className="fr-line" tabIndex={-1}>{whys[0]}</h1><p className="fr-from">Add more notes whenever you want, and patterns will start to surface in {project}.</p></>
            ) : (
              <><p className="fr-lbl">Your space is open</p><h1 className="fr-line" tabIndex={-1}>{project} is set up.</h1><p className="fr-from">Save anything freely. Add a short note whenever something clicks — never required.</p></>
            )}

            {kept.length > 0 && (
              <div className="fr-kept">
                {kept.map((k, i) => <figure key={i}><img src={k.work.src} alt={k.work.title} />{k.why && <figcaption className="why">{k.why}</figcaption>}</figure>)}
              </div>
            )}

            <div className="fr-tip">
              <div className="fr-tip-copy">
                <b>{isPhone ? 'Add Ghast to your Home Screen' : 'Save from anywhere with the browser extension'}</b>
                <span>{isPhone ? 'Open Share → Add to Home Screen for instant full-screen collecting on the go.' : 'Save images, links, and optional notes from any tab — or paste directly into your library anytime.'}</span>
              </div>
              {!isPhone && (
                <a className="fr-tip-link" href="https://ghast-site.eoinfr7.workers.dev/downloads/ghast-extension.zip" target="_blank" rel="noopener">Download (.zip)</a>
              )}
            </div>

            <div className="fr-acts fr-pin-bottom">
              <button type="button" className="fr-btn" onClick={finish}>{make || trimmedName || kept.length ? `Open ${project}` : 'Open my library'}</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Where an unfinished first run stood: its step, what was made, optional custom name, and what was kept. One per account, in this browser. */
interface Run { step: Step; make: string | null; name?: string; kept: Kept[] }
const runKey = (handle?: string) => `ghast.firstrun.${handle || 'here'}`;
export function loadRun(handle?: string): Run | null {
  try { const r = JSON.parse(localStorage.getItem(runKey(handle)) ?? 'null'); return r && typeof r.step === 'string' && Array.isArray(r.kept) ? r : null; } catch { return null; }
}
function saveRun(handle: string | undefined, r: Run) { try { localStorage.setItem(runKey(handle), JSON.stringify(r)); } catch { /* not kept: it starts again */ } }
function forgetRun(handle?: string) { try { localStorage.removeItem(runKey(handle)); } catch { /* nothing kept */ } }
