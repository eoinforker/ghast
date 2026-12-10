import { useEffect, useMemo, useState } from 'react';
import { KEEPSAKES, Keepsake, KeepsakeKind, Connected, connectedLine, factsOf, keepsakesFrom, linkLabel, weeksEver } from '../../core/rewards';
import { Room } from '../../core/rooms';
import { buildStaticGarden } from '../../core/staticgarden';
import { Entry, byTime } from '../../core/types';
import { AppState, call, fmtDay, picture } from '../api';
import { Avatar, AvatarPicker, KeepsakeArt } from '../avatar';
import { Block, Empty, Icon, I } from '../parts';
import { CoverArt } from '../cover';
import { PWork, WorkCards } from './process';

interface Via { handle: string; slug: string; id: string }
export interface PRoom { handle: string; name: string; slug: string; title: string; note: string; updatedAt: string; count: number; covers: string[] }
export interface PKept { id: string; title: string; kind: string; body: string; link: string; file: string; via?: Via; slug: string; room: string }
export interface PProfile {
  handle: string; name: string; bio: string; joined: string; followers?: number; following?: number; followed?: boolean; rooms: PRoom[];
  place?: string; link?: string; links?: string[]; pinned?: string[]; siteMode?: boolean; open?: { blocks: number; whys: number }; roomCount?: number;
  facts?: { kept: number; whys: number; rooms: number; since: string }; keepsakes?: { kind: string; at: string; title?: string }[];
  /** Public projects shown with their process, under Work. */
  work?: PWork[];
}
interface Fan { handle: string; name: string; since?: string; followed?: boolean }
export type PWhere = { at: 'person'; handle: string } | { at: 'room'; handle: string; slug: string } | { at: 'block'; handle: string; slug: string; id: string } | { at: 'process'; handle: string; slug: string } | { at: 'explore' };
type Tab = 'rooms' | 'kept' | 'following' | 'followers';

const pic = picture;
const month = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); };
const dayOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** Reads one address from the service, for a tab that was opened. */
function useList<T>(path: string | null, tick = 0): { data: T | null; error: string | null } {
  const [s, set] = useState<{ key: string; data: T | null; error: string | null }>({ key: '', data: null, error: null });
  const key = `${path}#${tick}`;
  useEffect(() => {
    if (!path) return;
    let live = true;
    call('remote', path).then((r: any) => { if (live) set(r?.error ? { key, data: null, error: r.error } : { key, data: r, error: null }); });
    return () => { live = false; };
  }, [key]);
  return path && s.key === key ? { data: s.data, error: s.error } : { data: null, error: null };
}

/**
 * The shelf: firsts that happened, each a small drawn object with its date and the block it came from. Only what
 * has happened is here. There is no row of things still to earn, and with nothing on it there is no shelf.
 */
export function Shelf({ keepsakes, entries, onOpen, note }: { keepsakes: { kind: string; at: string; title?: string; entry?: string; room?: string }[]; entries?: Entry[]; onOpen?: (id: string) => void; note?: string }) {
  const list = keepsakes.filter(k => k.kind in KEEPSAKES);
  if (!list.length) return null;
  return (
    <section className="shelf" aria-label="Keepsakes">
      <h4 className="f-label">Keepsakes</h4>
      <ul>
        {list.map(k => {
          const what = KEEPSAKES[k.kind as KeepsakeKind], here = k.entry && entries?.some(e => e.id === k.entry) && onOpen;
          const inner = <><KeepsakeArt kind={k.kind as KeepsakeKind} /><b>{what.name}</b>{(k.kind === 'room' ? k.room ?? k.title : k.title) && <span>{k.kind === 'room' ? k.room ?? k.title : k.title}</span>}<small>{dayOf(k.at)}</small></>;
          return <li key={k.kind} title={what.says}>{here ? <button onClick={() => onOpen!(k.entry!)} aria-label={`${what.name}, ${dayOf(k.at)}${k.title ? `. Open ${k.title}` : ''}`}>{inner}</button> : <div>{inner}</div>}</li>;
        })}
      </ul>
      {note && <p className="quiet small">{note}</p>}
    </section>
  );
}

/**
 * Someone's page, yours or another person's: their avatar, name, handle, bio, up to 5 links, and pinned Shelves.
 */
export function Profile({ p, mine, state, rooms, go, onAccount, onOpen, toast, again }: {
  p: PProfile | null; mine: boolean; state: AppState; rooms: Room[]; go: (w: PWhere) => void; onAccount: () => void; onOpen: (id: string) => void; toast: (t: string) => void; again: () => void;
}) {
  const signedIn = !!state.account, handle = p?.handle ?? state.account?.handle ?? '';
  const [tab, setTab] = useState<Tab>('rooms');
  const [editing, setEditing] = useState(false);
  // What this account chose to show. A choice made for another account on this computer is not this one's.
  const chose = state.settings.profile, shown = chose && chose.handle === state.account?.handle ? chose : {} as { showFacts?: boolean; showKeepsakes?: boolean; siteMode?: boolean; links?: string[] };
  const initialLinks = () => {
    const raw = [...(p?.links ?? []), ...(p?.link ? [p.link] : [])].filter((u, i, a) => u && a.indexOf(u) === i).slice(0, 5);
    return raw.length ? raw : [''];
  };
  const [f, setF] = useState({ name: p?.name ?? '', bio: p?.bio ?? '', place: p?.place ?? '', links: initialLinks(), pinned: p?.pinned ?? [], showFacts: !!shown.showFacts, showKeepsakes: !!shown.showKeepsakes, siteMode: !!(p?.siteMode ?? shown.siteMode) });
  const [busy, setBusy] = useState(false);
  const reset = () => setF({ name: p?.name ?? '', bio: p?.bio ?? '', place: p?.place ?? '', links: initialLinks(), pinned: p?.pinned ?? [], showFacts: !!shown.showFacts, showKeepsakes: !!shown.showKeepsakes, siteMode: !!(p?.siteMode ?? shown.siteMode) });
  useEffect(() => { if (!editing) reset(); }, [p?.name, p?.bio, p?.place, p?.link, JSON.stringify(p?.links ?? []), JSON.stringify(p?.pinned ?? []), p?.siteMode, shown.showFacts, shown.showKeepsakes, shown.siteMode]);

  // Your own facts are read from the archive here. Someone else's are what they chose to show, or else what their public rooms show.
  const own = useMemo(() => mine ? { ...factsOf(state.entries, rooms), weeks: weeksEver(state.entries, state.settings.tended) } : null, [mine, state.entries, rooms, state.settings.tended]);
  const keepsakes: Keepsake[] = useMemo(() => mine ? keepsakesFrom(state.settings.keepsakes) : [], [mine, state.settings.keepsakes]);
  const kept = own ? own.kept : p?.facts ? p.facts.kept : p?.open?.blocks ?? 0;
  const facts: [string, string, string?][] = own
    ? [['Blocks kept', own.kept.toLocaleString()], ['Whys written', own.whys.toLocaleString()], ['Rooms open', own.rooms.toLocaleString()], ['Since', month(own.since) || 'Not yet'],
       ['Weeks tended', own.weeks.toLocaleString(), 'Weeks in which anything was kept. A week away changes nothing: it only ever goes up.']]
    : p?.facts ? [['Blocks kept', p.facts.kept.toLocaleString()], ['Whys written', p.facts.whys.toLocaleString()], ['Rooms open', p.facts.rooms.toLocaleString()], ['Since', month(p.facts.since) || month(p.joined)]]
    : [['Public blocks', (p?.open?.blocks ?? 0).toLocaleString()], ['With a why', (p?.open?.whys ?? 0).toLocaleString()], ['Public rooms', String(p?.roomCount ?? p?.rooms.length ?? 0)], ['Here since', month(p?.joined ?? '')]];

  const save = async () => {
    setBusy(true);
    const cleanLinks = f.links.map(x => x.trim()).filter(Boolean).slice(0, 5);
    const r = await call('saveProfile', f.name.trim(), f.bio.trim(), { place: f.place, link: cleanLinks[0] ?? '', links: cleanLinks, pinned: f.pinned, showFacts: f.showFacts, showKeepsakes: f.showKeepsakes, siteMode: f.siteMode });
    setBusy(false);
    if (r?.error) return toast(r.error);
    setEditing(false); toast('Your page is updated'); again();
  };
  const cancel = () => { setEditing(false); reset(); };
  const exportGarden = (label: string) => {
    const html = buildStaticGarden({ title: `${label}’s garden`, bio: p?.bio ?? '', handle: handle || undefined, entries: state.entries, rooms });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${(handle || 'ghast-garden').replace(/[^a-z0-9_-]/gi, '-')}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Static garden downloaded');
  };

  const localKept = useMemo(() => mine ? state.entries.filter(e => e.via).sort(byTime).reverse() : [], [mine, state.entries]);
  const theirs = useList<{ blocks: PKept[] }>(!mine && tab === 'kept' && p ? `/api/kept/${p.handle}` : null);
  const following = useList<{ people: Fan[] }>(mine && signedIn && tab === 'following' ? '/api/following' : null);
  const fans = useList<{ people: Fan[] }>(mine && signedIn && tab === 'followers' ? '/api/followers' : null);
  const tabs: [Tab, string][] = mine ? [['rooms', 'Rooms'], ['kept', 'Kept'], ['following', 'Following'], ['followers', 'Followers']] : [['rooms', 'Rooms'], ['kept', 'Kept']];
  const prof = mine ? state.settings.profile : undefined;
  const name = p?.name ?? (mine ? prof?.name : undefined) ?? state.account?.name ?? 'You';
  const shownLinks = [...(p?.links ?? []), ...(p?.link ? [p.link] : [])].filter((u, i, a) => u && a.indexOf(u) === i).slice(0, 5);
  const togglePin = (slug: string) => setF(cur => ({ ...cur, pinned: cur.pinned.includes(slug) ? cur.pinned.filter(x => x !== slug) : [...cur.pinned, slug].slice(0, 8) }));

  return <>
    <header className="room-head person pf-head">
      {!mine && <button className="link pf-back" onClick={() => go({ at: 'explore' })}>Explore</button>}
      <div className="pf-who">
        <Avatar handle={handle} kept={kept} size={76} picture={prof?.picture} preset={prof?.avatarPreset} name={mine ? (prof?.name ?? p?.name ?? state.account?.name) : p?.name} />
        {editing ? (
          <form className="me-edit" onSubmit={e => { e.preventDefault(); if (f.name.trim() && !busy) save(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } }}>
            <label><span>Name</span><input autoFocus value={f.name} maxLength={80} onChange={e => setF({ ...f, name: e.target.value })} /></label>
            <div className="me-pic"><span>Picture</span><AvatarPicker compact handle={handle} name={f.name || prof?.name || state.account?.name} picture={prof?.picture} preset={prof?.avatarPreset} onChange={patch => call('saveSettings', { profile: patch })} /></div>
            <label><span>In your own words <em>{f.bio.length}/400</em></span><textarea value={f.bio} maxLength={400} rows={3} placeholder="A line or two, in your own words. Optional." onChange={e => setF({ ...f, bio: e.target.value })} /></label>
            <label><span>Where you’re from</span><input className="plain" value={f.place} maxLength={60} placeholder="A city, a studio. Optional." onChange={e => setF({ ...f, place: e.target.value })} /></label>
            <div className="me-links">
              <span>Links <em>up to 5</em></span>
              {f.links.map((u, idx) => (
                <div key={idx} className="me-link-row">
                  <input className="plain" value={u} maxLength={200} spellCheck={false} placeholder="example.com" onChange={e => setF(cur => ({ ...cur, links: cur.links.map((x, i) => i === idx ? e.target.value : x) }))} />
                  {f.links.length > 1 && <button type="button" className="icon" aria-label="Remove link" onClick={() => setF(cur => ({ ...cur, links: cur.links.filter((_, i) => i !== idx) }))}><Icon d={I.close} size={12} /></button>}
                </div>
              ))}
              {f.links.length < 5 && <button type="button" className="link me-add-link" onClick={() => setF(cur => ({ ...cur, links: [...cur.links, ''] }))}>+ Add another link</button>}
            </div>
            {(p?.rooms.length ?? 0) > 0 && (
              <div className="me-shelves">
                <span>Pinned shelves <em>shown first on your page</em></span>
                <div className="me-shelf-chips">
                  {p!.rooms.map(r => {
                    const on = f.pinned.includes(r.slug);
                    return <button key={r.slug} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => togglePin(r.slug)}>{r.title}</button>;
                  })}
                </div>
              </div>
            )}
            <div className="me-show">
              <button type="button" role="switch" aria-checked={f.showFacts} className={`st-switch ${f.showFacts ? 'on' : ''}`} onClick={() => setF({ ...f, showFacts: !f.showFacts })}><span>Show the plain facts of your archive<small>{f.showFacts ? 'Blocks kept, whys written, rooms open and since when are on your page. Nothing else of the archive is.' : 'Off: your page counts only what is in your public rooms.'}</small></span><i /></button>
              <button type="button" role="switch" aria-checked={f.showKeepsakes} className={`st-switch ${f.showKeepsakes ? 'on' : ''}`} onClick={() => setF({ ...f, showKeepsakes: !f.showKeepsakes })}><span>Show your keepsakes<small>{f.showKeepsakes ? 'Each with its date and the title of the block it came from.' : 'Off: the shelf is yours alone.'}</small></span><i /></button>
              <button type="button" role="switch" aria-checked={f.siteMode} className={`st-switch ${f.siteMode ? 'on' : ''}`} onClick={() => setF({ ...f, siteMode: !f.siteMode })}><span>Show as a standalone site<small>{f.siteMode ? 'Hides Ghast’s Explore bar so your address reads as your own digital garden.' : 'Off: shown with Ghast’s Explore navigation.'}</small></span><i /></button>
            </div>
            <div className="row">
              <button className="btn primary" disabled={!f.name.trim() || busy}>{busy ? 'Saving…' : 'Save'}</button>
              <button type="button" className="btn quiet" onClick={cancel}>Cancel</button>
              <span className="quiet small">Shown on your public page. Your handle, @{handle}, is your address and stays as it is.</span>
            </div>
          </form>
        ) : (
          <div className="pf-words">
            <div className="pf-id">
              <h2>{name}</h2>
              {handle && <span className="pf-handle">@{handle}</span>}
            </div>
            {p?.bio ? <p className="g-note">{p.bio}</p> : mine && signedIn && p && <p className="g-note none">Add a short line about your work.</p>}
            {(p?.place || shownLinks.length > 0) && <p className="pf-from">{p?.place && <span>{p.place}</span>}{shownLinks.map(u => <button key={u} className="link" onClick={() => call('openExternal', u)}>{linkLabel(u)}</button>)}</p>}
            {mine && !signedIn && <p className="quiet pf-local">This page is on this computer only. With an account it gets a handle and an address others can visit. Change your picture anytime in Settings.</p>}
            <div className="row pf-acts">
              {mine ? (signedIn ? (p && <button className="btn" onClick={() => setEditing(true)}>Edit profile</button>) : <button className="btn primary" onClick={onAccount}>Sign in or create an account</button>)
                : <button className={`btn ${p?.followed ? '' : 'primary'}`} onClick={async () => { if (!signedIn) return onAccount(); const r = await call('follow', p!.handle, !p!.followed); if (r?.error) toast(r.error); again(); }}>{p?.followed ? 'Following' : 'Follow'}</button>}
              {mine && signedIn && p && <button className="btn" onClick={() => call('openExternal', `${state.account!.url}/${p.handle}`)}><Icon d={I.out} size={14} />Open on the web</button>}
              {mine && <button className="btn quiet pf-export" onClick={() => exportGarden(name)}>Export static garden</button>}
            </div>
          </div>
        )}
      </div>
    </header>

    <dl className="pf-facts">{facts.map(([k, v, tip]) => <div key={k} title={tip}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {mine && signedIn && p && !editing && <p className="quiet small pf-note">{shown.showFacts ? 'These facts are on your public page, but for the weeks.' : 'Only you see these. Your public page counts what is in your public rooms, until you choose otherwise in Edit profile.'}</p>}

    {mine ? <Shelf keepsakes={keepsakes} entries={state.entries} onOpen={onOpen} note={signedIn ? (shown.showKeepsakes ? 'Shown on your public page.' : 'Only you see the shelf.') : undefined} />
      : <Shelf keepsakes={p?.keepsakes ?? []} />}

    {p && (signedIn || !mine) && <WorkCards handle={p.handle} work={p.work ?? []} mine={mine} open={slug => go({ at: 'process', handle: p.handle, slug })} />}

    <nav className="seg pf-tabs" role="tablist" aria-label={`${name}’s page`}>
      {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}
    </nav>

    {tab === 'rooms' && (p?.rooms.length ? <section className="chans">{p.rooms.map(r => (
        <div className="chan" key={r.slug}>
          <button className="chan-card cover-card room-card" onClick={() => go({ at: 'room', handle: r.handle, slug: r.slug })}>
            <CoverArt seed={`${r.handle}/${r.slug}`} files={r.covers} src={pic} empty="Nothing in it yet." />
            <span className="cc-body"><b>{r.title}</b><span className="cc-meta">{r.count} block{r.count === 1 ? '' : 's'}</span></span>
          </button>
        </div>))}</section>
      : <Empty title="No public rooms yet">{mine && <p className="quiet">{signedIn ? 'Open one of your rooms and choose Make public. Only that room is sent.' : 'A room is made public from its own page, with an account. Until then every room stays here.'}</p>}</Empty>)}

    {tab === 'kept' && (mine
      ? (localKept.length ? <><p className="quiet small pf-note">What you kept from other people, marked with whose it was. Only what sits in a public room of yours is on your page.</p><div className="blocks">{localKept.map(e => <Block key={e.id} entry={e} onClick={() => onOpen(e.id)} />)}</div></>
        : <Empty title="Nothing kept from anyone yet"><p className="quiet">Open a block in someone’s public room and choose Keep. A copy lands in your archive, marked as theirs.</p></Empty>)
      : theirs.error ? <p className="quiet pf-note">{theirs.error}</p>
      : !theirs.data ? <p className="quiet pf-note">Fetching…</p>
      : theirs.data.blocks.length ? <div className="blocks">{theirs.data.blocks.map(b => (
          <figure className="block" key={b.slug + b.id} tabIndex={0} onClick={() => go({ at: 'block', handle: p!.handle, slug: b.slug, id: b.id })} onKeyDown={e => { if (e.key === 'Enter') go({ at: 'block', handle: p!.handle, slug: b.slug, id: b.id }); }}>
            <div className="b-pic">{b.file ? <img src={pic(b.file)} loading="lazy" alt={b.title} draggable={false} /> : <div className="b-words"><span className="k">{b.kind}</span><p>{(b.body || b.link || b.title).slice(0, 260)}</p></div>}</div>
            <figcaption><span className="t">{b.title}</span><span className="pf-via">{b.via ? `from @${b.via.handle} · ` : ''}in {b.room}</span></figcaption>
          </figure>))}</div>
      : <Empty title="Nothing kept from anyone else is public here" />)}

    {tab === 'following' && (!signedIn ? <Empty title="Following needs an account"><p className="quiet">It is a list you make yourself, kept against an account.</p></Empty>
      : following.error ? <p className="quiet pf-note">{following.error}</p> : !following.data ? <p className="quiet pf-note">Fetching…</p>
      : following.data.people.length ? <section className="fans following"><div className="line-chips">{following.data.people.map(x => <button key={x.handle} className="chip" onClick={() => go({ at: 'person', handle: x.handle })}>{x.name}<span>@{x.handle}</span></button>)}</div><p className="quiet small">Only you see this list.</p></section>
      : <Empty title="This is empty on purpose"><p className="quiet">Ghast won’t suggest people to fill it. Follow someone from their page and they are listed here.</p></Empty>)}

    {tab === 'followers' && (!signedIn ? <Empty title="Followers need an account"><p className="quiet">Nobody can follow a page that is only on this computer.</p></Empty>
      : fans.error ? <p className="quiet pf-note">{fans.error}</p> : !fans.data ? <p className="quiet pf-note">Fetching…</p>
      : fans.data.people.length ? <section className="fans"><div className="line-chips">{fans.data.people.map(x => <button key={x.handle} className="chip" onClick={() => go({ at: 'person', handle: x.handle })} title={`${x.since ? `Since ${fmtDay(x.since)}` : ''}${x.followed ? ' · you follow them too' : ''}`}>{x.name}<span>@{x.handle}{x.followed ? ' · you follow them' : ''}</span></button>)}</div><p className="quiet small">Only you see this list.</p></section>
      : <Empty title="Nobody yet"><p className="quiet">When someone follows you, they are listed here, for you alone.</p></Empty>)}
  </>;
}

/**
 * Said once: someone connected one of your public blocks into a room of their own. A line each, with their words
 * in the serif if they wrote any. It is here this once and not again, and nothing is counted.
 */
export function ConnectedLines({ list, go }: { list: Connected[]; go: (w: PWhere) => void }) {
  if (!list.length) return null;
  return (
    <section className="connected" aria-label="Connected since you were last here">
      {list.map(c => (
        <button key={c.id} onClick={() => go({ at: 'block', handle: c.handle, slug: c.slug, id: c.block })}>
          <span>{connectedLine(c)}</span>{c.words.trim() && <em>{c.words.trim()}</em>}
        </button>
      ))}
    </section>
  );
}
