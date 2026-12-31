import { ChangeDetectionStrategy, Component, OnInit, output, signal } from '@angular/core';

@Component({
  selector: 'app-profile-step',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<label>Name <input /></label>`,
})
export class ProfileStep implements OnInit {
  readonly titled = output<string>();

  ngOnInit() {
    this.titled.emit('Profile');
  }
}

@Component({
  selector: 'app-wizard',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [ProfileStep],
  template: `
    <h1>{{ title() }} (step {{ step }})</h1>
    <app-profile-step (titled)="title.set($event)" />
  `,
})
export class Wizard {
  step = 1;
  readonly title = signal('Loading');
}
