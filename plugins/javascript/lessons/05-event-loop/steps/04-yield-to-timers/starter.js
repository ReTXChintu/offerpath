async function processInChunks(items, handle, size) {
  for (let i = 0; i < items.length; i += size) {
    for (const item of items.slice(i, i + size)) handle(item);
    await Promise.resolve();
  }
}
