import { Component, Service, effect, inject, signal, untracked } from '@angular/core';

@Service()
export class Drafts {
  readonly saved: string[] = [];

  save(text: string, reviewer: string) {
    this.saved.push(`${text} (for ${reviewer})`);
  }
}

@Component({
  selector: 'app-letter-editor',
  template: `<textarea [value]="text()" (input)="text.set($any($event.target).value)"></textarea>`,
})
export class LetterEditor {
  private readonly drafts = inject(Drafts);
  readonly text = signal('');
  readonly reviewer = signal('Asha');

  constructor() {
    effect(() => {
      this.drafts.save(this.text(), this.reviewer());
    });
  }
}
