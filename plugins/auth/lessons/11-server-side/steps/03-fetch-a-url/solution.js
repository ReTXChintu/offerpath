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

const MAX_REDIRECTS = 3;

export function createPreview({ lookup, request }) {
  return async function preview(address, hops = 0) {
    const url = new URL(address);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Only http and https');

    // One lookup: what is checked here is what we connect to.
    const ips = await lookup(url.hostname);
    if (!ips.length || ips.some(isPrivate)) throw new Error('This address is not public');

    const response = await request({ url: url.href, address: ips[0] });
    const { location } = response.headers;
    if (response.status >= 300 && response.status < 400 && location) {
      if (hops >= MAX_REDIRECTS) throw new Error('Too many redirects');
      return preview(new URL(location, url).href, hops + 1);
    }
    return titleOf(response.body);
  };
}
