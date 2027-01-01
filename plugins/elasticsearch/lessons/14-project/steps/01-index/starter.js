export const jobsIndex = {
  settings: {
    analysis: {},
  },
  mappings: {
    properties: {
      title: { type: 'text' },
      company: { type: 'text' },
      description: { type: 'text' },
    },
  },
};
