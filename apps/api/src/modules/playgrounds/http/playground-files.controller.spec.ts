import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { Response } from 'express';

import type { PlaygroundRegistryService } from '../application/playground-registry.service.js';

import { PlaygroundFilesController, resumeFrom } from './playground-files.controller.js';

describe('PlaygroundFilesController', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'packs-'));
    writeFileSync(path.join(dir, 'a.tar.gz'), '0123456789');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const get = async (range?: string) => {
    const registry = { filePath: (name: string) => path.join(dir, name) };
    const controller = new PlaygroundFilesController(
      registry as unknown as PlaygroundRegistryService,
    );
    const headers: Record<string, string> = {};
    let status = 200;
    const res = {
      status: (code: number) => (status = code),
      set: (a: string | Record<string, string>, b?: string) =>
        Object.assign(headers, typeof a === 'string' ? { [a]: b } : a),
    } as unknown as Response;
    const file = await controller.file('a.tar.gz', range, res);
    const chunks: Buffer[] = [];
    for await (const c of file.getStream()) chunks.push(c as Buffer);
    return { status, headers, body: Buffer.concat(chunks).toString() };
  };

  it('sends the whole file, and says it can be continued', async () => {
    const { status, headers, body } = await get();
    expect(status).toBe(200);
    expect(body).toBe('0123456789');
    expect(headers).toMatchObject({ 'Content-Length': '10', 'Accept-Ranges': 'bytes' });
    expect(headers['Content-Range']).toBeUndefined();
  });

  it('goes on from where a download stopped', async () => {
    const { status, headers, body } = await get('bytes=4-');
    expect(status).toBe(206);
    expect(body).toBe('456789');
    expect(headers).toMatchObject({ 'Content-Length': '6', 'Content-Range': 'bytes 4-9/10' });
  });

  it('answers any other range with the whole file', () => {
    for (const r of [
      undefined,
      'bytes=0-',
      'bytes=10-',
      'bytes=2-4',
      'bytes=-3',
      'x',
      'bytes=1-,3-',
    ])
      expect(resumeFrom(r, 10)).toBe(0);
  });
});
