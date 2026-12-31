---
id: components
title: Components and templates
order: 1
minutes: 11
interviewWeight: 2
topics: [angular, angular components, angular templates, angular data binding]
---

## step start-here
title: What this lab runs, and a map of Angular
kind: read
minutes: 4

### concept
You know components, props, state and effects. This lab only teaches what Angular does **differently**, and why.

| React | Angular (version 22) |
|---|---|
| function component | a class with `@Component` |
| JSX | an HTML template, compiled ahead of time and type-checked |
| `useState` | `signal()` |
| `useMemo` | `computed()` |
| `useEffect` | `effect()`, and much more rarely |
| props | `input()` |
| callback props | `output()` |
| `children` | `<ng-content />` |
| context | dependency injection |
| React Router, a form library, a fetch library | all part of Angular |

The biggest difference: a React component is a function that runs **again** on every render. An Angular component is an object made **once**. Its fields live as long as it does, so there are no hook rules, no dependency arrays and no stale closures. Only the template's expressions are read again.

**What is real here.** Your code is compiled by Angular's own compiler, with strict templates, as `ng build` does. It is rendered by real Angular 22 into jsdom, a DOM without a screen. Checks look at the page, never at the text of your code.

**What is not.** There is no Angular CLI project, no dev server and no browser. Templates are written inline. Several files share one editor, each after a line like `// ==== file: job.ts ====`. HTTP requests are answered by Angular's testing backend, and time is virtual, so a 300 ms debounce takes no time.

So this lab teaches you to write and explain Angular. It is not experience of a production Angular app, and in an interview you should say which one you have.

**Old and new.** Many companies run Angular 12 to 19. The lessons teach today's way first (standalone components, signals, `@if`), and show the older way (NgModules, `*ngIf`, `@Input()`) where you will meet it. Lesson 13 is about that older code.

### interview
My front-end work is in React. Angular's ideas map well: components, inputs for props, signals for state, computed for useMemo. The main differences are that a component is a class instance that lives on instead of a function that runs again, that templates are compiled and type-checked, and that routing, forms, HTTP and dependency injection come with the framework.

### task
Read the map. Then go on: the next step is your first component.

## step first-component
title: State, bindings and events
kind: code
lang: typescript
check: script
minutes: 7

### concept
```ts
@Component({
  selector: 'app-counter',
  template: `
    <p class="total" [class.high]="count() > 9">{{ count() }}</p>
    <button type="button" [disabled]="count() === 0" (click)="reset()">Reset</button>
  `,
})
export class Counter {
  readonly count = signal(0);

  reset() {
    this.count.set(0);
  }
}
```

Four kinds of binding:

| Written | Direction | In React |
|---|---|---|
| `{{ value }}` | class → text | `{value}` |
| `[disabled]="expr"` | class → DOM property | `disabled={expr}` |
| `(click)="reset()"` | DOM event → class | `onClick={reset}` |
| `[(ngModel)]="name"` | both ways | `value` plus `onChange` |

- `[class.high]="…"` switches one class, `[style.width.px]="…"` one style.
- `[x]` sets a DOM **property**. For an attribute without a property use `[attr.aria-pressed]="…"`.
- `(click)="reset()"` is a **statement that runs on the event**, not a function you pass. That's why it has the brackets. `$event` is the event.
- A template sees only the class's members: no imports, no `window`.

A **signal** is a value you read by calling it, `count()`, and change with `set(value)` or `update(old => new)`. A template that reads it is updated when it changes.

### interview
Angular has interpolation, property binding with square brackets, event binding with round brackets, and two-way binding, which is only the two together. State goes in signals: I read one by calling it and change it with set or update, and Angular updates the templates that read it.

### task
Finish `JobCard`:

- the button's text is **Save**, and **Saved** once the job is saved; each click switches it;
- the `article` has the class `saved` while it is saved;
- the button has the attribute `aria-pressed` with `true` or `false`;
- the **Apply** button is disabled until the job is saved.

### hints
1. One signal is enough: is the job saved? The other three are read from it in the template.
2. Turn the signal over in a method with update, and call the method from the click binding. The text is a conditional expression in the interpolation. The class uses a class binding, aria-pressed an attribute binding, and Apply a property binding on disabled with the opposite of the signal.

### why
You changed one signal, and four places on the page followed. There was no re-render of a function: the class instance is the same one, and only the bindings were read again.
