import { useEffect, useRef, useState } from 'react';
import { Room } from '../../core/rooms';
import { Connected } from '../../core/rewards';
import { AppState, call, onWeb, picture } from '../api';
import { layered } from '../dialog';
import { ContextMenu, Empty, Icon, I, Mark, MenuItem, Skeleton } from '../parts';
import { CoverArt } from '../cover';
import { ConnectedLines, Profile } from './profile';
import { ReportSheet } from './sheets';

interface Via { handle: string; slug: string; id: string }
interface RBlock { id: string; title: string; why: string; kind: string; body: string; link: string; project: string; madeAt: string; file: string; w?: number; h?: number; via?: Via; connections?: number }
interface RRoom { handle: string; name: string; slug: string; title: string; note: string; updatedAt: string; count: number; covers: string[]; blocks?: RBlock[] }
interface RRef { id: string; title: string; kind: string; body: string; file: string }
interface RView { room: RRoom; block: RBlock; index: number; total: number; prev?: RRef; next?: RRef; rooms: { handle: string; name: string; slug: string; title: string; id: string }[] }
export type Where = { at: 'explore' } | { at: 'following' } | { at: 'me' } | { at: 'person'; handle: string } | { at: 'room'; handle: string; slug: string } | { at: 'block'; handle: string; slug: string; id: string };
type Trouble = 'unreachable' | 'signed-out' | 'missing' | 'refused';

const pic = picture;
const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Reads one address from the service. What it returns always belongs to the address asked for, never the one before. */
function useRemote<T>(path: string | null, tick = 0, ended?: () => void): { data: T | null; error: string | null; code: Trouble | null; loading: boolean } {
  const [s, set] = useState<{ key: string; data: T | null; error: string | null; code: Trouble | null }>({ key: '', data: null, error: null, code: null });
  const key = `${path}#${tick}`;
  useEffect(() => {
    if (!path) return;
    let live = true;
    // A session that turned out to be over is worth saying even if the page has moved on: signing out moves it.
    call('remote', path).then((r: any) => { if (r?.code === 'signed-out') ended?.(); if (live) set(r?.error ? { key, data: null, error: r.error, code: r.code ?? 'refused' } : { key, data: r, error: null, code: null }); });
    return () => { live = false; };
  }, [key]);
  if (!path) return { data: null, error: null, code: null, loading: false };
  return s.key === key ? { data: s.data, error: s.error, code: s.code, loading: false } : { data: null, error: null, code: null, loading: true };
}

/** Whether this computer says it has a connection. It can be wrong about "yes"; it is not wrong about "no". */
function useOnline(): boolean {
  const [on, set] = useState(navigator.onLine);
  useEffect(() => {
    const f = () => set(navigator.onLine);
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  return on;
}

const Chan = ({ r, owner, go }: { r: RRoom; owner: boolean; go: (w: Where) => void }) => (
  <div className="chan">
    <button className="chan-card cover-card room-card" onClick={() => go({ at: 'room', handle: r.handle, slug: r.slug })}>
      <CoverArt seed={`${r.handle}/${r.slug}`} files={r.covers} src={pic} empty="" />
      <span className="cc-body"><b>{r.title}</b><span className="cc-meta">{owner ? `@${r.handle} · ` : ''}{count(r.count, 'item')}</span></span>
    </button>
  </div>
);

/**
 * Other people's public rooms. Nothing here is a feed that fills itself:
 * Explore is what was published lately, Following is only who you chose.
 * A block opens as a page of its own: the thing, the owner's why in their
 * words, and where it was connected. Keeping it copies it into your own
 * archive, marked with whose it was. Without a connection, or without an
 * account, the page says which it is and what still works.
 */
export function People({ state, where, go, rooms, onAccount, onOpen, onSettings, toast, phoneNewcomer }: { state: AppState; where: Where; go: (w: Where) => void; rooms: Room[]; onAccount: () => void; onOpen: (id: string) => void; onSettings?: () => void; toast: (t: string) => void; phoneNewcomer?: boolean }) {
  const [tick, setTick] = useState(0);
  const [menu, setMenu] = useState<{ block: RBlock; x: number; y: number } | null>(null);
  const [reporting, setReporting] = useState(false);
  const signedIn = !!state.account, base = state.account?.url || state.serviceURL;
  const online = useOnline(), offline = !online && !isLocal(base);
  const enc = encodeURIComponent;
  // Your own page is yours whether or not anything can be fetched: what is on this computer is drawn at once, what is public is filled in when it arrives.
  const mineHere = where.at === 'me' || (where.at === 'person' && where.handle === state.account?.handle);
  const path = where.at === 'explore' ? '/api/explore' : where.at === 'following' ? (signedIn ? '/api/following' : null) : where.at === 'me' ? (signedIn ? `/api/u/${state.account!.handle}` : null) : where.at === 'person' ? `/api/u/${where.handle}`
    : where.at === 'block' ? `/api/u/${where.handle}/${where.slug}/${enc(where.id)}`
    : `/api/u/${where.handle}/${where.slug}`;
  const [ended, setEnded] = useState(false);
  const { data, error, code, loading } = useRemote<any>(base && !offline ? path : null, tick, () => setEnded(true));
  useEffect(() => { if (signedIn) setEnded(false); }, [signedIn]);
  // Back on the network: ask again, without being asked to.
  const was = useRef(online);
  useEffect(() => { if (online && !was.current) setTick(t => t + 1); was.current = online; }, [online]);
  // A page that shows the archive's facts shows them as they stand: they go up before the page is read by anyone else.
  useEffect(() => { if (mineHere && signedIn && !offline) call('refreshProfile'); }, [mineHere, signedIn, offline]);
  // Connections of your blocks into other people's rooms are said once: read when People is opened, marked as seen
  // the moment they are on screen, and kept on screen only until People is left.
  const [connected, setConnected] = useState<Connected[]>([]);
  useEffect(() => {
    if (!signedIn || offline) return;
    let live = true;
    call('remote', '/api/connections').then((r: any) => {
      if (!live || r?.error || !Array.isArray(r?.connections) || !r.connections.length) return;
      setConnected(r.connections.map((c: any) => ({ ...c, id: `${c.handle}/${c.slug}/${c.block}` })));
      call('connectionsSeen', r.until);
    });
    return () => { live = false; };
  }, [signedIn, offline]);
  const lines = where.at === 'block' || where.at === 'room' ? null : <ConnectedLines list={connected} go={go} />;

  // What was last read of your own page stays on screen while it is read again, so saving or following doesn't blank it.
  const lastMine = useRef<any>(null);
  if (!signedIn) lastMine.current = null;
  else if (mineHere && !error && data && data.handle === state.account?.handle) lastMine.current = data;
  if (mineHere) {
    const p = signedIn && !error && lastMine.current?.handle === state.account?.handle ? lastMine.current : null;
    return <>
      {lines}
      {signedIn && error && <p className="quiet small pf-note">{code === 'unreachable' ? 'Offline — showing your local copy.' : error}</p>}
      <Profile key={`me:${state.account?.handle ?? ''}`} p={p} mine state={state} rooms={rooms} go={go} onAccount={onAccount} onOpen={onOpen} onSettings={onSettings} toast={toast} again={() => setTick(t => t + 1)} />
    </>;
  }
  if (!base) return (
    <Empty title="Sign in to explore">
      <p className="quiet">Public gardens live on a Ghast service.</p>
      <button className="btn primary" onClick={onAccount}>Sign in</button>
    </Empty>
  );
  const me = state.account;
  const inFeed = where.at === 'explore' || where.at === 'following';
  const bar = (
    <div className="people-bar">
      {!phoneNewcomer && <div className="seg people-seg">
        <button className={where.at === 'explore' ? 'on' : ''} onClick={() => go({ at: 'explore' })}>Explore</button>
        <button className={where.at === 'following' ? 'on' : ''} onClick={() => go({ at: 'following' })}>Following</button>
      </div>}
      {offline ? <span className="people-state">Offline</span>
        : !me ? <span className="people-state">Browsing as guest<button className="link" onClick={onAccount}>Sign in</button></span>
        : !inFeed ? <button className="people-state" onClick={() => go({ at: 'me' })} title="Your page"><i className="on" />@{me.handle}{!onWeb && <span>{host(me.url)}</span>}</button>
        : null}
    </div>
  );
  const wrapFeed = (body: React.ReactNode) => inFeed ? <div className="disc-wrap follow-wrap">{bar}{body}</div> : <>{bar}{body}</>;
  if (offline) return wrapFeed(<Empty title="Offline">
    <p className="quiet">Your library works offline. Shared gardens return when connected.</p>
    <button className="btn" onClick={() => setTick(tick + 1)}>Try again</button>
  </Empty>);
  if ((ended || state.sessionEnded) && !signedIn) return wrapFeed(<Empty title="Session ended">
    <p className="quiet">Sign in again to sync. Nothing was lost.</p>
    <button className="btn primary" onClick={onAccount}>Sign in</button><button className="btn" onClick={() => { setEnded(false); call('sessionSeen'); go({ at: 'explore' }); }}>Browse Explore</button>
  </Empty>);
  if (where.at === 'following' && !signedIn) return wrapFeed(
    <div className="follow-empty">
      <span className="follow-empty-mark" aria-hidden="true"><Mark size={26} mood="curious" /></span>
      <h2>Sign in to follow people</h2>
      <p>Follow people to see their published gardens here.</p>
      <button type="button" className="btn primary follow-cta" onClick={onAccount}>Sign in</button>
    </div>
  );
  if (error) return wrapFeed(
    code === 'missing' ? <Empty title={where.at === 'person' ? 'Nobody by that name' : where.at === 'block' ? 'Item no longer public' : 'Collection no longer public'}><p className="quiet">It may have been made private, renamed, or removed.</p><button className="btn" onClick={() => go(where.at === 'block' ? { at: 'room', handle: where.handle, slug: where.slug } : where.at === 'room' ? { at: 'person', handle: where.handle } : { at: 'explore' })}>{where.at === 'block' ? 'Back to collection' : where.at === 'room' ? `See @${where.handle}` : 'Back to Explore'}</button></Empty>
    : <Empty title={code === 'unreachable' ? `Couldn’t reach ${host(base)}` : 'Could not load'}><p className="quiet">{error}{code === 'unreachable' ? ' Your local library is unaffected.' : ''}</p><button className="btn" onClick={() => setTick(tick + 1)}>Try again</button></Empty>
  );
  if (loading || !data) return wrapFeed(<Skeleton kind="covers" n={6} label={`Fetching from ${host(base)}`} />);

  if (where.at === 'explore' || where.at === 'following') {
    const list: RRoom[] = data.rooms ?? [];
    return wrapFeed(<>
      {lines}
      {where.at === 'following' && (data.people ?? []).length > 0 && <div className="line-chips people-chips">{data.people.map((p: any) => <button key={p.handle} className="chip" onClick={() => go({ at: 'person', handle: p.handle })}>{p.name}<span>@{p.handle}</span></button>)}</div>}
      {list.length ? (where.at === 'following' ? (
        <section className="follow-col" aria-label="Following updates">
          {list.map(r => (
            <button key={r.handle + r.slug} type="button" className="follow-row" onClick={() => go({ at: 'room', handle: r.handle, slug: r.slug })}>
              <span className="follow-line"><b>{r.name}</b> kept {count(r.count, 'thing')} in <b>{r.title}</b></span>
              {r.covers.length > 0 && <span className="follow-strip">{r.covers.slice(0, 4).map(c => <img key={c} src={pic(c)} alt="" loading="lazy" />)}</span>}
            </button>
          ))}
        </section>
      ) : <section className="chans">{list.map(r => <Chan key={r.handle + r.slug} r={r} owner go={go} />)}</section>)
        : where.at === 'following' ? (
          <div className="follow-empty">
            <span className="follow-empty-mark" aria-hidden="true"><Mark size={26} mood="curious" /></span>
            <h2>Not following anyone yet</h2>
            <p>People you follow appear here as they publish gardens.</p>
            <button type="button" className="btn primary follow-cta" onClick={() => go({ at: 'explore' })}>Browse Explore</button>
          </div>
        ) : (
          <Empty title="No public gardens yet">
            <p className="quiet">Publish any collection to share it here.</p>
          </Empty>
        )}
    </>);
  }

  if (where.at === 'person') return <>{lines}<Profile key={data.handle} p={data} mine={false} state={state} rooms={rooms} go={go} onAccount={onAccount} onOpen={onOpen} onSettings={onSettings} toast={toast} again={() => setTick(t => t + 1)} /></>;

  const keep = async (block: RBlock, from: RRoom, roomID?: string) => {
    const res = await call('keepRemote', block, { handle: from.handle, slug: from.slug, title: from.title }, roomID);
    toast(res?.error ?? (roomID ? `Kept in ${rooms.find(x => x.id === roomID)?.title}` : `Kept in ${state.settings.currentProject}`));
    return !res?.error;
  };
  if (where.at === 'block') return <RemoteBlock key={data.block.id} v={data} state={state} rooms={rooms} go={go} keep={keep} />;

  const r: RRoom = data, mine = state.account?.handle === r.handle;
  const open = (b: RBlock) => go({ at: 'block', handle: r.handle, slug: r.slug, id: b.id });
  const items = (b: RBlock): (MenuItem | null)[] => [
    { label: 'Open', icon: I.out, run: () => open(b) },
    ...(mine ? [] : [null, { label: `Keep in ${state.settings.currentProject}`, icon: I.plus, run: () => { keep(b, r); } },
      ...rooms.map(room => ({ label: `Add to ${room.title}`, icon: I.arrow, run: () => { keep(b, r, room.id); } }))]),
    ...(b.link ? [null, { label: 'Open the link', icon: I.out, run: () => call('openExternal', b.link) }] : []),
  ];
  const roomUrl = `${base}/${r.handle}/${r.slug}`;
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(roomUrl); toast('Garden link copied'); }
    catch { call('openExternal', roomUrl); }
  };
  return <>
    <header className="room-head pub-room-head">
      <div className="pub-room-crumb">
        <button className="link" onClick={() => go({ at: 'person', handle: r.handle })}>{r.name}</button>
        <span aria-hidden="true">·</span>
        <span>garden</span>
      </div>
      <h2>{r.title}</h2>
      {r.note && <p className="g-note">{r.note}</p>}
      <div className="row pub-room-meta">
        <span className="quiet small">By <button className="link" onClick={() => go({ at: 'person', handle: r.handle })}>@{r.handle}</button> · {count(r.count, 'item')}{mine ? ' · public view' : ''}</span>
        <div className="pub-room-acts">
          <button className="btn" onClick={copyLink}>Copy link</button>
          <button className="btn" onClick={() => call('openExternal', roomUrl)}><Icon d={I.out} size={14} />Open on web</button>
          {!mine && <button className="link room-report" onClick={() => setReporting(true)}>Report</button>}
        </div>
      </div>
    </header>
    <div className="blocks grid pure pub-room-grid">
      {(r.blocks ?? []).map(b => (
        <div key={b.id}>
          <figure className="block" tabIndex={0} onClick={() => open(b)} onKeyDown={e => { if (e.key === 'Enter') open(b); }} onContextMenu={e => { e.preventDefault(); setMenu({ block: b, x: e.clientX, y: e.clientY }); }}>
            <div className="b-pic">
              {b.file ? <img className="loaded" src={pic(b.file)} loading="lazy" alt={b.title} draggable={false} style={b.w && b.h ? { aspectRatio: `${b.w} / ${b.h}` } : undefined} /> : <div className="b-words"><span className="k">{b.kind}</span><p>{(b.body || b.link || b.title).slice(0, 260)}</p></div>}
              {(b.connections ?? 0) > 0 && <span className="b-count" title={`Connected ${b.connections} times`}>{b.connections}</span>}
            </div>
            {b.why.trim() && <figcaption><span className="why">{b.why.trim()}</span></figcaption>}
          </figure>
        </div>
      ))}
    </div>
    {menu && <ContextMenu at={menu} items={items(menu.block)} onClose={() => setMenu(null)} />}
    {reporting && <ReportSheet handle={r.handle} slug={r.slug} title={r.title} onClose={() => setReporting(false)} toast={toast} />}
  </>;
}

/**
 * One block from someone's public room: the thing itself, large; what its
 * owner said about it, marked as theirs; the room it sits in and the
 * public rooms other people connected it to. Arrows walk the room.
 */
function RemoteBlock({ v, state, rooms, go, keep }: { v: RView; state: AppState; rooms: Room[]; go: (w: Where) => void; keep: (b: RBlock, from: RRoom, roomID?: string) => Promise<boolean> }) {
  const { block: b, room: r } = v, mine = state.account?.handle === r.handle;
  const [kept, setKept] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const at = (id: string): Where => ({ at: 'block', handle: r.handle, slug: r.slug, id });
  const back = () => go({ at: 'room', handle: r.handle, slug: r.slug });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName) || e.metaKey || e.ctrlKey || layered() || document.querySelector('.focus, .palette, .scrim, .pop')) return;
      if (e.key === 'ArrowLeft' && v.prev) go(at(v.prev.id));
      else if (e.key === 'ArrowRight' && v.next) go(at(v.next.id));
      else if (e.key === 'Escape') back();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [v.prev?.id, v.next?.id]);
  const take = async (roomID?: string) => { if (busy) return; setBusy(true); const ok = await keep(b, r, roomID); setBusy(false); if (ok) setKept(k => [...k, roomID ?? '']); };
  const words = b.body || (!b.file ? b.link || b.title : '');
  const web = /^https?:\/\//i.test(b.link) ? b.link : '';
  return (
    <article className="rblock">
      <header className="rb-top">
        <button className="link" onClick={back}>{r.title}</button><span className="quiet small">{r.name} @{r.handle}</span>
        <div className="focus-nav">
          <span className="pos">{v.index} of {v.total}</span>
          <button disabled={!v.prev} onClick={() => v.prev && go(at(v.prev.id))} aria-label="Before it in the room"><Icon d={I.left} /></button>
          <button disabled={!v.next} onClick={() => v.next && go(at(v.next.id))} aria-label="After it in the room"><Icon d={I.right} /></button>
        </div>
      </header>
      <div className="rb-sheet">
        <div className="rb-stage">
          {b.file ? <img src={pic(b.file)} alt={b.title} draggable={false} style={b.w && b.h ? { aspectRatio: `${b.w} / ${b.h}` } : undefined} />
            : <div className="focus-words"><span className="k">{b.kind}</span><p>{words}</p></div>}
        </div>
        <aside className="focus-side rb-side">
          <h2>{b.title}</h2>
          {b.why.trim() && <div className="rb-why"><label className="f-label">Why, in @{r.handle}’s words</label><p>{b.why.trim()}</p></div>}
          {b.file && b.body.trim() && <p className="rb-body">{b.body.trim()}</p>}
          <dl className="meta">
            <dt>Kind</dt><dd>{b.kind}</dd>
            {b.madeAt && <><dt>Made</dt><dd>{new Date(b.madeAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</dd></>}
            {b.project && <><dt>Project</dt><dd>{b.project}</dd></>}
            {b.w && b.h ? <><dt>Dimensions</dt><dd>{b.w} × {b.h}</dd></> : null}
            {b.via && <><dt>First kept by</dt><dd><button className="link" onClick={() => go({ at: 'block', ...b.via! })}>@{b.via.handle}</button></dd></>}
          </dl>
          {mine ? <p className="quiet small rb-mine">Public view of your item. Edit it in your library.</p> : (
            <div className="rb-keep">
              <button className="btn primary" disabled={busy || kept.includes('')} onClick={() => take()}>{kept.includes('') ? `Kept in ${state.settings.currentProject}` : <><Icon d={I.plus} size={14} />Keep in {state.settings.currentProject}</>}</button>
              {web && <button className="btn" onClick={() => call('openExternal', web)}><Icon d={I.out} size={13} />Open the link</button>}
              {rooms.length > 0 && <>
                <label className="f-label">Or keep it in a room</label>
                {rooms.map(room => <button key={room.id} className={`pop-row check ${kept.includes(room.id) ? 'on' : ''}`} disabled={busy || kept.includes(room.id)} onClick={() => take(room.id)}><span>{room.title}</span><em>{room.ids.length}</em></button>)}
              </>}
              <p className="quiet small">Saved to your library, credited to @{(b.via ?? r).handle}.</p>
            </div>
          )}
          <div className="f-tabs"><button className="on">Connections <em>{1 + v.rooms.length}</em></button></div>
          <div className="f-conns">
            <button onClick={back}><span>{r.title}</span><em>{r.count}</em><i>@{r.handle}</i></button>
            {v.rooms.map(x => <button key={x.handle + x.slug + x.id} onClick={() => go({ at: 'room', handle: x.handle, slug: x.slug })}><span>{x.title}</span><em /><i>@{x.handle}</i></button>)}
          </div>
          <div className="f-actions">
            <button onClick={() => call('openExternal', `${state.account?.url || state.serviceURL}/${r.handle}/${r.slug}/${encodeURIComponent(b.id)}`)}><Icon d={I.out} />Open on the web</button>
          </div>
        </aside>
      </div>
    </article>
  );
}
