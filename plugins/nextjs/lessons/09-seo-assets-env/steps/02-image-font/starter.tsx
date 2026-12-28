// ==== file: app/exercises/21-image-font/page.tsx ====
// Exercise 21
// TODO 1: show ./hero.png with Next's image component (a static import knows its size),
//         alt "Mountains at sunset", preloaded: it is the main image of the page.
// TODO 2: load the local font ./fonts/Geist-Regular.woff2 with next/font and use it
//         on the wrapper div.

export default function ImageFontPage() {
  return (
    <div>
      <h1>Exercise 21: next/image and next/font</h1>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hero.png" alt="Mountains at sunset" />
      <p>This text should use the local Geist font.</p>
    </div>
  );
}
