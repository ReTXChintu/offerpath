// ==== file: app/exercises/12-groups/(marketing)/pricing/page.tsx ====
import PriceCard from "../../_components/PriceCard";

// URL: /exercises/12-groups/pricing — the group name is not in the URL,
// but the (marketing) layout still wraps this page.
export default function PricingPage() {
  return (
    <div>
      <h1>Pricing</h1>
      <PriceCard plan="Free" price={0} />
      <PriceCard plan="Pro" price={12} />
    </div>
  );
}
