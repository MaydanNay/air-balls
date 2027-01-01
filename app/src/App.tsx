import {useEffect, useRef, useState, type ReactNode} from 'react';
import {createEngine, type Engine, type Settings, type Status} from './engine.ts';
import type {Brush} from './painting.ts';

const COLORS = ['#111827', '#ef4444', '#f59e0b', '#10b981', '#3b82f6'];
const WIDTHS = [4, 9, 18];
const BRUSHES: [Brush, string][] = [['plain', 'Обычная'], ['neon', 'Неон'], ['sparks', 'Искры']];
const MODES = {DRAW: 'Рисую', SELECT: 'Пауза', ERASE: 'Ластик', IDLE: 'Отдых', CLEAR: 'Очистка', NONE: 'Нет руки'};

function Button({on, onClick, label, children}: {on?: boolean; onClick: () => void; label?: string; children: ReactNode}) {
  return (
    <button data-hand onClick={onClick} title={label} aria-label={label} aria-pressed={on}
      className={`flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-medium transition data-[hover]:scale-110 data-[hover]:bg-slate-200 ${on ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
      {children}
    </button>
  );
}

export default function App() {
  const video = useRef<HTMLVideoElement>(null), paint = useRef<HTMLCanvasElement>(null), overlay = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [settings, setSettings] = useState<Settings>({color: COLORS[4], width: WIDTHS[1], brush: 'plain', snap: false, white: true});
  const [status, setStatus] = useState<Status>({mode: 'NONE', fps: 0, camera: 'loading', error: '', recording: false, ops: 0});
  const [saving, setSaving] = useState(false);
  const current = useRef(settings);
  current.current = settings;
  const set = (patch: Partial<Settings>) => setSettings(s => ({...s, ...patch}));

  useEffect(() => {
    const e = createEngine(video.current!, paint.current!, overlay.current!, () => current.current, patch => setStatus(s => ({...s, ...patch})));
    engine.current = e;
    const keys = (ev: KeyboardEvent) => { if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ') { ev.preventDefault(); e.undo(); } };
    addEventListener('keydown', keys);
    return () => { removeEventListener('keydown', keys); e.stop(); };
  }, []);

  const save = (background: 'video' | 'white' | 'none') => { engine.current?.save(background); setSaving(false); };

  return (
    <div className="relative h-full w-full select-none bg-white font-sans">
      <video ref={video} muted playsInline className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />
      {settings.white && <div className="absolute inset-0 bg-white/70" />}
      <canvas ref={paint} className="absolute inset-0 h-full w-full" />
      <canvas ref={overlay} className="absolute inset-0 h-full w-full cursor-crosshair" />

      <div className="absolute left-1/2 top-3 flex w-max max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-3xl border border-slate-200 bg-white/90 p-1.5 shadow-lg backdrop-blur">
        {COLORS.map(c => <Button key={c} label={`Цвет ${c}`} on={settings.color === c} onClick={() => set({color: c})}><span className="h-6 w-6 rounded-full ring-2 ring-white" style={{background: c}} /></Button>)}
        <span className="mx-1 h-6 w-px bg-slate-200" />
        {WIDTHS.map(w => <Button key={w} label={`Толщина ${w}`} on={settings.width === w} onClick={() => set({width: w})}><span className="rounded-full bg-current" style={{width: w, height: w}} /></Button>)}
        <span className="mx-1 h-6 w-px bg-slate-200" />
        {BRUSHES.map(([b, name]) => <Button key={b} on={settings.brush === b} onClick={() => set({brush: b})}>{name}</Button>)}
        <Button on={settings.snap} label="Выравнивать фигуры" onClick={() => set({snap: !settings.snap})}>Фигуры</Button>
        <Button on={settings.white} label="Белая подложка" onClick={() => set({white: !settings.white})}>Подложка</Button>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <Button onClick={() => engine.current?.undo()}>Отменить</Button>
        <Button onClick={() => engine.current?.clear()}>Очистить</Button>
        <Button on={saving} onClick={() => setSaving(!saving)}>PNG</Button>
        {saving && <>
          {status.camera === 'on' && <Button onClick={() => save('video')}>с видео</Button>}
          <Button onClick={() => save('white')}>на белом</Button>
          <Button onClick={() => save('none')}>прозрачный</Button>
        </>}
        <Button on={status.recording} onClick={() => engine.current?.record()}>{status.recording ? '● Идёт запись' : 'Видео 10 с'}</Button>
      </div>

      {status.error && <p className="absolute bottom-16 left-1/2 w-max max-w-[92vw] -translate-x-1/2 rounded-full bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">{status.error}</p>}

      <div className="pointer-events-none absolute bottom-3 left-3 hidden rounded-2xl bg-white/85 px-4 py-3 text-sm leading-6 text-slate-600 shadow md:block">
        ☝️ рисовать · ✌️ пауза и выбор кнопок · три пальца или щипок: ластик<br />✊ отдых · 🖐 держать 1,2 с: очистить
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-900/85 px-4 py-2 text-sm text-white">
        {status.camera === 'loading' ? 'Загрузка…' : status.camera === 'off' ? 'Мышь / касание' : `${MODES[status.mode]} · ${status.fps} FPS`}
      </div>
    </div>
  );
}
