import { useMemo } from 'react';
import { mergePalettes } from '../../core/cover';
import { Entry, ProjectMeta } from '../../core/types';
import { useColours } from '../colours';
import { Icon, I, press } from '../parts';

/** Keeps the person's own capitalisation intact across project and library headings. */
export const lower = (name: string) => name;

/**
 * The head of a collection: its name, item count, optional description,
 * extracted palette swatches (click any colour to filter this collection in-place),
 * removable active colour pill, and Share / Shared pill.
 */
export function ProjectHead({ meta, entries, activeColor, filteredCount, onAbout, onColorToggle, onShare }: {
  meta: ProjectMeta;
  entries: Entry[];
  activeColor?: string | null;
  filteredCount?: number;
  onAbout: () => void;
  onColorToggle?: (hex: string) => void;
  onShare?: () => void;
}) {
  useColours(entries);
  const kept = entries.length;
  const facts = activeColor && filteredCount !== undefined
    ? `${filteredCount.toLocaleString()} of ${kept.toLocaleString()} item${kept === 1 ? '' : 's'}`
    : kept ? `${kept.toLocaleString()} item${kept === 1 ? '' : 's'}` : 'Empty';
  const swatches = useMemo(
    () => mergePalettes([...entries].reverse().map(e => e.colours ?? []).filter(c => c.length > 0), 5),
    [entries],
  );
  const showTaste = kept >= 1 && swatches.length > 0;
  const showShare = kept >= 1 && !meta.example && !!onShare;
  return (
    <header className="head proj-head">
      <div className="head-main">
        <div className="head-row">
          <h1 className="head-name"><span>{meta.name}</span>{meta.example && <em className="ex-tag" title="This collection came with Ghast, to look around in. It is not counted as your work.">Example</em>}</h1>
          <p className="head-meta">{facts}</p>
          {activeColor && onColorToggle && (
            <button
              type="button"
              className="ts-color-chip"
              onClick={() => onColorToggle(activeColor)}
              aria-label={`Clear colour filter ${activeColor.toUpperCase()}`}
              title="Clear colour filter"
            >
              <i style={{ background: activeColor }} aria-hidden="true" />
              <span>{activeColor.toUpperCase()}</span>
              <Icon d={I.close} size={10} />
            </button>
          )}
          {!meta.about && (
            <button type="button" className="head-about none" aria-label="Add a collection description" onClick={onAbout}>Add description</button>
          )}
          {showShare && (
            <button type="button" className="ts-pill head-share" style={{ marginLeft: 'auto', alignSelf: 'center' }} onClick={onShare}>
              {meta.pub ? 'Shared' : 'Share'}
            </button>
          )}
        </div>
        {meta.about && <p className="head-about" {...press(onAbout, `About this collection: ${meta.about}. Change it`)}>{meta.about}</p>}
        {showTaste && (
          <div className="taste-strip" role="group" aria-label="Collection palette">
            <div className="ts-pal" role="group" aria-label="Extracted palette">
              {swatches.map(hex => {
                const active = !!activeColor && activeColor.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    className={`ts-sw${active ? ' on' : ''}`}
                    aria-pressed={active}
                    title={active ? `Clear colour filter ${hex.toUpperCase()}` : `Filter by ${hex.toUpperCase()}`}
                    aria-label={active ? `Clear colour filter ${hex.toUpperCase()}` : `Filter by colour ${hex.toUpperCase()}`}
                    onClick={() => onColorToggle?.(hex)}
                  >
                    <i className="ts-sw-dot" style={{ backgroundColor: hex }} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

/** The library's head: the word, large, one quiet line of what is in it, and the search field. */
export function LibHead({ title, facts, query = '', onQuery, onFind, children }: {
  title: string;
  facts?: string;
  query?: string;
  onQuery?: (v: string) => void;
  onFind?: (q: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <header className="head lib-head">
      <div className="head-main">
        <div className="head-row">
          <h1 className="head-name"><span>{title}</span></h1>
          {facts && <p className="head-meta">{facts}</p>}
          {onQuery && (
            <form
              className="lib-search"
              role="search"
              onSubmit={e => {
                e.preventDefault();
                const q = query.trim();
                if (q) onFind?.(q);
              }}
            >
              <Icon d={I.search} size={15} />
              <input
                type="text"
                value={query}
                aria-label="Search the library"
                placeholder="Search the library"
                onChange={e => onQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') { e.stopPropagation(); if (query) onQuery(''); else e.currentTarget.blur(); }
                }}
              />
              {query && (
                <button type="button" className="icon" onClick={() => onQuery('')} aria-label="Clear the search" title="Clear">
                  <Icon d={I.close} size={11} />
                </button>
              )}
            </form>
          )}
        </div>
      </div>
      {children}
    </header>
  );
}

/** The small chevron beside a name that opens a menu. */
export const CHEV = 'M4.5 6.5 8 10l3.5-3.5';
export const MoreIcon = () => <Icon d={CHEV} size={12} />;
