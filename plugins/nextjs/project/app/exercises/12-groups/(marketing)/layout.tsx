// Layout for the (marketing) group only. "(marketing)" is NOT in the URL.
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <p data-testid="banner" style={{ background: "#1d1a2e", padding: 8, borderRadius: 6 }}>
        Marketing area — big sale this week!
      </p>
      {children}
    </div>
  );
}
