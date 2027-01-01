// ==== file: CandidateRow.vue ====
<script setup lang="ts">
import { ref } from 'vue';

defineProps<{ name: string }>();
defineEmits<{ remove: [] }>();

const note = ref('');
</script>

<template>
  <li>
    <b>{{ name }}</b>
    <input v-model="note" placeholder="Note" />
    <button type="button" @click="$emit('remove')">Remove</button>
  </li>
</template>

// ==== file: CandidateList.vue ====
<script setup lang="ts">
import { ref } from 'vue';
import CandidateRow from './CandidateRow.vue';

const candidates = ref([
  { id: 11, name: 'Asha' },
  { id: 12, name: 'Ravi' },
  { id: 13, name: 'Meera' },
]);

function remove(id: number) {
  candidates.value = candidates.value.filter((c) => c.id !== id);
}
</script>

<template>
  <ul>
    <CandidateRow
      v-for="(candidate, index) in candidates"
      :key="candidate.id"
      :name="`${index + 1}. ${candidate.name}`"
      @remove="remove(candidate.id)"
    />
  </ul>
</template>
