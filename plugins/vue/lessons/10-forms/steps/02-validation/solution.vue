// ==== file: ProfileForm.vue ====
<script setup lang="ts">
import { computed, reactive } from 'vue';

const emit = defineEmits<{
  save: [profile: { name: string; years: number; skills: string[] }];
}>();

const values = reactive({ name: '', years: '' as number | '', skills: [] as string[] });
const touched = reactive({ name: false, years: false, skills: false });

const errors = computed(() => {
  const years = values.years;
  const yearsOk = typeof years === 'number' && Number.isInteger(years) && years >= 0 && years <= 50;
  return {
    name: values.name.trim().length >= 2 ? '' : 'Enter your name',
    years: yearsOk ? '' : 'Enter years from 0 to 50',
    skills: values.skills.length ? '' : 'Choose a skill',
  };
});

function submit() {
  Object.assign(touched, { name: true, years: true, skills: true });
  if (Object.values(errors.value).some(Boolean)) return;
  emit('save', {
    name: values.name.trim(),
    years: Number(values.years),
    skills: [...values.skills],
  });
}
</script>

<template>
  <form novalidate @submit.prevent="submit">
    <label>Name <input v-model="values.name" class="name" @blur="touched.name = true" /></label>
    <p v-if="touched.name && errors.name" class="name-error">{{ errors.name }}</p>
    <label>
      Years
      <input
        v-model.number="values.years"
        class="years"
        inputmode="numeric"
        @blur="touched.years = true"
      />
    </label>
    <p v-if="touched.years && errors.years" class="years-error">{{ errors.years }}</p>
    <label><input v-model="values.skills" type="checkbox" value="Vue" /> Vue</label>
    <label><input v-model="values.skills" type="checkbox" value="React" /> React</label>
    <p v-if="touched.skills && errors.skills" class="skills-error">{{ errors.skills }}</p>
    <button>Save</button>
  </form>
</template>
