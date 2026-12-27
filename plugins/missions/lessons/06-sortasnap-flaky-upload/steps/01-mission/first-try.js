async function upload(pieces, send) {
  const out = [];
  for (const piece of pieces) {
    let last;
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      try { out.push(await send(piece)); ok = true; } catch (e) { last = e; }
    }
    if (!ok) throw last;
  }
  return out;
}
