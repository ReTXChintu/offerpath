// ==== file: SearchField.vue ====
<script>
export default {
  props: { value: { type: String, default: '' } },
};
</script>

<template>
  <input :value="value" placeholder="Title" @input="$emit('input', $event.target.value)" />
</template>

// ==== file: JobFinder.vue ====
<script>
import SearchField from './SearchField.vue';

export default {
  components: { SearchField },
  filters: {
    capitals: (text) => text.toUpperCase(),
  },
  data() {
    return {
      query: '',
      seconds: 0,
      jobs: [
        { id: 1, title: 'Vue Developer' },
        { id: 2, title: 'React Developer' },
        { id: 3, title: 'Tech Lead' },
      ],
    };
  },
  computed: {
    found() {
      const query = this.query.toLowerCase();
      return this.jobs.filter((job) => job.title.toLowerCase().includes(query));
    },
  },
  mounted() {
    this.timer = setInterval(() => this.seconds++, 1000);
  },
  beforeDestroy() {
    clearInterval(this.timer);
  },
};
</script>

<template>
  <div>
    <SearchField v-model="query" />
    <p class="open">{{ seconds }} s</p>
    <ul>
      <li v-for="job in found" :key="job.id">{{ job.title | capitals }}</li>
    </ul>
  </div>
</template>
