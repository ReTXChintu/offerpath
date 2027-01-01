# Vue interview questions

Short model answers. Say them in your own words, and only claim experience you have: this lab is practice, not a production Vue app.

## Components and templates

### 1. You know React. What is different in Vue?
The component function. In React it runs on every render; in Vue, setup runs once for each instance, and only the render function made from the template runs again. So there are no dependency arrays, no rules about the order of hooks and no stale closures. State is mutable and tracked by reading, and templates are HTML that is compiled, so Vue knows which parts can change.

### 2. What is a single-file component, and what does script setup do?
A .vue file holds the script, the template and the styles of one component. script setup is a compiler shorthand for the setup function: everything at its top level can be used in the template, and props and events are declared with the macros defineProps and defineEmits, typed with TypeScript. The compiler turns the template into a render function.

### 3. v-if or v-show?
v-if creates and destroys the element with its child components and their state; v-show renders it always and only toggles display none. v-if is right when the content is rarely needed, v-show when it's toggled often or has to keep its state. v-if and v-for don't belong on the same element, because in Vue 3 v-if is evaluated first.

### 4. Why does v-for need a key?
It tells Vue which item is which between two versions of the list. With an id, rows are moved and keep their DOM and component state. With the index, that state ends up at the wrong item after a delete or a sort. I also use a changing key on purpose, to start a component from nothing.

### 5. How do scoped styles work?
The compiler gives the component's elements a data attribute and adds the same attribute to the selectors, so the rules match only this component's own elements. A child's root element is also reached, for layout. To style deeper into a child I need the :deep() selector. It isn't a shadow DOM, so global styles still apply.

## Reactivity

### 6. How does Vue's reactivity work?
reactive wraps an object in a Proxy. While a component renders or a computed runs, Vue knows the active effect, and each property that is read records it as a subscriber. A write looks up the subscribers and schedules them. A ref does the same with a getter and a setter on value, because a proxy can't wrap a number or a string.

### 7. ref or reactive?
I use ref by default. It holds any value, can be replaced as a whole, and .value shows where reactivity is. reactive only takes objects, loses the connection when I destructure it, and breaks when I assign a new object to the variable. If I do use reactive, I take values out with toRefs.

### 8. Computed, method or watcher?
A computed for a value derived from state: it tracks what it reads, is lazy and cached. A method for events; called in a template it runs on every render. A watcher only for side effects, such as a request or storage. A watcher that just sets other state should be a computed, because it runs later and leaves a moment with contradicting values.

### 9. What is the difference between watch and watchEffect?
watch names its sources, runs only after a change, unless immediate is set, and gives me the old value. watchEffect runs at once and follows whatever it reads synchronously, so nothing after an await counts. I take watch when I want control over what starts it. In both I register a clean-up, for example to abort a request.

### 10. Scenario: the value is right in the console, but the page shows the old one. What do you check?
Whether Vue could hear the change. Usually a value was destructured out of a reactive object or a store, a reactive variable was replaced by a new object, somebody wrote to the raw object, or a shallowRef was mutated in place. I read through the ref or proxy, use toRefs or storeToRefs, and replace the value of a shallowRef.

### 11. Scenario: you set a ref and measure the element in the next line, and the size is the old one. Why?
Vue collects changes and updates the DOM once, in a microtask, so right after the assignment the DOM is still the old one. I await nextTick and measure then, or use a watcher with flush post. I don't use setTimeout, which only works by luck.

## Communication between components

### 12. How do components talk to each other?
Props go down, events go up. v-model is the pair of both, for a value the child edits. Slots pass markup. provide and inject serve a part of the tree, such as a form or tabs, and Pinia holds state that distant components share. A child never changes a prop, and not an object inside a prop either, although Vue wouldn't stop it.

### 13. How does v-model work on your own component?
It passes modelValue and listens to update:modelValue. In the component I use defineModel, which gives me a ref for both directions. Several are possible with names, like v-model:title. For arrays and objects I assign a new value, because a mutation changes the parent's data without an event.

### 14. What is a scoped slot?
A slot that gives data back to the content: the child passes attributes to the slot, and the parent receives them in v-slot. It's Vue's render prop. I use it for lists and tables, where the component owns the paging or the selection and the parent decides how a row looks.

### 15. What is a composable, and how is it different from a hook?
A function that holds reusable, stateful logic and returns refs. It runs once, in setup, not on every render. So inputs that can change must be passed as refs or getters and read with toValue inside a watcher or computed. State made inside belongs to each caller; state at module level is shared by everybody, which is dangerous with server-side rendering.

## State, routing and forms

### 16. What do you put in Pinia, and what not?
State that distant components share or that must survive a page change: the user, a basket, cached lists. Not the state of one form or an open menu. A store has state, getters and actions, without mutations. When I take state out of a store I use storeToRefs, otherwise I lose reactivity. For server data I'd also consider TanStack Query.

### 17. Scenario: the address changes from /jobs/1 to /jobs/2, but the page still shows job 1. Why?
The router reuses the component instance when only a parameter changes, so setup doesn't run again, and a value read once from route.params stays. I read the parameter in a computed or watch it with a getter, or pass it as a prop with props true. A key on RouterView also works, but throws the page's state away.

### 18. Scenario: a visitor who isn't signed in types the address of the settings page. What happens?
The route, or a parent, has meta requiresAuth, and a global beforeEach returns the login route with the wanted address in the query. After the login I go back there, but only if it is a path of our own app, to avoid an open redirect. It isn't security, because all of it runs in the browser. The API has to check every request itself.

### 19. Scenario: in a search box old results sometimes replace newer ones. How do you fix it?
It is a race: the slower answer to the older request arrives last. I watch the query, debounce it, and in the watcher's clean-up abort the previous request with an AbortController, and ignore an answer if its signal was aborted. And I keep one state, searching, ready or failed, so a stale list can't stand beside a spinner.

## Performance and testing

### 20. Scenario: one click in a list renders all 500 rows. Why, and what do you change?
A Vue component renders again when reactive state its template read has changed, or a prop has a new value; a parent's render alone isn't enough. So every row must have got a new prop: typically the selected id, which all rows compare themselves, or an object made inline in the template. I pass a boolean, so only two rows change, and make the object once in the script.

### 21. Scenario: a table with 10,000 rows is slow. How do you go on?
I measure first, with the browser's profiler and Vue DevTools. Usually the DOM is the cost, so I show fewer rows: pages or virtual scrolling. Then I look at reactivity: a shallowRef for data that is only replaced, stable props for the rows, computeds instead of methods. v-memo is the last step, for very long lists.

### 22. What do you test in a component, and how?
What a user or the parent sees: text, attributes and emitted events, after props and clicks. I use Vitest with Vue Test Utils or Testing Library, and mount, not shallowMount, so the wiring is tested too. I await each trigger, use flushPromises after a mocked request and fake timers for a debounce. I don't read wrapper.vm.

## Older code and Nuxt

### 23. Scenario: you are asked to move a large Vue 2 app to Vue 3. How do you start?
With tests for the important paths and a list of the libraries that have no Vue 3 version. Then Vue 2.7 and Vite, then the migration build, which runs old code and warns about each use. I fix the warnings route by route: v-model's names, filters, the destroy hooks, the event bus. The Options API can stay, and Vuex can be replaced by Pinia store by store.

### 24. Options API or Composition API?
Both are supported and use the same reactivity. The Options API groups code by kind and is easy to read in small components. The Composition API groups it by feature, types better and lets me share logic in composables instead of mixins, where names come from nowhere. For new code I use script setup, and I keep to what the project uses.

### 25. What does Nuxt add to Vue, and what must you watch out for?
File-based routes, server-side rendering, API routes and auto-imports, like Next.js for React. Setup runs on the server and again in the browser, so both must give the same HTML: browser-only values belong in onMounted or ClientOnly. Page data comes from useFetch, which hands the server's answer to the browser; $fetch in setup would ask twice. And no state at module level, because all visitors share it.
