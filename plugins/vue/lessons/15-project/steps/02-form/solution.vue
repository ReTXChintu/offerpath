// ==== file: JobForm.vue ====
<script setup lang="ts">
import { computed, reactive } from 'vue';

interface NewJob {
  company: string;
  link: string;
  sent: string;
}

const { saving = false, serverError = '' } = defineProps<{
  saving?: boolean;
  serverError?: string;
}>();
const emit = defineEmits<{ created: [job: NewJob] }>();

const values = reactive<NewJob>({ company: '', link: '', sent: '' });
const touched = reactive({ company: false, link: false, sent: false });

const errors = computed(() => {
  const today = new Date().toISOString().slice(0, 10);
  return {
    company: values.company.trim().length >= 2 ? '' : 'Enter the company',
    link: /^https:\/\/\S+$/.test(values.link) ? '' : 'Enter a link that starts with https://',
    sent: values.sent && values.sent <= today ? '' : 'Enter a day up to today',
  };
});
const shown = (field: keyof NewJob) => (touched[field] ? errors.value[field] : '');

function submit() {
  if (saving) return;
  Object.assign(touched, { company: true, link: true, sent: true });
  if (Object.values(errors.value).some(Boolean)) return;
  emit('created', { ...values, company: values.company.trim() });
}
</script>

<template>
  <form novalidate @submit.prevent="submit">
    <label>
      Company <input v-model="values.company" class="company" @blur="touched.company = true" />
    </label>
    <p v-if="shown('company')" class="company-error">{{ shown('company') }}</p>
    <label>
      Link <input v-model="values.link" class="link" type="url" @blur="touched.link = true" />
    </label>
    <p v-if="shown('link')" class="link-error">{{ shown('link') }}</p>
    <label>
      Sent on <input v-model="values.sent" class="sent" type="date" @blur="touched.sent = true" />
    </label>
    <p v-if="shown('sent')" class="sent-error">{{ shown('sent') }}</p>
    <p v-if="serverError" class="server-error">{{ serverError }}</p>
    <button :disabled="saving">{{ saving ? 'Saving…' : 'Add' }}</button>
  </form>
</template>
