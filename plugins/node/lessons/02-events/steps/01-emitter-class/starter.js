import { EventEmitter } from 'node:events';

export class Download extends EventEmitter {
  start(chunks) {
    let done = 0;
    for (const [i, size] of chunks.entries()) {
      if (size === null) throw new Error(`Chunk ${i} is missing`);
      done += size;
      this.emit('progress', done);
    }
    this.emit('done', done);
  }
}
