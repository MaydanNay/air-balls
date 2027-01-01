import type {Point} from './gestures.ts';

export type Brush = 'plain' | 'neon' | 'sparks';
export type Op =
  | {type: 'stroke'; color: string; width: number; brush: Brush; paths: Point[][]}
  | {type: 'erase'; width: number; paths: Point[][]}
  | {type: 'clear'};

function trace(g: CanvasRenderingContext2D, p: Point[]) {
  g.beginPath();
  g.moveTo(p[0].x, p[0].y);
  if (p.length === 1) g.lineTo(p[0].x + 0.1, p[0].y);
  // curves through the midpoints; sharp two-point paths (snapped shapes) stay straight
  if (p.length > 8) {
    for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2);
    g.lineTo(p[p.length - 1].x, p[p.length - 1].y);
  } else for (const q of p.slice(1)) g.lineTo(q.x, q.y);
  g.stroke();
}

export function drawOp(g: CanvasRenderingContext2D, op: Op) {
  if (op.type === 'clear') { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); return; }
  g.save();
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = op.width;
  if (op.type === 'erase') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; op.paths.forEach(p => trace(g, p)); }
  else {
    g.strokeStyle = op.color;
    if (op.brush === 'neon') { g.shadowColor = op.color; g.shadowBlur = op.width * 2.5; op.paths.forEach(p => trace(g, p)); op.paths.forEach(p => trace(g, p)); g.shadowBlur = 0; g.strokeStyle = '#ffffffd0'; g.lineWidth = op.width * 0.35; op.paths.forEach(p => trace(g, p)); }
    else {
      op.paths.forEach(p => trace(g, p));
      if (op.brush === 'sparks') {
        g.fillStyle = op.color;
        // the same dots on every redraw: their places come from the point coordinates
        for (const path of op.paths) for (const q of path) for (let i = 0; i < 3; i++) {
          const n = Math.sin(q.x * 12.9898 + q.y * 78.233 + i * 37.7) * 43758.5453, r = n - Math.floor(n);
          const angle = r * Math.PI * 2, far = op.width * (1 + ((r * 7) % 1) * 2);
          g.beginPath(); g.arc(q.x + Math.cos(angle) * far, q.y + Math.sin(angle) * far, 1 + (r * 13) % 2, 0, Math.PI * 2); g.fill();
        }
      }
    }
  }
  g.restore();
}
