import { EventEmitter } from 'node:events';

export class Connection extends EventEmitter {
  constructor() {
    super();
    this.emit('ready');
  }
}
