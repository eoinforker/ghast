import { safeStorage } from 'electron';
import { Sealer, open, seal, sealSettings } from '../core/secret';
import { Archive } from '../core/store';
import { Settings } from '../core/types';

// The keys Ghast holds (the AI key, the Figma token, the service session) are sealed with the system's keychain
// through Electron's safeStorage: Keychain on a Mac, DPAPI on Windows, the desktop's secret store on Linux.

const real: Sealer = {
  available: () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } },
  encrypt: plain => safeStorage.encryptString(plain),
  decrypt: sealed => safeStorage.decryptString(Buffer.from(sealed)),
};
// Under test a machine may have no keychain at all (a bare display in CI). GHAST_VAULT=test stands in for one, so
// sealing on the way to disk, opening where a key is used and sealing old values are all still run for real.
const standIn: Sealer = { available: () => true, encrypt: plain => Buffer.from(plain, 'utf8').reverse(), decrypt: sealed => Buffer.from(sealed).reverse().toString('utf8') };
const keychain: Sealer = process.env.GHAST_TEST && process.env.GHAST_VAULT === 'test' ? standIn : real;

/**
 * Whether a sealed value is protected here: 'keychain' when the system has a store to seal with, 'none' when it
 * has not, and the value is kept as typed. A Linux desktop with no keyring is 'none': Electron will not seal
 * there unless told to use a fixed key, which would only look like protection, so Ghast does not tell it to.
 */
export function keeping(): 'keychain' | 'none' {
  return keychain.available() ? 'keychain' : 'none';
}

export const sealed = (v: string | undefined) => seal(v, keychain);
export const opened = (v: string | undefined | null) => open(v, keychain);

/** The AI settings with the key as the provider needs it. */
export function aiOf(s: Settings): Settings['ai'] { return { ...s.ai, key: opened(s.ai.key) ?? undefined }; }
export function figmaTokenOf(s: Settings): string | undefined { return opened(s.figmaToken) ?? undefined; }

/** Seals what an older version, or a time without a keychain, left as typed. Run once the archive is read. */
export function sealStored(archive: Archive) {
  const patch = sealSettings(archive.settings, keychain);
  if (patch) archive.saveSettings(patch);
}
