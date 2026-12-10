import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FIND_COLORS, FIND_KINDS, FIND_WHEN, MAX_FIND_COLORS, SEARCH_OPERATORS,
  FindFilters, FindKind, FindWhen, Found, SearchOperator,
  findEntries, hsvToRgb, parseHex, parseSearchQuery, resolveActiveColors, rgbToHex, rgbToHsv,
} from '../../core/find';
import { Entry, isImageFile } from '../../core/types';
import { layered } from '../dialog';
import { Block, Icon, I } from '../parts';
import { useColours } from './memory';
import './find.css';

export interface FindState { q: string; scope: string | null; seq: number }

const WHEEL_DOTS: readonly { cx: number; cy: number; fill: string }[] = [
  { cx: 10, cy: 3.6, fill: '#e5484d' },
  { cx: 14.5, cy: 5.5, fill: '#f76b15' },
  { cx: 16.4, cy: 10, fill: '#e5b800' },
  { cx: 14.5, cy: 14.5, fill: '#30a46c' },
  { cx: 10, cy: 16.4, fill: '#00a2c7' },
  { cx: 5.5, cy: 14.5, fill: '#3e63dd' },
  { cx: 3.6, cy: 10, fill: '#6e56cf' },
  { cx: 5.5, cy: 5.5, fill: '#d6409f' },
];

function ColorWheelIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      {WHEEL_DOTS.map((dot, idx) => (
        <circle key={idx} cx={dot.cx} cy={dot.cy} r="1.8" fill={dot.fill} />
      ))}
    </svg>
  );
}

const SV_W = 280;
const SV_H = 150;
const HUE_W = 280;
const HUE_H = 14;

function ColorPickerPopover({
  activeColors,
  onAddColor,
  onToggleSwatch,
  onClearColors,
  onClose,
}: {
  activeColors: string[];
  onAddColor: (hex: string, closeAfter: boolean) => void;
  onToggleSwatch: (hex: string) => void;
  onClearColors: () => void;
  onClose: () => void;
}) {
  const initialHex = activeColors[activeColors.length - 1] ?? '#c45335';
  const initRgb = parseHex(initialHex) ?? [196, 83, 53];
  const initHsv = rgbToHsv(initRgb[0], initRgb[1], initRgb[2]);

  const [hue, setHue] = useState(initHsv[0]);
  const [sat, setSat] = useState(initHsv[1]);
  const [val, setVal] = useState(initHsv[2]);
  const [hexInput, setHexInput] = useState(initialHex.toUpperCase());

  const svCanvasRef = useRef<HTMLCanvasElement>(null);
  const hueCanvasRef = useRef<HTMLCanvasElement>(null);
  const svDragRef = useRef(false);
  const hueDragRef = useRef(false);

  const draftRgb = useMemo(() => hsvToRgb(hue, sat, val), [hue, sat, val]);
  const draftHex = useMemo(() => rgbToHex(draftRgb[0], draftRgb[1], draftRgb[2]), [draftRgb]);
  const pureHueRgb = useMemo(() => hsvToRgb(hue, 1, 1), [hue]);
  const pureHueHex = useMemo(() => rgbToHex(pureHueRgb[0], pureHueRgb[1], pureHueRgb[2]), [pureHueRgb]);

  // Paint the 2D Saturation × Value canvas via ImageData (pixel-exact HSV, no CSS/canvas gradients).
  useEffect(() => {
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(SV_W, SV_H);
    const d = img.data;
    const [pr, pg, pb] = pureHueRgb;
    for (let y = 0; y < SV_H; y++) {
      const v = 1 - y / (SV_H - 1);
      for (let x = 0; x < SV_W; x++) {
        const s = x / (SV_W - 1);
        const p = (y * SV_W + x) * 4;
        d[p] = Math.round((255 + (pr - 255) * s) * v);
        d[p + 1] = Math.round((255 + (pg - 255) * s) * v);
        d[p + 2] = Math.round((255 + (pb - 255) * s) * v);
        d[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [pureHueRgb]);

  // Paint the horizontal rainbow Hue slider canvas once via ImageData.
  useEffect(() => {
    const canvas = hueCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(HUE_W, HUE_H);
    const d = img.data;
    for (let x = 0; x < HUE_W; x++) {
      const [r, g, b] = hsvToRgb((x / (HUE_W - 1)) * 360, 1, 1);
      for (let y = 0; y < HUE_H; y++) {
        const p = (y * HUE_W + x) * 4;
        d[p] = r;
        d[p + 1] = g;
        d[p + 2] = b;
        d[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, []);

  const syncFromHsv = useCallback((h: number, s: number, v: number) => {
    setHue(h);
    setSat(s);
    setVal(v);
    const [r, g, b] = hsvToRgb(h, s, v);
    setHexInput(rgbToHex(r, g, b).toUpperCase());
  }, []);

  const pickSv = useCallback((clientX: number, clientY: number) => {
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    syncFromHsv(hue, s, v);
  }, [hue, syncFromHsv]);

  const pickHue = useCallback((clientX: number) => {
    const canvas = hueCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const h = Math.max(0, Math.min(359.99, ((clientX - rect.left) / rect.width) * 360));
    syncFromHsv(h, sat, val);
  }, [sat, val, syncFromHsv]);

  const onHexChange = (raw: string) => {
    const cleaned = raw.startsWith('#') ? raw : `#${raw}`;
    setHexInput(cleaned.slice(0, 7).toUpperCase());
    const rgb = parseHex(cleaned);
    if (rgb) {
      const [h, s, v] = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      setHue(h);
      setSat(s);
      setVal(v);
    }
  };

  const atLimit = activeColors.length >= MAX_FIND_COLORS && !activeColors.includes(draftHex);
  const alreadySelected = activeColors.includes(draftHex);

  return (
    <div
      className="find-color-pop"
      role="dialog"
      aria-label="Color search picker"
      onClick={e => e.stopPropagation()}
    >
      <div className="find-sv-wrap">
        <canvas
          ref={svCanvasRef}
          className="find-sv"
          width={SV_W}
          height={SV_H}
          aria-label="Saturation and brightness"
          onPointerDown={e => {
            svDragRef.current = true;
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
            pickSv(e.clientX, e.clientY);
          }}
          onPointerMove={e => {
            if (!svDragRef.current) return;
            pickSv(e.clientX, e.clientY);
          }}
          onPointerUp={() => { svDragRef.current = false; }}
          onPointerCancel={() => { svDragRef.current = false; }}
        />
        <span
          className="find-sv-reticle"
          style={{ left: `${sat * 100}%`, top: `${(1 - val) * 100}%`, background: draftHex }}
          aria-hidden="true"
        />
      </div>

      <div className="find-hue-wrap">
        <canvas
          ref={hueCanvasRef}
          className="find-hue"
          width={HUE_W}
          height={HUE_H}
          aria-label="Hue slider"
          onPointerDown={e => {
            hueDragRef.current = true;
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
            pickHue(e.clientX);
          }}
          onPointerMove={e => {
            if (!hueDragRef.current) return;
            pickHue(e.clientX);
          }}
          onPointerUp={() => { hueDragRef.current = false; }}
          onPointerCancel={() => { hueDragRef.current = false; }}
        />
        <span
          className="find-hue-thumb"
          style={{ left: `${(hue / 360) * 100}%`, background: pureHueHex }}
          aria-hidden="true"
        />
      </div>

      <div className="find-color-actions">
        <label className="find-hex-pill" aria-label="Hex colour value">
          <i className="find-color-dot" style={{ background: draftHex }} />
          <input
            type="text"
            className="find-hex-input"
            value={hexInput}
            maxLength={7}
            spellCheck={false}
            aria-label="Hex colour"
            onChange={e => onHexChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddColor(draftHex, true);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
          />
        </label>
        <button
          type="button"
          className="find-color-plus"
          disabled={atLimit}
          title={atLimit ? `Up to ${MAX_FIND_COLORS} colours` : 'Add colour and pick another'}
          aria-label="Add colour to palette"
          onClick={() => onAddColor(draftHex, false)}
        >
          <Icon d={I.plus} size={13} />
        </button>
        <button
          type="button"
          className="find-color-apply"
          onClick={() => onAddColor(draftHex, true)}
        >
          {alreadySelected ? 'Apply' : 'Add'}
        </button>
      </div>

      <div className="find-pop-swatches" role="group" aria-label="Curated colour swatches">
        {FIND_COLORS.map(sw => {
          const on = activeColors.includes(sw.hex);
          return (
            <button
              key={sw.hex}
              type="button"
              className={`find-swatch${on ? ' on' : ''}`}
              style={{ background: sw.hex }}
              title={`${sw.name} (${sw.hex.toUpperCase()})`}
              aria-label={`Toggle ${sw.name}`}
              aria-pressed={on}
              onClick={() => {
                const rgb = parseHex(sw.hex);
                if (rgb) {
                  const [h, s, v] = rgbToHsv(rgb[0], rgb[1], rgb[2]);
                  setHue(h);
                  setSat(s);
                  setVal(v);
                  setHexInput(sw.hex.toUpperCase());
                }
                onToggleSwatch(sw.hex);
              }}
            />
          );
        })}
      </div>

      {activeColors.length > 0 && (
        <div className="find-pop-meta">
          <span>{activeColors.length} of {MAX_FIND_COLORS} colours active</span>
          <button type="button" className="find-pop-clear" onClick={onClearColors}>Clear all</button>
        </div>
      )}
    </div>
  );
}

function OperatorsPopover({
  onInsert,
  onClose,
}: {
  onInsert: (op: SearchOperator) => void;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    menuRef.current?.focus({ preventScroll: true });
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setIdx(i => (i + 1) % SEARCH_OPERATORS.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setIdx(i => (i - 1 + SEARCH_OPERATORS.length) % SEARCH_OPERATORS.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      setIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      setIdx(SEARCH_OPERATORS.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      onInsert(SEARCH_OPERATORS[idx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div
      ref={menuRef}
      tabIndex={-1}
      className="find-ops-pop"
      role="menu"
      aria-label="Search operators"
      onClick={e => e.stopPropagation()}
      onKeyDown={handleKeyDown}
    >
      <div className="find-ops-head">
        <span>Search operators</span>
        <span className="find-ops-hint">↑↓ · Enter</span>
      </div>
      <div className="find-ops-list">
        {SEARCH_OPERATORS.map((op, i) => (
          <button
            key={op.token}
            type="button"
            role="menuitem"
            className={`find-ops-row${i === idx ? ' active' : ''}`}
            onMouseEnter={() => setIdx(i)}
            onClick={() => onInsert(op)}
          >
            <span className="find-ops-tok">{op.token}</span>
            <span className="find-ops-copy">
              <b>{op.description}</b>
              <em>{op.values}</em>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Search as a page (Are.na's search + Cosmos visual colour picker): the words at the top, large and still editable;
 * chromatic 2D multi-colour popover and interactive operator menu right in the bar; quiet chips for Ghast's own
 * dimensions; results held smoothly between keystrokes with matched words marked right in the serif why.
 */
export function FindView({ find, entries, blocked, onOpen, onMenu, onDismiss, onQuery }: {
  find: FindState; entries: Entry[]; blocked: boolean;
  onOpen: (id: string) => void; onMenu: (id: string, e: React.MouseEvent) => void; onDismiss: () => void; onQuery: (q: string) => void;
}) {
  const [f, setF] = useState<FindFilters>({ project: find.scope, when: 'any' });
  const [q, setQ] = useState(find.q);
  const [openPop, setOpenPop] = useState<'color' | 'ops' | null>(null);
  const dq = useDeferredValue(q);
  useEffect(() => { setQ(find.q); setF({ project: find.scope, when: 'any' }); setOpenPop(null); }, [find.seq]);
  useEffect(() => { setQ(find.q); }, [find.q]);
  const mine = entries;
  useColours(mine);
  const readingColours = useMemo(() => mine.some(e => isImageFile(e.imageFile) && !e.colours && !/\.(heic|avif|bmp)$/i.test(e.imageFile!)), [mine]);

  const parsedQuery = useMemo(() => parseSearchQuery(dq), [dq]);
  const pickerColors = useMemo(() => resolveActiveColors(f), [f.colors, f.color]);
  const allActiveColors = useMemo(() => resolveActiveColors(f, parsedQuery.filters.colors), [f.colors, f.color, parsedQuery.filters.colors]);

  const activeFilter = !!(
    f.kind || (f.why && f.why !== 'any') || f.deadEnd || f.source ||
    (f.when && f.when !== 'any') || allActiveColors.length ||
    f.status || f.file || f.before || f.after || f.channels?.length || f.sort ||
    Object.keys(parsedQuery.filters).length > 0
  );

  const found = useMemo(() => {
    const hits = findEntries(mine, dq, f);
    if (hits.length || dq.trim() || activeFilter) return hits;
    return mine
      .filter(e => !f.project || e.project === f.project)
      .slice()
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .slice(0, 60)
      .map(e => ({ e, score: 1, in: 'title' as const, snippet: '' }));
  }, [mine, dq, f, activeFilter]);

  // Hold the last hits briefly while refining a query so the grid never blinks blank mid-word.
  const held = useRef<{ q: string; list: Found[] }>({ q: '', list: [] });
  const shown = useMemo(() => {
    if (found.length) { held.current = { q: dq, list: found }; return found; }
    if (dq !== q && dq.trim() && held.current.list.length) return held.current.list;
    held.current = { q: dq, list: [] };
    return found;
  }, [found, dq, q]);

  // Each filter says how many it would hold with the others as they are.
  const count = (o: FindFilters) => findEntries(mine, dq, { ...f, ...o }).length;
  const kinds = useMemo(() => FIND_KINDS.map(k => ({ ...k, n: count({ kind: k.id }) })), [mine, dq, f]);
  const projects = useMemo(() => {
    const by = new Map<string, number>();
    for (const x of findEntries(mine, dq, { ...f, project: null })) by.set(x.e.project, (by.get(x.e.project) ?? 0) + 1);
    return [...by].sort((a, b) => b[1] - a[1]);
  }, [mine, dq, f]);
  const whys = useMemo(() => count({ why: 'yes' }), [mine, dq, f]);
  const noWhys = useMemo(() => count({ why: 'no' }), [mine, dq, f]);

  const field = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openPop) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpenPop(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpenPop(null);
        field.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [openPop]);

  useEffect(() => {
    if (blocked) return;
    const key = (e: KeyboardEvent) => {
      if (layered() || openPop || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('input')) { e.preventDefault(); onDismiss(); }
      if (e.key === '/' && !/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); field.current?.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [blocked, openPop]);

  const set = (o: FindFilters) => setF(x => ({ ...x, ...o }));

  const setColors = (next: string[]) => {
    const clean = next.slice(0, MAX_FIND_COLORS);
    setF(x => ({ ...x, color: null, colors: clean.length ? clean : undefined }));
  };

  const addColor = (hex: string, closeAfter: boolean) => {
    const norm = hex.trim().toLowerCase();
    if (!parseHex(norm)) return;
    if (!pickerColors.includes(norm)) {
      if (pickerColors.length < MAX_FIND_COLORS) setColors([...pickerColors, norm]);
      else setColors([...pickerColors.slice(0, MAX_FIND_COLORS - 1), norm]);
    }
    if (closeAfter) setOpenPop(null);
  };

  const toggleSwatch = (hex: string) => {
    const norm = hex.trim().toLowerCase();
    if (pickerColors.includes(norm)) setColors(pickerColors.filter(c => c !== norm));
    else if (pickerColors.length < MAX_FIND_COLORS) setColors([...pickerColors, norm]);
    else setColors([...pickerColors.slice(0, MAX_FIND_COLORS - 1), norm]);
  };

  const removeColor = (hex: string) => {
    setColors(pickerColors.filter(c => c !== hex));
  };

  const insertOperator = (op: SearchOperator) => {
    const needsSpace = q.length > 0 && !/\s$/.test(q);
    const next = `${q}${needsSpace ? ' ' : ''}${op.insert}`;
    setQ(next);
    setOpenPop(null);
    requestAnimationFrame(() => {
      const el = field.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  };

  const inProjects = new Set(shown.map(x => x.e.project)).size;
  const byWhy = shown.filter(x => x.in === 'why').length;
  const opt = (on: boolean, label: string, n: number | null, pick: () => void, key?: string) => (
    <button key={key ?? label} className={`find-opt${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && n === 0} onClick={pick}><span>{label}</span>{n !== null && <em>{n}</em>}</button>
  );

  return (
    <div className="find" key={find.seq}>
      <header className="find-head">
        <div className="find-bar" ref={barRef}>
          <div className="find-q" onClick={() => field.current?.focus()}>
            <Icon d={I.search} size={22} />
            {f.project && (
              <button
                type="button"
                className="find-scope-chip"
                onClick={e => { e.stopPropagation(); set({ project: null }); }}
                aria-label={`Remove ${f.project} filter and search everything`}
              >
                <span>{f.project}</span>
                <Icon d={I.close} size={11} />
              </button>
            )}
            {pickerColors.map(hex => (
              <button
                key={hex}
                type="button"
                className="find-scope-chip find-color-chip"
                onClick={e => { e.stopPropagation(); removeColor(hex); }}
                aria-label={`Remove ${hex.toUpperCase()} colour filter`}
              >
                <i className="find-color-dot" style={{ background: hex }} />
                <span>{hex.toUpperCase()}</span>
                <Icon d={I.close} size={11} />
              </button>
            ))}
            <input
              ref={field}
              value={q}
              aria-label="Search"
              spellCheck={false}
              placeholder={f.project || pickerColors.length > 0 ? 'Search…' : 'Search everything…'}
              onChange={e => setQ(e.target.value)}
              onBlur={() => q.trim() && onQuery(q.trim())}
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (openPop) setOpenPop(null);
                  else if (q) setQ('');
                  else onDismiss();
                }
                if (e.key === 'Backspace' && !q) {
                  if (pickerColors.length) setColors(pickerColors.slice(0, -1));
                  else if (f.project) set({ project: null });
                }
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
            <div className="find-q-tools" onClick={e => e.stopPropagation()}>
              <button
                type="button"
                className={`find-tool-btn find-ops-btn${openPop === 'ops' ? ' on' : ''}`}
                title="Search operators"
                aria-label="Search operators"
                aria-expanded={openPop === 'ops'}
                aria-haspopup="menu"
                onClick={() => setOpenPop(p => p === 'ops' ? null : 'ops')}
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2.5 4h11M4.5 8h7M6.5 12h3" />
                </svg>
                <span>Operators</span>
              </button>
              <button
                type="button"
                className={`find-tool-btn find-color-btn${openPop === 'color' || pickerColors.length > 0 ? ' on' : ''}`}
                title="Color search"
                aria-label="Color search"
                aria-expanded={openPop === 'color'}
                aria-haspopup="dialog"
                onClick={() => setOpenPop(p => p === 'color' ? null : 'color')}
              >
                <ColorWheelIcon />
                {pickerColors.length > 0 && <em className="find-color-badge">{pickerColors.length}</em>}
              </button>
            </div>
          </div>

          {openPop === 'color' && (
            <ColorPickerPopover
              activeColors={pickerColors}
              onAddColor={addColor}
              onToggleSwatch={toggleSwatch}
              onClearColors={() => setColors([])}
              onClose={() => setOpenPop(null)}
            />
          )}

          {openPop === 'ops' && (
            <OperatorsPopover
              onInsert={insertOperator}
              onClose={() => { setOpenPop(null); field.current?.focus(); }}
            />
          )}
        </div>

        <div className="find-chips" role="group" aria-label="Quick filters">
          <button className={f.why === 'no' ? 'on' : ''} aria-pressed={f.why === 'no'} onClick={() => set({ why: f.why === 'no' ? 'any' : 'no' })}>Missing reasons</button>
          <button className={f.kind === 'decision' ? 'on' : ''} aria-pressed={f.kind === 'decision'} onClick={() => set({ kind: f.kind === 'decision' ? null : 'decision' })}>Decisions</button>
          <button className={f.deadEnd ? 'on' : ''} aria-pressed={!!f.deadEnd} onClick={() => set({ deadEnd: !f.deadEnd })}>Tried and dropped</button>
          <button className={f.when === 'week' ? 'on' : ''} aria-pressed={f.when === 'week'} onClick={() => set({ when: f.when === 'week' ? 'any' : 'week' })}>Past week</button>
        </div>
        <p className="find-count" role="status">{shown.length ? <><b>{shown.length} item{shown.length === 1 ? '' : 's'}</b>{inProjects > 1 ? ` in ${inProjects} collections` : f.project ? ` in ${f.project}` : ''}{byWhy ? `, ${byWhy} found by their why` : ''}</> : !q.trim() && !activeFilter ? 'Type to search every title and why, or pick a filter.' : <>Nothing holds {q.trim() ? `“${q.trim()}”` : 'these filters'}{q.trim() && activeFilter ? ' with these filters' : ''}.</>}</p>
      </header>
      <div className="find-body">
        <aside className="find-filters" aria-label="Filters">
          <div role="group" aria-label="Kind"><h4>Kind</h4>
            {opt(!f.kind, 'Everything', null, () => set({ kind: null }))}
            {kinds.filter(k => k.n || f.kind === k.id).map(k => opt(f.kind === k.id, k.name, k.n, () => set({ kind: f.kind === k.id ? null : k.id as FindKind }), k.id))}
          </div>
          {(projects.length > 1 || f.project) && <div role="group" aria-label="Project"><h4>Project</h4>
            {opt(!f.project, 'All projects', null, () => set({ project: null }))}
            {projects.slice(0, 12).map(([p, n]) => opt(f.project === p, p, n, () => set({ project: f.project === p ? null : p }), 'p:' + p))}
            {f.project && !projects.some(([p]) => p === f.project) && opt(true, f.project, 0, () => set({ project: null }), 'p:' + f.project)}
          </div>}
          <div role="group" aria-label="Why"><h4>Why</h4>
            {opt(!f.why || f.why === 'any', 'With or without', null, () => set({ why: 'any' }))}
            {opt(f.why === true || f.why === 'yes', 'With a why', whys, () => set({ why: (f.why === true || f.why === 'yes') ? 'any' : 'yes' }))}
            {opt(f.why === 'no', 'Waiting for a why', noWhys, () => set({ why: f.why === 'no' ? 'any' : 'no' }))}
          </div>
          <div role="group" aria-label="When"><h4>When</h4>
            {FIND_WHEN.map(w => opt((f.when ?? 'any') === w.id, w.name, null, () => set({ when: w.id as FindWhen }), w.id))}
          </div>
        </aside>
        {shown.length ? <div className="blocks find-grid">
          {shown.map(x => <div key={x.e.id} className="find-cell" onContextMenu={ev => { ev.preventDefault(); onMenu(x.e.id, ev); }}>
            <Block entry={x.e} why highlight={dq} onClick={() => onOpen(x.e.id)} />
            <span className="find-why">{[where(x), f.project ? '' : x.e.project].filter(Boolean).join(' · ')}</span>
          </div>)}
        </div> : <div className="find-empty"><p>{allActiveColors.length > 0 && readingColours ? 'Reading the colours of your kept pictures…' : q.trim() ? 'Try fewer words, an operator like what:image, or the start of a word.' : allActiveColors.length > 0 ? 'No kept pictures match those colours closely yet.' : ''}</p></div>}
      </div>
    </div>
  );
}

const where = (x: Found) => x.in === 'why' ? 'Found in its why' : x.in === 'words' ? 'Found in its details' : '';
