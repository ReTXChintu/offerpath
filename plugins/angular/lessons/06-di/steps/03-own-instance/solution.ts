import { Component, Service, inject, input, signal } from '@angular/core';

@Service()
export class History {
  private readonly texts = signal(['']);

  current() {
    return this.texts().at(-1)!;
  }
  write(text: string) {
    this.texts.update((texts) => [...texts, text]);
  }
  undo() {
    this.texts.update((texts) => (texts.length > 1 ? texts.slice(0, -1) : texts));
  }
}

@Component({
  selector: 'app-undo-button',
  template: `<button type="button" (click)="history.undo()">Undo</button>`,
})
export class UndoButton {
  protected readonly history = inject(History);
}

@Component({
  selector: 'app-letter-editor',
  imports: [UndoButton],
  providers: [History],
  template: `
    <input [value]="history.current()" (input)="history.write($any($event.target).value)" />
    <app-undo-button />
  `,
})
export class LetterEditor {
  protected readonly history = inject(History);
}

@Component({
  selector: 'app-letters',
  imports: [LetterEditor],
  template: `
    <app-letter-editor class="cover" />
    <app-letter-editor class="thanks" />
  `,
})
export class Letters {}
