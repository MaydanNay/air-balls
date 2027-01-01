export type Point = {x: number; y: number};
export type Mode = 'DRAW' | 'SELECT' | 'ERASE' | 'IDLE' | 'CLEAR';

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// All tests compare distances, so they do not depend on how the hand is rotated.
export function classify(p: Point[]): Mode {
  const palm = dist(p[0], p[9]) || 1;
  const up = (tip: number) => dist(p[tip], p[0]) > dist(p[tip - 2], p[0]) * 1.15;
  const [index, middle, ring, pinky] = [8, 12, 16, 20].map(up);
  const thumb = dist(p[4], p[17]) > dist(p[3], p[17]) * 1.08 && dist(p[4], p[5]) > palm * 0.55;
  // a pinch is not a fist: the index tip stays away from the palm
  if (dist(p[4], p[8]) < palm * 0.3 && dist(p[8], p[0]) > palm * 1.25) return 'ERASE';
  if (index && middle && ring && pinky) return thumb ? 'CLEAR' : 'IDLE';
  if (index && middle && ring) return 'ERASE';
  if (index && middle && !ring && !pinky) return 'SELECT';
  if (index && !middle && !ring && !pinky) return 'DRAW';
  return 'IDLE';
}

// A new mode takes over only after it has held for `delay` ms.
export function debouncer(delay = 170) {
  let mode: Mode = 'IDLE', next: Mode = 'IDLE', since = 0;
  return {
    update(raw: Mode, now: number): Mode {
      if (raw !== next) { next = raw; since = now; }
      if (next !== mode && now - since >= delay) mode = next;
      return mode;
    },
    reset() { mode = next = 'IDLE'; },
  };
}

export const ema = (prev: Point | null, p: Point, alpha = 0.35): Point =>
  prev ? {x: alpha * p.x + (1 - alpha) * prev.x, y: alpha * p.y + (1 - alpha) * prev.y} : p;
