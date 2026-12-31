export async function saveInvoice(blobs, invoice) {
  const container = blobs.getContainerClient('invoices');
  await container.createIfNotExists();
  const body = Buffer.from(JSON.stringify(invoice));
  await container.getBlockBlobClient(`${invoice.year}/${invoice.id}.json`).uploadData(body, {
    blobHTTPHeaders: { blobContentType: 'application/json' },
  });
}

export async function listInvoices(blobs, year) {
  const list = [];
  for await (const item of blobs.getContainerClient('invoices').listBlobsFlat({ prefix: `${year}/` })) {
    list.push({ name: item.name, size: item.properties.contentLength });
  }
  return list;
}
