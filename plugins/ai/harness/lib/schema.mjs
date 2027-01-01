// A small JSON Schema validator for the lessons (in your own project: ajv, or
// zod with its JSON Schema export). `validate(schema, value)` returns a list of
// readable errors; an empty list means the value fits.
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isType = (v, type) => (type === 'integer' ? Number.isInteger(v) : typeOf(v) === type);

export function validate(schema, value, path = '') {
  const at = path || 'the value';
  const errors = [];
  const types = schema.type === undefined ? [] : [schema.type].flat();
  if (types.length && !types.some((t) => isType(value, t))) return [`${at}: must be ${types.join(' or ')}, got ${JSON.stringify(value) ?? 'undefined'}`];
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}, got ${JSON.stringify(value)}`);
  if (typeof value === 'number') {
    if (value < schema.minimum) errors.push(`${at}: must be at least ${schema.minimum}, got ${value}`);
    if (value > schema.maximum) errors.push(`${at}: must be at most ${schema.maximum}, got ${value}`);
  }
  if (typeof value === 'string') {
    if (value.length < schema.minLength) errors.push(`${at}: must have at least ${schema.minLength} characters`);
    if (value.length > schema.maxLength) errors.push(`${at}: must have at most ${schema.maxLength} characters, got ${value.length}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${at}: must match ${schema.pattern}, got ${JSON.stringify(value)}`);
  }
  if (Array.isArray(value)) {
    if (value.length < schema.minItems) errors.push(`${at}: must have at least ${schema.minItems} items`);
    if (value.length > schema.maxItems) errors.push(`${at}: must have at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => errors.push(...validate(schema.items, v, `${path}[${i}]`)));
  }
  if (typeOf(value) === 'object') {
    const inside = (key) => (path ? `${path}.${key}` : key);
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) errors.push(`${inside(key)}: is missing`);
    for (const [key, v] of Object.entries(value)) {
      const sub = schema.properties && Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
      if (sub) errors.push(...validate(sub, v, inside(key)));
      else if (schema.additionalProperties === false) errors.push(`${inside(key)}: is not a known field`);
    }
  }
  return errors;
}
