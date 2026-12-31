import { matchesSource } from './net.mjs';

const any = { direction: 'Inbound', protocol: '*', port: '*' };
const DEFAULTS = [
  { ...any, name: 'AllowVnetInBound', priority: 65000, access: 'Allow', source: 'VirtualNetwork' },
  { ...any, name: 'AllowAzureLoadBalancerInBound', priority: 65001, access: 'Allow', source: 'AzureLoadBalancer' },
  { ...any, name: 'DenyAllInBound', priority: 65500, access: 'Deny', source: '*' },
];

function matchesPort(port, wanted) {
  if (wanted === '*') return true;
  const [from, to = from] = wanted.split('-').map(Number);
  return port >= from && port <= to;
}

export function decide(rules, packet) {
  const rule = [...rules, ...DEFAULTS]
    .sort((a, b) => a.priority - b.priority)
    .find((r) =>
      r.direction === 'Inbound' &&
      (r.protocol === '*' || r.protocol === packet.protocol) &&
      matchesSource(packet.sourceIp, r.source) &&
      matchesPort(packet.port, r.port));
  return { access: rule.access, rule: rule.name };
}
