export function loadMailConfig(env) {
  return {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT) || 587,
    secure: Boolean(env.SMTP_SECURE),
    from: env.MAIL_FROM,
  };
}
