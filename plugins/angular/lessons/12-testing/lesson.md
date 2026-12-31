---
id: testing
title: "TestBed: tests for components and services"
order: 12
minutes: 18
interviewWeight: 3
topics: [angular, angular testing, angular testbed, angular httptestingcontroller]
---

## concept
`ng test` runs **Vitest** since version 21; most existing projects still have Jasmine with Karma, or Jest. The Angular part is the same in all of them: `TestBed` builds a small app around the class you test.

In these two steps **you write the tests**. They run against the correct code, where they must pass, and then against copies with a mistake planted in each, where at least one must fail. The lab runs them with Vitest's own `expect` and `vi.fn`, in a small runner of its own.

## step component-test
title: Test a component through its page
kind: code
lang: typescript
check: script
minutes: 9

### concept
```ts
import { inputBinding, outputBinding, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';

it('greets, and says goodbye', async () => {
  const name = signal('Asha');
  const left = vi.fn();
  const fixture = TestBed.createComponent(Greeting, {
    bindings: [inputBinding('name', name), outputBinding('left', left)],
  });
  await fixture.whenStable();
  const page: HTMLElement = fixture.nativeElement;
  expect(page.querySelector('p')?.textContent).toContain('Hello Asha');

  page.querySelector('button')!.click();
  await fixture.whenStable();
  expect(left).toHaveBeenCalledWith('Asha');
});
```

- `await fixture.whenStable()` waits until Angular has updated the page, as a user would see it. Older tests call `fixture.detectChanges()` instead. That forces a check, and can hide a component that forgets to announce its changes.
- `fixture.componentRef.setInput('name', 'Ravi')` changes an input.
- `fixture.componentInstance` is the class. Prefer the page: a test through the DOM survives a refactoring.
- Dependencies are replaced with `TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: fake }] })`, before the component is created.

Angular Testing Library puts the API you know from React on top of this.

### interview
I create the component with TestBed, set inputs with bindings or setInput, await whenStable, and assert on the DOM: what's shown, and what an output emitted after a click. I replace services with fakes through providers. I avoid calling detectChanges by hand, because it can hide a component that doesn't update by itself.

### task
`skill-rating.ts` is given and correct; leave it as it is. Its test only looks at the start. Write tests that would also notice if

- **+** went above 5, or **−** below 0;
- the page didn't follow a click;
- `rated` gave the old number instead of the new one;
- the name of the skill was missing.

### hints
1. Go through the list: which clicks, and which text or call shows the difference? A limit needs more clicks than the limit allows.
2. Create the component with an input binding for the skill and an output binding with a mock function. One test clicks plus once and expects the text with the new number and the mock called with it. Another clicks plus six times and expects 5, then minus more often than that and expects 0. Await whenStable after the clicks.

### why
The tests passed on the correct component and failed on each planted mistake. That second half is what tells you a test is worth having.

## step http-test
title: Test a service against a fake backend
kind: code
lang: typescript
check: script
minutes: 9

### concept
`provideHttpClientTesting()` replaces the network. The test looks at what was asked, and answers:

```ts
TestBed.configureTestingModule({
  providers: [provideHttpClient(), provideHttpClientTesting()],
});
const api = TestBed.inject(CompanyApi);
const backend = TestBed.inject(HttpTestingController);

const got = vi.fn();
api.bySlug('orbit').subscribe(got); // cold: nothing is asked before this
const request = backend.expectOne('/api/companies/orbit');
expect(request.request.method).toBe('GET');
request.flush({ name: 'Orbit' });
expect(got).toHaveBeenCalledWith({ name: 'Orbit' });

backend.verify(); // no other request is open
```

- `expectOne` takes an address (with its query), or a function of the request, and fails unless exactly one fits.
- `request.flush(null, { status: 500, statusText: 'Server Error' })` is an error answer.
- `request.cancelled` shows whether it was aborted: that's how a `switchMap` is tested.
- `provideHttpClient(withInterceptors([auth]))` puts an interceptor under test.

Everything above is synchronous: there is no waiting in the test.

### interview
I use provideHttpClientTesting and HttpTestingController: subscribe, expectOne for the URL and method, flush a body or an error status, and assert what the caller got. verify at the end makes sure there was no extra request. No server and no waiting, and I can test error answers and cancelled requests, which are hard to get from a real backend.

### task
`jobs-api.ts` is given and correct; leave it as it is. In `jobs-api.spec.ts` test its two methods, so that a mistake in any of these is noticed:

- `open()` sends a `GET` to `/api/jobs?status=open` and gives the titles, sorted;
- if that request fails, `open()` gives an **empty list**;
- `close(id)` sends a `PATCH` to `/api/jobs/<id>` with the body `{ status: 'closed' }`;
- if `close` fails, the caller **gets the error**.

### hints
1. Four behaviours, four tests. For the two failures, answer the request with an error status and look at what the subscriber was told.
2. In beforeEach configure the client with the testing backend and inject the service and the controller. For open flush unsorted jobs and expect the sorted titles; then flush a 500 and expect an empty array. For close look at the method and body of the request, flush a 409 and expect the error callback to have been called.

### why
Each planted mistake was noticed: the wrong status in the address, the missing sort, an error that got through where it shouldn't, and one that was swallowed where it should have been told.
