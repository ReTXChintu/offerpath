import { Component, Service, computed, inject, signal } from '@angular/core';

@Service()
export class Importer {
  private listener: (line: string) => void = () => {};

  onLine(listener: (line: string) => void) {
    this.listener = listener;
  }

  /** A worker says that a file is done. */
  report(line: string) {
    this.listener(line);
  }
}

@Component({
  selector: 'app-import-log',
  template: `
    <p>{{ lines().length }} lines</p>
    @for (line of lines(); track line) {
      <li>{{ line }}</li>
    }
  `,
})
export class ImportLog {
  readonly lines = signal<string[]>([]);

  constructor() {
    inject(Importer).onLine((line) => {
      this.lines.update((lines) => [...lines, line]);
    });
  }
}
