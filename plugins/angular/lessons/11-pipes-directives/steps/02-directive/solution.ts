import { Component, Directive, ElementRef, inject, output, signal } from '@angular/core';

@Directive({
  selector: '[appClickOutside]',
  host: { '(document:click)': 'clicked($event)' },
})
export class ClickOutside {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly appClickOutside = output<void>();

  protected clicked(event: Event) {
    if (!this.element.nativeElement.contains(event.target as Node)) this.appClickOutside.emit();
  }
}

@Component({
  selector: 'app-filter-menu',
  imports: [ClickOutside],
  template: `
    <h1>Jobs</h1>
    <button type="button" (click)="open.set(true); $event.stopPropagation()">Filter</button>
    @if (open()) {
      <div class="menu" (appClickOutside)="close()">
        <label><input type="checkbox" /> Remote only</label>
      </div>
    }
    <p>Closed {{ closed() }} times</p>
  `,
})
export class FilterMenu {
  readonly open = signal(false);
  readonly closed = signal(0);

  close() {
    this.open.set(false);
    this.closed.update((n) => n + 1);
  }
}
