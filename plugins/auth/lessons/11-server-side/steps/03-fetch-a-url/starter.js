import { BlockList, isIPv6 } from 'node:net';

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
]) blocked.addSubnet(network, prefix, 'ipv4');
for (const [network, prefix] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]])
  blocked.addSubnet(network, prefix, 'ipv6');

/** Loopback, private, link-local, multicast…: also for IPv4 written as IPv6. */
export const isPrivate = (ip) => blocked.check(ip, isIPv6(ip) ? 'ipv6' : 'ipv4');

const titleOf = (html) => /<title>([^<]*)<\/title>/i.exec(html)?.[1].trim() ?? '';

export function createPreview({ lookup, request }) {
  return async function preview(address) {
    const url = new URL(address);
    if (['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Not allowed');

    const [ip] = await lookup(url.hostname);
    const response = await request({ url: url.href, address: ip });
    if (response.headers.location) return preview(response.headers.location);
    return titleOf(response.body);
  };
}
