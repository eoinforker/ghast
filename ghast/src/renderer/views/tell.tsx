import { useMemo, useState } from 'react';
import { LensID, sourceOf } from '../../core/story';
import { Entry, KIND_LABEL, byTime, displayTitle, isVideoFile } from '../../core/types';
import { call, fmtDay, media, onWeb } from '../api';
import { Empty, Icon, I, press } from '../parts';

type ExportFormat = 'md' | 'json' | 'txt' | 'ai';

const FORMATS: { id: ExportFormat; label: string; ext: string; mime: string }[] = [
  { id: 'md', label: 'Markdown', ext: 'md', mime: 'text/markdown;charset=utf-8' },
  { id: 'json', label: 'JSON', ext: 'json', mime: 'application/json;charset=utf-8' },
  { id: 'txt', label: 'Plain text', ext: 'txt', mime: 'text/plain;charset=utf-8' },
  { id: 'ai', label: 'Context for AI', ext: 'md', mime: 'text/markdown;charset=utf-8' },
];

const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim();
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'collection';
const fmtBytes = (n: number) => n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;

function toMarkdown(project: string, list: Entry[]): string {
  const lines: string[] = [`# ${project}`, '', `${list.length} ${list.length === 1 ? 'item' : 'items'}`, ''];
  for (const e of list) {
    const src = sourceOf(e);
    lines.push(`## ${displayTitle(e)}`);
    const meta = [KIND_LABEL[e.kind], fmtDay(e.createdAt), src?.label].filter(Boolean).join(' · ');
    lines.push(`_${meta}_`, '');
    if (e.imageFile) lines.push(`![${displayTitle(e).replace(/[\[\]]/g, '')}](${e.imageFile})`, '');
    if (e.mediaFile && isVideoFile(e.mediaFile)) lines.push(`[Video](${e.mediaFile})`, '');
    if (e.body.trim() && e.body.trim() !== displayTitle(e)) {
      lines.push(e.kind === 'text' ? e.body.trim().split('\n').map(l => `> ${l}`).join('\n') : e.body.trim(), '');
    }
    if (e.rationale.trim()) lines.push(e.rationale.trim(), '');
    if (e.alternatives.trim()) lines.push(`Also considered: ${oneLine(e.alternatives)}`, '');
    if (src?.href) lines.push(`Source: ${src.href}`, '');
  }
  return lines.join('\n').trimEnd() + '\n';
}

function toJSON(project: string, list: Entry[]): string {
  const items = list.map(e => {
    const src = sourceOf(e);
    const out: Record<string, unknown> = {
      id: e.id,
      title: displayTitle(e),
      kind: e.kind,
      createdAt: e.createdAt,
    };
    if (e.rationale.trim()) out.note = e.rationale.trim();
    if (e.body.trim() && e.body.trim() !== displayTitle(e)) out.body = e.body.trim();
    if (src?.href) out.url = src.href;
    if (e.imageFile) out.image = e.imageFile;
    if (e.mediaFile && isVideoFile(e.mediaFile)) out.media = e.mediaFile;
    if (e.tags?.length) out.tags = e.tags;
    if (e.status) out.status = e.status;
    if (e.alternatives.trim()) out.alternatives = e.alternatives.trim();
    return out;
  });
  return JSON.stringify({ collection: project, count: items.length, items }, null, 2) + '\n';
}

function toPlainText(project: string, list: Entry[]): string {
  const lines: string[] = [`${project} (${list.length} ${list.length === 1 ? 'item' : 'items'})`, ''];
  list.forEach((e, i) => {
    const src = sourceOf(e);
    lines.push(`${i + 1}. ${displayTitle(e)} (${KIND_LABEL[e.kind]}, ${fmtDay(e.createdAt)})`);
    if (e.body.trim() && e.body.trim() !== displayTitle(e)) lines.push(`   ${oneLine(e.body)}`);
    if (e.rationale.trim()) lines.push(`   Note: ${oneLine(e.rationale)}`);
    if (src?.href) lines.push(`   Link: ${src.href}`);
    lines.push('');
  });
  return lines.join('\n').trimEnd() + '\n';
}

function toAIContext(project: string, list: Entry[]): string {
  const shareable = list.filter(e => !e.neverShare);
  const decisions = shareable.filter(e => e.kind === 'decision' || e.pivot || e.status === 'chosen');
  const dropped = shareable.filter(e => e.verdict === 'deadEnd' || e.status === 'dropped');
  const lines: string[] = [
    `# Context: ${project}`,
    '',
    `${shareable.length} ${shareable.length === 1 ? 'item' : 'items'} exported from Ghast. Use the titles, notes, and links below as reference context.`,
    '',
  ];
  if (decisions.length) {
    lines.push('## Key choices', '');
    for (const e of decisions) {
      lines.push(`- ${displayTitle(e)}${e.rationale.trim() ? ` — ${oneLine(e.rationale)}` : ''}`);
    }
    lines.push('');
  }
  lines.push('## Items', '');
  shareable.forEach((e, i) => {
    const src = sourceOf(e);
    lines.push(`${i + 1}. ${displayTitle(e)} [${KIND_LABEL[e.kind].toLowerCase()}, ${fmtDay(e.createdAt)}]`);
    if (e.rationale.trim()) lines.push(`   Note: ${oneLine(e.rationale)}`);
    if (e.body.trim() && e.body.trim() !== displayTitle(e)) lines.push(`   Text: ${oneLine(e.body).slice(0, 500)}`);
    if (src?.href) lines.push(`   Source: ${src.href}`);
    if (e.imageFile) lines.push(`   Image: ${e.imageFile}`);
    if (e.alternatives.trim()) lines.push(`   Also considered: ${oneLine(e.alternatives)}`);
  });
  if (dropped.length) {
    lines.push('', '## Dropped', '');
    for (const e of dropped) {
      lines.push(`- ${displayTitle(e)}${e.rationale.trim() ? ` — ${oneLine(e.rationale)}` : ''}`);
    }
  }
  return lines.join('\n').trimEnd() + '\n';
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Export studio for a collection: Markdown, JSON, Plain text, and Context for AI.
 * Clean live preview, 1-tap Copy & Download, and optional item browser without nagging.
 */
export function Tell({ project, entries, onOpen, toast, lens, setLens }: { project: string; entries: Entry[]; onOpen: (id: string) => void; toast: (t: string) => void; lens: LensID; setLens: (l: LensID) => void }) {
  const [format, setFormat] = useState<ExportFormat>(() => lens === 'agent' ? 'ai' : 'md');
  const [view, setView] = useState<'preview' | 'items'>('preview');
  const [busy, setBusy] = useState(false);
  const [mcp, setMcp] = useState<{ json: string; claudeCode: string } | null>(null);

  const list = useMemo(() => entries.filter(e => e.project === project).sort(byTime), [entries, project]);

  const output = useMemo(() => {
    if (format === 'json') return toJSON(project, list);
    if (format === 'txt') return toPlainText(project, list);
    if (format === 'ai') return toAIContext(project, list);
    return toMarkdown(project, list);
  }, [format, project, list]);

  const fmt = FORMATS.find(f => f.id === format)!;
  const filename = `${slugify(project)}${format === 'ai' ? '-context' : ''}.${fmt.ext}`;
  const lineCount = useMemo(() => output.split('\n').length - 1, [output]);
  const byteSize = useMemo(() => new Blob([output]).size, [output]);

  if (!list.length) {
    return <Empty title="Nothing to export yet"><p className="quiet">Add items to {project} to export as Markdown, JSON, plain text, or AI context.</p></Empty>;
  }

  const pickFormat = (next: ExportFormat) => {
    setFormat(next);
    if (next === 'ai' && lens !== 'agent') setLens('agent');
    else if (next !== 'ai' && lens === 'agent') setLens('decisions');
  };

  const copyOut = async () => {
    await call('copy', output);
    toast(`Copied ${fmt.label}`);
  };

  const downloadOut = () => {
    downloadFile(filename, output, fmt.mime);
    toast(`Downloaded ${filename}`);
  };

  const handoff = async (agent: string) => {
    setBusy(true);
    const r = await call('handoff', project, { agent });
    setBusy(false);
    toast(`${r.files} files exported · prompt copied`);
  };

  return (
    <div className="exp">
      <header className="exp-head">
        <div className="exp-title">
          <h2>Export</h2>
          <p className="exp-meta">{project} · {list.length} {list.length === 1 ? 'item' : 'items'}</p>
        </div>
        <div className="exp-acts">
          <button className="btn primary" disabled={busy} onClick={copyOut}><Icon d={I.copy} size={13} />Copy</button>
          <button className="btn" disabled={busy} onClick={downloadOut}><Icon d={I.arena} size={13} />Download</button>
          {!onWeb && format === 'ai' && <button className="btn quiet" disabled={busy} onClick={() => handoff('folder')}><Icon d={I.folder} size={13} />Folder</button>}
        </div>
      </header>

      <div className="exp-bar">
        <div className="seg" role="tablist" aria-label="Export format">
          {FORMATS.map(f => (
            <button key={f.id} role="tab" aria-selected={format === f.id} className={format === f.id ? 'on' : ''} onClick={() => pickFormat(f.id)}>{f.label}</button>
          ))}
        </div>
        <div className="seg exp-view" role="tablist" aria-label="Export view">
          <button role="tab" aria-selected={view === 'preview'} className={view === 'preview' ? 'on' : ''} onClick={() => setView('preview')}>Preview</button>
          <button role="tab" aria-selected={view === 'items'} className={view === 'items' ? 'on' : ''} onClick={() => setView('items')}>Items</button>
        </div>
      </div>

      {view === 'preview' ? (
        <div className="exp-sheet mem-preview">
          <div className="exp-sheet-bar">
            <span className="exp-file">{filename}</span>
            <span className="exp-stats">{lineCount} lines · {fmtBytes(byteSize)}</span>
          </div>
          <pre className="exp-code">{output}</pre>
        </div>
      ) : (
        <div className="exp-grid">
          {list.map(e => {
            const src = sourceOf(e);
            return (
              <figure key={e.id} className="exp-card" {...press(() => onOpen(e.id), displayTitle(e))}>
                {e.imageFile
                  ? <img src={media(e.imageFile)} loading="lazy" alt="" />
                  : <div className="exp-words">{(e.kind === 'text' ? `“${e.body}”` : e.body || e.prompt || displayTitle(e)).slice(0, 220)}</div>}
                <figcaption>
                  <b>{displayTitle(e)}</b>
                  <span className="m">{KIND_LABEL[e.kind]} · {fmtDay(e.createdAt)}{src ? ` · ${src.label}` : ''}</span>
                  {e.rationale.trim() && <em>{e.rationale.trim()}</em>}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}

      {format === 'ai' && !onWeb && (
        <details className="sh-more exp-mcp">
          <summary>MCP server setup</summary>
          <div className="agent-box">
            <p>Connect Claude Code, Cursor, or Codex directly to this library via MCP.</p>
            {!mcp ? <button className="btn" onClick={async () => setMcp(await call('mcpConfig'))}>Show config</button> : <>
              <label>Claude Code</label>
              <pre {...press(() => { call('copy', mcp.claudeCode); toast('Command copied'); }, 'Copy command')}>{mcp.claudeCode}</pre>
              <label>Cursor, Codex &amp; others (mcp.json)</label>
              <pre {...press(() => { call('copy', mcp.json); toast('Config copied'); }, 'Copy config')}>{mcp.json}</pre>
            </>}
          </div>
        </details>
      )}
    </div>
  );
}
