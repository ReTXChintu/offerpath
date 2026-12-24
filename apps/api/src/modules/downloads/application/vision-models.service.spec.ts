import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { DownloadsService } from './downloads.service.js';
import { VisionModelsService, type VisionModel } from './vision-models.service.js';

const bytes = new TextEncoder().encode('a tiny model');
const model: VisionModel = {
  name: 'face',
  fileName: 'face_landmarker.task',
  sizeBytes: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  source: 'https://example.test/face_landmarker.task',
};

describe('VisionModelsService', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'vision-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const make = (body: Uint8Array = bytes) => {
    const service = new VisionModelsService({ dir } as DownloadsService);
    const fetched: string[] = [];
    service.useFetch(async (url) => {
      fetched.push(url);
      return { ok: true, status: 200, arrayBuffer: async () => body.slice().buffer };
    });
    return { service, fetched };
  };

  it('fetches a missing model once, checks it and keeps it', async () => {
    const { service, fetched } = make();
    const [a, b] = await Promise.all([service.ensure(model), service.ensure(model)]);
    expect(a).toBe(path.join(dir, 'models', 'vision', 'face_landmarker.task'));
    expect(b).toBe(a);
    expect(new Uint8Array(await readFile(a))).toEqual(bytes);
    await service.ensure(model);
    expect(fetched).toEqual([model.source]);
  });

  it('keeps nothing that fails its checksum', async () => {
    const { service } = make(new TextEncoder().encode('something else'));
    await expect(service.ensure(model)).rejects.toThrow('wrong checksum');
  });

  it('uses a good file already on the server, and replaces a damaged one', async () => {
    await mkdir(path.join(dir, 'models', 'vision'), { recursive: true });
    const file = path.join(dir, 'models', 'vision', 'face_landmarker.task');
    await writeFile(file, bytes);
    const good = make();
    await good.service.ensure(model);
    expect(good.fetched).toEqual([]);

    await writeFile(file, new TextEncoder().encode('a tiny modeX'));
    const damaged = make();
    await damaged.service.ensure(model);
    expect(damaged.fetched).toEqual([model.source]);
    expect(new Uint8Array(await readFile(file))).toEqual(bytes);
  });

  it('describes the pinned models under the API prefix', () => {
    const { service } = make();
    const pose = service.find('pose')!;
    expect(service.info(pose, '/api/v1')).toMatchObject({
      name: 'pose',
      fileName: 'pose_landmarker_lite.task',
      url: '/api/v1/downloads/vision-models/pose/file',
    });
    expect(service.find('hands')).toBeNull();
  });
});
