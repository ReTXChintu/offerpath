import { createReadStream } from 'node:fs';

import { Controller, Get, Inject, Param, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import type { AppConfig } from '@offerpath/config';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import {
  DownloadsService,
  MIME,
  type DownloadInfo,
  type Platform,
  type SpeakerModelInfo,
} from '../application/downloads.service.js';
import { VisionModelsService, type VisionModelInfo } from '../application/vision-models.service.js';

@ApiTags('downloads')
@Controller()
export class DownloadsController {
  constructor(
    private readonly downloads: DownloadsService,
    private readonly vision: VisionModelsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get prefix(): string {
    return `/${this.config.env.API_GLOBAL_PREFIX}/v1`;
  }

  @Get('downloads')
  @ApiOperation({
    summary: 'The latest Android and Windows builds; the apps’ update checks read this',
  })
  async latest(): Promise<{ android: DownloadInfo | null; windows: DownloadInfo | null }> {
    const [android, windows] = await Promise.all([
      this.downloads.newest('android', this.prefix),
      this.downloads.newest('windows', this.prefix),
    ]);
    return { android: android?.info ?? null, windows: windows?.info ?? null };
  }

  @Get('downloads/android')
  android(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return this.send('android', res);
  }

  @Get('downloads/windows')
  windows(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return this.send('windows', res);
  }

  @Get('downloads/speaker-model')
  @ApiOperation({ summary: "Live practice's on-device speaker model: name, size, sha256" })
  async speakerModel(): Promise<SpeakerModelInfo> {
    const model = await this.downloads.speakerModel(this.prefix);
    if (!model) throw Problems.notFound('Speaker model');
    return model.info;
  }

  @Get('downloads/speaker-model/file')
  async speakerModelFile(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const model = await this.downloads.speakerModel(this.prefix);
    if (!model) throw Problems.notFound('Speaker model');
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(model.info.sizeBytes),
      'Content-Disposition': `attachment; filename="${model.info.fileName}"`,
    });
    return new StreamableFile(createReadStream(model.fullPath));
  }

  @Get('downloads/vision-models')
  @ApiOperation({
    summary: "Voice mock interviews' on-device vision models (MediaPipe): name, size, sha256",
  })
  visionModels(): { models: VisionModelInfo[] } {
    return {
      models: ['face', 'pose'].map((n) => this.vision.info(this.vision.find(n)!, this.prefix)),
    };
  }

  @Get('downloads/vision-models/:name/file')
  async visionModelFile(
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const model = this.vision.find(name);
    if (!model) throw Problems.notFound('Vision model');
    let file: string;
    try {
      file = await this.vision.ensure(model);
    } catch {
      throw Problems.aiUnavailable(
        "The body-language model couldn't be fetched to the server. Try again later.",
      );
    }
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(model.sizeBytes),
      'Content-Disposition': `attachment; filename="${model.fileName}"`,
      // The file never changes under the same name and checksum.
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    return new StreamableFile(createReadStream(file));
  }

  /** The manifest Tauri's updater reads for in-app updates (signed installers only). */
  @Get('updates/windows/latest.json')
  async windowsManifest(@Req() req: Request): Promise<unknown> {
    const origin = `${req.protocol}://${req.headers.host ?? req.hostname}`;
    const manifest = await this.downloads.windowsUpdateManifest(origin, this.prefix);
    if (!manifest) throw Problems.notFound('Signed Windows update');
    return manifest;
  }

  private async send(platform: Platform, res: Response): Promise<StreamableFile> {
    const build = await this.downloads.newest(platform, this.prefix);
    if (!build) {
      throw Problems.notFound(`${platform === 'android' ? 'Android' : 'Windows'} build`);
    }
    res.set({
      'Content-Type': MIME[platform],
      'Content-Length': String(build.info.sizeBytes),
      'Content-Disposition': `attachment; filename="${build.info.fileName}"`,
    });
    return new StreamableFile(createReadStream(build.fullPath));
  }
}
