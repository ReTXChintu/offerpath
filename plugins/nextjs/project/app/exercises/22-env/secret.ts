// Exercise 22
// TODO: make sure this module can never end up in a Client Component.

export function hasSecretKey() {
  return Boolean(process.env.SECRET_API_KEY);
}

export async function callPaymentApi() {
  const key = process.env.SECRET_API_KEY; // only available on the server
  return { ok: Boolean(key) };
}
