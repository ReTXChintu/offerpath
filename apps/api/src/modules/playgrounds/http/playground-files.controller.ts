import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import { Controller, Get, Headers, HttpStatus, Param, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { Problems } from '../../../common/http/problem-details.js';
import { PlaygroundRegistryService } from '../application/playground-registry.service.js';

/**
 * Where a `Range` of the form `bytes=100-` starts, the only one the desktop
 * asks for (a download that stopped goes on). Anything else gets the whole file.
 */
export function resumeFrom(range: string | undefined, size: number): number {
  const from = Number(/^bytes=(\d{1,15})-$/.exec(range?.trim() ?? '')?.[1] ?? 0);
  return from < size ? from : 0;
}

/**
 * Learn's published files (docs/learn.md, "Plugin manager"): the Node
 * plugins' dependency packs and newer plugin bundles. No auth, like the app
 * builds: they are not secret, and the desktop checks each one's sha256.
 */
@ApiTags('playgrounds')
@Controller('playgrounds/files')
export class PlaygroundFilesController {
  constructor(private readonly registry: PlaygroundRegistryService) {}

  @Get(':name')
  @ApiOperation({ summary: 'A dependency pack (.tar.gz) or plugin bundle (.json)' })
  async file(
    @Param('name') name: string,
    @Headers('range') range: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const full = this.registry.filePath(name);
    if (!full) throw Problems.notFound('File');
    let size: number;
    try {
      const st = await stat(full);
      if (!st.isFile()) throw new Error('not a file');
      size = st.size;
    } catch {
      throw Problems.notFound('File');
    }
    const start = resumeFrom(range, size);
    if (start > 0) {
      res.status(HttpStatus.PARTIAL_CONTENT);
      res.set('Content-Range', `bytes ${start}-${size - 1}/${size}`);
    }
    res.set({
      'Accept-Ranges': 'bytes',
      'Content-Type': name.endsWith('.json') ? 'application/json' : 'application/gzip',
      'Content-Length': String(size - start),
      'Content-Disposition': `attachment; filename="${name}"`,
      // A published name never changes its content (versions and checksums are in it).
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    return new StreamableFile(createReadStream(full, { start }));
  }
}
