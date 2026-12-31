export function createConsumer({ onOrderPlaced }) {
  return async function handle(event) {
    const { orderId, total } = event;
    await onOrderPlaced({ orderId, total });
  };
}
