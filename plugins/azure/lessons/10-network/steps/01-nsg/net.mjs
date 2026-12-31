const number = (ip) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0);

/** Is the address in a range such as 10.0.0.0/16? */
export function inRange(ip, range) {
  const [base, bits = '32'] = range.split('/');
  const size = 2 ** (32 - Number(bits));
  return Math.floor(number(ip) / size) === Math.floor(number(base) / size);
}

/** Does an address match a rule's source: a range, "*", or a service tag? (The VNet here is 10.0.0.0/16.) */
export function matchesSource(ip, source) {
  if (source === '*') return true;
  if (source === 'VirtualNetwork') return inRange(ip, '10.0.0.0/16');
  if (source === 'AzureLoadBalancer') return ip === '168.63.129.16';
  if (source === 'Internet') return !inRange(ip, '10.0.0.0/16') && ip !== '168.63.129.16';
  return inRange(ip, source);
}
