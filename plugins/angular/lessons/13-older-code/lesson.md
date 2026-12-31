---
id: older-code
title: "NgModules, migration and slow pages"
order: 13
minutes: 18
interviewWeight: 3
topics: [angular, angular ngmodule, angular standalone components, angular migration, angular performance]
---

## step ngmodule
title: "Read an NgModule: is not a known element"
kind: predict
minutes: 5
answer: 2

### concept
Until version 14 a component could not import what its template uses. A **module** did it for a group:

```ts
@NgModule({
  declarations: [ReportPage, ReportRow],   // the components that belong to this module
  imports: [CommonModule, SharedModule],   // modules whose exports their templates may use
  exports: [ReportPage],                   // what others see when they import this module
  providers: [ReportApi],                  // services, for the app
})
export class ReportsModule {}
```

- A component is **declared** in exactly one module.
- Its template sees what the same module declares, plus what the **imported** modules **export**.
- The app starts with `platformBrowser().bootstrapModule(AppModule)`, and `RouterModule.forRoot(routes)` stands where `provideRouter(routes)` is now.
- Since version 19 a component is standalone unless it says `standalone: false`. Before that it was the other way round: older standalone components say `standalone: true`.

Both worlds mix. A module can import a standalone component as if it were a module, and a standalone component can import a module. That is why migrating step by step works.

### interview
An NgModule groups components: they are declared in it, and their templates can use what it declares plus what its imported modules export. "Is not a known element" nearly always means a missing import or a missing export. Since version 19 components are standalone by default and import what they need themselves, which also makes lazy loading per component possible.

### task
```ts
@Component({ selector: 'app-avatar', standalone: false, template: `<img alt="" />` })
export class Avatar {}

@NgModule({ declarations: [Avatar] })
export class SharedModule {}

@Component({ selector: 'app-profile', standalone: false, template: `<app-avatar />` })
export class Profile {}

@NgModule({ declarations: [Profile], imports: [SharedModule] })
export class ProfileModule {}
```

The build says: **'app-avatar' is not a known element** (NG8001). What is the right repair?

### choices
1. Add `Avatar` to the `declarations` of `ProfileModule` as well
2. Add `Avatar` to the `providers` of `SharedModule`
3. Add `Avatar` to the `exports` of `SharedModule`
4. Add `CommonModule` to the `imports` of `ProfileModule`

### why
`ProfileModule` imports `SharedModule`, but a module only gives away what it exports. Declaring `Avatar` in a second module is an error of its own (NG6007), and `providers` is for services.

## step migrate
title: Bring an old component up to date
kind: code
lang: typescript
check: script
minutes: 8

### concept
What an old component looks like, and what each part becomes:

| Then | Now |
|---|---|
| `standalone: false`, an `NgModule` | `imports` in the component |
| `*ngIf`, `*ngFor`, `trackBy` | `@if`, `@for … track` |
| `@Input() x`, `ngOnChanges` | `input()`, `computed()` |
| `@Output() x = new EventEmitter()` | `output()` |
| `constructor(private api: Api)` | `inject(Api)` |
| a `BehaviorSubject` in a service, `async` | a signal |
| `ChangeDetectorRef.markForCheck()` | nothing, once the state is a signal |

Nobody does this by hand for a whole app. The CLI has schematics: `ng generate @angular/core:standalone`, `:control-flow`, `:signal-input-migration`, `:output-migration`, `:inject`, or `ng update` for a new version, **one major version at a time**.

An order that works: update version by version with green tests, then standalone, control flow, signals where state is shared, `OnPush` everywhere, and zoneless **last**. Zone.js can only go when no component relies on plain fields that change behind Angular's back.

### interview
I'd migrate step by step: ng update one major at a time with the tests green, then the schematics for standalone components, the new control flow and signal inputs, feature by feature, because old and new can live together. Moving to OnPush finds the components that change plain fields silently, and only then would I remove zone.js.

### task
`StatusSummary` works, but only inside `LegacyModule`. Bring it up to date with the **same behaviour**:

- it can be imported directly by other components, and the module is gone;
- its inputs are signal inputs, and what `ngOnChanges` calculated is derived;
- its template uses the built-in control flow.

### hints
1. Go through the table line by line. The compiler is a good guide: remove one old part, and it tells you what is missing now.
2. Remove the module and the standalone line. Make applications and status signal inputs and matching a computed of the two, then drop ngOnChanges. Turn the event emitter into an output, and the two star directives into an if block with an else and a for block that tracks the id. The template now has to call the signals.

### why
The page is the same, and about ten lines are gone. The bug that `ngOnChanges` invites, forgetting to recalculate for one of the inputs, can't be written any more.

## step slow-list
title: Where does the time go?
kind: predict
minutes: 5
answer: 3

### concept
When an Angular page is slow, look at **what runs per change**. Angular DevTools has a profiler that shows which components are checked, and how long each takes.

While it runs:

- `track` by id, so rows are moved and not built again;
- no methods in templates: `computed`, or a pure pipe;
- keep fast-changing state in a **small component of its own**. Only the component whose signal changed is checked;
- a list of thousands: render only what is visible (`cdk-virtual-scroll-viewport` from the Angular CDK), or pages;
- `debounceTime` for typing.

While it loads:

- lazy routes, and `@defer` for heavy parts;
- `NgOptimizedImage` (`ngSrc`): lazy images, priority for the largest one, fixed sizes against layout shift;
- budgets in `angular.json`, which fail the build when the bundle grows;
- server-side rendering with hydration, for the first paint and for search engines.

In a zone.js app also: `NgZone.runOutsideAngular()` for things like `mousemove`, which otherwise start a check each time.

### interview
I measure first with the Angular DevTools profiler. Typical causes are methods called in templates, lists without a good track, and one big component that holds fast-changing state. So I use computed or pure pipes, split off the busy part, and virtualise long lists. For load time I use lazy routes, @defer, NgOptimizedImage and bundle budgets.

### task
```ts
@Component({
  selector: 'app-candidates',
  template: `
    <input (input)="note.set($any($event.target).value)" />
    <p>{{ note() }}</p>
    @for (c of candidates(); track c.id) {
      <li>{{ c.name }}: {{ score(c) }}</li>
    }
  `,
})
export class Candidates {
  readonly note = signal('');
  readonly candidates = signal(loadCandidates()); // 5,000 of them
  score(c: Candidate) { … } // takes 0.05 ms
}
```

Typing in the field is slow. How often does `score` run for **one** key, and what is the best first repair?

### choices
1. Never: only `note` changed. The slow part is the `<input>`, so debounce it
2. Once for each visible row, about 20 times. Use virtual scrolling
3. 5,000 times, because `track` is wrong. Track the object instead of the id
4. 5,000 times: the whole template is checked. Use a pure pipe, or a computed list with the scores

### why
The template read `note`, so this component is checked, with every expression in it, and a method call can't be skipped: 5,000 × 0.05 ms is 250 ms per key. A pure pipe sees the same `c` as before and doesn't run. Moving the note into a component of its own would help as well.
