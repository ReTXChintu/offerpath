import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import { Controller, Get, Param, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { Problems } from '../../../common/http/problem-details.js';
import { PlaygroundRegistryService } from '../application/playground-registry.service.js';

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
    res.set({
      'Content-Type': name.endsWith('.json') ? 'application/json' : 'application/gzip',
      'Content-Length': String(size),
      'Content-Disposition': `attachment; filename="${name}"`,
      // A published name never changes its content (versions and checksums are in it).
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    return new StreamableFile(createReadStream(full));
  }
}
