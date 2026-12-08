import { useEffect, useMemo, useRef, useState } from 'react';
import { Step, after, allQuiet, before, blocksIn, canContinue, cleanName, counter, firstBlock, naming, resume, standing, tally } from '../../core/firstrun';
import { frontSays } from '../../core/front';
import { DoubleTap, KEYS, gestureKeys } from '../../core/gesture';
import { Entry, Settings, hasWhy, validProjectName } from '../../core/types';
import { AppState, call, ghast, media } from '../api';
import { Block, Icon, I, Mark } from '../parts';
import { useCover, workStyle } from '../cover';
import { MODES } from './sheets';

const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The first run. Nothing here is a claim about Ghast: each step is the
 * thing itself, done once. Name a project, put something in it, write one
 * why, choose how much Ghast does alone. The right-hand side is the
 * project taking shape, and it is what the window opens on at the end.
 */
export function Onboarding({ state, onDone }: { state: AppState; onDone: (project?: string, everything?: boolean) => void }) {
  const s = state.settings;
  const mac = state.platform === 'darwin';
  const key = mac ? '⌘' : 'Ctrl';
  const start = useMemo(() => resume(s.firstRun, state.projects, state.entries), []);
  const [step, setStep] = useState<Step>(start.step);
  const [project, setProject] = useState<string | undefined>(start.project);
  const [name, setName] = useState(start.project ?? '');
  const [made, setMade] = useState(!!start.made);
  const [note, setNote] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [whyID, setWhyID] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState('');
  const [taps, setTaps] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);

  const save = (patch: Partial<Settings>) => call('saveSettings', patch);
  const blocks = useMemo(() => blocksIn(state.entries, project), [state.entries, project]);
  // One block from an example project, a picture with a short why, to show on the first screen what Ghast keeps.
  const example = useMemo(() => {
    const ex = new Set(state.projects.filter(p => p.example).map(p => p.name));
    const fit = state.entries.filter(e => ex.has(e.project) && e.imageFile && hasWhy(e) && e.rationale.trim().length <= 90 && (e.width ?? 4) >= (e.height ?? 3));
    // The same slide the web's sign-in shows, where the example has it; otherwise its earliest such block.
    return fit.find(e => e.imageFile === 'demo-problem-slide.jpg') ?? fit.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
  }, []);
  const target = (whyID ? blocks.find(e => e.id === whyID) : null) ?? firstBlock(state.entries, project);
  const landed = !!whyID && !!target && hasWhy(target);
  const can = canContinue(step, { name, blocks: blocks.length }) && !busy;

  const go = (to: Step, p = project, m = made) => { setSaid(''); setNote(null); setStep(to); save({ firstRun: { step: to, project: p, made: m } }); };

  // Leaving is the last piece of motion: the sequence lifts away and the project is underneath.
  const leave = (open?: string) => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(async () => { onDone(open, allQuiet(blocks)); await save({ onboarded: true, firstRun: undefined }); }, still() ? 0 : 480);
  };

  const next = async () => {
    if (!can) return;
    if (step === 'name') {
      // Going back and changing the name renames the project this run made. One that was already there is only opened.
      const { name: n, do: what, made: m } = naming(name, { project, made }, state.projects);
      if (what === 'rename') await call('updateProject', project, { name: n });
      else if (what !== 'keep') await call('createProject', n);
      await save({ currentProject: n });
      setProject(n); setName(n); setMade(m);
      return go('first', n, m);
    }
    if (step === 'why' && !landed) {
      const text = why.trim();
      if (!text || !target) return;
      setWhyID(target.id);
      await call('update', target.id, { rationale: text });
      setTimeout(() => main.current?.focus(), 60);
      return;
    }
    if (step === 'ready') return leave(project);
    go(after(step, !!target));
  };
  const back = () => { if (note !== null) return setNote(null); if (step !== 'hello') go(before(step, !!target)); };

  // MARK: Putting the first thing in

  const capture = async () => { setSaid(''); if (await call('firstCapture') === 'screen') setSaid('screen'); };
  const bring = async (what: 'git' | 'folder' | 'files') => {
    if (!project || busy) return;
    setBusy(what); setSaid('');
    const r = what === 'git' ? await call('pickRepo', project) : what === 'folder' ? await call('pickWatchFolder', project) : await call('pickFiles', project);
    setBusy('');
    if (r?.error) setSaid(r.error);
    else if (what === 'git' && r && !r.added) setSaid('No commits were found there.');
    else if (what === 'folder' && r && !r.added) setSaid('That folder is empty for now. Ghast is following it, so whatever is saved there will come in.');
  };
  const keepNote = async () => {
    const text = (note ?? '').trim();
    if (!text || !project) return;
    await call('addNote', project, { kind: 'note', body: text });
    setNote(null);
  };
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const paths = [...e.dataTransfer.files].map(f => ghast.pathOf(f)).filter(Boolean);
    if (step === 'first' && project && paths.length) await call('importPaths', project, paths);
  };

  // When something lands, the way forward takes the focus.
  const count = useRef(blocks.length);
  useEffect(() => {
    if (blocks.length > count.current && step === 'first') {
      const t = setTimeout(() => main.current?.focus(), 60);
      count.current = blocks.length;
      return () => clearTimeout(t);
    }
    count.current = blocks.length;
  }, [blocks.length]);

  // The double tap, tried for real. Inside this window it needs no permission;
  // where Ghast is already listening everywhere, that listener does the work.
  useEffect(() => { if (step === 'first') { call('firstCaptureStep', true); return () => { call('firstCaptureStep', false); }; } }, [step]);
  useEffect(() => {
    if (step !== 'first') return;
    const keys = gestureKeys(state.platform);
    const code = (e: KeyboardEvent) => e.key === 'Meta' ? (e.location === 2 ? KEYS.metaRight : KEYS.metaLeft) : e.key === 'Control' ? (e.location === 2 ? KEYS.ctrlRight : KEYS.ctrlLeft) : 0;
    let clear: ReturnType<typeof setTimeout>;
    const tap = new DoubleTap(keys, () => { if (!state.doubleTap) capture(); });
    const down = (e: KeyboardEvent) => tap.keyDown(code(e), e.timeStamp);
    const up = (e: KeyboardEvent) => {
      if (keys.has(code(e))) { setTaps(t => Math.min(t + 1, 2)); clearTimeout(clear); clear = setTimeout(() => setTaps(0), 600); }
      tap.keyUp(code(e), e.timeStamp);
    };
    const mouse = () => tap.interrupt();
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('mousedown', mouse);
    return () => { clearTimeout(clear); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('mousedown', mouse); };
  }, [step, state.doubleTap, state.platform]);

  // Enter goes on, Escape goes back. Buttons and the note keep their own Enter.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === 'Escape') { e.preventDefault(); back(); }
      else if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !e.isComposing) { e.preventDefault(); next(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  // Each step starts with the keyboard where the work is.
  useEffect(() => {
    const t = setTimeout(() => (body.current?.querySelector<HTMLElement>('[data-first]') ?? main.current)?.focus(), 80);
    return () => clearTimeout(t);
  }, [step, note === null]);

  // A permission is granted in another window; look again when this one comes back.
  const waiting = mac && (!state.screenAccess || !state.accessibility);
  useEffect(() => {
    if (!waiting) return;
    const look = () => call('recheck');
    const t = setInterval(look, 2500);
    window.addEventListener('focus', look);
    return () => { clearInterval(t); window.removeEventListener('focus', look); };
  }, [waiting]);

  // Where the app in front can't be known, quiet and remind can't run; the step says so rather than offer them.
  const cant = state.front && !state.front.ok ? frontSays(state.front.why) : null;

  const screenNote = (what: string) => (
    <div className="ob-perm" role="note">
      <label>macOS asks first</label>
      <p><b>Screen Recording</b> is the permission that lets Ghast {what}. It looks at the screen then and at no other time, and the picture goes into the archive on this computer.</p>
      <div className="row"><button className="btn" onClick={() => { call('askScreen'); call('openScreenSettings'); }}>Open System Settings</button><span className="fine">macOS may reopen Ghast afterwards. Setup picks up here.</span></div>
    </div>
  );

  const pages: Record<Step, React.ReactNode> = {
    hello: <>
      <h1>Ghast keeps your design work, and the reasons behind it.</h1>
      <p>Screens, files, notes and git history, each with a line on why it was done that way. It all stays on this computer unless you sign in.</p>
      <p className="fine">Setting up takes a couple of minutes. It ends inside a project that already has something in it.</p>
    </>,
    name: <>
      <h1>What are you working on?</h1>
      <input className="ob-line" data-first autoFocus value={name} maxLength={60} placeholder="A name will do" aria-label="Project name" spellCheck={false} onChange={e => setName(e.target.value)} />
      <p>A project is one piece of work from start to finish. It can be renamed later, and there can be as many as needed.</p>
      {cleanName(name) && !validProjectName(cleanName(name)) && <p className="fine" role="status">A project can’t be called that. Any other name will do.</p>}
      {cleanName(name) !== project && state.projects.some(p => p.name === cleanName(name)) && <p className="fine" role="status">There is already a project called {cleanName(name)}. Setup will carry on inside it.</p>}
    </>,
    first: <>
      <h1>Add something to it.</h1>
      {blocks.length > 0 && <p className="ob-kept" role="status"><i className="live" />{tally(blocks)} in {project}. More can follow, or this is enough to go on.</p>}
      <div className="ob-capture">
        <div className="ob-keys" aria-hidden><kbd className={taps > 0 ? 'on' : ''}>{key}</kbd><kbd className={taps > 1 ? 'on' : ''}>{key}</kbd></div>
        <p>Double-tap {key}, then drag over anything on the screen.</p>
        <button className="btn" data-first={note === null && !blocks.length ? '' : undefined} onClick={capture}><Icon d={I.camera} size={14} />Capture an area</button>
      </div>
      {mac && (!state.screenAccess || said === 'screen') && screenNote('take the picture you drag')}
      {note === null ? (
        <div className="ob-opts">
          <label>Or bring in what already exists</label>
          <button className="ob-opt" disabled={!!busy} onClick={() => bring('git')}><Icon d={I.git} /><b>A git history</b><span>Every commit becomes a block, dated when it happened.</span></button>
          <button className="ob-opt" disabled={!!busy} onClick={() => bring('folder')}><Icon d={I.folder} /><b>A folder</b><span>Exports or renders. What is in it comes in, and what is saved there later follows.</span></button>
          <button className="ob-opt" disabled={!!busy} onClick={() => bring('files')}><Icon d={I.clip} /><b>Files</b><span>Pictures, recordings, notes. They can also be dropped on this window.</span></button>
          <button className="ob-opt" disabled={!!busy} onClick={() => setNote('')}><Icon d={I.note} /><b>A note</b><span>A line about where the work stands.</span></button>
        </div>
      ) : (
        <div className="ob-note">
          <textarea data-first autoFocus rows={3} value={note} placeholder="Where does it stand, in your words?" aria-label="A note" onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); keepNote(); } }} />
          <div className="row"><button className="btn quiet" onClick={() => setNote(null)}>Cancel</button><button className="btn" disabled={!note.trim()} onClick={keepNote}>Keep the note <kbd>{mac ? '⌘↵' : 'Ctrl ↵'}</kbd></button></div>
        </div>
      )}
      {said && said !== 'screen' && <p className="fine" role="status">{said}</p>}
    </>,
    why: <>
      <h1>{landed ? 'Kept, in your words.' : 'Why this one?'}</h1>
      {landed
        ? <p>It sits under the block from now on, and it goes along whenever the work is handed to an agent or told as a story.</p>
        : <textarea className="ob-line" data-first autoFocus rows={2} value={why} placeholder="Because…" aria-label="Why this one" onChange={e => setWhy(e.target.value.replace(/\n/g, ' '))} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); next(); } }} />}
      <p className={landed ? 'fine' : ''}>Ghast never writes a reason. It asks, about once a week, when the work is not in the way.</p>
      {!landed && <button className="ob-skip" onClick={() => go('rhythm')}>Not now</button>}
    </>,
    rhythm: <>
      <h1>How much should Ghast do on its own?</h1>
      {cant
        ? <div className="ob-perm" role="note"><label>On this computer</label><p><b>{cant.title}.</b> {cant.text}</p></div>
        : <p>Nobody remembers to document for long. This can be changed at any time from the dock.</p>}
      <Modes mode={cant ? 'off' : s.mode} set={mode => save({ mode })} only={!!cant} />
      <label className="ob-check"><input type="checkbox" checked={s.watchScreenshots} onChange={e => save({ watchScreenshots: e.target.checked })} />Pick up the screenshots already being taken with {mac ? '⇧⌘4' : state.platform === 'win32' ? 'Win+Shift+S' : 'the system’s own key'}</label>
      {mac && !cant && !state.screenAccess && s.mode !== 'off' && screenNote('take its quiet pictures while a design tool is in front')}
    </>,
    ready: <>
      <h1>{project} is set up.</h1>
      <dl className="ob-facts">
        <dt>In it</dt><dd>{standing(blocks)}</dd>
        <dt>Documenting</dt><dd>{cant ? 'Only what is captured by hand' : s.mode === 'quiet' ? 'Quietly' : s.mode === 'remind' ? 'Quietly, with a reminder or two' : 'Only what is captured by hand'}</dd>
        <dt>To capture</dt><dd><kbd>{key}</kbd> <kbd>{key}</kbd> in any app, or {state.shortcut}</dd>
        {s.weeklyReview && <dt>Look back</dt>}{s.weeklyReview && <dd>{DAYS[s.reviewDay]} at {s.reviewHour}:00</dd>}
      </dl>
      {mac && !state.accessibility && (
        <div className="ob-perm" role="note">
          <label>One more permission</label>
          <p><b>Accessibility</b> is what lets Ghast notice {key} {key} while another app is in front, and copy what is selected there. It is used for nothing else. Without it, {state.shortcut} does the same.</p>
          <div className="row"><button className="btn" onClick={() => call('askAccessibility')}>Ask macOS</button><button className="btn quiet" onClick={() => call('openAccessibilitySettings')}>Open System Settings</button></div>
        </div>
      )}
      {state.projects.some(p => p.example) && <p className="fine">Two example projects are in the library to look around in. They are marked as examples, never counted as this work, and one button in the library removes them.</p>}
    </>,
  };

  const label = step === 'hello' ? 'Begin' : step === 'ready' ? `Open ${(project ?? '').length > 24 ? (project ?? '').slice(0, 23).trim() + '…' : project}` : step === 'why' && !landed ? 'Keep the why' : 'Continue';
  const ready = step === 'why' && !landed ? !!why.trim() : can;

  return (
    <div className={`onboarding ${leaving ? 'leaving' : ''}`} role="dialog" aria-label="Setting up Ghast" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={onDrop}>
      <div className="ob-top"><Mark size={18} /><span>Ghast</span></div>
      <section className="ob-left">
        <div className="ob-body" ref={body}><div className={`ob-step s-${step}`} key={step}>{pages[step]}</div></div>
        <footer>
          <span className="ob-count">{counter(step)}</span>
          <button className="ob-skip" onClick={() => leave(project)}>Skip setup</button>
          <i className="gap" />
          {step !== 'hello' && <button className="btn quiet" onClick={back}>Back</button>}
          <button ref={main} className="btn primary" disabled={!ready} onClick={next}>{label}<kbd>↵</kbd></button>
        </footer>
      </section>
      <Stage step={step} name={step === 'name' ? name : project ?? name} live={!!project} blocks={blocks} target={target} draft={why} landed={landed} mode={cant ? 'off' : s.mode} example={example} />
    </div>
  );
}

/** Quiet, remind or off, as a list to move through with the arrow keys. */
function Modes({ mode, set, only }: { mode: Settings['mode']; set: (m: Settings['mode']) => void; /** Only Off can run on this computer. */ only?: boolean }) {
  const move = (e: React.KeyboardEvent, i: number) => {
    if (only) return;
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const to = MODES[(i + d + MODES.length) % MODES.length];
    set(to.id);
    (e.currentTarget.parentElement?.children[(i + d + MODES.length) % MODES.length] as HTMLElement)?.focus();
  };
  return (
    <div className="ob-modes" role="radiogroup" aria-label="How Ghast documents">
      {MODES.map((m, i) => (
        <button key={m.id} role="radio" aria-checked={mode === m.id} aria-disabled={only && m.id !== 'off' ? true : undefined} tabIndex={mode === m.id ? 0 : -1} data-first={mode === m.id ? '' : undefined} className={`ob-mode ${mode === m.id ? 'on' : ''} ${only && m.id !== 'off' ? 'cant' : ''}`} onClick={() => { if (!only) set(m.id); }} onKeyDown={e => move(e, i)}>
          <i /><b>{m.name}</b><span>{only && m.id !== 'off' ? 'Not available on this computer.' : m.text}</span>
        </button>
      ))}
    </div>
  );
}

// A working day for each way of documenting, as one illustrated line on a card: prints where something was captured
// by hand, soft leaves where Ghast kept a step quietly, and a small question where it would ask. Compared side by side.
const MINE = [14, 49, 81];
const AUTO = [5, 23, 32, 41, 58, 66, 73, 90];
const ASKS = [36, 70];
const ROWS: { id: Settings['mode']; name: string; says: string; auto: boolean; asks: boolean }[] = [
  { id: 'quiet', name: 'Quiet', says: 'Ghast keeps the steps between', auto: true, asks: false }, { id: 'remind', name: 'Remind', says: 'and asks, now and then', auto: true, asks: true }, { id: 'off', name: 'Off', says: 'only what you capture', auto: false, asks: false },
];

function Day({ mode }: { mode: Settings['mode'] }) {
  return (
    <div className="ob-days" aria-hidden>
      {ROWS.map(r => (
        <div key={r.id} className={`ob-dayc ${mode === r.id ? 'on' : ''}`}>
          <b>{r.name}</b><span>{r.says}</span>
          <div className="ob-line-day">
            {r.auto && AUTO.map(x => <i key={'a' + x} className="leaf" style={{ left: `${x}%` }} />)}
            {r.asks && ASKS.map(x => <i key={'q' + x} className="ask" style={{ left: `${x}%` }}>?</i>)}
            {MINE.map(x => <i key={'m' + x} className="print" style={{ left: `${x}%` }} />)}
          </div>
          <div className="ob-hours"><span>9:00</span><span>13:00</span><span>18:00</span></div>
        </div>
      ))}
    </div>
  );
}

/** The project, taking shape as it is made. The same blocks the channel will show. */
function Stage({ step, name, live, blocks, target, draft, landed, mode, example }: {
  step: Step; name: string; live: boolean; blocks: Entry[]; target: Entry | null; draft: string; landed: boolean; mode: Settings['mode']; example: Entry | null;
}) {
  const shown = cleanName(name);
  // The panel is the project's cover the whole way through: the quiet mat while it has nothing in it, then the
  // colours of the first picture once one has landed, as the project's own cover will be. A name gives no colour.
  const files = blocks.filter(b => b.imageFile).map(b => b.imageFile!);
  const cover = useCover(shown || 'Ghast', files);
  return (
    <aside className={`ob-stage s-${step} ${files.length ? 'has-print' : ''}`} style={workStyle(cover)} data-from={cover.from}>
      <div className="ob-crumb">
        <h2><span>Ghast</span><i>/</i><b>{shown}{step === 'name' ? <u className="ob-caret" /> : live && <i className="live" title="New captures land here" />}</b></h2>
        <span className="sub">{live && step !== 'name' ? standing(blocks) : ''}</span>
      </div>
      {step === 'why' && target ? (
        <div className={`ob-solo ${landed ? 'landed' : ''}`} key={target.id}>
          <Block entry={target} why />
          {!landed && <p className="ob-draft">{draft.trim() ? draft : <mark>yours to write</mark>}</p>}
        </div>
      ) : step === 'rhythm' ? <Day mode={mode} /> : (step === 'first' || step === 'ready') && (
        <div className="ob-grid">
          {blocks.slice(0, 6).map(e => <Block key={e.id} entry={e} why />)}
          {!blocks.length && <div className="ob-slot">The first block lands here</div>}
        </div>
      )}
      {/* Before anything is made, the panel shows the thing Ghast keeps: one real block from the example project, its
          picture at its own shape and the why under it, marked as the example it is. Nothing in it pretends to be theirs. */}
      {step === 'hello' && example && <figure className="ob-example">
        <img src={media(example.imageFile!)} alt={example.title || 'A capture from the example project'} draggable={false} />
        <figcaption><q>{example.rationale.trim()}</q><span>{example.project}, an example that came with Ghast</span></figcaption>
      </figure>}
      {step === 'ready' && blocks.some(hasWhy) && <p className="ob-draft ob-ready-why">{blocks.find(hasWhy)!.rationale.trim()}</p>}
    </aside>
  );
}
