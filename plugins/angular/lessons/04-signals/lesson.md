---
id: signals
title: Signals, computed and effect
order: 4
minutes: 22
interviewWeight: 3
topics: [angular, angular signals, angular computed, angular effect, angular linkedsignal]
---

## step computed
title: Derive, don't store
kind: code
lang: typescript
check: script
minutes: 6

### concept
```ts
readonly price = signal(20);
readonly amount = signal(3);
readonly total = computed(() => this.price() * this.amount());
```

`computed` is `useMemo` without the dependency list. While the function runs, Angular notes which signals it reads. It is:

- **lazy**: it runs when somebody first reads it;
- **cached**: read it a hundred times, and it runs again only after a signal it read has changed;
- **dynamic**: in `a() ? b() : 0`, `b` is a dependency only while `a()` is true;
- **read-only**, and it must be pure: writing a signal in it is an error (NG0600).

The mistake to look for in reviews is a **method called from the template**, `{{ total() }}` where `total()` is an ordinary method. It looks the same as a signal and runs on **every** check of the component, whatever changed.

A signal tells its readers only if the new value differs by `Object.is`. A computed that comes to the same value stops the update there.

### interview
computed derives a value from other signals. It tracks what it reads by itself, runs lazily and caches the result until one of those signals changes. So I replace methods in templates and hand-synchronised fields by computed. It has to be pure; side effects belong in event handlers or, rarely, in an effect.

### task
`JobSearch` filters 3 jobs, but imagine 3,000. `filterJobs` counts its own calls in `stats`. The method `visible()` is called twice in the template, and again when you only type a note.

Make the list filter **once** per change of the query, and not at all when the note changes. The page stays as it is.

### hints
1. visible is a method, so nothing remembers its result. Which signals does the result depend on?
2. Turn the method into a field made with computed that returns the same call of filterJobs. The template already calls it with brackets, so it needs no change.

### why
The computed read `jobs` and `query`, so only those can make it run again. The two reads in the template shared one result, and the note is none of its business.

## step mutation
title: The list changed, but who noticed?
kind: predict
minutes: 4
answer: 2

### concept
A signal holds a **reference**. It tells its readers when `set` or `update` gives it a value that is not the same one (`Object.is`). Changing the array *inside* tells nobody. It is the rule you know from React state, and it needs the same answer: a new array or object.

```ts
this.items.update((list) => [...list, item]); // everybody hears it
```

What makes it confusing: Angular may check the template for **another** reason. A click handler in a component always marks that component to be checked, and then its template reads the mutated array again. The bug hides until somebody reads the value through a `computed`, an `effect` or a child's input.

### interview
Signals compare by reference, so mutating an array inside a signal notifies nobody. It can still look right, because a click marks the component dirty and the template reads the array again, while computed values and child inputs stay old. So I treat signal values as immutable and always set a new array or object.

### task
```ts
@Component({
  selector: 'app-skills',
  template: `
    <button type="button" (click)="add()">Add</button>
    <p>{{ skills().length }} / {{ total() }}</p>
  `,
})
export class Skills {
  readonly skills = signal(['TypeScript']);
  readonly total = computed(() => this.skills().length);

  add() {
    this.skills().push('Angular');
  }
}
```

The page shows `1 / 1`. What does it show after one click on **Add**?

### choices
1. `1 / 1`: nobody was told, so nothing is updated
2. `2 / 2`: the click makes Angular check everything again
3. `2 / 1`: the template reads the array again, the computed doesn't run
4. An error: the value in a signal can't be changed

### why
The click marked `Skills` to be checked, so its template ran and read the length of the mutated array: 2. `skills` never got a new value, so the cached `total` is still valid as far as Angular knows: 1.

## step linked
title: State that follows other state
kind: code
lang: typescript
check: script
minutes: 6

### concept
Sometimes a value is derived **and** changed by the user: the chosen shipping method starts as the first one, the user picks another, and a new country brings new methods.

The reflex from React is an effect that copies: "when the options change, set the selection". In Angular that is wrong for the same reasons. The effect runs **later**, so for a moment the old selection stands beside the new options, and the reader has to find out who writes what.

`linkedSignal` is a writable signal with a rule for starting over:

```ts
readonly method = linkedSignal(() => this.methods()[0]); // reset whenever methods changes
this.method.set(other); // until then the user's choice stays
```

The long form sees the previous state, to keep the choice when it is still possible:

```ts
readonly method = linkedSignal<Method[], Method>({
  source: this.methods,
  computation: (methods, previous) =>
    methods.find((m) => m.id === previous?.value.id) ?? methods[0],
});
```

### interview
When a value is derived but the user can also change it, such as a selection that resets with its options, I use linkedSignal, not an effect that copies state. It is up to date at once, so there is no moment with a mismatched pair, and the previous value is available to keep a choice that is still valid.

### task
`CityPicker` copies state in an `effect`. Right after a change of the country, `city()` is still the old country's city.

Replace the effect. `city` must

- be right **immediately** after `country` changes: the new country's first city;
- stay writable (the buttons choose a city);
- keep the chosen city if the new country's list has it too (Remote is in both).

### hints
1. The effect is the problem, not its timing. Which kind of signal can be written and starts over from another one?
2. Make city a linkedSignal in its long form: the source is the cities, and the computation looks for the previous value in the new list, and otherwise takes the first. Then remove the effect.

### why
There is no second step any more: reading `city()` right after changing the country already gives a city of that country. And there is one place that says how the choice follows the list.

## step effect
title: What an effect is for
kind: code
lang: typescript
check: script
minutes: 6

### concept
An `effect` runs a function when the signals it read have changed. It is for leaving Angular's world: storage, the page title, a chart library, analytics.

```ts
constructor() {
  effect((onCleanup) => {
    const socket = connect(this.room()); // tracked: runs again for a new room
    onCleanup(() => socket.close()); // before the next run, and when the component goes
  });
}
```

Compared with `useEffect`:

- no dependency list: **every signal read while it runs** is one. After an `await`, or in a callback, nothing is tracked any more.
- to read without depending on it: `untracked(() => this.user())`;
- it runs asynchronously, after the change, during Angular's next pass;
- it must be created in an injection context (a constructor or a field), and it ends with its component.

**Not** for: deriving state (`computed`), resetting state (`linkedSignal`), loading data (`resource`, or RxJS), or reacting to a click (the handler). If an effect sets a signal, look twice.

### interview
I use effects only to sync signals with something outside Angular, like localStorage or a chart, with onCleanup for the clean-up. Dependencies are tracked by reading, and untracked reads without subscribing. For derived state I use computed or linkedSignal, because copying state in an effect gives an extra pass and moments with inconsistent data.

### task
Save the letter as a draft while it is written, in the constructor of `LetterEditor`:

- 500 ms after the **last** change of `text`, call `drafts.save(text)` with the newest text;
- nothing is saved after the editor is gone;
- when saving, add the reviewer's name: `drafts.save(text, reviewer)`. A new `reviewer` alone must **not** save.

`Drafts` is given. (Time in the checks is virtual.)

### hints
1. Every new text should cancel the save that is still waiting. Effects have a place for that. And which of the two signals may start the effect?
2. In an effect read the text first, then start a timeout of 500 ms that saves, and clear it in the clean-up function. Read the reviewer inside the timeout's callback, or with untracked, so the effect doesn't depend on it.

### why
The clean-up ran before each new run and when the component was destroyed, so one timer at most was ever waiting. The callback of the timer read `reviewer` outside the tracked part, so a new reviewer started nothing.
