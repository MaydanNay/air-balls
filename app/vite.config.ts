import {createHash} from 'node:crypto';
import {readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import react from '@vitejs/plugin-react';
import {defineConfig, type Plugin} from 'vite';

// The site is published from the repository root (GitHub Pages, "main / root"); sources stay in app/.
const out = resolve(__dirname, '..');

const walk = (dir: string): string[] => readdirSync(dir, {withFileTypes: true})
  .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

// Writes sw.js with the list of every built file, so the app opens with no network after the first visit.
function offline(): Plugin {
  return {
    name: 'offline',
    buildStart() { for (const d of ['assets', 'models']) rmSync(join(out, d), {recursive: true, force: true}); },
    closeBundle() {
      const files = [join(out, 'index.html'), ...walk(join(out, 'assets')), ...walk(join(out, 'models'))];
      const hash = createHash('sha256');
      for (const f of files) hash.update(readFileSync(f));
      const list = ['./', ...files.map(f => relative(out, f).replaceAll('\\', '/'))];
      writeFileSync(join(out, 'sw.js'), `const CACHE = 'air-canvas-${hash.digest('hex').slice(0, 12)}';
const FILES = ${JSON.stringify(list)};
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).catch(() => caches.match('./')));
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(hit => hit || fetch(e.request)));
});
`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), offline()],
  worker: {format: 'es'},
  build: {outDir: out, emptyOutDir: false},
});
