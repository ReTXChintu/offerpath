---
id: dependency-injection
title: "inject(): services, tokens and shared state"
order: 6
minutes: 19
interviewWeight: 3
topics: [angular, angular dependency injection, angular services, angular injection token, angular state management]
---

## step store
title: Shared state lives in a service
kind: code
lang: typescript
check: script
minutes: 7

### concept
React shares state by lifting it up, with context, or with a store library. Angular has **services**: classes the framework creates once and hands to whoever asks.

```ts
@Service() // one instance for the app
export class Basket {
  private readonly _items = signal<Item[]>([]);
  readonly items = this._items.asReadonly();
  readonly total = computed(() => this._items().reduce((sum, i) => sum + i.price, 0));

  add(item: Item) {
    this._items.update((items) => [...items, item]);
  }
}

export class Checkout {
  private readonly basket = inject(Basket);
}
```

- `@Service()` is new in version 22. Everywhere else you will read `@Injectable({ providedIn: 'root' })`, which means the same and also allows constructor parameters: `constructor(private basket: Basket) {}`.
- `inject()` works only while Angular creates something: in a field, a constructor, a factory, a guard. Called later, in a click handler, it throws **NG0203**.
- A private writable signal, public read-only ones and methods: that is a small store. Components can read everything and change nothing behind its back.
- Unlike context, a change doesn't touch every consumer: only templates that read the changed signal are checked.

For large apps there are NgRx (Redux ideas, with actions and reducers) and NgRx SignalStore. Start with a service.

### interview
Shared state goes in an injectable service that is a singleton. It holds a private writable signal, exposes read-only signals and computed values, and changes state only through methods. Components inject it, so there is no prop drilling, and only the templates that read a changed signal are updated. I'd bring in NgRx when many people need strict conventions and traceable actions.

### task
`SavedJobs` should be the one owner of the saved ids. Finish it, and use it in both components:

- `ids` is readable from outside but has no `set`; `count` is derived;
- `toggle(id)` adds an id or takes it out;
- `SaveButton` shows **Save** or **Saved** for its `jobId` and toggles it;
- `HeaderBadge` shows the count.

### hints
1. Who may change the list? Only the service. The components ask it to, and read the result.
2. In the service keep a private signal of numbers, expose it with asReadonly, and derive count with computed. Toggle filters the id out if it is there, and otherwise adds it in a new array. Both components get the service with inject; the button compares its input with the ids in a computed.

### why
Two components that know nothing about each other showed the same state, because both asked for the same service and got the same instance.

## step token
title: Inject something that is not a class
kind: code
lang: typescript
check: script
minutes: 6

### concept
A class is its own key. For a value, a function or an interface you make one:

```ts
export const PAGE_SIZE = new InjectionToken<number>('PAGE_SIZE', { factory: () => 20 });

size = inject(PAGE_SIZE); // 20, unless somebody provides another
```

```ts
providers: [{ provide: PAGE_SIZE, useValue: 50 }]
```

| Recipe | Gives |
|---|---|
| `useValue` | this value |
| `useClass` | an instance of another class |
| `useFactory` | what the function returns; it may call `inject()` |
| `useExisting` | the instance another token has |

The `factory` in the token is the default, so nobody has to provide it. Without one, `inject` throws **NG0201: No provider found**, unless you ask with `inject(TOKEN, { optional: true })`.

With `multi: true` many providers add to one token and you inject an array. That's how older interceptors and `NG_VALIDATORS` are registered.

What this buys: the code names **what** it needs and not where it comes from. A test, a story or another customer's build provides another one.

### interview
For anything that isn't a class I make an InjectionToken, with a type and usually a factory as the default. It can be overridden with useValue, useClass, useFactory or useExisting, for the app, a route or one component. I inject the clock, the configuration and browser objects like that, so tests don't need global mocks.

### task
`DeadlineBadge` calls `Date.now()` and has a fixed limit of 3 days, so nobody can test it or change it. Declare and use two tokens:

- `NOW`: a **function** that returns the time in milliseconds; by default the real clock;
- `WARN_DAYS`: a number; by default 3.

The badge's text stays: **urgent** when the deadline is at most `WARN_DAYS` days away, else **ok**.

### hints
1. Both need a default, so no page that uses the badge has to change. Where can a token carry one? And note that NOW gives a function, not a time.
2. Make two InjectionTokens with a factory: the one for NOW returns an arrow function that asks Date for the time, the other returns 3. In the component inject both as fields, call the first where Date.now was, and compare with the second.

### why
The checks set the date to a fixed day and the limit to 10 without touching your component or the global `Date`. That is the whole point of asking for things.

## step own-instance
title: One instance, or one each?
kind: code
lang: typescript
check: script
minutes: 6

### concept
Injectors form a tree, beside the component tree. `inject(X)` asks the component's own injector, then its parents', then the route's, then the app's (**root**), and takes the first that has a provider.

```ts
@Component({
  selector: 'app-dialog',
  providers: [DialogState], // a new DialogState for each <app-dialog>
  …
})
```

Everything **inside** that component gets the same instance, and it is destroyed with the component (its `ngOnDestroy` runs then).

| Provided in | Instances | Good for |
|---|---|---|
| root | one | the user, HTTP services, app state |
| a route's `providers` | one for that part of the app | a feature's store |
| a component's `providers` | one for each component instance | a form, a wizard, an undo history |

Going the other way by accident is a classic bug: someone adds a root service to a component's `providers` "because it didn't work", and now there are two, each with half of the state.

`inject(X, { self: true })` looks only here, `{ skipSelf: true }` starts at the parent, `{ optional: true }` gives `null` instead of an error.

### interview
A lookup starts in the component's injector and goes up to root. A service in root is a singleton; in a component's providers every instance of that component gets its own, shared with its children and destroyed with it. I use that for state that belongs to one widget. If a singleton seems to lose its state, I look for a second provider in some component.

### task
The page has two `LetterEditor`s, and **Undo** in one takes back what was written in the other: they share one `History`.

Give each editor its own `History`. The editor's `UndoButton` must use the same one as the editor around it.

### hints
1. History has one instance for the whole app. Which component should be the place where a new one begins?
2. Provide History in the metadata of LetterEditor. Not in UndoButton as well, or the button gets a third, empty one.

### why
Each editor's injector now has a `History`. The button inside it has none of its own, so its lookup went one level up and found the editor's.
