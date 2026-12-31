// ==== file: applications-store.ts ====
import { Service, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export type Status = 'applied' | 'interview' | 'offer';
export interface Application {
  id: number;
  company: string;
  status: Status;
}

@Service()
export class ApplicationsStore {
  private readonly http = inject(HttpClient);

  load() {}

  move(id: number, status: Status) {}
}

// ==== file: application-row.ts ====
import { Component, inject, input } from '@angular/core';
import { Application, ApplicationsStore, Status } from './applications-store';

export const NEXT: Record<Status, Status | null> = {
  applied: 'interview',
  interview: 'offer',
  offer: null,
};

@Component({
  selector: 'app-application-row',
  template: `<span></span>`,
})
export class ApplicationRow {}

// ==== file: board.ts ====
import { Component, inject } from '@angular/core';
import { ApplicationRow } from './application-row';
import { ApplicationsStore } from './applications-store';

@Component({
  selector: 'app-board',
  template: `<p class="counts"></p>`,
})
export class Board {}
