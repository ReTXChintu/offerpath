import { createHash } from 'node:crypto';

/** A fixed number from 0 to 99 for this user and this prompt. */
const bucket = (name, userId) => createHash('sha256').update(`${name}:${userId}`).digest().readUInt32BE(0) % 100;

export function createPrompts(prompts, rollout) {
  return {
    versionFor(name, userId) {
      if (!Object.hasOwn(rollout, name)) throw new Error(`No rollout for the prompt "${name}".`);
      const { stable, next, percent } = rollout[name];
      return bucket(name, userId) < percent ? next : stable;
    },
    render(name, version, values) {
      const template = prompts[name]?.[version];
      if (template === undefined) throw new Error(`There is no prompt "${name}" in version "${version}".`);
      return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        if (values[key] === undefined) throw new Error(`The prompt "${name}" needs a value for "${key}".`);
        return values[key];
      });
    },
  };
}
