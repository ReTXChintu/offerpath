// Layout for the (shop) group only.
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <p style={{ background: "#12261c", padding: 8, borderRadius: 6 }}>Shop area — free delivery</p>
      {children}
    </div>
  );
}
