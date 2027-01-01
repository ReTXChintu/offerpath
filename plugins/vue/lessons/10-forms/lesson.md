---
id: forms
title: Forms and validation
order: 10
minutes: 15
interviewWeight: 2
topics: [vue, vue forms, vue form validation, vue v-model]
---

## step number-field
title: The number that isn't one
kind: predict
minutes: 4
answer: 2

### concept
`v-model` on native fields:

| Field | The ref holds |
|---|---|
| text, `<textarea>` | the text, on every `input` event |
| one checkbox | `true` or `false` |
| several checkboxes with the same array | the array of the ticked `value`s |
| radio buttons, `<select>` | the chosen `value`. With `:value` it can be a number or an object |

Three modifiers: `.trim`, `.number` (as `parseFloat`; what isn't a number stays text), and `.lazy` (on `change` instead of `input`).

What a field gives is **text**, as in React. `v-model` turns it into a number only with `.number` or on `type="number"`, and then an emptied field is `''`, not `0` and not `null`. Mind that when you calculate or send it.

### interview
v-model binds the right property and event for each kind of field, and works with arrays for checkbox groups. Values from text fields are strings, so I add the number modifier or type number, and still handle the empty string. I bind a ref with v-model for everything, and read the DOM only for files.

### task
```vue
<script setup lang="ts">
import { ref } from 'vue';

const years = ref(3);
</script>

<template>
  <input v-model="years" type="text" />
  <p>{{ years + 1 }}</p>
</template>
```

The page shows 4. You replace the text in the field by `5`. What does the page show?

### choices
1. 6
2. 4, because `years` is a number and refuses a text
3. 51
4. NaN

### why
The field wrote the text `'5'` into the ref, and `'5' + 1` is `'51'`. The type of the ref is a promise to TypeScript; nobody checks it at run time. With `v-model.number` it would be 6.

## step validation
title: When to complain, and about what
kind: code
lang: vue
check: script
minutes: 11

### concept
Vue has no form library of its own. For large forms there are **VeeValidate** and **FormKit**, or a schema (Zod, Valibot) checked with a few lines of your own. What every form needs is the same:

- **values**: one `reactive` or `ref` object;
- **errors**: a `computed` over the values. Never a second state you have to keep in step;
- **touched**: which fields have been left. An error is shown when its field was touched, or after a submit;
- `<form @submit.prevent="submit" novalidate>`: Enter in a field submits too.

```ts
const errors = computed(() => ({
  city: values.city ? '' : 'Enter a city',
}));
const show = (field: 'city') => (touched[field] ? errors.value[field] : '');
```

For people who can't see the red text: `aria-invalid` on the field, and `aria-describedby` with the id of the message.

Keep the rules apart from the page, and you can test them without it.

### interview
I keep the values in one reactive object and derive the errors with a computed, so they can never disagree. A touched map decides when an error is shown: after the field was left, or for all fields after a submit. The submit handler checks again and emits a cleaned copy of the values. For big forms I'd use VeeValidate with a schema. The server validates everything again.

### task
Finish `ProfileForm.vue`:

- `.name`: at least 2 characters without the spaces around it, else **Enter your name** in `.name-error`;
- `.years`: a whole number from 0 to 50, else **Enter years from 0 to 50** in `.years-error`. An empty field is not 0;
- the two checkboxes fill the list `skills` with `Vue` and `React`. At least one, else **Choose a skill** in `.skills-error`, which is shown only after a submit.

An error is shown after its field was left, or after a submit, and goes away as soon as the value is right. While there is nothing to say, its `<p>` is empty or not there.

A valid submit emits `save` with `{ name, years, skills }`: the name trimmed, `years` a number. An invalid one emits nothing and shows every error.

### hints
1. Write down three things: what the user has entered, what is wrong with it, and what the user has already left. Only two of them are state.
2. Bind the fields with v-model, the years with the number modifier, and both checkboxes to the same array. Compute an object with a message or an empty text for each field; the check for a whole number refuses both the empty text and halves. On blur mark the field as touched, on submit mark all, stop if any message isn't empty, and otherwise emit a new object with the trimmed name.

### why
There was one list of errors and one question for each field, "may it be shown yet?". So an error vanished with the last wrong character, without a line of code for it.
