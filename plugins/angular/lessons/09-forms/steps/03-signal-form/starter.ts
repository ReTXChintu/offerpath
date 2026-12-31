import { Component, output, signal } from '@angular/core';
import { FormField, email, form, required, submit } from '@angular/forms/signals';

export interface Contact {
  email: string;
  message: string;
}

@Component({
  selector: 'app-contact-form',
  template: `
    <form (submit)="save($event)">
      <input class="email" />
      <textarea class="message"></textarea>
      <button>Send</button>
    </form>
  `,
})
export class ContactForm {
  readonly model = signal<Contact>({ email: '', message: 'Hello' });
  readonly saved = output<Contact>();

  save(event: Event) {
    event.preventDefault();
  }
}
