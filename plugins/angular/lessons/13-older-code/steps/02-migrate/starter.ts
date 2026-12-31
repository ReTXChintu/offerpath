import {
  Component,
  EventEmitter,
  Input,
  NgModule,
  OnChanges,
  Output,
  computed,
  input,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';

export interface Application {
  id: number;
  company: string;
  status: string;
}

@Component({
  selector: 'app-status-summary',
  standalone: false,
  template: `
    <h2>{{ status }}: {{ matching.length }}</h2>
    <ul *ngIf="matching.length > 0; else none">
      <li *ngFor="let a of matching; trackBy: byId">
        <button type="button" (click)="opened.emit(a.id)">{{ a.company }}</button>
      </li>
    </ul>
    <ng-template #none><p>None yet</p></ng-template>
  `,
})
export class StatusSummary implements OnChanges {
  @Input({ required: true }) applications: Application[] = [];
  @Input() status = 'applied';
  @Output() opened = new EventEmitter<number>();

  matching: Application[] = [];

  ngOnChanges() {
    this.matching = this.applications.filter((a) => a.status === this.status);
  }

  byId(index: number, a: Application) {
    return a.id;
  }
}

@NgModule({
  declarations: [StatusSummary],
  imports: [CommonModule],
  exports: [StatusSummary],
})
export class LegacyModule {}
