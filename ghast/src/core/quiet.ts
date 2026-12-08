// Staying out of the way: when automatic capture keeps a picture, and
// when (rarely) Ghast asks. The panel's two hardest notes were that
// nobody wants to press save, and that a tool that asks gets told to go
// away. So the default never asks, and asking backs off by itself.

/** Below this change, a picture is the same as the last one. */
export const MIN_CHANGE = 0.015;
/** Without an AI check, a picture needs this much change to be kept. */
export const KEEP_CHANGE = 0.05;

/** A small grey thumbnail of a picture, to compare the next one with. */
export type Fingerprint = Uint8Array;

/** BGRA or RGBA pixels (any size) → a 16×16 grey fingerprint. */
export function fingerprint(pixels: Uint8Array | Buffer, width: number, height: number, grid = 16): Fingerprint {
  const out = new Uint8Array(grid * grid);
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const x0 = Math.floor((gx * width) / grid), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / grid));
      const y0 = Math.floor((gy * height) / grid), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / grid));
      // Sample a few points in the cell; the whole cell would cost more and say the same.
      let sum = 0, n = 0;
      const sx = Math.max(1, Math.floor((x1 - x0) / 4)), sy = Math.max(1, Math.floor((y1 - y0) / 4));
      for (let y = y0; y < y1; y += sy) {
        for (let x = x0; x < x1; x += sx) {
          const i = (y * width + x) * 4;
          sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3; n++;
        }
      }
      out[gy * grid + gx] = n ? Math.round(sum / n) : 0;
    }
  }
  return out;
}

/** How different two fingerprints are, 0 (same) to 1. */
export function difference(a: Fingerprint, b: Fingerprint): number {
  if (a.length !== b.length || !a.length) return 1;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / (a.length * 255);
}

export interface AutoState { lastAttempt: number; last?: Fingerprint }

/** Is it time for an automatic capture? */
export function shouldAttempt(o: { now: number; state: AutoState; intervalMs: number; inWorkApp: boolean; idleSeconds: number; busy: boolean }): boolean {
  if (o.busy || !o.inWorkApp) return false;
  if (o.idleSeconds >= 120) return false; // away from the keyboard
  return o.now - o.state.lastAttempt >= o.intervalMs;
}

export function shouldKeep(change: number): boolean { return change >= KEEP_CHANGE; }

// MARK: Reminders

export interface NudgeState { day: string; shown: number; ignored: number; lastAt?: string }

export const NUDGE_INTERVAL = 10 * 60_000;

/**
 * May Ghast ask "Capture this step?" now. Only in a work app, only in a
 * pause (never mid-stroke), each one let go doubles the wait (10, 20, 40
 * minutes), and there's a small daily limit. Three ignored in a row and
 * it stops for the day: asking again would just be noise.
 */
export function shouldNudge(o: {
  now: number; state: NudgeState; dailyLimit: number; inWorkApp: boolean;
  idleSeconds: number; lastCapture: number; workingSince: number; busy: boolean;
}): boolean {
  if (o.busy || !o.inWorkApp || o.dailyLimit <= 0) return false;
  const state = rollDay(o.state, o.now);
  if (state.shown >= o.dailyLimit) return false;
  if (state.ignored >= 3) return false;
  if (o.idleSeconds < 3 || o.idleSeconds >= 120) return false;
  const lastNudge = state.lastAt ? Date.parse(state.lastAt) : 0;
  const quietSince = Math.max(o.lastCapture, lastNudge, o.workingSince);
  const wait = NUDGE_INTERVAL * Math.pow(2, Math.min(state.ignored, 2));
  return o.now - quietSince >= wait;
}

export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function rollDay(state: NudgeState | undefined, now: number): NudgeState {
  const day = dayKey(now);
  if (!state || state.day !== day) return { day, shown: 0, ignored: 0 };
  return state;
}

export function nudgeShown(state: NudgeState | undefined, now: number): NudgeState {
  const s = rollDay(state, now);
  return { ...s, shown: s.shown + 1, ignored: s.ignored + 1, lastAt: new Date(now).toISOString() };
}

/** A capture since the last nudge: back to the shortest wait. */
export function nudgeAnswered(state: NudgeState | undefined, now: number): NudgeState {
  return { ...rollDay(state, now), ignored: 0, lastAt: state?.lastAt };
}

/** Is the weekly look-back due? Once a week, on its day, after its hour. */
export function reviewDue(o: { now: number; day: number; hour: number; lastReviewAt?: string; enabled: boolean }): boolean {
  if (!o.enabled) return false;
  const d = new Date(o.now);
  if (d.getDay() !== o.day || d.getHours() < o.hour) return false;
  if (!o.lastReviewAt) return true;
  return o.now - Date.parse(o.lastReviewAt) > 20 * 3600_000;
}
