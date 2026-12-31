export async function requestWithTimeout(net, service, request, timeoutMs) {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return await net.request(service, request, { signal });
  } catch (error) {
    if (!signal.aborted) throw error;
    throw Object.assign(new Error(`${service} did not answer in ${timeoutMs} ms`), { code: 'TIMEOUT' });
  }
}
