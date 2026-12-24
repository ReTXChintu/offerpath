import type { VisionWasm } from '@offerpath/learn';
import visionLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import visionBinaryUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

/**
 * MediaPipe's WebAssembly for a voice mock interview's camera coaching,
 * served from this app's own origin (the CSP's script-src 'self'), never
 * from Google's CDN. The models come from the API (docs/mock-interview.md).
 */
export const VISION_WASM: VisionWasm = {
  loaderUrl: visionLoaderUrl,
  binaryUrl: visionBinaryUrl,
};
