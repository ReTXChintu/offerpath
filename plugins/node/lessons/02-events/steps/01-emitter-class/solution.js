import { EventEmitter } from 'node:events';

export class Download extends EventEmitter {
  start(chunks) {
    const total = chunks.reduce((sum, size) => sum + (size ?? 0), 0);
    let done = 0;
    for (const [i, size] of chunks.entries()) {
      if (size === null) {
        this.emit('error', new Error(`Chunk ${i} is missing`));
        return;
      }
      done += size;
      this.emit('progress', Math.floor((done / total) * 100));
    }
    this.emit('done', done);
  }
}
