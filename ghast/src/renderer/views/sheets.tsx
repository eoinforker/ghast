import { APPEARANCES } from '../../core/look';
import { CustomThemeEditor } from './you';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { updateRow } from '../../core/update';
import { ProjectMeta, Settings, validProjectName } from '../../core/types';
import { AppState, call, onWeb } from '../api';
import { AvatarPicker } from '../avatar';
import { OnComputer } from '../web';
import { useLayer, useLeave, useScrim } from '../dialog';
import { frontSays } from '../../core/front';
import { statusLine } from '../../core/syncstatus';
import { Choose, Icon, I, Mark, Seg } from '../parts';
import { AgentAccess } from './memory';
import { TeamsRows } from './team';
import { How, ShareSheet, whoCanSee } from './share';

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(.46);
  useLeave(scrim);
  return (
    <div className="scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal aria-label={title}>
        <header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button></header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

// A row names the thing on the left and holds its control on the right. The name labels the control for a screen reader.
export const Row = ({ label, hint, children }: { label: string; hint?: React.ReactNode; children?: React.ReactNode }) => {
  const id = useId();
  return <div className="set-row" role="group" aria-labelledby={id}><div><b id={id}>{label}</b>{hint && <p>{hint}</p>}</div><div className="ctl">{children}</div></div>;
};

export const Toggle = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
  <button className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><i /></button>
);

export const MODES: { id: Settings['mode']; name: string; text: string }[] = [
  { id: 'quiet', name: 'Quiet', text: 'Ghast captures for you and never interrupts. One look-back a week.' },
  { id: 'remind', name: 'Remind', text: 'The same, and it asks “Capture this step?” a couple of times a day at most. It backs off when you ignore it.' },
  { id: 'off', name: 'Off', text: 'Only what you capture yourself. Nothing automatic.' },
];

/** The three ways of documenting, as ruled rows: the name, what it means, and a mark on the one in use. */
export function ModePicker({ mode, set, only }: { mode: Settings['mode']; set: (m: Settings['mode']) => void; /** Only Off can run here: the other two are shown, and said to be unavailable. */ only?: boolean }) {
  if (only) return <div className="modes" role="radiogroup" aria-label="Documenting">{MODES.map(m => <button key={m.id} role="radio" aria-checked={m.id === 'off'} aria-disabled={m.id !== 'off'} tabIndex={m.id === 'off' ? 0 : -1} className={m.id === 'off' ? 'on' : 'cant'}><i /><b>{m.name}</b><span>{m.id === 'off' ? m.text : 'Not available on this desktop.'}</span></button>)}</div>;
  const move = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const to = (i + d + MODES.length) % MODES.length;
    set(MODES[to].id); (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
  };
  return <div className="modes" role="radiogroup" aria-label="Documenting">{MODES.map((m, i) => <button key={m.id} role="radio" aria-checked={mode === m.id} tabIndex={mode === m.id ? 0 : -1} className={mode === m.id ? 'on' : ''} onClick={() => set(m.id)} onKeyDown={e => move(e, i)}><i /><b>{m.name}</b><span>{m.text}</span></button>)}</div>;
}

const ALL_SECTIONS = [['documenting', 'Documenting'], ['capturing', 'Capturing'], ['appearance', 'Appearance'], ['intelligence', 'Intelligence'], ['agents', 'Agents'], ['archive', 'Archive'], ['account', 'Account'], ['teams', 'Teams'], ['about', 'About']] as const;
type SectionID = typeof ALL_SECTIONS[number][0];
// In a browser there is nothing to capture with and nowhere safe to keep a key: those sections are the desktop app's, and one line says so.
const SECTIONS = onWeb ? ALL_SECTIONS.filter(([id]) => id !== 'documenting' && id !== 'capturing' && id !== 'intelligence') : ALL_SECTIONS;

/**
 * Settings: a page, not a dialog. The sections are listed on the left and
 * set out on the right as ruled rows, one thing to a row. Everything is
 * kept the moment it is changed; there is nothing to save or cancel.
 */
export function SettingsPage({ state, onClose, toast, onAccount, onProfile, onTeam, onArena }: { state: AppState; onClose: () => void; toast: (t: string) => void; onAccount: () => void; onProfile: () => void; onTeam?: (id: string) => void; onArena?: () => void }) {
  const s = state.settings;
  const save = (patch: Partial<Settings>) => call('saveSettings', patch);
  const [key, setKey] = useState(s.ai.key ?? '');
  const [figma, setFigma] = useState(s.figmaToken ?? '');
  const [apps, setApps] = useState(s.workApps.join(', '));
  const [at, setAt] = useState<SectionID>(SECTIONS[0][0]);
  // On a phone the settings are rows that each open a page of their own (Figma's settings on Android), not the desk's
  // long page squeezed under a rail of tabs that scrolls sideways.
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 600px)').matches);
  const [sub, setSub] = useState<SectionID | null>(null);
  useEffect(() => { const m = matchMedia('(max-width: 600px)'), f = () => setNarrow(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const page = useRef<HTMLDivElement>(null), main = useRef<HTMLDivElement>(null);
  useLayer(page, onClose, { blurFirst: true });
  const mac = state.platform === 'darwin', win = state.platform === 'win32';
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const update = updateRow(state.update);
  const host = state.account?.url.replace(/^https?:\/\//, '');
  // Where the app in front can't be known, quiet and remind can't run. That is said here, where they would be chosen.
  const cant = state.front && !state.front.ok ? frontSays(state.front.why) : null;
  const kept = state.keeping === 'keychain' ? `Kept on this computer, sealed by ${mac ? 'the Keychain' : win ? 'Windows' : 'the desktop’s keyring'}.` : `Kept on this computer, in Ghast’s settings file, as typed: there is no ${mac || win ? 'keychain' : 'keyring'} here to seal it with.`;

  // The list on the left follows the page: the section nearest the top is the one marked.
  const onScroll = () => {
    const el = main.current; if (!el) return;
    const top = el.getBoundingClientRect().top + 90;
    let now: SectionID = SECTIONS[0][0];
    for (const [id] of SECTIONS) { const sec = el.querySelector<HTMLElement>(`#set-${id}`); if (sec && sec.getBoundingClientRect().top <= top) now = id; }
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) now = SECTIONS[SECTIONS.length - 1][0];
    setAt(now);
  };
  const go = (id: SectionID) => {
    const sec = main.current?.querySelector<HTMLElement>(`#set-${id}`);
    sec?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    sec?.focus({ preventScroll: true });
  };
  const Section = ({ id, note, children }: { id: SectionID; note?: React.ReactNode; children: React.ReactNode }) => (
    <section id={`set-${id}`} tabIndex={-1} aria-labelledby={`set-${id}-h`} className={narrow && sub === id ? 'shown' : undefined}>
      <h2 id={`set-${id}-h`}>{SECTIONS.find(x => x[0] === id)![1]}</h2>
      {note && <p className="set-note">{note}</p>}
      <div className="set-rows">{children}</div>
    </section>
  );

  return (
    <div className={`settings${narrow ? (sub ? ' phone-sub' : ' phone-index') : ''}`} ref={page} tabIndex={-1} role="dialog" aria-modal aria-label="Settings">
      <div className="focus-top">
        <button className="round" onClick={() => narrow && sub ? (setSub(null), main.current?.scrollTo(0, 0)) : onClose()} aria-label="Back" title="Back"><Icon d={I.back} /></button>
        <span className="where"><button onClick={onClose}>Ghast</button> / {narrow && sub ? <><button onClick={() => setSub(null)}>Settings</button> / {SECTIONS.find(x => x[0] === sub)![1]}</> : 'Settings'}</span>
        <span className="set-kept">Kept as you change them</span>
      </div>
      <div className="set-page" ref={main} onScroll={onScroll}>
        <nav className="set-nav" aria-label="Settings sections">
          {SECTIONS.map(([id, name]) => <button key={id} className={at === id && !narrow ? 'on' : ''} aria-current={at === id && !narrow ? 'true' : undefined} onClick={() => { if (narrow) { setSub(id); main.current?.scrollTo(0, 0); } else go(id); }}>{name}{narrow && <Icon d={I.right} size={14} />}</button>)}
        </nav>
        <div className="set-main">
          <h1>Settings</h1>

          {!onWeb && Section({ id: 'documenting', note: 'How much Ghast does on its own while work is going on.', children: <>
            {cant && <div className="set-cant" role="note"><b>{cant.title}</b><p>{cant.text}</p></div>}
            <ModePicker mode={s.mode} set={mode => save({ mode })} only={!!cant} />
            <Row label="Pick up my screenshots" hint={`Anything taken with ${mac ? '⇧⌘4 or ⇧⌘5' : win ? 'Win+Shift+S or PrtSc' : 'the system’s own screenshot key'} lands in the current project on its own. The habit already there is enough.`}><Toggle label="Pick up my screenshots" on={s.watchScreenshots} set={v => save({ watchScreenshots: v })} /></Row>
            {!cant && <Row label="Automatic capture every" hint="Only while one of the design tools is in front and someone is at the keyboard. A picture that looks like the last one is thrown away.">
              <Choose label="Automatic capture every" value={s.autoMinutes} disabled={s.mode === 'off'} options={[5, 10, 15, 30].map(m => [m, `${m} minutes`] as const)} set={m => save({ autoMinutes: m })} />
            </Row>}
            {!cant && <Row label="Design tools" hint="Automatic capture and reminders only happen in these. Matched in the app’s name, separated by commas.">
              <input className="wide" aria-label="Design tools" value={apps} spellCheck={false} onChange={e => setApps(e.target.value)} onBlur={() => save({ workApps: apps.split(',').map(a => a.trim()).filter(Boolean) })} />
            </Row>}
            {!cant && s.mode === 'remind' && <Row label="Reminders a day, at most" hint="Each one let go doubles the wait before the next.">
              <Choose label="Reminders a day, at most" value={s.nudgeDailyLimit} options={[1, 2, 3].map(n => [n, String(n)] as const)} set={n => save({ nudgeDailyLimit: n })} />
            </Row>}
            <Row label="Weekly look-back" hint="Once a week Ghast shows what was made and asks a few short questions. That is where the whys get written, not in the middle of the work.">
              {s.weeklyReview && <><Choose label="Day of the look-back" value={s.reviewDay} options={days.map((d, i) => [i, d] as const)} set={d => save({ reviewDay: d })} />
                <Choose label="Hour of the look-back" value={s.reviewHour} options={[9, 12, 15, 16, 17, 18].map(h => [h, `${h}:00`] as const)} set={h => save({ reviewHour: h })} /></>}
              <Toggle label="Weekly look-back" on={s.weeklyReview} set={v => save({ weeklyReview: v })} />
            </Row>
          </> })}

          {!onWeb && Section({ id: 'capturing', children: <>
            <Row label={`Double-tap ${mac ? '⌘' : 'Ctrl'} to capture`} hint={state.doubleTap ? 'On. Select something first and Ghast keeps it as what it is.' : !s.doubleTap ? `Off. ${state.shortcut} captures.` : mac ? `Needs Accessibility access (System Settings → Privacy & Security). Until then, ${state.shortcut} does the same.` : `Not available right now. ${state.shortcut} does the same.`}><Toggle label="Double-tap to capture" on={s.doubleTap} set={v => save({ doubleTap: v })} /></Row>
            <Row label="Shortcut" hint="Works in any app, whether or not the double tap does."><kbd>{state.shortcut}</kbd></Row>
            <Row label="Ask for the why after a capture" hint="A one-line field on the card. Off: the card just confirms, and reasons are added in the look-back."><Toggle label="Ask for the why after a capture" on={s.askWhy} set={v => save({ askWhy: v })} /></Row>
            {mac && !state.screenAccess && <Row label="Screen Recording access" hint="Needed for area captures, recordings and automatic capture."><button className="btn" onClick={() => call('openScreenSettings')}>Open System Settings</button></Row>}
          </> })}

          {Section({ id: 'appearance', children: <>
            <Row label="Theme" hint="Light, Dark, Dusk or Dawn. System follows the computer."><Seg label="Theme" value={s.appearance === 'custom' ? '' as any : s.appearance} options={APPEARANCES} set={a => save({ appearance: a })} /></Row>
            <Row label="Custom theme" hint="Tune paper and accent within quiet tones; contrast stays at WCAG AA."><CustomThemeEditor value={s.customTheme} active={s.appearance === 'custom'} onChange={customTheme => save({ appearance: 'custom', customTheme })} /></Row>
          </> })}

          {!onWeb && Section({ id: 'intelligence', note: 'Optional. With a key of your own, Ghast adds a factual line to each capture (“Checkout screen with three plan cards”) so it is easier to find and group. It describes what it sees. It never writes a reason, and nothing in Ghast needs it. Ask also uses the key to plan a search: it sends the question with the titles and whys in reach, never pictures, and says so beside the answer.', children: <>
            <Row label="Provider" hint={s.ai.provider === 'none' ? 'Off. Nothing is sent to a model.' : 'Pictures of new captures, and Ask’s titles and whys, go to this provider with your key.'}><Seg label="Provider" value={s.ai.provider} options={[['none', 'Off'], ['anthropic', 'Claude'], ['gemini', 'Gemini']] as const} set={p => { if (p !== s.ai.provider) { setKey(''); save({ ai: { ...s.ai, provider: p, key: '' } }); } }} /></Row>
            {s.ai.provider !== 'none' && <Row label="API key" hint={kept}><input className="wide" aria-label="API key" type="password" value={key} placeholder={s.ai.provider === 'anthropic' ? 'sk-ant-…' : 'AIza…'} onChange={e => setKey(e.target.value)} onBlur={() => key.trim() !== (s.ai.key ?? '') && save({ ai: { ...s.ai, key: key.trim() } })} /></Row>}
          </> })}

          {Section({ id: 'agents', note: 'Who may read your design memory: what Ghast has learned of your taste, with the blocks it came from. Nobody, until you say so here or on the Memory page.', children: <AgentAccess state={state} toast={toast} /> })}

          {onWeb && Section({ id: 'archive', note: 'In the account, privately. This browser keeps a copy so it opens at once and keeps working without a connection; signing out clears that copy.', children: <>
            <Row label="In it" hint={inIt(state)} />
            <Row label="In step with the account" hint={`${statusLine(state.sync) || 'Starting'}. What is added or changed here is in Ghast on every computer signed in to the account, and the other way round.`} />
            <Row label="Import a folder" hint="Pictures, video and files. Each subfolder becomes a project, keeping file dates."><button className="btn" onClick={async () => { const r = await call<{ projects: string[]; files: number } | null>('importFolder'); if (r?.projects.length) toast(`${r.files} brought in, in ${r.projects.length === 1 ? r.projects[0] : `${r.projects.length} projects`}`); }}>Choose a folder…</button></Row>
            {onArena && <Row label="Are.na" hint="Bring a channel in, ready for your whys."><button className="btn" onClick={onArena}>Import a channel…</button></Row>}
          </> })}
          {!onWeb && Section({ id: 'archive', note: 'A folder of plain files. It can be backed up, moved or read without Ghast.', children: <>
            <Row label="Where it lives" hint={<span className="path">{state.archivePath}</span>}><button className="btn" onClick={() => call('openPath', state.archivePath)}>Open folder</button></Row>
            <Row label="In it" hint={inIt(state)} />
            <Row label="Import a folder" hint="Pictures, video and files. Each subfolder becomes a project, keeping file dates."><button className="btn" onClick={async () => { const r = await call<{ projects: string[]; files: number } | null>('importFolder'); if (r?.projects.length) toast(`${r.files} brought in, in ${r.projects.length === 1 ? r.projects[0] : `${r.projects.length} projects`}`); }}>Choose a folder…</button></Row>
            {onArena && <Row label="Are.na" hint="Bring a channel in, ready for your whys."><button className="btn" onClick={onArena}>Import a channel…</button></Row>}
            <Row label="Coming from Margin?" hint="Bring a Margin archive over as it is. Nothing in the original is changed."><button className="btn" onClick={async () => { const r = await call('importMargin'); if (r?.error) toast(r.error); else if (r) toast(`${r.added} moments brought over`); }}>Bring it in…</button></Row>
            <Row label="Figma token" hint={`Only for pulling a file’s named versions into a project. A personal access token with file read access. ${kept}`}><input className="wide" aria-label="Figma token" type="password" value={figma} onChange={e => setFigma(e.target.value)} onBlur={() => (figma.trim() || undefined) !== s.figmaToken && save({ figmaToken: figma.trim() || undefined })} /></Row>
          </> })}

          {Section({ id: 'account', note: 'An account keeps a private copy of the archive, so it is there on every computer signed in to it, and it is where rooms are shared from. Only the account can read its copy. Nothing is public unless it is shared.', children: <>
            <Row label="Picture" hint="Shown on your You tile and your page. Upload a photo or pick a badge."><AvatarPicker compact handle={state.account?.handle ?? ''} name={s.profile?.name || state.account?.name || ''} picture={s.profile?.picture} preset={s.profile?.avatarPreset} onChange={profile => save({ profile })} /></Row>
            {state.account
            ? <>
              <Row label={`@${state.account.handle}`} hint={`Signed in to ${host}.`}><button className="btn" onClick={onProfile}>Open your page</button></Row>
              {!onWeb && <Row label="Private copy" hint={s.sync === true
                ? `${statusLine(state.sync) || 'On'}. The whole archive is kept in @${state.account.handle}’s account on ${host}, where only this account can read it. A project can be left out, from its own sheet.`
                : `Off. Nothing of the archive is sent to ${host}. Turn it on to have the archive on every computer signed in to @${state.account.handle}.`}>
                <Toggle label="Keep a private copy of the archive in the account" on={s.sync === true} set={v => { save({ sync: v }); toast(v ? 'A private copy is being kept in your account' : 'Stopped. What is already in the account stays there until the account is deleted'); }} />
              </Row>}
              <Row label="Add storage" hint="Extra synced storage is billed at what it costs us, with nothing on top."><span className="quiet">Coming soon</span></Row>
              <AccountRows key={state.account.handle} host={host ?? ''} handle={state.account.handle} toast={toast} />
            </>
            : <Row label="Not signed in" hint="Everything is on this computer, and nowhere else."><button className="btn" onClick={onAccount}>Sign in or create an account</button></Row>}
          </> })}

          {Section({ id: 'teams', note: 'Ghast is free, forever, for every individual. Teams are the only thing Ghast will charge for, and they are in free preview: nothing is charged, and nothing of yours is in a team until you share it.', children: <TeamsRows state={state} onTeam={id => onTeam?.(id)} toast={toast} /> })}

          {Section({ id: 'about', children: <>
            <Row label={`Ghast ${state.version}`} hint={update ? update.text : onWeb ? 'In a browser.' : state.platform === 'darwin' ? 'For macOS.' : state.platform === 'win32' ? 'For Windows.' : 'For Linux.'}>{update && <button className="btn" onClick={() => call(update.action === 'restart' ? 'updateRestart' : 'updateDownload')}>{update.button}</button>}</Row>
            {state.update && (state.update.mode !== 'off' || s.updates === false) && <Row label="Look for new versions" hint="Now and then Ghast asks GitHub whether a newer version exists. Nothing about you or your work is sent, and nothing restarts without asking."><Toggle label="Look for new versions" on={s.updates !== false} set={v => save({ updates: v })} /></Row>}
          </> })}
          {onWeb && <OnComputer>Automatic capture, reminders, the capture shortcut, and the keys for a model or for Figma are set in Ghast on a computer. They stay as they are set there.</OnComputer>}
          <p className="set-foot"><Mark size={12} /> {onWeb ? 'The archive lives privately in the account.' : 'The archive lives on this computer and, with an account, privately in that account.'} Nothing is public unless it is shared.</p>
        </div>
      </div>
    </div>
  );
}

export function ProjectSheet({ project, state, onClose, toast, count, onRename, onDeleted, onAccount, sharing: startSharing }: { project: ProjectMeta; state: AppState; onClose: () => void; toast: (t: string) => void; count: number; onRename: (to: string) => void; onDeleted: () => void; onAccount?: () => void; sharing?: boolean }) {
  const [name, setName] = useState(project.name);
  const [sharing, setSharing] = useState(!!startSharing);
  const [about, setAbout] = useState(project.about ?? '');
  const [figma, setFigma] = useState(project.figmaFile ?? '');
  const [busy, setBusy] = useState('');
  const up = (patch: Partial<ProjectMeta>) => call('updateProject', project.name, patch);
  useEffect(() => setName(project.name), [project.name]);
  // A name that is empty, taken, or can't be a project's goes back to what it was, and says why.
  const rename = () => {
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n || n === project.name) return setName(project.name);
    if (state.projects.some(p => p.name === n)) { toast(`There is already a project called ${n}`); return setName(project.name); }
    if (!validProjectName(n)) { toast(`A project can’t be called “${n}”`); return setName(project.name); }
    onRename(n);
  };
  const signed = !!state.account && state.settings.sync === true;
  // Private, by a link nobody could guess, or public. Going from private asks first, in words that say exactly what is sent.
  const share = async (how: 'private' | 'link' | 'public') => {
    if (how !== 'private' && !state.account) return toast('Sign in first: a shared page lives on the service.');
    if (how === 'private') { if (!project.pub) return; setBusy('share'); const r = await call('unshareProject', project.name); setBusy(''); return toast(r?.error ?? `${project.name} is private again`); }
    if (!project.pub && !confirm(how === 'link'
      ? `Share “${project.name}” by link?\n\nIts ${count} block${count === 1 ? '' : 's'}, with their titles and your whys, go on one page that only people with the link can open. It is in no list. Nothing else is shared.`
      : `Make “${project.name}” public?\n\nIts ${count} block${count === 1 ? '' : 's'}, with their titles and your whys, go on one page anyone can find. Nothing else is made public.`)) return;
    setBusy('share'); const r = await call('shareProject', project.name, how); setBusy('');
    if (r?.error) return toast(r.error);
    if (how === 'link') call('copy', r.url);
    toast(r.dropped ? `Shared, with its newest ${r.count} blocks. A shared page holds no more.` : how === 'link' ? 'Shared by link. The link is copied' : 'This project is public');
  };
  // Its process on its page and under Work on the person's page: off until chosen, asked first, in words that say what goes.
  const showWork = async (on: boolean) => {
    if (on && !confirm(`Show how “${project.name}” was made?\n\nIts directions, the ones chosen and the ones let go, go on its public page with your reasons, and it is listed under Work on your page. Each picture and why carries a mark anyone can check: that Ghast saw it in your account by that time. Blocks marked never share stay off it.`)) return;
    setBusy('work'); const r = await call('shareProject', project.name, 'public', on); setBusy('');
    toast(r?.error ?? (on ? 'Its process is on your page, under Work' : 'Its process is off your page'));
  };
  const report = (r: any, what: string) => { setBusy(''); if (!r) return; toast(r.error ? r.error : r.added ? `${r.added} ${what} brought in` : 'Nothing new'); };

  const how: How = project.pub ? (project.pub.how === 'link' ? 'link' : 'public') : 'private';
  // Sharing is the one sheet a room and the standards use too: it takes this sheet's place, and Done comes back here.
  if (sharing) return (
    <ShareSheet state={state} what="project" title={project.name} how={how} url={project.pub?.url} busy={busy === 'share' || busy === 'work'} setHow={share}
      blocked={project.localOnly ? 'Kept on this computer only: nothing of it is sent, so it has no page.' : count ? undefined : 'An empty project has no page to give. Keep something in it first.'}
      team={project.localOnly ? undefined : { what: 'project', refName: project.name }} onAccount={onAccount ?? (() => toast('Sign in first: a shared page lives on the service.'))} onClose={() => startSharing ? onClose() : setSharing(false)} toast={toast}
      extra={project.pub && project.pub.how !== 'link' ? <Row label="Show the process" hint={project.pub.work ? 'Its directions and your reasons are on its page, each picture and why with a mark anyone can check.' : 'Off. On, its directions, decisions and dead ends go on its page with your reasons.'}>
        {project.pub.work && <button className="btn quiet" onClick={() => call('openExternal', `${project.pub!.url}/process`)}>Open</button>}
        <Toggle label="Show the process" on={!!project.pub.work} set={v => { if (!busy) showWork(v); }} />
      </Row> : undefined}
      agents={<div className="sh-agents"><p className="sh-note">{project.localOnly ? 'An agent on this computer reads it through your design memory. Nothing is sent.' : 'Any agent you connect reads this project by name through your design memory: its whys, directions and decisions. Captures marked never share stay out.'}</p>
        <div className="row"><button className="btn" onClick={async () => { const n = await call<number>('copyContext', project.name, state.entries.filter(e => e.project === project.name).map(e => e.id)); toast(`${n ?? 0} copied for your agent`); }}><Icon d={I.agent} size={13} />Copy for an agent</button></div></div>} />
  );

  return (
    <Sheet title="Project" onClose={onClose} wide>
      <input className="p-title" aria-label="Project name" value={name} onChange={e => setName(e.target.value)} maxLength={60} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <textarea className="p-about" aria-label="About this project" rows={3} placeholder="What is this project, in your words? Goes to your agent with every handoff." value={about} onChange={e => setAbout(e.target.value)} onBlur={() => about !== (project.about ?? '') && up({ about })} />

      {onWeb ? <>
        <h3>Bring things in</h3>
        <Row label="Pictures and files" hint="Pictures, recordings and notes come in as themselves, dated when they were made. Or drop them on the page, or paste."><button className="btn" onClick={async () => { const n = await call('pickFiles', project.name); if (n) toast(`${n} brought in`); }}>Choose files…</button></Row>
        <OnComputer>A repository, a followed folder and a Figma file are connected in Ghast on a computer. What they bring in appears here too.</OnComputer>
        <h3>Where it lives</h3>
        <p className="set-note">In the account, privately, like everything else. Nobody else sees it unless it is shared.</p>
      </> : <>
      <h3>Let it document itself</h3>
      <p className="set-note">Most of a project’s history already exists somewhere. Point Ghast at it and those moments come in on their own, dated when they happened. Nothing to remember.</p>
      <Row label="Repository" hint={project.repo ?? 'Each commit becomes a moment: its message, what changed, and a way back to that exact version.'}>
        {project.repo && <button className="btn" disabled={!!busy} onClick={async () => { setBusy('git'); report({ added: await call('pullGit', project.name) }, 'commits'); }}>Pull now</button>}
        <button className="btn" disabled={!!busy} onClick={async () => { setBusy('git'); report(await call('pickRepo', project.name), 'commits'); }}>{project.repo ? 'Change…' : 'Choose…'}</button>
        {project.repo && <button className="btn quiet" onClick={() => up({ repo: undefined })}>Remove</button>}
      </Row>
      <Row label="Followed folders" hint={(project.folders ?? []).length ? (project.folders ?? []).join('\n') : 'An exports or renders folder. Everything in it comes in, and anything saved there later follows.'}>
        <button className="btn" disabled={!!busy} onClick={async () => { setBusy('dir'); report(await call('pickWatchFolder', project.name), 'files'); }}>Add folder…</button>
        {!!(project.folders ?? []).length && <button className="btn quiet" onClick={() => up({ folders: [] })}>Stop following</button>}
      </Row>
      <Row label="Figma file" hint={state.settings.figmaToken ? 'The versions you named in Figma’s history become moments.' : 'Add a Figma token in Settings to pull a file’s named versions.'}>
        <input className="wide" placeholder="https://www.figma.com/design/…" value={figma} onChange={e => setFigma(e.target.value)} onBlur={() => figma !== (project.figmaFile ?? '') && up({ figmaFile: figma.trim() || undefined })} />
        {project.figmaFile && state.settings.figmaToken && <button className="btn" disabled={!!busy} onClick={async () => { setBusy('figma'); report(await call('pullFigma', project.name), 'versions'); }}>Pull</button>}
      </Row>
      <Row label="Bring files in" hint="Pictures, recordings, notes and HTML files come in as themselves, dated when they were made. Or drop them on the window."><button className="btn" onClick={async () => { const n = await call('pickFiles', project.name); if (n) toast(`${n} brought in`); }}>Choose files…</button></Row>

      <h3>Where it lives</h3>
      <p className="set-note">{project.localOnly ? 'On this computer, and nowhere else.' : signed ? 'On this computer and, privately, in the account, like everything else. Nobody else sees it unless it is shared.' : 'On this computer. With an account it would also be kept there, privately.'}</p>
      <Row label="Keep on this computer only" hint={project.localOnly ? 'On. Nothing of this project is sent. It is not in the account, or on any other computer.' : signed ? 'Off. This project is kept in the account privately, and is on every computer signed in to it.' : 'Off. Turn it on now, and this project will never be sent when there is an account.'}>
        <Toggle label="Keep on this computer only" on={!!project.localOnly} set={async v => {
          if (v && signed && !confirm(`Keep “${project.name}” on this computer only?\n\nIts copy is removed from the account, and from any other computer signed in to it.${project.pub ? ' The page it is shared on is taken down.' : ''} It stays here.`)) return;
          const r = await call('keepLocal', project.name, v);
          toast(r?.error ?? (v ? `${project.name} is kept on this computer only` : signed ? `${project.name} is kept in the account again` : `${project.name} will travel with an account`));
        }} />
      </Row>
      </>}
      {!project.localOnly && <Row label="Share" hint={whoCanSee('project', how)}>
        <button className="btn" onClick={() => setSharing(true)}><Icon d={I.out} size={13} />Share…</button>
      </Row>}

      <h3>Danger</h3>
      <Row label="Delete this project" hint={`${count} moments and their files. This can’t be undone.`}><button className="btn danger" onClick={() => { if (confirm(`Delete “${project.name}” and its ${count} moments? This can’t be undone.`)) { call('removeProject', project.name).then(onDeleted); } }}>Delete project</button></Row>
    </Sheet>
  );
}

const bytes = (n: number) => n >= 1024 ** 3 ? `${+(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${Math.round(n / 1024 ** 2)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : 'Nothing yet';

/** What the archive holds, with the examples that came with Ghast said apart from the person's own work. */
function inIt(state: AppState): string {
  const shipped = state.entries.filter(e => e.example).length, mine = state.entries.length - shipped;
  const projects = state.projects.filter(p => !p.example).length;
  const yours = `${mine.toLocaleString()} block${mine === 1 ? '' : 's'} in ${projects} project${projects === 1 ? '' : 's'}`;
  return shipped ? `${yours} of your own, and the ${shipped.toLocaleString()} blocks of the example projects.` : `${yours}.`;
}

/** The reasons a service takes a report under, in words. One it names that isn't here is shown as it is. */
const REASONS: Record<string, string> = { spam: 'Spam', harassment: 'Harassment', copyright: 'Someone else’s work, without permission', sexual: 'Sexual content', violence: 'Violence', illegal: 'Something illegal', other: 'Something else' };

/** Telling whoever runs the service about a public room. It says what happens next, and promises nothing more. */
export function ReportSheet({ handle, slug, title, block, onClose, toast }: { handle: string; slug: string; title: string; block?: string; onClose: () => void; toast: (t: string) => void }) {
  const [reasons, setReasons] = useState<string[] | null>(null);
  const [reason, setReason] = useState(''); const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { call('serviceStatus').then(r => setReasons(r?.error || !r?.reportReasons?.length ? Object.keys(REASONS) : r.reportReasons)); }, []);
  const send = async () => {
    setBusy(true); setError('');
    const r = await call('reportRoom', handle, slug, reason, details.trim(), block);
    setBusy(false);
    if (r?.error) return setError(r.error);
    toast('Reported. Thank you.'); onClose();
  };
  return (
    <Sheet title="Report this room" onClose={onClose}>
      <p className="set-note">“{title}” by @{handle}. The report goes to whoever runs this service, who can take a room down. The owner isn’t told who reported it.</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (reason && !busy) send(); }}>
        <div className="report-why" role="radiogroup" aria-label="What is wrong with it">
          {(reasons ?? []).map(id => <button type="button" key={id} role="radio" aria-checked={reason === id} className={reason === id ? 'on' : ''} onClick={() => setReason(id)}><i />{REASONS[id] ?? id}</button>)}
        </div>
        <label>Anything that helps <textarea className="wide" rows={3} maxLength={2000} value={details} placeholder="Optional. Which block, and what is wrong with it." onChange={e => setDetails(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!reason || busy}>{busy ? 'One moment…' : 'Send report'}</button><button type="button" className="btn quiet" onClick={onClose}>Cancel</button></div>
      </form>
    </Sheet>
  );
}

/**
 * The upkeep of an account, as rows in Settings: the address and whether it is confirmed, the password,
 * signing out, and deleting it. What a service can't do (one with no way to send email) is said, not offered.
 */
function AccountRows({ host, handle, toast }: { host: string; handle: string; toast: (t: string) => void }) {
  const [mine, setMine] = useState<{ email: string; emailVerified: boolean; usage?: { archiveBytes?: number }; limits?: { archiveBytes?: number } } | null>(null);
  const [mail, setMail] = useState<boolean | null>(null);
  const [sheet, setSheet] = useState<'password' | 'delete' | null>(null);
  const [sent, setSent] = useState(false);
  const load = () => { call('myAccount').then(r => { if (r && !r.error) setMine(r); }); };
  useEffect(() => { load(); call('serviceStatus').then(r => setMail(r?.error ? null : !!r.email)); }, []);
  // The link is opened in a browser; coming back to the window is the moment to look again.
  useEffect(() => { if (!mine || mine.emailVerified) return; window.addEventListener('focus', load); return () => window.removeEventListener('focus', load); }, [mine?.emailVerified]);
  const again = async () => {
    const r = await call('sendVerify');
    if (r?.error) return toast(r.error);
    if (r?.emailVerified) { load(); return toast('Already confirmed'); }
    setSent(true); toast(`A link is on its way to ${mine?.email}`);
  };
  return <>
    {mine && <Row label="Email" hint={`${mine.email}. ${mine.emailVerified ? 'Confirmed.' : mail === false ? `${host} doesn’t send email, so addresses aren’t confirmed there.` : sent ? 'Not confirmed yet. Open the link in the email.' : 'Not confirmed yet.'}`}>
      {!mine.emailVerified && mail && <button className="btn" disabled={sent} onClick={again}>{sent ? 'Sent' : 'Send the link again'}</button>}
    </Row>}
    {mine?.limits?.archiveBytes ? <Row label="In the account" hint={`${bytes(mine.usage?.archiveBytes ?? 0)} of the private copy, of ${bytes(mine.limits.archiveBytes)} an account may hold. The limit is only there to stop misuse.`} /> : null}
    <Row label="Password" hint="Changing it signs out every other computer."><button className="btn" onClick={() => setSheet('password')}>Change…</button></Row>
    <Row label="Sign out" hint={onWeb ? 'What is shared stays shared, and the archive stays in the account. This browser lets go of its copy.' : 'What is shared stays shared, and the private copy stays in the account. Nothing on this computer changes; it stops sending and receiving.'}>
      <button className="btn quiet" onClick={async () => { const r = await call('signOutEverywhere'); toast(r?.error ?? 'Signed out everywhere'); }}>Everywhere</button>
      <button className="btn" onClick={async () => { await call('signOut'); toast('Signed out'); }}>Sign out</button>
    </Row>
    <Row label="Delete account" hint={`Takes @${handle}, the private copy of the archive and everything shared off ${host}. ${onWeb ? 'What a computer signed in to it holds stays on that computer.' : 'Nothing on this computer is deleted.'}`}><button className="btn danger" onClick={() => setSheet('delete')}>Delete…</button></Row>
    {/* Drawn at the top of the page, not inside the row that opened them, so they look like every other sheet. */}
    {sheet === 'password' && createPortal(<PasswordSheet onClose={() => setSheet(null)} toast={toast} />, document.body)}
    {sheet === 'delete' && createPortal(<DeleteAccountSheet handle={handle} host={host} onClose={() => setSheet(null)} toast={toast} />, document.body)}
  </>;
}

function PasswordSheet({ onClose, toast }: { onClose: () => void; toast: (t: string) => void }) {
  const [current, setCurrent] = useState(''); const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    const r = await call('changePassword', current, next);
    setBusy(false);
    if (r?.error) return setError(r.error);
    toast('Password changed'); onClose();
  };
  const ready = current.length > 0 && next.length >= 8;
  return (
    <Sheet title="Change password" onClose={onClose}>
      <p className="set-note">Every other computer signed in to this account is signed out. This one stays.</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (ready && !busy) go(); }}>
        <label>Current password<input className="wide" data-autofocus="" type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} /></label>
        <label>New password<input className="wide" type="password" autoComplete="new-password" value={next} placeholder="At least 8 characters" onChange={e => setNext(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!ready || busy}>{busy ? 'One moment…' : 'Change password'}</button></div>
      </form>
    </Sheet>
  );
}

/** Deleting an account can't be taken back, so it is asked for by name. */
function DeleteAccountSheet({ handle, host, onClose, toast }: { handle: string; host: string; onClose: () => void; toast: (t: string) => void }) {
  const [typed, setTyped] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const ready = typed.trim().replace(/^@/, '').toLowerCase() === handle.toLowerCase();
  const go = async () => {
    setBusy(true); setError('');
    const r = await call('deleteAccount');
    setBusy(false);
    if (r?.error) return setError(r.error);
    toast('Account deleted. Everything on this computer is as it was.'); onClose();
  };
  return (
    <Sheet title="Delete account" onClose={onClose}>
      <p className="set-note">This takes @{handle} off {host}: the private copy of the archive, the page, everything shared and the pictures in it, and who follows whom. It can’t be undone. {onWeb ? 'In a browser the archive is the account’s copy, so here it goes with the account. A computer with Ghast signed in to it keeps everything it holds.' : 'Your archive, your rooms and everything in them stay on this computer; they just stop being shared, and stop travelling.'}</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (ready && !busy) go(); }}>
        <label>Type your handle to go ahead<input className="wide" data-autofocus="" value={typed} placeholder={handle} spellCheck={false} autoCapitalize="off" onChange={e => setTyped(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn danger" disabled={!ready || busy}>{busy ? 'One moment…' : 'Delete account'}</button><button type="button" className="btn quiet" onClick={onClose}>Keep it</button></div>
      </form>
    </Sheet>
  );
}

/** Signing in to a Ghast service. Until you do, nothing leaves this computer. */
export function AccountSheet({ state, onClose, toast }: { state: AppState; onClose: () => void; toast: (t: string) => void }) {
  const [mode, setMode] = useState<'in' | 'new'>('in');
  // Asking for a new password is a step aside from signing in, not a third kind of account.
  const [forgot, setForgot] = useState<null | 'ask' | 'off' | 'sent'>(null);
  const [said, setSaid] = useState('');
  const [url, setUrl] = useState(state.serviceURL);
  const [handle, setHandle] = useState(''); const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  // Which service is being signed in to is for the few who run their own. It is tucked away, and opens by itself
  // only when there is no service to sign in to, or when the address is what went wrong.
  const [advanced, setAdvanced] = useState(!state.serviceURL);
  const go = async () => {
    setBusy(true); setError('');
    const r = mode === 'new' ? await call('signUp', url, handle, email, password, name) : await call('signIn', url, handle || email, password);
    setBusy(false);
    if (r?.error) { setError(r.error); if (r.code === 'unreachable' || /service address/i.test(r.error)) setAdvanced(true); return; }
    toast(r.mail === 'sent' ? `Signed in as @${r.handle}. A link to confirm your email is on its way.` : `Signed in as @${r.handle}`); onClose();
  };
  // Only a service with a way to send email can reset a password; ask it before offering.
  const startForgot = async () => {
    setBusy(true); setError('');
    const r = await call('serviceStatus', url);
    setBusy(false);
    if (r?.error) return setError(r.error);
    if (handle.includes('@') && !email) setEmail(handle.trim());
    setForgot(r.email ? 'ask' : 'off');
  };
  const send = async () => {
    setBusy(true); setError('');
    const r = await call('forgotPassword', url, email.trim());
    setBusy(false);
    if (r?.error) return setError(r.error);
    setSaid(r.message); setForgot('sent');
  };
  const ready = url.trim() && password.length >= 8 && (mode === 'new' ? handle.trim() && email.trim() : (handle.trim() || email.trim()));
  const back = <button type="button" className="btn quiet" onClick={() => { setForgot(null); setError(''); }}>Back to signing in</button>;
  if (forgot) return (
    <Sheet title="Forgotten password" onClose={onClose}>
      {forgot === 'off' && <><p className="set-note">{url.replace(/^https?:\/\//, '')} has no way to send email, so a password can’t be reset there. Whoever runs it can help.</p><div className="acct"><div className="row">{back}</div></div></>}
      {forgot === 'sent' && <><p className="set-note">{said} It opens a page in your browser where you choose a new password; then sign in here with it. The link works once, for a short while.</p><div className="acct"><div className="row">{back}</div></div></>}
      {forgot === 'ask' && <>
        <p className="set-note">Ghast will email a link to choose a new password. Every computer signed in to the account is signed out when it is used.</p>
        <form className="acct" onSubmit={e => { e.preventDefault(); if (email.trim() && !busy) send(); }}>
          <label>The email on the account<input className="wide" data-autofocus="" type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          {error && <p className="acct-error" role="alert">{error}</p>}
          <div className="row"><button className="btn primary" disabled={!email.trim() || busy}>{busy ? 'One moment…' : 'Send the link'}</button>{back}</div>
        </form>
      </>}
    </Sheet>
  );
  return (
    <Sheet title="Ghast account" onClose={onClose}>
      <Seg wide label="Sign in or create an account" value={mode} options={[['in', 'Sign in'], ['new', 'Create an account']] as const} set={setMode} />
      <p className="set-note">Signing in keeps a private copy of the archive in the account, so it is there on any computer signed in to it. Only the account can read it. Nothing is public unless it is shared.</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (ready && !busy) go(); }}>
        {mode === 'new' && <label>Name<input className="wide" data-autofocus="" value={name} placeholder="How you want to appear" onChange={e => setName(e.target.value)} /></label>}
        <label>{mode === 'new' ? 'Handle' : 'Handle or email'}<input className="wide" data-autofocus={mode === 'new' ? undefined : ''} value={handle} placeholder={mode === 'new' ? 'letters, numbers, dashes' : ''} onChange={e => setHandle(e.target.value)} spellCheck={false} autoCapitalize="off" /></label>
        {mode === 'new' && <label>Email<input className="wide" type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        <label>Password<input className="wide" type="password" value={password} placeholder={mode === 'new' ? 'At least 8 characters' : ''} onChange={e => setPassword(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!ready || busy}>{busy ? 'One moment…' : mode === 'new' ? 'Create account' : 'Sign in'}</button>
          {mode === 'in' && <button type="button" className="link acct-forgot" disabled={busy || !url.trim()} onClick={startForgot}>Forgot your password?</button>}</div>
        <div className={`acct-more ${advanced ? 'open' : ''}`}>
          <button type="button" className="acct-adv" aria-expanded={advanced} aria-controls="acct-adv" onClick={() => setAdvanced(!advanced)}><Icon d={I.right} size={11} />Advanced</button>
          {advanced && <div id="acct-adv">
            <label>Service address<input className="wide" value={url} placeholder="ghast.example.com" onChange={e => setUrl(e.target.value)} spellCheck={false} autoCapitalize="off" /></label>
            <p className="quiet small">{state.serviceURL ? 'Where the account lives. Change it only to use a Ghast service that someone runs themselves.' : 'This copy of Ghast has no service of its own. Give the address of one to sign in to.'}</p>
          </div>}
        </div>
      </form>
    </Sheet>
  );
}
