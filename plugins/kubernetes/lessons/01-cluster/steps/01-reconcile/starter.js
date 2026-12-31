export function reconcile({ desired, pods }) {
  // TODO: leave out the pods that don't count, then compare with desired.
  return { create: desired - pods.length, remove: [] };
}
