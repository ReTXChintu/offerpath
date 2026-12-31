---
id: inputs-outputs
title: Inputs, outputs and projected content
order: 3
minutes: 18
interviewWeight: 3
topics: [angular, angular inputs and outputs, angular content projection, angular component communication]
---

## step input-output
title: Down with inputs, up with outputs
kind: code
lang: typescript
check: script
minutes: 6

### concept
In React everything goes through props, functions too. Angular has two channels:

```ts
@Component({
  selector: 'app-price',
  template: `<button type="button" (click)="bought.emit(amount())">{{ amount() }} {{ currency() }}</button>`,
})
export class Price {
  readonly amount = input.required<number>();
  readonly currency = input('EUR'); // optional, with a default
  readonly bought = output<number>();
}
```

```html
<app-price [amount]="total()" (bought)="pay($event)" />
```

- An `input()` is a **read-only signal**. The child can't assign it, and `computed()` can use it.
- Forgetting a required input is a compile error in the parent's template.
- `output()` is an event. `$event` in the parent is the emitted value. Component outputs do **not bubble** through the DOM.
- `input(false, { transform: booleanAttribute })` lets the parent write only `<app-x disabled />`.
- The parent's component lists `Price` in its `imports`; that's what makes the tag known.

**The older way:** `@Input() amount = 0;`, `@Input({ required: true })`, `@Output() bought = new EventEmitter<number>()`. Those inputs are plain fields, so reacting to a change needed `ngOnChanges` or a setter. With signal inputs it is a `computed`.

### interview
Data goes down through inputs and events come up through outputs. A modern input is a read-only signal, so derived values are computed instead of ngOnChanges, and required inputs are checked at compile time. Outputs are typed events that don't bubble; for anything further away than a parent I use a shared service.

### task
`ApplicationRow` shows one application, but has nothing to show and no way to say anything. Finish both components:

- the row takes a required input `application`, and has an output `archived` that gives the application's **id** when its button is pressed;
- `ApplicationList` renders one row per application and removes an archived one from its list.

### hints
1. The row must not remove anything itself: it only says which application was archived. Who owns the list?
2. In the row, declare a required input of the type Application and an output of number, and emit the id on the button's click. In the list, add the row to imports, use it in the for block with a property binding and an event binding, and in the handler filter the signal's array.

### why
The row knows nothing about lists, so any page can use it. The state has one owner, as in React, and the event told that owner what happened.

## step projection
title: "Children: content projection"
kind: code
lang: typescript
check: script
minutes: 6

### concept
React passes `children`, and other slots as props with JSX in them. Angular **projects** what stands between the tags:

```ts
@Component({
  selector: 'app-dialog',
  template: `
    <h2><ng-content select="[dialog-title]">Notice</ng-content></h2>
    <div class="body"><ng-content /></div>
  `,
})
export class Dialog {}
```

```html
<app-dialog>
  <span dialog-title>Delete it?</span>
  <p>This can't be undone.</p>
</app-dialog>
```

- `select` takes a CSS selector: an attribute, a class or a tag. `<ng-content />` without one takes the rest.
- What is written **inside** `<ng-content>…</ng-content>` is the fallback when nothing matches.
- The content belongs to the **parent**. Its expressions use the parent's class, and its styles are the parent's.
- It is created even if the slot sits in an `@if` that is false. Projection moves nodes, it doesn't delay them. To render later or many times, take a `<ng-template>` and `ngTemplateOutlet`: that is Angular's render prop.

### interview
Content projection is Angular's children: ng-content marks the place, and with select I make named slots, with fallback content inside the tag. The projected content belongs to the parent and is created even if the slot isn't shown. When the child must decide whether or how often to render it, I pass an ng-template instead, like a render prop.

### task
Build `Panel` with three places:

- inside the `<header>`: the content marked with the attribute `panel-title`, or the text **Untitled** if there is none;
- inside `<div class="body">`: everything that has no other place;
- inside the `<footer>`: the content marked `panel-actions`.

### hints
1. Three marks in the template, two of them with a filter. The one without a filter takes what the others leave.
2. Use ng-content with a select on the attribute panel-title in the header, with the word Untitled between its tags, a plain ng-content in the body, and one that selects panel-actions in the footer.

### why
`Panel` can hold anything without knowing it. The third check changed a value of the **parent**, and the projected text followed, because that text is part of the parent's template.

## step model
title: "Two-way binding is an input and an output"
kind: code
lang: typescript
check: script
minutes: 6

### concept
`[(value)]="rating"`, the "banana in a box", looks like magic. It is short for two bindings you know:

```html
<app-stars [value]="rating()" (valueChange)="rating.set($event)" />
<app-stars [(value)]="rating" />
```

So a component supports it when it has an input `value` **and** an output `valueChange`. `model()` declares both:

```ts
export class Stars {
  readonly value = model(0); // model.required<number>() if it must be given

  choose(n: number) {
    this.value.set(n); // writable, and it emits valueChange
  }
}
```

`[(value)]="rating"` takes the signal **itself**, without calling it.

Use `model` for controls: a rating, a date picker, an open/closed panel. For everything else an input and an event with a real name (`archived`, `picked`) say more. A parent that never learns *why* a value changed is as hard to follow here as in any two-way framework.

On native fields, `[(ngModel)]="name"` from `FormsModule` does the same for `<input>`.

### interview
Two-way binding is only a property binding plus an event binding with the same name and the suffix Change. model() declares that pair as one writable signal. I use it for form-like controls, and keep one-way inputs and named outputs for the rest, so the data flow stays easy to follow.

### task
`SearchBox` keeps its own text, so the parent never sees it. Make its `query` a two-way property:

- `<app-search-box [(query)]="q" />` works in both directions;
- its **Clear** button empties the text, for the parent as well.

The parent `JobsPage` is given; leave it as it is.

### hints
1. The parent already uses the two-way form. What must the child declare for it, instead of a private signal?
2. Declare query as a model of string. The input's value is bound to it, the input event sets it from the event's target, and Clear sets it to an empty string.

### why
The parent's signal and the child's model always hold the same value, and there is no code in the parent for it.
