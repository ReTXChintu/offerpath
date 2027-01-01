export function safeReturnTo(value) {
  return value?.startsWith('/') ? value : '/';
}
