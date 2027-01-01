---
id: props-events-slots
title: Props, events, v-model and slots
order: 5
minutes: 29
interviewWeight: 3
topics: [vue, vue props, vue emits, vue v-model, vue slots, vue scoped slots]
---

## step props-emits
title: Props down, events up
kind: code
lang: vue
check: script
minutes: 7

### concept
```vue
<script setup lang="ts">
const { name, size = 'small' } = defineProps<{ name: string; size?: 'small' | 'big' }>();
const emit = defineEmits<{ renamed: [name: string]; closed: [] }>();
</script>

<template>
  <button :class="size" @click="emit('renamed', name.trim())">{{ name }}</button>
</template>
```

`defineProps` and `defineEmits` are compiler macros: no import, and the TypeScript types become run-time checks as well. A destructured prop with a default works since Vue 3.5; in older code you will see `withDefaults(defineProps<…>(), { size: 'small' })`.

The parent writes `<Badge :name="user.name" @renamed="save" />`. An event replaces React's callback prop. `$event` is its payload in an inline handler. In a template, write props and events in kebab-case or camelCase; both arrive.

**Props are read-only.** Writing one gives a warning and does nothing. But an **object** in a prop is the parent's own object: `props.job.saved = true` works, and changes the parent's state behind its back. Don't. Emit, and let the owner change it.

What the parent passes and the child does **not** declare (`class`, `id`, `data-*`, a listener) "falls through" to the child's root element. In React you spread the rest props yourself.

### interview
Data goes down as props and changes go up as emitted events, both typed with defineProps and defineEmits. A child never writes a prop. Vue only warns for the prop itself, but mutating an object inside a prop silently changes the parent's state, so I emit instead. Attributes that aren't declared as props fall through to the root element.

### task
Finish `YearsPicker.vue`:

- props: `label` (required), `years` (required), and `max`, 10 unless the parent says otherwise;
- `<p>` shows **Vue: 3 years**;
- `.more` and `.less` don't change anything themselves. They emit `change` with the new number;
- `.more` is disabled at `max`, `.less` at 0.

### hints
1. Whose number is it? The picker shows it and asks for another one. It needs no state at all.
2. Declare the three props, max with a default, and one event with a number. Each button emits the prop plus or minus one, and compares the prop with its limit for disabled.

### why
In the check, the parent once ignored the event, and the picker went on showing the old number. A picker with its own copy would have contradicted its parent.

## step v-model
title: v-model on your own component
kind: code
lang: vue
check: script
minutes: 8

### concept
`v-model` is a shorthand for a prop and an event. On a component

```vue
<SalaryField v-model="salary" />
<!-- is short for -->
<SalaryField :model-value="salary" @update:model-value="salary = $event" />
```

So it is a controlled component, without the boilerplate. Inside, `defineModel` gives you both ends as **one ref**:

```ts
const model = defineModel<number>({ required: true });
model.value = 5; // emits update:modelValue
```

You can put it straight on a field: `<input v-model="model">`. With a name there can be several: `defineModel<string>('currency')` goes with `v-model:currency="…"`. If the parent passes nothing, the ref works as local state.

On native elements `v-model` picks the right property and event itself: `value` and `input` for text, `checked` and `change` for a checkbox, an array for several checkboxes. Modifiers: `.trim`, `.number`, `.lazy`.

The trap: a model with an **array**. `model.value.push(x)` changes the parent's array in place, and nothing is emitted. The parent's watchers and its own `@update` handler hear nothing. Assign a new array.

### interview
v-model on a component is sugar for a modelValue prop and an update:modelValue event. In the component I use defineModel, since Vue 3.4, which gives me a ref that reads the prop and emits when I assign to it. Named models allow several on one component. For arrays and objects I assign a new value instead of mutating, otherwise the parent's data changes without an event.

### task
`SkillsField` is used as `<SkillsField v-model="skills" />`, with a `string[]`.

- Every skill is an `<li>` with its name in a `<span>` and a remove button.
- Enter in the `<input>` adds what was typed, without the spaces around it, and empties the field.
- An empty text, or a skill that is already there (upper or lower case), is not added.
- The array the parent passed is never changed. The parent gets a new one.

### hints
1. The component holds one thing of its own, the text being typed. The list belongs to the parent, so every change is a new list assigned to the model.
2. Use defineModel for the array and a ref for the text. On Enter trim the text, stop if it is empty or some skill equals it in lower case, assign a new array with it at the end and clear the text. Removing assigns a filtered array.

### why
The check froze the parent's array and counted the events. Each change arrived as an event with a new array, so the parent, a store or an undo function can rely on it.

## step slots
title: Slots for children
kind: code
lang: vue
check: script
minutes: 6

### concept
A slot is `children` with a place in the template:

```vue
<!-- Dialog.vue -->
<header><slot name="title">Untitled</slot></header>
<slot />
<footer v-if="$slots.buttons"><slot name="buttons" /></footer>
```

```vue
<Dialog>
  <template #title>Delete the job?</template>
  <p>This can't be undone.</p>
  <template #buttons><button>Delete</button></template>
</Dialog>
```

- What stands between the tags of `<slot>` is the fallback, shown when the parent gives nothing.
- `#title` is short for `v-slot:title`. Everything outside a `<template #…>` goes to the default slot.
- `$slots.buttons` says whether the parent filled that slot, so you can leave the wrapper out.
- The content belongs to the **parent**: it sees the parent's state, and the parent's scoped styles apply to it.

### interview
Slots are Vue's children, with several named places and fallback content. The content is compiled in the parent's scope, so it uses the parent's state. With $slots I check if a slot was filled, to avoid rendering an empty wrapper. Compared with passing JSX in props, the markup stays in the template.

### task
Finish `InfoCard.vue`:

- the slot `title` is inside the `<h2>`, with the fallback **Untitled**;
- the default slot is in `<div class="body">`;
- the slot `actions` is in a `<footer>`, and without actions there is **no** footer.

### hints
1. Three places, two of them with a name. And one wrapper that depends on what the parent gave.
2. Put a named slot with the fallback text in the heading, an unnamed slot in the body, and a footer with a condition on $slots around the third.

### why
An empty footer would have kept its padding and its border. The card asked `$slots` instead of a prop like `hasActions`, so the parent can't forget anything.

## step scoped-slots
title: The child has the data, the parent the looks
kind: code
lang: vue
check: script
minutes: 8

### concept
Sometimes the content needs something only the child knows: the row of a table, whether a menu is open. In React you pass a function: `renderItem={(job) => …}`. In Vue the slot has **props**:

```vue
<!-- in the child -->
<slot name="row" :entry="entry" :selected="entry.id === selectedId" />

<!-- in the parent -->
<Table :entries="users">
  <template #row="{ entry, selected }">
    <b v-if="selected">{{ entry.name }}</b>
  </template>
</Table>
```

This is a **scoped slot**. The child does the loop, the paging, the selection; the parent decides what a row looks like. A component that only has logic and one such slot is called *renderless*. Today a composable is mostly the simpler choice for that.

To keep the types, make the component generic:

```vue
<script setup lang="ts" generic="T extends { id: number }">
defineProps<{ entries: T[] }>();
</script>
```

Then `entry` in the parent has the real type, and a misspelled property is an error in the template.

### interview
A scoped slot passes data from the child back to the slot content, like a render prop in React. I use it for lists, tables and dropdowns, where the component owns the behaviour and the caller owns the markup. With a generic component the slot props are typed from the items. If there is only logic and no markup to share, I write a composable instead.

### task
Finish `PagedList.vue`. It shows `items`, `perPage` at a time, and knows nothing about what they are.

- The slot `item` is used in an `<li>` for each item on the page, and gets `item` and `position`, the item's number in the **whole** list, from 1.
- The buttons `.previous` and `.next` turn the page and are disabled at the ends.
- Without any items the slot `empty` is shown, with the fallback **Nothing here**.

### hints
1. Everything about pages is the list's own business. The parent only needs the item and its number, so those two are what the slot hands over.
2. Keep the page in a ref and compute the slice from it. In the loop render the named slot with two bound attributes; the position is the page's first index plus the index in the loop plus one. The next button compares the end of the slice with the number of items.

### why
Two lists in the check used the same component, one with jobs and one with people, and each decided how a row looks. The paging was written once.
