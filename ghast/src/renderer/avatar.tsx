import { useMemo, useRef } from 'react';
import { TINTS, Tint, avatarOf } from '../core/avatar';
import { KEEPSAKE_ART } from '../core/keepsakeart';
import type { KeepsakeKind } from '../core/rewards';
import { validProfilePicture } from '../core/types';

export interface AvatarPreset { id: string; kind: 'mono' | 'mark'; tint: Tint; label: string }

const tintById = (id: string) => TINTS.find(t => t.id === id) ?? TINTS[2];

/** Curated avatar choices: four calm monogram/person badges and four minimal geometric studio marks. Never a ghost. */
export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'mono:sage', kind: 'mono', tint: tintById('sage'), label: 'Sage badge' },
  { id: 'mono:clay', kind: 'mono', tint: tintById('clay'), label: 'Clay badge' },
  { id: 'mono:sky', kind: 'mono', tint: tintById('sky'), label: 'Sky badge' },
  { id: 'mono:night', kind: 'mono', tint: tintById('night'), label: 'Night badge' },
  { id: 'mark:moss', kind: 'mark', tint: tintById('moss'), label: 'Moss arch' },
  { id: 'mark:ember', kind: 'mark', tint: tintById('ember'), label: 'Ember sun' },
  { id: 'mark:dusk', kind: 'mark', tint: tintById('dusk'), label: 'Dusk horizon' },
  { id: 'mark:linen', kind: 'mark', tint: tintById('linen'), label: 'Linen diamond' },
];

/** Center-crops and compresses any chosen image file to a crisp 256×256 JPEG data URL. */
export function cropAvatarFile(file: File): Promise<string | null> {
  return new Promise(resolve => {
    if (!file || !/^image\//.test(file.type)) return resolve(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const S = 256, c = document.createElement('canvas');
        c.width = S; c.height = S;
        const ctx = c.getContext('2d');
        if (!ctx) { URL.revokeObjectURL(url); return resolve(null); }
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, S, S);
        let data = c.toDataURL('image/jpeg', 0.84);
        if (data.length > 135_000) data = c.toDataURL('image/jpeg', 0.65);
        URL.revokeObjectURL(url);
        resolve(validProfilePicture(data) ? data : null);
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

function initialOf(name?: string, handle?: string): string {
  const src = (name || handle || '').trim().replace(/^@/, '');
  if (!src) return '';
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src[0].toUpperCase();
}

function MonoAvatar({ tint, initial, size, label }: { tint: Tint; initial: string; size: number; label: string }) {
  return (
    <svg className="avatar avatar-mono" width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label}>
      <rect width="120" height="120" fill={tint.bg} />
      {initial ? (
        <text x="60" y="62" textAnchor="middle" dominantBaseline="central" fill={tint.body}
          fontFamily="var(--display)" fontWeight="500" fontSize={initial.length > 1 ? '44' : '54'} letterSpacing="-0.04em">
          {initial}
        </text>
      ) : (
        <g fill={tint.body}>
          <circle cx="60" cy="45" r="17" />
          <path d="M28 102c3-20 16-30 32-30s29 10 32 30Z" />
        </g>
      )}
    </svg>
  );
}

function GeometricAvatar({ id, tint, size, label }: { id: string; tint: Tint; size: number; label: string }) {
  return (
    <svg className="avatar avatar-mark" width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label}>
      <rect width="120" height="120" fill={tint.bg} />
      {id === 'moss' && <path d="M34 94V58a26 26 0 0 1 52 0v36H70V58a10 10 0 0 0-20 0v36Z" fill={tint.body} />}
      {id === 'ember' && <><circle cx="60" cy="60" r="24" fill={tint.body} /><circle cx="60" cy="60" r="9" fill={tint.bg} /></>}
      {id === 'dusk' && <><path d="M26 70a34 34 0 0 1 68 0Z" fill={tint.body} /><rect x="26" y="78" width="68" height="10" rx="5" fill={tint.body} /></>}
      {id !== 'moss' && id !== 'ember' && id !== 'dusk' && <path d="M60 24 94 60 60 96 26 60Z" fill={tint.body} />}
    </svg>
  );
}

/**
 * Someone's avatar: an uploaded picture if chosen, a curated monogram or minimal geometric studio mark, or a calm
 * monogram/person badge derived from their handle's tint. The Ghast ghost is kept strictly for the app & Library.
 */
export function Avatar({ handle, kept = 0, size = 96, picture, preset, name }: {
  handle: string; kept?: number; size?: number; picture?: string; preset?: string; name?: string;
}) {
  const label = name ? `${name}’s picture` : handle ? `@${handle}’s picture` : 'Your picture';
  const a = useMemo(() => avatarOf(handle, kept), [handle, kept]);
  if (picture && validProfilePicture(picture)) {
    return <img className="avatar avatar-photo" src={picture} width={size} height={size} alt={label} draggable={false} />;
  }
  if (preset?.startsWith('mono:')) {
    return <MonoAvatar tint={tintById(preset.slice(5))} initial={initialOf(name, handle)} size={size} label={label} />;
  }
  if (preset?.startsWith('mark:')) {
    const id = preset.slice(5);
    return <GeometricAvatar id={id} tint={tintById(id)} size={size} label={label} />;
  }
  const tint = String(handle ?? '').trim() ? a.tint : tintById('sage');
  return <MonoAvatar tint={tint} initial={initialOf(name, handle)} size={size} label={label} />;
}

/** Compact or full avatar chooser: upload a photo, set a local display name, or pick a curated badge/mark. */
export function AvatarPicker({ handle, name, picture, preset, compact, onChange }: {
  handle: string; name?: string; picture?: string; preset?: string; compact?: boolean;
  onChange: (patch: { name?: string; picture?: string; avatarPreset?: string }) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const pickFile = async (f?: File) => {
    if (!f) return;
    const data = await cropAvatarFile(f);
    if (data) onChange({ picture: data });
  };
  const activePreset = picture ? '' : (preset || (handle ? '' : 'mono:sage'));
  return (
    <div className={`av-picker ${compact ? 'compact' : ''}`} role="group" aria-label="Choose your picture">
      <div className="av-top">
        <button type="button" className="av-preview" onClick={() => fileRef.current?.click()} title="Upload a photo" aria-label="Upload a photo">
          <Avatar handle={handle} kept={0} size={compact ? 44 : 68} picture={picture} preset={preset} name={name} />
        </button>
        <div className="av-fields">
          <input className="av-name" type="text" maxLength={80} placeholder="Your name (optional)" aria-label="Your name"
            value={name ?? ''} onChange={e => onChange({ name: e.target.value })} />
          <div className="av-btns">
            <button type="button" className="av-btn" onClick={() => fileRef.current?.click()}>{picture ? 'Replace photo' : 'Upload photo'}</button>
            {picture && <button type="button" className="av-btn quiet" onClick={() => onChange({ picture: '' })}>Remove</button>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>
      <div className="av-presets" role="group" aria-label="Avatar styles">
        {AVATAR_PRESETS.map(p => (
          <button key={p.id} type="button" className={`av-opt ${activePreset === p.id ? 'on' : ''}`}
            aria-label={p.label} aria-pressed={activePreset === p.id} title={p.label}
            onClick={() => onChange({ picture: '', avatarPreset: p.id })}>
            <Avatar handle="" kept={0} size={compact ? 26 : 32} preset={p.id} name={name || handle} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** A keepsake's small drawn object: ink hairlines and one touch of the highlighter. */
export const KeepsakeArt = ({ kind, size = 44 }: { kind: KeepsakeKind; size?: number }) => (
  <svg className="keepsake-art" width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {(KEEPSAKE_ART[kind] ?? []).map((s, i) => <path key={i} d={s.d} className={s.as === 'mark' ? 'mk' : undefined} />)}
  </svg>
);
