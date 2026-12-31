import { Component, output, signal } from '@angular/core';
import { FormField, email, form, required, submit } from '@angular/forms/signals';

export interface Contact {
  email: string;
  message: string;
}

@Component({
  selector: 'app-contact-form',
  imports: [FormField],
  template: `
    <form (submit)="save($event)">
      <input class="email" [formField]="contact.email" />
      @if (contact.email().touched() && contact.email().invalid()) {
        <p class="error">{{ contact.email().errors()[0].message }}</p>
      }
      <textarea class="message" [formField]="contact.message"></textarea>
      <button>Send</button>
    </form>
  `,
})
export class ContactForm {
  readonly model = signal<Contact>({ email: '', message: 'Hello' });
  readonly saved = output<Contact>();
  readonly contact = form(this.model, (path) => {
    required(path.email, { message: 'Enter your email' });
    email(path.email, { message: 'This is not an email address' });
  });

  save(event: Event) {
    event.preventDefault();
    submit(this.contact, async () => {
      this.saved.emit(this.model());
    });
  }
}
