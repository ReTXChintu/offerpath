import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { Injectable, Logger } from '@nestjs/common';

import { DownloadsService } from './downloads.service.js';

/**
 * The models a voice mock interview's body-language coaching runs in the
 * desktop's webview or the browser (MediaPipe Face Landmarker and Pose
 * Landmarker, Apache-2.0). The device downloads each once, checks its
 * sha256 and keeps it, like live practice's speaker model; the camera's
 * picture never leaves the device.
 *
 * The server keeps them in `<DOWNLOADS_DIR>/models/vision/`. When one is
 * missing it fetches it once from Google's MediaPipe model storage (a fixed,
 * versioned address) and keeps it only if the checksum below matches.
 */
export interface VisionModel {
  name: 'face' | 'pose';
  fileName: string;
  sizeBytes: number;
  sha256: string;
  source: string;
}

export const VISION_MODELS: readonly VisionModel[] = [
  {
    name: 'face',
    fileName: 'face_landmarker.task',
    sizeBytes: 3_758_596,
    sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
    source:
      'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  },
  {
    name: 'pose',
    fileName: 'pose_landmarker_lite.task',
    sizeBytes: 5_777_746,
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
    source:
      'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  },
];

export interface VisionModelInfo {
  name: VisionModel['name'];
  fileName: string;
  sizeBytes: number;
  sha256: string;
  /** Under the API prefix, e.g. /api/v1/downloads/vision-models/face/file. */
  url: string;
}

type Fetch = (
  url: string,
) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

@Injectable()
export class VisionModelsService {
  private readonly logger = new Logger(VisionModelsService.name);
  /** One fetch per model at a time; a file already checked isn't hashed again. */
  private readonly pending = new Map<string, Promise<string>>();
  private readonly checked = new Set<string>();
  private fetcher: Fetch = (url) => fetch(url);

  constructor(private readonly downloads: DownloadsService) {}

  /** Tests: where the models come from. */
  useFetch(fetcher: Fetch): void {
    this.fetcher = fetcher;
  }

  private get dir(): string {
    return path.join(this.downloads.dir, 'models', 'vision');
  }

  find(name: string): VisionModel | null {
    return VISION_MODELS.find((m) => m.name === name) ?? null;
  }

  info(model: VisionModel, prefix: string): VisionModelInfo {
    return {
      name: model.name,
      fileName: model.fileName,
      sizeBytes: model.sizeBytes,
      sha256: model.sha256,
      url: `${prefix}/downloads/vision-models/${model.name}/file`,
    };
  }

  /** The model's file on this server, fetched and checked first if needed. */
  ensure(model: VisionModel): Promise<string> {
    const running = this.pending.get(model.name);
    if (running) return running;
    const job = this.ensureNow(model).finally(() => this.pending.delete(model.name));
    this.pending.set(model.name, job);
    return job;
  }

  private async ensureNow(model: VisionModel): Promise<string> {
    const file = path.join(this.dir, model.fileName);
    const s = await stat(file).catch(() => null);
    if (s?.isFile() && s.size === model.sizeBytes) {
      if (this.checked.has(file)) return file;
      if (sha256(await readFile(file)) === model.sha256) {
        this.checked.add(file);
        return file;
      }
      this.logger.warn(`${model.fileName} doesn't match its checksum; fetching it again`);
    }
    this.checked.delete(file);
    const res = await this.fetcher(model.source);
    if (!res.ok) throw new Error(`Fetching ${model.fileName} failed (HTTP ${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (sha256(bytes) !== model.sha256) {
      throw new Error(`${model.fileName} came back with the wrong checksum`);
    }
    await mkdir(this.dir, { recursive: true });
    const tmp = `${file}.${process.pid}.part`;
    await writeFile(tmp, bytes);
    await rename(tmp, file);
    this.checked.add(file);
    this.logger.log(`Fetched ${model.fileName} (${bytes.length} bytes)`);
    return file;
  }
}
