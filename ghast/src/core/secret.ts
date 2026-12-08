// Secrets in settings.json: the AI key, the Figma token and the service
// session. Each is kept sealed by the system's keychain where there is one
// ("enc:" and base64), and as typed only where there is none. This is the
// rule; src/main/vault.ts hands it Electron's safeStorage.

import type { Settings } from './types';

/** What seals and opens: Electron's safeStorage in the app, a stand-in under test. */
export interface Sealer { available(): boolean; encrypt(plain: string): Uint8Array; decrypt(sealed: Uint8Array): string }

const MARK = 'enc:';
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');

export const isSealed = (v: string | undefined | null): boolean => typeof v === 'string' && v.startsWith(MARK);

/** A value as it is written to disk. Left as it is when it is empty, already sealed, or nothing can seal it. */
export function seal(v: string | undefined, k: Sealer): string | undefined {
  if (!v || isSealed(v)) return v;
  try { if (k.available()) return MARK + b64(k.encrypt(v)); } catch { /* kept as typed */ }
  return v;
}

/** A value as it is used. Null when it was sealed by a keychain that can no longer open it. */
export function open(v: string | undefined | null, k: Sealer): string | null {
  if (!v) return null;
  if (!isSealed(v)) return v;
  try { return k.decrypt(Buffer.from(v.slice(MARK.length), 'base64')); } catch { return null; }
}

/**
 * Seals whatever in the settings is still as typed: values written by an older version, or while there was no
 * keychain. Returns only what changed, or null when there is nothing to write.
 */
export function sealSettings(s: Pick<Settings, 'ai' | 'figmaToken' | 'service'>, k: Sealer): Partial<Settings> | null {
  const patch: Partial<Settings> = {};
  const key = seal(s.ai?.key, k), figma = seal(s.figmaToken, k), token = seal(s.service?.token, k);
  if (key !== s.ai?.key) patch.ai = { ...s.ai, key };
  if (figma !== s.figmaToken) patch.figmaToken = figma;
  if (s.service && token !== s.service.token) patch.service = { ...s.service, token: token! };
  return Object.keys(patch).length ? patch : null;
}
