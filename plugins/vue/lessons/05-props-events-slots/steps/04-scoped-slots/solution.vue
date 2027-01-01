// ==== file: PagedList.vue ====
<script setup lang="ts" generic="T extends { id: number }">
import { computed, ref } from 'vue';

const { items, perPage = 2 } = defineProps<{ items: T[]; perPage?: number }>();

const page = ref(0);
const first = computed(() => page.value * perPage);
const visible = computed(() => items.slice(first.value, first.value + perPage));
</script>

<template>
  <slot v-if="items.length === 0" name="empty">Nothing here</slot>
  <template v-else>
    <ul>
      <li v-for="(item, index) in visible" :key="item.id">
        <slot name="item" :item="item" :position="first + index + 1" />
      </li>
    </ul>
    <button type="button" class="previous" :disabled="page === 0" @click="page--">Previous</button>
    <button
      type="button"
      class="next"
      :disabled="first + perPage >= items.length"
      @click="page++"
    >
      Next
    </button>
  </template>
</template>
