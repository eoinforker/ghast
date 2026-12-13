import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FIND_COLORS, FIND_KINDS, FIND_WHEN, MAX_FIND_COLORS,
  FindFilters, FindKind, FindWhen, Found, SearchSuggestion, SearchSuggestionsResult,
  applySearchSuggestion, findEntries, hsvToRgb, parseHex, parseSearchQuery,
  resolveActiveColors, rgbToHex, rgbToHsv, suggestSearchItems,
} from '../../core/find';
import { Entry, displayTitle, isImageFile, isVideoFile } from '../../core/types';
import { layered } from '../dialog';
import { nativeHaptic } from '../native-bridge';
import { Block, ColorLoupeIcon, Icon, I, Mark } from '../parts';
import { ImageQuery, extractImageSignature, useColours } from '../colours';
import './find.css';

export interface FindState { q: string; scope: string | null; color?: string; imageQuery?: ImageQuery | null; seq: number }

const colorLabelOf = (hex: string): string => {
  const norm = hex.trim().toLowerCase();
  const match = FIND_COLORS.find(c => c.hex.toLowerCase() === norm);
  return match ? match.name : hex.toUpperCase();
};

const FIND_PROMPTS: readonly string[] = [
  "Try 'warm evening light'",
  "Try 'brutalist concrete'",
  "Try 'japanese ceramics'",
  "Try 'quiet interiors'",
  "Try 'swiss typography'",
];

export function ViewfinderIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2M13 3.5h2A1.5 1.5 0 0 1 16.5 5v2M16.5 13v2a1.5 1.5 0 0 1-1.5 1.5h-2M7 16.5H5A1.5 1.5 0 0 1 3.5 15v-2" />
      <circle cx="10" cy="10" r="2.75" />
    </svg>
  );
}

const parseInitialColors = (raw?: string): string[] | undefined => {
  if (!raw) return undefined;
  const list = raw.split(',').map(s => s.trim().toLowerCase()).filter(s => !!parseHex(s)).slice(0, MAX_FIND_COLORS);
  return list.length ? list : undefined;
};

export const pickImageFile = (files: FileList | null | undefined): File | null => {
  if (!files?.length) return null;
  for (const file of Array.from(files)) {
    if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(file.name)) return file;
  }
  return null;
};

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

      <div
        className="find-hue-wrap"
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
      >
        <canvas
          ref={hueCanvasRef}
          className="find-hue"
          width={HUE_W}
          height={HUE_H}
          aria-label="Hue slider"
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
                nativeHaptic('light');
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
          onClick={() => { nativeHaptic('light'); onAddColor(draftHex, false); }}
        >
          <Icon d={I.plus} size={13} />
        </button>
        <button
          type="button"
          className="find-color-apply"
          onClick={() => { nativeHaptic('light'); onAddColor(draftHex, true); }}
        >
          {alreadySelected ? 'Done' : 'Add'}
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
                nativeHaptic('selection');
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

function SearchAutocompleteTray({
  suggestions,
  activeIdx,
  onHover,
  onPick,
}: {
  suggestions: SearchSuggestionsResult;
  activeIdx: number;
  onHover: (idx: number) => void;
  onPick: (item: SearchSuggestion) => void;
}) {
  const { items, emptyMode } = suggestions;

  if (emptyMode) {
    const colItems = items.filter(it => it.group === 'collections');
    const filterItems = items.filter(it => it.group === 'filters');
    return (
      <div
        id="find-suggest-list"
        className="find-suggest"
        role="listbox"
        aria-label="Search suggestions"
        onMouseDown={e => e.preventDefault()}
        onClick={e => e.stopPropagation()}
      >
        {colItems.length > 0 && (
          <div className="find-ac-group">
            <div className="find-ac-head">
              <span>Collections</span>
            </div>
            <div className="find-ac-pills">
              {colItems.map(item => {
                const flatIdx = items.indexOf(item);
                const active = flatIdx === activeIdx;
                return (
                  <button
                    key={item.id}
                    id={`find-ac-${flatIdx}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`find-ac-pill${active ? ' active' : ''}`}
                    onMouseEnter={() => onHover(flatIdx)}
                    onClick={() => onPick(item)}
                  >
                    <span className="find-ac-pill-label">{item.label}</span>
                    <span className="find-ac-pill-meta">{item.detail}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {filterItems.length > 0 && (
          <div className="find-ac-group">
            <div className="find-ac-head">
              <span>Search filters</span>
              <span className="find-ac-hint">↑↓ · Tab · Enter</span>
            </div>
            <div className="find-ac-pills">
              {filterItems.map(item => {
                const flatIdx = items.indexOf(item);
                const active = flatIdx === activeIdx;
                return (
                  <button
                    key={item.id}
                    id={`find-ac-${flatIdx}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`find-ac-pill find-ac-filter-pill${active ? ' active' : ''}`}
                    title={item.detail}
                    onMouseEnter={() => onHover(flatIdx)}
                    onClick={() => onPick(item)}
                  >
                    <span className="find-ac-pill-tok">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      id="find-suggest-list"
      className="find-suggest"
      role="listbox"
      aria-label="Search suggestions"
      onMouseDown={e => e.preventDefault()}
      onClick={e => e.stopPropagation()}
    >
      <div className="find-ac-head">
        <span>{suggestions.inValueMode ? 'Filter values' : 'Search filters'}</span>
        <span className="find-ac-hint">↑↓ · Tab · Enter</span>
      </div>
      <div className="find-ac-list">
        {items.map((item, i) => {
          const active = i === activeIdx;
          return (
            <button
              key={item.id}
              id={`find-ac-${i}`}
              type="button"
              role="option"
              aria-selected={active}
              className={`find-ac-row${active ? ' active' : ''}`}
              onMouseEnter={() => onHover(i)}
              onClick={() => onPick(item)}
            >
              <span className="find-ac-tok">
                {item.swatch && <i className="find-color-dot" style={{ background: item.swatch }} />}
                <span>{item.label}</span>
              </span>
              <span className="find-ac-detail">{item.detail}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface RemoteProfileHit { handle: string; name: string; bio?: string; avatarUrl?: string; roomCount: number; url: string }
interface RemoteGardenHit { handle: string; name: string; slug: string; title: string; note?: string; count: number; covers: string[]; url: string }

/**
 * Search as a page: large editable search field with unified inline collections & operator autocomplete directly
 * underneath, Ghast's geometric 2×2 swatch button opening the 2D canvas multi-colour picker, live People & Public
 * Gardens matching, quiet chips and side filters, and smooth result holding between keystrokes.
 */
export function FindView({ find, entries, blocked, baseUrl = '', onOpen, onMenu, onDismiss, onQuery, onColor, onOpenProfile, onOpenGarden, onOpenExplore }: {
  find: FindState; entries: Entry[]; blocked: boolean; baseUrl?: string;
  onOpen: (id: string) => void; onMenu: (id: string, e: React.MouseEvent) => void; onDismiss: () => void; onQuery: (q: string) => void;
  onColor?: (hex: string | undefined) => void;
  onOpenProfile?: (handle: string) => void; onOpenGarden?: (handle: string, slug: string) => void; onOpenExplore?: (q: string) => void;
}) {
  const [f, setF] = useState<FindFilters>(() => {
    const initialColors = parseInitialColors(find.color) ?? (find.imageQuery?.hexes.length ? find.imageQuery.hexes.slice(0, MAX_FIND_COLORS) : undefined);
    return { project: find.scope, when: 'any', ...(initialColors ? { colors: initialColors } : {}) };
  });
  const [q, setQ] = useState(find.q);
  const [cursor, setCursor] = useState(find.q.length);
  const [colorOpen, setColorOpen] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [acIdx, setAcIdx] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [promptIdx, setPromptIdx] = useState(0);
  const [imgQuery, setImgQuery] = useState<ImageQuery | null>(() => find.imageQuery ?? null);
  const [imgDrag, setImgDrag] = useState(false);
  const [remoteProfiles, setRemoteProfiles] = useState<RemoteProfileHit[]>([]);
  const [remoteGardens, setRemoteGardens] = useState<RemoteGardenHit[]>([]);
  const dq = useDeferredValue(q);
  useEffect(() => {
    setQ(find.q);
    setCursor(find.q.length);
    const initialColors = parseInitialColors(find.color) ?? (find.imageQuery?.hexes.length ? find.imageQuery.hexes.slice(0, MAX_FIND_COLORS) : undefined);
    setF({ project: find.scope, when: 'any', ...(initialColors ? { colors: initialColors } : {}) });
    setImgQuery(find.imageQuery ?? null);
    setImgDrag(false);
    setColorOpen(false);
    setTrayOpen(false);
    setAcIdx(-1);
  }, [find.seq]);
  useEffect(() => { setQ(find.q); setCursor(find.q.length); }, [find.q]);

  // Live People & Public Collections search across Ghast when typing a query (debounced, abortable).
  useEffect(() => {
    const clean = dq.trim();
    if (!clean || clean.length < 2 || (!onOpenProfile && !onOpenGarden)) {
      setRemoteProfiles([]);
      setRemoteGardens([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const prefix = baseUrl ? baseUrl.replace(/\/$/, '') : '';
        const r = await fetch(`${prefix}/api/discover?q=${encodeURIComponent(clean)}&limit=6`, { credentials: 'same-origin', signal: ctrl.signal });
        if (!r.ok || ctrl.signal.aborted) return;
        const body = await r.json().catch(() => null);
        if (ctrl.signal.aborted || !body) return;
        setRemoteProfiles(Array.isArray(body.profiles) ? body.profiles.slice(0, 6) : []);
        setRemoteGardens(Array.isArray(body.publicGardens) ? body.publicGardens.slice(0, 4) : []);
      } catch {
        /* offline or aborted */
      }
    }, 220);
    return () => { window.clearTimeout(timer); ctrl.abort(); };
  }, [dq, baseUrl]);
  const mine = entries;
  useColours(mine);
  const readingColours = useMemo(() => mine.some(e => isImageFile(e.imageFile) && !e.colours && !/\.(heic|avif|bmp)$/i.test(e.imageFile!)), [mine]);

  const parsedQuery = useMemo(() => parseSearchQuery(dq), [dq]);
  const pickerColors = useMemo(() => resolveActiveColors(f), [f.colors, f.color]);
  const allActiveColors = useMemo(() => resolveActiveColors(f, parsedQuery.filters.colors), [f.colors, f.color, parsedQuery.filters.colors]);
  const imgHexSet = useMemo(() => new Set((imgQuery?.hexes ?? []).map(h => h.toLowerCase())), [imgQuery]);
  const visibleColorChips = useMemo(
    () => (imgQuery ? pickerColors.filter(hex => !imgHexSet.has(hex.toLowerCase())) : pickerColors),
    [imgQuery, pickerColors, imgHexSet],
  );

  // Gently cycle curated search prompts when empty & unfocused (respecting prefers-reduced-motion).
  useEffect(() => {
    if (q || focused || f.project || pickerColors.length > 0 || imgQuery) return;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setPromptIdx(i => (i + 1) % FIND_PROMPTS.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [q, focused, f.project, pickerColors.length, imgQuery]);

  const allCollections = useMemo(() => {
    const by = new Map<string, number>();
    for (const e of mine) {
      if (!e.project) continue;
      by.set(e.project, (by.get(e.project) ?? 0) + 1);
    }
    return [...by]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [mine]);

  const suggestions = useMemo(
    () => suggestSearchItems(q, cursor, allCollections, { activeProject: f.project }),
    [q, cursor, allCollections, f.project],
  );
  const showTray = trayOpen && !colorOpen && suggestions.items.length > 0;

  useEffect(() => {
    setAcIdx(suggestions.inValueMode && suggestions.items.length > 0 ? 0 : -1);
  }, [q, cursor, suggestions.inValueMode, suggestions.items.length]);

  const activeFilter = !!(
    f.kind || (f.why && f.why !== 'any') || f.source ||
    (f.when && f.when !== 'any') || allActiveColors.length ||
    f.file || f.before || f.after || f.channels?.length || f.sort ||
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
    const list = !dq.trim() && !activeFilter
      ? mine.map(e => ({ e }))
      : findEntries(mine, dq, { ...f, project: null });
    for (const x of list) by.set(x.e.project, (by.get(x.e.project) ?? 0) + 1);
    return [...by].sort((a, b) => b[1] - a[1]);
  }, [mine, dq, f, activeFilter]);
  const whys = useMemo(() => count({ why: 'yes' }), [mine, dq, f]);
  const noWhys = useMemo(() => count({ why: 'no' }), [mine, dq, f]);

  const field = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!colorOpen && !trayOpen) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setColorOpen(false);
        setTrayOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && colorOpen) {
        e.preventDefault();
        e.stopPropagation();
        setColorOpen(false);
        field.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [colorOpen, trayOpen]);

  useEffect(() => {
    if (blocked) return;
    const key = (e: KeyboardEvent) => {
      if (layered() || colorOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('input')) { e.preventDefault(); onDismiss(); }
      if (e.key === '/' && !/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); field.current?.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [blocked, colorOpen, onDismiss]);

  const set = (o: FindFilters) => setF(x => ({ ...x, ...o }));

  const setColors = (next: string[]) => {
    const clean = next.slice(0, MAX_FIND_COLORS);
    setF(x => ({ ...x, color: null, colors: clean.length ? clean : undefined }));
    onColor?.(clean.length ? clean.join(',') : undefined);
  };

  const runImageSearch = useCallback(async (file: File | Blob | null | undefined) => {
    if (!file) return;
    const sig = await extractImageSignature(file);
    if (!sig || !sig.hexes.length) return;
    setColorOpen(false);
    setTrayOpen(false);
    // Use up to 3 dominant colours when they match, gracefully relaxing to 2 or 1 for high recall in smaller libraries.
    let applied = sig.hexes.slice(0, 3);
    if (applied.length > 2 && findEntries(mine, dq, { ...f, color: null, colors: applied }).length === 0) {
      applied = sig.hexes.slice(0, 2);
    }
    if (applied.length > 1 && findEntries(mine, dq, { ...f, color: null, colors: applied }).length === 0) {
      applied = sig.hexes.slice(0, 1);
    }
    setImgQuery({ ...sig, hexes: applied });
    setF(x => ({ ...x, color: null, colors: applied }));
    onColor?.(applied.join(','));
  }, [mine, dq, f, onColor]);

  const clearImageSearch = () => {
    const remaining = pickerColors.filter(c => !imgHexSet.has(c.toLowerCase()));
    setImgQuery(null);
    setColors(remaining);
  };

  const addColor = (hex: string, closeAfter: boolean) => {
    const norm = hex.trim().toLowerCase();
    if (!parseHex(norm)) return;
    if (!pickerColors.includes(norm)) {
      if (pickerColors.length < MAX_FIND_COLORS) setColors([...pickerColors, norm]);
      else setColors([...pickerColors.slice(0, MAX_FIND_COLORS - 1), norm]);
    }
    if (closeAfter) setColorOpen(false);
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

  const pickSuggestion = (item: SearchSuggestion) => {
    if (item.action === 'scope' && item.project) {
      set({ project: item.project });
      setTrayOpen(false);
      setAcIdx(-1);
      requestAnimationFrame(() => { field.current?.focus(); });
      return;
    }
    const { nextQuery, nextCursor } = applySearchSuggestion(q, suggestions, item);
    setQ(nextQuery);
    setCursor(nextCursor);
    setTrayOpen(!!item.keepOpen);
    setAcIdx(-1);
    requestAnimationFrame(() => {
      const el = field.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const inProjects = new Set(shown.map(x => x.e.project)).size;
  const byWhy = shown.filter(x => x.in === 'why').length;
  const opt = (on: boolean, label: string, n: number | null, pick: () => void, key?: string, cls = '') => (
    <button key={key ?? label} className={`find-opt${on ? ' on' : ''}${cls ? ` ${cls}` : ''}`} aria-pressed={on} disabled={!on && n === 0} onClick={pick}><span>{label}</span>{n !== null && <em>{n}</em>}</button>
  );

  const chipCount = (f.project ? 1 : 0) + (imgQuery ? 1 : 0) + visibleColorChips.length + (f.kind ? 1 : 0) + (f.why && f.why !== 'any' ? 1 : 0) + (f.when && f.when !== 'any' ? 1 : 0);

  return (
    <div className="find" key={find.seq}>
      <header className="find-head" ref={barRef}>
        <div className="find-title-row">
          <h1>Search</h1>
          <p className="find-count" role="status">
            {shown.length
              ? <><b>{shown.length} item{shown.length === 1 ? '' : 's'}</b>{inProjects > 1 ? ` in ${inProjects} collections` : f.project ? ` in ${f.project}` : ''}{byWhy ? ` · ${byWhy} in notes` : ''}</>
              : !q.trim() && !activeFilter ? 'Titles, notes, collections, and colour'
              : (remoteProfiles.length > 0 || remoteGardens.length > 0)
                ? <>{[remoteProfiles.length ? `${remoteProfiles.length} ${remoteProfiles.length === 1 ? 'person' : 'people'}` : '', remoteGardens.length ? `${remoteGardens.length} ${remoteGardens.length === 1 ? 'collection' : 'collections'}` : ''].filter(Boolean).join(' · ')} on Ghast</>
                : <>Nothing holds {q.trim() ? `“${q.trim()}”` : 'these filters'}{q.trim() && activeFilter ? ' with these filters' : ''}.</>}
          </p>
        </div>

        <div
          className={`find-bar${imgDrag ? ' img-drag' : ''}`}
          onDragOver={e => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            if (!imgDrag) setImgDrag(true);
          }}
          onDragLeave={e => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setImgDrag(false);
          }}
          onDrop={e => {
            const file = pickImageFile(e.dataTransfer.files);
            setImgDrag(false);
            if (!file) return;
            e.preventDefault();
            e.stopPropagation();
            void runImageSearch(file);
          }}
        >
          <div
            className="find-q"
            onClick={() => field.current?.focus()}
            onPaste={e => {
              const items = e.clipboardData?.items;
              let imgFile: File | null = null;
              if (items) {
                for (const item of Array.from(items)) {
                  if (item.kind === 'file' && item.type.startsWith('image/')) {
                    imgFile = item.getAsFile();
                    if (imgFile) break;
                  }
                }
              }
              if (!imgFile) imgFile = pickImageFile(e.clipboardData?.files);
              if (imgFile) {
                e.preventDefault();
                void runImageSearch(imgFile);
              }
            }}
          >
            <Icon d={I.search} size={17} />
            <input
              ref={field}
              value={q}
              role="combobox"
              aria-label="Search"
              aria-autocomplete="list"
              aria-expanded={showTray}
              aria-controls={showTray ? 'find-suggest-list' : undefined}
              aria-activedescendant={showTray && acIdx >= 0 ? `find-ac-${acIdx}` : undefined}
              spellCheck={false}
              placeholder={f.project || pickerColors.length > 0 || imgQuery ? 'Search…' : FIND_PROMPTS[promptIdx]}
              onFocus={e => {
                setFocused(true);
                setColorOpen(false);
                setCursor(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
                setTrayOpen(true);
              }}
              onClick={e => {
                setCursor(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
                setTrayOpen(true);
              }}
              onChange={e => {
                const nextVal = e.target.value;
                setQ(nextVal);
                setCursor(e.currentTarget.selectionStart ?? nextVal.length);
                setTrayOpen(true);
                if (colorOpen) setColorOpen(false);
              }}
              onKeyUp={e => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
                  setCursor(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
                }
              }}
              onBlur={() => {
                setFocused(false);
                setTrayOpen(false);
                onQuery(q.trim());
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  if (showTray) {
                    e.preventDefault();
                    setAcIdx(i => (i + 1) % suggestions.items.length);
                  } else if (!colorOpen && suggestions.items.length > 0) {
                    e.preventDefault();
                    setTrayOpen(true);
                    setAcIdx(0);
                  }
                  return;
                }
                if (e.key === 'ArrowUp' && showTray) {
                  e.preventDefault();
                  setAcIdx(i => (i <= 0 ? suggestions.items.length - 1 : i - 1));
                  return;
                }
                if (e.key === 'Tab' && showTray) {
                  e.preventDefault();
                  const pick = suggestions.items[acIdx >= 0 ? acIdx : 0];
                  if (pick) pickSuggestion(pick);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (colorOpen) setColorOpen(false);
                  else if (showTray) setTrayOpen(false);
                  else if (q) { setQ(''); setCursor(0); onQuery(''); }
                  else onDismiss();
                  return;
                }
                if (e.key === 'Backspace' && !q) {
                  if (imgQuery) clearImageSearch();
                  else if (pickerColors.length) setColors(pickerColors.slice(0, -1));
                  else if (f.project) set({ project: null });
                  return;
                }
                if (e.key === 'Enter') {
                  if (showTray && acIdx >= 0 && suggestions.items[acIdx]) {
                    e.preventDefault();
                    pickSuggestion(suggestions.items[acIdx]);
                    return;
                  }
                  setTrayOpen(false);
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
            {q && (
              <button
                type="button"
                className="find-q-clear"
                aria-label="Clear search text"
                onClick={e => { e.stopPropagation(); setQ(''); setCursor(0); onQuery(''); field.current?.focus(); }}
              >
                <Icon d={I.close} size={12} />
              </button>
            )}
            <input
              ref={imgInputRef}
              type="file"
              accept="image/*"
              hidden
              aria-hidden="true"
              tabIndex={-1}
              onChange={e => {
                const file = pickImageFile(e.target.files);
                e.target.value = '';
                if (file) void runImageSearch(file);
              }}
            />
            <button
              type="button"
              className={`find-img-btn${imgQuery ? ' on' : ''}`}
              title="Search by image"
              aria-label="Search by image"
              onClick={e => {
                e.stopPropagation();
                setColorOpen(false);
                setTrayOpen(false);
                imgInputRef.current?.click();
              }}
            >
              <ViewfinderIcon size={18} />
            </button>
            <button
              type="button"
              className={`find-color-pill${colorOpen || pickerColors.length > 0 ? ' on' : ''}`}
              title="Search by colour"
              aria-label="Search by colour"
              aria-expanded={colorOpen}
              aria-haspopup="dialog"
              onClick={e => {
                e.stopPropagation();
                setColorOpen(o => !o);
                setTrayOpen(false);
              }}
            >
              <ColorLoupeIcon size={18} />
            </button>
          </div>
          {(f.project || pickerColors.length > 0 || imgQuery || activeFilter) && (
            <div className="find-active-chips" role="group" aria-label="Active filters">
              {f.project && (
                <button
                  type="button"
                  className="find-scope-chip"
                  onClick={() => set({ project: null })}
                  aria-label={`Remove ${f.project} filter and search everything`}
                >
                  <span>{f.project}</span>
                  <Icon d={I.close} size={11} />
                </button>
              )}
              {imgQuery && (
                <button
                  type="button"
                  className="find-scope-chip find-img-chip"
                  onClick={clearImageSearch}
                  aria-label={`Remove visual match for ${imgQuery.name}`}
                >
                  <img src={imgQuery.thumb} alt="" />
                  <span>Visual match</span>
                  <Icon d={I.close} size={11} />
                </button>
              )}
              {visibleColorChips.map(hex => {
                const label = colorLabelOf(hex);
                return (
                  <button
                    key={hex}
                    type="button"
                    className="find-scope-chip find-color-chip"
                    onClick={() => removeColor(hex)}
                    aria-label={`Remove ${label} colour filter`}
                  >
                    <i className="find-color-dot" style={{ background: hex }} />
                    <span>{label}</span>
                    <Icon d={I.close} size={11} />
                  </button>
                );
              })}
              {(chipCount >= 2 || !!imgQuery) && (
                <button
                  type="button"
                  className="find-clear-pill"
                  onClick={() => { setImgQuery(null); setF({ project: null, when: 'any' }); onColor?.(undefined); }}
                >
                  Clear all
                </button>
              )}
            </div>
          )}

          {showTray && (
            <SearchAutocompleteTray
              suggestions={suggestions}
              activeIdx={acIdx}
              onHover={setAcIdx}
              onPick={pickSuggestion}
            />
          )}

          {colorOpen && (
            <ColorPickerPopover
              activeColors={pickerColors}
              onAddColor={addColor}
              onToggleSwatch={toggleSwatch}
              onClearColors={() => { setImgQuery(null); setColors([]); }}
              onClose={() => setColorOpen(false)}
            />
          )}
        </div>
      </header>
      <div className="find-body">
        <aside className="find-filters" aria-label="Filters">
          <div role="group" aria-label="Kind"><h4>Kind</h4>
            {opt(!f.kind, 'Everything', null, () => set({ kind: null }))}
            {kinds.filter(k => k.n || f.kind === k.id).map(k => opt(f.kind === k.id, k.name, k.n, () => set({ kind: f.kind === k.id ? null : k.id as FindKind }), k.id))}
          </div>
          {(projects.length > 1 || f.project) && <div role="group" aria-label="Collection"><h4>Collection</h4>
            {opt(!f.project, 'All collections', null, () => set({ project: null }), undefined, 'find-opt-all')}
            {projects.slice(0, 12).map(([p, n]) => opt(f.project === p, p, n, () => set({ project: f.project === p ? null : p }), 'p:' + p))}
            {f.project && !projects.some(([p]) => p === f.project) && opt(true, f.project, !dq.trim() && !activeFilter ? (allCollections.find(c => c.name === f.project)?.count ?? 0) : 0, () => set({ project: null }), 'p:' + f.project)}
          </div>}
          <div role="group" aria-label="Notes"><h4>Notes</h4>
            {opt(!f.why || f.why === 'any', 'All items', null, () => set({ why: 'any' }), undefined, 'find-opt-all')}
            {opt(f.why === true || f.why === 'yes', 'With notes', whys, () => set({ why: (f.why === true || f.why === 'yes') ? 'any' : 'yes' }))}
            {opt(f.why === 'no', 'No notes', noWhys, () => set({ why: f.why === 'no' ? 'any' : 'no' }))}
          </div>
          <div role="group" aria-label="When"><h4>When</h4>
            {FIND_WHEN.map(w => opt((f.when ?? 'any') === w.id, w.name, null, () => set({ when: w.id as FindWhen }), w.id, w.id === 'any' ? 'find-opt-all' : ''))}
          </div>
        </aside>
        <div className="find-main-col">
          {(remoteProfiles.length > 0 || remoteGardens.length > 0) && (
            <section className="find-community" aria-label="People and public collections">
              <div className="find-community-head">
                <h4>People &amp; collections on Ghast</h4>
                {onOpenExplore && dq.trim() && (
                  <button type="button" className="link" onClick={() => onOpenExplore(dq.trim())}>
                    See all in Explore →
                  </button>
                )}
              </div>
              {remoteProfiles.length > 0 && (
                <div className="find-people-row">
                  {remoteProfiles.map(p => (
                    <button
                      key={p.handle}
                      type="button"
                      className="find-person-pill"
                      onClick={() => onOpenProfile?.(p.handle)}
                    >
                      <span className="find-person-av">
                        {p.avatarUrl ? <img src={p.avatarUrl} alt="" /> : (p.name || p.handle).slice(0, 2).toUpperCase()}
                      </span>
                      <span className="find-person-meta">
                        <b>{p.name || p.handle}</b>
                        <span>@{p.handle}{p.roomCount > 0 ? ` · ${p.roomCount} ${p.roomCount === 1 ? 'collection' : 'collections'}` : ''}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {remoteGardens.length > 0 && (
                <div className="find-gardens-row">
                  {remoteGardens.map(g => (
                    <button
                      key={`${g.handle}/${g.slug}`}
                      type="button"
                      className="find-garden-card"
                      onClick={() => onOpenGarden?.(g.handle, g.slug)}
                    >
                      <span className="find-garden-thumb">
                        {g.covers[0] ? <img src={g.covers[0]} alt="" /> : '✦'}
                      </span>
                      <span className="find-garden-copy">
                        <b>{g.title}</b>
                        <span>@{g.handle} · {g.count} {g.count === 1 ? 'item' : 'items'}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
          {shown.length ? <div className="blocks find-grid">
            {shown.map(x => {
              const isVisual = isImageFile(x.e.imageFile) || isVideoFile(x.e.mediaFile);
              const meta = [where(x), f.project ? '' : x.e.project].filter(Boolean).join(' · ');
              return (
                <div key={x.e.id} className="find-cell" onContextMenu={ev => { ev.preventDefault(); onMenu(x.e.id, ev); }}>
                  <Block entry={x.e} pure={isVisual} why={!isVisual} highlight={dq} onClick={() => onOpen(x.e.id)} />
                  {isVisual ? (
                    <div className="find-cap">
                      <span className="find-cap-t">{displayTitle(x.e)}</span>
                      {meta && <span className="find-why">{meta}</span>}
                    </div>
                  ) : (
                    <span className="find-why">{meta}</span>
                  )}
                </div>
              );
            })}
          </div> : (() => {
            const searching = Boolean(q.trim() || activeFilter || f.project);
            const msg = allActiveColors.length > 0 && readingColours
              ? 'Reading the colours of your kept pictures…'
              : q.trim()
                ? 'Nothing in your own library matches yet.'
                : imgQuery
                  ? 'No kept pictures match that image closely yet.'
                  : allActiveColors.length > 0
                    ? 'No kept pictures match those colours closely yet.'
                    : activeFilter
                      ? 'Try clearing a filter to see more of your library.'
                      : '';
            return (
              <div className="find-empty" style={searching ? { display: 'grid', justifyItems: 'start', gap: 12, paddingTop: 4 } : undefined}>
                {searching && <Mark size={28} mood="curious" style={{ color: 'var(--ink2)' }} />}
                <p>{msg}</p>
                {q.trim() && onOpenExplore && (
                  <button type="button" className="btn" onClick={() => onOpenExplore(q.trim())}>
                    Search “{q.trim()}” in Explore →
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

const where = (x: Found) => x.in === 'why' ? 'Matched in notes' : x.in === 'words' ? 'Matched in details' : '';
