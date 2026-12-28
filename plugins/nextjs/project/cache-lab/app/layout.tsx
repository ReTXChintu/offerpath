import "./globals.css";

// cache-lab: a second, tiny Next.js app with `cacheComponents: true`.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="bar">
          <strong style={{ color: "#c4b5fd" }}>cache-lab</strong> (Cache Components on) ·
        </div>
        <main>{children}</main>
      </body>
    </html>
  );
}
