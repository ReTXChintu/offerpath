import { describe, expect, it, vi } from 'vitest';

import type { LearnClient } from '../api';
import { sha256Hex } from '../live-practice';

import {
  blockVisionTelemetry,
  loadVisionModels,
  visionModelPath,
  VisionModelError,
} from './vision';

describe('blockVisionTelemetry', () => {
  it("answers MediaPipe's usage logging itself and passes everything else on", async () => {
    const base = vi.fn(async () => new Response('ok', { status: 200 }));
    const guarded = blockVisionTelemetry(base as unknown as typeof fetch);
    const logged = await guarded('https://odml.pa.googleapis.com/v1/log', { method: 'POST' });
    expect(logged.status).toBe(204);
    expect(base).not.toHaveBeenCalled();
    const other = await guarded('/api/v1/downloads/vision-models');
    expect(other.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(1);
  });
});

describe('loadVisionModels', () => {
  const face = new TextEncoder().encode('face model');
  const pose = new TextEncoder().encode('pose model');

  const setup = async (damaged = false) => {
    const infos = [
      {
        name: 'face',
        fileName: 'face_landmarker.task',
        sizeBytes: face.length,
        sha256: await sha256Hex(face),
        url: '/api/v1/downloads/vision-models/face/file',
      },
      {
        name: 'pose',
        fileName: 'pose_landmarker_lite.task',
        sizeBytes: pose.length,
        sha256: await sha256Hex(pose),
        url: '/api/v1/downloads/vision-models/pose/file',
      },
    ];
    const downloaded: string[] = [];
    const client = {
      request: async () => undefined,
      download: async (path: string) => {
        downloaded.push(path);
        const bytes = path.includes('face') ? face : damaged ? new Uint8Array([1]) : pose;
        return bytes.slice().buffer;
      },
    } as unknown as LearnClient;
    const api = (async () => ({ models: infos })) as never;
    return { client, api, downloaded };
  };

  it('downloads both models and checks them', async () => {
    const { client, api, downloaded } = await setup();
    const progress: number[] = [];
    const models = await loadVisionModels(api, client, (p) => progress.push(p));
    expect(new TextDecoder().decode(models.face)).toBe('face model');
    expect(new TextDecoder().decode(models.pose)).toBe('pose model');
    expect(downloaded).toEqual([
      '/downloads/vision-models/face/file',
      '/downloads/vision-models/pose/file',
    ]);
    expect(progress.at(-1)).toBe(1);
  });

  it('refuses a damaged download', async () => {
    const { client, api } = await setup(true);
    await expect(loadVisionModels(api, client)).rejects.toBeInstanceOf(VisionModelError);
  });

  it('finds the file path under the API base', () => {
    expect(
      visionModelPath({
        name: 'pose',
        fileName: 'x',
        sizeBytes: 1,
        sha256: 'a',
        url: '/api/v1/downloads/vision-models/pose/file',
      }),
    ).toBe('/downloads/vision-models/pose/file');
  });
});
