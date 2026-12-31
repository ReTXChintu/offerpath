---
id: network
title: "Networks: rules and private endpoints"
order: 10
minutes: 14
interviewWeight: 2
topics: [azure virtual network, network security group, private endpoint, private dns zone]
---

## step nsg
title: The first rule that matches
kind: code
lang: javascript
check: script
minutes: 8

### concept
A **virtual network (VNet)** is your private address range in one region, cut into **subnets**. A **network security group (NSG)** is a list of rules on a subnet or a network card. It is stateful: the answer to an allowed connection may always pass.

It differs from an AWS security group, which knows only "allow". An NSG has **Allow and Deny**, and each rule has a **priority** from 100 to 4096:

- Rules are read from the **lowest number** up.
- The **first match decides**. Nothing after it is looked at.
- At the end come default rules that you can't delete:

| Priority | Name | |
|---|---|---|
| 65000 | AllowVnetInBound | from the VirtualNetwork: allowed |
| 65001 | AllowAzureLoadBalancerInBound | from the AzureLoadBalancer: allowed |
| 65500 | DenyAllInBound | everything else: denied |

So the internet is out from the start, and **everything inside the VNet is allowed**. If the database should only talk to the API, you have to write a deny rule for the rest of the network.

A source can be an address range, `*`, or a **service tag**: a name for ranges that Azure keeps up to date, such as `Internet`, `VirtualNetwork` or `AzureLoadBalancer`.

### interview
NSG rules are evaluated by priority, lowest number first, and the first match wins, unlike an AWS security group, which only has allow rules. The defaults allow traffic inside the VNet and from the load balancer and deny the rest inbound. So I leave gaps between the priorities, put narrow allows before broad denies, and add an explicit deny if subnets shouldn't reach each other.

### task
Write `decide(rules, packet)`, the decision for an **incoming** packet.

- A rule: `{ name, priority, direction: 'Inbound' | 'Outbound', access: 'Allow' | 'Deny', protocol: 'Tcp' | 'Udp' | '*', source, port }`. `port` is `'443'`, a range `'8000-8100'`, or `'*'`. The rules come in **any order**.
- A packet: `{ protocol, sourceIp, port }`, with the port as a number.
- Return `{ access, rule }`: the decision and the name of the rule that made it, the default rules included.

`matchesSource(ip, source)` is given in `./net.mjs`. It knows ranges, `*` and the three service tags.

### hints
1. The three default rules are ordinary rules with high numbers. Add them to the list, and no special case is left.
2. Sort a copy, not the caller's list. Then the answer is the first rule for which direction, protocol, source and port all fit.
3. A port text is a star, one number or two numbers with a dash. Treat one number as a range with the same two ends.

## step private-endpoint
title: The name that points to the wrong place
kind: predict
minutes: 6
answer: 2

### concept
A storage account or a database has a **public address**, even if only your own app uses it. A firewall on it helps. Better is a **private endpoint**: a network card *in your VNet*, with an address such as `10.0.2.5`, that leads to this one storage account. Then you switch **public network access off**. In AWS that is an interface endpoint (PrivateLink).

The code doesn't change: it goes on using `stfiles.blob.core.windows.net`. So the *name* must lead to another address, and that is the work of DNS:

1. With a private endpoint, the public name becomes an alias for `stfiles.privatelink.blob.core.windows.net`.
2. A **private DNS zone** called `privatelink.blob.core.windows.net` has the record `stfiles → 10.0.2.5`.
3. The zone must be **linked to the VNet**. Only machines that ask through it get the private answer; all others get the public address.

A cheaper relative is the **service endpoint**: the subnet gets a direct way to the public address of the service. There is no private address, and it doesn't work from your office network.

And the outgoing side: App Service and Functions live outside of your VNet. Only with **VNet integration** can they reach a private endpoint.

### interview
A private endpoint gives a PaaS resource an address inside my VNet, and then I can turn its public access off. The part that goes wrong is DNS: the normal host name has to resolve to the private address, through a private DNS zone that is linked to the VNet. When a call fails, I first check from inside what the name resolves to. App Service also needs VNet integration to get there.

### task
`stfiles` has a private endpoint with the address `10.0.2.5`, and its public access is off. A virtual machine in the same VNet still gets **403** when it reads a blob. Its identity has the right role. On that machine:

```
> nslookup stfiles.blob.core.windows.net
stfiles.privatelink.blob.core.windows.net
Address: 20.60.12.4
```

What is wrong?

### choices
1. The network security group blocks port 443 to 10.0.2.5
2. The code must use the address https://10.0.2.5
3. The private DNS zone is missing, or not linked to this VNet
4. A private endpoint only works for App Service, not for virtual machines

### why
The name leads to `20.60.12.4`, the **public** address. The request goes out there, and the account refuses it, because public access is off. That is the 403. A blocking rule in the network would show as a timeout, not as an answer.

The alias to `privatelink…` is there, so the endpoint exists. Nobody answers with the private address: the zone `privatelink.blob.core.windows.net` is missing, has no record, or isn't linked to this VNet.

The bare IP address is no way out: the TLS certificate is for the name.
