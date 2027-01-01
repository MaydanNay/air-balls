import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify, debouncer, ema, type Point} from '../src/gestures.ts';
import {recognize} from '../src/shapes.ts';

// an upright hand: wrist at the bottom, each finger either stretched or folded into the palm
function hand(up: boolean[], thumb = false): Point[] {
  const p: Point[] = Array.from({length: 21}, () => ({x: 0, y: 0}));
  p[0] = {x: 100, y: 300};
  [5, 9, 13, 17].forEach((mcp, i) => {
    const x = 60 + i * 28;
    p[mcp] = {x, y: 200}; p[mcp + 1] = {x, y: 160};
    p[mcp + 2] = {x, y: up[i] ? 130 : 185}; p[mcp + 3] = {x, y: up[i] ? 95 : 215};
  });
  const t = thumb ? [[80, 270], [50, 240], [25, 215], [0, 190]] : [[80, 270], [65, 245], [70, 235], [85, 230]];
  t.forEach(([x, y], i) => { p[1 + i] = {x, y}; });
  return p;
}
const turn = (p: Point[], a: number) => p.map(q => ({x: q.x * Math.cos(a) - q.y * Math.sin(a), y: q.x * Math.sin(a) + q.y * Math.cos(a)}));

test('gestures, also with a rotated hand', () => {
  const cases = [[[true, false, false, false], false, 'DRAW'], [[true, true, false, false], false, 'SELECT'], [[true, true, true, false], false, 'ERASE'],
    [[false, false, false, false], false, 'IDLE'], [[true, true, true, true], true, 'CLEAR'], [[true, true, true, true], false, 'IDLE']] as const;
  for (const [up, thumb, mode] of cases) for (const a of [0, 1, -2]) assert.equal(classify(turn(hand([...up], thumb), a)), mode, `${mode} at ${a}`);
});

test('pinch erases', () => {
  const p = hand([true, false, false, false]);
  p[4] = {x: p[8].x + 5, y: p[8].y + 5};
  assert.equal(classify(p), 'ERASE');
});

test('a mode needs to hold before it takes over', () => {
  const d = debouncer(170);
  assert.equal(d.update('DRAW', 0), 'IDLE');
  assert.equal(d.update('DRAW', 180), 'DRAW');
  assert.equal(d.update('SELECT', 200), 'DRAW');
  assert.equal(d.update('DRAW', 230), 'DRAW');
  assert.deepEqual(ema({x: 0, y: 0}, {x: 10, y: 20}, 0.5), {x: 5, y: 10});
});

const wobble = (i: number) => Math.sin(i * 2.7) * 3;
const along = (a: Point, b: Point, n = 30) => Array.from({length: n}, (_, i) => ({x: a.x + (b.x - a.x) * i / (n - 1) + wobble(i), y: a.y + (b.y - a.y) * i / (n - 1) + wobble(i + 1)}));

test('rough shapes are recognised', () => {
  assert.equal(recognize(along({x: 0, y: 0}, {x: 300, y: 80}))?.kind, 'line');
  assert.equal(recognize(Array.from({length: 60}, (_, i) => ({x: 200 + Math.cos(i / 59 * 6.28) * 120 + wobble(i), y: 200 + Math.sin(i / 59 * 6.28) * 80 + wobble(i + 2)})))?.kind, 'ellipse');
  const c = [{x: 0, y: 0}, {x: 240, y: 0}, {x: 240, y: 150}, {x: 0, y: 150}, {x: 0, y: 0}];
  assert.equal(recognize(c.slice(1).flatMap((b, i) => along(c[i], b, 20)))?.kind, 'rect');
  assert.equal(recognize([...along({x: 0, y: 100}, {x: 300, y: 100}), ...along({x: 300, y: 100}, {x: 250, y: 60}, 10), ...along({x: 250, y: 60}, {x: 300, y: 100}, 10), ...along({x: 300, y: 100}, {x: 250, y: 140}, 10)])?.kind, 'arrow');
  assert.equal(recognize(Array.from({length: 60}, (_, i) => ({x: i * 6, y: Math.sin(i / 5) * 60}))), null);
});
