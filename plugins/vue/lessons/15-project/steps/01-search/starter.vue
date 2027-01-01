// ==== file: JobSearch.vue ====
<script setup lang="ts">
import { computed, ref, watch } from 'vue';

interface Job {
  id: number;
  company: string;
  role: string;
}
</script>

<template>
  <input placeholder="Company or role" />
  <p class="status"></p>
  <ul></ul>
</template>
