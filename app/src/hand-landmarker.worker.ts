import {FilesetResolver, HandLandmarker} from '@mediapipe/tasks-vision';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let model: HandLandmarker | null = null;
let last = 0;

scope.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'init') {
    try {
      const files = await FilesetResolver.forVisionTasks(`${msg.base}wasm`, true);
      model = await HandLandmarker.createFromOptions(files, {
        baseOptions: {modelAssetPath: `${msg.base}hand_landmarker.task`, delegate: 'CPU'},
        runningMode: 'VIDEO',
        numHands: 1,
      });
      scope.postMessage({type: 'ready'});
    } catch (error) {
      scope.postMessage({type: 'error', message: String(error)});
    }
    return;
  }
  const bitmap: ImageBitmap = msg.bitmap;
  try {
    last = Math.max(performance.now(), last + 1);   // MediaPipe requires strictly increasing timestamps
    const hand = model?.detectForVideo(bitmap, last).landmarks[0];
    scope.postMessage({type: 'result', points: hand?.map(p => ({x: p.x, y: p.y})) ?? null});
  } catch (error) {
    scope.postMessage({type: 'error', message: String(error)});
  } finally {
    bitmap.close();
  }
};
