// Exercise 24
// The @modal folder is a parallel route "slot".
// TODO: this layout also receives the @modal slot as a prop. Render it after the page.

export default function GalleryLayout({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}
