// The Next.js dependency pack's build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder after `npm ci`, with the pinned Node. npm installs
// sharp's WebAssembly fallback (and its emnapi runtime) next to the native
// build for this OS; the native one is what Next.js loads, so the fallback is
// dropped (about 9 MB). Everything else stays as npm installed it.
import fs from 'node:fs';
import path from 'node:path';

const img = path.join(process.cwd(), 'node_modules', '@img');
const native = fs.existsSync(img) && fs.readdirSync(img).some((d) => /^sharp-(win32|darwin|linux|linuxmusl)-/.test(d));
if (native) {
  for (const dir of [path.join(img, 'sharp-wasm32'), path.join(process.cwd(), 'node_modules', '@emnapi')]) {
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
      console.log(`[nextjs pack] removed ${path.relative(process.cwd(), dir)}`);
    }
  }
}
