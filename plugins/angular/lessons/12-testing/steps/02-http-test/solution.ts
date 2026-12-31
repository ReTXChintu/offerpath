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

  it('gives the titles of the open jobs, sorted', () => {
    const got = vi.fn();
    api.open().subscribe(got);
    const { request, flush } = respond('/api/jobs?status=open');
    expect(request.method).toBe('GET');
    flush([
      { id: 1, title: 'Tech Lead' },
      { id: 2, title: 'Designer' },
    ]);
    expect(got).toHaveBeenCalledWith(['Designer', 'Tech Lead']);
    backend.verify();
  });

  it('gives an empty list if the jobs cannot be loaded', () => {
    const got = vi.fn();
    api.open().subscribe(got);
    respond('/api/jobs?status=open').flush(null, { status: 500, statusText: 'Server Error' });
    expect(got).toHaveBeenCalledWith([]);
  });

  it('closes a job', () => {
    api.close(7).subscribe();
    const { request } = respond('/api/jobs/7');
    expect(request.method).toBe('PATCH');
    expect(request.body).toEqual({ status: 'closed' });
  });

  it('tells the caller that closing failed', () => {
    const failed = vi.fn();
    api.close(7).subscribe({ error: failed });
    respond('/api/jobs/7').flush(null, { status: 409, statusText: 'Conflict' });
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
  });

  function respond(url: string) {
    const test = backend.expectOne(url);
    return { request: test.request, flush: test.flush.bind(test) };
  }
});
