// Brand blocks, WCAG contrast, typed hex & font suggestion extraction,
// and W3C Design Tokens (JSON + CSS variables) export.
// Pure, local-first, zero external dependencies.

import { validHex, parseHex } from './cover';
import type { Cite } from './memory';
import type { Entry } from './types';
import { displayTitle } from './types';

export type BrandColourRole = 'primary' | 'secondary' | 'accent' | 'surface' | 'ink' | 'muted';
export const COLOUR_ROLES: readonly [BrandColourRole, string][] = [
  ['primary', 'Primary'],
  ['secondary', 'Secondary'],
  ['accent', 'Accent'],
  ['surface', 'Surface'],
  ['ink', 'Ink'],
  ['muted', 'Muted'],
];

export interface BrandColour {
  id: string;
  name: string;
  hex: string;
  role: BrandColourRole;
  note?: string;
  citeId?: string;
}

export interface BrandTypeRole {
  id: string;
  role: string; // e.g. Display, Heading, Body, Caption, Mono
  family: string;
  weight?: string;
  size?: string;
  lineHeight?: string;
  sample?: string;
  citeId?: string;
}

export interface BrandVoice {
  summary?: string;
  traits?: string[];
  dos?: string[];
  donts?: string[];
}

export interface BrandPair {
  id: string;
  title: string;
  doId?: string;
  doNote: string;
  dontId?: string;
  dontNote: string;
}

export interface BrandLogo {
  id: string;
  label: string;
  entryId?: string;
  clearSpace: string;
  minSize?: string;
  bg?: 'light' | 'dark' | 'any';
  note?: string;
}

export type BrandApproval = 'draft' | 'review' | 'approved';
export const BRAND_APPROVALS: readonly [BrandApproval, string][] = [
  ['draft', 'Draft'],
  ['review', 'In review'],
  ['approved', 'Approved'],
];

export interface BrandSpec {
  client?: string;
  version?: string;
  approval?: BrandApproval;
  updatedAt?: string;
  colours?: BrandColour[];
  typeScale?: BrandTypeRole[];
  voice?: BrandVoice;
  pairs?: BrandPair[];
  logos?: BrandLogo[];
}

// MARK: WCAG 2.1 Contrast

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  if (!validHex(hexA) || !validHex(hexB)) return 1;
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export type WcagGrade = 'AAA' | 'AA' | 'AA Large' | 'Fail';

export function wcagGrade(ratio: number): WcagGrade {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA Large';
  return 'Fail';
}

/** Evaluates contrast against white paper (#ffffff) and dark ink (#121212), reporting the stronger pairing. */
export function contrastReport(hex: string): { onWhite: number; onDark: number; bestBg: '#ffffff' | '#121212'; bestRatio: number; grade: WcagGrade } {
  const onWhite = contrastRatio(hex, '#ffffff');
  const onDark = contrastRatio(hex, '#121212');
  const bestBg = onWhite >= onDark ? '#ffffff' : '#121212';
  const bestRatio = Math.max(onWhite, onDark);
  return { onWhite, onDark, bestBg, bestRatio, grade: wcagGrade(bestRatio) };
}

// MARK: Typed Hex & Font Suggestions (never from Dropped items)

const HEX_IN_TEXT = /#([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
const EXPLICIT_FONT = /\b(?:font|typeface|heading|body|display|serif|sans|mono)\s*(?::|is|uses?|using|in)\s+([A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*){0,2})/g;
const SET_IN_FONT = /\b(?:set\s+in|paired\s+with|switched\s+to|chosen\s+font)\s+([A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*){0,2})/g;
const KNOWN_FONTS = [
  'Inter', 'Helvetica Neue', 'Helvetica', 'Arial', 'Geist Mono', 'Geist', 'Newsreader', 'SF Pro',
  'Roboto', 'IBM Plex Sans', 'IBM Plex Serif', 'IBM Plex Mono', 'IBM Plex', 'Söhne', 'GT America',
  'Graphik', 'Futura', 'EB Garamond', 'Garamond', 'Times New Roman', 'Georgia', 'Playfair Display',
  'Playfair', 'Instrument Serif', 'Instrument Sans', 'Space Grotesk', 'DM Sans', 'DM Mono', 'DM Serif',
  'JetBrains Mono', 'Fira Code', 'Fira Sans', 'Manrope', 'Satoshi', 'Neue Haas Grotesk', 'Akzidenz-Grotesk',
  'Univers', 'Gill Sans', 'Avenir', 'Proxima Nova', 'Lora', 'Merriweather', 'Source Serif', 'Source Sans',
  'Work Sans', 'Poppins', 'Montserrat', 'Caslon', 'Bodoni', 'Baskerville', 'Didot', 'Clarendon', 'Recoleta',
  'Canela', 'Tiempos', 'Signifier', 'ABC Diatype', 'ABC Favorit', 'ABC Gramercy', 'Suisse', 'Neue Montreal',
  'Mona Sans', 'Plus Jakarta Sans', 'Fraunces', 'Bricolage Grotesque', 'Syne', 'Cabinet Grotesk', 'General Sans',
  'Clash Display', 'PP Neue Montreal', 'PP Editorial New', 'Founders Grotesk', 'Untitled Sans', 'Soehne',
];
const NOT_A_FONT = new Set(['The', 'This', 'That', 'With', 'From', 'Here', 'Very', 'More', 'Less', 'Only', 'Never', 'Always', 'Color', 'Colour', 'Light', 'Dark', 'White', 'Black', 'Paper', 'Brand', 'Style', 'Weight', 'Size', 'Scale', 'Bold', 'Regular', 'Medium', 'Italic']);

export function normalizeHex(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return null;
}

export interface HexSuggestion { hex: string; cite: Cite; context: string }
export interface FontSuggestion { family: string; cite: Cite; context: string }

/**
 * Extracts typed hex codes and font names from non-dropped entries so a designer can
 * confirm them into structured Brand blocks with one click.
 */
export function extractBrandSuggestions(entries: Entry[], brand?: BrandSpec, isDropped?: (e: Entry) => boolean): { hexes: HexSuggestion[]; fonts: FontSuggestion[] } {
  const existingHex = new Set((brand?.colours ?? []).map(c => c.hex.toLowerCase()));
  const existingFont = new Set((brand?.typeScale ?? []).map(t => t.family.toLowerCase()));
  const hexes = new Map<string, HexSuggestion>();
  const fonts = new Map<string, FontSuggestion>();

  for (const e of entries) {
    if (e.neverShare || e.status === 'dropped' || isDropped?.(e)) continue;
    const text = [e.rationale, e.kind === 'note' || e.kind === 'decision' ? e.body : '', e.title].filter(Boolean).join('\n');
    if (!text.trim()) continue;
    const cite: Cite = { id: e.id, at: e.createdAt.slice(0, 10), project: e.project, title: displayTitle(e), words: (e.rationale || e.body || '').trim().slice(0, 160) };

    const clauseAround = (idx: number, len: number) => {
      const sep = /[,.;!\n]/;
      let start = idx;
      while (start > 0 && idx - start < 40 && !sep.test(text[start - 1])) start--;
      let end = idx + len;
      while (end < text.length && end - (idx + len) < 40 && !sep.test(text[end])) end++;
      return text.slice(start, end);
    };

    for (const m of text.matchAll(HEX_IN_TEXT)) {
      const hex = normalizeHex(m[0]);
      if (!hex || existingHex.has(hex) || hexes.has(hex)) continue;
      // Skip if the local clause explicitly drops this colour
      const clause = clauseAround(m.index ?? 0, m[0].length);
      if (/\b(drop|dropped|avoid|never|not|reject|too loud|too neon|kill)\b/i.test(clause)) continue;
      hexes.set(hex, { hex, cite, context: clause.replace(/\s+/g, ' ').trim() });
    }

    // Known font families
    for (const fam of KNOWN_FONTS) {
      if (existingFont.has(fam.toLowerCase()) || fonts.has(fam.toLowerCase())) continue;
      const escaped = fam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const re = new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'i');
      const m = re.exec(text);
      if (!m) continue;
      const clause = clauseAround(m.index, fam.length);
      if (/\b(drop|dropped|avoid|never|not right|reject|too cold|hate|wrong|ugly)\b/i.test(clause)) continue;
      fonts.set(fam.toLowerCase(), { family: fam, cite, context: clause.replace(/\s+/g, ' ').trim() });
    }

    // Explicitly typed font names (e.g. "font: Editorial New", "set in Neue Haas")
    for (const re of [EXPLICIT_FONT, SET_IN_FONT]) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const fam = m[1].trim();
        if (!fam || fam.length < 3 || NOT_A_FONT.has(fam.split(' ')[0])) continue;
        if (existingFont.has(fam.toLowerCase()) || fonts.has(fam.toLowerCase())) continue;
        const clause = clauseAround(m.index ?? 0, m[0].length);
        if (/\b(drop|dropped|avoid|never|reject)\b/i.test(clause)) continue;
        fonts.set(fam.toLowerCase(), { family: fam, cite, context: clause.replace(/\s+/g, ' ').trim() });
      }
    }
  }

  return {
    hexes: [...hexes.values()].slice(0, 8),
    fonts: [...fonts.values()].slice(0, 8),
  };
}

// MARK: Sanitizer (local & service)

const s_ = (v: unknown, most: number) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, most) : '';
const id_ = (v: unknown) => { const x = s_(v, 80); return x && /^[\w-]+$/.test(x) ? x : ''; };
const ROLES = new Set<string>(COLOUR_ROLES.map(r => r[0]));
const APPROVALS = new Set<string>(BRAND_APPROVALS.map(a => a[0]));
const BGS = new Set<string>(['light', 'dark', 'any']);

export function cleanBrand(raw: unknown): BrandSpec | undefined {
  const r: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!r) return undefined;
  const out: BrandSpec = {};
  const client = s_(r.client, 120); if (client) out.client = client;
  const version = s_(r.version, 40); if (version) out.version = version;
  if (typeof r.approval === 'string' && APPROVALS.has(r.approval)) out.approval = r.approval as BrandApproval;
  const updatedAt = s_(r.updatedAt, 40); if (updatedAt) out.updatedAt = updatedAt;

  if (Array.isArray(r.colours)) {
    const list: BrandColour[] = r.colours.slice(0, 24).flatMap((c: any, idx: number) => {
      const hex = normalizeHex(String(c?.hex ?? ''));
      const name = s_(c?.name, 60);
      if (!hex || !name) return [];
      const role = ROLES.has(c?.role) ? (c.role as BrandColourRole) : 'primary';
      const note = s_(c?.note, 180), citeId = id_(c?.citeId);
      return [{ id: id_(c?.id) || `col-${idx}`, name, hex, role, ...(note ? { note } : {}), ...(citeId ? { citeId } : {}) }];
    });
    if (list.length) out.colours = list;
  }

  if (Array.isArray(r.typeScale)) {
    const list: BrandTypeRole[] = r.typeScale.slice(0, 12).flatMap((t: any, idx: number) => {
      const role = s_(t?.role, 40), family = s_(t?.family, 80);
      if (!role || !family) return [];
      const weight = s_(t?.weight, 30), size = s_(t?.size, 30), lineHeight = s_(t?.lineHeight, 20), sample = s_(t?.sample, 160), citeId = id_(t?.citeId);
      return [{ id: id_(t?.id) || `type-${idx}`, role, family, ...(weight ? { weight } : {}), ...(size ? { size } : {}), ...(lineHeight ? { lineHeight } : {}), ...(sample ? { sample } : {}), ...(citeId ? { citeId } : {}) }];
    });
    if (list.length) out.typeScale = list;
  }

  if (r.voice && typeof r.voice === 'object') {
    const summary = s_(r.voice.summary, 500);
    const traits = Array.isArray(r.voice.traits) ? r.voice.traits.map((x: unknown) => s_(x, 40)).filter(Boolean).slice(0, 10) : [];
    const dos = Array.isArray(r.voice.dos) ? r.voice.dos.map((x: unknown) => s_(x, 200)).filter(Boolean).slice(0, 10) : [];
    const donts = Array.isArray(r.voice.donts) ? r.voice.donts.map((x: unknown) => s_(x, 200)).filter(Boolean).slice(0, 10) : [];
    if (summary || traits.length || dos.length || donts.length) {
      out.voice = { ...(summary ? { summary } : {}), ...(traits.length ? { traits } : {}), ...(dos.length ? { dos } : {}), ...(donts.length ? { donts } : {}) };
    }
  }

  if (Array.isArray(r.pairs)) {
    const list: BrandPair[] = r.pairs.slice(0, 16).flatMap((p: any, idx: number) => {
      const title = s_(p?.title, 100), doNote = s_(p?.doNote, 260), dontNote = s_(p?.dontNote, 260);
      if (!doNote && !dontNote) return [];
      const doId = id_(p?.doId), dontId = id_(p?.dontId);
      return [{ id: id_(p?.id) || `pair-${idx}`, title: title || 'Usage rule', ...(doId ? { doId } : {}), doNote, ...(dontId ? { dontId } : {}), dontNote }];
    });
    if (list.length) out.pairs = list;
  }

  if (Array.isArray(r.logos)) {
    const list: BrandLogo[] = r.logos.slice(0, 12).flatMap((l: any, idx: number) => {
      const label = s_(l?.label, 80);
      if (!label) return [];
      const entryId = id_(l?.entryId), clearSpace = s_(l?.clearSpace, 80) || '1× mark height', minSize = s_(l?.minSize, 40), note = s_(l?.note, 200);
      const bg = BGS.has(l?.bg) ? (l.bg as 'light' | 'dark' | 'any') : 'any';
      return [{ id: id_(l?.id) || `logo-${idx}`, label, ...(entryId ? { entryId } : {}), clearSpace, ...(minSize ? { minSize } : {}), bg, ...(note ? { note } : {}) }];
    });
    if (list.length) out.logos = list;
  }

  return Object.keys(out).length ? out : undefined;
}

export const hasBrandContent = (b?: BrandSpec): boolean =>
  !!(b && (b.colours?.length || b.typeScale?.length || b.voice?.summary || b.voice?.traits?.length || b.voice?.dos?.length || b.voice?.donts?.length || b.pairs?.length || b.logos?.length));

// MARK: Design Tokens Export (W3C JSON & CSS Custom Properties)

const tokenKey = (s: string, fallback: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || fallback;

export interface TokenSource {
  scope: string | null;
  about?: string;
  built: string;
  brand?: BrandSpec;
  palette: { hex: string }[];
  type: { name: string; liked: boolean }[];
  principles: { text: string; struck?: boolean }[];
}

export function designTokensJSON(s: TokenSource): string {
  const color: Record<string, unknown> = {};
  if (s.brand?.colours?.length) {
    for (const c of s.brand.colours) {
      const k = tokenKey(c.name, c.role);
      const cr = contrastReport(c.hex);
      color[k] = {
        $value: c.hex,
        $type: 'color',
        $description: `${c.role}${c.note ? ` — ${c.note}` : ''} (${cr.bestRatio}:1 ${cr.grade} on ${cr.bestBg === '#ffffff' ? 'light' : 'dark'})`,
        $extensions: { 'ghast.role': c.role, 'ghast.contrast': { onWhite: cr.onWhite, onDark: cr.onDark, grade: cr.grade } },
      };
    }
  } else {
    s.palette.forEach((p, i) => {
      color[`palette-${i + 1}`] = { $value: p.hex, $type: 'color' };
    });
  }

  const typography: Record<string, unknown> = {};
  if (s.brand?.typeScale?.length) {
    for (const t of s.brand.typeScale) {
      const k = tokenKey(t.role, 'body');
      typography[k] = {
        $type: 'typography',
        $value: {
          fontFamily: t.family,
          ...(t.weight ? { fontWeight: t.weight } : {}),
          ...(t.size ? { fontSize: t.size } : {}),
          ...(t.lineHeight ? { lineHeight: t.lineHeight } : {}),
        },
      };
    }
  } else {
    s.type.filter(t => t.liked).forEach((t, i) => {
      typography[i === 0 ? 'primary' : `type-${i + 1}`] = { $type: 'fontFamily', $value: t.name };
    });
  }

  const out: Record<string, unknown> = {
    $metadata: {
      name: s.scope ?? 'Brand Standards',
      ...(s.brand?.client ? { client: s.brand.client } : {}),
      ...(s.brand?.version ? { version: s.brand.version } : {}),
      ...(s.brand?.approval ? { approval: s.brand.approval } : {}),
      generatedAt: s.built,
      source: 'Ghast',
    },
    color,
    typography,
    ...(s.brand?.voice ? { voice: s.brand.voice } : {}),
    principles: s.principles.filter(p => !p.struck).map(p => p.text),
  };
  return JSON.stringify(out, null, 2) + '\n';
}

export function designTokensCSS(s: TokenSource): string {
  const lines: string[] = [
    `/* ${s.scope ?? 'Brand Standards'}${s.brand?.version ? ` ${s.brand.version}` : ''} — Design Tokens exported from Ghast */`,
    ':root {',
  ];
  if (s.brand?.colours?.length) {
    for (const c of s.brand.colours) {
      const k = tokenKey(c.name, c.role);
      const cr = contrastReport(c.hex);
      lines.push(`  --color-${k}: ${c.hex}; /* ${c.role} · ${cr.bestRatio}:1 ${cr.grade} */`);
    }
  } else {
    s.palette.forEach((p, i) => lines.push(`  --color-palette-${i + 1}: ${p.hex};`));
  }
  if (s.brand?.typeScale?.length) {
    for (const t of s.brand.typeScale) {
      const k = tokenKey(t.role, 'body');
      lines.push(`  --font-${k}: "${t.family.replace(/"/g, '')}", system-ui, sans-serif;`);
      if (t.size) lines.push(`  --text-${k}-size: ${t.size};`);
      if (t.weight) lines.push(`  --text-${k}-weight: ${t.weight};`);
      if (t.lineHeight) lines.push(`  --text-${k}-leading: ${t.lineHeight};`);
    }
  } else {
    s.type.filter(t => t.liked).forEach((t, i) => lines.push(`  --font-${i === 0 ? 'primary' : `type-${i + 1}`}: "${t.name.replace(/"/g, '')}", system-ui, sans-serif;`));
  }
  lines.push('}', '');
  return lines.join('\n');
}
