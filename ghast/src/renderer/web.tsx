import { downloadPage } from './api';

/**
 * In a browser, said in the place of something only Ghast on a computer can do: one plain sentence and the way to
 * get it. Never a button that would do nothing.
 */
export function OnComputer({ children, className }: { children: React.ReactNode; className?: string }) {
  const url = downloadPage();
  return <p className={`on-computer ${className ?? ''}`} role="note">{children} {url ? <a href={url} target="_blank" rel="noopener">Get Ghast for a computer</a> : <span>That is Ghast on a computer.</span>}</p>;
}
