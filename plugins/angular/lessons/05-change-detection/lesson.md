---
id: change-detection
title: Change detection and OnPush
order: 5
minutes: 16
interviewWeight: 3
topics: [angular, angular change detection, angular onpush, angular zoneless, angular zone.js, expressionchangedafterithasbeenchecked]
---

## step who-is-checked
title: Which components are checked?
kind: predict
minutes: 5
answer: 1

### concept
React re-renders a component and everything below it, unless `memo` stops it. Angular never runs your class again. It **checks**: it walks the component tree, reads each template's expressions and updates the DOM where a value differs. Two questions follow.

**What starts a pass?** Since version 21 Angular is *zoneless*: a pass is scheduled by a signal that a template reads, an event listener in a template, a changed input, the `async` pipe, or `markForCheck()`. Before that, the library **zone.js** patched `setTimeout`, promises and DOM events, and started a pass after every one of them.

**Which components are checked in it?**

| Strategy | A component is checked |
|---|---|
| `OnPush` (the default since version 22) | only when it is **marked**: an input got a new value, an event was handled in it, a signal in its template changed, `markForCheck()` |
| `Eager` (called `Default` before version 22) | every time the pass reaches it |

- A pass goes from the top down. A component that is not marked is skipped, together with the `Eager` ones below it.
- "New value" means another reference, as with `memo`.
- In existing code you will see `ChangeDetectionStrategy.OnPush` written out, because it wasn't the default.

### interview
Change detection walks the component tree and compares template expressions. With OnPush, a component is checked only when an input reference changes, an event is handled in it, a signal it reads changes, or it is marked by hand. Since version 22 that's the default, and the old behaviour is called Eager. Angular is also zoneless by default now: signals and events schedule the pass instead of zone.js.

### task
```ts
@Component({ selector: 'app-logo', template: `<b>JobTrack</b>` })
export class Logo {}

@Component({ selector: 'app-row', template: `<i>{{ name() }}</i>` })
export class Row {
  readonly name = input('');
}

@Component({
  selector: 'app-news',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<p>News</p>`,
})
export class News {}

@Component({
  selector: 'app-root',
  imports: [Logo, Row, News],
  template: `
    <button type="button" (click)="n.set(n() + 1)">{{ n() }}</button>
    <app-logo />
    <app-row name="fixed" />
    <app-row [name]="'row ' + n()" />
    <app-news />
  `,
})
export class App {
  readonly n = signal(0);
}
```

Angular 22, no zone.js. The page is up, and the button is clicked once. Which templates are checked?

### choices
1. `App` only: the signal is read nowhere else
2. `App`, the second `Row` and `News`
3. `App`, both `Row`s and `News`
4. All of them: a pass always checks the whole tree

### why
`App` handled the event and reads the signal. The second `Row` got a new input. `News` is `Eager` and its parent was checked, so it is checked for nothing. The first `Row` and `Logo` are `OnPush` and nothing about them changed.

## step stale-view
title: The value changed, the page didn't
kind: code
lang: typescript
check: script
minutes: 5

### concept
A plain field is invisible to Angular:

```ts
price = 0;
constructor() {
  feed.subscribe((p) => (this.price = p)); // a new value, and nobody knows
}
```

It *seems* to work when something else marks the component, a click for example, because the template then reads the field again. In an application with zone.js and `Default` components it always worked, since zone.js started a pass after every callback. That is what breaks when such code moves to `OnPush` or to zoneless.

What tells Angular:

1. **A signal.** `price = signal(0)`, `price.set(p)`. The template that reads it is marked, wherever the change came from.
2. The `async` pipe on an observable (lesson 7).
3. By hand, in old code: inject `ChangeDetectorRef` and call `markForCheck()` after the change.

`detectChanges()` checks this component right now, and throws if the view is already destroyed. It is rarely the right answer.

### interview
If the data is right in the debugger and old on the page, the component wasn't marked: a plain field was changed in a timer, a socket callback or a third-party library. The clean fix is to keep that state in a signal. In older OnPush code I call markForCheck after the change, and I avoid detectChanges.

### task
`PriceTicker` gets prices from `PriceFeed`, which calls back whenever it likes. The field changes, the page keeps showing 100.

Make the page follow the feed. `PriceFeed` is given; leave it as it is.

### hints
1. Angular has no way to see that a plain field was assigned. Which kind of field tells it?
2. Make price a signal that starts at 100, set it in the callback, and call it in the template.

### why
Nobody clicked, and no input changed. The signal told the template that reads it, and only that component was checked.

## step after-checked
title: "\"Expression has changed after it was checked\""
kind: code
lang: typescript
check: script
minutes: 6

### concept
The best known Angular error, **NG0100**. A pass goes from parent to child, once. In development Angular then compares again, and complains if a value it has already written to the page differs now:

```text
parent's template checked: title is "Loading"
  child is created, and in ngOnInit it changes the parent's title
second look: title is "Profile"  →  NG0100
```

So the data flowed **upwards during the pass**. The page shows the old value until something else causes a pass. In production there is no second look: no error, only a stale page.

What people try is `setTimeout` or `detectChanges()`, which hides it. What fixes it:

- **derive it in the parent.** Usually the parent already has what it needs to know the title.
- keep it in a **signal**. A signal set during a pass marks its readers again, and Angular goes round once more. That's correct, at the price of an extra pass.
- set it **before** the template is checked: in the constructor or where the data is loaded.

An `OnPush` component that isn't marked doesn't even get the second look, so there you may find only the stale page.

### interview
NG0100 means a value that was already rendered was changed later in the same change detection pass, typically a child that changes its parent's state in ngOnInit or ngAfterViewInit. I don't hide it with setTimeout. I derive the value in the parent, move the change earlier, or put it in a signal, so the flow goes one way again.

### task
This is older code, so both components are `Eager`. `ProfileStep` tells `Wizard` its title in `ngOnInit`, and the page keeps saying **Loading**, with an NG0100 in the console.

Repair it so that the page says **Profile (step 1)** at once, without an error. How is up to you, but no timers.

### hints
1. The heading is written before the child exists. Either the heading's value must be able to announce a change, or the parent must not need the child to know it.
2. The small repair: make the title in Wizard a signal, call it in the template and set it in the handler. The better design: keep the title where Wizard already knows the step, and drop the output.

### why
With a signal the change during the pass marked `Wizard` again, and Angular made a second round before it was done. If you moved the title into the parent, there was nothing to announce in the first place.
