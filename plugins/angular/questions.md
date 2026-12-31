# Angular interview questions

Short model answers. Say them in your own words, and only claim experience you have: this lab is practice, not a production Angular app.

## Components and templates

### 1. You know React. What is different in Angular?
Angular is a complete framework: routing, forms, HTTP, dependency injection and testing come with it, so projects look alike. A component is a class instance that lives on, not a function that runs again, so there are no hook rules or dependency arrays. Templates are HTML with bindings, compiled ahead of time and type-checked. State is in signals, and Angular updates the templates that read them.

### 2. Which kinds of data binding are there?
Interpolation for text, property binding with square brackets, event binding with round brackets, and two-way binding with both. Two-way binding is only a shorthand: an input plus an output with the same name and the suffix Change. Square brackets set a DOM property; for an attribute without one, such as aria-pressed, I write attr. in front.

### 3. What is a standalone component?
A component that lists what its template needs in its own imports and belongs to no NgModule. Since version 19 that's the default. Before, components were declared in modules, and "is not a known element" usually meant that a module didn't import or didn't export something. Both can be mixed, so a migration can go step by step.

### 4. Why does @for require track?
It tells Angular which item is which between two versions of the list, like React's key. With an id, rows are moved and keep their focus, typed text and child state. With the index, that state lands on the wrong row after a sort or delete. With the object itself, a refetch rebuilds every row, because the objects are new.

### 5. What does @defer do?
It loads a part of a template later. The compiler puts components used only inside the block into their own bundle, and a trigger such as viewport, interaction or idle loads it, with blocks for placeholder, loading and error. It only works if the component is in its own file and nothing else imports it normally.

### 6. What is content projection?
Angular's version of children. ng-content marks the place, and with select I get named slots, with fallback content between the tags. The projected content belongs to the parent and is created even if the slot isn't shown. If the child has to decide whether or how often to render it, I pass an ng-template.

## Signals and change detection

### 7. signal, computed, effect: when do you use which?
signal for state I set, computed for everything that can be derived from it, and effect only to sync with something outside Angular, such as storage or a chart library. computed is lazy, cached and pure. If I find an effect that sets another signal, I look for a computed or a linkedSignal instead.

### 8. How does change detection work, and what does OnPush change?
Angular walks the component tree and compares the values of the template expressions with the last ones. An OnPush component is skipped unless an input has a new reference, an event was handled in it, a signal it reads changed, or it was marked for check. Since version 22 OnPush is the default, and the old strategy is called Eager.

### 9. What was zone.js for, and what does zoneless mean?
zone.js patched timers, promises and DOM events, so Angular could run change detection after any of them, whether something had changed or not. Zoneless Angular, the default since version 21, runs it only when it is told: by a signal, a template event, an input, the async pipe or markForCheck. That gives fewer checks, a smaller bundle and cleaner stack traces.

### 10. Scenario: the value is right in the debugger, but the page shows the old one. What do you check?
Whether Angular was told. Usually a plain field was changed in a timer, a socket callback or a third-party library, or an array was mutated in place, so its reference stayed the same. I put the state in a signal and set a new array or object. In older OnPush code the quick repair is markForCheck.

### 11. Scenario: "Expression has changed after it was checked". What happened, and what do you do?
A value that was already rendered changed later in the same pass, typically because a child changed its parent's state in ngOnInit or ngAfterViewInit. It is only reported in development; in production the page would be stale. I derive the value in the parent, or keep it in a signal. I don't hide it with setTimeout or detectChanges.

### 12. Scenario: a page with 5,000 rows is slow on every key press. How do you go on?
I profile with Angular DevTools to see what is checked. Then I look for methods called in the template and replace them with computed values or pure pipes, check track, and move the fast-changing input into its own component, so the list isn't checked at all. If rendering itself is the cost, virtual scrolling or pages.

## Dependency injection

### 13. How does dependency injection work in Angular?
A class asks for what it needs, with inject or in the constructor, and Angular looks for a provider: first in the component's injector, then in its parents', the route's, and root. A service in root is a singleton. A provider in a component gives each instance its own, which is destroyed with it.

### 14. Scenario: a service "forgets" its data on one page. Why?
There are probably two instances: the service is in root and also listed in the providers of some component or route, so the code below that place gets its own empty one. I search for the class in providers arrays and remove the extra entry, or decide on purpose which part should own the state.

### 15. When do you need an InjectionToken?
For anything that isn't a class: configuration, a function, an interface. I give the token a type and often a factory as the default, and override it with useValue, useClass, useFactory or useExisting. It makes the clock or an API address replaceable in tests without global mocks.

## RxJS and HTTP

### 16. Observable or promise?
A promise is one value that is already being worked on. An observable is lazy, can give many values, and can be cancelled by unsubscribing, which aborts an HTTP request. It also runs once for each subscriber, so two async pipes on one HttpClient call are two requests, unless I share it or turn it into a signal.

### 17. switchMap, mergeMap, concatMap, exhaustMap?
The question is what happens to a new value while the last one is still running. switchMap cancels the old one, for reads like search. concatMap queues, for writes in order. exhaustMap ignores the new one, for submit buttons. mergeMap runs them all at once, for independent work.

### 18. Scenario: a search box sometimes shows results for an older text. What do you do?
It's a race: answers come back in another order than the requests went out. I put the input through debounceTime and distinctUntilChanged and then switchMap to the request, so the older request is cancelled. The error is caught on the inner request, otherwise one failure ends the stream and the box is dead. httpResource with a signal gives the same cancelling.

### 19. How do you avoid subscriptions that leak?
By not subscribing by hand where I can: toSignal and the async pipe clean up themselves. Otherwise takeUntilDestroyed as the last operator, with a DestroyRef outside the constructor. In older code it's a destroy Subject with takeUntil. HTTP calls complete by themselves, but intervals, subjects and valueChanges don't.

### 20. What do you use an HTTP interceptor for?
Things every request needs: the auth header, logging, one reaction to a 401, sometimes a retry of reads. It is a function with the request and next, registered with withInterceptors. Requests are immutable, so I clone them. I send the token only to our own API, and I rethrow errors, so the page can still react.

## Forms, routing, testing

### 21. Reactive, template-driven or signal forms?
Reactive forms are described in the class, with typed controls, and are what most companies use. Template-driven forms are in the template with ngModel and suit small forms. Signal forms are stable since version 22: my own signal holds the data, and the form adds rules and state over it. In an existing app I'd stay with what it uses.

### 22. How does an async validator behave?
It returns an observable or a promise of null or an error object, runs only after the sync validators pass, and must complete. Angular cancels the previous run on each change, so a timer in front debounces it. Meanwhile the form is pending, which isn't valid. The server still has to check when the form is sent.

### 23. Scenario: the address changes from /jobs/1 to /jobs/2, but the page still shows job 1. Why?
The router reuses the component when only a parameter changes, so the constructor and ngOnInit don't run again, and a value read from the snapshot stays. I bind the parameter to an input with withComponentInputBinding and derive the rest with computed, or use the paramMap observable with switchMap.

### 24. Scenario: a user without the role types the address of the admin page. What stops them?
A guard on the route: a function that returns true, or a UrlTree to the login with the wanted address as a query parameter. canMatch also keeps the lazy bundle from loading. It isn't security, because all of it runs in the browser. The API has to authorise every request itself.

### 25. Scenario: you join a team with an Angular 14 app and are asked to modernise it. How do you start?
With the tests and ng update, one major version at a time, released in between. Then the official schematics, feature by feature: standalone components, the new control flow, signal inputs. After that OnPush, which shows the components that change plain fields silently, and zoneless at the very end. Old and new work side by side, so there is no need for a big rewrite.
