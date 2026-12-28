// Private folder (_components): never a route. Just a component.
export default function PriceCard({ plan, price }: { plan: string; price: number }) {
  return (
    <div data-testid="price-card" style={{ border: "1px solid #2a3242", borderRadius: 8, padding: 12, margin: "8px 0" }}>
      <strong>{plan}</strong>: ${price} / month
    </div>
  );
}
