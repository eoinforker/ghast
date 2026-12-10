// Granola meeting-notes import: turns meeting notes pasted or exported from Granola
// (Markdown, plain text, or Granola JSON exports) into Ghast references — keeping
// the meeting note alongside any design decisions, reasons, and dropped options
// discussed in the room. Pure, local-first, no model required.

export interface GranolaItem {
  kind: 'decision' | 'note';
  title: string;
  body: string;
  rationale: string;
  alternatives?: string;
  createdAt?: string;
  tags: string[];
}

const DECISION_HEADING = /^#{1,4}\s*(decisions?|agreements?|what we decided|choices?|next steps?)\b/i;
const DROPPED_HEADING = /^#{1,4}\s*(dropped|rejected|not doing|ruled out|dead ends?|alternatives?)\b/i;
const DECISION_LINE = /^(?:[-*•]\s*)?(?:decided|decision|agreed|going with|chosen|we['’]ll|we will|keep|use)\s*[:–—-]?\s+(.+)/i;
const DROPPED_LINE = /^(?:[-*•]\s*)?(?:dropped|rejected|not doing|ruled out|skipping|instead of|cutting)\s*[:–—-]?\s+(.+)/i;
const DATE_LINE = /^(?:date|when)\s*:\s*(.+)$/i;

function parseDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const ms = Date.parse(raw.trim());
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}

function splitReason(text: string): { main: string; why: string; alt?: string } {
  const clean = text.replace(/\s+/g, ' ').trim();
  const altMatch = clean.match(/\b(?:instead of|rather than|over|not)\s+([^.;]+)(?:[.;]|$)/i);
  const whyMatch = clean.match(/\b(?:because|since|so that|why:|reason:)\s*(.+)$/i);
  const why = whyMatch ? whyMatch[1].trim() : '';
  const main = whyMatch ? clean.slice(0, whyMatch.index).replace(/[,;:\s–—-]+$/, '').trim() : clean;
  return {
    main: main || clean,
    why,
    ...(altMatch ? { alt: altMatch[1].trim() } : {}),
  };
}

/** Parses one Markdown or plain-text Granola meeting note into a summary note plus extracted decisions. */
export function parseGranolaMarkdown(raw: string, fallbackTitle = 'Meeting notes', fallbackDate?: string): GranolaItem[] {
  const text = raw.replace(/\r\n/g, '\n').trim();
  if (!text) return [];
  const lines = text.split('\n');
  let title = fallbackTitle;
  let createdAt = parseDate(fallbackDate);
  let section: 'general' | 'decisions' | 'dropped' = 'general';

  const items: GranolaItem[] = [];
  const bodyLines: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    if (!t) { bodyLines.push(''); continue; }
    const h1 = /^#\s+(.+)$/.exec(t);
    if (h1 && title === fallbackTitle) { title = h1[1].trim().slice(0, 140); continue; }
    const d = DATE_LINE.exec(t);
    if (d && !createdAt) { createdAt = parseDate(d[1]); continue; }
    if (DECISION_HEADING.test(t)) { section = 'decisions'; bodyLines.push(t); continue; }
    if (DROPPED_HEADING.test(t)) { section = 'dropped'; bodyLines.push(t); continue; }
    if (/^#{1,4}\s+/.test(t)) { section = 'general'; bodyLines.push(t); continue; }

    bodyLines.push(line);

    const bullet = /^[-*•]\s+(.+)$/.exec(t);
    if (section === 'decisions' && bullet) {
      const { main, why, alt } = splitReason(bullet[1]);
      if (main.length >= 4) {
        items.push({
          kind: 'decision',
          title: main.slice(0, 160),
          body: `From ${title}`,
          rationale: why || main,
          ...(alt ? { alternatives: alt } : {}),
          ...(createdAt ? { createdAt } : {}),
          tags: ['granola'],
        });
      }
      continue;
    }
    if (section === 'dropped' && bullet) {
      const { main, why } = splitReason(bullet[1]);
      if (main.length >= 4) {
        items.push({
          kind: 'note',
          title: main.slice(0, 160),
          body: `Tried and dropped in ${title}: ${bullet[1].trim()}`,
          rationale: why ? `Dropped: ${why}` : `Dropped: ${main}`,
          ...(createdAt ? { createdAt } : {}),
          tags: ['granola', 'dropped'],
        });
      }
      continue;
    }

    const dm = DECISION_LINE.exec(t);
    if (dm) {
      const { main, why, alt } = splitReason(dm[1]);
      if (main.length >= 4) {
        items.push({
          kind: 'decision',
          title: main.slice(0, 160),
          body: `From ${title}`,
          rationale: why || main,
          ...(alt ? { alternatives: alt } : {}),
          ...(createdAt ? { createdAt } : {}),
          tags: ['granola'],
        });
      }
      continue;
    }

    const rm = DROPPED_LINE.exec(t);
    if (rm) {
      const { main, why } = splitReason(rm[1]);
      if (main.length >= 4) {
        items.push({
          kind: 'note',
          title: main.slice(0, 160),
          body: `From ${title}: ${t.replace(/^[-*•]\s*/, '')}`,
          rationale: why ? `Dropped: ${why}` : `Dropped: ${main}`,
          ...(createdAt ? { createdAt } : {}),
          tags: ['granola', 'dropped'],
        });
      }
    }
  }

  const body = bodyLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const note: GranolaItem = {
    kind: 'note',
    title,
    body: body || text,
    rationale: '',
    ...(createdAt ? { createdAt } : {}),
    tags: ['granola'],
  };
  return [note, ...items];
}

/** Parses Granola JSON export (cache/documents object or array) or Markdown/plain text. */
export function parseGranola(raw: string): GranolaItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const data = JSON.parse(trimmed);
      const docs: any[] = Array.isArray(data)
        ? data
        : data?.documents && typeof data.documents === 'object'
          ? Object.values(data.documents)
          : data?.state?.documents && typeof data.state.documents === 'object'
            ? Object.values(data.state.documents)
            : [data];
      const out: GranolaItem[] = [];
      for (const doc of docs) {
        if (!doc || typeof doc !== 'object') continue;
        const md = typeof doc.notes_markdown === 'string' && doc.notes_markdown.trim()
          ? doc.notes_markdown
          : typeof doc.notes_plain === 'string' && doc.notes_plain.trim()
            ? doc.notes_plain
            : typeof doc.overview === 'string' && doc.overview.trim()
              ? doc.overview
              : typeof doc.content === 'string'
                ? doc.content
                : '';
        if (!md.trim()) continue;
        const t = typeof doc.title === 'string' && doc.title.trim() ? doc.title.trim() : 'Meeting notes';
        const d = typeof doc.created_at === 'string' ? doc.created_at : typeof doc.createdAt === 'string' ? doc.createdAt : undefined;
        out.push(...parseGranolaMarkdown(md, t, d));
      }
      if (out.length) return out;
    } catch { /* fall back to Markdown */ }
  }
  return parseGranolaMarkdown(trimmed);
}
