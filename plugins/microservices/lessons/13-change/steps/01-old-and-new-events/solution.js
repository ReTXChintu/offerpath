const LATEST = 3;

/** Each function turns an order.placed of its version into the next one. */
const UPGRADES = {
  1: ({ orderId, amount }) => ({ orderId, amountInPaise: Math.round(amount * 100) }),
  2: ({ orderId, amountInPaise }) => ({ orderId, total: { value: amountInPaise, currency: 'INR' } }),
};

function toLatest(event) {
  const version = event.version ?? 1;
  if (version > LATEST) throw new Error(`order.placed version ${version} is newer than this service`);
  let current = event;
  for (let v = version; v < LATEST; v++) current = UPGRADES[v](current);
  return current;
}

export function createConsumer({ onOrderPlaced }) {
  return async function handle(event) {
    if (event.type !== 'order.placed') return;
    const { orderId, total } = toLatest(event);
    await onOrderPlaced({ orderId, total: { value: total.value, currency: total.currency } });
  };
}
