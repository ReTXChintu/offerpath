---
id: testing
title: Tests with Vue Test Utils
order: 13
minutes: 19
interviewWeight: 2
topics: [vue, vue test utils, vue testing, vitest]
---

## step component-test
title: Test what the user sees
kind: code
lang: vue
check: script
minutes: 9

### concept
**Vue Test Utils** is the official library, **Vitest** the usual runner. React Testing Library has a sister for Vue, built on Vue Test Utils.

```ts
import { mount } from '@vue/test-utils';

it('greets', async () => {
  const wrapper = mount(Greeting, { props: { name: 'Asha' } });
  await wrapper.get('button').trigger('click');
  expect(wrapper.text()).toContain('Hello Asha');
  expect(wrapper.emitted('greeted')).toEqual([['Asha']]);
});
```

- `get` throws if nothing is found, `find` gives an empty wrapper: `expect(wrapper.find('.error').exists()).toBe(false)`.
- `trigger`, `setValue` and `setProps` return a promise, because the page changes a tick later. A forgotten `await` is the usual reason for "it still shows the old text".
- `emitted('name')` is a list of events, each a list of its payloads.
- `mount` renders the children too. `shallowMount` replaces them by stubs: faster, and it proves less.
- Plugins go in `global: { plugins: [router, createTestingPinia()] }`.

`wrapper.vm` reaches into the component. Keep away from it: a test that reads inner state breaks with every refactoring and says nothing about the page.

### interview
I test components from outside with Vue Test Utils and Vitest: mount with props, act on the DOM, await the update, and check the text and the emitted events. I don't test wrapper.vm or internal refs. I use mount by default and stub only what is slow or foreign, because shallowMount hides broken wiring between components.

### task
`SkillRating.vue` is right. Write the tests in `SkillRating.spec.ts`, so that they notice when somebody breaks it. One is there as an example. The checks plant five mistakes, one after the other, and every time at least one of your tests must fail:

- + goes above 5, or − goes below 0;
- the page doesn't follow a click;
- `rated` is emitted with the old number;
- the skill's name is missing.

### hints
1. Each promise of the component is worth one test: what it shows at the start, what a click does to the page, what it tells its parent, and what happens at both ends.
2. Mount with a skill. Click plus once and look at the text and at the emitted payloads. Click it six times in a loop, awaiting each, and expect the maximum. In another test click minus at the start and expect zero.

### why
Your tests passed on the right component and failed on each broken one. That is what a test is for. A test that can't fail only costs time.

## step async-test
title: Test a request, without a server
kind: code
lang: vue
check: script
minutes: 10

### concept
A component that fetches needs two things from the test: an answer, and time.

```ts
import { flushPromises, mount } from '@vue/test-utils';

const fetchMock = vi.spyOn(globalThis, 'fetch');
fetchMock.mockResolvedValue(Response.json({ id: 1 }));

await wrapper.get('button').trigger('click');
await flushPromises(); // lets every settled promise run
```

- `await nextTick()` is enough for a state change. After a request use `flushPromises()`.
- To look at the moment **between** question and answer, don't flush, or answer with a promise you resolve yourself.
- A failure has two faces: `mockRejectedValue(new TypeError('Failed to fetch'))`, where nobody answered, and an answer with `status: 500`, which `fetch` doesn't reject.
- For timers: `vi.useFakeTimers()` and `await vi.advanceTimersByTimeAsync(300)`.

In larger projects MSW answers at the network level, so the tests don't know that `fetch` is used. A composable without lifecycle hooks is tested by calling it; one with hooks needs a small host component.

### interview
I mock at the edge: fetch with a spy, or MSW in bigger projects. Then I test the three states: pending, success and failure, including a non-ok response, because fetch doesn't reject for it. After an awaited trigger I use flushPromises so the response is processed. For debounced code I use fake timers and never wait in real time.

### task
`SaveJob.vue` is right. Write tests in `SaveJob.spec.ts` that notice each of these mistakes:

- it asks the wrong address, or not with `PUT`;
- the button can be clicked again while it saves;
- after success it doesn't say **Saved**;
- an answer with an error status counts as success;
- a lost connection isn't reported.

### hints
1. There are four situations: before the answer, a good answer, a bad answer, and none at all. Each of them is a test of its own.
2. Spy on the global fetch. For success answer with an ok response, click, flush, and check the text and with what fetch was called. For the time in between, let the spy return a promise that never settles, and check the disabled attribute. For the two failures answer with status 500, and reject.

### why
The status-500 test is the one most people forget, and it caught the mistake that is made most often with `fetch`.
