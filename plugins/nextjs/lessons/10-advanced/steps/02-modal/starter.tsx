// ==== file: app/exercises/24-modal/layout.tsx ====
// Exercise 24
// The @modal folder is a parallel route "slot".
// TODO: this layout also receives the @modal slot as a prop. Render it after the page.

export default function GalleryLayout({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}

// ==== file: app/exercises/24-modal/@modal/(.)photo/[id]/page.tsx ====
// TODO: the modal version of a photo page (see the task).
export default function PhotoModal() {
  return null;
}
