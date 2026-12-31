export async function requestWithTimeout(net, service, request, timeoutMs) {
  return net.request(service, request);
}
