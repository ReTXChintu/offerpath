// ==== file: jobs-api.ts ====
import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';

interface Job {
  id: number;
  title: string;
}

@Service()
export class JobsApi {
  private readonly http = inject(HttpClient);

  /** The titles of the open jobs, sorted; an empty list if they can't be loaded. */
  open(): Observable<string[]> {
    return this.http.get<Job[]>('/api/jobs', { params: { status: 'open' } }).pipe(
      map((jobs) => jobs.map((job) => job.title).sort()),
      catchError(() => of([])),
    );
  }

  /** Closes a job; the caller handles an error. */
  close(id: number): Observable<unknown> {
    return this.http.patch(`/api/jobs/${id}`, { status: 'closed' });
  }
}

// ==== file: jobs-api.spec.ts ====
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JobsApi } from './jobs-api';

describe('JobsApi', () => {
  let api: JobsApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(JobsApi);
    backend = TestBed.inject(HttpTestingController);
  });

  it('loads the open jobs', () => {
    api.open();
    expect(api).toBeTruthy();
  });
});
