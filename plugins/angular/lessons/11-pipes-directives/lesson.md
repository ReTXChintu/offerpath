---
id: pipes-directives
title: Pipes and directives
order: 11
minutes: 13
interviewWeight: 2
topics: [angular, angular pipes, angular pure pipe, angular directives, angular structural directives]
---

## step pipe
title: A pure pipe
kind: code
lang: typescript
check: script
minutes: 6

### concept
A pipe formats a value in a template: `{{ price | currency: 'EUR' }}`, `{{ sent | date: 'mediumDate' }}`. They can be chained, and take arguments after a colon. Built in: `date`, `currency`, `number`, `percent`, `json`, `slice`, `keyvalue`, `async`.

```ts
@Pipe({ name: 'initials' })
export class Initials implements PipeTransform {
  transform(name: string, max = 2): string {
    return name.split(' ').map((w) => w[0]).slice(0, max).join('');
  }
}
```

A pipe is **pure** by default: Angular calls `transform` only when the value or an argument is a different one (`Object.is`). So in a list of 500 rows a click elsewhere costs 500 comparisons, not 500 calls. A **method** in the template is called every time.

The other side of it: push into an array, and a pure pipe that got the array does nothing. `pure: false` runs it on every check, which is how `async` works and why it should stay rare. For filtering and sorting use `computed`; Angular has no filter pipe on purpose.

In React you would write a function call in JSX, and `useMemo` if it is slow.

### interview
A pipe transforms a value for display. Pure pipes, the default, run only when their input or an argument changes by reference, so they are cheap in long lists, unlike a method call in the template, which runs on every check. Impure pipes run on every check, so I avoid them, and I filter and sort in a computed.

### task
The template calls the method `age()` for each row on every check. Replace it by a pipe `since`, in this form: `{{ a.sent | since: today }}`

- **today**, **yesterday**, or **5 days ago**: `daysBetween` is given and counts its calls;
- typing into the note must not calculate anything.

### hints
1. The rows' dates don't change when you type. Which kind of template expression notices that by itself?
2. Write a class with the Pipe decorator and the name since. Its transform takes the date and today's date, calls daysBetween once, and returns one of the three texts. Put the class into the component's imports and use it instead of the method.

### why
Three rows, three calls, and none for the note. The method had to run, because Angular can't know what it depends on. A pipe says it: these two arguments.

## step directive
title: Behaviour for any element
kind: code
lang: typescript
check: script
minutes: 7

### concept
A **directive** is a component without a template: a class that sits on an element that is already there. Where React has a custom hook with a `ref`, Angular often has a directive.

```ts
@Directive({
  selector: '[appCountChars]',
  host: {
    '(input)': 'count($any($event.target).value)',
    '[attr.data-length]': 'length()',
  },
})
export class CountChars {
  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef);
  readonly appCountChars = input(100); // <input [appCountChars]="80">
  …
}
```

- `host` binds events, properties, classes and attributes of the element. `'(window:resize)'` and `'(document:keydown.escape)'` listen further out. Angular removes the listeners with the element.
- In older code the same is written with `@HostListener('input', ['$event'])` and `@HostBinding('class.on')`.
- An input with the selector's name takes the value of the attribute.

**Structural** directives have a star: `*ngIf="ready"` is short for `<ng-template [ngIf]="ready">…</ng-template>`. The directive gets that template and decides whether and how often to render it. You will write one rarely now, for something like `*appHasRole="'admin'"`.

`hostDirectives` in a component or directive adds other directives to it, without the user writing them.

### interview
An attribute directive adds behaviour to an existing element, like autofocus or closing on an outside click; a component is a directive with a template. I bind the element's events with host, which also cleans them up. A structural directive, the ones with a star, gets a template and decides if and how often it is rendered; most of those cases are built-in blocks now.

### task
Write the directive `ClickOutside`: `<div class="menu" (appClickOutside)="close()">`. It emits when the user clicks anywhere **outside** its element.

- A click on the element, or on anything in it, emits nothing.
- After the element is gone, nobody listens any more.

`FilterMenu` uses it already. Its button lies outside the menu.

### hints
1. Clicks outside don't reach the element. Which object sees every click, and how do you find out whether the click came from inside?
2. In host bind the click event of the document to a method. The method asks the injected element whether it contains the event's target, and emits the output if it doesn't. The output is named like the selector.

### why
`host` listened on the document only while the menu was on the page, so there was nothing to remove by hand. The `useEffect` with `addEventListener` and its clean-up has no counterpart here, because Angular does it.
