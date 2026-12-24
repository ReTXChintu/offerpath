const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

async function processInChunks(items, handle, size) {
  for (let i = 0; i < items.length; i += size) {
    for (const item of items.slice(i, i + size)) handle(item);
    if (i + size < items.length) await nextTask();
  }
}
