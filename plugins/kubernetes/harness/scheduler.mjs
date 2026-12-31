// The scheduler: which nodes a pod fits on, the best of them, and the
// "0/3 nodes are available" message when there is none. It filters by
// requests, cordons, taints, node selectors and affinity, pod (anti-)affinity
// and topology spread, then prefers the emptiest node.
import { matchesExpression, podRequests, selects } from './manifest.mjs';

export const tolerates = (tolerations = [], taint) =>
  tolerations.some(
    (t) =>
      (!t.effect || t.effect === taint.effect) &&
      (!t.key || t.key === taint.key) &&
      (t.operator === 'Exists' || (t.key && (t.value ?? '') === (taint.value ?? ''))),
  );

const matchTerm = (term, node) =>
  (term.matchExpressions ?? []).every((x) => matchesExpression(x, node.labels)) &&
  (term.matchFields ?? []).every((x) => matchesExpression(x, { 'metadata.name': node.name }));

const nodeMatches = (pod, node) => {
  const { nodeSelector, affinity } = pod.spec;
  for (const [k, v] of Object.entries(nodeSelector ?? {})) if (node.labels[k] !== v) return false;
  const required = affinity?.nodeAffinity?.requiredDuringSchedulingIgnoredDuringExecution;
  return !required || (required.nodeSelectorTerms ?? []).some((t) => matchTerm(t, node));
};

/**
 * `{ node }` or `{ message }` for one pending pod. `nodes` are
 * `{ name, labels, taints, cordoned, ready, cpu, memory, maxPods }` and `pods` the
 * pods that already have a node and have not finished.
 */
export function schedule(pod, nodes, pods) {
  const need = podRequests(pod.spec);
  const others = pods.filter((p) => p !== pod);
  const on = (node) => others.filter((p) => p.status.nodeName === node.name);
  const used = (node) =>
    on(node).reduce((s, p) => {
      const r = podRequests(p.spec);
      return { cpu: s.cpu + r.cpu, memory: s.memory + r.memory };
    }, { cpu: 0, memory: 0 });
  const inNs = (p, term) => (term.namespaces?.length ? term.namespaces : [pod.metadata.namespace]).includes(p.metadata.namespace);
  const zoneOf = (p, key) => nodes.find((n) => n.name === p.status.nodeName)?.labels[key];
  const anti = pod.spec.affinity?.podAntiAffinity?.requiredDuringSchedulingIgnoredDuringExecution ?? [];
  const together = pod.spec.affinity?.podAffinity?.requiredDuringSchedulingIgnoredDuringExecution ?? [];

  /** Every reason this node can't take the pod, and whether evicting others could help. */
  const reasons = (node) => {
    if (node.cordoned) return { why: ['node(s) were unschedulable'], hopeless: true };
    const taint = node.taints.find((t) => t.effect !== 'PreferNoSchedule' && !tolerates(pod.spec.tolerations, t));
    if (taint) return { why: ['node(s) had untolerated taint(s)'], hopeless: true };
    if (!nodeMatches(pod, node)) return { why: ["node(s) didn't match Pod's node affinity/selector"], hopeless: true };
    const u = used(node);
    const fit = [];
    if (on(node).length >= node.maxPods) fit.push('Too many pods');
    if (need.cpu > node.cpu - u.cpu) fit.push('Insufficient cpu');
    if (need.memory > node.memory - u.memory) fit.push('Insufficient memory');
    if (fit.length) return { why: fit, hopeless: need.cpu > node.cpu || need.memory > node.memory };
    for (const term of together) {
      const key = term.topologyKey;
      const matching = others.filter((p) => inNs(p, term) && selects(term.labelSelector, p.metadata.labels));
      // The first pod of a group that wants its own kind may go anywhere.
      if (!matching.length && selects(term.labelSelector, pod.metadata.labels)) continue;
      if (!matching.some((p) => node.labels[key] !== undefined && zoneOf(p, key) === node.labels[key])) return { why: ["node(s) didn't match pod affinity rules"], hopeless: true };
    }
    for (const term of anti)
      if (others.some((p) => inNs(p, term) && selects(term.labelSelector, p.metadata.labels) && zoneOf(p, term.topologyKey) === node.labels[term.topologyKey]))
        return { why: ["node(s) didn't match pod anti-affinity rules"] };
    for (const p of others)
      for (const term of p.spec.affinity?.podAntiAffinity?.requiredDuringSchedulingIgnoredDuringExecution ?? [])
        if (selects(term.labelSelector, pod.metadata.labels) && p.metadata.namespace === pod.metadata.namespace && zoneOf(p, term.topologyKey) === node.labels[term.topologyKey])
          return { why: ["node(s) didn't satisfy existing pods anti-affinity rules"] };
    for (const c of pod.spec.topologySpreadConstraints ?? []) {
      if (c.whenUnsatisfiable !== 'DoNotSchedule') continue;
      if (node.labels[c.topologyKey] === undefined) return { why: ["node(s) didn't match pod topology spread constraints (missing required label)"], hopeless: true };
      const { count, min } = spread(c);
      if ((count.get(node.labels[c.topologyKey]) ?? 0) + (selects(c.labelSelector, pod.metadata.labels) ? 1 : 0) - min > c.maxSkew)
        return { why: ["node(s) didn't match pod topology spread constraints"] };
    }
    return null;
  };
  /** Pods per topology domain, counting only nodes this pod's own node rules allow. */
  const spread = (c) => {
    const count = new Map();
    for (const n of nodes) if (n.labels[c.topologyKey] !== undefined && nodeMatches(pod, n)) count.set(n.labels[c.topologyKey], 0);
    for (const p of others)
      if (!p.deleting && p.metadata.namespace === pod.metadata.namespace && selects(c.labelSelector, p.metadata.labels)) {
        const z = zoneOf(p, c.topologyKey);
        if (count.has(z)) count.set(z, count.get(z) + 1);
      }
    return { count, min: Math.min(...count.values()) };
  };

  const up = nodes;
  const problems = new Map(up.map((n) => [n, reasons(n)]));
  const fits = up.filter((n) => !problems.get(n));
  if (!fits.length) {
    const tally = new Map();
    let hopeless = 0;
    for (const p of problems.values()) {
      if (p.hopeless) hopeless++;
      for (const w of p.why) tally.set(w, (tally.get(w) ?? 0) + 1);
    }
    const list = [...tally].map(([w, n]) => `${n} ${w}`).sort().join(', ');
    const rest = up.length - hopeless;
    const preempt = [
      ...(rest ? [`${rest} No preemption victims found for incoming pod`] : []),
      ...(hopeless ? [`${hopeless} Preemption is not helpful for scheduling`] : []),
    ].sort().join(', ');
    return { message: `0/${up.length} nodes are available: ${list}. preemption: 0/${up.length} nodes are available: ${preempt}.` };
  }

  // Preferences: spread and anti-affinity first, then node affinity, then the emptiest node.
  // For the score a container without requests counts as 100m and 200Mi, and the pods of
  // one owner are spread over the nodes, both as the real scheduler does by default.
  const guess = (p) => {
    const r = podRequests(p.spec);
    return { cpu: r.cpu || 100 * p.spec.containers.length, memory: r.memory || 200 * 2 ** 20 * p.spec.containers.length };
  };
  const score = (node) => {
    const u = [...on(node), pod].map(guess).reduce((a, b) => ({ cpu: a.cpu + b.cpu, memory: a.memory + b.memory }));
    let s = 50 * (1 - u.cpu / node.cpu) + 50 * (1 - u.memory / node.memory);
    const owner = pod.metadata.owner?.uid;
    if (owner && !pod.spec.topologySpreadConstraints?.length) s -= 20 * on(node).filter((p) => p.metadata.owner?.uid === owner && !p.deleting).length;
    for (const t of pod.spec.affinity?.nodeAffinity?.preferredDuringSchedulingIgnoredDuringExecution ?? [])
      if (matchTerm(t.preference ?? {}, node)) s += t.weight;
    const near = (t) => others.filter((p) => inNs(p, t) && selects(t.labelSelector, p.metadata.labels) && zoneOf(p, t.topologyKey) === node.labels[t.topologyKey]).length;
    for (const t of pod.spec.affinity?.podAffinity?.preferredDuringSchedulingIgnoredDuringExecution ?? []) s += near(t.podAffinityTerm) ? t.weight : 0;
    for (const t of pod.spec.affinity?.podAntiAffinity?.preferredDuringSchedulingIgnoredDuringExecution ?? []) s -= near(t.podAffinityTerm) * t.weight * 2;
    for (const c of pod.spec.topologySpreadConstraints ?? []) {
      const { count, min } = spread(c);
      s -= ((count.get(node.labels[c.topologyKey]) ?? 0) - min) * 100;
    }
    for (const t of node.taints) if (t.effect === 'PreferNoSchedule' && !tolerates(pod.spec.tolerations, t)) s -= 100;
    return s;
  };
  const best = fits.map((n, i) => ({ n, s: score(n), i })).sort((a, b) => b.s - a.s || a.i - b.i)[0];
  return { node: best.n };
}
