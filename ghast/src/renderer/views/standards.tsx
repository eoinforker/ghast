import { useMemo, useState } from 'react';
import {
  BRAND_APPROVALS, BrandApproval, BrandColour, BrandColourRole, BrandLogo, BrandPair, BrandSpec, BrandTypeRole,
  COLOUR_ROLES, contrastReport, extractBrandSuggestions, hasBrandContent, normalizeHex,
} from '../../core/brand';
import { Cite, MemoryEdits, addOwn, cleanEdits, isDroppedEntry, pin, removeOwn, reword, strike } from '../../core/memory';
import { ROOMS_KEY, roomsOf } from '../../core/rooms';
import {
  EMPTY, PrincipleOffer, SECTIONS, SectionID, StdPrinciple, Standards as Doc, basisOf, buildStandards, deadEndKind, ensureStandardsRoom, howMade, nextStep, offerPrinciples, shareableStandards, standardsHTML, standardsMarkdown,
  standardsRoomOf, titleOf,
} from '../../core/standards';
import { STANDARDS_CSS } from '../../core/standardslook';
import { Entry, displayTitle, isImageFile, iso } from '../../core/types';
import { AppState, call, media, onWeb, thumb as thumbUrl } from '../api';
import { Icon, I } from '../parts';
import { ShareSheet, whoCanSee } from './share';
import { useColours } from './memory';
import './standards.css';

const DISMISSED_KEY = 'ghast.dismissedOffers';
const readDismissed = (): string[] => { try { const v = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const writeDismissed = (keys: string[]) => { try { localStorage.setItem(DISMISSED_KEY, JSON.stringify(keys.slice(-60))); } catch {} };
const uid = () => Math.random().toString(36).slice(2, 10);
const ROLE_LABEL = Object.fromEntries(COLOUR_ROLES) as Record<BrandColourRole, string>;
const APPROVAL_LABEL = Object.fromEntries(BRAND_APPROVALS) as Record<BrandApproval, string>;
const BG_OPTIONS: readonly ['light' | 'dark' | 'any', string][] = [['light', 'Light ground'], ['dark', 'Dark ground'], ['any', 'Any ground']];

/**
 * The one sheet the standards are drawn in, shared with the published and printable pages, adopted once. Not a <style>
 * element: in a browser the page's Content-Security-Policy allows only its own files, and a constructed sheet is not one.
 */
let adopted = false;
function adoptLook() {
  if (adopted || typeof CSSStyleSheet === 'undefined') return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STANDARDS_CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  adopted = true;
}

/**
 * The Standards view: a project (or the whole library) as its own client-ready brand guidelines and standards,
 * with the person's hand on it. Drawn in the same sheet the published and printable pages use (core/standardslook.ts).
 */
export function Standards({ state, scope, onOpen, onMemory, onAccount, toast }: {
  state: AppState; scope: string | null; onOpen: (id: string) => void; onMemory: () => void; onAccount: () => void; toast: (t: string) => void;
}) {
  adoptLook();
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  const edits = useMemo(() => cleanEdits(state.settings.memory), [state.settings.memory]);
  const rooms = useMemo(() => roomsOf(state.themes), [state.themes]);
  const s = useMemo(() => buildStandards({ entries: state.entries, projects: state.projects, rooms, edits, scope, audience: 'self' }), [state.entries, state.projects, rooms, edits, scope]);
  const inScope = useMemo(() => scope === null ? state.entries.filter(e => !e.example) : state.entries.filter(e => e.project === scope), [state.entries, scope]);
  useColours(inScope);
  const byId = useMemo(() => new Map(state.entries.map(e => [e.id, e])), [state.entries]);
  const imageEntries = useMemo(() => inScope.filter(e => isImageFile(e.imageFile) && !isDroppedEntry(e)), [inScope]);
  const brand: BrandSpec = s.brand ?? {};
  const suggestions = useMemo(() => scope ? extractBrandSuggestions(inScope, brand, isDroppedEntry) : { hexes: [], fonts: [] }, [scope, inScope, brand]);
  const offers = useMemo(() => offerPrinciples(inScope, s.principles, new Set(dismissed)), [inScope, s.principles, dismissed]);
  const save = (next: MemoryEdits) => call('saveSettings', { memory: next });
  const saveBrand = (patch: Partial<BrandSpec>) => {
    if (!scope) return;
    const next: BrandSpec = { ...brand, ...patch, updatedAt: iso(new Date()) };
    call('updateProject', scope, { brand: next });
  };
  const dismissOffer = (key: string) => { const next = [...new Set([...dismissed, key])]; setDismissed(next); writeDismissed(next); };
  const acceptOffer = (offer: PrincipleOffer, text: string) => {
    const clean = text.trim() || offer.text;
    save(addOwn(edits, clean, iso(new Date()), scope));
    dismissOffer(offer.key);
    toast('Added to your principles, and pinned');
  };
  const never = (id: string, on: boolean) => { call('updateMany', [id], { neverShare: on }); toast(on ? 'Never shared: not on a page, not with an AI tool' : 'Can be shared again'); };
  const live = s.principles.filter(p => !p.struck), struck = s.principles.filter(p => p.struck);
  const next = nextStep(s);
  const cite = (c: Cite) => <CiteRow key={c.id} c={c} e={byId.get(c.id)} all={scope === null} onOpen={onOpen} onNever={never} />;
  const thumb = (c: Cite) => <Thumb key={c.id} c={c} e={byId.get(c.id)} onOpen={onOpen} />;
  const hasPic = (c: Cite) => isImageFile(byId.get(c.id)?.imageFile);
  const none = (id: SectionID) => <p className="std-none">{EMPTY[id]}</p>;
  const Sec = ({ i, children }: { i: number; children: React.ReactNode }) => {
    const x = SECTIONS[i];
    return <section className="std-sec" id={`std-${x.id}`} aria-labelledby={`std-${x.id}-h`}><div className="std-sec-h"><h2 id={`std-${x.id}-h`}>{x.name}</h2><p>{x.note}</p></div><div>{children}</div></section>;
  };
  const BrandSec = ({ id, name, note, children }: { id: string; name: string; note: string; children: React.ReactNode }) => (
    <section className="std-sec" id={`std-${id}`} aria-labelledby={`std-${id}-h`}><div className="std-sec-h"><h2 id={`std-${id}-h`}>{name}</h2><p>{note}</p></div><div>{children}</div></section>
  );
  const go = (id: string) => document.getElementById(`std-${id}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  const brandHexSet = useMemo(() => new Set((brand.colours ?? []).map(c => c.hex.toLowerCase())), [brand.colours]);
  const extractedPalette = useMemo(() => s.palette.filter(x => !brandHexSet.has(x.hex.toLowerCase())), [s.palette, brandHexSet]);
  const showBrandSections = scope !== null || hasBrandContent(brand);
  const tocItems: { id: string; name: string }[] = [
    SECTIONS[0],
    SECTIONS[1],
    SECTIONS[2],
    ...(showBrandSections ? [{ id: 'voice', name: 'Voice' }, { id: 'pairs', name: 'Do’s & Don’ts' }, { id: 'logos', name: 'Logos' }] : []),
    SECTIONS[3],
    SECTIONS[4],
    SECTIONS[5],
  ];

  const confirmColour = (hex: string, name?: string, role?: BrandColourRole, citeId?: string) => {
    const clean = normalizeHex(hex);
    if (!clean) return;
    const cur = brand.colours ?? [];
    if (cur.some(c => c.hex.toLowerCase() === clean)) { toast(`${clean} is already in your palette`); return; }
    const nextRole: BrandColourRole = role ?? (cur.length === 0 ? 'primary' : cur.length === 1 ? 'secondary' : 'accent');
    const c: BrandColour = { id: uid(), name: (name?.trim() || (cur.length === 0 ? 'Primary' : clean.toUpperCase())), hex: clean, role: nextRole, ...(citeId ? { citeId } : {}) };
    saveBrand({ colours: [...cur, c] });
    toast(`Confirmed ${c.name} (${clean})`);
  };
  const removeColour = (id: string) => { saveBrand({ colours: (brand.colours ?? []).filter(c => c.id !== id) }); toast('Removed from brand colours'); };
  const addTypeRole = (item: Omit<BrandTypeRole, 'id'>) => {
    const cur = brand.typeScale ?? [];
    saveBrand({ typeScale: [...cur, { ...item, id: uid() }] });
    toast(`Added ${item.family} to type scale`);
  };
  const removeTypeRole = (id: string) => { saveBrand({ typeScale: (brand.typeScale ?? []).filter(t => t.id !== id) }); toast('Removed type role'); };

  return (
    <div className="standards">
      <article className="std" aria-label={`Standards: ${titleOf(s)}`}>
        <Out s={s} scope={scope} state={state} rooms={rooms} byId={byId} onAccount={onAccount} onMemory={onMemory} toast={toast} />
        <header className="std-head">
          <h1>{titleOf(s)}</h1>
          {scope && <CoverMeta brand={brand} onSave={saveBrand} />}
          {s.about ? <p className="std-lede said">{s.about}</p> : <p className="std-lede">Notes, palettes, and themes gathered from this collection.</p>}
          <Strip s={s} />
          <p className="std-made">{howMade(s)}{s.example ? ' An example that came with Ghast.' : ''}</p>
          <nav className="std-toc" aria-label="Sections">{tocItems.map(x => <a key={x.id} href={`#std-${x.id}`} onClick={e => { e.preventDefault(); go(x.id); }}>{x.name}</a>)}</nav>
          {next && <p className="std-next" role="status">{!live.length ? 'Add notes to items that click — recurring themes and principles will gather here.' : next}</p>}
        </header>

        {Sec({ i: 0, children: <>
          {offers.length > 0 && <div className="std-offers">{offers.map(o => <OfferCard key={o.key} offer={o} thumb={thumb} onKeep={t => acceptOffer(o, t)} onSkip={() => dismissOffer(o.key)} />)}</div>}
          {live.length ? <ol className="std-ps">{live.map((p, i) => <Principle key={p.key} n={i + 1} p={p} edits={edits} save={save} cite={cite} />)}</ol> : !offers.length && none('principles')}
          <AddOwn scope={scope} onAdd={text => { save(addOwn(edits, text, iso(new Date()), scope)); toast('Added to your principles, and pinned'); }} />
          {struck.length > 0 && <div className="std-struck"><p className="std-basis">Struck out: kept here for you, never on a page or given to an AI tool.</p>
            <ol className="std-ps">{struck.map(p => <Principle key={p.key} n={0} p={p} edits={edits} save={save} cite={cite} />)}</ol></div>}
        </> })}

        {Sec({ i: 1, children: <>
          {scope && suggestions.hexes.length > 0 && (
            <div className="std-sugs" role="region" aria-label="Suggested hex colours from your notes">
              <span className="std-sugs-k">Mentioned in your whys — click to confirm:</span>
              <div className="std-sugs-row">
                {suggestions.hexes.map(h => (
                  <button key={h.hex} type="button" className="std-sug-chip" onClick={() => confirmColour(h.hex, undefined, undefined, h.cite.id)} title={h.context}>
                    <i className="std-sug-dot" style={{ background: h.hex }} aria-hidden />
                    <span>{h.hex}</span>
                    <em>+ Confirm</em>
                  </button>
                ))}
              </div>
            </div>
          )}
          {(brand.colours?.length ?? 0) > 0 && (
            <ul className="std-sws">
              {brand.colours!.map(c => {
                const cr = contrastReport(c.hex);
                const bgLabel = cr.bestBg === '#ffffff' ? 'on light' : 'on dark';
                return (
                  <li key={c.id} className="std-sw std-sw-brand">
                    <button type="button" className="std-chip std-chip-btn" style={{ background: c.hex }} title={`Copy ${c.hex}`} aria-label={`Copy ${c.name} ${c.hex}`}
                      onClick={() => { call('copy', c.hex); toast(`Copied ${c.hex}`); }} />
                    <div className="std-sw-head">
                      <b>{c.name}</b>
                      <span className="std-role">{ROLE_LABEL[c.role] ?? c.role}</span>
                      {scope && <button type="button" className="std-x" onClick={() => removeColour(c.id)} aria-label={`Remove ${c.name}`}>×</button>}
                    </div>
                    <span className="std-hex">{c.hex}</span>
                    <small className={`std-contrast ${cr.grade === 'Fail' ? 'fail' : 'pass'}`}>{cr.bestRatio}:1 · {cr.grade} {bgLabel}</small>
                    {c.note && <small>{c.note}</small>}
                  </li>
                );
              })}
            </ul>
          )}
          {scope && <AddColour onAdd={c => confirmColour(c.hex, c.name, c.role)} />}
          {extractedPalette.length > 0 && <>
            {(brand.colours?.length ?? 0) > 0 && <p className="std-subhead">Drawn from kept pictures</p>}
            <ul className="std-sws">{extractedPalette.map(x => (
              <li key={x.hex} className="std-sw"><span className="std-chip" style={{ background: x.hex }} aria-hidden />
                <div className="std-sw-top">
                  <span className="std-hex">{x.hex}</span>
                  {scope && <button type="button" className="std-promote" onClick={() => confirmColour(x.hex, undefined, undefined, x.cites[0]?.id)}>Confirm</button>}
                </div>
                <small>Seen in {x.cites.slice(0, 2).map(c => c.title).join(', ')}{x.cites.length > 2 ? ` and ${x.cites.length - 2} more` : ''}</small><span className="std-from">{x.cites.map(thumb)}</span></li>))}</ul>
          </>}
          {!(brand.colours?.length) && !extractedPalette.length && <p className="std-none">{inScope.some(e => isImageFile(e.imageFile) && !e.colours) ? 'Reading the colours of your kept pictures…' : EMPTY.palette}</p>}
        </> })}

        {Sec({ i: 2, children: <>
          {scope && suggestions.fonts.length > 0 && (
            <div className="std-sugs" role="region" aria-label="Suggested typefaces from your notes">
              <span className="std-sugs-k">Typefaces named in your whys — add to scale:</span>
              <div className="std-sugs-row">
                {suggestions.fonts.map(f => (
                  <button key={f.family} type="button" className="std-sug-chip" onClick={() => addTypeRole({ role: (brand.typeScale?.length ?? 0) === 0 ? 'Display' : 'Body', family: f.family, citeId: f.cite.id })} title={f.context}>
                    <span>{f.family}</span>
                    <em>+ Add</em>
                  </button>
                ))}
              </div>
            </div>
          )}
          {(brand.typeScale?.length ?? 0) > 0 && (
            <ul className="std-scale">
              {brand.typeScale!.map(t => (
                <li key={t.id} className="std-scale-row">
                  <div className="std-scale-meta">
                    <span className="std-role">{t.role}</span>
                    <b>{t.family}</b>
                    <small>{[t.weight, t.size ? `${t.size}${t.lineHeight ? ` / ${t.lineHeight}` : ''}` : ''].filter(Boolean).join(' · ') || 'Primary face'}</small>
                    {scope && <button type="button" className="std-x" onClick={() => removeTypeRole(t.id)} aria-label={`Remove ${t.role}`}>×</button>}
                  </div>
                  <p className="std-specimen" style={{ fontFamily: `"${t.family}", var(--sans)`, fontWeight: t.weight || undefined }}>{t.sample || 'Aa Bb Cc · The quick brown fox jumps over the lazy dog.'}</p>
                </li>
              ))}
            </ul>
          )}
          {scope && <AddTypeRole onAdd={addTypeRole} />}
          {s.type.length > 0 && <>
            {(brand.typeScale?.length ?? 0) > 0 && <p className="std-subhead">Mentioned in your reasons</p>}
            <ul className="std-faces">{s.type.map(t => (
              <li key={t.name} className={`std-face${t.liked ? '' : ' not'}`}><div className="std-face-n"><b>{t.name}</b><span>{t.liked ? `Named in ${t.cites.length} reason${t.cites.length === 1 ? '' : 's'}` : 'Spoken of as not right'}</span></div><ul className="std-cites">{t.cites.map(cite)}</ul></li>))}</ul>
          </>}
          {!(brand.typeScale?.length) && !s.type.length && none('type')}
        </> })}

        {showBrandSections && (
          <BrandSec id="voice" name="Voice" note="How the brand sounds, the traits it keeps, and the wording it avoids.">
            <VoiceBlock voice={brand.voice} editable={!!scope} onSave={v => { saveBrand({ voice: v }); toast('Brand voice saved'); }} />
          </BrandSec>
        )}

        {showBrandSections && (
          <BrandSec id="pairs" name="Do’s & Don’ts" note="Concrete pairings of what to keep doing and what to avoid.">
            <PairsBlock pairs={brand.pairs ?? []} entries={imageEntries} byId={byId} editable={!!scope} onOpen={onOpen}
              onAdd={p => { saveBrand({ pairs: [...(brand.pairs ?? []), { ...p, id: uid() }] }); toast('Added Do / Don’t pair'); }}
              onRemove={id => { saveBrand({ pairs: (brand.pairs ?? []).filter(p => p.id !== id) }); toast('Removed pair'); }} />
          </BrandSec>
        )}

        {showBrandSections && (
          <BrandSec id="logos" name="Logos" note="Approved marks, clear space, minimum size, and background rules.">
            <LogosBlock logos={brand.logos ?? []} entries={imageEntries} byId={byId} editable={!!scope} onOpen={onOpen}
              onAdd={l => { saveBrand({ logos: [...(brand.logos ?? []), { ...l, id: uid() }] }); toast('Added logo version'); }}
              onRemove={id => { saveBrand({ logos: (brand.logos ?? []).filter(l => l.id !== id) }); toast('Removed logo'); }} />
          </BrandSec>
        )}

        {Sec({ i: 3, children: s.themes?.length ? <ul className="std-faces">{s.themes.map(t => (
          <li key={t.name} className="std-face"><div className="std-face-n"><b>{t.name}</b><span>{t.cites.length} reference{t.cites.length === 1 ? '' : 's'}</span></div><ul className="std-cites">{t.cites.map(cite)}</ul></li>))}</ul>
          : none('themes') })}

        {Sec({ i: 4, children: s.decisions.length ? <ol className="std-rows">{s.decisions.map(d => (
          <li key={d.cite.id} className="std-row"><span className="std-date">{d.cite.at}</span><div className="std-rb">{d.pivot && <span className="std-tag">Turning point</span>}
            <h3><button className="std-open" onClick={() => onOpen(d.cite.id)}>{d.title}</button></h3>{d.why && <p className="std-why">{d.why}</p>}
            {d.alternatives && <p className="std-alt">Not chosen: <i>{d.alternatives}</i></p>}<span className="std-from">{hasPic(d.cite) && thumb(d.cite)}<Never c={d.cite} onNever={never} /></span></div></li>))}</ol>
          : none('decisions') })}

        {Sec({ i: 5, children: s.deadEnds.length ? <ol className="std-rows">{s.deadEnds.map(d => (
          <li key={d.cite.id + d.how} className="std-row dead"><span className="std-date">{d.cite.at}</span><div className="std-rb"><span className="std-kind">{deadEndKind(d.how)}</span>
            <h3><button className="std-open" onClick={() => onOpen(d.cite.id)}>{d.what}</button></h3>{d.why && <p className="std-why">{d.why}</p>}<span className="std-from">{hasPic(d.cite) && thumb(d.cite)}<Never c={d.cite} onNever={never} /></span></div></li>))}</ol>
          : none('dead-ends') })}

        <footer className="std-foot"><p><b>How this was made.</b> {howMade(s)} Worked out on this {onWeb ? 'page' : 'computer'} from what you wrote; every principle is one of your own sentences, and every line cites the references it stands on.</p><p>Words in italics are your own. Pinned, struck out and reworded here is the same as on the <button className="std-inline" onClick={onMemory}>Memory page</button>.</p></footer>
      </article>
    </div>
  );
}

/** Visual thumbnail picker for choosing a project reference image (no system menus). */
function PicPick({ label, entries, value, onChange }: { label: string; entries: Entry[]; value: string; onChange: (id: string) => void }) {
  if (!entries.length) return null;
  return (
    <div className="std-picpick">
      <span>{label}</span>
      <div className="std-picpick-row" role="group" aria-label={label}>
        {entries.slice(0, 12).map(e => (
          <button key={e.id} type="button" className={value === e.id ? 'on' : ''} aria-pressed={value === e.id} title={displayTitle(e)}
            onClick={() => onChange(value === e.id ? '' : e.id)}>
            <img src={thumbUrl(e.imageFile!, 120)} alt={displayTitle(e)} loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Client cover metadata bar: client name, version, approval status, editable inline. */
function CoverMeta({ brand, onSave }: { brand: BrandSpec; onSave: (patch: Partial<BrandSpec>) => void }) {
  const [editing, setEditing] = useState(false);
  const [client, setClient] = useState(brand.client ?? '');
  const [version, setVersion] = useState(brand.version ?? '');
  const [approval, setApproval] = useState<BrandApproval>(brand.approval ?? 'draft');
  const openEdit = () => { setClient(brand.client ?? ''); setVersion(brand.version ?? ''); setApproval(brand.approval ?? 'draft'); setEditing(true); };
  const commit = () => {
    onSave({ client: client.trim() || undefined, version: version.trim() || undefined, approval });
    setEditing(false);
  };
  if (editing) {
    return (
      <div className="std-cover-edit" role="region" aria-label="Brand cover details">
        <input value={client} placeholder="Collection, brand, or client" aria-label="Client" onChange={e => setClient(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }} />
        <input className="ver" value={version} placeholder="v1.0" aria-label="Version" onChange={e => setVersion(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }} />
        <div className="std-pills" role="group" aria-label="Approval status">
          {BRAND_APPROVALS.map(([id, label]) => (
            <button key={id} type="button" className={approval === id ? `on ap-${id}` : ''} aria-pressed={approval === id} onClick={() => setApproval(id)}>{label}</button>
          ))}
        </div>
        <button type="button" className="btn primary" onClick={commit}>Save</button>
        <button type="button" className="btn quiet" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    );
  }
  const hasAny = !!(brand.client || brand.version || brand.approval);
  return (
    <div className="std-cover-bar">
      {hasAny && (
        <div className="std-cover-meta">
          {brand.client && <span className="std-cover-client">{brand.client}</span>}
          {brand.version && <span className="std-cover-ver">{brand.version}</span>}
          {brand.approval && <span className={`std-cover-app app-${brand.approval}`}>{APPROVAL_LABEL[brand.approval]}</span>}
        </div>
      )}
      <button type="button" className="std-cover-btn" onClick={openEdit}>{hasAny ? 'Edit details' : '+ Details & version'}</button>
    </div>
  );
}

/** Inline form to add a named brand colour with role pills & live WCAG preview. */
function AddColour({ onAdd }: { onAdd: (c: { name: string; hex: string; role: BrandColourRole }) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [hex, setHex] = useState('#1d4e3b');
  const [role, setRole] = useState<BrandColourRole>('primary');
  const valid = normalizeHex(hex);
  const cr = valid ? contrastReport(valid) : null;
  const submit = () => {
    if (!valid) return;
    onAdd({ name: name.trim() || valid.toUpperCase(), hex: valid, role });
    setName(''); setOpen(false);
  };
  if (!open) return <div className="std-brand-act"><button type="button" className="btn quiet" onClick={() => setOpen(true)}>+ Add colour</button></div>;
  return (
    <div className="std-brand-form" role="region" aria-label="Add brand colour">
      <div className="std-bf-row">
        <input type="color" className="std-color-pick" value={valid ?? '#1d4e3b'} aria-label="Pick colour" onChange={e => setHex(e.target.value)} />
        <input className="std-bf-hex" value={hex} placeholder="#1d4e3b" aria-label="Hex code" onChange={e => setHex(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
        <input className="std-bf-grow" value={name} placeholder="Colour name (e.g. Forest)" aria-label="Colour name" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
      </div>
      <div className="std-pills" role="group" aria-label="Colour role">
        {COLOUR_ROLES.map(([id, label]) => (
          <button key={id} type="button" className={role === id ? 'on' : ''} aria-pressed={role === id} onClick={() => setRole(id)}>{label}</button>
        ))}
      </div>
      <div className="std-bf-foot">
        {cr && <span className={`std-contrast ${cr.grade === 'Fail' ? 'fail' : 'pass'}`}>{cr.bestRatio}:1 · {cr.grade} {cr.bestBg === '#ffffff' ? 'on light' : 'on dark'}</span>}
        <div className="std-bf-btns">
          <button type="button" className="btn quiet" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="btn primary" disabled={!valid} onClick={submit}>Add colour</button>
        </div>
      </div>
    </div>
  );
}

/** Inline form to add a type scale role with live font preview. */
function AddTypeRole({ onAdd }: { onAdd: (t: Omit<BrandTypeRole, 'id'>) => void }) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState('Display');
  const [family, setFamily] = useState('');
  const [weight, setWeight] = useState('400');
  const [size, setSize] = useState('36px');
  const [lineHeight, setLineHeight] = useState('1.15');
  const [sample, setSample] = useState('');
  const submit = () => {
    if (!family.trim()) return;
    onAdd({ role: role.trim() || 'Body', family: family.trim(), weight: weight.trim() || undefined, size: size.trim() || undefined, lineHeight: lineHeight.trim() || undefined, sample: sample.trim() || undefined });
    setFamily(''); setSample(''); setOpen(false);
  };
  if (!open) return <div className="std-brand-act"><button type="button" className="btn quiet" onClick={() => setOpen(true)}>+ Add type role</button></div>;
  return (
    <div className="std-brand-form" role="region" aria-label="Add type scale role">
      <div className="std-bf-row">
        <input value={role} placeholder="Role (Display, Body…)" aria-label="Type role" onChange={e => setRole(e.target.value)} />
        <input className="std-bf-grow" value={family} placeholder="Font family (e.g. Instrument Serif)" aria-label="Font family" onChange={e => setFamily(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
        <input className="std-bf-sm" value={weight} placeholder="Weight" aria-label="Weight" onChange={e => setWeight(e.target.value)} />
        <input className="std-bf-sm" value={size} placeholder="Size" aria-label="Size" onChange={e => setSize(e.target.value)} />
        <input className="std-bf-sm" value={lineHeight} placeholder="Line ht" aria-label="Line height" onChange={e => setLineHeight(e.target.value)} />
      </div>
      <input className="std-bf-full" value={sample} placeholder="Optional specimen line (defaults to pangram)" aria-label="Specimen line" onChange={e => setSample(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
      <div className="std-bf-foot">
        <span className="std-bf-hint">Shows as a live specimen on the guidelines page.</span>
        <div className="std-bf-btns">
          <button type="button" className="btn quiet" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="btn primary" disabled={!family.trim()} onClick={submit}>Add role</button>
        </div>
      </div>
    </div>
  );
}

/** Brand voice block: summary, tone traits, Do / Don't copy lists. */
function VoiceBlock({ voice, editable, onSave }: { voice?: BrandSpec['voice']; editable: boolean; onSave: (v: BrandSpec['voice']) => void }) {
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState(voice?.summary ?? '');
  const [traits, setTraits] = useState((voice?.traits ?? []).join(', '));
  const [dos, setDos] = useState((voice?.dos ?? []).join('\n'));
  const [donts, setDonts] = useState((voice?.donts ?? []).join('\n'));
  const openEdit = () => {
    setSummary(voice?.summary ?? '');
    setTraits((voice?.traits ?? []).join(', '));
    setDos((voice?.dos ?? []).join('\n'));
    setDonts((voice?.donts ?? []).join('\n'));
    setEditing(true);
  };
  const submit = () => {
    const cleanList = (raw: string, sep: RegExp) => raw.split(sep).map(x => x.trim()).filter(Boolean);
    const next = {
      ...(summary.trim() ? { summary: summary.trim() } : {}),
      ...(cleanList(traits, /[,;]/).length ? { traits: cleanList(traits, /[,;]/) } : {}),
      ...(cleanList(dos, /\r?\n/).length ? { dos: cleanList(dos, /\r?\n/) } : {}),
      ...(cleanList(donts, /\r?\n/).length ? { donts: cleanList(donts, /\r?\n/) } : {}),
    };
    onSave(Object.keys(next).length ? next : undefined);
    setEditing(false);
  };
  if (editing) {
    return (
      <div className="std-brand-form" role="region" aria-label="Edit brand voice">
        <textarea className="std-bf-area" rows={2} value={summary} placeholder="In one sentence: how should this brand sound?" aria-label="Voice summary" onChange={e => setSummary(e.target.value)} />
        <input className="std-bf-full" value={traits} placeholder="Traits, comma-separated (e.g. Warm, Direct, Unhurried)" aria-label="Tone traits" onChange={e => setTraits(e.target.value)} />
        <div className="std-bf-cols">
          <textarea className="std-bf-area" rows={3} value={dos} placeholder={"Do (one per line)\nLead with plain facts"} aria-label="Voice Do list" onChange={e => setDos(e.target.value)} />
          <textarea className="std-bf-area" rows={3} value={donts} placeholder={"Don’t (one per line)\nNever use exclamation marks"} aria-label="Voice Don't list" onChange={e => setDonts(e.target.value)} />
        </div>
        <div className="std-bf-foot">
          <span className="std-bf-hint">AI tools and the brand check read these Do’s and Don’ts.</span>
          <div className="std-bf-btns">
            <button type="button" className="btn quiet" onClick={() => setEditing(false)}>Cancel</button>
            <button type="button" className="btn primary" onClick={submit}>Save voice</button>
          </div>
        </div>
      </div>
    );
  }
  const hasVoice = !!(voice && (voice.summary || voice.traits?.length || voice.dos?.length || voice.donts?.length));
  return (
    <div className="std-voice">
      {hasVoice ? <>
        {voice!.summary && <p className="std-voice-sum">{voice!.summary}</p>}
        {voice!.traits?.length ? <ul className="std-traits">{voice!.traits.map(t => <li key={t}>{t}</li>)}</ul> : null}
        {(voice!.dos?.length || voice!.donts?.length) ? (
          <div className="std-voice-cols">
            {voice!.dos?.length ? <div><h3>Do</h3><ul>{voice!.dos.map((d, i) => <li key={i} className="std-do">{d}</li>)}</ul></div> : null}
            {voice!.donts?.length ? <div><h3>Don’t</h3><ul>{voice!.donts.map((d, i) => <li key={i} className="std-dont">{d}</li>)}</ul></div> : null}
          </div>
        ) : null}
      </> : <p className="std-none">No brand voice set yet. Describe how it sounds, and what wording to avoid.</p>}
      {editable && <div className="std-brand-act"><button type="button" className="btn quiet" onClick={openEdit}>{hasVoice ? 'Edit voice' : '+ Define voice'}</button></div>}
    </div>
  );
}

/** Do's & Don'ts image/note pair builder. */
function PairsBlock({ pairs, entries, byId, editable, onOpen, onAdd, onRemove }: {
  pairs: BrandPair[]; entries: Entry[]; byId: Map<string, Entry>; editable: boolean;
  onOpen: (id: string) => void; onAdd: (p: Omit<BrandPair, 'id'>) => void; onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [doNote, setDoNote] = useState('');
  const [dontNote, setDontNote] = useState('');
  const [doId, setDoId] = useState('');
  const [dontId, setDontId] = useState('');
  const submit = () => {
    if (!title.trim() && !doNote.trim() && !dontNote.trim()) return;
    onAdd({ title: title.trim() || 'Usage', doNote: doNote.trim(), dontNote: dontNote.trim(), ...(doId ? { doId } : {}), ...(dontId ? { dontId } : {}) });
    setTitle(''); setDoNote(''); setDontNote(''); setDoId(''); setDontId(''); setOpen(false);
  };
  const picOf = (id?: string) => {
    if (!id) return null;
    const e = byId.get(id);
    if (!e?.imageFile || !isImageFile(e.imageFile)) return null;
    return <button type="button" className="std-pair-pic" onClick={() => onOpen(id)}><img src={media(e.imageFile)} alt={displayTitle(e)} loading="lazy" /></button>;
  };
  return (
    <>
      {pairs.length > 0 ? (
        <ul className="std-pairs">
          {pairs.map(p => (
            <li key={p.id} className="std-pair">
              <div className="std-pair-head">
                <h3>{p.title}</h3>
                {editable && <button type="button" className="std-x" onClick={() => onRemove(p.id)} aria-label={`Remove ${p.title}`}>×</button>}
              </div>
              <div className="std-pair-grid">
                <div className="std-pair-card do">
                  <span className="std-badge do">Do</span>
                  {picOf(p.doId)}
                  {p.doNote && <p>{p.doNote}</p>}
                </div>
                <div className="std-pair-card dont">
                  <span className="std-badge dont">Don’t</span>
                  {picOf(p.dontId)}
                  {p.dontNote && <p>{p.dontNote}</p>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="std-none">No Do’s & Don’ts yet. Pair what works with what breaks the brand.</p>}
      {editable && !open && <div className="std-brand-act"><button type="button" className="btn quiet" onClick={() => setOpen(true)}>+ Add Do / Don’t pair</button></div>}
      {editable && open && (
        <div className="std-brand-form" role="region" aria-label="Add Do and Don't pair">
          <input className="std-bf-full" value={title} placeholder="Topic (e.g. Photography, Contrast, Layout)" aria-label="Pair title" onChange={e => setTitle(e.target.value)} />
          <div className="std-bf-cols">
            <div className="std-bf-col">
              <textarea className="std-bf-area" rows={2} value={doNote} placeholder="Do: what to keep doing" aria-label="Do note" onChange={e => setDoNote(e.target.value)} />
              <PicPick label="Optional Do picture" entries={entries} value={doId} onChange={setDoId} />
            </div>
            <div className="std-bf-col">
              <textarea className="std-bf-area" rows={2} value={dontNote} placeholder="Don’t: what to avoid" aria-label="Don't note" onChange={e => setDontNote(e.target.value)} />
              <PicPick label="Optional Don’t picture" entries={entries} value={dontId} onChange={setDontId} />
            </div>
          </div>
          <div className="std-bf-foot">
            <span className="std-bf-hint">Pick kept references to illustrate right vs. wrong.</span>
            <div className="std-bf-btns">
              <button type="button" className="btn quiet" onClick={() => setOpen(false)}>Cancel</button>
              <button type="button" className="btn primary" disabled={!title.trim() && !doNote.trim() && !dontNote.trim()} onClick={submit}>Add pair</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Logo versions with clear-space preview and background guidance. */
function LogosBlock({ logos, entries, byId, editable, onOpen, onAdd, onRemove }: {
  logos: BrandLogo[]; entries: Entry[]; byId: Map<string, Entry>; editable: boolean;
  onOpen: (id: string) => void; onAdd: (l: Omit<BrandLogo, 'id'>) => void; onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('Primary wordmark');
  const [entryId, setEntryId] = useState('');
  const [clearSpace, setClearSpace] = useState('1× mark height');
  const [minSize, setMinSize] = useState('24px');
  const [bg, setBg] = useState<'light' | 'dark' | 'any'>('light');
  const [note, setNote] = useState('');
  const submit = () => {
    if (!label.trim()) return;
    onAdd({ label: label.trim(), clearSpace: clearSpace.trim() || '1× mark height', ...(entryId ? { entryId } : {}), ...(minSize.trim() ? { minSize: minSize.trim() } : {}), bg, ...(note.trim() ? { note: note.trim() } : {}) });
    setLabel(''); setEntryId(''); setNote(''); setOpen(false);
  };
  return (
    <>
      {logos.length > 0 ? (
        <ul className="std-logos">
          {logos.map(l => {
            const e = l.entryId ? byId.get(l.entryId) : undefined;
            const src = e?.imageFile && isImageFile(e.imageFile) ? media(e.imageFile) : '';
            return (
              <li key={l.id} className="std-logo">
                <div className={`std-logo-box bg-${l.bg ?? 'any'}`}>
                  <div className="std-logo-clear">
                    {src ? <button type="button" className="std-logo-pic" onClick={() => l.entryId && onOpen(l.entryId)}><img src={src} alt={l.label} loading="lazy" /></button>
                      : <span>{l.label}</span>}
                  </div>
                </div>
                <div className="std-logo-meta">
                  <div className="std-logo-head">
                    <b>{l.label}</b>
                    {editable && <button type="button" className="std-x" onClick={() => onRemove(l.id)} aria-label={`Remove ${l.label}`}>×</button>}
                  </div>
                  <small>{[l.clearSpace ? `Clear space: ${l.clearSpace}` : '', l.minSize ? `Min size: ${l.minSize}` : '', l.bg && l.bg !== 'any' ? `${l.bg} backgrounds` : ''].filter(Boolean).join(' · ')}</small>
                  {l.note && <p>{l.note}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="std-none">No logo versions yet. Document approved marks, clear space, and minimum sizes.</p>}
      {editable && !open && <div className="std-brand-act"><button type="button" className="btn quiet" onClick={() => setOpen(true)}>+ Add logo version</button></div>}
      {editable && open && (
        <div className="std-brand-form" role="region" aria-label="Add logo version">
          <div className="std-bf-row">
            <input className="std-bf-grow" value={label} placeholder="Version (e.g. Primary wordmark, Monogram)" aria-label="Logo label" onChange={e => setLabel(e.target.value)} />
            <input className="std-bf-grow" value={clearSpace} placeholder="Clear space (e.g. 1× mark height)" aria-label="Clear space" onChange={e => setClearSpace(e.target.value)} />
            <input className="std-bf-sm" value={minSize} placeholder="Min size" aria-label="Minimum size" onChange={e => setMinSize(e.target.value)} />
          </div>
          <div className="std-pills" role="group" aria-label="Background">
            {BG_OPTIONS.map(([id, text]) => (
              <button key={id} type="button" className={bg === id ? 'on' : ''} aria-pressed={bg === id} onClick={() => setBg(id)}>{text}</button>
            ))}
          </div>
          <PicPick label="Optional logo picture" entries={entries} value={entryId} onChange={setEntryId} />
          <input className="std-bf-full" value={note} placeholder="Optional usage note" aria-label="Logo note" onChange={e => setNote(e.target.value)} />
          <div className="std-bf-foot">
            <span className="std-bf-hint">Shown with a clear-space guide on client pages and PDFs.</span>
            <div className="std-bf-btns">
              <button type="button" className="btn quiet" onClick={() => setOpen(false)}>Cancel</button>
              <button type="button" className="btn primary" disabled={!label.trim()} onClick={submit}>Add logo</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** A cited capture, small, square-cornered: its picture, or its title on the mat. Opens the block. */
function Thumb({ c, e, onOpen }: { c: Cite; e?: Entry; onOpen: (id: string) => void }) {
  const pic = e?.imageFile && isImageFile(e.imageFile) ? media(e.imageFile) : '';
  return <button className="std-thumb" onClick={() => onOpen(c.id)} title={c.title} aria-label={`Open ${c.title}`}>{pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : <span aria-hidden>“</span>}</button>;
}

function CiteRow({ c, e, all, onOpen, onNever }: { c: Cite; e?: Entry; all: boolean; onOpen: (id: string) => void; onNever: (id: string, on: boolean) => void }) {
  return (
    <li className={`std-cite${c.never ? ' never' : ''}`}><Thumb c={c} e={e} onOpen={onOpen} />
      <span className="std-ct"><small><span className="std-date">{c.at}</span><b>{c.title}</b>{all && c.project && <span>in {c.project}</span>}<Never c={c} onNever={onNever} /></small>{c.words && <i>{c.words}</i>}</span></li>
  );
}

const Never = ({ c, onNever }: { c: Cite; onNever: (id: string, on: boolean) => void }) => (
  <button className={`std-never${c.never ? ' on' : ''}`} aria-pressed={!!c.never} onClick={() => onNever(c.id, !c.never)} title={c.never ? 'Never shared. Click to share again.' : 'Never share this reference: not on a page, not with an AI tool'}>{c.never ? 'Never shared' : 'Never share'}</button>
);

/** A candidate principle surfaced from matching whys: editable, one click to keep, one click to pass. */
function OfferCard({ offer, thumb, onKeep, onSkip }: {
  offer: PrincipleOffer; thumb: (c: Cite) => React.ReactNode; onKeep: (text: string) => void; onSkip: () => void;
}) {
  const [text, setText] = useState(offer.text);
  const count = offer.cites.length;
  return (
    <div className="std-offer" role="region" aria-label="Suggested principle">
      <span className="std-offer-k">These {count} whys say much the same thing. Make it a principle?</span>
      <textarea className="std-offer-in" rows={2} aria-label="Principle wording" value={text} onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onKeep(text); } }} />
      <div className="std-offer-foot">
        <span className="std-offer-thumbs">{offer.cites.map(thumb)}</span>
        <div className="std-offer-acts">
          <button className="btn quiet" onClick={onSkip}>Not this one</button>
          <button className="btn primary" disabled={!text.trim()} onClick={() => onKeep(text)}>Make it a principle</button>
        </div>
      </div>
    </div>
  );
}

/** One principle: the sentence, how Ghast came to it, the captures it stands on, and the person's hand on it. */
function Principle({ n, p, edits, save, cite }: { n: number; p: StdPrinciple; edits: MemoryEdits; save: (e: MemoryEdits) => void; cite: (c: Cite) => React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.text);
  const own = p.from === 'yours';
  const done = () => { setEditing(false); if (text.trim() && text.trim() !== p.text) save(reword(edits, p.key, text)); };
  return (
    <li className={`std-p${p.pinned ? ' pinned' : ''}${p.struck ? ' struck' : ''}`}>
      <span className="std-pn">{p.struck ? '–' : n}</span>
      <div className="std-pb">
        {editing
          ? <textarea className="std-edit" autoFocus rows={2} aria-label="The principle, in your words" value={text} onChange={e => setText(e.target.value)} onBlur={done}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(); } if (e.key === 'Escape') { e.stopPropagation(); setText(p.text); setEditing(false); } }} />
          : <p className={`std-pt${p.said ? '' : ' ghast'}`}>{p.text}</p>}
        <div className="std-meta">
        <span className="std-basis">{p.struck ? 'Struck out' : basisOf(p, 'you')}{p.pinned && !p.struck ? ' · Pinned' : ''}{p.edited && !own && !p.struck && <> · <button className="std-inline" onClick={() => save(reword(edits, p.key, ''))}>Ghast’s words back</button></>}</span>
        <div className="std-acts" role="group" aria-label="Correct this principle">
          {!p.struck && <button className={`btn quiet${p.pinned ? ' on' : ''}`} aria-pressed={!!p.pinned} onClick={() => save(pin(edits, p.key, !p.pinned))}>{p.pinned ? 'Pinned' : 'Pin'}</button>}
          {!p.struck && <button className="btn quiet" onClick={() => { setText(p.text); setEditing(true); }}>{own || p.edited ? 'Edit' : 'In my words'}</button>}
          {own ? <button className="btn quiet danger" onClick={() => save(removeOwn(edits, p.key))}>Remove</button>
            : <button className="btn quiet" onClick={() => save(strike(edits, p.key, !p.struck))}>{p.struck ? 'Put back' : 'Strike out'}</button>}
        </div>
        </div>
        {p.cites.length > 0 && !p.struck && <ul className="std-cites">{p.cites.map(cite)}</ul>}
      </div>
    </li>
  );
}

function AddOwn({ scope, onAdd }: { scope: string | null; onAdd: (t: string) => void }) {
  const [text, setText] = useState('');
  const add = () => { if (text.trim()) { onAdd(text); setText(''); } };
  return (
    <div className="std-add">
      <input aria-label="A principle of your own" placeholder={`A principle of your own${scope ? ` for ${scope}` : ''}`} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
      <button className="btn" disabled={!text.trim()} onClick={add}>Add</button>
    </div>
  );
}

/** The ways out: Copy, Tokens (JSON / CSS / Markdown), Print / PDF, and Publish as a client-ready page. */
function Out({ s, scope, state, rooms, byId, onAccount, onMemory, toast }: {
  s: Doc; scope: string | null; state: AppState; rooms: ReturnType<typeof roomsOf>; byId: Map<string, Entry>;
  onAccount: () => void; onMemory: () => void; toast: (t: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const room = standardsRoomOf(rooms, scope), pub = room?.pub, linked = pub?.how === 'link';
  const exportAs = async (format: 'md' | 'html' | 'json' | 'css') => {
    setExportOpen(false);
    const r = await call<{ file?: string; folder?: string; error?: string }>('standardsOut', scope, format);
    if (r?.error) return toast(r.error);
    if (format === 'json') return toast(onWeb ? 'Downloaded Design Tokens JSON' : `Saved tokens to ${r?.folder ?? 'Documents'}`);
    if (format === 'css') return toast(onWeb ? 'Downloaded CSS tokens' : `Saved tokens to ${r?.folder ?? 'Documents'}`);
    toast(format === 'html' ? (onWeb ? 'Downloaded printable page' : 'Opened printable page') : onWeb ? 'Downloaded as Markdown' : `Saved to ${r?.folder ?? 'Documents'}`);
  };
  const printPDF = () => {
    setExportOpen(false);
    if (!onWeb) return exportAs('html');
    const made = shareableStandards({ entries: state.entries, projects: state.projects, rooms, edits: state.settings.memory }, scope);
    if ('error' in made) return toast(made.error);
    const html = standardsHTML(made.doc, {
      pic: id => {
        const e = byId.get(id);
        return e?.imageFile && isImageFile(e.imageFile) ? { src: media(e.imageFile) } : null;
      },
    });
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none';
    frame.srcdoc = html;
    frame.onload = () => {
      try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { exportAs('html'); }
      setTimeout(() => frame.remove(), 60_000);
    };
    document.body.appendChild(frame);
  };
  const copy = () => {
    setExportOpen(false);
    const made = shareableStandards({ entries: state.entries, projects: state.projects, rooms, edits: state.settings.memory }, scope);
    if ('error' in made) return toast(made.error);
    call('copy', standardsMarkdown(made.doc)); toast('Copied as Markdown');
  };
  const publish = async (how: 'public' | 'link') => {
    if (!state.account) { setOpen(false); return onAccount(); }
    const was = pub ? (linked ? 'link' : 'public') : null;
    setBusy(true);
    try {
      let target = room;
      if (!target) { const made = ensureStandardsRoom(rooms, scope); await call('saveThemes', ROOMS_KEY, { groups: made.rooms, touched: true }); target = made.room; }
      const r = await call<{ url?: string; error?: string; skipped?: number }>('publishOnline', target.id, how);
      if (!r) return 'That didn’t go through. Try again.';
      if (r.error) return r.error;
      if (how === 'link' && was !== 'link' && r.url) call('copy', r.url);
      toast(was === how ? 'The page is up to date' : how === 'link' ? 'Shared by link. The link is copied' : 'Published. Anyone can find it');
    } finally { setBusy(false); }
  };
  const unpublish = async () => {
    if (!room || !pub) return;
    setBusy(true); const r = await call<{ error?: string }>('unpublish', room.id).finally(() => setBusy(false));
    if (r?.error) return r.error;
    toast('Private again. The page is down');
  };
  const how: 'private' | 'link' | 'public' = pub ? (linked ? 'link' : 'public') : 'private';
  return (
    <div className="std-out" role="toolbar" aria-label="Your standards">
      <p className="std-out-note"><i className={pub ? 'live' : 'still'} aria-hidden />{whoCanSee('standards', how)}{pub && <> <a href={pub.url} target="_blank" rel="noopener noreferrer">{pub.url.replace(/^https?:\/\//, '')}</a></>}</p>
      <div className="std-out-acts">
        <button className="std-act" onClick={copy} title="Copy as Markdown">Copy</button>
        <button className="std-act" aria-haspopup="menu" aria-expanded={exportOpen} onClick={() => setExportOpen(o => !o)} title="Export design tokens or Markdown">Export</button>
        <button className="std-act" onClick={printPDF} title="Print or save as PDF">Print / PDF</button>
        <button className="btn accent std-publish" aria-haspopup="dialog" disabled={busy} onClick={() => setOpen(true)}>{busy ? 'Publishing…' : pub ? 'Published' : 'Publish'}</button>
      </div>
      {exportOpen && (
        <div className="pop std-export-menu" role="menu" aria-label="Export standards">
          <button className="pop-row" role="menuitem" onClick={() => exportAs('json')}><span>Design Tokens (JSON)</span></button>
          <button className="pop-row" role="menuitem" onClick={() => exportAs('css')}><span>CSS Variables (.css)</span></button>
          <button className="pop-row" role="menuitem" onClick={() => exportAs('md')}><span>Markdown (.md)</span></button>
          <button className="pop-row" role="menuitem" onClick={() => exportAs('html')}><span>Printable HTML</span></button>
        </div>
      )}
      {open && <ShareSheet state={state} what="standards" title={titleOf(s)} how={how} url={pub?.url} busy={busy} setHow={h => h === 'private' ? unpublish() : publish(h)}
        team={room ? { what: 'room', refName: room.id } : undefined} onAccount={onAccount} onClose={() => setOpen(false)} toast={toast}
        extra={<p className="sh-note">Client-ready brand guidelines, read-only. Empty sections hide automatically; dropped items, struck principles and never-share items stay off it.</p>}
        agents={<div className="sh-agents"><p className="sh-note">Any AI tool you connect reads these standards — including brand colours, voice, and Do’s & Don’ts — with get_standards.</p>
          <div className="row"><button className="btn" onClick={copy}><Icon d={I.copy} size={13} />Copy for AI tool</button><button className="btn quiet" onClick={() => exportAs('json')}>Tokens JSON</button><button className="btn quiet" onClick={() => { setOpen(false); onMemory(); }}>Connect an AI tool</button></div></div>} />}
    </div>
  );
}

/** The palette at a glance under the title: confirmed brand colours first, then extracted colours. */
function Strip({ s }: { s: Doc }) {
  const confirmed = (s.brand?.colours ?? []).map(c => ({ hex: c.hex, weight: 2 }));
  const seen = new Set(confirmed.map(c => c.hex.toLowerCase()));
  const extra = s.palette.filter(x => !seen.has(x.hex.toLowerCase())).map(x => ({ hex: x.hex, weight: Math.max(1, x.cites.length) }));
  const all = [...confirmed, ...extra].slice(0, 8);
  if (all.length < 2) return null;
  return <div className="std-strip" aria-hidden>{all.map(x => <span key={x.hex} style={{ background: x.hex, flexGrow: x.weight }} />)}</div>;
}
