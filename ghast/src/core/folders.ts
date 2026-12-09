// Import a folder: any folder of pictures, films and files. The folder already tells the story, so each folder inside
// it becomes a project named after it (anything deeper goes into that one), and what sits loose at the top goes into a
// project named after the folder itself. Each file keeps its own date. Hidden files and system clutter are left out.
import { validProjectName } from './types';

export interface FolderGroup { project: string; files: number[] }

const CLUTTER = /^(\.|~\$|thumbs\.db$|desktop\.ini$|icon\r?$)/i;

/** A folder name as a project name: one line, trimmed, at most 60 characters; one that can't be a name gets a safe one. */
export function projectNameOf(folder: string): string {
  const n = [...folder.replace(/[\s_]+/g, ' ').trim()].slice(0, 60).join('').trim();
  return validProjectName(n) ? n : `Folder ${n.replace(/^[@#]+/, '')}`.trim().slice(0, 60);
}

/**
 * Groups files by where they sit. `paths` are relative to the folder chosen and start with its name, as a browser's
 * folder picker gives them ("Trip/Rome/a.jpg"); separators may be either slash. Returns each project once, in the
 * order first met, with the indexes of its files.
 */
export function groupFolder(paths: string[]): FolderGroup[] {
  const out = new Map<string, number[]>();
  paths.forEach((raw, i) => {
    const parts = raw.split(/[\\/]+/).filter(Boolean);
    if (parts.length < 2 || parts.some(p => CLUTTER.test(p))) return;
    const project = projectNameOf(parts.length === 2 ? parts[0] : parts[1]);
    if (!out.has(project)) out.set(project, []);
    out.get(project)!.push(i);
  });
  return [...out].map(([project, files]) => ({ project, files }));
}
