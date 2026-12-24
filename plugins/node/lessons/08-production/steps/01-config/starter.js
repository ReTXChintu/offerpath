export function loadConfig(env) {
  return {
    port: Number(env.PORT) || 3000,
    databaseUrl: env.DATABASE_URL,
    nodeEnv: env.NODE_ENV || 'development',
    debug: Boolean(env.DEBUG),
  };
}
