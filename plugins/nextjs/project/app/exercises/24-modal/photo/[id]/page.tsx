import { PHOTOS } from "../../photos";

// Full page: shown on a direct visit or a reload.
export default async function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photo = PHOTOS.find((p) => p.id === id);
  return (
    <div>
      <h1>Photo {id} (full page)</h1>
      <div style={{ width: 480, height: 300, background: photo?.color ?? "#333", borderRadius: 12 }} />
    </div>
  );
}
