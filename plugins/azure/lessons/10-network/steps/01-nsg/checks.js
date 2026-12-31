export default async function check(ctx, t) {
  const mod = await ctx.load(['decide']);
  if (!mod) return;
  const rule = (name, priority, access, source, port, more = {}) => ({ name, priority, direction: 'Inbound', access, protocol: 'Tcp', source, port, ...more });
  const rules = [
    rule('deny-vnet', 4000, 'Deny', 'VirtualNetwork', '*', { protocol: '*' }),
    rule('allow-https', 200, 'Allow', 'Internet', '443'),
    rule('block-guest', 100, 'Deny', '203.0.113.0/24', '*', { protocol: '*' }),
    rule('allow-api', 300, 'Allow', '10.0.1.0/24', '5432'),
    rule('allow-debug', 310, 'Allow', '10.0.1.0/24', '9000-9010'),
    rule('out-all', 110, 'Allow', '*', '*', { direction: 'Outbound', protocol: '*' }),
  ];
  const given = structuredClone(rules);
  const packet = (sourceIp, port, protocol = 'Tcp') => ({ protocol, sourceIp, port });
  const cases = [
    ['HTTPS from the internet is allowed', packet('198.51.100.7', 443), 'Allow', 'allow-https'],
    ['but not from the blocked range: 100 comes before 200, wherever it is in the list', packet('203.0.113.9', 443), 'Deny', 'block-guest'],
    ['SSH from the internet ends at the last default rule; an outbound rule says nothing about it', packet('198.51.100.7', 22), 'Deny', 'DenyAllInBound'],
    ['UDP on 443 is not what allow-https allows', packet('198.51.100.7', 443, 'Udp'), 'Deny', 'DenyAllInBound'],
    ['The API reaches the database', packet('10.0.1.4', 5432), 'Allow', 'allow-api'],
    ['Another subnet doesn’t', packet('10.0.7.4', 5432), 'Deny', 'deny-vnet'],
    ['A port range includes both ends', packet('10.0.1.4', 9010), 'Allow', 'allow-debug'],
    ['and nothing beyond them', packet('10.0.1.4', 9011), 'Deny', 'deny-vnet'],
    ['The load balancer’s probe gets in', packet('168.63.129.16', 8080), 'Allow', 'AllowAzureLoadBalancerInBound'],
  ];
  for (const [label, p, access, name] of cases) t.equal(await mod.decide(rules, p), { access, rule: name }, label);
  t.equal(await mod.decide([], packet('10.0.7.4', 5432)), { access: 'Allow', rule: 'AllowVnetInBound' }, 'Without rules of your own, everything inside the VNet is allowed');
  t.equal(rules, given, 'The list of rules is left as it was');
}
