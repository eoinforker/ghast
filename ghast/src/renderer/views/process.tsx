import { useEffect, useState } from 'react';
import { utc, whatWord } from '../../core/attest';
import type { Trail, TrailStep } from '../../core/process';
import { AppState, call, picture } from '../api';
import { CoverArt } from '../cover';
import { Empty, Icon, I } from '../parts';
import './process.css';

/** A project under Work on someone's page, as the service gives it. */
export interface PWork { slug: string; title: string; note: string; covers: string[]; count: number; updatedAt: string; path: string; first?: string; shipped?: { id: string; at: string; file?: string }; counts: Trail['counts']; verified: number }
interface Line { hash: string; at: string }
interface PProcess { room: { handle: string; name: string; slug: string; title: string; note: string; covers: string[] }; trail: Trail; marks: Record<string, { why?: Line; picture?: Line }>; key: { id: string; key: string; dev: boolean } | null }

const dayOf = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const KIND: Record<TrailStep['kind'], string> = { capture: 'Captured', why: 'Kept with a reason', decision: 'Decided', opened: 'Direction opened', merged: 'Chosen', abandoned: 'Dead end' };
const STATE: Record<string, string> = { open: 'Open', merged: 'Chosen', abandoned: 'Dead end' };

/** Work on a person's page: the projects they show with their process. Nothing is here until they choose one. */
export function WorkCards({ handle, work, open, mine }: { handle: string; work: PWork[]; open: (slug: string) => void; mine: boolean }) {
  if (!work.length) return mine ? <p className="quiet small pf-note work-none">Work is empty until you choose. A public project’s sheet has <b>Show the process</b>: its directions and your reasons go on its page, and it is listed here.</p> : null;
  return (
    <section className="pf-work" aria-label="Work">
      <h3 className="pf-work-h">Work<span>Shown with the process: the directions tried and why, each picture and why with a mark anyone can check.</span></h3>
      <div className="chans">{work.map(w => (
        <div className="chan" key={w.slug}>
          <button className="chan-card cover-card room-card" onClick={() => open(w.slug)}>
            <CoverArt seed={`${handle}/${w.slug}`} files={w.covers} src={picture} empty="Nothing in it yet." />
            <span className="cc-body"><b>{w.title}</b>
              <span className="cc-meta">{count(w.counts.blocks, 'step')} · {count(w.counts.directions, 'direction')}{w.first ? ` · ${dayOf(w.first)}${w.shipped ? ` to ${dayOf(w.shipped.at)}` : ''}` : ''}</span>
              {w.verified > 0 && <span className="work-seal"><Seal />{w.verified} verified by Ghast</span>}
            </span>
          </button>
        </div>))}</div>
    </section>
  );
}

const Seal = () => <svg className="seal-i" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2 9.6 2.6l2.1-.2.6 2 1.8 1.1-.7 2 .7 2-1.8 1.1-.6 2-2.1-.2L8 14.8l-1.6-1.4-2.1.2-.6-2-1.8-1.1.7-2-.7-2 1.8-1.1.6-2 2.1.2Z" fill="currentColor" /><path d="m5.4 8.2 1.8 1.7 3.5-3.6" fill="none" stroke="var(--paper)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/**
 * A project's process, as anyone sees it: the directions tried and the reasons, the trail from the first capture to
 * what shipped, and on each step the mark the service signed. A mark opens its line on the web, where it is checked;
 * it says what was seen and when, and never who made it.
 */
export function ProcessView({ handle, slug, state, back }: { handle: string; slug: string; state: AppState; back: () => void }) {
  const [s, set] = useState<{ data: PProcess | null; error: string | null }>({ data: null, error: null });
  const base = state.account?.url || state.serviceURL;
  useEffect(() => {
    let live = true;
    call('remote', `/api/process/${handle}/${slug}`).then((r: any) => { if (live) set(r?.error ? { data: null, error: r.error } : { data: r, error: null }); });
    return () => { live = false; };
  }, [handle, slug]);
  if (s.error) return <Empty title="That process isn’t public"><p className="quiet">Its owner may have taken it off their page, or made the project private.</p><button className="btn" onClick={back}>See @{handle}</button></Empty>;
  if (!s.data) return <p className="quiet people-wait">Fetching the process…</p>;
  const { room: r, trail: t, marks, key } = s.data, verified = Object.keys(marks).length;
  const web = (p: string) => call('openExternal', base + p);
  const seal = (x: TrailStep) => {
    const m = x.block ? marks[x.block] : undefined;
    if (x.kind === 'opened') return null;
    if (!m) return key ? <p className="pr-unseen">Not attested</p> : null;
    return <div className="pr-seals">
      {m.picture && <button className="pr-seal" onClick={() => web(`/verify/${m.picture!.hash}`)} title={`Ghast saw this exact picture in @${r.handle}’s account by ${utc(m.picture.at)}. It does not say who made it.`}><Seal />Verified by Ghast<small>picture seen {utc(m.picture.at)}</small></button>}
      {m.why && <button className="pr-seal" onClick={() => web(`/verify/${m.why!.hash}`)} title={`Ghast saw this exact ${whatWord({ file: !!x.file, why: !!x.why })} in @${r.handle}’s account by ${utc(m.why.at)}. It does not say who made it.`}><Seal />Verified by Ghast<small>{whatWord({ file: !!x.file, why: !!x.why })} seen {utc(m.why.at)}</small></button>}
    </div>;
  };
  return (
    <article className="pr">
      <header className="room-head pr-head">
        <button className="link" onClick={back}>{r.name} @{r.handle}</button>
        <div className="pr-cover"><CoverArt seed={`${r.handle}/${r.slug}`} files={[]} /></div>
        <p className="pr-label">The process</p>
        <h2>{r.title}</h2>
        {r.note && <p className="g-note">{r.note}</p>}
        <div className="row">
          <button className="btn" onClick={() => web(`/${r.handle}/${r.slug}/process`)}><Icon d={I.out} size={14} />Open on the web</button>
          <button className="btn quiet" onClick={() => web('/verify')}>How a mark is checked</button>
        </div>
      </header>
      <dl className="pf-facts">
        <div><dt>First capture</dt><dd>{t.first ? dayOf(t.first) : '—'}</dd></div>
        <div><dt>Shipped</dt><dd>{t.shipped ? dayOf(t.shipped.at) : '—'}</dd></div>
        <div><dt>Directions</dt><dd>{t.counts.directions ? `${t.counts.directions}, ${t.counts.chosen} chosen, ${t.counts.abandoned} let go` : 'One line'}</dd></div>
        <div><dt>Verified by Ghast</dt><dd>{key ? `${verified} of ${count(t.counts.blocks, 'step')}` : 'Not on this service'}</dd></div>
      </dl>
      {t.directions.length > 0 && <section className="pr-dirs">
        <h3>Directions tried</h3>
        <div className="pr-dir-list">{t.directions.map(d => (
          <div key={d.id} className={`pr-dir is-${d.state}`}>
            <span className={`pr-chip is-${d.state}`}>{STATE[d.state]}</span>
            <b>{d.name}</b>
            {d.reason ? <p className="said">{d.reason}</p> : d.state !== 'open' && <p className="quiet small">No reason written.</p>}
            <small>{dayOf(d.at)}{d.closedAt ? ` to ${dayOf(d.closedAt)}` : ''} · {count(d.blocks, 'block')}</small>
          </div>))}</div>
      </section>}
      <section className="pr-trail-wrap">
        <h3>The trail</h3>
        <ol className="pr-trail">{t.steps.map((x, i) => (
          <li key={(x.block ?? x.direction?.id ?? '') + i} className={`pr-step is-${x.kind}${x.shipped ? ' is-shipped' : ''}`}>
            <div className="pr-step-body">
              <p className="pr-meta"><b>{dayOf(x.at)}</b><span>{KIND[x.kind]}</span>{x.direction && x.kind !== 'opened' && <span>on {x.direction.name}</span>}{x.first && <em className="pr-flag">First capture</em>}{x.shipped && <em className="pr-flag">Shipped</em>}{x.pivot && <em className="pr-flag">Turning point</em>}</p>
              <h4>{x.title || 'Untitled'}</h4>
              {x.why ? <p className="said">{x.why}</p> : (x.kind === 'merged' || x.kind === 'abandoned') && <p className="quiet small">No reason written.</p>}
              {x.alternatives && <p className="quiet small">Also on the table: {x.alternatives}</p>}
              {seal(x)}
            </div>
            {x.file && <img className="pr-shot" src={picture(x.file)} alt={x.title} loading="lazy" draggable={false} />}
          </li>))}</ol>
      </section>
      <p className="quiet small pr-honest">Each mark is a line the Ghast service signed when it first saw that exact picture and why in @{r.handle}’s account. It proves they existed there by then, unchanged since; not who made them.{key?.dev ? ' This service signs with a development key.' : ''}</p>
    </article>
  );
}
