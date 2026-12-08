import { Entry, newEntry } from './types';

/** The format handed to `git log`: fields split by \x1f, commits by \x1e. */
export const GIT_FORMAT = '%x1e%H%x1f%aI%x1f%an%x1f%s%x1f%b%x1f';

export interface Commit { hash: string; date: string; author: string; subject: string; body: string; stat?: string }

export function parseGitLog(out: string): Commit[] {
  const commits: Commit[] = [];
  for (const chunk of out.split('\x1e')) {
    if (!chunk.trim()) continue;
    const [hash, date, author, subject, body, tail = ''] = chunk.split('\x1f');
    if (!hash || !/^[0-9a-f]{7,40}$/.test(hash.trim())) continue;
    const m = tail.match(/(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?/);
    const stat = m ? `${m[1]} file${m[1] === '1' ? '' : 's'} · +${m[2] ?? 0} −${m[3] ?? 0}` : undefined;
    commits.push({ hash: hash.trim(), date: date.trim(), author: author.trim(), subject: subject.trim(), body: body.trim(), stat });
  }
  return commits;
}

/** Commits become moments nobody had to capture. Ones already in the archive are left out. */
export function commitsToEntries(commits: Commit[], project: string, repo: string, existing: Entry[]): Entry[] {
  const have = new Set(existing.filter(e => e.snapshot).map(e => e.snapshot));
  return commits.filter(c => !have.has(c.hash) && !/^Merge (branch|pull request|remote)/.test(c.subject)).map(c => {
    const e = newEntry('iteration', project, new Date(c.date));
    e.title = c.subject; e.body = c.body; e.snapshot = c.hash; e.snapshotSource = 'repo';
    e.codeRoot = repo; e.diffStat = c.stat; e.origin = 'git'; e.sourceApp = 'Git';
    return e;
  });
}
