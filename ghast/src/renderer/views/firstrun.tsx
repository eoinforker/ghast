import { useEffect, useMemo, useRef, useState } from 'react';
import { Appearance } from '../../core/look';
import { buildStandards } from '../../core/standards';
import { Entry, newEntry, validProjectName } from '../../core/types';
import { AppState, call, media, onWeb } from '../api';
import { Avatar, AvatarPicker } from '../avatar';
import { I, Icon, Mark, Mascot } from '../parts';

/**
 * The first run, in Ghast's own editorial voice: welcome, making it yours (badge/photo + visual paper swatches
 * with a live studio sheet preview), what you make (crisp hairline tiles), the act shown once, your own first
 * captures from a paper contact sheet, and the first standard they add up to.
 * Every step can be skipped (Skip, or Escape to leave), works cleanly by keyboard on desktop and by thumb on phones,
 * and respects reduced motion.
 */
export type Step = 'welcome' | 'you' | 'make' | 'demo' | 'capture' | 'standard';
export interface MakeItem { id: string; name: string; note: string; color: string; tint: string; icon: string }
export const MAKES: MakeItem[] = [
  { id: 'posters', name: 'Posters and print', note: 'Layout, ink & paper', color: '#c2410c', tint: 'rgba(194, 65, 12, .11)', icon: 'M3 2.5h10v11H3ZM5.5 5.5h5M5.5 8h5M5.5 10.5h3' },
  { id: 'interfaces', name: 'Interfaces', note: 'Flows, states & craft', color: '#1d4ed8', tint: 'rgba(29, 78, 216, .11)', icon: 'M2 3.5h12v9H2ZM2 6.5h12M6 6.5v6' },
  { id: 'type', name: 'Type', note: 'Letters & proportion', color: '#a16207', tint: 'rgba(161, 98, 7, .12)', icon: 'M3 13 6.8 3h.4L11 13M4.4 9.5h5.2M11.5 13h2' },
  { id: 'brand', name: 'A brand', note: 'Identity & voice', color: '#0c7a57', tint: 'rgba(12, 122, 87, .12)', icon: 'M8 2.2 13.5 8 8 13.8 2.5 8ZM8 6.2v3.6M6.2 8h3.6' },
  { id: 'art', name: 'Art', note: 'Studies & references', color: '#be185d', tint: 'rgba(190, 24, 93, .11)', icon: 'M8 2.5a5.5 5.5 0 1 0 5.5 5.5c0-1.1-.8-1.8-1.8-1.8h-1a1.5 1.5 0 0 1-1.5-1.5v-.7A1.5 1.5 0 0 0 8 2.5ZM5.4 7h.01M7.8 5.2h.01M5.8 10h.01' },
  { id: 'garden', name: 'A digital garden', note: 'Notes, links & essays', color: '#15803d', tint: 'rgba(21, 128, 61, .12)', icon: 'M8 13.5V7M8 8.5c0-3 2.3-5 5-5 0 2.7-2 5-5 5ZM8 9.5c0-2.6-2-4.3-4.5-4.3 0 2.4 1.8 4.3 4.5 4.3Z' },
  { id: 'spaces', name: 'Spaces', note: 'Light & materials', color: '#475569', tint: 'rgba(71, 85, 105, .13)', icon: 'M3.5 13.5V7a4.5 4.5 0 0 1 9 0v6.5M2 13.5h12M6.5 13.5v-3h3v3' },
  { id: 'film', name: 'Film', note: 'Frames & pacing', color: '#4338ca', tint: 'rgba(67, 56, 202, .11)', icon: 'M2.5 3.5h11v9h-11ZM5 3.5v9M11 3.5v9M2.5 6.5H5M2.5 9.5H5M11 6.5h2.5M11 9.5h2.5' },
];
const PAPER_SWATCHES: { id: Exclude<Appearance, 'system' | 'custom'>; name: string; bg: string; ink: string; accent: string }[] = [
  { id: 'light', name: 'Light', bg: '#ffffff', ink: '#111111', accent: '#0c7a57' },
  { id: 'dark', name: 'Dark', bg: '#0d0d0d', ink: '#f0f0ed', accent: '#3ddba4' },
  { id: 'dusk', name: 'Dusk', bg: '#161b26', ink: '#edf0f7', accent: '#e6a253' },
  { id: 'dawn', name: 'Dawn', bg: '#f4ede1', ink: '#221c16', accent: '#a63e1e' },
];
const DEMO_WHY = 'Red, yellow, blue and black, used as information. Every colour has a job.';
const PREFERRED_PICKS = /byrne|dow-lily|hokusai-summit|delany|dow-sky-1|beardsley|aubin|harris/i;
const ROOM_ICON = 'M3.5 14V7.5a4.5 4.5 0 0 1 9 0V14M2 14h12M6.5 14v-3.5h3V14';
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise(r => setTimeout(r, still() ? 0 : ms));

interface Work { src: string; title: string; why?: string; w?: number; h?: number; file?: string }
interface Kept { work: Work; why: string; id?: string }

/** A few real works to pick from: the example's own pictures. In a browser, the small copies the page serves. */
function usePool(state: AppState): Work[] {
  const [web, setWeb] = useState<Work[]>([]);
  useEffect(() => {
    if (!onWeb) return;
    fetch('/app/example/glasshouse.json').then(r => r.ok ? r.json() : []).then((list: Entry[]) => setWeb(list.filter(e => e.imageFile).map(e => ({
      src: `/app/example/${e.imageFile!.replace(/^demo-/, '').replace(/\.\w+$/, '.webp')}`, title: e.title || e.label || '', why: e.rationale, w: e.width, h: e.height, file: e.imageFile })))).catch(() => {});
  }, []);
  return useMemo(() => onWeb ? web : state.entries.filter(e => e.example && e.imageFile && /\.(jpe?g|png|webp)$/i.test(e.imageFile)).map(e => ({ src: media(e.imageFile!), title: e.title || e.label || '', why: e.rationale, w: e.width, h: e.height, file: e.imageFile })), [web, state.entries]);
}

/** The first standard, from the whys kept: the Standards page's own logic over these captures, or none yet. */
export function firstStandard(project: string, whys: string[]): { text: string; from: number } | null {
  const now = Date.now();
  const entries = whys.map((w, i) => { const e = newEntry('capture', project, new Date(now - (whys.length - i) * 60_000)); e.rationale = w; e.imageFile = `first-${i}.jpg`; e.origin = 'manual'; return e; });
  const s = buildStandards({ entries, projects: [{ name: project }], scope: project, audience: 'self', now });
  const p = s.principles.find(x => !x.struck && x.cites.length >= 2) ?? null;
  return p ? { text: p.text, from: p.cites.length } : null;
}

export function FirstRun({ state, welcome, onAccount, onDone }: { state: AppState; welcome: boolean; onAccount?: () => void; onDone: (project: string | null) => void }) {
  const steps: Step[] = welcome ? ['welcome', 'you', 'make', 'demo', 'capture', 'standard'] : ['you', 'make', 'demo', 'capture', 'standard'];
  // Each step and each thing kept is written down as it happens, so a reload (a phone on a bus) picks up where it was.
  const saved = useMemo(() => loadRun(state.account?.handle), []);
  const [step, setStep] = useState<Step>(saved && steps.includes(saved.step) ? saved.step : steps[0]);
  const [make, setMake] = useState<string | null>(saved?.make ?? null);
  const [kept, setKept] = useState<Kept[]>(() => (saved?.kept ?? []).map(k => {
    // A picture of the person's own was only on the page; once kept, it is drawn from the archive.
    const e = k.id ? state.entries.find(x => x.id === k.id) : null;
    return { ...k, work: { ...k.work, src: k.work.src.startsWith('blob:') && e?.imageFile ? media(e.imageFile) : k.work.src } };
  }).filter(k => !k.work.src.startsWith('blob:')));
  useEffect(() => { saveRun(state.account?.handle, { step, make, kept: kept.map(k => ({ work: k.work, why: k.why, id: k.id })) }); }, [step, make, kept]);
  const [cur, setCur] = useState<Kept | null>(null);
  const [done, setDone] = useState(false);
  const [why, setWhy] = useState('');
  const [over, setOver] = useState(false);
  const pool = usePool(state);
  const box = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const project = make ? MAKES.find(m => m.id === make)!.name : 'First project';
  const demo = pool.find(w => /euclid|byrne/i.test(w.title) || /byrne/i.test(w.file || '')) ?? pool[0];
  const perch = onWeb
    ? { src: '/app/example.jpg', title: 'Lozenge Composition, Mondrian', why: 'Four colours and a lot of white, and none of it is decoration.' }
    : pool.find(w => /mondrian|lozenge/i.test(w.title) || /mondrian/i.test(w.file || '')) ?? pool[0];

  const stepIndex = steps.indexOf(step);
  const next = () => { if (stepIndex < steps.length - 1) go(steps[stepIndex + 1]); else finish(); };
  const back = () => { if (stepIndex > 0) go(steps[stepIndex - 1]); };
  const go = (s: Step) => { setStep(s); setCur(null); setDone(false); setWhy(''); };
  const finish = () => { forgetRun(state.account?.handle); onDone(kept.length ? project : null); };

  // Focus goes to the step's field (on desktop) or heading, so a screen reader hears where it is and the keyboard starts there.
  useEffect(() => {
    const fine = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
    const el = box.current?.querySelector<HTMLElement>('#fr-why')
      ?? (fine ? box.current?.querySelector<HTMLElement>('.fr-you .av-name') : null)
      ?? box.current?.querySelector<HTMLElement>('h1');
    el?.focus({ preventScroll: true });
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
      if (!state.projects.some(p => p.name === project) && validProjectName(project)) await call('createProject', project);
      const f = fileOf.current.get(work.src);
      let bytes: ArrayBuffer | Uint8Array | null = null, type = f?.type || 'image/jpeg';
      if (f) { bytes = await f.arrayBuffer(); }
      else if (!onWeb && work.file) {
        bytes = await call<Uint8Array | null>('readMedia', work.file);
        if (/\.png$/i.test(work.file)) type = 'image/png'; else if (/\.webp$/i.test(work.file)) type = 'image/webp';
      } else {
        const blob = await (await fetch(work.src)).blob();
        bytes = await blob.arrayBuffer(); type = blob.type || type;
      }
      if (!bytes) return;
      const made = await call<Entry | null>('keepPicture', project, f?.name ?? `${work.title || 'Picture'}.jpg`, bytes, type, w);
      if (made) { k.id = made.id; setKept(list => list.map(x => x === k ? { ...k } : x)); }
    } catch { /* it is shown here all the same; the library says what was kept */ }
  };
  const whys = kept.map(k => k.why).filter(Boolean);
  const standard = useMemo(() => step === 'standard' ? firstStandard(project, whys) : null, [step]);
  const used = new Set(kept.map(k => k.work.src));
  const avail = pool.filter(w => !used.has(w.src) && w.src !== demo?.src && w.src !== perch?.src);
  const picks = [...avail.filter(w => PREFERRED_PICKS.test(w.file || w.src)), ...avail.filter(w => !PREFERRED_PICKS.test(w.file || w.src))].slice(0, 6);
  const n = kept.length;
  const prof = state.settings.profile;
  const displayName = prof?.name || state.account?.name || '';
  const appearance = state.settings.appearance ?? 'system';

  return (
    <div className={`fr ${over ? 'dropping' : ''}`} role="dialog" aria-modal="true" aria-label="Welcome to Ghast" ref={box} data-step={step}
      onDragOver={e => { if (step === 'capture' && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={e => { if (step !== 'capture') return; e.preventDefault(); e.stopPropagation(); setOver(false); use(e.dataTransfer.files[0]); }}>
      <header className="fr-top">
        <span className="fr-brand"><Mark size={19} />Ghast</span>
        <div className="fr-prog" aria-hidden>
          {steps.map((s, i) => <i key={s} className={i === stepIndex ? 'on' : i < stepIndex ? 'past' : ''} />)}
        </div>
        <div className="fr-top-acts">
          {stepIndex > 0 && <button className="fr-skip" onClick={back}>Back</button>}
          <button className="fr-skip" onClick={step === 'standard' ? finish : next}>{step === 'standard' ? 'Done' : 'Skip'}</button>
        </div>
      </header>
      <div className="fr-body" key={step + (cur ? 'c' : '') + (done ? 'd' : '')}>
        {step === 'welcome' && perch && (
          <section className="fr-si">
            <figure className="fr-work">
              <div className="fr-frame">
                <img src={perch.src} alt={perch.title} />
                <span className="fr-perch"><Mascot /></span>
              </div>
              <figcaption><i className="why">{perch.why}</i><span>{perch.title}</span></figcaption>
            </figure>
            <div className="fr-form">
              <h1 tabIndex={-1}>keep why you made it that way.</h1>
              <p className="fr-pledge">Local-first archive for what you make and collect. No feeds, no follower counts, no ads. Export everything anytime.</p>
              <div className="fr-welcome-acts">
                <button className="fr-btn" onClick={next}>Start</button>
                {onAccount && <button className="fr-link" onClick={() => { onAccount(); }}>I have an account</button>}
              </div>
            </div>
          </section>
        )}
        {step === 'welcome' && !perch && (
          <section className="fr-q">
            <h1 tabIndex={-1}>keep why you made it that way.</h1>
            <p className="fr-pledge center">Local-first archive for what you make and collect. No feeds, no follower counts, no ads. Export everything anytime.</p>
            <div className="fr-acts center"><button className="fr-btn" onClick={next}>Start</button></div>
          </section>
        )}

        {step === 'you' && (
          <section className="fr-you" onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229 && e.target instanceof HTMLInputElement && e.target.classList.contains('av-name')) {
              e.preventDefault();
              next();
            }
          }}>
            <div className="fr-you-ctrl">
              <h1 tabIndex={-1}>make it yours.</h1>
              <p className="fr-sub">Choose a badge or photo, and pick the paper you like working on.</p>

              <AvatarPicker handle={state.account?.handle ?? ''} name={displayName} picture={prof?.picture} preset={prof?.avatarPreset}
                onChange={patch => call('saveSettings', { profile: patch })} />

              <div className="fr-look">
                <div className="fr-look-head">
                  <span className="fr-look-lbl">Paper</span>
                  <button type="button" className={`fr-sys ${appearance === 'system' ? 'on' : ''}`}
                    aria-pressed={appearance === 'system'}
                    onClick={() => call('saveSettings', { appearance: 'system' })}>Match system</button>
                </div>
                <div className="fr-papers" role="radiogroup" aria-label="Appearance">
                  {PAPER_SWATCHES.map(sw => (
                    <button key={sw.id} type="button" role="radio" aria-checked={appearance === sw.id}
                      className={`fr-paper ${appearance === sw.id ? 'on' : ''}`}
                      onClick={() => call('saveSettings', { appearance: sw.id })}>
                      <span className="fr-sw" style={{ background: sw.bg }}>
                        <i className="fr-sw-bar" style={{ background: sw.ink }} />
                        <i className="fr-sw-dot" style={{ background: sw.accent }} />
                      </span>
                      <span className="fr-sw-name">{sw.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="fr-acts fr-pin-bottom">
                <span className="fr-go-wrap">
                  <button className="fr-btn" onClick={next}>Continue</button>
                  <kbd className="fr-kbd" aria-hidden="true">Enter ↵</kbd>
                </span>
                <button className="fr-link" onClick={next}>Skip for now</button>
              </div>
              <p className="fr-pledge">Local-first. No feeds, no follower counts, no ads. Export everything anytime.</p>
            </div>

            <div className="fr-you-stage" aria-hidden>
              <div className="fr-sheet">
                <div className="fr-sheet-head">
                  <Avatar handle={state.account?.handle ?? ''} kept={0} size={44} picture={prof?.picture} preset={prof?.avatarPreset} name={displayName} />
                  <div>
                    <b>{displayName || (state.account ? `@${state.account.handle}` : 'You')}</b>
                    <span>Personal archive · On this device</span>
                  </div>
                </div>
                <div className="fr-sheet-grid">
                  {perch && (
                    <figure className="fr-sheet-print">
                      <img src={perch.src} alt="" />
                      <figcaption className="why">{perch.why}</figcaption>
                    </figure>
                  )}
                  <div className="fr-sheet-note">
                    <p>Keep the turns, not every step. What still feels right a week later becomes a standard.</p>
                    <span className="why">Why I keep a studio log.</span>
                  </div>
                </div>
                <div className="fr-dock-prev">
                  <span className="fr-dp on"><Mark size={16} /><em>Library</em></span>
                  <span className="fr-dp"><Icon d={I.folder} size={16} /><em>Glasshouse</em></span>
                  <span className="fr-dp"><Icon d={ROOM_ICON} size={16} /><em>Rooms</em></span>
                  <span className="fr-dp me"><Avatar handle={state.account?.handle ?? ''} kept={0} size={16} picture={prof?.picture} preset={prof?.avatarPreset} name={displayName} /><em>You</em></span>
                </div>
              </div>
            </div>
          </section>
        )}

        {step === 'make' && (
          <section className="fr-q">
            <h1 tabIndex={-1}>what do you make?</h1>
            <p className="fr-sub center">We’ll start your first project with it — you can rename or add more anytime.</p>
            <div className="fr-choices" role="group" aria-label="What do you make?">
              {MAKES.map(m => (
                <button key={m.id} className="fr-soft" onClick={() => { setMake(m.id); go('demo'); }}>
                  <span className="fr-craft-ico" style={{ background: m.tint, color: m.color }} aria-hidden="true">
                    <Icon d={m.icon} size={16} />
                  </span>
                  <div className="fr-craft-copy">
                    <b>{m.name}</b>
                    <span>{m.note}</span>
                  </div>
                </button>
              ))}
            </div>
            <div className="fr-acts center"><button className="fr-link" onClick={next}>Skip</button></div>
          </section>
        )}

        {step === 'demo' && <Demo work={demo} onNext={next} />}

        {step === 'capture' && (
          <section className="fr-capture">
            <div className="fr-cap-head">
              <h1 tabIndex={-1}>{n ? ['', 'one why kept.', 'two whys kept.', 'three whys kept.'][Math.min(n, 3)] : 'your turn.'}</h1>
              {!cur && (
                <p className="fr-sub">
                  Pick a reference below, drop a picture, paste one, or{' '}
                  <button type="button" className="fr-inline-link" onClick={() => file.current?.click()}>choose a file</button>.
                </p>
              )}
              <input ref={file} type="file" accept="image/*" hidden onChange={e => use(e.target.files?.[0])} />
            </div>
            {!cur ? (
              <div className="fr-drop">
                <div className="fr-pick" role="group" aria-label="Pick a work">
                  {picks.map(w => (
                    <button key={w.src} onClick={() => { setCur({ work: w, why: '' }); setDone(false); setWhy(''); }} aria-label={w.title}>
                      <img src={w.src} alt="" />
                    </button>
                  ))}
                </div>
                {/* Once something is kept there is always a way on, whether or not another is picked. */}
                {n > 0 && <div className="fr-acts fr-enough">
                  {n >= 2 ? <button className="fr-btn" onClick={() => go('standard')}>See what they add up to</button> : <button className="fr-link" onClick={() => go('standard')}>That’s enough</button>}
                </div>}
              </div>
            ) : (
              <div className="fr-cap">
                <figure className="fr-land"><img src={cur.work.src} alt={cur.work.title} /></figure>
                <div className="fr-side">
                  {done ? <p className="fr-said inked">{kept[kept.length - 1]?.why || <span className="quiet">Kept, without a why.</span>}</p>
                    : <><label className="sr" htmlFor="fr-why">Why this?</label><textarea id="fr-why" rows={2} placeholder="Why this?" spellCheck={false} value={why} onChange={e => setWhy(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); keep(); } }} /></>}
                  <span className="fr-gh"><Mascot smile={done && !!kept[kept.length - 1]?.why} label={done ? 'The ghost smiles' : undefined} /></span>
                  {done ? (
                    <div className="fr-acts fr-pin-bottom">
                      {n < 3 && <button className={n >= 2 ? 'fr-soft-pill' : 'fr-btn'} onClick={() => { setCur(null); setDone(false); }}>Keep another</button>}
                      {n >= 2 && <button className="fr-btn" onClick={() => go('standard')}>See what they add up to</button>}
                      {n < 2 && <button className="fr-link" onClick={() => go('standard')}>That’s enough</button>}
                    </div>
                  ) : (
                    <div className="fr-acts fr-pin-bottom">
                      <button className="fr-btn" onClick={keep}>Keep</button>
                      <button className="fr-link" onClick={() => setCur(null)}>Another picture</button>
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
            {standard ? <><p className="fr-lbl">Your first standard</p><h1 className="fr-line inked" tabIndex={-1}>{standard.text}</h1><p className="fr-from">from {standard.from} whys</p></>
              : whys.length ? <><p className="fr-lbl">Said once</p><h1 className="fr-line inked" tabIndex={-1}>{whys[0]}</h1><p className="fr-from">Say it again in another why, and it becomes a standard.</p></>
              : <><p className="fr-lbl">Your standards</p><h1 className="fr-line inked" tabIndex={-1}>They come from your whys.</h1><p className="fr-from">Keep a few things with a line each, and they add up here.</p></>}
            {kept.length > 0 && (
              <div className="fr-kept">
                {kept.map((k, i) => <figure key={i}><img src={k.work.src} alt={k.work.title} />{k.why && <figcaption className="why">{k.why}</figcaption>}</figure>)}
              </div>
            )}
            <div className="fr-acts fr-pin-bottom"><button className="fr-btn" onClick={finish}>Open my library</button></div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Where an unfinished first run stood: its step, what was made, and what was kept. One per account, in this browser. */
interface Run { step: Step; make: string | null; kept: Kept[] }
const runKey = (handle?: string) => `ghast.firstrun.${handle || 'here'}`;
export function loadRun(handle?: string): Run | null {
  try { const r = JSON.parse(localStorage.getItem(runKey(handle)) ?? 'null'); return r && typeof r.step === 'string' && Array.isArray(r.kept) ? r : null; } catch { return null; }
}
function saveRun(handle: string | undefined, r: Run) { try { localStorage.setItem(runKey(handle), JSON.stringify(r)); } catch { /* not kept: it starts again */ } }
function forgetRun(handle?: string) { try { localStorage.removeItem(runKey(handle)); } catch { /* nothing kept */ } }

/** The act, once: a picture lands, and its why is typed under it and settles into ink. */
function Demo({ work, onNext }: { work?: Work; onNext: () => void }) {
  const [typed, setTyped] = useState(still() ? DEMO_WHY : '');
  const [inked, setInked] = useState(still());
  const why = work?.why && work.why.length < 70 ? work.why : DEMO_WHY;
  useEffect(() => {
    if (still()) { setTyped(why); setInked(true); return; }
    let live = true;
    (async () => {
      await wait(900);
      for (let i = 1; i <= why.length && live; i++) { setTyped(why.slice(0, i)); await wait(/[,.]/.test(why[i - 1]) ? 180 : 28); }
      await wait(300); if (live) setInked(true);
    })();
    return () => { live = false; };
  }, []);
  return (
    <section className="fr-demo">
      <h1 tabIndex={-1}>keep a picture, and say why in one line.</h1>
      <div className={`fr-stage ${typed ? 'typed' : ''} ${inked ? 'done' : ''}`} aria-hidden>
        {work && <figure className="fr-land"><img src={work.src} alt="" /></figure>}
        <p className="fr-field">{!typed && <span className="fr-ph">Why this?</span>}<span className={`fr-why ${inked ? 'inked' : ''}`}>{typed}</span><i className="fr-caret" /></p>
      </div>
      <p className="sr">A poster arrives, and its why is written under it: {why}</p>
      <div className="fr-acts center fr-pin-bottom"><button className="fr-btn" onClick={onNext}>Try it</button></div>
    </section>
  );
}
