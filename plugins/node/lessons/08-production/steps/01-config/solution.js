const ENVS = ['development', 'production', 'test'];

export function loadConfig(env) {
  const problems = [];

  const port = env.PORT === undefined ? 3000 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    problems.push('PORT must be a whole number from 1 to 65535');

  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) problems.push('DATABASE_URL is required');
  else if (!/^postgres(ql)?:\/\//.test(databaseUrl))
    problems.push('DATABASE_URL must start with postgres:// or postgresql://');

  const nodeEnv = env.NODE_ENV ?? 'development';
  if (!ENVS.includes(nodeEnv)) problems.push(`NODE_ENV must be one of ${ENVS.join(', ')}`);

  if (problems.length) throw new Error(`Invalid config: ${problems.join('; ')}`);
  return Object.freeze({ port, databaseUrl, nodeEnv, debug: env.DEBUG === 'true' });
}
