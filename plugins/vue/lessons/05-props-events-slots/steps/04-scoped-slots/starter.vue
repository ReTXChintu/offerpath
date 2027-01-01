// ==== file: PagedList.vue ====
<script setup lang="ts" generic="T extends { id: number }">
import { computed, ref } from 'vue';

const { items, perPage = 2 } = defineProps<{ items: T[]; perPage?: number }>();

const page = ref(0);
</script>

<template>
  <ul>
    <li v-for="item in items" :key="item.id">
      <slot name="item" />
    </li>
  </ul>
  <button type="button" class="previous">Previous</button>
  <button type="button" class="next">Next</button>
</template>
