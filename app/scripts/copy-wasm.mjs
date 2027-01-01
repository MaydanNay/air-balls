// The WASM runtime comes from the npm package, so production needs no third-party CDN.
import {copyFileSync, mkdirSync} from 'node:fs';
mkdirSync('public/models/wasm', {recursive: true});
for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm'])
  copyFileSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `public/models/wasm/${f}`);
