import { matchesSource } from './net.mjs';

export function decide(rules, packet) {
  for (const rule of rules) {
    if (matchesSource(packet.sourceIp, rule.source) && rule.port === String(packet.port)) {
      return { access: rule.access, rule: rule.name };
    }
  }
  return { access: 'Deny', rule: 'DenyAllInBound' };
}
