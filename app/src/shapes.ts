// Turns a rough stroke into a clean line, arrow, ellipse or rectangle. Plain geometry, no model.
import type {Point} from './gestures.ts';

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const length = (p: Point[]) => p.reduce((s, q, i) => s + (i ? dist(p[i - 1], q) : 0), 0);

// distance from p to the segment ab
function off(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return dist(p, {x: a.x + t * dx, y: a.y + t * dy});
}

const straight = (p: Point[], tolerance: number) =>
  p.every(q => off(q, p[0], p[p.length - 1]) <= dist(p[0], p[p.length - 1]) * tolerance);

function resample(p: Point[], n = 64): Point[] {
  const step = length(p) / (n - 1), out = [p[0]];
  let prev = p[0], left = step;
  for (let i = 1; i < p.length; i++) {
    let d = dist(prev, p[i]);
    while (d >= left && out.length < n) {
      prev = {x: prev.x + (p[i].x - prev.x) * left / d, y: prev.y + (p[i].y - prev.y) * left / d};
      out.push(prev);
      d -= left;
      left = step;
    }
    left -= d;
    prev = p[i];
  }
  if (out.length < n) out.push(p[p.length - 1]);
  return out;
}

export type Shape = {kind: 'line' | 'arrow' | 'ellipse' | 'rect'; paths: Point[][]};

export function recognize(raw: Point[]): Shape | null {
  if (raw.length < 8) return null;
  const len = length(raw);
  if (len < 80) return null;
  const p = resample(raw), a = p[0], b = p[p.length - 1];
  const xs = p.map(q => q.x), ys = p.map(q => q.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);

  if (dist(a, b) < len * 0.18) {
    const w = x1 - x0, h = y1 - y0;
    if (w < 30 || h < 30) return null;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, size = Math.min(w, h);
    const mean = (f: (q: Point) => number) => p.reduce((s, q) => s + f(q), 0) / p.length;
    const rect = mean(q => Math.min(q.x - x0, x1 - q.x, q.y - y0, y1 - q.y)) / size;
    const round = mean(q => Math.abs(Math.hypot((q.x - cx) / (w / 2), (q.y - cy) / (h / 2)) - 1)) / 2;
    if (Math.min(rect, round) > 0.07) return null;
    if (rect < round) return {kind: 'rect', paths: [[{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}, {x: x0, y: y0}]]};
    return {kind: 'ellipse', paths: [Array.from({length: 73}, (_, i) => ({x: cx + Math.cos(i / 72 * Math.PI * 2) * w / 2, y: cy + Math.sin(i / 72 * Math.PI * 2) * h / 2}))]};
  }

  if (straight(p, 0.09)) return {kind: 'line', paths: [[a, b]]};

  // arrow in one stroke: a straight shaft to the tip, then a short head drawn back from it
  let tip = 0;
  p.forEach((q, i) => { if (dist(a, q) > dist(a, p[tip])) tip = i; });
  const shaft = dist(a, p[tip]), head = p.slice(tip);
  if (tip > p.length * 0.4 && straight(p.slice(0, tip + 1), 0.1) && head.length > 4
      && head.every(q => dist(q, p[tip]) < shaft * 0.45) && length(head) > shaft * 0.18) {
    const angle = Math.atan2(p[tip].y - a.y, p[tip].x - a.x), size = Math.min(shaft * 0.22, 60);
    const wing = (turn: number) => ({x: p[tip].x - Math.cos(angle + turn) * size, y: p[tip].y - Math.sin(angle + turn) * size});
    return {kind: 'arrow', paths: [[a, p[tip]], [wing(0.5), p[tip], wing(-0.5)]]};
  }
  return null;
}
