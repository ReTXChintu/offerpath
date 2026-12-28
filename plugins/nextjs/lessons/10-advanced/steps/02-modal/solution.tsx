// ==== file: app/exercises/24-modal/layout.tsx ====
// `modal` comes from the @modal slot. It renders next to the normal page.
export default function GalleryLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return (
    <div>
      {children}
      {modal}
    </div>
  );
}

// ==== file: app/exercises/24-modal/@modal/(.)photo/[id]/page.tsx ====
import Modal from "../../../Modal";
import { PHOTOS } from "../../../photos";

// (.)photo intercepts a CLIENT navigation to ./photo/[id] and shows this modal instead.
// A reload or direct visit still shows photo/[id]/page.tsx.
export default async function PhotoModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photo = PHOTOS.find((p) => p.id === id);
  return (
    <Modal>
      <h2>Photo {id} (modal)</h2>
      <div style={{ width: 300, height: 180, background: photo?.color ?? "#333", borderRadius: 8, marginBottom: 12 }} />
    </Modal>
  );
}
