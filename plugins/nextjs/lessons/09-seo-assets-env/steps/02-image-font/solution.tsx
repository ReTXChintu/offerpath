// ==== file: app/exercises/21-image-font/page.tsx ====
import Image from "next/image";
import localFont from "next/font/local";
import hero from "./hero.png";

// Fonts are loaded at build time and self-hosted. Must be called at module level.
const brand = localFont({ src: "./fonts/Geist-Regular.woff2" });

export default function ImageFontPage() {
  return (
    <div className={brand.className}>
      <h1>Exercise 21: next/image and next/font</h1>
      {/* static import => width/height known, responsive srcset, lazy by default.
          preload => this is the main (LCP) image, start loading it early. */}
      <Image src={hero} alt="Mountains at sunset" preload placeholder="blur" style={{ maxWidth: "100%", height: "auto" }} />
      <p>This text should use the local Geist font.</p>
    </div>
  );
}
