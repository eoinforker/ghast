// How the private copy stands, in the few words the me menu shows. Kept apart from sync.ts so a window can use it.

/** What the me menu says. Never a number to feel bad about: only what is happening, in a few words. */
export interface SyncStatus {
  state: 'off' | 'idle' | 'sending' | 'receiving' | 'offline' | 'full' | 'paused';
  sending?: number; receiving?: number;
  /** When it last agreed with the service. */
  at?: string;
  note?: string;
}
export function statusLine(s: SyncStatus | undefined | null): string {
  if (!s || s.state === 'off') return '';
  if (s.state === 'offline') return 'Offline, will catch up';
  if (s.state === 'full') return 'Your account is full. Everything is still here';
  if (s.state === 'paused') return s.note || 'Paused';
  if (s.state === 'sending') return s.sending ? `Sending ${s.sending}` : 'Sending';
  if (s.state === 'receiving') return s.receiving ? `Bringing down ${s.receiving}` : 'Catching up';
  return 'Up to date';
}
