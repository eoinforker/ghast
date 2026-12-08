import { useMemo, useState } from 'react';
import { LENSES, LensID, Skeleton, renderMarkdown, skeleton, sourceOf } from '../../core/story';
import { Entry, KIND_LABEL, displayTitle, isAutomatic } from '../../core/types';
import { call, fmtDay, media, onWeb } from '../api';
import { OnComputer } from '../web';
import { Empty, Icon, I, press } from '../parts';

/**
 * Telling it. The same archive, cut for whoever it's for: a coding
 * agent, this week's stakeholders, a startup, a larger company. Ghast
 * picks the moments and the order and quotes your reasons. Where a
 * reason is missing it says so; it doesn't write one.
 */
export function Tell({ project, entries, onOpen, toast, lens, setLens }: { project: string; entries: Entry[]; onOpen: (id: string) => void; toast: (t: string) => void; lens: LensID; setLens: (l: LensID) => void }) {
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [mcp, setMcp] = useState<{ json: string; claudeCode: string } | null>(null);
  const now = useMemo(() => entries.reduce((m, e) => Math.max(m, Date.parse(e.createdAt)), 0) || Date.now(), [entries]);
  const since = lens === 'update' ? now - days * 86400_000 : undefined;
  const s: Skeleton = useMemo(() => skeleton(lens, project, entries, { since, now }), [lens, project, entries, since]);

  if (!entries.length) return <Empty title="Nothing to tell yet"><p className="quiet">Once the project has captures, Ghast can cut it for an agent, a team or a case study.</p></Empty>;

  const save = async (format: 'md' | 'html') => {
    setBusy(true);
    const r = await call('tell', project, lens, format, since);
    setBusy(false);
    toast(format === 'html' ? 'Opened as a page' : `Saved to ${r.folder}`);
  };
  const handoff = async (agent: string) => {
    setBusy(true);
    const r = await call('handoff', project, { agent });
    setBusy(false);
    toast(`${r.files} files handed off · prompt copied`);
  };

  return (
    <div className="tell">
      <nav className="lenses">
        <h4>Cut it for</h4>
        {LENSES.map(l => (
          <button key={l.id} className={l.id === lens ? 'on' : ''} onClick={() => setLens(l.id)}>
            <span className="t">{l.name}</span><span className="m">{l.for}</span>
          </button>
        ))}
        <p className="note">One archive, many tellings. Capturing is one job; this is the other.</p>
      </nav>

      <div className="tell-main">
        <header>
          <div>
            <h2>{s.lens.name}</h2>
            <p>{s.lens.blurb}</p>
          </div>
          <div className="tell-actions">
            {lens === 'update' && <div className="seg">{[7, 14, 30].map(d => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d} days</button>)}</div>}
            <button className="btn" disabled={busy} onClick={() => { call('copy', renderMarkdown(s, { bare: lens === 'agent' })); toast('Copied as Markdown'); }}><Icon d={I.copy} />Copy</button>
            {!onWeb && lens !== 'agent' && <button className="btn" disabled={busy} onClick={() => save('html')}>Open as a page</button>}
            {!onWeb && lens !== 'agent' && <button className="btn" disabled={busy} onClick={() => save('md')}>Save Markdown</button>}
            {!onWeb && lens === 'agent' && <button className="btn" disabled={busy} onClick={() => handoff('folder')}><Icon d={I.folder} />Hand off folder</button>}
            {!onWeb && lens === 'agent' && <button className="btn primary" disabled={busy} onClick={() => handoff('claude')}>Open in Claude Code</button>}
          </div>
        </header>

        <p className="coverage">
          <b>{s.explained} of {s.used}</b> moments here have a reason in your words.
          {s.used > s.explained && <> The rest are marked <mark>yours to write</mark>.</>}
        </p>

        {onWeb && <OnComputer className="tell-web">{lens === 'agent' ? 'Handing a folder to a coding agent, and letting it ask Ghast directly, need the files on a computer.' : 'Saving this as a page or a file with its pictures needs the files on a computer.'} Copy works here.</OnComputer>}
        {lens === 'agent' && !onWeb && (
          <div className="agent-box">
            <p><b>Skip the handoff: let your agent ask Ghast directly.</b> Ghast ships a small MCP server, so Claude Code, Cursor or Codex can pull this context, look at a capture, or see how something evolved, without you dragging screenshots in. It answers only while the <b>Agents on this computer</b> switch is on (Settings, Agents), and turning it off stops it at once.</p>
            {!mcp ? <button className="btn" onClick={async () => setMcp(await call('mcpConfig'))}>Show setup</button> : <>
              <label>Claude Code</label>
              <pre {...press(() => { call('copy', mcp.claudeCode); toast('Command copied'); }, 'Copy the command')}>{mcp.claudeCode}</pre>
              <label>Cursor, Codex and others (mcp.json)</label>
              <pre {...press(() => { call('copy', mcp.json); toast('Config copied'); }, 'Copy the configuration')}>{mcp.json}</pre>
            </>}
          </div>
        )}

        {!s.sections.length && <Empty title="Not enough for this cut yet"><p className="quiet">{lens === 'update' ? 'Nothing was decided or changed in this stretch. Try a longer one.' : 'This cut needs more of the kind of moments it’s built from.'}</p></Empty>}

        {s.sections.map(sec => (
          <section className="sk-section" key={sec.heading}>
            <h3>{sec.heading}</h3>
            {sec.ask && <p className="ask">{lens !== 'agent' && <mark>Yours to write</mark>} {sec.ask}</p>}
            {(sec.threads ?? []).map(t => {
              const pics = t.entries.filter(e => e.imageFile);
              return (
                <div className="sk-thread" key={t.id}>
                  <h4>{t.title} <span>{t.entries.length} versions · {fmtDay(t.entries[0].createdAt)} → {fmtDay(t.entries[t.entries.length - 1].createdAt)}</span></h4>
                  <div className="sk-strip">{pics.map(e => <figure key={e.id} {...press(() => onOpen(e.id), `Open the version from ${fmtDay(e.createdAt)}`)}><img src={media(e.imageFile)} loading="lazy" alt="" /><figcaption>{fmtDay(e.createdAt)}{e.rationale.trim() && <em>{e.rationale.trim()}</em>}</figcaption></figure>)}</div>
                </div>
              );
            })}
            {!!sec.entries.length && (
              <div className="sk-grid">
                {sec.entries.map(e => {
                  const src = sourceOf(e);
                  return (
                    <figure key={e.id} {...press(() => onOpen(e.id))}>
                      {e.imageFile ? <img src={media(e.imageFile)} loading="lazy" alt="" /> : <div className="sk-words">{(e.kind === 'text' ? `“${e.body}”` : e.body || e.prompt || '').slice(0, 240)}</div>}
                      <figcaption>
                        <b>{displayTitle(e)}</b>
                        <span className="m">{KIND_LABEL[e.kind]} · {fmtDay(e.createdAt)}{src ? ` · ${src.label}` : ''}</span>
                        {e.rationale.trim() ? <em>{e.rationale.trim()}</em> : (!isAutomatic(e) && e.kind !== 'text' && <span><mark>Why: yours to write</mark></span>)}
                        {e.alternatives.trim() && <span className="alt">Also considered: {e.alternatives.trim()}</span>}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
