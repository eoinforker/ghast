import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Cover, THEMES, coverOf, themeOf } from '../../core/cover';
import { usePalette } from '../cover';
import { DEFAULT_FRAME, FrameStyle, Layout, coverBackdrop, RATIOS, Ratio, SWATCHES, backdropColor, captionSize, captionWidth, exportScale, frameStyle, isDark, isHex, layout, ratioOf, sameFrame, wordsColor, wrapLines } from '../../core/frame';
import { Entry, ProjectMeta, displayTitle } from '../../core/types';
import { call, ghast, media } from '../api';
import { layered } from '../dialog';
import { Icon } from '../parts';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Out = 'save' | 'copy' | 'beside' | 'cover';
const SERIF = '"Ghast Display"';
const mac = navigator.platform.toLowerCase().includes('mac'), mod = mac ? '⌘' : 'Ctrl ';

const G = {
  picture: 'M2 3h12v10H2Zm0 7.5 3.5-3.5 3 3 2-2 3.500 3.500M10.500 6h.01',
  none: 'M3 13 13 3',
  keep: 'M2.500 2.500h7v7h-7Zm4 4h7v7h-7Z',
  cover: 'M2 2.500h12v11H2Zm0 7h12',
  check: 'M3 8.500l3.200 3L13 4.500',
};

/** The picture's bytes, read through the main process so the canvas stays clean enough to export. */
async function bitmapOf(file: string): Promise<ImageBitmap | null> {
  try { const bytes = await call<Uint8Array | null>('readMedia', file); return bytes ? await createImageBitmap(new Blob([bytes as BlobPart])) : null; } catch { return null; }
}

function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}
/** Fills the whole frame with a picture, cropped to cover it. */
function cover(ctx: Ctx, img: ImageBitmap, W: number, H: number, over = 1) {
  const k = Math.max(W / img.width, H / img.height) * over, w = img.width * k, h = img.height * k;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
}

/**
 * Draws the framed picture. `k` is how many canvas pixels one of the
 * picture's own pixels gets, so the preview and the export are the same
 * drawing at different sizes.
 */
function paint(ctx: Ctx, l: Layout, k: number, s: FrameStyle, pic: ImageBitmap, bg: ImageBitmap | null, lines: string[], under?: Cover | null) {
  const W = Math.round(l.w * k), H = Math.round(l.h * k);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const flat = backdropColor(s);
  if (flat) { ctx.fillStyle = flat; ctx.fillRect(0, 0, W, H); }
  else if (under) { ctx.fillStyle = under.fill; ctx.fillRect(0, 0, W, H); }
  else if (s.backdrop === 'image' && bg) cover(ctx, bg, W, H);
  const x = Math.round(l.pic.x * k), y = Math.round(l.pic.y * k), w = Math.round(l.pic.w * k), h = Math.round(l.pic.h * k), r = l.radius * k;
  // The picture is cut to its corners on its own sheet first, so the shadow follows what is really there.
  const sheet = new OffscreenCanvas(Math.max(1, w), Math.max(1, h)), sc = sheet.getContext('2d')!;
  sc.imageSmoothingEnabled = true; sc.imageSmoothingQuality = 'high';
  rounded(sc, 0, 0, w, h, r); sc.clip(); sc.drawImage(pic, 0, 0, w, h);
  ctx.save();
  if (l.shadow) { ctx.shadowColor = `rgba(0,0,0,${l.shadow.alpha.toFixed(3)})`; ctx.shadowBlur = l.shadow.blur * k; ctx.shadowOffsetY = l.shadow.y * k; }
  ctx.drawImage(sheet, x, y);
  ctx.restore();
  // A hairline, so a white picture on paper still has an edge.
  const edge = Math.max(1, Math.round(k));
  ctx.strokeStyle = s.dark ? 'rgba(255,255,255,.1)' : 'rgba(22,23,27,.09)'; ctx.lineWidth = edge;
  rounded(ctx, x + edge / 2, y + edge / 2, w - edge, h - edge, Math.max(0, r - edge / 2)); ctx.stroke();
  if (l.words && lines.length) {
    ctx.fillStyle = wordsColor(s); ctx.textBaseline = 'alphabetic'; ctx.font = `italic 400 ${l.words.size * k}px ${SERIF}`;
    lines.forEach((t, i) => ctx.fillText(t, l.words!.x * k, (l.words!.y + i * l.words!.line + l.words!.size * 0.92) * k));
  }
}

/** One measure of the frame: a name, a thin track, and the number it stands at. Double-click the name to put it back. */
function Scrub({ label, value, rest, onChange }: { label: string; value: number; rest: number; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="st-scrub">
      <span onDoubleClick={() => onChange(rest)} title="Double-click to put back">{label}</span>
      <input type="range" min={0} max={100} value={pct} aria-label={label} style={{ ['--v' as any]: `${pct}%` }} onChange={e => onChange(Number(e.target.value) / 100)} />
      <input className="n" inputMode="numeric" aria-label={`${label}, 0 to 100`} value={pct} onFocus={e => e.target.select()}
        onChange={e => { const n = Number(e.target.value.replace(/\D/g, '')); if (Number.isFinite(n)) onChange(Math.min(100, Math.max(0, n)) / 100); }} />
    </label>
  );
}

/** A frame shape drawn small, the way it will come out. */
function Shape({ ratio, pic }: { ratio: Ratio; pic: number }) {
  const r = ratioOf(ratio) ?? pic, w = r >= 1 ? 18 : Math.round(18 * r), h = r >= 1 ? Math.round(18 / r) : 18;
  return <i className={ratio === 'auto' ? 'auto' : ''} style={{ width: Math.max(8, w), height: Math.max(8, h) }} />;
}

/**
 * The export studio: one picture, dressed for showing to someone. A
 * backdrop, room, corners, a shadow, a shape, and the person's own why
 * under it if they want it there. What is set is remembered for the
 * next picture. Nothing here changes the block itself.
 *
 * It also frames a `page`: a picture that is no block, drawn in the window
 * (a season's letter). A page has no why to caption it and no project to
 * be the cover of, so it can only be exported or copied.
 */
export function Studio({ entry, file, page, project, saved, toast, onClose, onOpen }: {
  entry?: Entry; file?: string; page?: { bitmap: ImageBitmap; title: string }; project?: ProjectMeta; saved?: FrameStyle;
  toast: (t: string) => void; onClose: () => void; onOpen?: (id: string) => void;
}) {
  const [s, setS] = useState<FrameStyle>(() => frameStyle(saved));
  const [pic, setPic] = useState<ImageBitmap | null>(null);
  const [bg, setBg] = useState<ImageBitmap | null>(null);
  const [failed, setFailed] = useState(false);
  const [fonts, setFonts] = useState(false);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState<Out | null>(null);
  const [over, setOver] = useState(false);
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef(s); now.current = s;
  const set = (patch: Partial<FrameStyle>) => setS(cur => ({ ...cur, ...patch }));
  const why = entry?.rationale.trim() ?? '';
  const title = page ? page.title : entry ? displayTitle(entry) : '';

  useEffect(() => {
    if (page) { setPic(page.bitmap); setFailed(false); return; }
    let on = true; setPic(null); setFailed(false);
    if (!file) { setFailed(true); return; }
    bitmapOf(file).then(b => { if (on) { setPic(b); setFailed(!b); } });
    return () => { on = false; };
  }, [file, page?.bitmap]);
  useEffect(() => { let on = true; if (!s.image) { setBg(null); return; } bitmapOf(s.image).then(b => { if (!on) return; setBg(b); if (!b && now.current.backdrop === 'image') set({ backdrop: 'paper', image: undefined }); }); return () => { on = false; }; }, [s.image]);
  useEffect(() => { let on = true; document.fonts.load(`italic 400 24px ${SERIF}`).catch(() => {}).then(() => { if (on) setFonts(true); }); return () => { on = false; }; }, []);

  // What was set is kept for next time: a moment after the last change, and on the way out.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => call('saveSettings', { frame: s }), 500);
    return () => clearTimeout(t);
  }, [s]);
  useEffect(() => () => { if (!sameFrame(now.current, frameStyle(saved))) call('saveSettings', { frame: now.current }); }, []);

  useLayoutEffect(() => {
    const el = stage.current!;
    const read = () => setRoom({ w: Math.max(40, el.clientWidth - 96), h: Math.max(40, el.clientHeight - 96) });
    read();
    const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A cover behind the picture: in a theme, or in the picture's own colours. Words on it take the cover's own ink.
  const own = usePalette(file ? [file] : []);
  const coverFor = (b: string) => { const t = coverBackdrop(b); return t ? coverOf({ seed: title || 'Ghast', theme: t === 'own' ? undefined : t, colours: t === 'own' ? own ?? [] : undefined }) : null; };
  const under = useMemo(() => coverFor(s.backdrop), [s.backdrop, (own ?? []).join(), title, s.caption && !!why]);
  useEffect(() => { if (under && s.dark !== (under.ink === '#ffffff')) set({ dark: under.ink === '#ffffff' }); }, [under?.ink]);
  const size = pic ? { w: pic.width, h: pic.height } : null;
  const lines = useMemo(() => {
    if (!size || !s.caption || !why) return [];
    const m = new OffscreenCanvas(1, 1).getContext('2d')!; m.font = `italic 400 ${captionSize(size)}px ${SERIF}`;
    return wrapLines(why, t => m.measureText(t).width, captionWidth(size));
  }, [size?.w, size?.h, s.caption, why, fonts]);
  const l = useMemo(() => size ? layout(size, s, lines.length ? { lines: lines.length, size: captionSize(size) } : null) : null, [size?.w, size?.h, s, lines.length]);
  const fit = l ? Math.min(room.w / l.w, room.h / l.h, 1) : 1;
  const scale = l ? exportScale(l, s.scale) : s.scale;

  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c || !l || !pic || !room.w) return;
    const dpr = window.devicePixelRatio || 1, k = fit * dpr;
    c.width = Math.max(1, Math.round(l.w * k)); c.height = Math.max(1, Math.round(l.h * k));
    paint(c.getContext('2d')!, l, k, s, pic, bg, lines, under);
  }, [l, pic, bg, lines, fit, room.w, room.h, under]);

  const out = async (how: Out) => {
    if (!l || !pic || busy) return;
    setBusy(how);
    try {
      const c = new OffscreenCanvas(Math.round(l.w * scale), Math.round(l.h * scale));
      paint(c.getContext('2d')!, l, scale, s, pic, bg, lines, under);
      const png = await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer();
      const r = page ? (how === 'save' || how === 'copy' ? await call<{ path?: string; id?: string; error?: string } | null>('pageOut', png, how, page.title) : null)
        : await call<{ path?: string; id?: string; error?: string } | null>('frameOut', png, how, entry!.id);
      if (r?.error) toast(r.error);
      else if (how === 'copy') toast(page ? 'Copied' : 'Framed picture copied');
      else if (how === 'cover') toast(`Cover of ${entry!.project}`);
      else if (how === 'beside' && r?.id) { toast('Kept beside the original'); onOpen?.(r.id); }
      else if (how === 'save' && r?.path) toast(`Exported at ${c.width} × ${c.height}`);
    } catch { toast('That picture couldn’t be made.'); }
    setBusy(null);
  };
  const doOut = useRef(out); doOut.current = out;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (layered()) return;
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName), m = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') { if (typing) (e.target as HTMLElement).blur(); else onClose(); }
      else if (m && e.key.toLowerCase() === 's') { e.preventDefault(); doOut.current('save'); }
      else if (m && e.key.toLowerCase() === 'c' && !String(getSelection() ?? '') && !(typing && (e.target as HTMLInputElement).type !== 'range')) { e.preventDefault(); doOut.current('copy'); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const ownPicture = async (name: string | null) => { if (name) set({ backdrop: 'image', image: name }); };
  const drop = async (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setOver(false);
    const f = e.dataTransfer.files[0], p = f ? ghast.pathOf(f) : '';
    const name = p ? await call<string | null>('importBackdrop', p) : null;
    if (name) ownPicture(name); else toast('That isn’t a picture Ghast can put behind this one.');
  };
  const named = SWATCHES.find(x => x.id === s.backdrop);
  const says = named ? named.name : coverBackdrop(s.backdrop) ? (coverBackdrop(s.backdrop) === 'own' ? 'Its own colour' : `${themeOf(coverBackdrop(s.backdrop))!.name}, a cover colour`) : s.backdrop === 'none' ? 'Nothing behind' : s.backdrop === 'color' ? 'Your colour' : 'Your picture';
  const isCover = !!entry && project?.cover?.from === entry.id;
  const changed = !sameFrame({ ...s, image: undefined }, { ...DEFAULT_FRAME, image: undefined });

  return (
    <div className="studio">
      <div className={`st-stage ${over ? 'over' : ''}`} ref={stage}
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={drop}>
        {failed ? <p className="quiet">This picture can’t be opened here.</p>
          : l && pic ? <canvas ref={canvas} className={s.backdrop === 'none' ? `clear ${s.dark ? 'dark' : ''}` : ''} style={{ width: Math.round(l.w * fit), height: Math.round(l.h * fit) }} aria-label={`${title}, framed`} />
          : null}
        {over && <span className="st-drop">Let go to put it behind the picture</span>}
      </div>

      <aside className="st-panel" aria-label="Frame">
        <div className="st-scroll">
          <header><h2>Frame</h2>{changed && <button className="st-link" onClick={() => setS(cur => ({ ...DEFAULT_FRAME, image: cur.image, caption: cur.caption && !!why }))}>Reset</button>}</header>

          <section>
            <h4>Backdrop<em>{says}</em></h4>
            <div className="st-swatches" role="radiogroup" aria-label="Backdrop">
              {SWATCHES.map(x => <button key={x.id} role="radio" aria-checked={s.backdrop === x.id} aria-label={x.name} title={x.name} className={s.backdrop === x.id ? 'on' : ''} style={{ background: s.dark ? x.dark : x.light }} onClick={() => set({ backdrop: x.id })} />)}
              {file && <button role="radio" aria-checked={s.backdrop === 'cover:own'} aria-label="The picture’s own colour" title="The picture’s own colour" className={`flat ${s.backdrop === 'cover:own' ? 'on' : ''}`} style={{ background: coverFor('cover:own')!.css }} onClick={() => set({ backdrop: 'cover:own' })} />}
              {THEMES.map(t => <button key={t.id} role="radio" aria-checked={s.backdrop === `cover:${t.id}`} aria-label={`${t.name}, a cover colour`} title={`${t.name}, a cover colour`} className={`flat ${s.backdrop === `cover:${t.id}` ? 'on' : ''}`} style={{ background: coverFor(`cover:${t.id}`)!.css }} onClick={() => set({ backdrop: `cover:${t.id}` })} />)}
              <button role="radio" aria-checked={s.backdrop === 'none'} aria-label="Nothing behind" title="Nothing behind: the PNG is see-through there" className={`none ${s.backdrop === 'none' ? 'on' : ''}`} onClick={() => set({ backdrop: 'none' })}><Icon d={G.none} size={14} /></button>
              <label role="radio" aria-checked={s.backdrop === 'color'} title="Your colour" className={`well ${s.backdrop === 'color' ? 'on' : ''}`} style={{ background: s.color }} onClick={() => s.backdrop !== 'color' && set({ backdrop: 'color', dark: isDark(s.color) })}>
                <input type="color" aria-label="Your colour" value={s.color} onChange={e => set({ backdrop: 'color', color: e.target.value, dark: isDark(e.target.value) })} />
              </label>
              <button role="radio" aria-checked={s.backdrop === 'image'} aria-label="Your picture" title={s.image ? 'Your picture' : 'Choose a picture, or drop one on the preview'} className={`own ${s.backdrop === 'image' ? 'on' : ''}`}
                onClick={async () => { if (s.image && s.backdrop !== 'image') set({ backdrop: 'image' }); else ownPicture(await call<string | null>('pickBackdrop')); }}>
                {s.image ? <img src={media(s.image)} alt="" /> : <Icon d={G.picture} size={14} />}
              </button>
            </div>
            {s.backdrop === 'color' && <div className="st-row"><span>Colour</span><input className="st-hex" aria-label="Colour, as hex" spellCheck={false} maxLength={7} key={s.color} defaultValue={s.color.toUpperCase()}
              onChange={e => { const v = e.target.value.trim().replace(/^#?/, '#'); if (isHex(v) && v.toLowerCase() !== s.color) set({ color: v.toLowerCase(), dark: isDark(v) }); }} /></div>}
            {s.backdrop === 'image' && <div className="st-row"><span>Picture</span><button className="st-link" onClick={async () => ownPicture(await call<string | null>('pickBackdrop'))}>Choose another</button></div>}
            <div className="st-row"><span>Tone</span>
              <div className="seg" role="radiogroup" aria-label="Tone">
                <button role="radio" aria-checked={!s.dark} className={s.dark ? '' : 'on'} onClick={() => set({ dark: false })}>Light</button>
                <button role="radio" aria-checked={s.dark} className={s.dark ? 'on' : ''} onClick={() => set({ dark: true })}>Dark</button>
              </div>
            </div>
          </section>

          <section>
            <h4>Picture</h4>
            <Scrub label="Padding" value={s.padding} rest={DEFAULT_FRAME.padding} onChange={v => set({ padding: v })} />
            <Scrub label="Corners" value={s.radius} rest={DEFAULT_FRAME.radius} onChange={v => set({ radius: v })} />
            <Scrub label="Shadow" value={s.shadow} rest={DEFAULT_FRAME.shadow} onChange={v => set({ shadow: v })} />
          </section>

          <section>
            <h4>Shape<em>{s.ratio === 'auto' ? 'Follows the picture' : s.ratio}</em></h4>
            <div className="st-shapes" role="radiogroup" aria-label="Shape">
              {RATIOS.map(r => <button key={r} role="radio" aria-checked={s.ratio === r} className={s.ratio === r ? 'on' : ''} onClick={() => set({ ratio: r })}><span><Shape ratio={r} pic={size ? size.w / size.h : 1.5} /></span>{r === 'auto' ? 'Auto' : r}</button>)}
            </div>
          </section>

          {!page && <section>
            <h4>Caption</h4>
            {why ? <>
              <button className={`st-switch ${s.caption ? 'on' : ''}`} role="switch" aria-checked={s.caption} onClick={() => set({ caption: !s.caption })}><span>Your why, under the picture</span><i /></button>
              <p className="st-why">{why}</p>
            </> : <p className="st-nowhy">This block has no why yet. Only you can write it, on the block’s page; then it can sit under the picture.</p>}
          </section>}
        </div>

        <footer>
          <div className="st-size">
            <span>{l ? `${Math.round(l.w * scale)} × ${Math.round(l.h * scale)}` : '—'}<em>PNG{scale !== s.scale ? ` · ${scale}x, as large as it can be made` : ''}</em></span>
            <div className="seg" role="radiogroup" aria-label="Size">{([1, 2] as const).map(n => <button key={n} role="radio" aria-checked={s.scale === n} className={s.scale === n ? 'on' : ''} onClick={() => set({ scale: n })}>{n}x</button>)}</div>
          </div>
          <div className="st-go">
            <button className="btn primary" disabled={!pic || !!busy} onClick={() => out('save')}>{busy === 'save' ? 'Exporting…' : 'Export PNG'}<kbd>{mod}S</kbd></button>
            <button className="btn" disabled={!pic || !!busy} onClick={() => out('copy')}>Copy<kbd>{mod}C</kbd></button>
          </div>
          {entry && !page && <div className="st-more">
            <button className="pop-row" disabled={!pic || !!busy} onClick={() => out('beside')}><Icon d={G.keep} size={14} /><span>Keep beside the original</span></button>
            <div className="st-cover">
              <button className={`pop-row ${isCover ? 'is' : ''}`} disabled={!pic || !!busy} onClick={() => out('cover')}><Icon d={isCover ? G.check : G.cover} size={14} /><span>{isCover ? `Cover of ${entry.project}. Use this one` : `Use as cover of ${entry.project}`}</span></button>
              {isCover && <button className="st-link" onClick={async () => { await call('clearCover', entry.project); toast('No cover'); }}>Remove</button>}
            </div>
          </div>}
        </footer>
      </aside>
    </div>
  );
}
