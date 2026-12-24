export function loadMailConfig(env) {
  const problems = [];
  const host = env.SMTP_HOST?.trim();
  if (!host) problems.push('SMTP_HOST is required');
  const port = env.SMTP_PORT === undefined ? 587 : Number(env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    problems.push('SMTP_PORT must be a whole number from 1 to 65535');
  const from = env.MAIL_FROM;
  if (!from || !from.includes('@')) problems.push('MAIL_FROM must be an email address');
  if (problems.length) throw new Error(`Invalid config: ${problems.join('; ')}`);
  return Object.freeze({ host, port, secure: env.SMTP_SECURE === 'true', from });
}
