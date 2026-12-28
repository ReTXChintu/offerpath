import Link from "next/link";
import { PHOTOS } from "./photos";

export default function GalleryPage() {
  return (
    <div>
      <h1>Exercise 24: gallery</h1>
      <div style={{ display: "flex", gap: 12 }}>
        {PHOTOS.map((p) => (
          <Link key={p.id} href={`/exercises/24-modal/photo/${p.id}`} style={{ width: 140, height: 100, background: p.color, borderRadius: 8, display: "grid", placeItems: "center", color: "#0f1117", fontWeight: 700, textDecoration: "none" }}>
            {p.title}
          </Link>
        ))}
      </div>
    </div>
  );
}
