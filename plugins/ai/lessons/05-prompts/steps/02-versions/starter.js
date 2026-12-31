export function createPrompts(prompts, rollout) {
  return {
    versionFor(name, userId) {
      const { stable, next, percent } = rollout[name];
      return Math.random() * 100 < percent ? next : stable;
    },
    render(name, version, values) {
      let text = prompts[name][version];
      for (const [key, value] of Object.entries(values)) text = text.replace(`{{${key}}}`, value);
      return text;
    },
  };
}
