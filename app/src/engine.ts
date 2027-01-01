// Everything that runs per frame lives here, outside React: camera, worker, gestures and both canvases.
import {classify, debouncer, ema, type Mode, type Point} from './gestures.ts';
import {drawOp, type Brush, type Op} from './painting.ts';
import {recognize} from './shapes.ts';

export type Settings = {color: string; width: number; brush: Brush; snap: boolean; white: boolean};
export type Status = {mode: Mode | 'NONE'; fps: number; camera: 'loading' | 'on' | 'off'; error: string; recording: boolean; ops: number};

const CLEAR_HOLD = 1200, DWELL = 550;

export function createEngine(video: HTMLVideoElement, paint: HTMLCanvasElement, overlay: HTMLCanvasElement,
                             settings: () => Settings, report: (s: Partial<Status>) => void) {
  const pg = paint.getContext('2d')!, og = overlay.getContext('2d')!;
  const ops: Op[] = [];
  const modes = debouncer();
  let W = 0, H = 0, dpr = 1, stopped = false;
  let worker: Worker | null = null, stream: MediaStream | null = null, busy = false, lastVideoTime = -1;
  let tip: Point | null = null, hand: Point[] | null = null, mode: Mode | 'NONE' = 'NONE';
  let live: Extract<Op, {type: 'stroke' | 'erase'}> | null = null, source: 'hand' | 'pointer' | null = null;
  let clearFrom = 0, cleared = false, hover: Element | null = null, hoverFrom = 0, clicked = false;
  let sparks: {x: number; y: number; vx: number; vy: number; life: number; color: string}[] = [];
  let frames = 0, fpsFrom = performance.now(), recorder: MediaRecorder | null = null;
  const composite = document.createElement('canvas');

  function redraw() {
    drawOp(pg, {type: 'clear'});
    for (const op of ops) drawOp(pg, op);
    report({ops: ops.length});
  }

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    for (const c of [paint, overlay]) { c.width = W * dpr; c.height = H * dpr; c.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0); }
    redraw();
  }

  // normalized landmark -> screen: mirrored, with the same "cover" crop as the video element
  function toScreen(p: Point): Point {
    const vw = video.videoWidth || 640, vh = video.videoHeight || 480, s = Math.max(W / vw, H / vh);
    return {x: W / 2 + (0.5 - p.x) * vw * s, y: H / 2 + (p.y - 0.5) * vh * s};
  }

  function begin(kind: 'stroke' | 'erase', from: 'hand' | 'pointer') {
    const s = settings();
    live = kind === 'erase' ? {type: 'erase', width: s.width * 6, paths: [[]]}
      : {type: 'stroke', color: s.color, width: s.width, brush: s.brush, paths: [[]]};
    source = from;
  }

  function extend(p: Point) {
    if (!live) return;
    const path = live.paths[0], prev = path[path.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 1.5) return;
    path.push(p);
    // draw only the new piece; the whole op is redrawn once when the stroke ends
    drawOp(pg, {...live, paths: [prev ? [prev, p] : [p]]});
    if (live.type === 'stroke' && live.brush === 'sparks')
      for (let i = 0; i < 4; i++) sparks.push({x: p.x, y: p.y, vx: (Math.random() - .5) * 260, vy: (Math.random() - .7) * 260, life: .7, color: live.color});
  }

  function end() {
    if (!live) return;
    const op = live;
    live = null; source = null;
    if (!op.paths[0].length) return;
    if (op.type === 'stroke' && settings().snap) {
      const shape = recognize(op.paths[0]);
      if (shape) op.paths = shape.paths;
    }
    ops.push(op);
    redraw();
  }

  function clear() { end(); if (ops.length && ops[ops.length - 1].type !== 'clear') { ops.push({type: 'clear'}); redraw(); } }
  function undo() { end(); ops.pop(); redraw(); }

  function dwell(p: Point | null, now: number) {
    const target = p ? document.elementFromPoint(p.x, p.y)?.closest('[data-hand]') ?? null : null;
    if (target !== hover) { hover?.removeAttribute('data-hover'); hover = target; hoverFrom = now; clicked = false; hover?.setAttribute('data-hover', ''); }
    if (hover && !clicked && now - hoverFrom >= DWELL) { clicked = true; (hover as HTMLElement).click(); }
  }

  function lost() {
    if (source === 'hand') end();
    hand = null; tip = null; clearFrom = 0; cleared = false; modes.reset(); dwell(null, 0);
    mode = 'NONE';
    report({mode});
  }

  function onPoints(points: Point[] | null) {
    const now = performance.now();
    if (!points) { if (hand || mode !== 'NONE') lost(); return; }
    hand = points.map(toScreen);
    // the pen is the index tip; the eraser of a pinch or three fingers uses the same point
    tip = ema(tip, hand[8]);
    const raw = classify(points.map(p => ({x: p.x * (video.videoWidth || 4), y: p.y * (video.videoHeight || 3)})));
    const next = modes.update(raw, now);
    if (next !== mode) { if (source === 'hand') end(); clearFrom = 0; cleared = false; mode = next; report({mode}); }

    // points are added only while the raw gesture agrees: no tail while the fingers are changing
    if (source !== 'pointer' && raw === mode && (mode === 'DRAW' || mode === 'ERASE')) {
      if (!live) begin(mode === 'DRAW' ? 'stroke' : 'erase', 'hand');
      extend(tip);
    }
    if (mode === 'CLEAR' && !cleared) {
      clearFrom ||= now;
      if (now - clearFrom >= CLEAR_HOLD) { clear(); cleared = true; }
    }
    dwell(mode === 'SELECT' ? tip : null, now);
  }

  function ring(p: Point, r: number, color: string, width = 2, part = 1) {
    og.strokeStyle = color; og.lineWidth = width; og.beginPath(); og.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part); og.stroke();
  }

  function drawOverlay(dt: number) {
    og.clearRect(0, 0, W, H);
    for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 420 * dt; s.life -= dt; }
    sparks = sparks.filter(s => s.life > 0).slice(-400);
    for (const s of sparks) { og.globalAlpha = s.life; og.fillStyle = s.color; og.beginPath(); og.arc(s.x, s.y, 2.2, 0, Math.PI * 2); og.fill(); }
    og.globalAlpha = 1;
    if (!hand || !tip) return;
    const s = settings();
    og.fillStyle = '#ffffffcc';
    for (const p of hand) { og.beginPath(); og.arc(p.x, p.y, 2.5, 0, Math.PI * 2); og.fill(); }
    if (mode === 'DRAW') ring(tip, s.width / 2 + 7, s.color);
    else if (mode === 'ERASE') { ring(tip, s.width * 3, '#334155', 2); og.fillStyle = '#ffffff66'; og.beginPath(); og.arc(tip.x, tip.y, s.width * 3, 0, Math.PI * 2); og.fill(); }
    else if (mode === 'SELECT') { ring(tip, 12, '#0f172a', 3); if (hover && !clicked) ring(tip, 22, s.color, 4, Math.min(1, (performance.now() - hoverFrom) / DWELL)); }
    else if (mode === 'CLEAR' && !cleared) {
      const palm = hand[9], r = Math.hypot(hand[0].x - palm.x, hand[0].y - palm.y);
      ring(palm, r, '#ffffffaa', 10); ring(palm, r, '#ef4444', 10, Math.min(1, (performance.now() - clearFrom) / CLEAR_HOLD));
    }
  }

  function compose(background: 'video' | 'white' | 'none', withOverlay: boolean) {
    if (composite.width !== paint.width || composite.height !== paint.height) { composite.width = paint.width; composite.height = paint.height; }
    const g = composite.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, composite.width, composite.height);
    if (background === 'white') { g.fillStyle = '#fff'; g.fillRect(0, 0, composite.width, composite.height); }
    if (background === 'video' && video.videoWidth) {
      const s = Math.max(composite.width / video.videoWidth, composite.height / video.videoHeight);
      const w = video.videoWidth * s, h = video.videoHeight * s;
      g.save(); g.translate(composite.width, 0); g.scale(-1, 1); g.drawImage(video, (composite.width - w) / 2, (composite.height - h) / 2, w, h); g.restore();
      if (settings().white) { g.fillStyle = '#ffffffb8'; g.fillRect(0, 0, composite.width, composite.height); }
    }
    g.drawImage(paint, 0, 0);
    if (withOverlay) g.drawImage(overlay, 0, 0);
    return composite;
  }

  function download(blob: Blob, name: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function save(background: 'video' | 'white' | 'none') {
    compose(background, false).toBlob(b => b && download(b, `air-canvas-${Date.now()}.png`), 'image/png');
  }

  function record(seconds = 10) {
    if (recorder || typeof MediaRecorder === 'undefined') return;
    const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t));
    if (!type) return report({error: 'Этот браузер не умеет записывать видео'});
    const chunks: Blob[] = [];
    compose(video.videoWidth ? 'video' : 'white', true);
    const out = composite.captureStream(30);
    recorder = new MediaRecorder(out, {mimeType: type});
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      out.getTracks().forEach(t => t.stop()); recorder = null; report({recording: false});
      download(new Blob(chunks, {type}), `air-canvas-${Date.now()}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
    };
    recorder.start();
    report({recording: true});
    setTimeout(() => recorder?.state === 'recording' && recorder.stop(), seconds * 1000);
  }

  let prevTime = performance.now();
  function loop(now: number) {
    if (stopped) return;
    const dt = Math.min((now - prevTime) / 1000, .05); prevTime = now;
    // backpressure: a new frame goes to the worker only after the previous one is done
    if (worker && !busy && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      busy = true; lastVideoTime = video.currentTime;
      createImageBitmap(video).then(bitmap => worker ? worker.postMessage({type: 'frame', bitmap}, [bitmap]) : bitmap.close(), () => { busy = false; });
    }
    drawOverlay(dt);
    if (recorder) compose(video.videoWidth ? 'video' : 'white', true);
    if (now - fpsFrom >= 1000) { report({fps: Math.round(frames * 1000 / (now - fpsFrom))}); frames = 0; fpsFrom = now; }
    requestAnimationFrame(loop);
  }

  function fail(message: string) {
    worker?.terminate(); worker = null;
    stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null;
    lost();
    report({camera: 'off', error: message});
  }

  async function start() {
    resize();
    addEventListener('resize', resize);
    requestAnimationFrame(loop);
    try {
      const media = await navigator.mediaDevices.getUserMedia({video: {width: {ideal: 640}, height: {ideal: 480}, facingMode: 'user', frameRate: {ideal: 30}}, audio: false});
      if (stopped) return media.getTracks().forEach(t => t.stop());
      stream = media; video.srcObject = media;
      await video.play();
    } catch {
      return report({camera: 'off', error: 'Камера недоступна. Рисуйте мышкой или пальцем.'});
    }
    const w = new Worker(new URL('./hand-landmarker.worker.ts', import.meta.url), {type: 'module'});
    w.onmessage = e => {
      if (e.data.type === 'ready') { worker = w; report({camera: 'on'}); }
      else if (e.data.type === 'result') { busy = false; frames++; onPoints(e.data.points); }
      else { console.error(e.data.message); w.terminate(); fail('Распознавание не загрузилось. Рисуйте мышкой или пальцем.'); }
    };
    w.onerror = () => { w.terminate(); fail('Распознавание не загрузилось. Рисуйте мышкой или пальцем.'); };
    w.postMessage({type: 'init', base: new URL('models/', document.baseURI).href});
  }

  // mouse and touch work always, with or without a camera
  const at = (e: PointerEvent) => ({x: e.clientX, y: e.clientY});
  overlay.onpointerdown = e => { end(); overlay.setPointerCapture(e.pointerId); begin(e.button === 2 ? 'erase' : 'stroke', 'pointer'); extend(at(e)); };
  overlay.onpointermove = e => { if (source === 'pointer') extend(at(e)); };
  overlay.onpointerup = overlay.onpointercancel = () => { if (source === 'pointer') end(); };
  overlay.oncontextmenu = e => e.preventDefault();

  start();

  return {
    undo, clear, save, record, onPoints,
    stop() {
      stopped = true; removeEventListener('resize', resize);
      if (recorder?.state === 'recording') recorder.stop();
      worker?.terminate(); worker = null; stream?.getTracks().forEach(t => t.stop());
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;
