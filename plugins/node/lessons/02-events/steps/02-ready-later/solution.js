import { EventEmitter } from 'node:events';

export class Connection extends EventEmitter {
  constructor() {
    super();
    process.nextTick(() => this.emit('ready'));
  }
}
