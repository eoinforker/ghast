/**
 * Fires when a modifier key is tapped twice on its own: ⌘ ⌘ on a Mac,
 * Ctrl Ctrl on Windows. A tap is a quick press and release with nothing
 * else in between, so ⌘C, ⌘-click or holding the key never count.
 */
export class DoubleTap {
  static maxTapLength = 300;
  static maxGap = 400;

  private pressedAt: number | null = null;
  private pressedKey: number | null = null;
  private interrupted = false;
  private lastTap: number | null = null;

  constructor(private readonly keys: Set<number>, private readonly fire: () => void) {}

  keyDown(code: number, at: number) {
    if (!this.keys.has(code)) return this.interrupt();
    if (this.pressedKey !== null && this.pressedKey !== code) {
      // Both sides held at once isn't a tap.
      this.interrupt(); this.pressedAt = null; this.pressedKey = null;
      return;
    }
    if (this.pressedKey === code) return; // key repeat while held
    this.pressedAt = at; this.pressedKey = code; this.interrupted = false;
  }

  keyUp(code: number, at: number) {
    if (!this.keys.has(code)) return;
    const pressedAt = this.pressedAt;
    const clean = this.pressedKey === code && pressedAt !== null && !this.interrupted && at - pressedAt <= DoubleTap.maxTapLength;
    this.pressedAt = null; this.pressedKey = null;
    if (!clean) { this.lastTap = null; return; }
    if (this.lastTap !== null && at - this.lastTap <= DoubleTap.maxGap) {
      this.lastTap = null;
      this.fire();
    } else {
      this.lastTap = at;
    }
  }

  /** Any other key or a mouse button: not a clean tap. */
  interrupt() { this.interrupted = true; this.lastTap = null; }
}

/** libuiohook key codes. */
export const KEYS = {
  metaLeft: 3675, metaRight: 3676, ctrlLeft: 29, ctrlRight: 3613,
  c: 46, l: 38, shiftLeft: 42, escape: 1,
};

export function gestureKeys(platform: string): Set<number> {
  return platform === 'darwin' ? new Set([KEYS.metaLeft, KEYS.metaRight]) : new Set([KEYS.ctrlLeft, KEYS.ctrlRight]);
}

/**
 * An Electron accelerator as the system writes it: on a Mac the modifiers
 * as symbols in Apple's order (⌃⌥⇧⌘) with nothing between them, elsewhere
 * the words joined with plus signs.
 */
export function accelLabel(accel: string, platform: string): string {
  const parts = accel.split('+').map(p => p.trim()).filter(Boolean), mac = platform === 'darwin';
  const key = parts.filter(p => !MODS[p]).map(p => p.length === 1 ? p.toUpperCase() : p).join(mac ? '' : '+');
  const mods = [...new Set(parts.filter(p => MODS[p]).map(p => MODS[p][mac ? 0 : 1]))];
  if (!mac) return [...['Ctrl', 'Alt', 'Shift', 'Win'].filter(m => mods.includes(m)), key].filter(Boolean).join('+');
  return ['⌃', '⌥', '⇧', '⌘'].filter(m => mods.includes(m)).join('') + key;
}
const MODS: Record<string, [string, string]> = {
  CommandOrControl: ['⌘', 'Ctrl'], CmdOrCtrl: ['⌘', 'Ctrl'], Command: ['⌘', 'Ctrl'], Cmd: ['⌘', 'Ctrl'], Control: ['⌃', 'Ctrl'], Ctrl: ['⌃', 'Ctrl'],
  Shift: ['⇧', 'Shift'], Alt: ['⌥', 'Alt'], Option: ['⌥', 'Alt'], Super: ['⌘', 'Win'], Meta: ['⌘', 'Win'],
};

export function gestureLabel(platform: string): string {
  return platform === 'darwin' ? '⌘ ⌘' : 'Ctrl Ctrl';
}
