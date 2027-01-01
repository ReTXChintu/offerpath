// ==== file: JobForm.vue ====
<script setup lang="ts">
import { computed, reactive } from 'vue';

interface NewJob {
  company: string;
  link: string;
  sent: string;
}
</script>

<template>
  <form novalidate>
    <label>Company <input class="company" /></label>
    <label>Link <input class="link" type="url" /></label>
    <label>Sent on <input class="sent" type="date" /></label>
    <button>Add</button>
  </form>
</template>
