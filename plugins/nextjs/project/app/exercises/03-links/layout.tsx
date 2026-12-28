import NavLinks from "./NavLinks";

export default function LinksLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <h1>Exercise 3: Link and navigation</h1>
      <NavLinks />
      <hr />
      {children}
    </div>
  );
}
